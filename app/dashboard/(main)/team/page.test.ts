import { describe, expect, it, vi } from "vitest"

const { findUnique, findMany } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findMany: vi.fn(),
}))
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique, findMany } } }))
vi.mock("@/lib/current-auth-user", () => ({ getCurrentAuthUser: async () => ({ data: { user: { id: "auth-admin", email: "admin@test.invalid" } } }) }))
vi.mock("@/lib/core-team", () => ({ readCoreTeam: async () => ({
  members: [{ id: "auth-nuevo", role: "member" }, { id: "auth-sel", role: "member" }, { id: "auth-admin", role: "admin" }],
  invitations: [{ id: "i1", email: "luz@test.invalid", role: "member", expiresAt: "2027-01-01T00:00:00Z" }],
}) }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
vi.mock("./team-client", () => ({ TeamClient: () => null }))

import type { TeamInvite, TeamMember } from "@/lib/team"
import TeamPage from "./page"

describe("TeamPage", () => {
  it("muestra el equipo y los roles de Core, y quién no ha entrado a Fidelity", async () => {
    findUnique.mockResolvedValue({ id: "u1", name: "Ana", role: "admin", businessId: "b1", business: { name: "Café" } })
    findMany.mockResolvedValue([
      { authUserId: "auth-admin", email: "admin@test.invalid", name: "Ana" },
      { authUserId: "auth-sel", email: "sel@test.invalid", name: "Beto" },
    ])

    const page = await TeamPage()

    const { initialUsers, initialInvitations } = (page as unknown as { props: { initialUsers: TeamMember[]; initialInvitations: TeamInvite[] } }).props
    expect(initialUsers.map(({ id, role, hasLoggedIn }) => [id, role, hasLoggedIn])).toEqual([
      ["auth-admin", "admin", true], ["auth-sel", "sellador", true], ["auth-nuevo", "sellador", false],
    ])
    expect(initialInvitations[0].role).toBe("sellador")
  })
})
