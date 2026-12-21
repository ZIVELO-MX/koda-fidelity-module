import { NextRequest } from "next/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { getAmplifyUser, getKodaSessionCookie } from "@/lib/amplify-auth"

const { request, getUser } = vi.hoisted(() => ({ request: { cookie: "" }, getUser: vi.fn() }))
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
}))
vi.mock("@aws-amplifygen3/auth-js/server", async () => ({
  ...(await vi.importActual<typeof import("@aws-amplifygen3/auth-js/server")>("@aws-amplifygen3/auth-js/server")),
  createServerAuth: () => ({ getUser }),
}))

beforeEach(() => {
  vi.stubEnv("AMPLIFY_BACKEND_URL", "https://backend.example.com")
  vi.stubEnv("AMPLIFY_BACKEND_PUBLISHABLE_KEY", "publishable")
  getUser.mockReset().mockResolvedValue({ data: { user: { id: "u1" } }, error: null })
})
afterEach(() => vi.unstubAllEnvs())

describe("forwarding a Koda session to Core", () => {
  it("preserves the host cookie and its original encoding", async () => {
    request.cookie = "other=private; __Host-amplifygen3.session_token=token%2Bsignature%3D; amplifygen3.session_token=other"
    await expect(getKodaSessionCookie()).resolves.toBe("__Host-amplifygen3.session_token=token%2Bsignature%3D")
  })

  it("rejects ambiguous session cookies and leaves unrelated cookies out", async () => {
    request.cookie = "__Host-amplifygen3.session_token=one; __Host-amplifygen3.session_token=two; other=private"
    await expect(getKodaSessionCookie()).resolves.toBeUndefined()
  })
})

describe("session cookie names accepted by each backend", () => {
  const userWith = (cookie: string) =>
    getAmplifyUser(new NextRequest("https://app.example.com/", { headers: { cookie } })).then(({ data }) => data.user)

  it.each(["amplifygen3.session_token", "__Secure-amplifygen3.session_token"])("ignores %s over HTTPS", async (name) => {
    request.cookie = `${name}=other`
    await expect(userWith(request.cookie)).resolves.toBeNull()
    await expect(getKodaSessionCookie()).resolves.toBeUndefined()
    expect(getUser).not.toHaveBeenCalled()
  })

  it("accepts the host-locked cookie over HTTPS", async () => {
    await expect(userWith("__Host-amplifygen3.session_token=real")).resolves.toEqual({ id: "u1" })
  })

  it("accepts the plain cookie of the local backend, which runs over HTTP", async () => {
    vi.stubEnv("AMPLIFY_BACKEND_URL", "http://localhost:54321")
    request.cookie = "amplifygen3.session_token=local"
    await expect(userWith(request.cookie)).resolves.toEqual({ id: "u1" })
    await expect(getKodaSessionCookie()).resolves.toBe("amplifygen3.session_token=local")
  })
})
