import { randomUUID } from "node:crypto"
import { PrismaClient } from "@prisma/client"
import { expect, test } from "@playwright/test"
import sharp from "sharp"

test.skip(process.env.KODA_LOCAL_ENVIRONMENT !== "true", "Ejecutar con pnpm local:test")
// Permite simular fallos de red con page.route, sin que el worker los intercepte.
test.use({ serviceWorkers: "block" })

test("las preguntas frecuentes se abren y cierran con el teclado", async ({ page }) => {
  await page.goto("/")
  const entry = page.locator("#faq details").filter({ hasText: "¿Cómo se une alguien a mi tarjeta?" })
  const question = entry.locator("summary")
  const answer = entry.getByText(/Escaneando el código QR/)
  await expect(answer).toBeHidden()
  await question.focus()
  await question.press("Enter")
  await expect(entry).toHaveJSProperty("open", true)
  await expect(answer).toBeVisible()
  await question.press("Enter")
  await expect(entry).toHaveJSProperty("open", false)
  await expect(answer).toBeHidden()
})

test("abre el listado, el detalle, las archivadas y la edición de tarjetas", async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("Correo electrónico").fill("operator.local@dev.invalid")
  await page.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.locator('input[name="password"]').fill("KodaLocal123!")
  await page.getByRole("button", { name: "Iniciar sesión" }).click()
  await expect(page.getByRole("heading", { name: "Panel" })).toBeVisible()

  const screens = [
    ["/dashboard/cards", "Tarjetas de Lealtad"],
    ["/dashboard/cards/card-local-fidelity", "Café local"],
    ["/dashboard/cards/archived", "Tarjetas Archivadas"],
    ["/dashboard/cards/card-local-fidelity/edit", "Editar tarjeta"],
  ]
  for (const [path, heading] of screens) {
    const response = await page.goto(path)
    expect(response?.ok(), path).toBeTruthy()
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible()
  }
})

test("hidrata QR con el tema oscuro y las preferencias previas de Operación", async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("Correo electrónico").fill("operator.local@dev.invalid")
  await page.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.locator('input[name="password"]').fill("KodaLocal123!")
  await page.getByRole("button", { name: "Iniciar sesión" }).click()
  await expect(page.getByRole("heading", { name: "Panel" })).toBeVisible()

  const errors: string[] = []
  const hydrationError = /hydration|server rendered HTML|Encountered a script tag/i
  page.on("pageerror", error => errors.push(error.message))
  page.on("console", message => {
    if (message.type() === "error" && hydrationError.test(message.text())) errors.push(message.text())
  })

  await page.evaluate(() => {
    localStorage.setItem("theme", "dark")
    localStorage.setItem("dashboard-sidebar-groups", JSON.stringify(["Programa"]))
  })
  await page.goto("/dashboard/qr-codes")
  const operation = page.getByRole("region", { name: "Operación" })
  await expect(operation.getByRole("link", { name: "Códigos QR" })).toHaveAttribute("aria-current", "page")
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)

  await operation.getByRole("link", { name: "Tarjetas", exact: true }).click()
  await expect(page.getByRole("heading", { name: "Tarjetas de Lealtad" })).toBeVisible()
  await expect(page.locator("html")).toHaveClass(/\bdark\b/)
  expect(errors).toEqual([])
})

test("crear tarjeta abre las opciones adicionales y enfoca una sorpresa inválida", async ({ page }) => {
  await page.goto("/login")
  await page.getByLabel("Correo electrónico").fill("operator.local@dev.invalid")
  await page.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.locator('input[name="password"]').fill("KodaLocal123!")
  await page.getByRole("button", { name: "Iniciar sesión" }).click()
  await expect(page.getByRole("heading", { name: "Panel" })).toBeVisible()

  const catalog = page.waitForResponse(response => response.url().endsWith("/api/card-themes") && response.ok())
  await page.goto("/dashboard/cards/new")
  await catalog
  await page.getByLabel("Recompensa", { exact: true }).fill("Café gratis")
  await page.getByLabel("¿Cómo se llama la tarjeta?").fill("Tarjeta de prueba")
  const advanced = page.getByRole("button", { name: /Opciones adicionales/ })
  await advanced.click()
  const add = page.getByRole("button", { name: "Añadir sorpresa" })
  await add.click()
  await add.click()
  await page.locator("#sorpresa-0-label").fill("Premio uno")
  await page.locator("#sorpresa-1-label").fill("Premio dos")
  const second = page.locator("#sorpresa-1")
  await second.click()
  await page.getByRole("option", { name: "1", exact: true }).click()
  await advanced.click()
  await expect(advanced).toHaveAttribute("aria-expanded", "false")
  await page.getByRole("button", { name: /Publicar tarjeta|Guardar bloqueada/ }).click()
  await expect(advanced).toHaveAttribute("aria-expanded", "true")
  await expect(second).toBeFocused()
  await expect(page.getByText("Ya hay otra sorpresa en el mismo sello")).toBeVisible()
})

