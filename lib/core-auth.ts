import { cache } from "react"
import { cookies, headers } from "next/headers"
import { z } from "zod"
import { clientIp } from "@/lib/client-ip"
import { coreOrigin } from "@/lib/core-origin"
import { siteConfig } from "@/lib/site-config"

// Koda Core es el dueño de la identidad (contrato v1 de Auth, docs/auth-contract.md
// en koda-core). Fidelity llama a Core desde su servidor, guarda en su propio
// dominio la cookie que Core devuelve y la reenvía a Core en cada consulta.

const sessionCookieNames = ["__Host-amplifygen3.session_token", "__Secure-amplifygen3.session_token", "amplifygen3.session_token"]

/**
 * El único nombre de cookie que se acepta como sesión: Core desplegado emite el
 * de `__Host-` y Core local, por HTTP, el que no lleva prefijo.
 */
function sessionCookieName() {
  return process.env.KODA_CORE_URL?.startsWith("http://") ? "amplifygen3.session_token" : "__Host-amplifygen3.session_token"
}

function core() {
  const origin = coreOrigin(process.env.KODA_CORE_URL)
  if (!origin) throw new Error("Koda Core no está configurado")
  return origin
}

/** El origen con el que Core reconoce a Fidelity en sesión y escrituras. */
function productOrigin() {
  return new URL(siteConfig.url).origin
}

/** La cookie de sesión de Koda tal como llegó, o undefined si falta o es ambigua. */
export function sessionCookieFrom(raw: string | null | undefined) {
  if (!raw) return undefined
  const name = sessionCookieName()
  const matches = raw.split(";").map(pair => pair.trim()).filter(pair => pair.startsWith(`${name}=`))
  return matches.length === 1 && matches[0].length > name.length + 1 ? matches[0] : undefined
}

export async function getKodaSessionCookie() {
  return sessionCookieFrom((await headers()).get("cookie"))
}

const coreMe = z.object({
  user: z.object({ id: z.string().min(1), email: z.string().nullable(), name: z.string().nullable(), emailVerified: z.boolean().optional() }),
  businesses: z.array(z.object({ id: z.string(), name: z.string(), role: z.string(), products: z.array(z.string()) })),
})

export type CoreUser = {
  id: string
  email?: string
  name?: string
  /** undefined si Core todavía no informa el estado del correo. */
  emailVerified?: boolean
  /** Los negocios de la cuenta según Core. Hoy es uno como máximo. */
  businesses: { id: string; role: string }[]
}
type UserResult = { data: { user: CoreUser | null }; error: Error | null }

async function readUser(cookie: string | undefined): Promise<UserResult> {
  if (!cookie) return { data: { user: null }, error: null }
  try {
    const response = await fetch(new URL("/v1/me", core()), {
      headers: { cookie }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    })
    if (response.status === 401) return { data: { user: null }, error: null }
    if (!response.ok) throw new Error(`Koda Core respondió ${response.status}`)
    const { user, businesses } = coreMe.parse(await response.json())
    return {
      data: { user: { id: user.id, email: user.email ?? undefined, name: user.name ?? undefined, emailVerified: user.emailVerified, businesses } },
      error: null,
    }
  } catch (error) {
    return { data: { user: null }, error: error instanceof Error ? error : new Error("Koda Core no respondió") }
  }
}

/** Una consulta a Core por petición, aunque varios componentes pidan el usuario. */
const currentUser = cache(async () => readUser(sessionCookieFrom((await headers()).get("cookie"))))

export async function getCoreUser(request?: Request) {
  return request ? readUser(sessionCookieFrom(request.headers.get("cookie"))) : currentUser()
}

/**
 * El usuario de una sesión que Core acaba de emitir. En la misma petición, la
 * cookie nueva solo está en la respuesta, no en las cabeceras de entrada.
 */
export async function getCoreUserForSession(cookie: string | undefined) {
  return readUser(cookie)
}

export class CoreAuthError extends Error {
  constructor(readonly code: string | undefined, readonly status: number) {
    super("Koda Core rechazó la operación")
  }
}

/**
 * Llama a una ruta de sesión de Core y pasa al navegador cada Set-Cookie que
 * devuelve, con sus atributos, en el dominio de Fidelity.
 */
