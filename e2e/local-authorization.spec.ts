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
    expect(await (await seller.page.request.get("/api/me")).json()).toEqual({ hasDashboard: true })
    expect(await (await customer.page.request.get("/api/me")).json()).toEqual({ hasDashboard: false })
    expect((await request.get("/api/me")).status()).toBe(401)

    const operator = await browser.newPage()
    pages.push(operator)
    await login(operator, "operator.local@dev.invalid", "KodaLocal123!")
    expect((await operator.request.get("/api/users")).status()).toBe(200)
    await expect(seller.page.getByRole("link", { name: /crear tarjeta/i })).toHaveCount(0)
    await expect(operator.getByRole("link", { name: "Crear Tarjeta", exact: true })).toBeVisible()

    await operator.setViewportSize({ width: 390, height: 844 })
    const mobileMenu = operator.getByRole("button", { name: "Abrir menú", exact: true })
    await mobileMenu.click()
    const navigation = operator.getByRole("dialog", { name: "Menú de navegación" })
    await expect(navigation).toBeVisible()
    await expect(navigation.getByRole("button", { name: "Volver", exact: true })).toBeFocused()
    await operator.keyboard.press("Escape")
    await expect(navigation).toBeHidden()
    await expect(mobileMenu).toBeFocused()

    await operator.goto("/dashboard/customers?q=" + key)
    const sorting = operator.getByRole("navigation", { name: "Ordenar clientes" })
    await sorting.getByRole("link", { name: "Ordenar por Cliente" }).click()
    await expect(operator).toHaveURL(/sort=name/)
    await expect(operator).toHaveURL(new RegExp(key))

    const actions = operator.getByRole("button", { name: "Más acciones para " + name })
    const row = operator.getByRole("row").filter({ hasText: name })
    for (const width of [320, 390]) {
      await operator.setViewportSize({ width, height: 844 })
      await expect.poll(() => sorting.evaluate(nav => {
        const bounds = nav.getBoundingClientRect()
        const links = [...nav.querySelectorAll("a")]
        const top = links[0]?.getBoundingClientRect().top
        return links.length === 3 && links.every(link => {
          const rect = link.getBoundingClientRect()
          return rect.left >= bounds.left && rect.right <= bounds.right &&
            rect.top === top && link.scrollWidth <= link.clientWidth
        })
      })).toBe(true)

      await expect(row.getByRole("button", { name: "Sellar", exact: true })).toBeVisible()
      await actions.click()
      const actionMenu = operator.getByRole("menu")
      await expect(actionMenu.getByRole("menuitem", { name: "Sellar", exact: true })).toHaveCount(0)
      await expect(actionMenu.getByRole("menuitem", { name: "Editar datos", exact: true })).toBeVisible()
      await expect(actionMenu.getByRole("menuitem", { name: "Archivar" })).toBeVisible()
      await expect.poll(() => actionMenu.evaluate(menu => {
        const bounds = menu.getBoundingClientRect()
        return bounds.left >= 0 && bounds.right <= innerWidth &&
          bounds.top >= 0 && bounds.bottom <= innerHeight
      })).toBe(true)
      await operator.keyboard.press("Escape")
      await expect(actionMenu).toBeHidden()
      await expect(actions).toBeFocused()
    }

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
    const scan = () => seller.page.request.get("/api/join", { params: { id: own.id } })
    expect((await scan()).status()).toBe(200)
    await prisma.customer.update({ where: { id: own.id }, data: { isActive: false } })
    const inactive = await scan()
    expect(inactive.status()).toBe(409)
    expect((await inactive.json()).error).toBe("Este cliente está dado de baja.")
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

test("el worker elimina la caché de datos privados y no la vuelve a crear", async ({ page }) => {
  await page.goto("/robots.txt")
  const cache = await page.evaluate(async () => {
    const legacy = await caches.open("koda-v1")
    await legacy.put("/api/customers", new Response("fixture privado"))
    await legacy.put("/dashboard", new Response("fixture de navegación"))
    await navigator.serviceWorker.register("/sw.js")
    await navigator.serviceWorker.ready
    const deadline = Date.now() + 5000
    while (!navigator.serviceWorker.controller && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 30))
    }
    if (!navigator.serviceWorker.controller) throw new Error("El service worker no tomó control")
    await fetch("/api/customers")
    await fetch("/dashboard")
    const names = await caches.keys()
    const entries = (await Promise.all(names.map(async name => (await caches.open(name)).keys()))).flat()
    return { names, paths: entries.map(entry => new URL(entry.url).pathname) }
  })
  expect(cache.names).not.toContain("koda-v1")
  expect(cache.paths).not.toContain("/api/customers")
  expect(cache.paths).not.toContain("/dashboard")
})
