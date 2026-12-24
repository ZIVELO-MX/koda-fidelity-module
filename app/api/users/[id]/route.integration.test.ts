import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import type { Role } from "@prisma/client"
import { NotFoundError } from "@/lib/api-utils"
import { prisma } from "@/lib/prisma"

const { account, core, requireWritableBusinessPrincipal } = vi.hoisted(() => ({
  account: { id: "" }, core: { setCoreRole: vi.fn(), removeCoreMember: vi.fn() }, requireWritableBusinessPrincipal: vi.fn(),
}))
vi.mock("@/lib/api-utils", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api-utils")>("@/lib/api-utils")),
  requireWritableBusinessPrincipal,
}))
vi.mock("@/lib/current-auth-user", () => ({ getCurrentAuthUser: async () => ({ data: { user: account }, error: null }) }))
vi.mock("@/lib/core-team", () => core)

import { DELETE, PUT } from "./route"

const integration = describe.skipIf(process.env.CI !== "true")

integration("/api/users/:id follows Core", () => {
  const businessIds: string[] = []
  const userIds: string[] = []
  beforeEach(() => vi.resetAllMocks())
  afterEach(async () => {
    await prisma.business.deleteMany({ where: { id: { in: businessIds.splice(0) } } })
    await prisma.user.deleteMany({ where: { id: { in: userIds.splice(0) } } })
  })
  afterAll(async () => prisma.$disconnect())

  async function business() {
    const created = await prisma.business.create({ data: { name: "Equipo", email: `${randomUUID()}@test.invalid` } })
    businessIds.push(created.id)
    return created
  }
  async function person(businessId: string, role: Role) {
    const created = await prisma.user.create({ data: { businessId, authUserId: randomUUID(), email: `${randomUUID()}@test.invalid`, name: role, role } })
    userIds.push(created.id)
    return created
  }
  async function team() {
    const place = await business()
    const admin = await person(place.id, "admin")
    const member = await person(place.id, "sellador")
    account.id = admin.authUserId!
    requireWritableBusinessPrincipal.mockResolvedValue({ business: place, user: admin })
    return { place, admin, member }
  }
  const params = (id: string) => ({ params: Promise.resolve({ id }) })
  const remove = (id: string) => DELETE(new Request("http://localhost/api/users/x") as never, params(id))
  const change = (id: string, role: string) => PUT(new Request("http://localhost/api/users/x", { method: "PUT", body: JSON.stringify({ role }) }) as never, params(id))

  it("removes the person in Core first and keeps what they did", async () => {
    const { place, admin, member } = await team()
    const folio = await prisma.subscriptionRequest.create({ data: { ticketNumber: `KF-${randomUUID()}`, businessId: place.id, requestedByUserId: member.id, plan: "LITE", billingInterval: "ANNUAL" } })
    expect((await remove(member.authUserId!)).status).toBe(200)
    expect(core.removeCoreMember).toHaveBeenCalledExactlyOnceWith(place.id, member.authUserId)
    expect(await prisma.user.findUnique({ where: { id: member.id } })).toMatchObject({ businessId: null })
    expect((await prisma.subscriptionRequest.findUnique({ where: { id: folio.id } }))?.requestedByUserId).toBe(admin.id)
  })

  it("changes nothing when Core rejects it", async () => {
    const { place, member } = await team()
    core.removeCoreMember.mockRejectedValue(new NotFoundError("No está"))
    core.setCoreRole.mockRejectedValue(new Error("sin Core"))
    vi.spyOn(console, "error").mockImplementation(() => {})
    expect((await remove(member.authUserId!)).status).toBe(404)
    expect((await change(member.authUserId!, "admin")).status).toBe(500)
    expect(await prisma.user.findUnique({ where: { id: member.id } })).toMatchObject({ businessId: place.id, role: "sellador" })
  })

  it("nobody changes their own access", async () => {
    const { admin } = await team()
    expect((await remove(admin.authUserId!)).status).toBe(403)
    expect((await change(admin.authUserId!, "sellador")).status).toBe(403)
    expect(core.setCoreRole).not.toHaveBeenCalled()
    expect(core.removeCoreMember).not.toHaveBeenCalled()
  })

  it("copies the new role", async () => {
    const { place, member } = await team()
    expect((await change(member.authUserId!, "admin")).status).toBe(200)
    expect(core.setCoreRole).toHaveBeenCalledExactlyOnceWith(place.id, member.authUserId, "admin")
    expect(await prisma.user.findUnique({ where: { id: member.id } })).toMatchObject({ role: "admin" })
  })

  it("never touches the copy of another business", async () => {
    await team()
    const other = await business()
    const outsider = await person(other.id, "sellador")
    await remove(outsider.authUserId!)
    await change(outsider.authUserId!, "admin")
    expect(await prisma.user.findUnique({ where: { id: outsider.id } })).toMatchObject({ businessId: other.id, role: "sellador" })
  })
})
