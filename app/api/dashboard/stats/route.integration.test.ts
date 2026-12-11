import { randomUUID } from "node:crypto"
import { afterAll, describe, expect, it, vi } from "vitest"
import { prisma } from "@/lib/prisma"

const { getBusinessFromSession } = vi.hoisted(() => ({ getBusinessFromSession: vi.fn() }))

vi.mock("@/lib/api-utils", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api-utils")>("@/lib/api-utils")),
  getBusinessFromSession,
}))

import { GET } from "./route"

describe.skipIf(process.env.CI !== "true")("ranking de tarjetas en Estadísticas", () => {
  afterAll(async () => prisma.$disconnect())

  it("deja fuera borradores y tarjetas borradas sin movimiento, y ordena por sellos y canjes", async () => {
    const business = await prisma.business.create({ data: { name: "Ranking", email: `ranking-${randomUUID()}@test.invalid` } })
    try {
      const tarjeta = (name: string, extra: { status?: "DRAFT" | "ARCHIVED"; isActive?: boolean } = {}) =>
        prisma.loyaltyCard.create({ data: { businessId: business.id, name, reward: "Café", stampsRequired: 5, ...extra } })
      const [conSellos, borradaConSellos, soloAltas] = await Promise.all([
        tarjeta("Con sellos"),
        tarjeta("Borrada con sellos", { status: "ARCHIVED", isActive: false }),
        tarjeta("Solo altas"),
        tarjeta("Sin movimiento"),
        tarjeta("Borrador", { status: "DRAFT" }),
        tarjeta("Borrada sin movimiento", { status: "ARCHIVED", isActive: false }),
      ])
      const evento = (cardId: string, type: "stamp" | "redeem" | "customer_joined") => ({ businessId: business.id, cardId, type })
      await prisma.stampLog.createMany({ data: [
        evento(conSellos.id, "stamp"), evento(conSellos.id, "redeem"),
        evento(borradaConSellos.id, "stamp"),
        // Tres altas pesan más que un sello si se cuentan todos los eventos.
        evento(soloAltas.id, "customer_joined"), evento(soloAltas.id, "customer_joined"), evento(soloAltas.id, "customer_joined"),
      ] })
      getBusinessFromSession.mockResolvedValue({ business, user: { id: "admin", role: "admin" } })

      const respuesta = await GET(new Request("http://localhost/api/dashboard/stats?days=7") as never)
      const { topCards } = await respuesta.json() as { topCards: { name: string }[] }

      expect(respuesta.status).toBe(200)
      expect(topCards.map(t => t.name)).toEqual(["Con sellos", "Borrada con sellos", "Solo altas", "Sin movimiento"])
    } finally {
      await prisma.business.delete({ where: { id: business.id } })
    }
  })
})
