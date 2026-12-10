import { describe, expect, it } from "vitest"
import { secretoValido } from "@/lib/auth-security"

describe("secretoValido", () => {
  it("acepta solo la credencial exacta", () => {
    expect(secretoValido("clave-interna", "clave-interna")).toBe(true)
    expect(secretoValido("clave-internA", "clave-interna")).toBe(false)
    expect(secretoValido("clave", "clave-interna")).toBe(false)
  })

  it("rechaza si falta la credencial o no está configurada", () => {
    expect(secretoValido(null, "clave-interna")).toBe(false)
    expect(secretoValido("", "clave-interna")).toBe(false)
    expect(secretoValido("clave-interna", undefined)).toBe(false)
    expect(secretoValido(undefined, "")).toBe(false)
  })
})
