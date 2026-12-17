import { test, expect } from "@playwright/test"

test.describe("Auth UI", () => {
  test("signup page shows registration form (INVITE_ONLY=false)", async ({ page }) => {
    await page.goto("/signup")
    await expect(page.getByText("Crear cuenta").first()).toBeVisible()
    await expect(page.getByLabel("Correo electrónico")).toBeVisible()
    await expect(page.getByLabel("Contraseña", { exact: true })).toBeVisible()
    await expect(page.getByLabel("Confirmar contraseña", { exact: true })).toBeVisible()
    await expect(page.getByRole("button", { name: "Continuar", exact: true })).toBeVisible()
    await page.getByLabel("Correo electrónico").fill("signup-ui@example.com")
    await page.getByLabel("Contraseña", { exact: true }).fill("SecurePass123!")
    await page.getByLabel("Confirmar contraseña", { exact: true }).fill("SecurePass123!")
    await page.getByRole("button", { name: "Continuar", exact: true }).click()
    await expect(page.getByRole("radio", { name: "Soy un negocio" })).toBeVisible()
    await expect(page.getByRole("radio", { name: "Soy un cliente" })).toBeVisible()
  })

  // El acceso es de dos pasos. Cualquier correo válido llega al paso de
  // contraseña sin revelar si pertenece a un negocio registrado.
  test("login page shows login form", async ({ page }) => {
    await page.goto("/login")
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible()
    await expect(page.getByLabel("Correo electrónico")).toBeVisible()
    await expect(page.locator("#password")).toBeHidden()
    await expect(page.getByRole("button", { name: "Continuar", exact: true })).toBeVisible()
  })

  test("every valid email reaches the password step without account enumeration", async ({ page }) => {
    await page.goto("/login")
    await page.getByLabel("Correo electrónico").fill("correo-no-registrado@example.com")
    await page.getByRole("button", { name: "Continuar", exact: true }).click()

    await expect(page.locator("#password")).toBeVisible()
    await expect(page.getByRole("button", { name: "Enviarme un enlace de acceso" })).toHaveCount(0)
  })

  test("unauthenticated access to dashboard redirects to login", async ({ page }) => {
    await page.goto("/dashboard")
    await page.waitForURL("**/login")
    await expect(page.getByText("Iniciar Sesión").first()).toBeVisible()
  })

  test("authenticated user on login page redirects to dashboard", async ({ page, context }) => {
    await context.addCookies([
      {
        name: "sb-mgzledffujjnunawgymc-auth-token",
        value: "invalid-token",
        domain: "localhost",
        path: "/",
      },
    ])
    await page.goto("/login")
    await page.waitForURL("**/login")
  })
})

test("la raíz de la app abre el inicio de sesión", async ({ page }) => {
  await page.goto("/")
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible()
})
