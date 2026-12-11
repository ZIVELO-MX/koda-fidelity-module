import { readFile } from "node:fs/promises"
import { PrismaClient } from "@prisma/client"
import { expect, test, type Page } from "@playwright/test"
import { createAdminClient } from "../lib/supabase-admin"
import { localDemoPassword } from "../lib/local-demo-accounts"
import { desplazarFechaLocal, fechaLocal } from "../lib/dia-local"
import { cuentasDeEstadisticas, prepararEstadisticasLocales } from "../scripts/estadisticas-local"

test.skip(process.env.KODA_LOCAL_ENVIRONMENT !== "true", "Ejecutar con pnpm local:test")

const ZONA = "America/Mexico_City"

// El fixture es relativo a hoy: se vuelve a preparar para que las cifras no
// dependan del día en que se corrió `local:setup`.
test.beforeAll(async () => {
  const prisma = new PrismaClient()
  try {
    await prepararEstadisticasLocales(prisma, createAdminClient().auth.admin)
  } finally {
    await prisma.$disconnect()
  }
})

async function login(page: Page, email: string) {
  await page.goto("/login")
  await page.getByLabel("Correo electrónico").fill(email)
  await page.getByRole("button", { name: "Continuar", exact: true }).click()
  await page.locator('input[name="password"]').fill(localDemoPassword)
  await page.getByRole("button", { name: "Iniciar sesión" }).click()
  await page.waitForURL(/\/dashboard(?:\?|$)/)
}

const estadisticas = async (page: Page, dias: number) => {
  const respuesta = await page.request.get(`/api/dashboard/stats?days=${dias}`)
  expect(respuesta.status()).toBe(200)
  return respuesta.json()
}

