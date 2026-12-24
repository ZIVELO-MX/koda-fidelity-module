// El simulador de Core por HTTPS, con un certificado temporal. La compilación de
// producción que prueban los e2e no acepta Core por HTTP.
import { execFileSync } from "node:child_process"
import { mkdirSync, readFileSync, rmSync } from "node:fs"
import { request } from "node:http"
import { createServer } from "node:https"

const folder = "test-results/core-mock"
rmSync(folder, { recursive: true, force: true })
mkdirSync(folder, { recursive: true })
execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost",
  "-addext", "subjectAltName=DNS:localhost", "-keyout", `${folder}/key.pem`, "-out", `${folder}/cert.pem`], { stdio: "ignore" })
process.env.STATE_FILE = `${folder}/state.json`
await import("../local/koda-core-mock/server.mjs")

createServer({ key: readFileSync(`${folder}/key.pem`), cert: readFileSync(`${folder}/cert.pem`) }, (incoming, outgoing) => {
  const upstream = request({ host: "127.0.0.1", port: 3100, path: incoming.url, method: incoming.method, headers: incoming.headers }, reply => {
    outgoing.writeHead(reply.statusCode, reply.rawHeaders)
    reply.pipe(outgoing)
  })
  upstream.on("error", () => outgoing.destroy())
  incoming.pipe(upstream)
}).listen(3143, "127.0.0.1")
