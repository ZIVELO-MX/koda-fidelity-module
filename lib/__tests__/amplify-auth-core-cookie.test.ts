import { describe, expect, it, vi } from "vitest"
import { getKodaSessionCookie } from "@/lib/amplify-auth"

const request = vi.hoisted(() => ({ cookie: "" }))
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: request.cookie }),
}))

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
