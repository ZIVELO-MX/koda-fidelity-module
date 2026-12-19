import { cookies } from "next/headers"
import { createServerAdmin, createServerAuth, getSessionCookie } from "@aws-amplifygen3/auth-js/server"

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

export async function getKodaSessionCookie() {
  const jar = await cookies()
  const token = getSessionCookie(jar, { baseUrl: authUrl().href })
  return token ? `amplifygen3.session_token=${encodeURIComponent(token)}` : undefined
}

export async function getAmplifyUser(request?: Request) {
  const source = request ? { headers: request.headers } : { cookies: await cookies() }
  if (!getSessionCookie(request ?? (await cookies()))) return { data: { user: null }, error: null }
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
    const session = jar.getAll().filter(({ name }) => name.endsWith("amplifygen3.session_token"))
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
    if (!name.endsWith("amplifygen3.session_token")) continue
    const value = decodeURIComponent(pair.slice(index + 1))
    const seconds = attributes.find((attribute) => /^\s*max-age=/i.test(attribute))?.split("=")[1]
    const maxAge = seconds === undefined ? undefined : Number(seconds)
    jar.set(name, value, { httpOnly: true, secure: name.startsWith("__"), sameSite: "lax", path: "/", maxAge })
    session ||= Boolean(value)
  }
  return { ...result, session }
}
