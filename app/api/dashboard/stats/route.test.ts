import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const { getBusinessFromSession, queryRaw } = vi.hoisted(() => ({ getBusinessFromSession: vi.fn(), queryRaw: vi.fn() }))
vi.mock("@/lib/api-utils", async () => ({ ...(await vi.importActual<typeof import("@/lib/api-utils")>("@/lib/api-utils")), getBusinessFromSession }))
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: queryRaw } }))

import { GET } from "./route"

const pedir = (days: number) => GET({ url: `http://x/api/dashboard/stats?days=${days}`, headers: new Headers() } as never)

describe("GET /api/dashboard/stats en la zona del negocio", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    // 14:00 en Ciudad de México del 30 de septiembre.
    vi.setSystemTime(new Date("2026-09-30T20:00:00Z"))
    getBusinessFromSession.mockResolvedValue({ business: { id: "biz1", timezone: "America/Mexico_City" }, user: { role: "admin" } })
    queryRaw.mockResolvedValue([])
  })
  afterEach(() => vi.useRealTimers())

  it("termina la serie en el día local de hoy y empieza a medianoche local", async () => {
    const cuerpo = await (await pedir(2)).json()
    expect(cuerpo.daily.map((d: { date: string }) => d.date)).toEqual(["2026-09-29", "2026-09-30"])
    expect(cuerpo.period.from).toBe("2026-09-29T06:00:00.000Z")
  })

  it("cuenta los días de calendario aunque el día anterior haya durado 23 horas", async () => {
    vi.setSystemTime(new Date("2026-03-09T07:30:00Z"))
    getBusinessFromSession.mockResolvedValue({ business: { id: "biz1", timezone: "America/Tijuana" }, user: { role: "admin" } })
    const body = await (await pedir(2)).json()
    expect(body.daily.map((day: { date: string }) => day.date)).toEqual(["2026-03-08", "2026-03-09"])
    expect(body.period.from).toBe("2026-03-08T08:00:00.000Z")
  })

  // `createdAt` es TIMESTAMP sin zona: hay que declararlo UTC antes de convertir.
  it("convierte la hora guardada desde UTC antes de agrupar por día, semana y visita", async () => {
    await pedir(7)
    const sql = queryRaw.mock.calls.map((llamada) => (llamada[0] as TemplateStringsArray).join("?"))
    // Día, semana, clientes frecuentes, visitas, cerca del premio y por recuperar.
    expect(sql.filter((texto) => texto.includes(`AT TIME ZONE 'UTC') AT TIME ZONE`))).toHaveLength(6)
  })

  it("al sellador no le entrega agregados de clientes ni visitas, y ni los consulta", async () => {
    getBusinessFromSession.mockResolvedValue({ business: { id: "biz1", timezone: "America/Mexico_City" }, user: { role: "sellador" } })
    const cuerpo = await (await pedir(7)).json()
    expect(queryRaw).toHaveBeenCalledTimes(5)
    for (const campo of ["customers", "visits", "retention", "rewardEffect", "toRecover"]) expect(cuerpo).not.toHaveProperty(campo)
    expect(cuerpo.frequentCustomers).toEqual([])
  })

  it("muestra clientes frecuentes solo si el primero visitó al menos 2 días", async () => {
    const ranking = (visitas: number) => [{ name: "Ana", cards: "Café", visits: BigInt(visitas) }]
    queryRaw.mockImplementation(async (partes: TemplateStringsArray) => partes.join("?").includes("LIMIT 5") ? ranking(1) : [])
    expect((await (await pedir(7)).json()).frequentCustomers).toEqual([])
    queryRaw.mockImplementation(async (partes: TemplateStringsArray) => partes.join("?").includes("LIMIT 5") ? ranking(2) : [])
    expect((await (await pedir(7)).json()).frequentCustomers).toEqual([{ name: "Ana", cards: "Café", visits: 2 }])
  })

  it("entrega el periodo anterior, los clientes y el resumen de visitas", async () => {
    const mediodia = (dia: number) => new Date(Date.UTC(2026, 8, dia, 18))
    queryRaw
      .mockResolvedValueOnce([{ activeCards: 1, activeCustomers: 3, stamps: 5, redemptions: 1, completedCycles: 0, previousStamps: 0, previousRedemptions: 1, previousCompletedCycles: 0 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ registered: 4, registeredAtStart: 3, withActiveMembership: 3 }])
      .mockResolvedValueOnce([
        { persona: "ana", en: mediodia(20), intervalo: 4, primera: mediodia(1) },
        { persona: "ana", en: mediodia(27), intervalo: 7, primera: mediodia(1) },
        { persona: "luis", en: mediodia(28), intervalo: null, primera: mediodia(28) },
      ])
    const cuerpo = await (await pedir(7)).json()
    expect(cuerpo.previousPeriod).toEqual({ from: "2026-09-17T06:00:00.000Z", to: "2026-09-23T20:00:00.000Z" })
    expect(cuerpo.previousTotals).toEqual({ stamps: 0, redemptions: 1, completedCycles: 0 })
    expect(cuerpo.customers).toEqual({ registered: 4, registeredAtStart: 3, newInPeriod: 1, withActiveMembership: 3, withVisits: 2, withVisitsPrevious: 1 })
    expect(cuerpo.visits).toEqual({ total: 2, previous: 1, interval: { days: null, sample: 1 }, previousInterval: { days: null, sample: 1 } })
    expect(cuerpo.retention).toEqual({ cohort: 0, returned: 0, rate: null })
  })
})
