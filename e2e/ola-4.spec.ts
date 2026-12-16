import { test, expect, type Page } from "@playwright/test"
import { verificarAreasTactiles } from "./areas-tactiles"

const ANCHOS = [
  { nombre: "movil", width: 375, height: 812 },
  { nombre: "tableta", width: 768, height: 1024 },
  { nombre: "escritorio", width: 1440, height: 900 },
]

async function desborda(page: Page): Promise<boolean> {
  return page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  )
}

test.describe("alta pública por QR", () => {
  for (const ancho of ANCHOS) {
    test.describe(`${ancho.nombre} (${ancho.width}px)`, () => {
      test.use({ viewport: { width: ancho.width, height: ancho.height } })

      test("el alta pública cabe y explica un enlace roto", async ({ page }) => {
        await page.goto("/join/esta-tarjeta-no-existe")
        await expect(
          page.getByRole("heading", { name: "Este enlace no lleva a ninguna tarjeta" }),
        ).toBeVisible({ timeout: 30000 })
        expect(await desborda(page), `el alta desborda en ${ancho.nombre}`).toBe(false)

        await verificarAreasTactiles(page, `el alta pública en ${ancho.nombre}`)
      })
    })
  }

  test("un enlace de alta inválido dice qué pasó, no que no existe la tarjeta", async ({ page }) => {
    await page.goto("/join/esta-tarjeta-no-existe")
    await expect(
      page.getByRole("heading", { name: "Este enlace no lleva a ninguna tarjeta" }),
    ).toBeVisible({ timeout: 30000 })
    // La regresión: los tres motivos salían bajo "Tarjeta no encontrada".
    await expect(page.locator("body").getByText("Tarjeta no encontrada")).toHaveCount(0)
    await expect(page.getByRole("link", { name: "Ir al inicio" })).toBeVisible()
  })
})