test("las tarjetas comparten filas aunque varíen el título y el vencimiento", async ({ page }) => {
  const prisma = new PrismaClient()
  const marker = `Alineación ${randomUUID().slice(0, 8)}`
  const fields = { businessId: "business-local-fidelity", reward: "Café gratis", stampsRequired: 5 } as const
  const created: string[] = []
  try {
    for (const extra of [
      { name: `${marker} corta` },
      { name: `${marker} con un nombre largo que ocupa dos líneas en el listado`, stampsRequired: 12 },
      { name: `${marker} vence pronto`, expiresAt: new Date(Date.now() + 2 * 86_400_000) },
    ]) {
      const card = await prisma.loyaltyCard.create({ data: { ...fields, ...extra } })
      created.push(card.id)
    }

    await page.setViewportSize({ width: 1500, height: 1000 })
    await page.goto("/login")
    await page.getByLabel("Correo electrónico").fill("operator.local@dev.invalid")
    await page.getByRole("button", { name: "Continuar", exact: true }).click()
    await page.locator('input[name="password"]').fill("KodaLocal123!")
    await page.getByRole("button", { name: "Iniciar sesión" }).click()
    await expect(page.getByRole("heading", { name: "Panel" })).toBeVisible()

    await page.goto(`/dashboard/cards?q=${encodeURIComponent(marker)}`)
    const grid = page.locator("[data-card-grid]")
    const actions = grid.getByRole("link", { name: /^Ver tarjeta: / }).getByText("Ver tarjeta", { exact: true })
    await expect(actions).toHaveCount(3)
    await expect(grid.getByText(/Vence en /)).toBeVisible()
    const y = await actions.evaluateAll(links => links.map(link => link.getBoundingClientRect().top))
    expect(Math.max(...y) - Math.min(...y)).toBeLessThan(1)

    await page.setViewportSize({ width: 390, height: 844 })
    const mobile = page.getByRole("navigation", { name: "Navegación del panel" })
    await expect(mobile.getByRole("link", { name: "Abrir escáner" })).toBeVisible()
    const bounds = await mobile.locator("a, button").evaluateAll(items => items.map(item => ({
      width: item.getBoundingClientRect().width,
      labelBottom: item.lastElementChild!.getBoundingClientRect().bottom,
    })))
    expect(Math.max(...bounds.map(item => item.width)) - Math.min(...bounds.map(item => item.width))).toBeLessThan(1)
    expect(Math.max(...bounds.map(item => item.labelBottom)) - Math.min(...bounds.map(item => item.labelBottom))).toBeLessThan(1)
  } finally {
    try {
      await prisma.loyaltyCard.deleteMany({ where: { id: { in: created } } })
    } finally {
      await prisma.$disconnect()
    }
  }
})

