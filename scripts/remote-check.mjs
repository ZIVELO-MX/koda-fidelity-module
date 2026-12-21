// Modo remoto: comprueba que el entorno desplegado esté arriba. No hace
// pruebas de seguridad; esas las revisa Raúl aparte.
//   pnpm remote:check
//   FIDELITY_URL=https://… KODA_CORE_URL=https://… pnpm remote:check
const fidelity = new URL(process.env.FIDELITY_URL ?? "https://app.fidelity.holakoda.com")
const core = process.env.KODA_CORE_URL ? new URL(process.env.KODA_CORE_URL) : null

const checks = [
  { name: "Fidelity responde en /", url: new URL("/", fidelity), ok: status => status < 400 },
  { name: "Fidelity sirve /login", url: new URL("/login", fidelity), ok: status => status === 200 },
  // Sin sesión, Core debe pedirla: un 401 prueba que el servicio responde.
  ...(core ? [{ name: "Koda Core responde en /v1/me", url: new URL("/v1/me", core), ok: status => status === 401 }] : []),
]

let failed = false
for (const check of checks) {
  const started = Date.now()
  try {
    const response = await fetch(check.url, { redirect: "manual", signal: AbortSignal.timeout(10_000) })
    const passed = check.ok(response.status)
    failed ||= !passed
    console.log(`${passed ? "✓" : "✗"} ${check.name}: ${response.status} en ${Date.now() - started} ms`)
  } catch (error) {
    failed = true
    console.log(`✗ ${check.name}: ${error instanceof Error ? error.message : "sin respuesta"}`)
  }
}
if (!core) console.log("· Koda Core no se revisó: define KODA_CORE_URL con su origen remoto.")
process.exitCode = failed ? 1 : 0
