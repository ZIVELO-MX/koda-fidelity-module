import { readFile } from "node:fs/promises"
import { PrismaClient } from "@prisma/client"
import { expect, test, type Page } from "@playwright/test"
import { createAdminClient } from "../lib/supabase-admin"
import { localDemoPassword } from "../lib/local-demo-accounts"
import { desplazarMes, etiquetaDelMes, ultimoMesCerrado } from "../lib/resumen-mensual"
import { cuentasDeEstadisticas, prepararEstadisticasLocales } from "../scripts/estadisticas-local"

test.skip(process.env.KODA_LOCAL_ENVIRONMENT !== "true", "Ejecutar con pnpm local:test")

const ZONA = "America/Mexico_City"
const NEGOCIO = "business-local-mensual"
const prisma = new PrismaClient()

test.beforeAll(async () => {
  await prepararEstadisticasLocales(prisma, createAdminClient().auth.admin)
})
test.afterAll(() => prisma.$disconnect())

async function login(page: Page, email: string) {
  await page.goto("/login")
  await page.getByLabel("Correo electrónico").fill(email)
  await page.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.locator('input[name="password"]').fill(localDemoPassword)
  await page.getByRole("button", { name: "Iniciar sesión" }).click()
  await page.waitForURL(/\/dashboard(?:\?|$)/)
}

test("la campana abre el resumen del mes, que no cambia aunque se borren datos", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 })
  const mes = ultimoMesCerrado(new Date(), ZONA)
  const anterior = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", month: "long" }).format(new Date(`${desplazarMes(mes, -1)}-15T12:00:00Z`))
  await login(page, cuentasDeEstadisticas.mensual.email)

  await page.getByRole("button", { name: "Notificaciones, 1 sin leer" }).click()
  await expect(page.getByText("Ya está disponible el resumen de tu mes")).toBeVisible()
  await page.getByRole("link", { name: "Ver resumen" }).click()
  await page.waitForURL(`**/dashboard/stats?mes=${mes}#resumenes`)

  const seccion = page.getByRole("region", { name: "Resúmenes mensuales" })
  const cifras = [
    `Sellos otorgados61+408% frente a ${anterior}`,
    `Tarjetas llenadas13Antes: 0 en ${anterior}`,
    `Recompensas canjeadas10Antes: 0 en ${anterior}`,
    "Tiempo para llenar una tarjeta8 díasMediana de 5 visitas · 13 tarjetas llenadas",
    `Zona horaria del negocio: ${ZONA}`,
  ]
  for (const texto of cifras) await expect(seccion).toContainText(texto)
  await expect(page.getByRole("button", { name: "Notificaciones", exact: true })).toBeVisible()

  // La instantánea guarda lo mismo que se ve.
  const guardada = await prisma.monthlySummary.findUniqueOrThrow({ where: { businessId_month: { businessId: NEGOCIO, month: mes } } })
  expect(guardada.data).toMatchObject({ totals: { stamps: 61, completedCards: 13, redemptions: 10 }, previous: { stamps: 12, completedCards: 0, redemptions: 0 }, timeToComplete: { days: 8, visits: 5, sample: 13 } })
  await seccion.screenshot({ path: test.info().outputPath("escritorio-resumen-mensual.png") })

  // Mismo corte en el PDF: cuatro páginas, con nombre del mes.
  const descarga = page.waitForEvent("download")
  await seccion.getByRole("button", { name: "Descargar PDF" }).click()
  const archivo = await descarga
  expect(archivo.suggestedFilename()).toBe(`resumen-${mes}.pdf`)
  const pdf = await readFile(await archivo.path(), "latin1")
  expect(pdf.startsWith("%PDF")).toBe(true)
  expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(4)
  await archivo.saveAs(test.info().outputPath(`resumen-${mes}.pdf`))

  // Borrar tres clientes con su historial no cambia el mes cerrado, ni el aviso vuelve.
  const borrados = [1, 2, 3].map(i => `cust-mensual-puntual${i}`)
  await prisma.stampLog.deleteMany({ where: { customerId: { in: borrados } } })
  await prisma.customer.deleteMany({ where: { id: { in: borrados } } })
  expect(await prisma.stampLog.count({ where: { businessId: NEGOCIO, type: "completion", createdAt: { gte: new Date((guardada.data as { from: string }).from) } } })).toBe(10)
  await page.reload()
  for (const texto of cifras) await expect(seccion).toContainText(texto)
  await expect(page.getByRole("button", { name: "Notificaciones", exact: true })).toBeVisible()

  // Un mes sin actividad sigue en el selector, con Empty y sin PDF.
  const vacio = desplazarMes(mes, -2)
  await seccion.getByRole("combobox", { name: "Mes" }).click()
  await page.getByRole("option", { name: etiquetaDelMes(vacio).replace(/^./, c => c.toUpperCase()) }).click()
  await page.waitForURL(`**/dashboard/stats?mes=${vacio}`)
  await expect(seccion).toContainText(`Sin actividad en ${etiquetaDelMes(vacio)}`)
  await expect(seccion.getByRole("button", { name: "Descargar PDF" })).toHaveCount(0)
  expect(await prisma.monthlySummary.count({ where: { businessId: NEGOCIO, month: vacio } })).toBe(0)

  // Alto de sobra para que la barra inferior fija no tape la sección en la captura.
  await page.setViewportSize({ width: 390, height: 1300 })
  await page.goto(`/dashboard/stats?mes=${mes}#resumenes`)
  await expect(seccion).toContainText("Sellos otorgados61")
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await seccion.screenshot({ path: test.info().outputPath("movil-resumen-mensual.png") })
})

test("con el resumen apagado no hay sección, aviso ni instantánea", async ({ page }) => {
  await login(page, cuentasDeEstadisticas.conDatos.email)
  await page.goto("/dashboard/stats")
  await expect(page).toHaveURL(/\/dashboard\/stats$/)
  await expect(page.getByRole("region", { name: "Resúmenes mensuales" })).toHaveCount(0)
  await expect(page.getByText("Ya está disponible el resumen de tu mes")).toHaveCount(0)
  expect(await prisma.monthlySummary.count({ where: { businessId: "business-local-estadisticas" } })).toBe(0)
})
