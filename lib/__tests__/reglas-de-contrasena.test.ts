import { describe, expect, it } from "vitest"
import { cumpleLasReglas } from "@/lib/reglas-de-contrasena"
import { authPolicy } from "@/local/koda-core-mock/team.mjs"

describe("reglas de contraseña", () => {
  it.each([["Password1!", true], ["contrasena", false], ["Corta1!", false], ["Passwordlarga", false], ["", false]])(
    "aplica las que publica Core: %s", (clave, cumple) => {
      expect(cumpleLasReglas(authPolicy.passwordRules, clave)).toBe(cumple)
    },
  )

  it("sin reglas no bloquea la pantalla: Core rechaza lo que no cumpla", () => {
    expect(cumpleLasReglas([], "corta")).toBe(true)
  })
})