test("las cifras salen de la zona del negocio y coinciden con la vista y el CSV", async ({ page }) => {
  // Alto suficiente para que el encabezado fijo no tape la sección en las capturas.
  await page.setViewportSize({ width: 1280, height: 1200 })
  await login(page, cuentasDeEstadisticas.conDatos.email)

  // 30 días: dos periodos comparables, sellos repetidos, canjes y cohorte suficiente.
  const treinta = await estadisticas(page, 30)
  expect(treinta.period.timezone).toBe(ZONA)
  expect(treinta.totals).toMatchObject({ stamps: 17, redemptions: 2, completedCycles: 2, redemptionRate: 1 })
  expect(treinta.previousTotals).toEqual({ stamps: 15, redemptions: 0, completedCycles: 0 })
  expect(treinta.customers).toEqual({ registered: 17, registeredAtStart: 16, newInPeriod: 1, withActiveMembership: 16, withVisits: 8, withVisitsPrevious: 15 })
  expect(treinta.visits).toEqual({ total: 15, previous: 15, interval: { days: 14, sample: 15 }, previousInterval: { days: null, sample: 2 } })
  expect(treinta.retention).toEqual({ cohort: 13, returned: 6, rate: 6 / 13 })
  // MET-06: las dos membresías de Ana son una persona; el canje de José es visita.
  expect(treinta.frequentCustomers.slice(0, 3)).toEqual([
    { name: "Ana Núñez", cards: 'Café de la casa, Postres "de temporada", fríos', visits: 5 },
    { name: 'José "Pepe" Ruiz', cards: "Café de la casa", visits: 3 },
    { name: "Sofía Ortega", cards: "Café de la casa", visits: 2 },
  ])
  expect(treinta.frequentCustomers).toHaveLength(5)
  // Aquí nadie lleva el doble de su ritmo sin venir ni hay sellos con meta registrada.
  expect(treinta.toRecover).toEqual([])
  expect(treinta.rewardEffect.visible).toBe(false)

  // 7 días: 23:30 y 00:10 locales son dos visitas (en UTC serían una) y la muestra no alcanza.
  const siete = await estadisticas(page, 7)
  expect(siete.totals).toMatchObject({ stamps: 5, redemptions: 1, completedCycles: 0, redemptionRate: null })
  expect(siete.previousTotals).toEqual({ stamps: 0, redemptions: 1, completedCycles: 0 })
  expect(siete.visits).toEqual({ total: 5, previous: 1, interval: { days: null, sample: 5 }, previousInterval: { days: null, sample: 1 } })
  expect(siete.retention).toEqual({ cohort: 0, returned: 0, rate: null })
  const hoy = fechaLocal(new Date(), ZONA)
  const serie = Object.fromEntries(siete.daily.map((d: { date: string; stamps: number }) => [d.date, d.stamps]))
  expect([serie[desplazarFechaLocal(hoy, -3)], serie[desplazarFechaLocal(hoy, -2)]]).toEqual([1, 2])

  const noventa = await estadisticas(page, 90)
  expect(noventa.visits).toEqual({ total: 33, previous: 0, interval: { days: 20, sample: 17 }, previousInterval: { days: null, sample: 0 } })
  expect(noventa.customers).toMatchObject({ registered: 17, registeredAtStart: 1, newInPeriod: 16, withVisits: 16 })

  await page.goto("/dashboard/stats")
  const resultados = page.locator('[data-slot="period-results"]')
  await expect(resultados).toContainText(`Zona horaria del negocio: ${ZONA}`)
  await expect(resultados).toContainText("Sellos otorgados17+13% frente a los 30 días anteriores")
  await expect(resultados).toContainText("Recompensas canjeadas2Antes: 0 en los 30 días anteriores")
  const clientes = page.getByRole("region", { name: "Clientes y visitas" })
  await expect(clientes).toContainText("Clientes registrados17Acumulado al cierre del periodo: 1 nuevo · 16 con membresía vigente hoy")
  await expect(clientes).toContainText("Clientes con visitas8")
  await expect(clientes).toContainText("−47% frente a los 30 días anteriores")
  await expect(clientes).toContainText("Visitas15Una por cliente y día localIgual que los 30 días anteriores")
  await expect(clientes).toContainText("Días entre visitas14 díasMediana de 15 intervalos")
  await expect(clientes).toContainText("Clientes nuevos que volvieron46%6 de 13 clientes con primera visita del")
  await expect(resultados).toContainText("Tus clientes más frecuentes")
  await expect(resultados).toContainText("Ana NúñezCafé de la casa, Postres \"de temporada\", fríos5 visitas")
  await page.screenshot({ path: test.info().outputPath("escritorio-30-dias.png"), fullPage: true })

  const descarga = page.waitForEvent("download")
  await page.getByRole("button", { name: "Exportar CSV" }).click()
  const archivo = await descarga
  const desde = desplazarFechaLocal(hoy, -29)
  expect(archivo.suggestedFilename()).toBe(`estadisticas-${desde}-a-${hoy}.csv`)
  const csv = await readFile(await archivo.path(), "utf8")
  const rango = `${desde},${hoy},${ZONA}`
  expect(csv.startsWith("﻿Sección,Indicador,Valor,Periodo anterior,Desde,Hasta,Zona horaria,Nota\r\n")).toBe(true)
  for (const fila of [
    `Resumen,Sellos otorgados,17,15,${rango},`,
    `Resumen,Recompensas canjeadas,2,0,${rango},`,
    `Resumen,Tarjetas llenadas,2,0,${rango},`,
    `Resumen,Canje por tarjeta llena (%),100,,${rango},`,
    `Resumen,Clientes registrados (acumulado),17,16,${rango},Anterior: acumulado al inicio del periodo`,
    `Resumen,Clientes con visitas,8,15,${rango},`,
    `Resumen,Visitas,15,15,${rango},`,
    `Resumen,Días entre visitas (mediana),14,,${rango},Muestra: 15 intervalos`,
    `Resumen,Clientes nuevos que volvieron (%),46,,${rango},6 de 13 clientes con primera visita en el periodo anterior`,
    `Por tarjeta,"Sellos · Postres ""de temporada"", fríos",1,,${rango},`,
    `Por tarjeta,Canjes · Café de la casa,2,,${rango},`,
    `Clientes frecuentes,"Ana Núñez · Café de la casa, Postres ""de temporada"", fríos",5,,${rango},Visitas`,
  ]) expect(csv.split("\r\n")).toContain(fila)

  // Teclado: la flecha elige 7 días, el foco se queda en el selector y la muestra insuficiente se nombra.
  await page.getByRole("radio", { name: "30 días" }).focus()
  await page.keyboard.press("ArrowLeft")
  const sieteDias = page.getByRole("radio", { name: "7 días" })
  await expect(sieteDias).toBeFocused()
  await expect(page.getByRole("status")).toContainText("Consultando la actividad de los últimos 7 días…")
  const programa = page.locator('section[aria-labelledby="metricas-titulo"]')
  await programa.screenshot({ path: test.info().outputPath("escritorio-cargando.png"), animations: "disabled" })
  await expect(clientes).toContainText("Visitas5Una por cliente y día localAntes: 1 en los 7 días anteriores")
  await expect(clientes).toContainText("Muestra insuficiente: 5 de 10 intervalos")
  await expect(clientes).toContainText("Sin clientes nuevos en los 7 días anteriores")
  await expect(sieteDias).toBeFocused()
  await programa.screenshot({ path: test.info().outputPath("escritorio-7-dias.png") })
})

