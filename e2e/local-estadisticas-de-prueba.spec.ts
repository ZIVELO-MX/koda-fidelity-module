import { PrismaClient } from "@prisma/client"
import { expect, test, type Page } from "@playwright/test"
import { localDemoAccounts, localDemoBusinessId, localDemoPassword } from "../lib/local-demo-accounts"
import { desplazarMes, etiquetaDelMes, ultimoMesCerrado } from "../lib/resumen-mensual"

test.skip(process.env.KODA_LOCAL_ENVIRONMENT !== "true", "Ejecutar con pnpm local:test")

const prisma = new PrismaClient()
test.afterAll(() => prisma.$disconnect())
const [admin, sellador] = localDemoAccounts
const nombreDelMes = (mes: string) => new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", month: "long" }).format(new Date(`${mes}-15T12:00:00Z`))
const opcionDelMes = (mes: string) => etiquetaDelMes(mes).replace(/^./, c => c.toUpperCase())

async function login(page: Page, email: string) {
  await page.goto("/login")
  await page.getByLabel("Correo electrónico").fill(email)
  await page.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.locator('input[name="password"]').fill(localDemoPassword)
  await page.getByRole("button", { name: "Iniciar sesión" }).click()
  await page.waitForURL(/\/dashboard(?:\?|$)/)
}

async function cargar(page: Page) {
  await page.getByRole("button", { name: "Eventos" }).click()
  await page.getByRole("menuitem", { name: "Estadísticas de prueba" }).click()
  await expect(page.getByText("Estadísticas de prueba cargadas en Koda Local.").last()).toBeVisible()
}

/** Las tres primeras filas de «Tus clientes más frecuentes», en orden. */
async function ranking(page: Page) {
  const filas = page.locator("div").filter({ has: page.getByRole("heading", { name: "Tus clientes más frecuentes" }) }).last().getByRole("listitem")
  await expect(filas.first()).toBeVisible()
  return (await filas.allInnerTexts()).slice(0, 3).map(texto => texto.split("\n")[0])
}

const frecuentes = async (page: Page) => {
  const respuesta = await page.request.get("/api/dashboard/stats?days=30")
  expect(respuesta.status()).toBe(200)
  return respuesta.json() as Promise<Record<string, unknown> & { frequentCustomers: { name: string; visits: number }[] }>
}

test("Eventos → Estadísticas de prueba carga escenarios repetibles en Koda Local", async ({ page, browser }) => {
  await page.setViewportSize({ width: 1280, height: 1400 })
  const { timezone } = await prisma.business.findUniqueOrThrow({ where: { id: localDemoBusinessId }, select: { timezone: true } })
  const M = ultimoMesCerrado(new Date(), timezone)
  const [M1, M2, M3] = [1, 2, 3].map(n => desplazarMes(M, -n))
  const deOtros = () => prisma.stampLog.count({ where: { OR: [{ businessId: { not: localDemoBusinessId } }, { businessId: null }] } })
  const antes = await deOtros()

  await login(page, admin.email)
  // Dos cargas seguidas: la segunda reemplaza a la primera, no suma.
  await cargar(page)
  await cargar(page)
  expect(await prisma.stampLog.groupBy({ by: ["type"], where: { businessId: localDemoBusinessId }, _count: true, orderBy: { type: "asc" } }))
    .toEqual(expect.arrayContaining([{ type: "completion", _count: 36 }, { type: "redeem", _count: 36 }]))
  expect(await deOtros()).toBe(antes)

  await page.getByRole("button", { name: "Ver Estadísticas" }).last().click()
  await page.waitForURL(`**/dashboard/stats?mes=${M}#resumenes`)
  const seccion = page.getByRole("region", { name: "Resúmenes mensuales" })
  const anterior = nombreDelMes(M1)
  for (const texto of [
    `Sellos otorgados120+20% frente a ${anterior}`,
    `Tarjetas llenadas15+25% frente a ${anterior}`,
    `Recompensas canjeadas15+25% frente a ${anterior}`,
    "Tiempo para llenar una tarjeta7 díasMediana de 2 visitas · 15 tarjetas llenadas",
  ]) await expect(seccion).toContainText(texto)
  await expect(seccion.getByRole("button", { name: "Descargar PDF" })).toBeVisible()
  await seccion.screenshot({ path: test.info().outputPath("prueba-comparacion-mensual.png") })

  // El aviso del mes está en la campana del administrador.
  await page.getByRole("button", { name: /^Notificaciones/ }).first().click()
  await expect(page.getByRole("region", { name: "Resumen mensual" })).toContainText(etiquetaDelMes(M))
  await page.keyboard.press("Escape")

  const elegir = async (mes: string) => {
    await seccion.getByRole("combobox", { name: "Mes" }).click()
    await page.getByRole("option", { name: opcionDelMes(mes) }).click()
    await page.waitForURL(`**/dashboard/stats?mes=${mes}`)
  }
  await elegir(M2)
  await expect(seccion).toContainText("Tiempo para llenar una tarjeta—Muestra insuficiente: 9 de 10 tarjetas llenadas")
  await seccion.screenshot({ path: test.info().outputPath("prueba-muestra-insuficiente.png") })
  await elegir(M3)
  await expect(seccion).toContainText(`Sin actividad en ${etiquetaDelMes(M3)}`)
  await expect(seccion.getByRole("button", { name: "Descargar PDF" })).toHaveCount(0)

  // MET-06 en 30 días: Ana 8, Carla 6 y Bruno 6 (Carla vino más tarde). El administrador ve MET-07 y exporta.
  const delAdmin = await frecuentes(page)
  expect(delAdmin.frequentCustomers.slice(0, 3).map(({ name, visits }) => [name, visits])).toEqual([["Ana Torres", 8], ["Carla Ríos", 6], ["Bruno Salas", 6]])
  expect(delAdmin).toHaveProperty("toRecover")
  await page.goto("/dashboard/stats")
  expect(await ranking(page)).toEqual(["Ana Torres", "Carla Ríos", "Bruno Salas"])
  await expect(page.getByRole("button", { name: "Exportar CSV" })).toBeVisible()

  // El sellador ve los mismos nombres en Panel, sin exportar, sin MET-07 ni resumen mensual.
  const delSellador = await browser.newPage()
  await login(delSellador, sellador.email)
  const suyos = await frecuentes(delSellador)
  expect(suyos.frequentCustomers.slice(0, 3).map(({ name }) => name)).toEqual(["Ana Torres", "Carla Ríos", "Bruno Salas"])
  for (const campo of ["customers", "visits", "toRecover"]) expect(suyos).not.toHaveProperty(campo)
  await delSellador.goto(`/dashboard/stats?mes=${M}`)
  await delSellador.waitForURL(/\/dashboard$/)
  expect(await ranking(delSellador)).toEqual(["Ana Torres", "Carla Ríos", "Bruno Salas"])
  await delSellador.screenshot({ path: test.info().outputPath("prueba-panel-sellador.png"), fullPage: true })
  await expect(delSellador.getByRole("button", { name: "Exportar CSV" })).toHaveCount(0)
  await expect(delSellador.getByRole("region", { name: "Resúmenes mensuales" })).toHaveCount(0)
  await delSellador.getByRole("button", { name: /^Notificaciones/ }).first().click()
  await expect(delSellador.getByRole("region", { name: "Resumen mensual" })).toHaveCount(0)
  await delSellador.close()
})
