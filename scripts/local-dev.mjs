// Modo local: Amplify local (backend, PostgreSQL, almacenamiento y Mailpit en
// Docker), el servidor de Next.js y Koda Core en el puerto 3100. Fidelity inicia
// sesión con Core, así que Core siempre está activo:
//   pnpm local:dev              Core independiente (`npm run local:dev` de
//                               ../koda-core, con su propio Auth) o el que ya
//                               esté en el 3100, por ejemplo el que levantó Menu
//   pnpm local:dev --core-mock  Fidelity con el Koda Core simulado
//   pnpm local:stop             detiene Amplify y el simulado, y conserva los datos
// Si Core no está, no responde en 30 segundos o se cae con la app abierta, el
// simulado toma su lugar en el mismo puerto sin reiniciar Next.
import { spawn, spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { loadEnvFile } from "node:process"

const mode = process.argv[2] === "stop" ? "stop" : "dev"
const forceMock = process.argv.includes("--core-mock")
const coreRoot = resolve(process.env.KODA_CORE_CHECKOUT ?? "../koda-core")
const coreScript = "scripts/local-auth.mjs"
const coreCheckout = existsSync(resolve(coreRoot, coreScript))
const coreSubjectsFile = resolve(coreRoot, ".local/core-demo-subjects.json")
const mockSubjectsFile = resolve("local/koda-core-mock/demo-subjects.json")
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

// Process env gana sobre los archivos .env de Next.
const env = { ...process.env, NEXT_PUBLIC_BASE_URL: appUrl, KODA_CORE_URL: coreUrl, KODA_MENU_PANEL_ORIGIN: menuOrigin, PORT: "3000",
  // El mismo valor fijo que usan Core y los simuladores en local.
  KODA_FIDELITY_SIGNUP_TOKEN: process.env.KODA_FIDELITY_SIGNUP_TOKEN || "local-koda-fidelity-signup-token-sin-valor-real" }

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
const isCore = value => value === "demo-amplify" || value === "demo"

// Los subjects de las cuentas demo: los que escribió Core o, sin Core, los fijos
// del simulador. Fidelity siembra sus datos con ellos y el simulador los usa para
// reconocer a los mismos usuarios si toma el lugar de Core.
let subjectsFile = mockSubjectsFile
function adoptCoreSubjects() {
  if (existsSync(coreSubjectsFile)) subjectsFile = coreSubjectsFile
  else console.warn(`No se encontró ${coreSubjectsFile}: las cuentas demo usarán los subjects del simulador.`)
}

// El simulado solo escucha en loopback y guarda su estado en un volumen. Se
// recrea en cada arranque para tomar el código, la contraseña y los subjects.
async function startCoreMock() {
  if (await coreMode()) return
  spawnSync("docker", ["rm", "--force", mockContainer], { stdio: "ignore" })
  run("docker", ["run", "--detach", "--name", mockContainer, "--publish", "127.0.0.1:3100:3100",
    "--env", `KODA_LOCAL_DEMO_PASSWORD=${process.env.FID_LOCAL_DEMO_PASSWORD}`,
    "--env", `KODA_DEMO_SUBJECTS=${readFileSync(subjectsFile, "utf8")}`,
    "--env", `KODA_FIDELITY_SIGNUP_TOKEN=${env.KODA_FIDELITY_SIGNUP_TOKEN}`,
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

async function fallBackToMock(reason) {
  console.error(`${reason}. Se usará el Koda Core simulado.`)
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

async function startCore() {
  const running = await coreMode()
  if (isCore(running)) {
    adoptCoreSubjects()
    return console.log(`Koda Core ya está activo en ${coreUrl}. Se usará ese.`)
  }
  // Un simulador de una ejecución anterior de Fidelity ocuparía el mismo puerto;
  // el de otra app (Menu) se respeta y se usa.
  if (running === "mock" && (spawnSync("docker", ["stop", mockContainer], { stdio: "ignore" }).status !== 0 || await coreMode())) {
    return console.log(`Koda Core simulado ya está activo en ${coreUrl}. Se usará ese.`)
  }
  if (forceMock) {
    await startCoreMock()
    return console.log(`Koda Core simulado: ${coreUrl}`)
  }
  if (!coreCheckout) return fallBackToMock(`No se encontró ${coreScript} en ${coreRoot}`)
  try {
    // El Core independiente levanta su propio Auth, siembra los perfiles y
    // escribe sus subjects en su checkout.
    core = spawn(process.execPath, [coreScript], {
      cwd: coreRoot, stdio: "inherit",
      env: { ...process.env, KODA_FIDELITY_SIGNUP_TOKEN: env.KODA_FIDELITY_SIGNUP_TOKEN, KODA_FIDELITY_ORIGIN: appUrl, KODA_MENU_ORIGIN: menuOrigin,
        KODA_LOCAL_DEMO_PASSWORD: process.env.FID_LOCAL_DEMO_PASSWORD },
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
    // nunca responda. Solo cuenta Core: el simulador no da modo.
    const deadline = probeStart + coreStartTimeout
    while (!exited && Date.now() < deadline) {
      const remaining = deadline - Date.now()
      try {
        const health = await fetch(new URL("/health", coreUrl), { signal: AbortSignal.timeout(Math.min(2000, remaining)) })
        if (health.ok && isCore((await health.json()).mode)) return adoptCoreSubjects()
      } catch {}
      const pause = Math.min(1000, deadline - Date.now())
      if (pause > 0) await Promise.race([new Promise(done => setTimeout(done, pause)), exit])
    }
    const waited = ((Date.now() - probeStart) / 1000).toFixed(1)
    throw new Error(exited ? `Koda Core terminó antes de responder (${waited} s)` : `Koda Core no respondió en ${waited} s`)
  } catch (error) {
    await fallBackToMock(error.message)
  }
}

// Si Core deja de responder con la app abierta, el simulado toma su lugar con los
// mismos subjects. Al cambiar, las sesiones de Core dejan de valer: hay que volver
// a iniciar sesión.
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
    try {
      await fallBackToMock("Koda Core dejó de responder; vuelve a iniciar sesión")
      failures = 0
    } catch (error) {
      console.error(error.message)
    } finally {
      switching = false
    }
  }, coreWatchInterval).unref()
}

// El servidor de Next.js responde después de aplicar las migraciones. Entonces
// arranca Core (después del Amplify de Fidelity, para no competir con él en el
// plazo de 30 s) y se siembran los datos de Fidelity con los subjects de Core.
async function start() {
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
  await startCore()
  const seed = spawnSync("pnpm", ["demo:seed"], { stdio: "inherit", env: { ...env, KODA_DEMO_SUBJECTS_FILE: subjectsFile } })
  if (seed.status !== 0) throw new Error("No se pudieron sembrar los perfiles demo")
  watchCore()
}
void start().catch(error => {
  console.error(error.message)
  amplify.kill()
  process.exitCode = 1
})