test("el cliente se inscribe y el operador sella y canjea en Supabase local", async ({ page, browser, request }) => {
  const preview = await request.get("/opengraph-image")
  expect(preview.ok()).toBeTruthy()
  expect(preview.headers()["content-type"]).toContain("image/png")
  const apiDocument = await request.get("/api/openapi")
  expect(apiDocument.ok()).toBeTruthy()
  const spec = await apiDocument.json()
  expect(spec.openapi).toBe("3.1.0")
  expect(spec.paths["/api/join"]).toHaveProperty("post")

  const id = randomUUID()
  const email = `cliente-${id}@example.com`
  const name = `Cliente local ${id.slice(0, 8)}`
  const cardId = "card-local-fidelity"

  await page.goto(`/join/${cardId}`)
  await expect(page).toHaveTitle("Únete a Koda Local | Koda Fidelity")
  await page.getByLabel("Tu Nombre").fill(name)
  await page.getByLabel("Correo Electrónico").fill(email)
  await page.getByRole("button", { name: "Continuar al registro" }).click()
  await page.getByLabel("Contraseña", { exact: true }).fill("ClienteLocal123!")
  await page.getByLabel("Confirmar contraseña", { exact: true }).fill("ClienteLocal123!")
  await page.getByLabel("Confirmar contraseña", { exact: true }).press("Enter")
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click()

  const lookup = () => page.request.get("/api/join", { params: { email, cardId } })
  await expect.poll(async () => {
    const response = await lookup()
    return response.ok() ? (await response.json()).customers.length : response.status()
  }, { timeout: 15000 }).toBe(1)
  const ownMembership = await lookup()
  expect(ownMembership.headers()["cache-control"]).toContain("no-store")
  const { customers: [customer] } = await ownMembership.json()
  expect(customer.stamps).toBe(0)
  const inbox = await request.get(`${process.env.MAILPIT_URL}/api/v1/search`, {
    params: { query: `to:${email}` },
  })
  expect(inbox.ok()).toBeTruthy()
  expect((await inbox.json()).messages).toEqual([])

  const joinApi = /\/api\/join(?:\?|$)/
  let writesDuringLookupFailure = 0
  await page.route(joinApi, route => {
    if (route.request().method() === "POST") writesDuringLookupFailure += 1
    return route.fulfill({ status: 503, json: { error: "Service unavailable" } })
  })
  await page.goto(`/join/${cardId}`)
  await expect(page.getByRole("heading", { name: "No pudimos cargar la tarjeta" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Reintentar" })).toBeVisible()
  expect(writesDuringLookupFailure).toBe(0)
  await page.unroute(joinApi)
  await page.getByRole("link", { name: "Reintentar" }).click()
  await expect(page.getByRole("heading", { name: "No pudimos cargar la tarjeta" })).toBeHidden()

  const stamp = { headers: { "Idempotency-Key": randomUUID() }, data: { customerId: customer.id, type: "stamp" } }
  const anonymousStamp = await request.post("/api/stamps", stamp)
  expect(anonymousStamp.status()).toBe(401)
  expect(anonymousStamp.headers()["cache-control"]).toContain("no-store")
  expect((await page.request.post("/api/stamps", stamp)).status()).toBe(404)
  expect((await (await lookup()).json()).customers[0].stamps).toBe(0)

  const operator = await browser.newPage()
  try {
    await operator.goto("/login")
    await operator.getByLabel("Correo electrónico").fill("operator.local@dev.invalid")
    await operator.getByRole("button", { name: "Continuar", exact: true }).click()
    await operator.locator('input[name="password"]').fill("KodaLocal123!")
    await operator.getByRole("button", { name: "Iniciar sesión" }).click()
    await expect(operator.getByRole("heading", { name: "Panel" })).toBeVisible()
    await operator.reload()
    await expect(operator.getByRole("heading", { name: "Panel" })).toBeVisible()

    const operation = (type: "stamp" | "redeem", id = randomUUID()) => operator.request.post("/api/stamps", {
      headers: { "Idempotency-Key": id },
      data: { customerId: customer.id, type },
    })
    const stampId = randomUUID()
    for (const [type, balance, id] of [
      ["stamp", 1, stampId],
      ["stamp", 1, stampId],
      ["stamp", 2, randomUUID()],
      ["redeem", 0, randomUUID()],
    ] as const) {
      const response = await operation(type, id)
      expect(response.ok(), await response.text()).toBeTruthy()
      expect((await response.json()).customer.stamps).toBe(balance)
    }

    const response = await lookup()
    expect(response.ok()).toBeTruthy()
    expect((await response.json()).customers).toEqual([
      expect.objectContaining({ id: customer.id, stamps: 0 }),
    ])

    await operator.goto("/dashboard/customers")
    const row = operator.getByRole("row").filter({ hasText: name })
    await operator.setViewportSize({ width: 2560, height: 1080 })
    for (const action of ["Sellar", "Editar datos", "Archivar"]) {
      await expect(row.getByRole("button", { name: action, exact: true })).toBeVisible()
    }
    await expect(row.getByRole("button", { name: `Más acciones para ${name}` })).toBeHidden()
    await operator.setViewportSize({ width: 390, height: 844 })
    await expect(row.getByRole("button", { name: "Sellar", exact: true })).toBeVisible()
    await operator.getByRole("button", { name: `Más acciones para ${name}` }).click()
    await expect(operator.getByRole("menuitem", { name: "Sellar", exact: true })).toHaveCount(0)
    await expect(operator.getByRole("menuitem", { name: "Archivar", exact: true })).toBeVisible()
    await operator.getByRole("menuitem", { name: "Editar datos" }).click()
    const updatedName = `${name} Actualizado`
    await operator.getByLabel("Nombre", { exact: true }).fill(updatedName)
    await operator.getByRole("button", { name: "Guardar datos" }).click()
    await expect(operator.getByText(updatedName, { exact: true })).toBeVisible()
    expect((await (await lookup()).json()).customers).toEqual([
      expect.objectContaining({ id: customer.id, name: updatedName, stamps: 0 }),
    ])

    await operator.getByRole("button", { name: `Más acciones para ${updatedName}` }).click()
    await operator.getByRole("menuitem", { name: "Editar datos" }).click()
    await operator.getByLabel("Correo electrónico").fill(`corregido-${id}@example.com`)
    await operator.getByRole("button", { name: "Guardar datos" }).click()
    await expect(operator.getByRole("dialog", { name: "Editar datos" })).toBeHidden()
    expect((await (await lookup()).json()).customers).toEqual([])
  } finally {
    await operator.close()
  }
})

test("el cliente puede subir y quitar un avatar en Storage local", async ({ page }) => {
  const email = `avatar-${randomUUID()}@example.com`
  await page.goto("/signup")
  await page.getByLabel("Correo electrónico").fill(email)
  await page.getByLabel("Contraseña", { exact: true }).fill("ClienteLocal123!")
  await page.getByLabel("Confirmar contraseña", { exact: true }).fill("ClienteLocal123!")
  await page.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.getByText("Soy un cliente", { exact: true }).click()
  await page.getByLabel("Tu nombre").fill("Cliente avatar")
  await page.getByRole("button", { name: "Crear cuenta", exact: true }).click()
  await page.waitForURL("**/dashboard/my-cards")

  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "red" } }).png().toBuffer()
  const upload = await page.request.put("/api/customer/profile/avatar", {
    multipart: { file: { name: "avatar.png", mimeType: "image/png", buffer: png } },
  })
  expect(upload.ok(), await upload.text()).toBeTruthy()
  const { signedUrl } = await upload.json()
  expect(new URL(signedUrl).origin).toBe(process.env.NEXT_PUBLIC_SUPABASE_URL)
  const image = await page.request.get(signedUrl)
  expect(image.ok()).toBeTruthy()
  expect(image.headers()["content-type"]).toContain("image/webp")
  const removed = await page.request.delete("/api/customer/profile/avatar")
  expect(removed.ok(), await removed.text()).toBeTruthy()
  expect((await removed.json()).profile.avatarUrl).toBeNull()
  expect((await page.request.get(signedUrl)).ok()).toBeFalsy()
})

