// Modo local: Amplify local (backend, PostgreSQL, Auth y Mailpit en Docker),
// el servidor de Next.js y, con --core o --core-mock, Koda Core en el puerto 3100.
// Si ya hay un Core o un simulador en el 3100 (por ejemplo, el que levantó Menu),
// se reutiliza. Si Core no arranca o se cae, el simulado toma su lugar en el
// mismo puerto sin reiniciar Next.
//   pnpm local:dev              Fidelity sin Koda Core
//   pnpm local:dev --core       Fidelity con Core compartido
//   pnpm local:dev --core --core-auth
//                              Fidelity con el Core independiente (`npm run local:dev`
//                              de koda-core, con su propio Auth); Fidelity sigue
//                              entrando con su Amplify hasta migrar el login a Core
//   pnpm local:dev --core-mock  Fidelity con el Koda Core simulado
//   pnpm local:stop             detiene todo y conserva los datos
import { spawn, spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { loadEnvFile } from "node:process"

const mode = process.argv[2] === "stop" ? "stop" : "dev"
const sharedCore = process.argv.includes("--core")
const coreRoot = resolve(process.env.KODA_CORE_CHECKOUT ?? "../koda-core")
const coreAuth = process.argv.includes("--core-auth")
const coreScript = coreAuth ? "scripts/local-auth.mjs" : "scripts/local-demo.mjs"
const useSharedCore = sharedCore && existsSync(resolve(coreRoot, coreScript))
const coreMock = process.argv.includes("--core-mock") || (sharedCore && !useSharedCore)
const menuOrigin = "http://localhost:3001"
const appUrl = "http://localhost:3000"
const coreUrl = "http://localhost:3100"
const mockContainer = "koda-fidelity-core-mock"
const mockVolume = "koda-fidelity-core-mock-data"
const coreStartTimeout = 30_000
const coreWatchInterval = 5_000
const demoPassword = "Koda1234!"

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
// Las cuentas demo usan la misma contraseña en Fidelity, Menu y Core.
if (!process.env.FID_LOCAL_DEMO_PASSWORD) process.env.FID_LOCAL_DEMO_PASSWORD = demoPassword
else if (process.env.FID_LOCAL_DEMO_PASSWORD !== demoPassword) {
  console.warn("FID_LOCAL_DEMO_PASSWORD de .env.development.local reemplaza la contraseña demo común. Quítala para usar la de Menu y Core.")
}
if ((process.env.AUTH_SECURITY_SECRET ?? "").length < 32) {
  console.error("Define AUTH_SECURITY_SECRET (32 bytes o más) en .env.development.local; sin él no se puede iniciar sesión.")
  console.error("  printf 'AUTH_SECURITY_SECRET=%s\\n' \"$(openssl rand -hex 32)\" >> .env.development.local")
  process.exit(1)
}

// Process env gana sobre los archivos .env de Next: una cadena vacía apaga Core
// aunque .env.local tenga KODA_CORE_URL.
const env = { ...process.env, NEXT_PUBLIC_BASE_URL: appUrl, KODA_CORE_URL: "", KODA_MENU_PANEL_ORIGIN: sharedCore ? menuOrigin : "", PORT: "3000" }
const coreEnabled = useSharedCore || coreMock
if (coreEnabled) {
  env.KODA_CORE_URL = coreUrl
  // El Core independiente no reconoce todavía las sesiones del Amplify de
  // Fidelity: sin esto, el reinicio de Alta nueva haría fallar su login. Se
  // activa al migrar el login de Fidelity a Core.
  env.KODA_LOCAL_SHARED_CORE = coreAuth ? "" : "true"
  if (sharedCore && !useSharedCore) console.log("No se encontró el checkout de Koda Core. Se usará el simulado.")
} else {
  console.log("Koda Core desactivado. Usa --core o --core-mock para activarlo.")
}

// Responde con el modo del Core que ocupa el puerto 3100: "demo-amplify" o
// "demo" para Core, "mock" para un simulador, o undefined si nadie responde.
async function coreMode(timeout = 2000) {
  try {
    const reply = await fetch(new URL("/health", coreUrl), { signal: AbortSignal.timeout(timeout) })
    if (!reply.ok) return undefined
    const health = await reply.json()
    return health.mock ? "mock" : health.mode
  } catch {
    return undefined
  }
}

function amplifyStatus() {
  const status = spawnSync("aws", ["amplifygen3", "local", "status", "--output", "json"], { encoding: "utf8" })
  if (status.error) throw status.error
  if (status.status !== 0) throw new Error("No se pudo consultar el estado de Amplify local")
  const { endpoint, publishable_key: key } = JSON.parse(status.stdout).data
  if (!endpoint || !key) throw new Error("Amplify local no devolvió la URL y la llave pública")
  return { endpoint, key }
}

// El simulado solo escucha en loopback y guarda su estado en un volumen. Se
// recrea en cada arranque para tomar el código y la contraseña actuales.
async function startCoreMock() {
  if (await coreMode()) return
  const { endpoint, key } = amplifyStatus()
  const amplifyPort = new URL(endpoint).port
  spawnSync("docker", ["rm", "--force", mockContainer], { stdio: "ignore" })
  run("docker", ["run", "--detach", "--name", mockContainer, "--publish", "127.0.0.1:3100:3100",
    "--add-host", "host.docker.internal:host-gateway",
    "--env", `KODA_LOCAL_DEMO_PASSWORD=${process.env.FID_LOCAL_DEMO_PASSWORD}`,
    "--env", `AMPLIFY_AUTH_URL=http://host.docker.internal:${amplifyPort}`,
    "--env", `AMPLIFY_PUBLISHABLE_KEY=${key}`,
    "--env", `AMPLIFY_ORIGIN=${new URL(endpoint).origin}`,
    "--env", `KODA_FIDELITY_ORIGIN=${appUrl}`, "--env", `KODA_MENU_ORIGIN=${menuOrigin}`,
    "--volume", `${resolve("local/koda-core-mock")}:/app:ro`, "--volume", `${mockVolume}:/data`,
    "node:22-alpine", "node", "/app/server.mjs"])
  for (let attempt = 0; attempt < 30; attempt++) {
    if (await coreMode()) return
    await new Promise(done => setTimeout(done, 1000))
  }
  throw new Error("El Koda Core simulado no respondió en 30 segundos")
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
  const running = await coreMode()
  if (running === "demo-amplify") return console.log(`Koda Core ya está activo en ${coreUrl}. Se usará ese.`)
  // Un simulador de una ejecución anterior de Fidelity ocuparía el mismo puerto;
  // el de otra app (Menu) se respeta y se usa.
  if (running === "mock") {
    if (spawnSync("docker", ["stop", mockContainer], { stdio: "ignore" }).status !== 0 || await coreMode()) {
      return console.log(`Koda Core simulado ya está activo en ${coreUrl}. Se usará ese.`)
    }
  }
  try {
    const origins = { KODA_FIDELITY_ORIGIN: appUrl, KODA_MENU_ORIGIN: menuOrigin }
    if (coreAuth) {
      // El Core independiente levanta su propio Auth, siembra los perfiles y
      // escribe sus subjects en su checkout.
      core = spawn(process.execPath, [coreScript], {
        cwd: coreRoot, stdio: "inherit",
        env: { ...process.env, ...origins, KODA_LOCAL_DEMO_PASSWORD: process.env.FID_LOCAL_DEMO_PASSWORD },
      })
    } else {
      const { endpoint, key } = amplifyStatus()
      core = spawn(process.execPath, [coreScript], {
        cwd: coreRoot, stdio: "inherit",
        env: { ...env, ...origins, KODA_AUTH_URL: endpoint, KODA_AUTH_PUBLISHABLE_KEY: key,
          KODA_DEMO_SUBJECTS_FILE: resolve(".local/core-demo-subjects.json") },
      })
    }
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

// Si Core deja de responder con la app abierta, el simulado toma su lugar. Al
// cambiar, las sesiones del Core anterior dejan de valer: hay que volver a entrar.
function watchCore() {
  let failures = 0
  let switching = false
  setInterval(async () => {
    if (switching || amplify.exitCode !== null) return
    if (await coreMode()) {
      failures = 0
      return
    }
    if (++failures < 2) return
    switching = true
    console.error("Koda Core dejó de responder. Se usará el Koda Core simulado; vuelve a iniciar sesión.")
    try {
      if (core && core.exitCode === null && core.signalCode === null) core.kill()
      core = undefined
      await startCoreMock()
      console.log(`Koda Core simulado: ${coreUrl}`)
      failures = 0
    } catch (error) {
      console.error(error.message)
    } finally {
      switching = false
    }
  }, coreWatchInterval).unref()
}

// El servidor de Next.js arranca después de aplicar las migraciones, así que
// cuando responde ya se pueden sembrar los perfiles demo.
async function seedWhenReady() {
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
  else if (coreMock) {
    await startCoreMock()
    console.log(`Koda Core simulado: ${coreUrl}`)
  }
  if (coreEnabled) watchCore()
}
void seedWhenReady().catch(error => {
  console.error(error.message)
  amplify.kill()
  process.exitCode = 1
})
