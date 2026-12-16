import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"

const { stampLogs, cards, nearReward, findUser, findSubscription } = vi.hoisted(() => ({
  stampLogs: vi.fn(), cards: vi.fn(), nearReward: vi.fn(),
  findUser: vi.fn(), findSubscription: vi.fn(),
}))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: findUser },
    subscription: { findFirst: findSubscription },
    business: { findUnique: vi.fn().mockResolvedValue({ id: "biz-1", name: "Café", timezone: "America/Tijuana", nickname: null, brandColor: "#ff6b35", logoUrl: null, iconName: null }) },
    loyaltyCard: { findMany: cards },
    stampLog: { findMany: stampLogs },
    customer: { findMany: vi.fn().mockResolvedValue([]), groupBy: vi.fn().mockResolvedValue([]) },
    $queryRaw: nearReward,
  },
}))
vi.mock("@/lib/current-auth-user", () => ({ getCurrentAuthUser: async () => ({ data: { user: { id: "auth-1" } } }) }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
import DashboardPage from "@/components/dashboard/dashboard-home"

beforeEach(() => {
  vi.clearAllMocks()
  findUser.mockResolvedValue({ businessId: "biz-1", role: "admin" })
  stampLogs.mockResolvedValue([])
  cards.mockResolvedValue([])
  nearReward.mockResolvedValue([])
})

describe("inicio del panel", () => {
  it("para el sellador muestra la operación y no consulta métricas del negocio", async () => {
    findUser.mockResolvedValue({ businessId: "biz-1", role: "sellador" })

    const html = renderToStaticMarkup(await DashboardPage())

    expect(html).toContain('href="/dashboard/customers"')
    expect(html).toContain('href="/dashboard/scan"')
    expect(html).not.toContain("Sellos de hoy")
    expect(html).not.toContain("/dashboard/stats")
    expect(stampLogs).not.toHaveBeenCalled()
    expect(cards).not.toHaveBeenCalled()
    expect(nearReward).not.toHaveBeenCalled()
  })

  it("lista como actividad solo sellos y canjes y muestra el resultado a un sello", async () => {
    cards.mockResolvedValue([{
      id: "card-1", name: "Club", stampsRequired: 8, expiresAt: null,
      brandColor: "#ff6b35", iconName: "coffee", effectiveTheme: null,
    }])

    nearReward.mockResolvedValue([{ id: "c1", nombre: "Ana", tarjeta: "Club", total: BigInt(1) }])

    const html = renderToStaticMarkup(await DashboardPage())

    // Un alta, una tarjeta llena o una sorpresa salían como «Canjeó su recompensa».
    expect(stampLogs.mock.calls[0][0]).toMatchObject({ where: { type: { in: ["stamp", "redeem"] } }, take: 10 })
    expect(html).toContain("Un cliente está a un sello de completar")
    expect(html).toContain("Ana")
    expect(html).toContain("Sellos de hoy")
    expect(html).toContain('aria-label="Vista previa de Club, 8 sellos"')
  })
})

describe("aviso de fin del mes Pro", () => {
  // En Tijuana, la fecha de fin de este caso es el 8 de diciembre.
  const proTrialEndsAt = new Date("2026-12-09T05:00:00Z")
  const trial = { plan: "LITE", proAccessGranted: true, proTrialEndsAt }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-06T05:00:00Z"))
    vi.stubEnv("AMPLIFY_ENVIRONMENT_NAME", "staging")
    findUser.mockResolvedValue({ businessId: "biz-1", role: "admin" })
    findSubscription.mockResolvedValue(trial)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it.each([
    ["a más de siete días", "2026-12-02T04:59:00Z", null],
    ["a siete días exactos", "2026-12-02T05:00:00Z", "termina"],
    ["a tres días", "2026-12-06T05:00:00Z", "termina"],
    ["en el instante de fin", "2026-12-09T05:00:00Z", "termina"],
    ["tras la hora de fin, en la misma fecha local", "2026-12-09T06:00:00Z", "termina"],
    ["desde el día siguiente en la zona del negocio", "2026-12-09T08:00:00Z", "terminó"],
    ["varios días después", "2026-12-15T12:00:00Z", "terminó"],
  ])("%s", async (_case, time, verb) => {
    vi.setSystemTime(new Date(time))
    const html = renderToStaticMarkup(await DashboardPage())

    if (verb) {
      expect(html).toContain(`Tu mes Pro ${verb} el 8 de diciembre de 2026`)
      expect(html).toContain("Seguirás teniendo acceso a Pro")
    } else {
      expect(html).not.toContain("pro-trial-notice-title")
    }
  })

  it.each([
    ["a un sellador", "sellador", trial, "staging"],
    ["con Pro pagado", "admin", { ...trial, plan: "PRO" }, "staging"],
    ["tras aplicar el cambio a Lite sin acceso Pro", "admin", { ...trial, proAccessGranted: false }, "staging"],
    ["sin fecha de fin", "admin", { ...trial, proTrialEndsAt: null }, "staging"],
    ["sin suscripción activa", "admin", null, "staging"],
    ["con vencimiento automático", "admin", trial, "production"],
  ])("oculta el aviso %s", async (_case, role, subscription, environment) => {
    vi.setSystemTime(new Date("2026-12-10T12:00:00Z"))
    vi.stubEnv("AMPLIFY_ENVIRONMENT_NAME", environment)
    findUser.mockResolvedValue({ businessId: "biz-1", role })
    findSubscription.mockResolvedValue(subscription)

    expect(renderToStaticMarkup(await DashboardPage())).not.toContain("pro-trial-notice-title")
  })
})
