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
// Los IDs de las cuentas demo son los subjects de Core (KODA_DEMO_SUBJECTS, el
// contenido de .local/core-demo-subjects.json de koda-core) para que Fidelity y
// Menu reconozcan a los mismos usuarios al pasar de Core al simulador. Sin Core,
// usa los de demo-subjects.json, que también siembra Fidelity.
import { createServer } from "node:http"
import { createHash, randomBytes } from "node:crypto"
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { authPolicy, teamReply } from "./team.mjs"

const port = Number(process.env.PORT ?? 3100)
const demoPassword = process.env.KODA_LOCAL_DEMO_PASSWORD || "Koda1234!"
const signupToken = process.env.KODA_FIDELITY_SIGNUP_TOKEN || "local-koda-fidelity-signup-token-sin-valor-real"
const menuOrigin = process.env.KODA_MENU_ORIGIN ?? "http://localhost:3001"
const stateFile = process.env.STATE_FILE ?? "/data/state.json"
const subjects = JSON.parse(process.env.KODA_DEMO_SUBJECTS
  || readFileSync(new URL("./demo-subjects.json", import.meta.url), "utf8"))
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
  "admin.demo@example.com": { id: subjects["admin.demo@example.com"], name: "Administración Demo", membership: { businessId: "demo-negocio", role: "admin" } },
  "sellador.demo@example.com": { id: subjects["sellador.demo@example.com"], name: "Sellador Demo", membership: { businessId: "demo-negocio", role: "member" } },
  "cliente.demo@example.com": { id: subjects["cliente.demo@example.com"], name: "Cliente Demo", membership: null },
  "onboarding.demo@example.com": { id: subjects["onboarding.demo@example.com"], name: "Onboarding Demo", membership: { businessId: "demo-onboarding", role: "admin" } },
  "alta.demo@example.com": { id: subjects["alta.demo@example.com"], name: "Alta Demo", membership: null },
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
  if (!demo.id) throw new Error(`Falta el subject de ${email}`)
  state.accounts[email] ??= { ...structuredClone(demo), passwordHash: null }
  // Los subjects cambian si Core recrea su directorio.
  state.accounts[email].id = demo.id
  state.accounts[email].demo = true
  // Negocio empieza sin verificar para probar el botón de Configuración.
  state.accounts[email].emailVerified ??= email !== "admin.demo@example.com"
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
  // Como Core, una respuesta sin cuerpo (204) no lleva Content-Type.
  const type = body === undefined ? {} : { "Content-Type": "application/json" }
  response.writeHead(status, { ...type, "Cache-Control": "private, no-store", ...headers })
  response.end(body === undefined ? "" : JSON.stringify(body))
}

const sessionPaths = new Set(["/v1/session/login", "/v1/session/logout", "/v1/session/signup",
  "/v1/session/password-reset/request", "/v1/session/password-reset", "/v1/session/verification-email"])

