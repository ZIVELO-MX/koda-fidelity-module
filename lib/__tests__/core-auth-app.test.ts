import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { clientIp } from "@/lib/client-ip"
import { postCoreSession } from "@/lib/core-auth"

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
    request.headers = { "x-forwarded-for": "203.0.113.9, 192.0.2.1" }
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })
  const sent = () => new Headers(send.mock.calls[0][1].headers)

  it("manda la clave y la IP que agregó CloudFront, no la que escribió el navegador", async () => {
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
    expect(clientIp(new Headers({ "x-forwarded-for": "192.0.2.1," }))).toBeUndefined()
  })
})
