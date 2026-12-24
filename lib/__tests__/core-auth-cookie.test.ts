import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { getCoreUser, getKodaSessionCookie, postCoreSession } from "@/lib/core-auth"

const { request, jar, coreFetch } = vi.hoisted(() => ({ request: { cookie: "" }, jar: { set: vi.fn() }, coreFetch: vi.fn() }))
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
  cookies: async () => jar,
}))

const host = "__Host-amplifygen3.session_token"
const secure = "__Secure-amplifygen3.session_token"
const plain = "amplifygen3.session_token"

beforeEach(() => {
  vi.stubEnv("KODA_CORE_URL", "https://core.example.com")
  vi.stubGlobal("fetch", coreFetch.mockReset())
  jar.set.mockReset()
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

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

describe("session cookie name accepted from each Core", () => {
  it.each([secure, plain])("ignores %s when Core runs over HTTPS", async (name) => {
    request.cookie = `${name}=other`
    await expect(getKodaSessionCookie()).resolves.toBeUndefined()
    const { data } = await getCoreUser(new Request("https://app.example.com/", { headers: { cookie: request.cookie } }))
    expect(data.user).toBeNull()
    expect(coreFetch).not.toHaveBeenCalled()
  })

  it("accepts only the plain cookie from the local Core, which runs over HTTP", async () => {
    vi.stubEnv("KODA_CORE_URL", "http://localhost:3100")
    request.cookie = `${host}=stale; ${plain}=local`
    await expect(getKodaSessionCookie()).resolves.toBe(`${plain}=local`)
  })
})

describe("session cookies Core returns on login", () => {
  const loginWith = (...lines: string[]) => {
    coreFetch.mockResolvedValue(new Response("{}", { headers: lines.map(line => ["set-cookie", line] as [string, string]) }))
    return postCoreSession("login", { email: "a@example.com", password: "x" })
  }

  it("stores the host cookie and clears the other names", async () => {
    const { session } = await loginWith(`${secure}=; Path=/; Secure; Max-Age=0`, `${plain}=; Path=/; Secure; Max-Age=0`, `${host}=a%2Bb; Path=/; Secure; Max-Age=60`)
    expect(session).toBe(`${host}=a%2Bb`)
    expect(jar.set.mock.calls.map(([name, value, { maxAge }]) => [name, value, maxAge])).toEqual([[secure, "", 0], [plain, "", 0], [host, "a+b", 60]])
  })

  it("returns no session for a name later requests would ignore", async () => {
    const { session } = await loginWith(`${secure}=other; Path=/; Secure`)
    expect(session).toBeUndefined()
    expect(jar.set).not.toHaveBeenCalled()
  })
})
