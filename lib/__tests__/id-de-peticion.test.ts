import { describe, expect, it } from "vitest"
import { idDePeticion } from "@/lib/id-de-peticion"

describe("idDePeticion", () => {
  it("conserva un identificador con forma válida", () => {
    expect(idDePeticion("req-e2e-500")).toBe("req-e2e-500")
    expect(idDePeticion("2b7c1f0e-8a1d-4c55-9f00-6d2d1c7e3a11")).toBe("2b7c1f0e-8a1d-4c55-9f00-6d2d1c7e3a11")
  })

  it("genera uno nuevo si falta, es enorme o trae texto arbitrario", () => {
    const uuid = /^[0-9a-f-]{36}$/
    expect(idDePeticion(null)).toMatch(uuid)
    expect(idDePeticion("x".repeat(129))).toMatch(uuid)
    expect(idDePeticion("<script>alert(1)</script>")).toMatch(uuid)
    expect(idDePeticion("Contacta a soporte en evil.example")).toMatch(uuid)
  })
})
