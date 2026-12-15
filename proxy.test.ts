import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"

const { getUser } = vi.hoisted(() => ({ getUser: vi.fn() }))
vi.mock("@/lib/amplify-auth", () => ({ getAmplifyUser: getUser }))

import { proxy } from "./proxy"

describe("request id proxy context", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUser.mockResolvedValue({ data: { user: { id: "auth-1" } } })
  })

  it("does not read the session on API requests", async () => {
    const response = await proxy(new NextRequest("http://localhost/api/customers"))

    expect(response.status).toBe(200)
    expect(getUser).not.toHaveBeenCalled()
  })

  it("preserves an incoming id on API responses", async () => {
    const response = await proxy(new NextRequest("http://localhost/api/customers", { headers: { "x-request-id": "proxy-incoming" } }))
    expect(response.headers.get("x-request-id")).toBe("proxy-incoming")
  })

  it("generates an id when the API request does not provide one", async () => {
    const response = await proxy(new NextRequest("http://localhost/api/customers"))
    expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/)
  })

  it("replaces an incoming id that is not an identifier", async () => {
    const response = await proxy(new NextRequest("http://localhost/api/customers", { headers: { "x-request-id": "Llama al 555 para tu reembolso" } }))
    expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/)
  })
})

describe("escrituras a la API desde otro origen", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getUser.mockResolvedValue({ data: { user: { id: "auth-1" } } })
  })

  const sellar = (headers: Record<string, string>) =>
    proxy(new NextRequest("http://localhost/api/stamps", { method: "POST", headers }))

  it("rechaza una escritura con el Origin de otro sitio o subdominio", async () => {
    for (const origin of ["https://evil.example", "http://otro.localhost", "null"]) {
      const response = await sellar({ origin, host: "localhost" })
      expect(response.status).toBe(403)
    }
    expect(getUser).not.toHaveBeenCalled()
  })

  it("deja pasar la escritura del propio origen y la que no trae Origin", async () => {
    expect((await sellar({ origin: "http://localhost", host: "localhost" })).status).toBe(200)
    expect((await sellar({})).status).toBe(200)
  })

  it("no toca las lecturas", async () => {
    const response = await proxy(new NextRequest("http://localhost/api/customers", { headers: { origin: "https://evil.example" } }))
    expect(response.status).toBe(200)
  })
})

describe("sesión en el panel", () => {
  beforeEach(() => vi.clearAllMocks())

  it("sin sesión manda el panel al acceso", async () => {
    getUser.mockResolvedValue({ data: { user: null } })
    const response = await proxy(new NextRequest("http://localhost/dashboard/cards"))
    expect(response.headers.get("location")).toBe("http://localhost/login")
  })

  it("el enlace de recuperación entra sin sesión y sin consultarla", async () => {
    const response = await proxy(new NextRequest("http://localhost/dashboard/update-password?reason=recovery&token=t"))
    expect(response.status).toBe(200)
    expect(getUser).not.toHaveBeenCalled()
  })

  it("con sesión el acceso manda al panel", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "auth-1" } } })
    const response = await proxy(new NextRequest("http://localhost/login"))
    expect(response.headers.get("location")).toBe("http://localhost/dashboard")
  })
})