test("Auth entrega el correo de recuperación en Mailpit local", async ({ page, request }) => {
  const email = "operator.local@dev.invalid"
  const inbox = `${process.env.MAILPIT_URL}/api/v1/search`
  const messages = async () => {
    const response = await request.get(inbox, { params: { query: `to:${email}` } })
    expect(response.ok()).toBeTruthy()
    return (await response.json()).messages as { ID: string }[]
  }

  const existing = new Set((await messages()).map(message => message.ID))
  await page.goto("/login")
  await page.getByLabel("Correo electrónico").fill(email)
  await page.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.getByRole("button", { name: "¿Olvidaste tu contraseña?" }).click()
  await page.getByRole("button", { name: "Enviarme el enlace" }).click()
  await expect(page.getByRole("heading", { name: "Revisa tu correo" })).toBeVisible()

  await expect.poll(async () => {
    const message = (await messages()).find(candidate => !existing.has(candidate.ID))
    if (!message) return false
    const response = await request.get(`${process.env.MAILPIT_URL}/api/v1/message/${message.ID}`)
    expect(response.ok()).toBeTruthy()
    const body = await response.json()
    return String(body.HTML).includes("http://localhost:3000/auth/confirm")
  }).toBe(true)
  await page.getByRole("button", { name: "Volver al inicio de sesión" }).click()
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible()
})

