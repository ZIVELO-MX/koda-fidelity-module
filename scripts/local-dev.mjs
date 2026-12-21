// Modo local: Amplify local (backend, PostgreSQL, Auth y Mailpit en Docker),
// el servidor de Next.js y, con --core-mock, el Koda Core simulado.
//   pnpm local:dev              Fidelity sin Koda Core
//   pnpm local:dev --core-mock  Fidelity con el Koda Core simulado
//   pnpm local:stop             detiene todo y conserva los datos
import { spawn, spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { loadEnvFile } from "node:process"

const mode = process.argv[2] === "stop" ? "stop" : "dev"
const coreMock = process.argv.includes("--core-mock")
const appUrl = "http://localhost:3000"

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} terminó con ${result.status}`)
}

if (mode === "stop") {
  run("aws", ["amplifygen3", "local", "stop"])
  run("docker", ["compose", "stop"])
  process.exit(0)
}

run("docker", ["info", "--format", "{{.ServerVersion}}"])
if (existsSync(".env.development.local")) loadEnvFile(".env.development.local")

// Process env gana sobre los archivos .env de Next: una cadena vacía apaga Core
// aunque .env.local tenga KODA_CORE_URL.
const env = { ...process.env, NEXT_PUBLIC_BASE_URL: appUrl, KODA_CORE_URL: "", KODA_MENU_PANEL_ORIGIN: "" }
if (coreMock) {
  run("docker", ["compose", "up", "--detach", "--wait", "koda-core-mock"])
  env.KODA_CORE_URL = "http://localhost:3100"
  console.log("Koda Core simulado: http://localhost:3100")
} else {
  console.log("Koda Core desactivado. Usa --core-mock para activarlo.")
}

const amplify = spawn("aws", ["amplifygen3", "local", "run"], { stdio: "inherit", env })
amplify.once("exit", code => { process.exitCode = code ?? 1 })

// El servidor de Next.js arranca después de aplicar las migraciones, así que
// cuando responde ya se pueden sembrar los perfiles demo.
async function seedWhenReady() {
  if (!process.env.FID_LOCAL_DEMO_PASSWORD) {
    console.log("Sin FID_LOCAL_DEMO_PASSWORD en .env.development.local: no se siembran los perfiles demo.")
    return
  }
  for (let attempt = 0; attempt < 180 && amplify.exitCode === null; attempt++) {
    try {
      await fetch(appUrl, { signal: AbortSignal.timeout(2000) })
      const seed = spawn("pnpm", ["demo:seed"], { stdio: "inherit", env })
      seed.once("exit", code => { if (code !== 0) console.error("No se pudieron sembrar los perfiles demo.") })
      return
    } catch {
      await new Promise(resolve => setTimeout(resolve, 1000))
    }
  }
}
void seedWhenReady()