export async function postCoreSession(path: "login" | "logout" | "signup" | "password-reset/request" | "password-reset" | "verification-email",
  body: Record<string, unknown>, withSession = false) {
  const requestHeaders = new Headers({ "content-type": "application/json", origin: productOrigin() })
  // Core cuenta los intentos de todos los productos. La clave prueba que llama el
  // servidor de Fidelity; sin ella Core no usa la IP de la persona.
  const appToken = process.env.KODA_FIDELITY_APP_TOKEN
  if (appToken) {
    requestHeaders.set("x-api-key", appToken)
    const ip = clientIp(await headers())
    if (ip) requestHeaders.set("x-koda-client-ip", ip)
  }
  // Con esta credencial, Core dice al servidor si la cuenta es nueva y cuál es su
  // ID. Esos datos no deben llegar al navegador.
  const signupToken = process.env.KODA_FIDELITY_SIGNUP_TOKEN
  if (path === "signup" && signupToken) requestHeaders.set("authorization", `Bearer ${signupToken}`)
  if (withSession) {
    const session = await getKodaSessionCookie()
    if (session) requestHeaders.set("cookie", session)
  }
  const response = await fetch(new URL(`/v1/session/${path}`, core()), {
    method: "POST", headers: requestHeaders, body: JSON.stringify(body), cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(10000),
  })
  const result: { error?: string; created?: unknown; userId?: unknown } = await response.json().catch(() => ({}))
  if (!response.ok) throw new CoreAuthError(result.error, response.status)

  const jar = await cookies()
  let session: string | undefined
  for (const line of response.headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(";").map(part => part.trim())
    const index = pair.indexOf("=")
    if (index < 0) continue
    const name = pair.slice(0, index)
    if (!sessionCookieNames.includes(name)) continue
    const value = decodeURIComponent(pair.slice(index + 1))
    // Las otras variantes solo se pasan para borrarlas.
    if (value && name !== sessionCookieName()) continue
    const attribute = (key: string) => attributes.find(item => item.toLowerCase().startsWith(`${key}=`))?.split("=")[1]
    const seconds = attribute("max-age")
    const sameSite = attribute("samesite")?.toLowerCase()
    jar.set(name, value, {
      httpOnly: true, path: "/",
      secure: name.startsWith("__") || attributes.some(item => item.toLowerCase() === "secure"),
      sameSite: sameSite === "strict" || sameSite === "none" ? sameSite : "lax",
      maxAge: seconds === undefined ? undefined : Number(seconds),
    })
    if (value && seconds !== "0") session ??= pair
  }
  // `session` es la cookie tal como Core la emitió, para consultar /v1/me en
  // esta misma petición.
  return { session, newUserId: result.created === true && typeof result.userId === "string" && result.userId ? result.userId : undefined }
}

const createdBusiness = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,120}$/), role: z.string() })

/**
 * Crea el negocio del alta en Core con la sesión de la petición, o devuelve el
 * que ya tenía la cuenta (Core reutiliza la membresía), así que reintentar
 * conserva el ID. Fidelity guarda su negocio con ese mismo ID.
 */
export async function createCoreBusiness(input: { name: string; category?: string; iconName?: string; hasUploadedLogo?: boolean }) {
  const session = await getKodaSessionCookie()
  if (!session) throw new Error("No hay sesión Koda")
  const body = {
    name: input.name.trim().slice(0, 80),
    ...(input.hasUploadedLogo && { hasUploadedLogo: true }),
    ...(input.category && { category: input.category.trim().slice(0, 80) }),
    // Core solo acepta íconos con letras minúsculas, números y guiones.
    ...(input.iconName && /^[a-z0-9-]{1,48}$/.test(input.iconName) && { iconName: input.iconName }),
  }
  const response = await fetch(new URL("/v1/businesses", core()), {
    method: "POST", body: JSON.stringify(body), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { "content-type": "application/json", origin: productOrigin(), cookie: session },
  })
  if (!response.ok) {
    const result: { error?: string } = await response.json().catch(() => ({}))
    throw new CoreAuthError(result.error, response.status)
  }
  const created = createdBusiness.parse(await response.json())
  if (created.role !== "admin") throw new CoreAuthError("NOT_ADMIN", 403)
  return created.id
}

export async function recordCoreLogoUpload(businessId: string) {
  const session = await getKodaSessionCookie()
  if (!session) throw new CoreAuthError("SIGN_IN_REQUIRED", 401)
  const response = await fetch(new URL(`/v1/businesses/${encodeURIComponent(businessId)}/logo-upload`, core()), {
    method: "POST", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
    headers: { origin: productOrigin(), cookie: session },
  })
  if (!response.ok) throw new CoreAuthError(undefined, response.status)
  return z.object({ firstUpload: z.boolean() }).parse(await response.json())
}

/**
 * Activa Fidelity en el negocio de Core con la sesión de la petición. Core lo
 * exige a un administrador y es idempotente, así que reintentar es seguro.
 */
export async function activateCoreFidelity(businessId: string) {
  const session = await getKodaSessionCookie()
  if (!session) throw new Error("No hay sesión Koda")
  const response = await fetch(new URL(`/v1/businesses/${encodeURIComponent(businessId)}/products/fidelity`, core()), {
    method: "PUT", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    headers: { origin: productOrigin(), cookie: session },
  })
  if (!response.ok) {
    const result: { error?: string } = await response.json().catch(() => ({}))
    throw new CoreAuthError(result.error, response.status)
  }
}

async function requestCoreClosure(path: string) {
  const token = process.env.KODA_FIDELITY_DELETE_USER_TOKEN
  if (!token) throw new Error("Falta KODA_FIDELITY_DELETE_USER_TOKEN")
  const response = await fetch(new URL(path, core()), {
    method: "DELETE", headers: { authorization: `Bearer ${token}` }, cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error(`Koda Core no completó el cierre (${response.status})`)
}

/**
 * Pide a Core cerrar la cuenta de una persona del negocio. Core decide si borra
 * la identidad o la conserva porque la usa otro producto. Repetirlo es seguro.
 */
export async function closeCoreUser(subjectId: string, businessId: string) {
  await requestCoreClosure(`/v1/internal/users/${encodeURIComponent(subjectId)}?business=${encodeURIComponent(businessId)}`)
}

/** Retira Fidelity del negocio en Core, después de cerrar a sus personas. */
export async function retireCoreFidelity(businessId: string) {
  await requestCoreClosure(`/v1/internal/businesses/${encodeURIComponent(businessId)}/products/fidelity`)
}
