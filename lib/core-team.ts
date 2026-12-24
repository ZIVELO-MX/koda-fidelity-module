import { z } from "zod"
import type { Role } from "@prisma/client"
import { ConflictError, ForbiddenError, NotFoundError, RateLimitError, UnauthorizedError } from "@/lib/api-utils"
import { getKodaSessionCookie } from "@/lib/core-auth"
import { coreOrigin } from "@/lib/core-origin"
import { siteConfig } from "@/lib/site-config"

// El equipo de un negocio vive en Core (docs/auth-contract.md en koda-core). Core
// comprueba en cada operación que la persona de la sesión sea administradora.

const coreRole = (role: Role) => role === "admin" ? "admin" : "member"

const failures: Record<string, () => Error> = {
  SIGN_IN_REQUIRED: () => new UnauthorizedError(),
  FORBIDDEN: () => new ForbiddenError("Tu rol cambió. Recarga el equipo e inténtalo de nuevo"),
  NOT_FOUND: () => new NotFoundError("Ya no aparece en el equipo. Recarga la página"),
  TOO_MANY_INVITATIONS: () => new ConflictError("Hay demasiadas invitaciones pendientes. Cancela alguna e inténtalo de nuevo"),
  INVITATION_INVALID: () => new NotFoundError("La invitación venció o ya se usó. Pide otra al negocio"),
  INVITATION_FOR_ANOTHER_ACCOUNT: () => new ForbiddenError("La invitación es para otro correo. Entra con el correo que invitaron"),
  ALREADY_HAS_BUSINESS: () => new ConflictError("Tu cuenta ya pertenece a un negocio"),
  TRY_LATER: () => new RateLimitError(),
}

async function callCore(method: string, path: string, body?: unknown) {
  const origin = coreOrigin(process.env.KODA_CORE_URL)
  if (!origin) throw new Error("Koda Core no está configurado")
  const session = await getKodaSessionCookie()
  if (!session) throw new UnauthorizedError()
  const response = await fetch(new URL(path, origin), {
    method, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { origin: new URL(siteConfig.url).origin, cookie: session, ...(body !== undefined && { "content-type": "application/json" }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  if (response.status === 204) return null
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw failures[result.error]?.() ?? new Error(`Koda Core respondió ${response.status}`)
  return result
}

const team = (businessId: string) => `/v1/businesses/${encodeURIComponent(businessId)}`

const teamSchema = z.object({
  members: z.array(z.object({ id: z.string(), role: z.string() })),
  invitations: z.array(z.object({ id: z.string(), email: z.string(), role: z.string(), expiresAt: z.string() })),
})

export async function readCoreTeam(businessId: string) {
  return teamSchema.parse(await callCore("GET", `${team(businessId)}/members`))
}

export async function setCoreRole(businessId: string, subject: string, role: Role) {
  await callCore("PUT", `${team(businessId)}/members/${encodeURIComponent(subject)}`, { role: coreRole(role) })
}

export async function removeCoreMember(businessId: string, subject: string) {
  await callCore("DELETE", `${team(businessId)}/members/${encodeURIComponent(subject)}`)
}

export async function inviteToCore(businessId: string, email: string, role: Role) {
  return z.object({ id: z.string(), token: z.string(), expiresAt: z.string() })
    .parse(await callCore("POST", `${team(businessId)}/invitations`, { email, role: coreRole(role) }))
}

export async function cancelCoreInvitation(businessId: string, id: string) {
  await callCore("DELETE", `${team(businessId)}/invitations/${encodeURIComponent(id)}`)
}

export async function acceptCoreInvitation(token: string) {
  await callCore("POST", "/v1/invitations/accept", { token })
}
