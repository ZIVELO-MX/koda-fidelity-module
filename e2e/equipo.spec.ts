import { expect, test, type Page } from "@playwright/test"
import { prisma } from "../lib/prisma"

// Recorre con el simulador de Core el alta de un negocio, la invitación de una
// persona, su entrada y la pérdida de acceso inmediata al retirarla.
const clave = "Prueba!2026"
const unico = Date.now()
const correo = (persona: string) => `${persona}-${unico}@example.test`

async function entrar(page: Page, persona: string) {
  await page.goto("/login")
  await page.getByLabel("Correo electrónico").fill(correo(persona))
  await page.getByRole("button", { name: /continuar/i }).click()
  await page.getByLabel("Contraseña", { exact: true }).fill(clave)
  await page.getByRole("button", { name: /iniciar sesión|entrar/i }).click()
  await page.waitForURL(url => url.pathname !== "/login")
}

test("un administrador invita, la persona entra y pierde el acceso al retirarla", async ({ browser, baseURL }) => {
  const core = (path: string, options: { data?: object; cookie?: string; method?: string }) => fetch(`http://localhost:3100${path}`, {
    method: options.method ?? "POST", headers: { origin: baseURL!, "content-type": "application/json", cookie: options.cookie ?? "" },
    body: options.data && JSON.stringify(options.data),
  })
  // El negocio nace en Core y Fidelity; el alta guiada tiene sus propias pruebas.
  await core("/v1/session/signup", { data: { email: correo("ana"), password: clave, name: "Ana" } })
  const sesion = await core("/v1/session/login", { data: { email: correo("ana"), password: clave } })
  const cookie = sesion.headers.getSetCookie()[0].split(";")[0]
  await core("/v1/businesses", { cookie, data: { name: "Café E2E" } })

  const ana = await (await browser.newContext()).newPage()
  await entrar(ana, "ana")
  await ana.goto("/onboarding/koda")
  await ana.getByRole("button", { name: /Continuar con Café E2E/ }).click()
  await ana.waitForURL("**/onboarding")
  await prisma.onboardingProgress.updateMany({ where: { user: { email: correo("ana") } }, data: { status: "ACTIVE" } })
  await ana.goto("/dashboard/team")
  await ana.getByRole("button", { name: "Invitar" }).click()
  await ana.getByLabel("Correo electrónico").fill(correo("luz"))
  await ana.getByRole("button", { name: "Crear enlace" }).click()
  const enlace = await ana.getByLabel("Enlace de invitación").inputValue()

  const luz = await (await browser.newContext()).newPage()
  await luz.goto(enlace)
  await expect(luz).toHaveURL(/\/invitacion$/)
  await luz.getByRole("link", { name: "Crear cuenta" }).click()
  await luz.getByLabel("Tu nombre").fill("Luz")
  await luz.getByLabel("Correo electrónico").fill(correo("luz"))
  await luz.getByLabel("Contraseña", { exact: true }).fill(clave)
  await luz.getByRole("button", { name: "Crear cuenta" }).click()
  await luz.getByRole("button", { name: "Unirme al equipo" }).click()
  await luz.waitForURL(/\/(dashboard|onboarding)?$/)
  const suNegocio = () => luz.request.get("/api/join?id=inexistente").then(respuesta => respuesta.json())
  expect((await suNegocio()).error).toBe("Cliente no encontrado")
  expect((await luz.request.get("/api/users")).status()).toBe(403)

  await ana.goto("/dashboard/team")
  await ana.getByRole("button", { name: "Eliminar a Luz" }).filter({ visible: true }).click()
  await ana.getByRole("button", { name: "Eliminar", exact: true }).click()
  await expect(ana.getByText(correo("luz")).filter({ visible: true })).toHaveCount(0)
  expect((await suNegocio()).error).toBe("Tu cuenta no tiene acceso al panel de un negocio.")
})
