import { beforeEach, describe, expect, it, vi } from "vitest"
import { Prisma } from "@prisma/client"
import { avisoDelResumen, obtenerResumen } from "../resumen-mensual-servidor"
import type { ResumenMensual } from "../resumen-mensual"

const NEGOCIO = { id: "biz1", timezone: "America/Mexico_City" }
const AHORA = new Date("2026-12-09T18:00:00Z")
const findUnique = vi.fn()
const create = vi.fn()
const queryRaw = vi.fn()
const db = { $queryRaw: queryRaw, monthlySummary: { findUnique, create } } as never

const guardado = (month: string, totals = { stamps: 5, completedCards: 1, redemptions: 1 }) =>
  ({ data: { month, timezone: NEGOCIO.timezone, totals, previous: totals, timeToComplete: { days: null, visits: null, sample: 1 }, savedAt: "2026-12-01T06:00:00.000Z" } satisfies Partial<ResumenMensual> })

/** Las consultas, por lo que piden: totales del mes o del anterior y ciclos. */
function consultas({ mes = [{ stamps: BigInt(61), completedCards: BigInt(13), redemptions: BigInt(10) }], anterior = [{ stamps: BigInt(12), completedCards: BigInt(0), redemptions: BigInt(0) }], ciclos = [{ dias: 8, visitas: 5 }] } = {}) {
  queryRaw.mockImplementation(async (partes: TemplateStringsArray, ...valores: unknown[]) => {
    if (partes.join("?").includes("completion' AND")) return ciclos
    return (valores[1] as Date).toISOString() === "2026-11-01T06:00:00.000Z" ? mes : anterior
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  findUnique.mockResolvedValue(null)
  create.mockResolvedValue({})
  consultas()
})

describe("obtenerResumen", () => {
  it("devuelve la instantánea guardada sin volver a calcular", async () => {
    findUnique.mockResolvedValueOnce(guardado("2026-11"))
    expect(await obtenerResumen(db, NEGOCIO, "2026-11", AHORA)).toMatchObject({ month: "2026-11", totals: { stamps: 5 } })
    expect(queryRaw).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it("calcula el mes en la zona del negocio y guarda la instantánea", async () => {
    const resumen = await obtenerResumen(db, NEGOCIO, "2026-11", AHORA)
    expect(resumen).toEqual({
      month: "2026-11",
      timezone: NEGOCIO.timezone,
      from: "2026-11-01T06:00:00.000Z",
      to: "2026-12-01T06:00:00.000Z",
      totals: { stamps: 61, completedCards: 13, redemptions: 10 },
      previous: { stamps: 12, completedCards: 0, redemptions: 0 },
      timeToComplete: { days: null, visits: null, sample: 1 },
      savedAt: AHORA.toISOString(),
    })
    expect(create).toHaveBeenCalledWith({ data: { businessId: "biz1", month: "2026-11", timezone: NEGOCIO.timezone, data: resumen } })
  })

  it("compara contra la instantánea del mes anterior si ya existe", async () => {
    findUnique.mockImplementation(async ({ where }: { where: { businessId_month: { month: string } } }) =>
      where.businessId_month.month === "2026-10" ? guardado("2026-10", { stamps: 40, completedCards: 4, redemptions: 3 }) : null)
    expect((await obtenerResumen(db, NEGOCIO, "2026-11", AHORA)).previous).toEqual({ stamps: 40, completedCards: 4, redemptions: 3 })
  })

  it("no guarda un mes que no ha cerrado", async () => {
    await expect(obtenerResumen(db, NEGOCIO, "2026-12", AHORA)).rejects.toThrow("todavía no cierra")
    expect(create).not.toHaveBeenCalled()
  })

  it("si otra petición la guardó primero, devuelve la suya", async () => {
    create.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("duplicado", { code: "P2002", clientVersion: "6" }))
    findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(guardado("2026-11"))
    expect((await obtenerResumen(db, NEGOCIO, "2026-11", AHORA)).totals.stamps).toBe(5)
  })
})

describe("avisoDelResumen", () => {
  const negocio = { ...NEGOCIO, createdAt: new Date("2026-09-01T18:00:00Z") }

  it("avisa del último mes cerrado con actividad hasta que el administrador lo abre", async () => {
    expect(await avisoDelResumen(db, negocio, null, AHORA)).toEqual({ month: "2026-11", label: "noviembre de 2026" })
    expect(await avisoDelResumen(db, negocio, "2026-10", AHORA)).toEqual({ month: "2026-11", label: "noviembre de 2026" })
    expect(await avisoDelResumen(db, negocio, "2026-11", AHORA)).toBeNull()
  })

  it("un mes sin actividad no avisa, pero sí guarda su instantánea", async () => {
    consultas({ mes: [{ stamps: BigInt(0), completedCards: BigInt(0), redemptions: BigInt(0) }], ciclos: [] })
    expect(await avisoDelResumen(db, negocio, null, AHORA)).toBeNull()
    expect(create).toHaveBeenCalledOnce()
  })

  it("un negocio dado de alta este mes no tiene mes cerrado", async () => {
    expect(await avisoDelResumen(db, { ...negocio, createdAt: new Date("2026-12-02T18:00:00Z") }, null, AHORA)).toBeNull()
    expect(findUnique).not.toHaveBeenCalled()
  })
})
