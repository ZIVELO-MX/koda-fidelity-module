// Koda Core simulado para el modo local (`pnpm local:dev --core-mock`, o como
// respaldo de `--core` cuando Core no arranca o se cae). Corre en Docker, solo
// en loopback, y guarda su estado en /data para conservar cuentas, negocios y
// sesiones entre arranques. No valida identidades reales.
//
// Imita las rutas del contrato v1 de Auth de Koda Core (docs/auth-contract.md
// en koda-core): sesión (login, logout, signup y cambio de contraseña),
// `/v1/me`, alta y perfil del negocio, activación de productos y
// `/v1/demo/reset`. Debe coincidir con el simulador de Menu, porque el primero
// que ocupa el puerto 3100 sirve a las dos apps.
//
// Mientras Fidelity inicie sesión con Amplify Auth, el simulador también acepta
// esa cookie y la valida contra Amplify local (AMPLIFY_AUTH_URL).
import { createServer } from "node:http"
import { createHash, randomBytes } from "node:crypto"
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"

const port = Number(process.env.PORT ?? 3100)
const demoPassword = process.env.KODA_LOCAL_DEMO_PASSWORD || "Koda1234!"
const stateFile = process.env.STATE_FILE ?? "/data/state.json"
const amplifyAuthUrl = process.env.AMPLIFY_AUTH_URL || undefined
const amplifyKey = process.env.AMPLIFY_PUBLISHABLE_KEY ?? ""
const amplifyOrigin = process.env.AMPLIFY_ORIGIN ?? "http://localhost:3002"
const cookieName = "amplifygen3.session_token"
// Igual que el Core local independiente: los POST de sesión, las escrituras de
// negocio y el reinicio demo se aceptan desde los orígenes de Fidelity y Menu o
// desde cualquier origen HTTP exacto de loopback, en cualquier puerto.
const allowedOrigins = new Set([
  process.env.KODA_FIDELITY_ORIGIN ?? "http://localhost:3000",
  process.env.KODA_MENU_ORIGIN ?? "http://localhost:3001",
])
const loopbackOrigin = value => {
  try {
    const url = new URL(value)
    return url.protocol === "http:" && url.origin === value && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  } catch {
    return false
  }
}
const allowedOrigin = value => typeof value === "string" && (allowedOrigins.has(value) || loopbackOrigin(value))
const products = new Set(["fidelity", "menu"])
const hash = value => createHash("sha256").update(String(value)).digest("hex")
const newId = prefix => `${prefix}-${randomBytes(8).toString("hex")}`

// Perfiles de prueba; deben coincidir con lib/local-demo-profiles.ts y con las
// cuentas demo de Koda Core.
const demoBusinesses = {
  "demo-negocio": { id: "demo-negocio", name: "Café Hola Koda", category: "Café", iconName: "coffee", brandColor: "#ff6b35", logoUrl: null, products: ["fidelity", "menu"] },
  "demo-onboarding": { id: "demo-onboarding", name: "Negocio Nuevo", category: null, iconName: null, brandColor: "#ff6b35", logoUrl: null, products: ["fidelity"] },
}
const demos = {
  "admin.demo@example.com": { id: "local-demo-owner", name: "Administración Demo", membership: { businessId: "demo-negocio", role: "admin" } },
  "sellador.demo@example.com": { id: "local-demo-member", name: "Sellador Demo", membership: { businessId: "demo-negocio", role: "member" } },
  "cliente.demo@example.com": { id: "local-demo-customer", name: "Cliente Demo", membership: null },
  "onboarding.demo@example.com": { id: "local-demo-onboarding", name: "Onboarding Demo", membership: { businessId: "demo-onboarding", role: "admin" } },
  "alta.demo@example.com": { id: "local-demo-signup", name: "Alta Demo", membership: null },
}
// Menu llama Negocio al administrador; es la misma cuenta.
const aliases = { "negocio.demo@example.com": "admin.demo@example.com" }
const canonical = email => aliases[email] ?? email

function load() {
  try {
    const saved = JSON.parse(readFileSync(stateFile, "utf8"))
    if (saved?.accounts && saved?.businesses) return { sessions: {}, resets: {}, ...saved }
  } catch {}
  return { accounts: {}, businesses: {}, sessions: {}, resets: {} }
}
const state = load()
for (const [id, business] of Object.entries(demoBusinesses)) state.businesses[id] ??= structuredClone(business)
for (const [email, demo] of Object.entries(demos)) {
  state.accounts[email] ??= { ...structuredClone(demo), passwordHash: null }
  state.accounts[email].demo = true
}
function save() {
  mkdirSync(dirname(stateFile), { recursive: true })
  writeFileSync(`${stateFile}.tmp`, JSON.stringify(state))
  renameSync(`${stateFile}.tmp`, stateFile)
}
save()

