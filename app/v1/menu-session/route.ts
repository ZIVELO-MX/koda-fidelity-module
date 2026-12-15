import { getAmplifyUser } from "@/lib/amplify-auth"
import { prisma } from "@/lib/prisma"
import { createMenuSessions, menuSessionSeconds } from "@/lib/koda-core/menu-session.mjs"

const sessions = createMenuSessions((sql: string, values: unknown[]) =>
  prisma.$queryRawUnsafe(sql, ...values),
)
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }
const valid = (value: string | null): value is string => value !== null && /^[A-Za-z0-9_-]{43}$/.test(value)

export async function GET(request: Request) {
  const menuOrigin = process.env.KODA_MENU_ORIGIN
  if (process.env.KODA_CORE_ENABLED !== "true" || !menuOrigin) return new Response(null, { status: 404 })
  const parameters = new URL(request.url).searchParams
  const state = parameters.get("state")
  const challenge = parameters.get("challenge")
  if (!valid(state) || !valid(challenge)) return new Response(null, { status: 400, headers })
  const callback = new URL("/api/koda-core/session/callback", menuOrigin)
  callback.searchParams.set("state", state)
  try {
    const { data: { user } } = await getAmplifyUser(request)
    if (!user) {
      callback.searchParams.set("error", "sign_in_required")
    } else {
      const code = await sessions.issue(user.id, challenge)
      if (code) callback.searchParams.set("code", code)
      else callback.searchParams.set("error", "unavailable")
    }
  } catch {
    callback.searchParams.set("error", "unavailable")
  }
  return new Response(null, { status: 303, headers: { ...headers, Location: callback.href } })
}

export async function POST(request: Request) {
  if (process.env.KODA_CORE_ENABLED !== "true") return new Response(null, { status: 404 })
  try {
    const { code, verifier } = await request.json()
    const token = await sessions.exchange(code, verifier)
    return token
      ? Response.json({ token, maxAge: menuSessionSeconds }, { headers })
      : Response.json({ error: "INVALID_GRANT" }, { status: 401, headers })
  } catch {
    return Response.json({ error: "UNAVAILABLE" }, { status: 503, headers })
  }
}
