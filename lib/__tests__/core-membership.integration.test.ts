import { afterAll, afterEach, describe, expect, it } from "vitest"
import { randomUUID } from "node:crypto"
import { syncCoreMembership } from "@/lib/core-membership"
import { prisma } from "@/lib/prisma"

const integration = describe.skipIf(process.env.CI !== "true")

integration("Fidelity copies the membership that Core decides", () => {
  const businessIds: string[] = []
  const subjects: string[] = []
  afterEach(async () => {
    await prisma.user.deleteMany({ where: { authUserId: { in: subjects.splice(0) } } })
    await prisma.business.deleteMany({ where: { id: { in: businessIds.splice(0) } } })
  })
  afterAll(async () => prisma.$disconnect())

  async function business() {
    const { id } = await prisma.business.create({ data: { name: "Copia", email: `${randomUUID()}@test.invalid` } })
    businessIds.push(id)
    return id
  }
  function account() {
    const id = randomUUID()
    subjects.push(id)
    const email = `${id}@test.invalid`
    return {
      sync: (...businesses: { id: string; role: string }[]) => syncCoreMembership({ id, email, name: "Luz", businesses }),
      read: () => prisma.user.findUnique({ where: { authUserId: id }, select: { name: true, role: true, businessId: true } }),
    }
  }

  it("creates the person, follows role changes and removes access", async () => {
    const id = await business()
    const { sync, read } = account()
    await Promise.all([sync({ id, role: "member" }), sync({ id, role: "member" })])
    expect(await read()).toEqual({ name: "Luz", role: "sellador", businessId: id })
    await sync({ id, role: "admin" })
    expect((await read())?.role).toBe("admin")
    await sync()
    expect((await read())?.businessId).toBeNull()
    await sync({ id, role: "member" })
    expect(await read()).toEqual({ name: "Luz", role: "sellador", businessId: id })
  })

  it("treats an unknown role as the one with fewer permissions", async () => {
    const id = await business()
    const { sync, read } = account()
    await sync({ id, role: "owner" })
    expect((await read())?.role).toBe("sellador")
  })

  it("does not add someone whose business has not started using Fidelity", async () => {
    const { sync, read } = account()
    await sync({ id: `menu-${randomUUID()}`, role: "admin" })
    expect(await read()).toBeNull()
  })

  it("takes the person out of the old business when Core names another one", async () => {
    const id = await business()
    const { sync, read } = account()
    await sync({ id, role: "admin" })
    await sync({ id: `menu-${randomUUID()}`, role: "admin" })
    expect((await read())?.businessId).toBeNull()
  })
})