// Igual que Core: Onboarding vuelve a tener Menu sin activar y Alta nueva pierde
// los negocios que creó, siempre que nadie más pertenezca a ellos.
function resetDemo(email) {
  const account = state.accounts[email]
  if (email === "onboarding.demo@example.com") {
    account.membership = { businessId: "demo-onboarding", role: "admin" }
    const business = state.businesses["demo-onboarding"]
    business.products = business.products.filter(product => product !== "menu")
  }
  if (email === "alta.demo@example.com") {
    const businessId = account.membership?.role === "admin" ? account.membership.businessId : undefined
    const shared = Object.entries(state.accounts).some(([other, item]) => other !== email && item.membership?.businessId === businessId)
    if (businessId && !demoBusinesses[businessId] && !shared) delete state.businesses[businessId]
    account.membership = null
  }
  save()
}

function send(response, status, body, headers = {}) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "private, no-store", ...headers })
  response.end(body === undefined ? "" : JSON.stringify(body))
}

async function readJson(request) {
  let text = ""
  for await (const chunk of request) {
    text += chunk
    if (text.length > 1_200_000) return null
  }
  try { return JSON.parse(text || "{}") } catch { return null }
}

function sessionToken(request) {
  const match = (request.headers.cookie ?? "").match(/(?:^|;\s*)(?:__Host-|__Secure-)?amplifygen3\.session_token=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : undefined
}

function startSession(response, email) {
  const value = randomBytes(24).toString("hex")
  state.sessions[value] = email
  save()
  return send(response, 200, { ok: true }, { "Set-Cookie": `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Lax` })
}

// Sesiones de Amplify Auth (Fidelity todavía entra con Amplify): se validan una
// vez contra Amplify local y se recuerdan unos minutos.
const amplifySessions = new Map()
async function amplifyEmail(token) {
  if (!amplifyAuthUrl) return undefined
  const cached = amplifySessions.get(token)
  if (cached && cached.until > Date.now()) return cached.email
  try {
    const reply = await fetch(new URL("/auth/get-session", amplifyAuthUrl), {
      headers: { cookie: `${cookieName}=${encodeURIComponent(token)}`, apikey: amplifyKey, origin: amplifyOrigin },
      signal: AbortSignal.timeout(3000),
    })
    const email = reply.ok ? (await reply.json())?.user?.email?.toLowerCase() : undefined
    if (!email) return undefined
    amplifySessions.set(token, { email, until: Date.now() + 5 * 60_000 })
    return email
  } catch {
    return undefined
  }
}

async function currentEmail(request) {
  const token = sessionToken(request)
  if (!token) return undefined
  const email = state.sessions[token] ?? canonical(await amplifyEmail(token) ?? "")
  if (!email) return undefined
  // Una cuenta de Amplify que el simulador no conocía entra sin negocio.
  if (!state.accounts[email]) {
    state.accounts[email] = { id: newId("user"), name: email.split("@")[0], passwordHash: null, membership: null }
    save()
  }
  return email
}

const validEmail = value => typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
const validPassword = value => typeof value === "string" && value.length >= 8 && /[A-Z]/.test(value) && /[^A-Za-z0-9]/.test(value)
const validName = value => typeof value === "string" && value.trim().length > 0 && value.trim().length <= 80
const normalized = value => typeof value === "string" ? canonical(value.trim().toLowerCase()) : ""

const absoluteUrl = value => {
  try {
    const url = new URL(value)
    return ["http:", "https:"].includes(url.protocol) ? url : undefined
  } catch {
    return undefined
  }
}

createServer(async (request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost")
  if (request.method === "GET" && pathname === "/health") return send(response, 200, { ok: true, mock: true })
  const origin = request.headers.origin
  const writesBusiness = request.method !== "GET" && /^\/v1\/(?:session|businesses|demo)\//.test(`${pathname}/`)
  if (writesBusiness && !allowedOrigin(origin)) return send(response, 403, { error: "FORBIDDEN" })

  if (request.method === "POST" && pathname === "/v1/session/signup") {
    const body = await readJson(request)
    const email = normalized(body?.email)
    if (!validName(body?.name) || !validEmail(email) || !validPassword(body?.password) || state.accounts[email]) {
      return send(response, 400, { error: "INVALID_SIGNUP" })
    }
    // Sin correo, la verificación se da por hecha.
    state.accounts[email] = { id: newId("user"), name: body.name.trim(), passwordHash: hash(body.password), membership: null }
    save()
    return send(response, 202, { ok: true })
  }

  if (request.method === "POST" && pathname === "/v1/session/login") {
    const body = await readJson(request)
    const email = normalized(body?.email)
    const account = state.accounts[email]
    const valid = account && (account.passwordHash
      ? account.passwordHash === hash(body?.password)
      : account.demo && body?.password === demoPassword)
    if (!valid) return send(response, 401, { error: "INVALID_CREDENTIALS" })
    if (account.demo) resetDemo(email)
    return startSession(response, email)
  }

  if (request.method === "POST" && pathname === "/v1/session/logout") {
    const token = sessionToken(request)
    if (token && state.sessions[token]) {
      delete state.sessions[token]
      save()
    }
    return send(response, 200, { ok: true }, { "Set-Cookie": `${cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` })
  }

  // Sin correo, el simulador escribe en su registro el enlace con un token de
  // prueba de un solo uso. Solo acepta destinos de Fidelity o Menu y del mismo
  // origen que la solicitud, como Core.
  if (request.method === "POST" && pathname === "/v1/session/password-reset/request") {
    const body = await readJson(request)
    const email = normalized(body?.email)
    const destination = absoluteUrl(body?.redirectTo)
    if (!validEmail(email) || !destination || destination.origin !== origin) {
      return send(response, 400, { error: "INVALID_PASSWORD_RESET_REQUEST" })
    }
    if (state.accounts[email]) {
      const value = randomBytes(24).toString("hex")
      state.resets[value] = { email, until: Date.now() + 60 * 60_000 }
      save()
      destination.searchParams.set("token", value)
      console.info(`Cambio de contraseña de ${email}: ${destination.href}`)
    }
    return send(response, 202, { ok: true })
  }

  if (request.method === "POST" && pathname === "/v1/session/password-reset") {
    const body = await readJson(request)
    const reset = typeof body?.token === "string" ? state.resets[body.token] : undefined
    if (!reset || reset.until < Date.now() || !validPassword(body?.newPassword)) {
      return send(response, 400, { error: "INVALID_PASSWORD_RESET" })
    }
    delete state.resets[body.token]
    state.accounts[reset.email].passwordHash = hash(body.newPassword)
    // El producto vuelve a pedir el inicio de sesión.
    for (const [value, owner] of Object.entries(state.sessions)) if (owner === reset.email) delete state.sessions[value]
    save()
    return send(response, 200, { ok: true })
  }

  const email = await currentEmail(request)
  const account = email && state.accounts[email]
  if (!account) return send(response, 401, { error: "SIGN_IN_REQUIRED" })
  const membership = account.membership
  const business = membership ? state.businesses[membership.businessId] : undefined

  if (request.method === "POST" && pathname === "/v1/demo/reset") {
    if (account.demo) resetDemo(email)
    return send(response, 204)
  }

  if (request.method === "GET" && pathname === "/v1/me") {
    return send(response, 200, {
      user: { id: account.id, email, name: account.name ?? null },
      businesses: business ? [{ id: business.id, name: business.name, role: membership.role, products: business.products }] : [],
    })
  }

  if (request.method === "POST" && pathname === "/v1/businesses") {
    const body = await readJson(request)
    // Si la cuenta ya tiene negocio, Core devuelve su membresía.
    if (business) return send(response, 200, { id: business.id, role: membership.role })
    if (!validName(body?.name)) return send(response, 400, { error: "INVALID_BUSINESS" })
    const created = {
      id: newId("biz"), name: body.name.trim(),
      category: typeof body.category === "string" ? body.category.slice(0, 80) : null,
      iconName: typeof body.iconName === "string" && body.iconName ? body.iconName.slice(0, 40) : null,
      brandColor: "#ff6b35", products: [],
      logoUrl: typeof body.logo === "string" && body.logo.startsWith("data:image/") ? body.logo : null,
    }
    if (validName(body.ownerName)) account.name = body.ownerName.trim().slice(0, 120)
    state.businesses[created.id] = created
    account.membership = { businessId: created.id, role: "admin" }
    save()
    return send(response, 200, { id: created.id, role: "admin" })
  }

  const profile = pathname.match(/^\/v1\/businesses\/([A-Za-z0-9_-]{1,120})$/)
  if (request.method === "GET" && profile) {
    if (!business || profile[1] !== business.id) return send(response, 404, { error: "NOT_FOUND" })
    const { id, name, category, iconName, brandColor, logoUrl } = business
    return send(response, 200, { id, name, category, iconName, brandColor, logoUrl })
  }

  const activation = pathname.match(/^\/v1\/businesses\/([A-Za-z0-9_-]{1,120})\/products\/([a-z]+)$/)
  if (request.method === "PUT" && activation && products.has(activation[2])) {
    if (!business || activation[1] !== business.id) return send(response, 404, { error: "NOT_FOUND" })
    if (membership.role !== "admin") return send(response, 403, { error: "FORBIDDEN" })
    business.products = [...new Set([...business.products, activation[2]])]
    save()
    return send(response, 200, { businessId: business.id, product: activation[2], active: true })
  }
  return send(response, 404, { error: "NOT_FOUND" })
}).listen(port, () => console.info(`Koda Core simulado en http://localhost:${port}`))