test("móvil, movimiento reducido y error con reintento", async ({ browser }) => {
  const contexto = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", locale: "es-MX" })
  const page = await contexto.newPage()
  await login(page, cuentasDeEstadisticas.conDatos.email)
  await page.goto("/dashboard/stats")
  const clientes = page.getByRole("region", { name: "Clientes y visitas" })
  await expect(clientes).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(await page.locator('[data-slot="period-results"]').evaluate(el => getComputedStyle(el).animationName)).toBe("none")
  await page.screenshot({ path: test.info().outputPath("movil-30-dias.png"), fullPage: true })

  // Contraste WCAG de las notas y del periodo elegido; el canvas convierte oklch a sRGB.
  const contraste = await page.evaluate(() => {
    const rgb = (color: string) => {
      const lienzo = document.createElement("canvas").getContext("2d")!
      lienzo.fillStyle = color
      lienzo.fillRect(0, 0, 1, 1)
      return [...lienzo.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }
    const luz = (color: string) => {
      const [r, g, b] = rgb(color).map(c => c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const razon = (a: string, b: string) => {
      const [claro, oscuro] = [luz(a), luz(b)].sort((x, y) => y - x)
      return (claro + 0.05) / (oscuro + 0.05)
    }
    const fondo = getComputedStyle(document.querySelector('section[aria-labelledby="metricas-titulo"]')!).backgroundColor
    const nota = getComputedStyle(document.querySelector('[data-slot="period-results"] dd.text-muted-foreground')!).color
    const elegido = getComputedStyle(document.querySelector('[role="radio"][aria-checked="true"]')!)
    return { nota: razon(nota, fondo), periodo: razon(elegido.color, elegido.backgroundColor) }
  })
  test.info().annotations.push({ type: "contraste", description: JSON.stringify(contraste) })
  expect(contraste.nota).toBeGreaterThanOrEqual(4.5)

  await page.route("**/api/dashboard/stats?days=90", ruta => ruta.fulfill({ status: 500, json: { error: "Internal server error", code: "KF-SYS-001", action: "Inténtalo de nuevo más tarde.", requestId: "req-e2e-500", retryable: true } }))
  await page.getByRole("radio", { name: "90 días" }).click()
  // Next también tiene un `role="alert"`: el anunciador de rutas.
  await expect(page.getByRole("alert").filter({ hasText: "req-e2e-500" })).toBeVisible()
  await page.unroute("**/api/dashboard/stats?days=90")
  await page.getByRole("button", { name: /reintentar/i }).click()
  await expect(clientes).toContainText("Visitas33")
  await contexto.close()
})

test("cerca del premio vuelven antes y la lista por recuperar sale a hoy", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } })
  await login(page, cuentasDeEstadisticas.premio.email)
  const datos = await estadisticas(page, 30)
  expect(datos.rewardEffect).toEqual({ near: { days: 4, sample: 12 }, rest: { days: 7, sample: 12 }, visible: true })
  // Rosa está de baja y Pedro pasa de 90 días.
  expect(datos.toRecover).toEqual([
    { name: "Lupita Gómez", card: "Café de diario", daysAway: 26, missing: 2 },
    { name: "Juan Pérez", card: "Café de diario", daysAway: 46, missing: 7 },
  ])
  // No depende del periodo elegido.
  const siete = await estadisticas(page, 7)
  expect([siete.rewardEffect, siete.toRecover]).toEqual([datos.rewardEffect, datos.toRecover])

  await page.goto("/dashboard/stats")
  await expect(page.getByRole("region", { name: "Clientes y visitas" })).toContainText("Cerca del premio vuelven en4 díasCuando les faltan 1 o 2 sellos; con 3 o más, en 7 días.")
  const lista = page.getByRole("region", { name: "Por recuperar (2)" })
  await expect(lista).toContainText("Lupita GómezCafé de diario · le faltan 2 sellos")
  await expect(lista).toContainText("hace 46 días")
  await page.screenshot({ path: test.info().outputPath("escritorio-premio-y-recuperar.png"), fullPage: true })

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(lista).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  // La página desplaza un contenedor interno: la captura de página completa repetiría el encabezado.
  await lista.screenshot({ path: test.info().outputPath("movil-por-recuperar.png") })
  await page.close()
})

test("permisos por rol y por negocio", async ({ browser, request }) => {
  expect((await request.get("/api/dashboard/stats?days=30")).status()).toBe(401)

  const vacio = await browser.newPage()
  await login(vacio, cuentasDeEstadisticas.vacio.email)
  const propias = await estadisticas(vacio, 30)
  expect(propias.totals).toMatchObject({ stamps: 0, redemptions: 0, completedCycles: 0 })
  expect(propias.customers).toMatchObject({ registered: 0, withVisits: 0 })
  expect(propias.visits.total).toBe(0)
  await vacio.goto("/dashboard/stats")
  await expect(vacio.getByText("Todavía no hay movimiento en estos 30 días")).toBeVisible()
  await expect(vacio.getByRole("region", { name: "Clientes y visitas" })).toHaveCount(0)
  await vacio.screenshot({ path: test.info().outputPath("negocio-vacio.png"), fullPage: true })

  // El sellador conserva el histórico del Panel y su API, pero no Estadísticas ni el CSV.
  const sellador = await browser.newPage()
  await login(sellador, "seller.local@dev.invalid")
  const delSellador = await sellador.request.get("/api/dashboard/stats?days=30")
  expect(delSellador.status()).toBe(200)
  const cuerpo = await delSellador.json()
  for (const campo of ["customers", "visits", "retention", "rewardEffect", "toRecover"]) expect(cuerpo).not.toHaveProperty(campo)
  expect(Array.isArray(cuerpo.frequentCustomers)).toBe(true)
  await sellador.goto("/dashboard/stats")
  await sellador.waitForURL(/\/dashboard$/)
  await expect(sellador.getByRole("heading", { name: "Cómo va tu programa" })).toBeVisible()
  await expect(sellador.getByRole("button", { name: "Exportar CSV" })).toHaveCount(0)
})
