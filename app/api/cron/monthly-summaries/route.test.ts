import { beforeEach, describe, expect, it, vi } from "vitest"
import type { NextRequest } from "next/server"

const { obtenerResumen, findMany } = vi.hoisted(() => ({ obtenerResumen: vi.fn(), findMany: vi.fn() }))
vi.mock("@/lib/resumen-mensual-servidor", () => ({ obtenerResumen }))
vi.mock("@/lib/prisma", () => ({ prisma: { business: { findMany } } }))

import { POST } from "./route"

const request = (authorization?: string) =>
  new Request("http://localhost/api/cron/monthly-summaries", { headers: authorization ? { authorization, "x-request-id": "req-test" } : { "x-request-id": "req-test" } }) as unknown as NextRequest

describe("monthly summary scheduler", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    // 1 de diciembre, 00:30 en Ciudad de México y 06:30 en UTC.
    vi.setSystemTime(new Date("2026-12-01T06:30:00Z"))
    process.env.CRON_SECRET = "cron-secret"
    obtenerResumen.mockResolvedValue({})
    findMany.mockResolvedValue([
      { id: "mx", timezone: "America/Mexico_City", createdAt: new Date("2026-01-01T00:00:00Z") },
      // En Tijuana aún es 30 de noviembre: su último mes cerrado es octubre.
      { id: "tj", timezone: "America/Tijuana", createdAt: new Date("2026-01-01T00:00:00Z") },
      // Dado de alta en noviembre: noviembre ya tiene resumen.
      { id: "nuevo", timezone: "America/Mexico_City", createdAt: new Date("2026-11-20T00:00:00Z") },
      // Dado de alta hoy: todavía no tiene mes cerrado.
      { id: "hoy", timezone: "America/Mexico_City", createdAt: new Date("2026-12-01T06:10:00Z") },
    ])
  })

  it.each([undefined, "Bearer wrong", "Bearer cron-secreto"])("rejects the credential %s", async (authorization) => {
    const response = await POST(request(authorization))
    expect(response.status).toBe(401)
    expect(await response.json()).toMatchObject({ code: "KF-AUTH-001", requestId: "req-test", retryable: false })
    expect(findMany).not.toHaveBeenCalled()
  })

  it("saves the last closed month of each enabled business in its own timezone", async () => {
    const response = await POST(request("Bearer cron-secret"))
    expect(await response.json()).toEqual({ processed: 3 })
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { monthlySummaryEnabled: true } }))
    expect(obtenerResumen.mock.calls.map(([, negocio, mes]) => [negocio.id, mes])).toEqual([["mx", "2026-11"], ["tj", "2026-10"], ["nuevo", "2026-11"]])
  })

  it("keeps going when one business fails and reports it to the scheduler", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    obtenerResumen.mockImplementation(async (_db, negocio) => {
      if (negocio.id === "mx") throw new Error("database timeout")
      return {}
    })
    const response = await POST(request("Bearer cron-secret"))
    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({ code: "KF-SYS-001", processed: 2, failed: 1, retryable: true })
    expect(obtenerResumen.mock.calls.map(([, negocio]) => negocio.id)).toEqual(["mx", "tj", "nuevo"])
  })
})
