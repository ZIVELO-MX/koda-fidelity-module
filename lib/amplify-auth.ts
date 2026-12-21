import { cookies, headers } from "next/headers"
import type { NextRequest } from "next/server"
import { createServerAdmin, createServerAuth, getSessionCookie } from "@aws-amplifygen3/auth-js/server"

const sessionCookie = "amplifygen3.session_token"

function authUrl() {
  const sharedUrl = process.env.KODA_IDENTITY_BACKEND_URL
  if (Boolean(sharedUrl) !== Boolean(process.env.KODA_IDENTITY_PUBLISHABLE_KEY)) {
    throw new Error("Configura la URL y la llave pública del directorio Koda")
  }
  const url = sharedUrl ?? process.env.AMPLIFY_BACKEND_URL
  if (!url) throw new Error("Falta AMPLIFY_BACKEND_URL")
  return new URL("/auth/", url)
}

function publishableKey() {
  const key = process.env.KODA_IDENTITY_PUBLISHABLE_KEY ?? process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY
  if (!key) throw new Error("Falta AMPLIFY_BACKEND_PUBLISHABLE_KEY")
  return key
}

/**
 * Un backend desplegado fija la sesión con `__Host-`. Las otras variantes solo
 * valen con el backend local, que corre por HTTP.
 */
function isTrustedSession(name: string) {
  return name === `__Host-${sessionCookie}` || (name.endsWith(sessionCookie) && authUrl().protocol !== "https:")
}

export async function getKodaSessionCookie() {
  const requestHeaders = await headers()
  const raw = requestHeaders.get("cookie")
  const token = getSessionCookie(requestHeaders)
  if (!raw || !token) return undefined

  const pairs = raw.split(";").map(pair => pair.trim())
  for (const prefix of ["__Host-", "__Secure-", ""]) {
    const name = `${prefix}${sessionCookie}`
    const expected = `${name}=${token}`
    if (isTrustedSession(name) && pairs.includes(expected)) return expected
  }
}

export async function getAmplifyUser(request?: NextRequest) {
  const source = request ? { headers: request.headers } : { cookies: await cookies() }
  const jar = request?.cookies ?? await cookies()
  if (!jar.getAll().some(({ name }) => isTrustedSession(name))) return { data: { user: null }, error: null }
  return createServerAuth({ baseUrl: authUrl().href, publishableKey: publishableKey(), ...source }).getUser()
}

export function amplifyAuthAdmin() {
  return createServerAdmin({ baseUrl: authUrl().href.replace(/\/$/, "") })
}

type AuthReply = { code?: string; user?: { id: string; email?: string; name?: string }; token?: string | null }

export async function postAmplifyAuth(path: string, body: Record<string, unknown>, withSession = false) {
  const baseUrl = authUrl()
  const jar = await cookies()
  const headers = new Headers({ apikey: publishableKey(), "content-type": "application/json", origin: baseUrl.origin })
  if (withSession) {
    const session = jar.getAll().filter(({ name }) => isTrustedSession(name))
    headers.set("cookie", session.map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join("; "))
  }
  const response = await fetch(new URL(path, baseUrl), { method: "POST", headers, body: JSON.stringify(body), cache: "no-store" })
  const result: AuthReply = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw Object.assign(new Error("Amplify Auth rechazó la operación"), { code: result.code, status: response.status })
  }

  let session = false
  for (const line of response.headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(";")
    const index = pair.indexOf("=")
    if (index < 0) continue
    const name = pair.slice(0, index)
    if (!name.endsWith(sessionCookie)) continue
    const value = decodeURIComponent(pair.slice(index + 1))
    const seconds = attributes.find((attribute) => /^\s*max-age=/i.test(attribute))?.split("=")[1]
    const maxAge = seconds === undefined ? undefined : Number(seconds)
    jar.set(name, value, { httpOnly: true, secure: name.startsWith("__"), sameSite: "lax", path: "/", maxAge })
    session ||= Boolean(value)
  }
  return { ...result, session }
}
