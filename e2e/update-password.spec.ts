import { test, expect } from "@playwright/test"

/**
 * A la pantalla de contraseña solo se llega con el enlace de recuperación, que
 * no exige sesión. Aquí no se envía el formulario: el token es inventado. Lo
 * que se comprueba es lo que la pantalla enseña y cuándo deja guardar.
 */
const RECUPERACION = "/dashboard/update-password?reason=recovery&token=e2e"

test.describe("Cambio de contraseña", () => {
  test("sin el enlace de recuperación ni sesión no se llega: manda al acceso", async ({ page }) => {
    await page.goto("/dashboard/update-password")
    await page.waitForURL("**/login", { timeout: 60000 })
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible()
  })

  test("con el enlace pide la contraseña nueva y nada más", async ({ page }) => {
    await page.goto(RECUPERACION)

    await expect(page.getByRole("heading", { name: "Crea una contraseña nueva" })).toBeVisible()
    await expect(page.getByLabel(/apodo/i)).toHaveCount(0)
  })

  test("el dato del enlace sale de la dirección y no hace falta para guardar", async ({ page }) => {
    await page.goto(RECUPERACION)
    await expect(page).toHaveURL(/\/dashboard\/update-password\?reason=recovery$/)
    await expect(page.locator('input[name="recoveryToken"]')).toHaveValue("e2e")

    await page.reload()
    await expect(page.getByRole("heading", { name: "Abre otra vez el enlace" })).toBeVisible()
  })

  test("las reglas se ven mientras se escribe, no al ser rechazado", async ({ page }) => {
    await page.goto(RECUPERACION)

    await page.getByLabel("Contraseña nueva").fill("a")
    await expect(page.getByText("Una letra mayúscula (A–Z)")).toBeVisible()
    await expect(page.getByRole("button", { name: /guardar/i })).toBeDisabled()
  })

  test("no deja guardar una contraseña que el registro rechazaría", async ({ page }) => {
    await page.goto(RECUPERACION)

    // Ocho caracteres y nada más: lo que esta pantalla aceptaba antes.
    await page.getByLabel("Contraseña nueva").fill("contrasena")
    await page.getByLabel("Confirmar contraseña").fill("contrasena")
    await expect(page.getByRole("button", { name: /guardar/i })).toBeDisabled()
  })

  test("avisa cuando las dos no son iguales, antes de enviar", async ({ page }) => {
    await page.goto(RECUPERACION)

    await page.getByLabel("Contraseña nueva").fill("Password1!")
    await page.getByLabel("Confirmar contraseña").fill("Password2!")

    await expect(page.getByText("Las dos contraseñas no son iguales.")).toBeVisible()
    await expect(page.getByRole("button", { name: /guardar/i })).toBeDisabled()
  })

  test("con las reglas cumplidas e iguales, deja guardar", async ({ page }) => {
    await page.goto(RECUPERACION)

    await page.getByLabel("Contraseña nueva").fill("Password1!")
    await page.getByLabel("Confirmar contraseña").fill("Password1!")

    await expect(page.getByRole("button", { name: /guardar/i })).toBeEnabled()
  })
})
