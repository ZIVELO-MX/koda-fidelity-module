import { createClient } from "@/lib/supabase-server"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"
import type { Role } from "@prisma/client"
import { randomUUID } from "node:crypto"
import type { ApiErrorBody } from "@/lib/fidelity-contracts"
import { idDePeticion } from "@/lib/id-de-peticion"

export class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized")
    this.name = "UnauthorizedError"
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "NotFoundError"
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ValidationError"
  }
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ConflictError"
  }
}

export class CardChangeConfirmationError extends ConflictError {
  constructor(message: string, readonly confirmation: string) {
    super(message)
  }
}

export class AccountReadOnlyError extends Error {
  constructor(readonly scheduledFor: Date, readonly timezone: string) {
    super("La cuenta está en periodo de cierre y sólo permite consultas, exportación o cancelación")
    this.name = "AccountReadOnlyError"
  }
}

export class ForbiddenError extends Error {
  constructor(message = "Forbidden") {
    super(message)
    this.name = "ForbiddenError"
  }
}

/** El mensaje sigue siendo `RATE_LIMITED`: `classifyLoginError` lo reconoce así. */
export class RateLimitError extends Error {
  constructor() {
    super("RATE_LIMITED")
    this.name = "RateLimitError"
  }
}

export class ProThemeRequiresProError extends Error {
  constructor() {
    super("Esta tarjeta usa un tema Pro y no puede guardarse con el plan Lite.")
    this.name = "ProThemeRequiresProError"
  }
}

export class OnboardingActivationRequiredError extends Error {
  constructor() {
    super("La cuenta debe ser activada por soporte antes de administrar tarjetas.")
    this.name = "OnboardingActivationRequiredError"
  }
}

export function requestIdFrom(request?: Request) {
  return idDePeticion(request?.headers?.get?.("x-request-id"))
}

export function withRequestId(response: Response, requestId: string = randomUUID()) {
  response.headers.set("x-request-id", requestId)
  return response
}

export function withApiContext(
  request: Request,
  handler: (requestId: string) => Promise<Response>,
) {
  return async () => {
    const requestId = requestIdFrom(request)
    try {
      return withRequestId(await handler(requestId), requestId)
    } catch (error) {
      return withRequestId(handleApiError(error, requestId), requestId)
    }
  }
}

export type SessionBusiness = {
  business: {
    id: string
    name: string
    brandColor: string
    logoUrl: string | null
    iconName: string | null
    email: string
    nickname: string | null
    businessType: string | null
    address: string | null
    phone: string | null
    website: string | null
    instagram: string | null
    timezone: string
    createdAt: Date
    updatedAt: Date
  }
  user: {
    id: string
    email: string
    name: string
    role: Role
    passwordSetupRequired: boolean
  }
}

export async function getBusinessFromSession(): Promise<SessionBusiness> {
  const supabase = await createClient()
  const { data: { user: authUser }, error } = await supabase.auth.getUser()

  if (error || !authUser) {
    throw new UnauthorizedError()
  }

  const userRecord = await prisma.user.findUnique({
    where: { authUserId: authUser.id },
    include: { business: true },
  })

  if (!userRecord || !userRecord.business || !userRecord.business.id) {
    // Lo ve en el escáner y en Equipo quien fue retirado con la sesión abierta.
    throw new NotFoundError("Tu cuenta no tiene acceso al panel de un negocio.")
  }

  return {
    business: userRecord.business,
    user: {
      id: userRecord.id,
      email: userRecord.email,
      name: userRecord.name,
      role: userRecord.role,
      passwordSetupRequired: userRecord.passwordSetupRequired,
    },
  }
}

export const getAccountPrincipal = async () => {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) throw new UnauthorizedError()
  return user
}

export const requireBusinessPrincipal = getBusinessFromSession

export async function requireWritableBusinessPrincipal() {
  const principal = await getBusinessFromSession()
  const closure = await prisma.accountClosure.findFirst({ where: { businessId: principal.business.id, status: { in: ["SCHEDULED", "PROCESSING", "FAILED"] } }, orderBy: { scheduledFor: "asc" } })
  if (closure) throw new AccountReadOnlyError(closure.scheduledFor, principal.business.timezone)
  return principal
}

export async function requireActivatedBusiness(businessId: string) {
  const [activeSubscription, pendingProgress] = await Promise.all([
    prisma.subscription.findFirst({ where: { businessId, status: "ACTIVE" }, select: { id: true } }),
    prisma.onboardingProgress.findFirst({ where: { businessId, status: { not: "ACTIVE" } }, select: { id: true } }),
  ])
  if (!activeSubscription && pendingProgress) throw new OnboardingActivationRequiredError()
}

export async function requireReadyBusinessPrincipal() {
  const principal = await getBusinessFromSession()
  if (principal.user.passwordSetupRequired) throw new ForbiddenError("Password setup required")
  return principal
}

export function safeNextPath(value: string | null | undefined, fallback: string) {
  // El navegador quita tabuladores y saltos de línea al leer una URL, así que
  // «/\t/evil.com» pasaba la revisión y terminaba en //evil.com.
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return fallback
  return value
}

export function requireRole(user: Pick<SessionBusiness["user"], "role">, ...allowed: Role[]) {
  if (!allowed.includes(user.role)) {
    throw new ForbiddenError(`Role ${user.role} is not allowed to perform this action`)
  }
}

