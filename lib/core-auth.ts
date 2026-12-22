import { cache } from "react"
import { cookies, headers } from "next/headers"
import { z } from "zod"
import { coreOrigin } from "@/lib/core-origin"
import { siteConfig } from "@/lib/site-config"

// Koda Core es el dueño de la identidad (contrato v1 de Auth, docs/auth-contract.md
// en koda-core). Fidelity llama a Core desde su servidor, guarda en su propio
// dominio la cookie que Core devuelve y la reenvía a Core en cada consulta.

const sessionCookieNames = ["__Host-amplifygen3.session_token", "__Secure-amplifygen3.session_token", "amplifygen3.session_token"]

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
  const pairs = raw.split(";").map(pair => pair.trim())
  for (const name of sessionCookieNames) {
    const matches = pairs.filter(pair => pair.startsWith(`${name}=`))
    if (matches.length > 1) return undefined
    if (matches.length === 1 && matches[0].length > name.length + 1) return matches[0]
  }
}

export async function getKodaSessionCookie() {
  return sessionCookieFrom((await headers()).get("cookie"))
}

const coreMe = z.object({
  user: z.object({ id: z.string().min(1), email: z.string().nullable(), name: z.string().nullable() }),
  businesses: z.array(z.object({ id: z.string(), name: z.string(), role: z.string(), products: z.array(z.string()) })),
})

export type CoreUser = {
  id: string
  email?: string
  name?: string
  // Core solo entrega sesión a cuentas con el correo verificado.
  email_confirmed_at: string
}
type UserResult = { data: { user: CoreUser | null }; error: Error | null }

const coreVerified = "koda-core"

async function readUser(cookie: string | undefined): Promise<UserResult> {
  if (!cookie) return { data: { user: null }, error: null }
  try {
    const response = await fetch(new URL("/v1/me", core()), {
      headers: { cookie }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    })
    if (response.status === 401) return { data: { user: null }, error: null }
    if (!response.ok) throw new Error(`Koda Core respondió ${response.status}`)
    const { user } = coreMe.parse(await response.json())
    return {
      data: { user: { id: user.id, email: user.email ?? undefined, name: user.name ?? undefined, email_confirmed_at: coreVerified } },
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

export class CoreAuthError extends Error {
  constructor(readonly code: string | undefined, readonly status: number) {
    super("Koda Core rechazó la operación")
  }
}

/**
 * Llama a una ruta de sesión de Core y pasa al navegador cada Set-Cookie que
 * devuelve, con sus atributos, en el dominio de Fidelity.
 */
export async function postCoreSession(path: "login" | "logout" | "signup" | "password-reset/request" | "password-reset",
  body: Record<string, unknown>, withSession = false) {
  const requestHeaders = new Headers({ "content-type": "application/json", origin: productOrigin() })
  if (withSession) {
    const session = await getKodaSessionCookie()
    if (session) requestHeaders.set("cookie", session)
  }
  const response = await fetch(new URL(`/v1/session/${path}`, core()), {
    method: "POST", headers: requestHeaders, body: JSON.stringify(body), cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(10000),
  })
  const result: { error?: string } = await response.json().catch(() => ({}))
  if (!response.ok) throw new CoreAuthError(result.error, response.status)

  const jar = await cookies()
  let session = false
  for (const line of response.headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(";").map(part => part.trim())
    const index = pair.indexOf("=")
    if (index < 0) continue
    const name = pair.slice(0, index)
    if (!sessionCookieNames.includes(name)) continue
    const value = decodeURIComponent(pair.slice(index + 1))
    const attribute = (key: string) => attributes.find(item => item.toLowerCase().startsWith(`${key}=`))?.split("=")[1]
    const seconds = attribute("max-age")
    const sameSite = attribute("samesite")?.toLowerCase()
    jar.set(name, value, {
      httpOnly: true, path: "/",
      secure: name.startsWith("__") || attributes.some(item => item.toLowerCase() === "secure"),
      sameSite: sameSite === "strict" || sameSite === "none" ? sameSite : "lax",
      maxAge: seconds === undefined ? undefined : Number(seconds),
    })
    session ||= Boolean(value) && seconds !== "0"
  }
  return { session }
}

/**
 * Borra la identidad en Core al cerrar una cuenta. Core responde 204 también si
 * ya no existía. La credencial es exclusiva del worker de cierre.
 */
export async function deleteCoreUser(subjectId: string) {
  const token = process.env.KODA_FIDELITY_DELETE_USER_TOKEN
  if (!token) throw new Error("Falta KODA_FIDELITY_DELETE_USER_TOKEN")
  const response = await fetch(new URL(`/v1/internal/users/${encodeURIComponent(subjectId)}`, core()), {
    method: "DELETE", headers: { authorization: `Bearer ${token}` }, cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(10000),
  })
  if (response.status !== 204) throw new Error(`Koda Core no borró la identidad (${response.status})`)
}
