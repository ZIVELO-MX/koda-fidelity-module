import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { clientIp } from "@/lib/client-ip"
import { closeCoreUser, postCoreSession, retireCoreFidelity } from "@/lib/core-auth"

const request = vi.hoisted(() => ({ headers: {} as Record<string, string> }))
vi.mock("next/headers", () => ({
  headers: async () => new Headers(request.headers),
  cookies: async () => ({ set: vi.fn() }),
}))

describe("la clave de Fidelity y la IP que recibe Core", () => {
  const send = vi.fn()
  beforeEach(() => {
    send.mockReset().mockImplementation(async () => Response.json({ ok: true }))
    vi.stubGlobal("fetch", send)
    vi.stubEnv("KODA_CORE_URL", "https://core.example.test")
    request.headers = { "cloudfront-viewer-address": "192.0.2.1:50062", "x-forwarded-for": "203.0.113.9, 192.0.2.1, 10.0.0.1, 198.51.100.4" }
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })
  const sent = () => new Headers(send.mock.calls[0][1].headers)

  it("manda la clave y la IP que informa CloudFront, no la que escribió el navegador", async () => {
    vi.stubEnv("KODA_FIDELITY_APP_TOKEN", "clave-de-prueba")
    await postCoreSession("login", { email: "ana@example.test", password: "x" })
    expect(sent().get("x-api-key")).toBe("clave-de-prueba")
    expect(sent().get("x-koda-client-ip")).toBe("192.0.2.1")
  })

  it("sin clave configurada no manda la IP", async () => {
    vi.stubEnv("KODA_FIDELITY_APP_TOKEN", "")
    await postCoreSession("login", { email: "ana@example.test", password: "x" })
    expect(sent().has("x-api-key")).toBe(false)
    expect(sent().has("x-koda-client-ip")).toBe(false)
  })

  it("no inventa una IP cuando falta la cabecera", () => {
    expect(clientIp(new Headers())).toBeUndefined()
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.1" }))).toBeUndefined()
  })

  it("quita el puerto también de una IPv6", () => {
    expect(clientIp(new Headers({ "cloudfront-viewer-address": "2001:db8:1:2:3:4:5:6:50068" }))).toBe("2001:db8:1:2:3:4:5:6")
  })
})

describe("lo que Core confirma en el registro y en el cierre", () => {
  const send = vi.fn()
  beforeEach(() => {
    send.mockReset()
    vi.stubGlobal("fetch", send)
    vi.stubEnv("KODA_CORE_URL", "https://core.example.test")
    vi.stubEnv("KODA_FIDELITY_DELETE_USER_TOKEN", "credencial-de-prueba")
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it.each([
    [{ created: true, userId: "auth-1" }, "auth-1"],
    [{ created: true }, undefined],
    [{ created: false, userId: "auth-1" }, undefined],
    [{}, undefined],
  ])("solo toma el ID de una cuenta nueva: %j", async (reply, expected) => {
    send.mockResolvedValue(Response.json({ ok: true, ...reply }))
    expect((await postCoreSession("signup", { email: "ana@example.test" })).newUserId).toBe(expected)
  })

  it("nombra el negocio al cerrar y no da por hecho un cierre rechazado", async () => {
    send.mockImplementation(async () => Response.json({ deleted: false }))
    await closeCoreUser("auth-1", "biz-1")
    await retireCoreFidelity("biz-1")
    expect(send.mock.calls.map(([url, init]) => [init.method, url.href])).toEqual([
      ["DELETE", "https://core.example.test/v1/internal/users/auth-1?business=biz-1"],
      ["DELETE", "https://core.example.test/v1/internal/businesses/biz-1/products/fidelity"],
    ])
    send.mockResolvedValue(Response.json({ error: "BUSINESS_REQUIRED" }, { status: 400 }))
    await expect(closeCoreUser("auth-1", "biz-1")).rejects.toThrow("400")
  })
})
