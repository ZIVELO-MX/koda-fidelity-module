import { describe, expect, it, vi } from "vitest"

const { findUnique, findMany } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  findMany: vi.fn(),
}))
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique, findMany } } }))
vi.mock("@/lib/current-auth-user", () => ({ getCurrentAuthUser: async () => ({ data: { user: { id: "auth-admin", email: "admin@test.invalid" } } }) }))
vi.mock("next/navigation", () => ({ redirect: vi.fn() }))
vi.mock("./team-client", () => ({ TeamClient: () => null }))

import TeamPage from "./page"

describe("TeamPage", () => {
  it("da por entrado a quien ya tiene cuenta de Auth vinculada", async () => {
    findUnique.mockResolvedValue({ id: "u1", name: "Ana", role: "admin", businessId: "b1", business: { name: "Café" } })
    findMany.mockResolvedValue([
      { id: "u1", email: "admin@test.invalid", authUserId: "auth-admin", name: "Ana", role: "admin", createdAt: new Date() },
      { id: "u2", email: "sel@test.invalid", authUserId: "auth-sel", name: "Beto", role: "sellador", createdAt: new Date() },
      { id: "u3", email: "nuevo@test.invalid", authUserId: null, name: "Caro", role: "sellador", createdAt: new Date() },
    ])

    const page = await TeamPage()

    const users = (page as { props: { initialUsers: Array<{ id: string; hasLoggedIn: boolean }> } }).props.initialUsers
    expect(users.map(({ id, hasLoggedIn }) => [id, hasLoggedIn])).toEqual([["u1", true], ["u2", true], ["u3", false]])
  })
})
