// Mock local de Koda Core (`pnpm local:dev --core-mock` lo corre en Docker): imita solo las lecturas que usa Fidelity
// (`/v1/me` y `/v1/businesses/:id`). No valida la sesión de Amplify: basta con
// que llegue su cookie, así que nunca debe exponerse fuera de loopback.
import { createServer } from "node:http"
import { readFileSync } from "node:fs"

const port = Number(process.env.PORT ?? 3100)
const data = JSON.parse(readFileSync(new URL("./businesses.json", import.meta.url), "utf8"))
const sessionCookie = /(?:^|;\s*)(?:__Host-|__Secure-)?amplifygen3\.session_token=/

function send(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" })
  response.end(JSON.stringify(body))
}

createServer((request, response) => {
  const { pathname } = new URL(request.url ?? "/", "http://localhost")
  // Alta nueva pide este reinicio al iniciar sesión; el simulador no guarda
  // negocios, así que no hay nada que borrar.
  if (request.method === "POST" && pathname === "/v1/demo/reset") {
    if (!sessionCookie.test(request.headers.cookie ?? "")) return send(response, 401, { error: "SIGN_IN_REQUIRED" })
    response.writeHead(204, { "Cache-Control": "no-store" })
    return response.end()
  }
  if (request.method !== "GET") return send(response, 405, { error: "METHOD_NOT_ALLOWED" })
  if (pathname === "/health") return send(response, 200, { ok: true, mock: true })
  if (!sessionCookie.test(request.headers.cookie ?? "")) return send(response, 401, { error: "SIGN_IN_REQUIRED" })

  if (pathname === "/v1/me") {
    return send(response, 200, {
      businesses: data.businesses.map(({ id, name, role, products }) => ({ id, name, role, products })),
    })
  }
  const match = pathname.match(/^\/v1\/businesses\/([A-Za-z0-9_-]{1,120})$/)
  const business = match && data.businesses.find(candidate => candidate.id === match[1])
  if (business) {
    const { id, name, brandColor, logoUrl } = business
    return send(response, 200, { id, name, brandColor, logoUrl })
  }
  return send(response, 404, { error: "NOT_FOUND" })
}).listen(port, () => console.info(`Koda Core simulado en http://localhost:${port}`))