test("la solicitud de demo llega a Mailpit y un reintento conserva el folio", async ({ page, request }) => {
  const business = `Demo local ${randomUUID()}`
  const keys: string[] = []
  await page.route("**/api/demo-requests", async route => {
    keys.push(route.request().headers()["idempotency-key"])
    if (keys.length !== 1) return route.continue()
    const sent = await route.fetch()
    expect(sent.status()).toBe(201)
    await route.fulfill({ status: 502, body: "" })
  })
  await page.goto("/#demo")
  const form = page.locator("#demo form")
  await form.getByLabel("Nombre completo").fill("Cliente de pruebas")
  await form.getByLabel("Negocio", { exact: true }).fill(business)
  await form.getByRole("combobox", { name: "Giro de negocio" }).click()
  await page.getByRole("option", { name: "Cafetería", exact: true }).click()
  await form.getByRole("combobox", { name: "Sucursales" }).click()
  await page.getByRole("option", { name: "1 sucursal", exact: true }).click()
  await form.getByLabel("Correo o WhatsApp").fill("demostracion@example.com")
  const submit = form.getByRole("button", { name: "Solicitar demo", exact: true })
  await submit.click()
  await expect(form.getByRole("alert")).toContainText("No pudimos enviar la solicitud")
  await expect(form.getByLabel("Negocio", { exact: true })).toHaveValue(business)
  await submit.click()
  await expect(page.getByText("Recibimos tu solicitud de demo.", { exact: false })).toBeVisible()

  expect(keys).toHaveLength(2)
  expect(keys[0]).toBe(keys[1])
  const result = await request.get(`${process.env.MAILPIT_URL}/api/v1/search`, {
    params: { query: `to:contacto@zivelo.dev message-id:demo-${keys[0]}@zivelo.dev` },
  })
  expect(result.ok()).toBeTruthy()
  const messages = (await result.json()).messages as { ID: string }[]
  expect(messages).toHaveLength(1)
  const details = await request.get(`${process.env.MAILPIT_URL}/api/v1/message/${messages[0].ID}`)
  expect((await details.json()).Text).toContain(business)
})

test("el alta pública oculta los motivos comerciales y el formulario de tarjetas no disponibles", async ({ page, request }) => {
  const prisma = new PrismaClient()
  const cardIds: string[] = []
  const cases = [
    { status: "ARCHIVED", isActive: false, expiresAt: null, title: "Esta tarjeta no está disponible" },
    { status: "LOCKED_BY_PLAN", isActive: false, expiresAt: null, title: "Esta tarjeta no está disponible" },
    { status: "ACTIVE", isActive: true, expiresAt: new Date("2020-01-01"), title: "Esta tarjeta no está disponible por ahora" },
  ] as const
  try {
    for (const { title, ...state } of cases) {
      const card = await prisma.loyaltyCard.create({ data: {
        ...state, businessId: "business-local-fidelity", name: "Prueba de disponibilidad", reward: "Premio de prueba",
      } })
      cardIds.push(card.id)
      await page.goto(`/join/${card.id}`)
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible()
      await expect(page.getByLabel("Tu Nombre")).toHaveCount(0)
      const data = await request.get(`/api/cards/${card.id}`)
      expect(data.ok()).toBeTruthy()
      expect(await data.json()).toEqual({ card: { available: false, reason: state.expiresAt ? "vencida" : "no-disponible" } })
      const og = await request.get(`/join/${card.id}/opengraph-image`)
      expect(og.ok()).toBeTruthy()
      expect(og.headers()["content-type"]).toContain("image/png")
    }
  } finally {
    try {
      await prisma.loyaltyCard.deleteMany({ where: { id: { in: cardIds } } })
    } finally {
      await prisma.$disconnect()
    }
  }
})

