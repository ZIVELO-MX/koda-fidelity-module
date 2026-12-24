import { describe, expect, it, vi } from "vitest"

const { getBusinessFromSession } = vi.hoisted(() => ({ getBusinessFromSession: vi.fn() }))
vi.mock("@/lib/api-utils", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api-utils")>("@/lib/api-utils")),
  getBusinessFromSession,
}))

import { UnauthorizedError } from "@/lib/api-utils"
import { GET } from "./route"

const pedir = () => GET(new Request("http://localhost/api/openapi") as never)

describe("GET /api/openapi", () => {
  it("pide sesión de administrador", async () => {
    getBusinessFromSession.mockRejectedValueOnce(new UnauthorizedError())
    expect((await pedir()).status).toBe(401)

    getBusinessFromSession.mockResolvedValueOnce({ user: { role: "sellador" } })
    expect((await pedir()).status).toBe(403)

    getBusinessFromSession.mockResolvedValueOnce({ user: { role: "admin" } })
    const response = await pedir()
    expect(response.status).toBe(200)
    expect(await response.json()).toHaveProperty("openapi", "3.1.0")
  })
})
