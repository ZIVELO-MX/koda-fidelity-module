import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { prisma } from "@/lib/prisma"

const { getBusiness, getUser } = vi.hoisted(() => ({ getBusiness: vi.fn(), getUser: vi.fn() }))
vi.mock("@/lib/api-utils", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/api-utils")>(),
  requireWritableBusinessPrincipal: getBusiness,
}))
vi.mock("@/lib/current-auth-user", () => ({ getCurrentAuthUser: () => getUser() }))

import { POST as create } from "./[id]/claim/route"
import { PATCH as correct } from "./[id]/route"
import { POST as redeem } from "../my-cards/claim/route"

describe.skipIf(process.env.CI !== "true")("código para recuperar una tarjeta en PostgreSQL", () => {
  let businessId: string
  let otherBusinessId: string
  let cardId: string
  let customerId: string
  let account: { id: string; email: string }
  let business: { id: string }

  beforeEach(async () => {
    business = await prisma.business.create({ data: { name: "Test", email: `${randomUUID()}@test.invalid` } })
    businessId = business.id
    otherBusinessId = (await prisma.business.create({ data: { name: "Otro", email: `${randomUUID()}@test.invalid` } })).id
    getBusiness.mockResolvedValue({ business, user: { role: "admin" } })
    cardId = (await prisma.loyaltyCard.create({ data: { businessId, name: "Card", reward: "Coffee", stampsRequired: 5 } })).id
    const old = await prisma.customerProfile.create({ data: { authUserId: randomUUID(), emailNormalized: `${randomUUID()}@test.invalid`, name: "Ana" } })
    customerId = (await prisma.customer.create({ data: { cardId, name: "Ana", email: old.emailNormalized, profileId: old.id, stamps: 3 } })).id
    account = { id: randomUUID(), email: `${randomUUID()}@test.invalid` }
    signIn(account)
  })

  afterEach(async () => {
    await prisma.business.deleteMany({ where: { id: { in: [businessId, otherBusinessId] } } })
    await prisma.customerProfile.deleteMany({ where: { emailNormalized: { endsWith: "@test.invalid" } } })
  })
  afterAll(() => prisma.$disconnect())

  function signIn(user: { id: string; email: string } | null) {
    getUser.mockResolvedValue({ data: { user: user && { ...user, email_confirmed_at: "2026-01-01" } }, error: null })
  }
  const context = () => ({ params: Promise.resolve({ id: customerId }) })
  const createCode = () => create(new NextRequest(`http://localhost/api/customers/${customerId}/claim`, { method: "POST" }), context())
  const newCode = async () => (await (await createCode()).json()).token as string
  const use = (token: string) => redeem(new NextRequest("http://localhost/api/my-cards/claim", { method: "POST", body: JSON.stringify({ token }) }))
  const membership = () => prisma.customer.findUniqueOrThrow({ where: { id: customerId }, include: { profile: true } })

  it("vincula la tarjeta con sus sellos a la cuenta nueva y guarda solo el hash", async () => {
    const token = await newCode()
    expect((await prisma.customerClaim.findUniqueOrThrow({ where: { customerId } })).tokenHash).not.toContain(token)
    expect((await use(token)).status).toBe(200)
    expect(await membership()).toMatchObject({ stamps: 3, email: account.email, profile: { authUserId: account.id } })
  })

  it("sirve una sola vez, también con dos cuentas a la vez", async () => {
    const token = await newCode()
    getUser
      .mockResolvedValueOnce({ data: { user: { ...account, email_confirmed_at: "2026-01-01" } }, error: null })
      .mockResolvedValueOnce({ data: { user: { id: randomUUID(), email: `${randomUUID()}@test.invalid`, email_confirmed_at: "2026-01-01" } }, error: null })
    const statuses = (await Promise.all([use(token), use(token)])).map(response => response.status).sort()
    expect(statuses).toEqual([200, 404])
    expect((await use(token)).status).toBe(404)
  })

  it("rechaza un código vencido, reemplazado o anterior a corregir el correo", async () => {
    const first = await newCode()
    const second = await newCode()
    expect((await use(first)).status).toBe(404)
    await prisma.customerClaim.update({ where: { customerId }, data: { expiresAt: new Date(Date.now() - 1000) } })
    expect((await use(second)).status).toBe(404)
    const third = await newCode()
    await correct(new NextRequest("http://localhost", { method: "PATCH", body: JSON.stringify({ email: `${randomUUID()}@test.invalid` }) }), context())
    expect((await use(third)).status).toBe(404)
  })

  it("exige sesión para usarlo y administrador del mismo negocio para crearlo", async () => {
    const token = await newCode()
    signIn(null)
    expect((await use(token)).status).toBe(401)
    getBusiness.mockResolvedValue({ business, user: { role: "sellador" } })
    expect((await createCode()).status).toBe(403)
    getBusiness.mockResolvedValue({ business: { id: otherBusinessId }, user: { role: "admin" } })
    expect((await createCode()).status).toBe(404)
  })

  it("no vincula al equipo del negocio ni duplica una tarjeta, y conserva el código", async () => {
    const token = await newCode()
    await prisma.user.create({ data: { authUserId: account.id, email: account.email, name: "Dueño", role: "admin", businessId } })
    expect((await use(token)).status).toBe(403)
    const member = { id: randomUUID(), email: `${randomUUID()}@test.invalid` }
    await prisma.customer.create({ data: { cardId, name: "Ana", email: member.email } })
    signIn(member)
    expect((await use(token)).status).toBe(409)
    expect(await prisma.customerClaim.count({ where: { customerId } })).toBe(1)
  })
})
