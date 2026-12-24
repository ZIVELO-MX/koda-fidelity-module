"use server"

import { config } from "@/lib/config"
import { readAuthPolicy } from "@/lib/auth-policy"
import { syncCoreMembership } from "@/lib/core-membership"
import { CoreAuthError, getCoreUserForSession, postCoreSession } from "@/lib/core-auth"
import { siteConfig } from "@/lib/site-config"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { resolveEntryDestination } from "@/lib/entry-destination"
import { normalizeEmail } from "@/lib/auth-security"
import { provisionSignup } from "@/lib/signup-provisioning"
import { cookies } from "next/headers"
import { randomUUID } from "node:crypto"
import { classifyLoginError } from "@/lib/auth-errors"
import { esAltaDeEquipo, esAltaDesdeQr } from "@/lib/alta-estados"
import { safeNextPath } from "@/lib/api-utils"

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
    if (kind === "verify_email") {
      return { error: "Confirma tu correo con el enlace que te enviamos y vuelve a entrar." }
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
    await syncCoreMembership(user)
    // La intención pertenece al ID de cuenta que Core creó en ese registro.
    const intent = await prisma.signupIntent.findUnique({ where: { authUserId: user.id } })
    if (intent?.status === "pending") {
      // Quien ya es del equipo o cliente no está dándose de alta: aplicar la
      // intención lo mandaría al onboarding o le crearía un perfil de cliente.
      const [member, customer] = await Promise.all([
        prisma.user.findUnique({ where: { authUserId: user.id }, select: { businessId: true } }),
        prisma.customerProfile.findUnique({ where: { authUserId: user.id }, select: { id: true } }),
      ])
      if (member?.businessId || customer) {
        await prisma.signupIntent.updateMany({ where: { id: intent.id, status: "pending" }, data: { status: "completed" } })
      } else {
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

  if (!password) return { error: "Escribe tu contraseña nueva" }
  if (password !== confirm) return { error: "Las contraseñas no coinciden" }

  const token = formData.get("recoveryToken")
  if (typeof token !== "string" || !token) return { error: "Solicita un enlace para restablecer tu contraseña." }
  try {
    await postCoreSession("password-reset", { token, newPassword: password })
  } catch (error) {
    if (classifyLoginError(error) === "rate_limited") return { error: DEMASIADOS_INTENTOS }
    return { error: "El enlace no se pudo usar o la contraseña no cumple los requisitos. Si se repite, solicita un enlace nuevo." }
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
  const deEquipo = esAltaDeEquipo(accountType, next)

  if (!email || !email.includes("@") || !password || !(deEquipo || ["BUSINESS", "CUSTOMER"].includes(String(accountType)))) return { error: "Completa todos los campos con información válida" }
  if (!confirm || password !== confirm) return { error: "Las contraseñas no coinciden" }
  if (accountType !== "BUSINESS" && (!name || name.length > 120)) return { error: "Ingresa tu nombre (máximo 120 caracteres)" }

  const requestId = randomUUID()
  const normalizedEmail = normalizeEmail(email)
  const desdeQr = esAltaDesdeQr(accountType, next)
  // El primer inicio de sesión aprovisiona la cuenta con la intención guardada.
  // Si el entorno exige confirmar el correo, el enlace regresa a /login.
  try {
    const { newUserId } = await postCoreSession("signup", { email: normalizedEmail, password, name: name || normalizedEmail.split("@")[0] })
    // Solo una cuenta que creó esta solicitud recibe su tipo. Si Core no lo
    // confirma o la escritura falla, Fidelity lo pregunta al entrar. La respuesta
    // al navegador es la misma en todos los casos.
    if (newUserId && !deEquipo) {
      const intent = { authUserId: newUserId, name, accountType: accountType as "BUSINESS" | "CUSTOMER", status: "pending" }
      await prisma.signupIntent.upsert({ where: { email: normalizedEmail }, create: { email: normalizedEmail, ...intent }, update: intent })
        .catch(error => logSignupFailure("persist_intent", requestId, error))
    }
  } catch (error) {
    if (error instanceof CoreAuthError && error.code === "SIGNUP_DISABLED") {
      return { error: "El registro está apagado en este Core local. Usa Demos → Alta nueva." }
    }
    if (error instanceof CoreAuthError && error.code === "INVALID_SIGNUP") {
      return { error: "Revisa tu correo y que la contraseña cumpla los requisitos." }
    }
    if (classifyLoginError(error) === "rate_limited") return { error: DEMASIADOS_INTENTOS }
    logSignupFailure("signup_exception", requestId, error)
    return { error: `No pudimos conectar con el servicio de registro. Inténtalo de nuevo. Código de referencia: ${requestId}` }
  }
  const { emailConfirmationRequired } = await readAuthPolicy()
  if ((desdeQr || deEquipo) && !emailConfirmationRequired) {
    const path = await entrarTrasElAlta(normalizedEmail, password, next, requestId)
    if (path) {
      revalidatePath("/")
      redirect(path)
    }
  }
  return { success: true, confirmEmail: emailConfirmationRequired }
}

/**
 * Abre la sesión de quien se registró desde el QR, para que no escriba otra vez
 * su contraseña. Si no se puede -- por ejemplo, el correo ya tenía cuenta con
 * otra contraseña -- no dice por qué: queda la pantalla de «Registro recibido».
 */
async function entrarTrasElAlta(email: string, password: string, next: string, requestId: string) {
  try {
    // Con un correo que ya tenía cuenta esto es un intento de acceso, y Core lo cuenta como tal.
    const { session } = await postCoreSession("login", { email, password })
    return session ? await destinoDeSesion(session, next) : null
  } catch (error) {
    if (!["rate_limited", "invalid_credentials", "verify_email"].includes(classifyLoginError(error))) {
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
    // El destino dice a qué viene, para que la pantalla no le pida un apodo a
    // quien solo va a cambiar su contraseña.
    const recovery = new URL("/dashboard/update-password?reason=recovery", siteConfig.url)
    await postCoreSession("password-reset/request", { email: normalizeEmail(email), redirectTo: recovery.href })
    return { success: true }
  } catch (err) {
    if (classifyLoginError(err) === "rate_limited") return { error: DEMASIADOS_INTENTOS }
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
