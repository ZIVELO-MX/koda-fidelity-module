import { Prisma, PrismaClient, ThemePlan } from "@prisma/client"
import { CARD_ICON_PATTERN_CODE, esAcabadoPro } from "@/lib/temas-de-tarjeta"
import { NotFoundError, ProThemeRequiresProError, ValidationError } from "@/lib/api-utils"

export const fidelityThemeCodes = [
  CARD_ICON_PATTERN_CODE, "panaderia", "taqueria", "cafeteria", "hamburguesas", "pizzeria", "barberia",
  "salon-belleza", "gimnasio", "futbol", "sushi", "veterinaria", "farmacia", "heladeria",
  "navidad",
] as const

/** Los patrones que también puede usar Lite; los demás son Pro. */
export const fidelityLiteThemeCodes: readonly string[] = [CARD_ICON_PATTERN_CODE, "navidad"]

export const fidelityProThemeCodes = ["gradiente", "foil", "cinetico", "vidrio"] as const

export async function listActiveThemes(db: PrismaClient | Prisma.TransactionClient) {
  return db.loyaltyTheme.findMany({
    where: { isActive: true },
    select: { id: true, code: true, plan: true },
    orderBy: [{ plan: "asc" }, { code: "asc" }],
  })
}

export async function resolveTheme(
  db: PrismaClient | Prisma.TransactionClient,
  themeId: string | undefined,
  plan: "LITE" | "PRO",
) {
  if (!themeId) return { selectedThemeId: null, effectiveThemeId: null, themeLocked: false }
  const theme = await db.loyaltyTheme.findFirst({ where: { isActive: true, OR: [{ id: themeId }, { code: themeId }] } })
  if (!theme) throw new NotFoundError("Tema de tarjeta no encontrado")
  if (esAcabadoPro(theme.code)) throw new ValidationError("El acabado debe enviarse por separado del patrón")
  if (theme.plan === ThemePlan.PRO && plan !== "PRO") throw new ProThemeRequiresProError()
  return { selectedThemeId: theme.id, effectiveThemeId: theme.id, themeLocked: false }
}

export function resolveFinish(finish: unknown, plan: "LITE" | "PRO") {
  if (finish == null) return { selectedFinishCode: null, effectiveFinishCode: null }
  if (typeof finish !== "string" || !esAcabadoPro(finish)) {
    throw new ValidationError("Acabado de tarjeta inválido")
  }
  if (plan !== "PRO") throw new ProThemeRequiresProError()
  return { selectedFinishCode: finish, effectiveFinishCode: finish }
}
