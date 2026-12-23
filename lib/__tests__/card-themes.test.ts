import { describe, expect, it, vi } from "vitest"
import { listActiveThemes, resolveFinish, resolveTheme } from "../card-themes"
import { ICONOS_POR_GIRO, NOMBRES_DE_TEMA, suggestedColors } from "../qr-patterns"
import { iconosDelTema, nombreDeTema } from "../temas-de-tarjeta"

function dbWith(theme: unknown) {
  return { loyaltyTheme: { findFirst: vi.fn().mockResolvedValue(theme) } } as never
}

describe("card theme contract", () => {
  it("lists only active themes with the public catalog fields", async () => {
    const findMany = vi.fn().mockResolvedValue([{ id: "theme-cafe", code: "cafeteria", plan: "LITE" }])
    await expect(listActiveThemes({ loyaltyTheme: { findMany } } as never)).resolves.toEqual([{ id: "theme-cafe", code: "cafeteria", plan: "LITE" }])
    expect(findMany).toHaveBeenCalledWith({
      where: { isActive: true },
      select: { id: true, code: true, plan: true },
      orderBy: [{ plan: "asc" }, { code: "asc" }],
    })
  })

  it("returns no theme when the card leaves it unset", async () => {
    await expect(resolveTheme(dbWith(null), undefined, "LITE")).resolves.toEqual({ selectedThemeId: null, effectiveThemeId: null, themeLocked: false })
  })

  it("resolves a theme by stable code", async () => {
    await expect(resolveTheme(dbWith({ id: "theme-cafe", code: "cafeteria", plan: "LITE", isActive: true }), "cafeteria", "LITE")).resolves.toEqual({ selectedThemeId: "theme-cafe", effectiveThemeId: "theme-cafe", themeLocked: false })
  })

  it("allows a Lite card to repeat its own icon", async () => {
    const theme = { id: "theme-icono-tarjeta", code: "icono-tarjeta", plan: "LITE", isActive: true }
    await expect(resolveTheme(dbWith(theme), theme.code, "LITE")).resolves.toMatchObject({
      selectedThemeId: theme.id, effectiveThemeId: theme.id, themeLocked: false,
    })
  })

  it("keeps a Pro selection while falling back to the business color for Lite", async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: "theme-pro", code: "pro", plan: "PRO", isActive: true })
    await expect(resolveTheme({ loyaltyTheme: { findFirst } } as never, "pro", "LITE")).rejects.toThrow("no puede guardarse con el plan Lite")
    expect(findFirst).toHaveBeenCalledTimes(1)
  })
})

// Un ícono sin registrar se filtra en silencio y el patrón sale con menos.
describe("icon patterns", () => {
  it("gives every catalog pattern a name, a sample color and four registered icons", () => {
    expect(Object.keys(NOMBRES_DE_TEMA)).toEqual(Object.keys(ICONOS_POR_GIRO))
    for (const code of Object.keys(ICONOS_POR_GIRO)) {
      expect(iconosDelTema(code), code).toHaveLength(4)
      expect(suggestedColors[code], code).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it("includes the seasonal Christmas pattern", () => {
    expect(nombreDeTema("navidad")).toBe("Navidad")
    expect(iconosDelTema("navidad")).toHaveLength(4)
  })
})

describe("card finish", () => {
  it("resolves the finish independently, with standard available for Lite", () => {
    expect(resolveFinish("gradiente", "PRO")).toEqual({
      selectedFinishCode: "gradiente", effectiveFinishCode: "gradiente",
    })
    expect(resolveFinish(null, "LITE")).toEqual({ selectedFinishCode: null, effectiveFinishCode: null })
    expect(() => resolveFinish("gradiente", "LITE")).toThrow(/plan Lite/)
    expect(() => resolveFinish("sushi", "PRO")).toThrow(/inválido/)
  })
})