/**
 * El cuerpo JSON de una petición, o un error del cliente si viene mal formado.
 *
 * `request.json()` lanza un `SyntaxError`, que no es ninguna de las clases que
 * `handleApiError` reconoce: caía en la rama de descarte y se devolvía un 500
 * `KF-SYS-001` con `retryable: true`, así que el cliente reintentaba un cuerpo
 * que nunca iba a parsear, y el registro «API Error» quedaba sin atribuir.
 *
 * El envoltorio va aquí y no en `handleApiError` a propósito: mapear todos los
 * `SyntaxError` a 400 convertiría también los del servidor -- la clave de
 * servicio de Google se lee con `JSON.parse` -- en «corrige los datos
 * enviados», que sería mentirle al usuario sobre un fallo nuestro.
 *
 * Devuelve el mismo tipo que `request.json()` para ser un reemplazo exacto:
 * las rutas ya leen `body.campo` sin validar. Apretar eso a `unknown` son 112
 * errores de tipos en ocho rutas y es un trabajo aparte, no parte de este
 * arreglo.
 */
export async function cuerpoJson(request: { json: () => Promise<any> }): Promise<any> {
  let cuerpo: unknown
  try {
    cuerpo = await request.json()
  } catch {
    throw new ValidationError("El cuerpo de la petición no es JSON válido")
  }
  // Todas las rutas leen `body.campo`: con `null` lanzaba un TypeError y un 500.
  if (cuerpo === null || typeof cuerpo !== "object" || Array.isArray(cuerpo)) {
    throw new ValidationError("El cuerpo de la petición debe ser un objeto JSON")
  }
  return cuerpo
}

export function handleApiError(error: unknown, requestId: string = randomUUID()): NextResponse<ApiErrorBody> {
  if (error instanceof ProThemeRequiresProError) {
    return NextResponse.json({ error: error.message, code: "KF-PLAN-PRO-THEME", action: "Contacta a soporte para cambiar tu plan.", requestId, retryable: false, supportEmail: "soporte@zivelo.dev" }, { status: 403, headers: { "x-request-id": requestId } })
  }
  if (error instanceof OnboardingActivationRequiredError) {
    return NextResponse.json({ error: error.message, code: "KF-ACCOUNT-ACTIVATION", action: "Continúa en el onboarding; soporte activará tu plan.", requestId, retryable: false, redirectTo: "/onboarding" }, { status: 403, headers: { "x-request-id": requestId } })
  }
  if (error instanceof AccountReadOnlyError) {
    let action = "Contacta a soporte para solicitar la cancelación del cierre."
    try {
      const scheduledDate = new Intl.DateTimeFormat("es-MX", {
        dateStyle: "long",
        timeZone: error.timezone,
      }).format(error.scheduledFor)
      action = `El periodo de gracia termina el ${scheduledDate}. ${action}`
    } catch (formatError) {
      if (!(formatError instanceof RangeError)) throw formatError
    }
    return NextResponse.json({ error: error.message, code: "KF-ACCOUNT-READONLY", action, requestId, retryable: false }, { status: 423, headers: { "x-request-id": requestId } })
  }
  if (error instanceof UnauthorizedError) {
    return NextResponse.json({ error: error.message, code: "KF-AUTH-001", action: "Inicia sesión de nuevo.", requestId, retryable: false }, { status: 401, headers: { "x-request-id": requestId } })
  }
  if (error instanceof ForbiddenError) {
    return NextResponse.json({ error: error.message, code: "KF-ACCESS-001", action: "Solicita permisos a un administrador.", requestId, retryable: false }, { status: 403, headers: { "x-request-id": requestId } })
  }
  if (error instanceof NotFoundError) {
    return NextResponse.json({ error: error.message, code: "KF-CUSTOMER-001", action: "Verifica el identificador solicitado.", requestId, retryable: false }, { status: 404, headers: { "x-request-id": requestId } })
  }
  if (error instanceof ValidationError) {
    return NextResponse.json({ error: error.message, code: "KF-REQUEST-001", action: "Corrige los datos enviados.", requestId, retryable: false }, { status: 400, headers: { "x-request-id": requestId } })
  }
  if (error instanceof RateLimitError) {
    return NextResponse.json({ error: "Too many requests", code: "KF-RATE-001", action: "Espera unos minutos e inténtalo de nuevo.", requestId, retryable: true }, { status: 429, headers: { "x-request-id": requestId } })
  }
  if (error instanceof CardChangeConfirmationError) {
    return NextResponse.json({ error: error.message, code: "KF-CARD-CONFIRMATION", confirmation: error.confirmation, action: "Confirma el cambio para continuar.", requestId, retryable: false }, { status: 409, headers: { "x-request-id": requestId } })
  }
  if (error instanceof ConflictError) {
    return NextResponse.json({ error: error.message, code: "KF-REQUEST-001", action: "Recarga los datos e inténtalo de nuevo.", requestId, retryable: true }, { status: 409, headers: { "x-request-id": requestId } })
  }
  console.error("API Error", { requestId, errorName: error instanceof Error ? error.name : "UnknownError" })
  return NextResponse.json({ error: "Internal server error", code: "KF-SYS-001", action: "Inténtalo de nuevo más tarde.", requestId, retryable: true }, { status: 500, headers: { "x-request-id": requestId } })
}
