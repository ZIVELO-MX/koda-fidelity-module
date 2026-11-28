import { randomUUID } from "node:crypto"
import { PrismaClient } from "@prisma/client"
import { expect, test, type Page } from "@playwright/test"
import { createAdminClient } from "../lib/supabase-admin"

test.skip(process.env.KODA_LOCAL_ENVIRONMENT !== "true", "Ejecutar con pnpm local:test")

async function login(page: Page, email: string, password: string) {
  await page.goto("/login")
  await page.getByLabel("Correo electrónico").fill(email)
  await page.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.locator('input[name="password"]').fill(password)
  await page.getByRole("button", { name: "Iniciar sesión" }).click()
  await page.waitForURL(/\/dashboard(?:\/my-cards)?(?:\?|$)/)
}

test("la API aplica roles, titularidad y aislamiento entre negocios", async ({ browser, request }) => {
  const prisma = new PrismaClient()
  const auth = createAdminClient().auth.admin
  const businessIds: string[] = []
  const identities: string[] = []
  const pages: Page[] = []
  const profileIds: string[] = []
  const fixtureMemberships: string[] = []
  const key = randomUUID()
  const password = "FixtureKodaLocal123!"
  const name = `Membresía de prueba ${key}`
  const businessId = "business-local-fidelity"
  const cardId = "card-local-fidelity"

  const identity = async (role: "sellador" | "cliente") => {
    const email = `${role}-${key}@example.com`
    const { data, error } = await auth.createUser({ email, password, email_confirm: true })
    if (error || !data.user) throw new Error("No se pudo preparar una identidad de pruebas")
    const authUserId = data.user.id
    identities.push(authUserId)
    if (role === "sellador") {
      await prisma.user.create({ data: { name: role, email, role, authUserId, businessId } })
    } else {
      const profile = await prisma.customerProfile.create({ data: { name: role, emailNormalized: email, authUserId } })
      profileIds.push(profile.id)
    }
    const page = await browser.newPage()
    pages.push(page)
    await login(page, email, password)
    return { page, email }
  }

  try {
    const other = await prisma.business.create({ data: { name: "Negocio de pruebas", email: `otro-${key}@example.com` } })
    businessIds.push(other.id)
    const otherCard = await prisma.loyaltyCard.create({ data: { businessId: other.id, name: "Otra tarjeta", reward: "Café", isActive: true } })
    const seller = await identity("sellador")
    const customer = await identity("cliente")
    const own = await prisma.customer.create({
      data: { name, cardId, email: customer.email, profileId: profileIds[0] },
    })
    fixtureMemberships.push(own.id)
    const foreign = await prisma.customer.create({
      data: { name, cardId: otherCard.id, email: `ajeno-${key}@example.com` },
    })
    fixtureMemberships.push(foreign.id)

    expect((await request.get("/api/users")).status()).toBe(401)
    expect((await seller.page.request.get("/api/users")).status()).toBe(403)

    const operator = await browser.newPage()
    pages.push(operator)
    await login(operator, "operator.local@dev.invalid", "KodaLocal123!")
    expect((await operator.request.get("/api/users")).status()).toBe(200)

    const search = await seller.page.request.get("/api/customers", { params: { q: key } })
    expect(search.ok()).toBeTruthy()
    expect((await search.json()).items).toEqual([expect.objectContaining({ id: own.id })])
    expect((await customer.page.request.get("/api/customers")).status()).toBe(404)

    const lookup = await customer.page.request.get("/api/join", { params: { email: customer.email, cardId } })
    expect(lookup.ok()).toBeTruthy()
    expect((await lookup.json()).customers).toEqual([expect.objectContaining({ id: own.id })])
    expect((await request.get("/api/join", { params: { email: customer.email, cardId } })).status()).toBe(401)

    const stamp = (customerId: string) => seller.page.request.post("/api/stamps", {
      headers: { "Idempotency-Key": randomUUID() },
      data: { customerId, type: "stamp" },
    })
    expect((await stamp(foreign.id)).status()).toBe(404)
    expect((await stamp(own.id)).status()).toBe(200)
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: foreign.id } })).stamps).toBe(0)
    expect((await prisma.customer.findUniqueOrThrow({ where: { id: own.id } })).stamps).toBe(1)
  } finally {
    try {
      await Promise.all(pages.map(page => page.close()))
      await prisma.stampLog.deleteMany({ where: { customerId: { in: fixtureMemberships } } })
      await prisma.customerProfile.deleteMany({ where: { id: { in: profileIds } } })
      await prisma.user.deleteMany({ where: { authUserId: { in: identities } } })
      await prisma.business.deleteMany({ where: { id: { in: businessIds } } })
      await Promise.all(identities.map(id => auth.deleteUser(id)))
    } finally {
      await prisma.$disconnect()
    }
  }
})