test("Marca conserva logos antiguos y sirve reemplazos desde Supabase Storage", async ({ page, request }) => {
  const prisma = new PrismaClient()
  const businessId = "business-local-fidelity"
  const cardId = "card-local-fidelity"
  const business = await prisma.business.findUniqueOrThrow({ where: { id: businessId } })
  const card = await prisma.loyaltyCard.findUniqueOrThrow({ where: { id: cardId } })
  const pixel = { width: 32, height: 32, channels: 3, background: "teal" } as const
  const dataUrl = async (background: string) => {
    const image = await sharp({ create: { ...pixel, background } }).png().toBuffer()
    return `data:image/png;base64,${image.toString("base64")}`
  }
  const legacy = await dataUrl("teal")
  let stored = ""
  try {
    await prisma.business.update({ where: { id: businessId }, data: { logoUrl: legacy } })
    await prisma.loyaltyCard.update({ where: { id: cardId }, data: { iconName: "logo" } })
    await page.goto("/login")
    await page.getByLabel("Correo electrónico").fill("operator.local@dev.invalid")
    await page.getByRole("button", { name: "Continuar", exact: true }).click()
    await page.locator('input[name="password"]').fill("KodaLocal123!")
    await page.getByRole("button", { name: "Iniciar sesión" }).click()
    await expect(page.getByRole("heading", { name: "Panel" })).toBeVisible()

    const publicCard = `/api/cards/${cardId}`
    expect((await (await request.get(publicCard)).json()).card.businessLogoUrl).toBe(legacy)
    const updateLogo = async (logoUrl: string) => {
      const result = await page.request.put("/api/business", { data: { logoUrl } })
      expect(result.ok(), await result.text()).toBeTruthy()
      return (await result.json()).business.logoUrl as string
    }
    const first = await updateLogo(await dataUrl("coral"))
    stored = first
    expect(first).toContain("/object/public/business-logos/")
    expect((await request.get(first)).headers()["content-type"]).toContain("image/png")
    stored = await updateLogo(legacy)
    expect(stored).not.toBe(first)
    expect((await request.get(first)).ok()).toBe(false)
    expect((await (await request.get(publicCard)).json()).card.businessLogoUrl).toBe(stored)

    await page.goto(`/dashboard/qr-codes/${cardId}`)
    const logo = page.locator(`img[src="${stored}"]`).first()
    await expect(logo).toBeVisible()
    await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(pixel.width)
    await page.evaluate(() => {
      window.open = () => null
      const click = HTMLAnchorElement.prototype.click
      HTMLAnchorElement.prototype.click = function () {
        if (this.download.endsWith(".pdf")) {
          document.body.dataset.generatedPdf = this.href
        } else {
          click.call(this)
        }
      }
    })
    await page.getByRole("button", { name: "Media Carta", exact: true }).click()
    await page.getByRole("button", { name: "Abrir PDF" }).click()
    await expect(page.locator("body")).toHaveAttribute("data-generated-pdf", /^blob:/)
    const pdf = await page.evaluate(async () => {
      const response = await fetch(document.body.dataset.generatedPdf!)
      return await response.text()
    })
    expect(pdf.slice(0, 5)).toBe("%PDF-")
    expect(pdf.match(/<<[^>]*\/Subtype \/Image[^>]*>>/g)).toEqual(expect.arrayContaining([
      expect.stringMatching(/\/Width 32\b[\s\S]*\/Height 32\b/),
    ]))
  } finally {
    try {
      if (stored) await page.request.put("/api/business", { data: { logoUrl: null }, timeout: 2000 })
    } finally {
      try {
        await prisma.$transaction([
          prisma.business.update({ where: { id: businessId }, data: { logoUrl: business.logoUrl } }),
          prisma.loyaltyCard.update({ where: { id: cardId }, data: { iconName: card.iconName } }),
        ])
      } finally {
        await prisma.$disconnect()
      }
    }
  }
})
