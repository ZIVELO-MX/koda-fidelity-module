"use server"

import { config, isAmplifyDemo } from "@/lib/config"
import { postAmplifyAuth } from "@/lib/amplify-auth"
import { siteConfig } from "@/lib/site-config"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { enforceRateLimit, normalizeEmail } from "@/lib/auth-security"
import { provisionSignup } from "@/lib/signup-provisioning"
import { headers } from "next/headers"
import { randomUUID } from "node:crypto"
import { classifyLoginError } from "@/lib/auth-errors"
import { reglaQueFalta } from "@/lib/reglas-de-contrasena"
import { RateLimitError, safeNextPath } from "@/lib/api-utils"

export type AuthResult = { error?: string; success?: true }

const DEMASIADOS_INTENTOS = "Demasiados intentos. Espera unos minutos e inténtalo de nuevo."

export async function login(_prev: AuthResult, formData: FormData): Promise<AuthResult> {
  const email = formData.get("email") as string
  const password = formData.get("password") as string

  if (!email || !password) return { error: "Correo y contraseña requeridos" }

  const requestId = randomUUID()
  try {
    const requestHeaders = await headers()
    await enforceRateLimit("login-identity", normalizeEmail(email), 10, 15 * 60 * 1000)
    await enforceRateLimit("login-ip", requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown", 30, 15 * 60 * 1000)
    const signedIn = await postAmplifyAuth("sign-in/email", { email: normalizeEmail(email), password })
    if (!signedIn.session) throw new Error("Amplify Auth no devolvió una sesión")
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

  const { data: { user } } = await getCurrentAuthUser()
  if (user?.email) {
    const intent = await prisma.signupIntent.findUnique({ where: { email: normalizeEmail(user.email) } })
    if (intent?.status === "pending" && (intent.authUserId === user.id || (!isAmplifyDemo() && !intent.authUserId && user.email_confirmed_at))) {
      await prisma.signupIntent.updateMany({ where: { id: intent.id, authUserId: null }, data: { authUserId: user.id } })
      await provisionSignup(user.id)
    }
  }

  const member = user
    ? await prisma.user.findUnique({
        where: { authUserId: user.id },
        select: { passwordSetupRequired: true, businessId: true, onboardingProgress: { select: { status: true } } },
      })
    : null

  if (member?.passwordSetupRequired) {
    redirect("/dashboard/update-password")
  }

  if (member && !member.businessId) redirect("/onboarding")
  if (member?.onboardingProgress?.status === "IN_PROGRESS") redirect("/onboarding")
  const hasCustomerProfile = user
    ? Boolean(await prisma.customerProfile.findUnique({ where: { authUserId: user.id }, select: { id: true } }))
    : false
  const fallback = hasCustomerProfile ? "/dashboard/my-cards" : "/dashboard"
  revalidatePath("/dashboard")
  redirect(safeNextPath(String(formData.get("next") ?? ""), fallback))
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
    await postAmplifyAuth("reset-password", { token, newPassword: password })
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
  // Fuera de un try, el límite reventaba la acción y se veía una pantalla de error.
  try {
    await enforceRateLimit("signup-identity", normalizedEmail, 3, 60 * 60 * 1000)
    await enforceRateLimit("signup-ip", requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown", 5, 60 * 60 * 1000)
  } catch (err) {
    if (err instanceof RateLimitError) return { error: DEMASIADOS_INTENTOS }
    throw err
  }
  try {
    await prisma.signupIntent.upsert({ where: { email: normalizedEmail }, create: { email: normalizedEmail, name, accountType: accountType as "BUSINESS" | "CUSTOMER" }, update: {} })
  } catch (error) {
    logSignupFailure("persist_intent", requestId, error)
    return { error: `No pudimos preparar tu registro. Inténtalo de nuevo. Código de referencia: ${requestId}` }
  }

  const destination = safeNextPath(next, accountType === "CUSTOMER" ? "/dashboard/my-cards" : "/onboarding")
  let user: { id: string } | null
  try {
    const callback = new URL("/login", siteConfig.url)
    callback.searchParams.set("next", destination)
    const result = await postAmplifyAuth("sign-up/email", {
      email: normalizedEmail, password, name: name || normalizedEmail.split("@")[0], callbackURL: callback.href,
    })
    if (!result.session) return { success: true }
    user = result.user ?? null
  } catch (error) {
    logSignupFailure("signup_exception", requestId, error)
    return { error: `No pudimos conectar con el servicio de registro. Inténtalo de nuevo. Código de referencia: ${requestId}` }
  }

  if (!user) {
    logSignupFailure("signup_missing_user", requestId)
    return { error: `No pudimos crear tu cuenta por un problema temporal. Inténtalo de nuevo. Código de referencia: ${requestId}` }
  }
  await prisma.signupIntent.update({ where: { email: normalizedEmail }, data: { authUserId: user.id } })
  await provisionSignup(user.id)
  revalidatePath("/dashboard")
  redirect(destination)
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
    await postAmplifyAuth("request-password-reset", { email: normalizeEmail(email), redirectTo: recovery.href })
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
  await postAmplifyAuth("sign-out", {}, true)
  revalidatePath("/login")
  redirect("/login")
}
