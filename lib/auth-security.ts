import { createHash, timingSafeEqual } from "node:crypto"

/**
 * Compara la credencial de un servicio interno sin revelar por el tiempo de
 * respuesta cuántos caracteres acertó: `!==` se detiene en el primero distinto.
 */
export function secretoValido(recibido: string | null | undefined, esperado: string | undefined) {
  if (!recibido || !esperado) return false
  const huella = (valor: string) => createHash("sha256").update(valor).digest()
  return timingSafeEqual(huella(recibido), huella(esperado))
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase()
