import { isExpired } from "@/lib/card-utils"

export function motivoOperacion(card: { isActive: boolean; status?: string | null; expiresAt: Date | string | null }) {
  if (isExpired(card.expiresAt)) return "Esta tarjeta ya venció."
  if (card.isActive === false || (card.status && card.status !== "ACTIVE")) {
    return "Esta tarjeta no está disponible para sellar o canjear."
  }
  return null
}
