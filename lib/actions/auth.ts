"use server"

import { config, isEmailConfirmationRequired } from "@/lib/config"
import { hasUsableCustomerEmail } from "@/lib/customer-session"
import { CoreAuthError, getCoreUserForSession, postCoreSession } from "@/lib/core-auth"
import { siteConfig } from "@/lib/site-config"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { resolveEntryDestination } from "@/lib/entry-destination"
import { enforceRateLimit, normalizeEmail } from "@/lib/auth-security"
import { provisionSignup } from "@/lib/signup-provisioning"
import { cookies, headers } from "next/headers"
import { randomUUID } from "node:crypto"
import { classifyLoginError } from "@/lib/auth-errors"
import { esAltaDesdeQr } from "@/lib/alta-estados"
import { reglaQueFalta } from "@/lib/reglas-de-contrasena"
import { RateLimitError, safeNextPath } from "@/lib/api-utils"

export type AuthResult = {
  error?: string
  success?: true
  /** El alta debe confirmar su correo antes de iniciar sesión. */
  confirmEmail?: boolean
}

const DEMASIADOS_INTENTOS = "Demasiados intentos. Espera unos minutos e inténtalo de nuevo."

export async function login(_prev: AuthResult, formData: FormData): Promise<AuthResult> {
  const email = formData.get("email") as string
  const password = formData.get("password") as string

  if (!email || !password) return { error: "Correo y contraseña requeridos" }

  const requestId = randomUUID()
  let session: string | undefined
  try {
    const requestHeaders = await headers()
    await enforceRateLimit("login-identity", normalizeEmail(email), 10, 15 * 60 * 1000)
    await enforceRateLimit("login-ip", requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown", 30, 15 * 60 * 1000)
    // En local, Core reinicia Onboarding y Alta nueva al iniciar su sesión.
    const signedIn = await postCoreSession("login", { email: normalizeEmail(email), password })
    if (!signedIn.session) throw new Error("Koda Core no devolvió una sesión")
    session = signedIn.session
  } catch (err) {
    const kind = classifyLoginError(err)
    if (kind === "invalid_credentials") {
      return { error: "Correo o contraseña incorrectos." }
    }
    if (kind === "rate_limited") {
      return { error: DEMASIADOS_INTENTOS }
    }

    console.error("[login] Unexpected authentication failure", {
      requestId,
      errorName: err instanceof Error ? err.name : "UnknownError",
    })
    return { error: `No fue posible iniciar sesión temporalmente. Código de referencia: ${requestId}` }
  }

  const path = await destinoDeSesion(session, String(formData.get("next") ?? ""))
  revalidatePath("/")
  redirect(path)
}

/** Aplica el alta pendiente de la sesión que Core acaba de emitir y dice a dónde entra. */
async function destinoDeSesion(session: string, requestedPath: string) {
  // La sesión recién emitida todavía no viene en la petición: se consulta con ella.
  const { data: { user } } = await getCoreUserForSession(session)
  if (user?.email) {
    const intent = await prisma.signupIntent.findUnique({ where: { email: normalizeEmail(user.email) } })
    // El directorio tiene una sola cuenta por correo, así que la intención de
    // registro con ese correo pertenece a esta. Fuera de production se exige
    // además que esté confirmado.
    if (intent?.status === "pending" && (intent.authUserId === user.id || (!intent.authUserId && hasUsableCustomerEmail(user)))) {
      // Quien ya es del equipo o cliente no está dándose de alta: aplicar la
      // intención lo mandaría al onboarding o le crearía un perfil de cliente.
      const [member, customer] = await Promise.all([
        prisma.user.findUnique({ where: { authUserId: user.id }, select: { businessId: true } }),
        prisma.customerProfile.findUnique({ where: { authUserId: user.id }, select: { id: true } }),
      ])
      if (member?.businessId || customer) {
        await prisma.signupIntent.updateMany({ where: { id: intent.id, status: "pending" }, data: { status: "completed" } })
      } else {
        await prisma.signupIntent.updateMany({ where: { id: intent.id, authUserId: null }, data: { authUserId: user.id } })
        await provisionSignup(user.id)
      }
    }
  }

  const destination = user ? await resolveEntryDestination(user.id) : { path: "/", required: false }
  const next = safeNextPath(requestedPath, destination.path)
  const connectKoda = next === "/onboarding/koda" && destination.path === "/onboarding"
  return destination.required && !connectKoda ? destination.path : next
}

export async function updatePassword(_prev: AuthResult, formData: FormData): Promise<AuthResult> {
  const password = formData.get("password") as string
  const confirm = formData.get("confirm") as string

  const missingRule = reglaQueFalta(password ?? "")
  if (missingRule) return { error: `A la contraseña le falta: ${missingRule.toLowerCase()}` }
  if (password !== confirm) return { error: "Las contraseñas no coinciden" }

  const token = formData.get("recoveryToken")
  if (typeof token !== "string" || !token) return { error: "Solicita un enlace para restablecer tu contraseña." }
  try {
    await postCoreSession("password-reset", { token, newPassword: password })
  } catch {
    return { error: "El enlace no se pudo usar. Solicita uno nuevo." }
  }
  redirect("/login")
}

export async function signup(_prev: AuthResult, formData: FormData): Promise<AuthResult> {
  if (config.isInviteOnly) {
    return { error: "El registro está cerrado por ahora. Koda Fidelity está en beta privado." }
  }

  const email = formData.get("email") as string
  const password = formData.get("password") as string
  const confirm = formData.get("confirm") as string
  const accountType = formData.get("accountType")
  const next = String(formData.get("next") ?? "")
  const name = (formData.get("name") as string | null)?.trim() || null

  if (!email || !email.includes("@") || !password || !["BUSINESS", "CUSTOMER"].includes(String(accountType))) return { error: "Completa todos los campos con información válida" }
  if (!confirm || password !== confirm) return { error: "Las contraseñas no coinciden" }
  // El formulario ya lo exige, pero una petición directa a la acción no pasa por él.
  const missingRule = reglaQueFalta(password)
  if (missingRule) return { error: `A la contraseña le falta: ${missingRule.toLowerCase()}` }
  if (accountType === "CUSTOMER" && (!name || name.length > 120)) return { error: "Ingresa tu nombre (máximo 120 caracteres)" }

  const requestId = randomUUID()
  const normalizedEmail = normalizeEmail(email)
  const requestHeaders = await headers()
  const desdeQr = esAltaDesdeQr(accountType, next)
  // Fuera de un try, el límite reventaba la acción y se veía una pantalla de error.
  try {
    await enforceRateLimit("signup-identity", normalizedEmail, 3, 60 * 60 * 1000)
    // Los clientes de un local comparten el wifi, y con él la IP: con el límite
    // de los negocios, el sexto registro de la hora se quedaba sin tarjeta.
    await enforceRateLimit(desdeQr ? "signup-qr-ip" : "signup-ip", requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown", desdeQr ? 60 : 5, 60 * 60 * 1000)
  } catch (err) {
    if (err instanceof RateLimitError) return { error: DEMASIADOS_INTENTOS }
    throw err
  }
  // La intención se guarda antes de llamar a Core para que una cuenta nueva nunca
  // pierda su tipo. `ownIntent` es la que creó esta solicitud, si no había otra.
  const ownIntent = randomUUID()
  try {
    await prisma.signupIntent.upsert({ where: { email: normalizedEmail }, create: { id: ownIntent, email: normalizedEmail, name, accountType: accountType as "BUSINESS" | "CUSTOMER" }, update: {} })
  } catch (error) {
    logSignupFailure("persist_intent", requestId, error)
    return { error: `No pudimos preparar tu registro. Inténtalo de nuevo. Código de referencia: ${requestId}` }
  }

  // El primer inicio de sesión aprovisiona la cuenta con la intención guardada.
  // Si el entorno exige confirmar el correo, el enlace regresa a /login.
  try {
    const { created } = await postCoreSession("signup", { email: normalizedEmail, password, name: name || normalizedEmail.split("@")[0] })
    // La cuenta ya existía: Core le escribe cómo entrar y aquí no queda un alta
    // pendiente. La respuesta al navegador es la misma en los dos casos.
    if (created === false) {
      await prisma.signupIntent.deleteMany({ where: { id: ownIntent, authUserId: null } })
        .catch(error => logSignupFailure("discard_intent", requestId, error))
    }
  } catch (error) {
    if (error instanceof CoreAuthError && error.code === "SIGNUP_DISABLED") {
      return { error: "El registro está apagado en este Core local. Usa Demos → Alta nueva." }
    }
    logSignupFailure("signup_exception", requestId, error)
    return { error: `No pudimos conectar con el servicio de registro. Inténtalo de nuevo. Código de referencia: ${requestId}` }
  }
  if (desdeQr && !isEmailConfirmationRequired()) {
    const path = await entrarTrasElAlta(normalizedEmail, password, next, requestId)
    if (path) {
      revalidatePath("/")
      redirect(path)
    }
  }
  return { success: true, confirmEmail: isEmailConfirmationRequired() }
}

/**
 * Abre la sesión de quien se registró desde el QR, para que no escriba otra vez
 * su contraseña. Si no se puede -- por ejemplo, el correo ya tenía cuenta con
 * otra contraseña -- no dice por qué: queda la pantalla de «Registro recibido».
 */
async function entrarTrasElAlta(email: string, password: string, next: string, requestId: string) {
  try {
    // Con un correo que ya tenía cuenta esto es un intento de acceso, y cuenta como tal.
    await enforceRateLimit("login-identity", email, 10, 15 * 60 * 1000)
    const { session } = await postCoreSession("login", { email, password })
    return session ? await destinoDeSesion(session, next) : null
  } catch (error) {
    if (!(error instanceof RateLimitError) && classifyLoginError(error) !== "invalid_credentials") {
      logSignupFailure("auto_login", requestId, error)
    }
    return null
  }
}

function logSignupFailure(stage: string, requestId: string, error?: unknown) {
  const details = error && typeof error === "object" ? error as { name?: unknown; code?: unknown; status?: unknown } : {}
  console.error("[signup] registration failed", {
    requestId,
    stage,
    errorName: typeof details.name === "string" ? details.name : undefined,
    errorCode: typeof details.code === "string" ? details.code : undefined,
    status: typeof details.status === "number" ? details.status : undefined,
  })
}

export async function sendPasswordReset(_prev: AuthResult, formData: FormData): Promise<AuthResult> {
  const email = formData.get("email") as string
  if (!email || !email.includes("@")) return { error: "Ingresa un correo electrónico válido" }

  try {
    const requestHeaders = await headers()
    await enforceRateLimit("password-reset", normalizeEmail(email), 3, 15 * 60 * 1000)
    await enforceRateLimit("password-reset-ip", requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown", 20, 15 * 60 * 1000)
    // El destino dice a qué viene, para que la pantalla no le pida un apodo a
    // quien solo va a cambiar su contraseña.
    const recovery = new URL("/dashboard/update-password?reason=recovery", siteConfig.url)
    await postCoreSession("password-reset/request", { email: normalizeEmail(email), redirectTo: recovery.href })
    return { success: true }
  } catch (err) {
    if (err instanceof RateLimitError) return { error: DEMASIADOS_INTENTOS }
    console.error("[sendPasswordReset] Error", {
      requestId: randomUUID(),
      errorName: err instanceof Error ? err.name : "UnknownError",
    })
    return { error: "No fue posible enviar el correo. Verifica el correo e intenta de nuevo." }
  }
}

export async function logout() {
  await postCoreSession("logout", {}, true).catch(error => {
    // La cookie local se borra aunque Core no responda.
    console.error("[logout] Koda Core no cerró la sesión", { status: error instanceof CoreAuthError ? error.status : undefined })
  })
  const jar = await cookies()
  for (const name of ["__Host-amplifygen3.session_token", "__Secure-amplifygen3.session_token", "amplifygen3.session_token"]) jar.delete(name)
  revalidatePath("/login")
  redirect("/login")
}
