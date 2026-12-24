import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { getBusinessFromSession, readTeam } = vi.hoisted(() => ({ getBusinessFromSession: vi.fn(), readTeam: vi.fn() }))

vi.mock("@/lib/api-utils", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-utils")>("@/lib/api-utils")
  return { ...actual, getBusinessFromSession }
})
vi.mock("@/lib/team", () => ({ readTeam }))

import { GET } from "./route"
import { UnauthorizedError } from "@/lib/api-utils"

const business = { id: "biz-auth-roles" }
const users = [{ id: "user-admin", email: "admin@dev.invalid", name: "Admin", role: "admin", hasLoggedIn: true }]
const invitations: never[] = []

describe("GET /api/users authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    readTeam.mockResolvedValue({ users, invitations })
  })

  it("returns 401 when there is no authenticated session", async () => {
    getBusinessFromSession.mockRejectedValue(new UnauthorizedError())

    const response = await GET(new NextRequest("http://localhost/api/users"))

    expect(response.status).toBe(401)
    expect(readTeam).not.toHaveBeenCalled()
  })

  it("allows an admin to list users and invitations", async () => {
    getBusinessFromSession.mockResolvedValue({ business, user: { id: "user-admin", role: "admin" } })

    const response = await GET(new NextRequest("http://localhost/api/users"))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ users, invitations })
    expect(readTeam).toHaveBeenCalledWith(business.id)
  })

  it("returns 403 when a sellador tries to list users", async () => {
    getBusinessFromSession.mockResolvedValue({ business, user: { id: "user-sellador", role: "sellador" } })

    const response = await GET(new NextRequest("http://localhost/api/users"))
    const body = await response.json()

    expect(response.status).toBe(403)
    expect(body.code).toBe("KF-ACCESS-001")
    expect(readTeam).not.toHaveBeenCalled()
  })
})
