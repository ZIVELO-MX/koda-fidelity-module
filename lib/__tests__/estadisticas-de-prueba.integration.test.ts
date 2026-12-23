import { afterAll, describe, expect, it } from "vitest"
import { randomUUID } from "node:crypto"
import { ConflictError } from "@/lib/api-utils"
import { cargarEstadisticasDePrueba, TARJETA_DE_VISITAS, TARJETA_QUE_SE_LLENA } from "@/lib/estadisticas-de-prueba"
import { localDemoBusinessId, localDemoProfiles } from "@/lib/local-demo-profiles"
import { prisma } from "@/lib/prisma"
import { obtenerResumen } from "@/lib/resumen-mensual-servidor"

const integration = describe.skipIf(process.env.CI !== "true")
type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0]

/** Todo se deshace al final: la prueba usa el ID del negocio demo y no debe tocar uno real. */
async function sinGuardar(prueba: (tx: Tx) => Promise<void>) {
  const deshacer = new Error("deshacer")
  await prisma.$transaction(async tx => { await prueba(tx); throw deshacer }, { timeout: 20_000 })
    .catch(error => { if (error !== deshacer) throw error })
}

async function sembrarDemo(tx: Tx) {
  await tx.business.deleteMany({ where: { id: localDemoBusinessId } })
  await tx.business.create({ data: { id: localDemoBusinessId, name: "Demo", email: `demo-${randomUUID()}@test.invalid` } })
  for (const [id, stampsRequired] of [["demo-cafe", 1], [TARJETA_QUE_SE_LLENA, 5], [TARJETA_DE_VISITAS, 10]] as const) {
    await tx.loyaltyCard.create({ data: { id, businessId: localDemoBusinessId, name: id, reward: "Premio", stampsRequired } })
  }
  const emailNormalized = localDemoProfiles.customer.email
  const profile = await tx.customerProfile.upsert({ where: { emailNormalized }, create: { emailNormalized, name: "Cliente Demo" }, update: {} })
  return tx.customer.create({ data: { cardId: "demo-cafe", profileId: profile.id, name: "Cliente Demo", stamps: 1 } })
}

integration("cargarEstadisticasDePrueba en PostgreSQL", () => {
  afterAll(() => prisma.$disconnect())

  it("da las cifras documentadas, y repetirla las reemplaza en lugar de sumarlas", async () => {
    await sinGuardar(async tx => {
      const clienteDemo = await sembrarDemo(tx)
      const otro = await tx.business.create({ data: { name: "Otro", email: `otro-${randomUUID()}@test.invalid`, stampLogs: { create: { type: "stamp" } } } })
      const ahora = new Date("2026-12-22T18:00:00Z")

      for (let carga = 1; carga <= 2; carga++) {
        const meses = await cargarEstadisticasDePrueba(tx, ahora)
        expect(meses).toEqual({ M: "2026-11", M1: "2026-10", M2: "2026-09", M3: "2026-08" })

        const negocio = await tx.business.findUniqueOrThrow({ where: { id: localDemoBusinessId } })
        expect(negocio.monthlySummaryEnabled).toBe(true)
        expect(await obtenerResumen(tx, negocio, meses.M, ahora)).toMatchObject({
          totals: { stamps: 120, completedCards: 15, redemptions: 15 },
          previous: { stamps: 100, completedCards: 12, redemptions: 12 },
          timeToComplete: { days: 7, visits: 2, sample: 15 },
        })
        expect(await obtenerResumen(tx, negocio, meses.M2, ahora)).toMatchObject({ totals: { completedCards: 9 }, timeToComplete: { days: null, sample: 9 } })
        expect(await obtenerResumen(tx, negocio, meses.M3, ahora)).toMatchObject({ totals: { stamps: 0, completedCards: 0, redemptions: 0 } })
        expect(await tx.stampLog.count({ where: { businessId: localDemoBusinessId, type: "completion" } })).toBe(36)
      }

      expect(await tx.customer.findUnique({ where: { id: clienteDemo.id } })).toMatchObject({ stamps: 0, currentCycleId: null })
      expect(await tx.stampLog.count({ where: { businessId: otro.id } })).toBe(1)
    })
  })

  it("explica qué falta si las tarjetas demo cambiaron, sin borrar nada", async () => {
    await sinGuardar(async tx => {
      await sembrarDemo(tx)
      await tx.loyaltyCard.update({ where: { id: TARJETA_QUE_SE_LLENA }, data: { stampsRequired: 3 } })
      await tx.stampLog.create({ data: { businessId: localDemoBusinessId, type: "stamp" } })

      await expect(cargarEstadisticasDePrueba(tx)).rejects.toThrow(ConflictError)
      expect(await tx.stampLog.count({ where: { businessId: localDemoBusinessId } })).toBe(1)
    })
  })
})
