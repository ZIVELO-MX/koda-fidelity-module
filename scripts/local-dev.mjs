// Modo local: Amplify local (backend, PostgreSQL, Auth y Mailpit en Docker),
// el servidor de Next.js y, con --core-mock, el Koda Core simulado.
//   pnpm local:dev              Fidelity sin Koda Core
//   pnpm local:dev --core       Fidelity con Core compartido
//   pnpm local:dev --core-mock  Fidelity con el Koda Core simulado
//   pnpm local:stop             detiene todo y conserva los datos
import { spawn, spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { loadEnvFile } from "node:process"

const mode = process.argv[2] === "stop" ? "stop" : "dev"
const sharedCore = process.argv.includes("--core")
const coreRoot = resolve(process.env.KODA_CORE_CHECKOUT ?? "../koda-core")
const useSharedCore = sharedCore && existsSync(resolve(coreRoot, "scripts/local-demo.mjs"))
const coreMock = process.argv.includes("--core-mock") || (sharedCore && !useSharedCore)
const menuOrigin = "http://localhost:3001"
const appUrl = "http://localhost:3000"
const coreUrl = "http://localhost:3100"
const mockContainer = "koda-fidelity-core-mock"
const coreStartTimeout = 30_000

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} terminó con ${result.status}`)
}

if (mode === "stop") {
  run("aws", ["amplifygen3", "local", "stop"])
  spawnSync("docker", ["stop", mockContainer], { stdio: "ignore" })
  process.exit(0)
}

run("docker", ["info", "--format", "{{.ServerVersion}}"])
if (existsSync(".env.development.local")) loadEnvFile(".env.development.local")
if ((process.env.AUTH_SECURITY_SECRET ?? "").length < 32) {
  console.error("Define AUTH_SECURITY_SECRET (32 bytes o más) en .env.development.local; sin él no se puede iniciar sesión.")
  console.error("  printf 'AUTH_SECURITY_SECRET=%s\\n' \"$(openssl rand -hex 32)\" >> .env.development.local")
  process.exit(1)
}

// Process env gana sobre los archivos .env de Next: una cadena vacía apaga Core
// aunque .env.local tenga KODA_CORE_URL.
const env = { ...process.env, NEXT_PUBLIC_BASE_URL: appUrl, KODA_CORE_URL: "", KODA_MENU_PANEL_ORIGIN: sharedCore ? menuOrigin : "", PORT: "3000" }
// El mock no valida sesiones: solo escucha en loopback.
async function startCoreMock() {
  const exists = spawnSync("docker", ["container", "inspect", mockContainer], { stdio: "ignore" }).status === 0
  if (exists) run("docker", ["start", mockContainer])
  else run("docker", ["run", "--detach", "--name", mockContainer, "--publish", "127.0.0.1:3100:3100",
    "--volume", `${resolve("local/koda-core-mock")}:/app:ro`, "node:22-alpine", "node", "/app/server.mjs"])
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      if ((await fetch(new URL("/health", coreUrl))).ok) return
    } catch {}
    await new Promise(done => setTimeout(done, 1000))
  }
  throw new Error("El Koda Core simulado no respondió en 30 segundos")
}

if (useSharedCore) {
  if (!env.FID_LOCAL_DEMO_PASSWORD) throw new Error("Configura FID_LOCAL_DEMO_PASSWORD en .env.development.local")
  env.KODA_CORE_URL = coreUrl
  env.KODA_LOCAL_SHARED_CORE = "true"
} else if (coreMock) {
  if (sharedCore) console.log("No se encontró el checkout de Koda Core. Se usará el simulado.")
  await startCoreMock()
  env.KODA_CORE_URL = coreUrl
  console.log(`Koda Core simulado: ${coreUrl}`)
} else {
  console.log("Koda Core desactivado. Usa --core-mock para activarlo.")
}

const amplify = spawn("aws", ["amplifygen3", "local", "run", "--port", "3002"], { stdio: "inherit", env })
let core
amplify.once("exit", code => {
  core?.kill()
  process.exitCode = code ?? 1
})
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    core?.kill(signal)
    amplify.kill(signal)
  })
}

async function startSharedCore() {
  // Un simulador de una ejecución anterior ocuparía el mismo puerto.
  spawnSync("docker", ["stop", mockContainer], { stdio: "ignore" })
  try {
    const status = spawnSync("aws", ["amplifygen3", "local", "status", "--output", "json"], { encoding: "utf8" })
    if (status.error) throw status.error
    if (status.status !== 0) throw new Error("No se pudo consultar el estado de Amplify local")
    const { endpoint, publishable_key: key } = JSON.parse(status.stdout).data
    if (!endpoint || !key) throw new Error("Amplify local no devolvió la URL y la llave pública")
    core = spawn(process.execPath, ["scripts/local-demo.mjs"], {
      cwd: coreRoot, stdio: "inherit",
      env: { ...env, KODA_AUTH_URL: endpoint, KODA_AUTH_PUBLISHABLE_KEY: key,
        KODA_FIDELITY_ORIGIN: appUrl, KODA_MENU_ORIGIN: menuOrigin,
        KODA_DEMO_SUBJECTS_FILE: resolve(".local/core-demo-subjects.json") },
    })
    await new Promise((resolve, reject) => {
      core.once("spawn", resolve)
      core.once("error", reject)
    })
    let exited = false
    let onExit
    const exit = new Promise(done => { onExit = done })
    const probeStart = Date.now()
    core.once("exit", code => {
      exited = true
      if (code) console.error("Koda Core terminó con código", code)
      onExit()
    })
    // Un solo plazo cubre sondas y pausas, aunque /health acepte la conexión y
    // nunca responda. Solo cuenta el Core compartido: el simulador no da modo.
    const deadline = probeStart + coreStartTimeout
    while (!exited && Date.now() < deadline) {
      const remaining = deadline - Date.now()
      try {
        const health = await fetch(new URL("/health", coreUrl), {
          signal: AbortSignal.timeout(Math.min(2000, remaining)),
        })
        if (health.ok && (await health.json()).mode === "demo-amplify") return
      } catch {}
      const pause = Math.min(1000, deadline - Date.now())
      if (pause > 0) await Promise.race([new Promise(done => setTimeout(done, pause)), exit])
    }
    const waited = ((Date.now() - probeStart) / 1000).toFixed(1)
    throw new Error(exited
      ? `Koda Core terminó antes de responder (${waited} s)`
      : `Koda Core no respondió en ${waited} s`)
  } catch (error) {
    console.error(`${error.message}. Se usará el Koda Core simulado.`)
    const mockStart = Date.now()
    if (core && core.exitCode === null && core.signalCode === null) {
      const stopped = new Promise(done => core.once("exit", done))
      core.kill()
      await stopped
    }
    core = undefined
    // Next ya apunta al mismo puerto, así que no hace falta reiniciarlo.
    await startCoreMock()
    console.log(`Koda Core simulado: ${coreUrl} (listo en ${((Date.now() - mockStart) / 1000).toFixed(1)} s)`)
  }
}

// El servidor de Next.js arranca después de aplicar las migraciones, así que
// cuando responde ya se pueden sembrar los perfiles demo.
async function seedWhenReady() {
  if (!process.env.FID_LOCAL_DEMO_PASSWORD) {
    console.log("Sin FID_LOCAL_DEMO_PASSWORD en .env.development.local: no se siembran los perfiles demo.")
    return
  }
  let ready = false
  for (let attempt = 0; attempt < 180 && amplify.exitCode === null; attempt++) {
    try {
      await fetch(appUrl, { signal: AbortSignal.timeout(2000) })
      ready = true
      break
    } catch {
      await new Promise(resolve => setTimeout(resolve, 1000))
    }
  }
  if (!ready) throw new Error("Fidelity no respondió durante el arranque local")
  const seed = spawnSync("pnpm", ["demo:seed"], { stdio: "inherit", env })
  if (seed.status !== 0) throw new Error("No se pudieron sembrar los perfiles demo")
  if (useSharedCore) await startSharedCore()
}
void seedWhenReady().catch(error => {
  console.error(error.message)
  amplify.kill()
  process.exitCode = 1
})