// El método que espera cada ruta, como Core: un método equivocado recibe 405
// antes de revisar el origen o la sesión. undefined si la ruta no existe.
function expectedMethod(pathname) {
  if (sessionPaths.has(pathname) || pathname === "/v1/businesses" || pathname === "/v1/demo/reset") return "POST"
  if (pathname === "/v1/me") return "GET"
  if (/^\/v1\/businesses\/[A-Za-z0-9_-]{1,120}\/logo-upload$/.test(pathname)) return "POST"
  const match = pathname.match(/^\/v1\/businesses\/[A-Za-z0-9_-]{1,120}(?:\/products\/([a-z]+))?$/)
  if (!match) return undefined
  if (match[1] === undefined) return "GET"
  return products.has(match[1]) ? "PUT" : undefined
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

function currentEmail(request) {
  const token = sessionToken(request)
  if (!token) return undefined
  return state.sessions[token]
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
  if (request.method === "GET" && pathname === "/v1/auth-policy") return send(response, 200, authPolicy)
  if (/^\/v1\/(?:invitations\/|businesses\/[^/]+\/(?:members|invitations)(?:\/|$))/.test(pathname)) {
    const email = state.sessions[sessionToken(request)]
    const reply = teamReply({
      method: request.method, pathname, trusted: allowedOrigin(request.headers.origin), email, account: email && state.accounts[email],
      body: ["POST", "PUT"].includes(request.method) ? await readJson(request) : null, state, save,
    })
    return reply ? send(response, reply.status, reply.body) : send(response, 404, { error: "NOT_FOUND" })
  }
  const method = expectedMethod(pathname)
  if (!method) return send(response, 404, { error: "NOT_FOUND" })
  // En Core, crear negocio y el reinicio demo solo existen como POST: otro
  // método no encuentra la ruta.
  if (request.method !== method) {
    return ["/v1/businesses", "/v1/demo/reset"].includes(pathname)
      ? send(response, 404, { error: "NOT_FOUND" }) : send(response, 405, { error: "METHOD_NOT_ALLOWED" })
  }
  const origin = request.headers.origin
  const writesBusiness = request.method !== "GET" && /^\/v1\/(?:session|businesses|demo)\//.test(`${pathname}/`)
  if (writesBusiness && !allowedOrigin(origin)) return send(response, 403, { error: "FORBIDDEN" })

  if (request.method === "POST" && pathname === "/v1/session/signup") {
    const body = await readJson(request)
    const email = normalized(body?.email)
    if (!validName(body?.name) || !validEmail(email) || !validPassword(body?.password)) {
      return send(response, 400, { error: "INVALID_SIGNUP" })
    }
    // Como Core, la respuesta no revela si la cuenta existe. Solo el servidor de
    // Fidelity, con su credencial, recibe `created` y `userId`.
    const created = !state.accounts[email]
    const trusted = Boolean(signupToken) && request.headers.authorization === `Bearer ${signupToken}`
    const reply = { ok: true, ...(trusted && { created }) }
    if (!created) {
      const recovery = origin === menuOrigin ? "/forgot-password" : "/login?recover=true"
      console.info(`Ya tienes una cuenta de Koda con ${email}: ${origin}/login · ${origin}${recovery}`)
      return send(response, 202, reply)
    }
    // Sin correo, la verificación se da por hecha.
    const userId = newId("user")
    state.accounts[email] = { id: userId, name: body.name.trim(), passwordHash: hash(body.password), membership: null }
    save()
    return send(response, 202, { ...reply, ...(trusted && { userId }) })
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

  const email = currentEmail(request)
  const account = email && state.accounts[email]
  if (!account) return send(response, 401, { error: "SIGN_IN_REQUIRED" })
  const membership = account.membership
  const business = membership ? state.businesses[membership.businessId] : undefined

  // Sin correo, el simulador da por abierto el enlace: al recargar ya aparece verificado.
  if (pathname === "/v1/session/verification-email") {
    if (account.emailVerified !== false) return send(response, 409, { error: "ALREADY_VERIFIED" })
    account.emailVerified = true
    save()
    return send(response, 202, { ok: true })
  }

  if (request.method === "POST" && pathname === "/v1/demo/reset") {
    if (account.demo) resetDemo(email)
    return send(response, 204)
  }

  if (request.method === "GET" && pathname === "/v1/me") {
    return send(response, 200, {
      user: { id: account.id, email, name: account.name ?? null, emailVerified: account.emailVerified !== false },
      businesses: business ? [{ id: business.id, name: business.name, role: membership.role, products: business.products }] : [],
    })
  }

  if (request.method === "POST" && pathname === "/v1/businesses") {
    const body = await readJson(request)
    // Si la cuenta ya tiene negocio, Core devuelve su membresía.
    if (business) return send(response, 200, { id: business.id, role: membership.role })
    if (!validName(body?.name)) return send(response, 400, { error: "INVALID_NAME" })
    const created = {
      id: newId("biz"), name: body.name.trim(),
      category: typeof body.category === "string" ? body.category.slice(0, 80) : null,
      iconName: typeof body.iconName === "string" && body.iconName ? body.iconName.slice(0, 40) : null,
      brandColor: "#ff6b35", products: [], hasUploadedLogo: body.hasUploadedLogo === true,
      logoUrl: typeof body.logo === "string" && body.logo.startsWith("data:image/") ? body.logo : null,
    }
    if (validName(body.ownerName)) account.name = body.ownerName.trim().slice(0, 120)
    state.businesses[created.id] = created
    account.membership = { businessId: created.id, role: "admin" }
    save()
    return send(response, 200, { id: created.id, role: "admin" })
  }

  const logoUpload = pathname.match(/^\/v1\/businesses\/([A-Za-z0-9_-]{1,120})\/logo-upload$/)
  if (request.method === "POST" && logoUpload) {
    if (!business || logoUpload[1] !== business.id) return send(response, 404, { error: "NOT_FOUND" })
    const firstUpload = !business.hasUploadedLogo && !business.logoUrl
    business.hasUploadedLogo = true
    save()
    return send(response, 200, { firstUpload, hasUploadedLogo: true })
  }

  const profile = pathname.match(/^\/v1\/businesses\/([A-Za-z0-9_-]{1,120})$/)
  if (request.method === "GET" && profile) {
    if (!business || profile[1] !== business.id) return send(response, 404, { error: "NOT_FOUND" })
    // Como Core, category e iconName se omiten cuando no tienen valor.
    const { id, name, category, iconName, brandColor, logoUrl } = business
    return send(response, 200, { id, name, ...(category && { category }), ...(iconName && { iconName }), brandColor, logoUrl, hasUploadedLogo: Boolean(business.hasUploadedLogo || logoUrl) })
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
// En Docker, local-dev publica el puerto solo en loopback y define HOST.
}).listen(port, process.env.HOST ?? "127.0.0.1", () => console.info(`Koda Core simulado en http://localhost:${port}`))
