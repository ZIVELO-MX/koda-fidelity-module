import { createHash, createHmac, timingSafeEqual } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { RateLimitError } from "@/lib/api-utils"

function secret() {
  const value = process.env.AUTH_SECURITY_SECRET
  if (!value || Buffer.byteLength(value) < 32) throw new Error("AUTH_SECURITY_SECRET must be at least 32 bytes")
  return value
}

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

function digest(domain: string, value: string) {
  return createHmac("sha256", secret()).update(`${domain}\0${value}`).digest("hex")
}

export async function enforceRateLimit(scope: string, subject: string, limit: number, windowMs: number) {
  const now = Date.now()
  const start = new Date(Math.floor(now / windowMs) * windowMs)
  const expiresAt = new Date(start.getTime() + windowMs)
  const subjectHash = digest(`rate-limit:${scope}`, subject)
  const row = await prisma.authRateLimit.upsert({
    where: { scope_subjectHash_windowStart: { scope, subjectHash, windowStart: start } },
    create: { scope, subjectHash, windowStart: start, expiresAt },
    update: { count: { increment: 1 } },
    select: { count: true },
  })
  if (row.count > limit) throw new RateLimitError()
}
