import { spawnSync } from "node:child_process"
import { readFileSync, readdirSync } from "node:fs"

function docker(args, options = {}) {
  const result = spawnSync("docker", args, { stdio: "inherit", ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Docker: ${args[0]} terminó con ${result.signal ?? result.status}`)
  return result.stdout
}

function applySql(container, sql) {
  docker(["exec", "-i", container, "psql", "-X", "-v", "ON_ERROR_STOP=1",
    "-U", "postgres", "-d", "fidelity_test", "--single-transaction"], {
    input: sql,
    stdio: ["pipe", "inherit", "inherit"],
  })
}

const migrations = new URL("../migrations/", import.meta.url)
const coreProductsMigration = "20261214090000_koda_core_products.sql"
const corePermissions = new URL("./check-core-migration.sql", import.meta.url)
const permissions = new URL("./check-amplify-db-access.sql", import.meta.url)
const container = docker([
  "run", "--detach", "--rm", "--env", "POSTGRES_PASSWORD=fidelity_test",
  "--env", "POSTGRES_DB=fidelity_test", "postgres:17",
], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim()

try {
  const deadline = Date.now() + 60_000
  while (spawnSync("docker", ["exec", container, "pg_isready", "-h", "127.0.0.1",
    "-U", "postgres", "-d", "fidelity_test"], { stdio: "ignore" }).status !== 0) {
    if (Date.now() >= deadline) {
      docker(["logs", container])
      throw new Error("PostgreSQL 17 no estuvo listo en 60 segundos")
    }
    await new Promise(resolve => setTimeout(resolve, 1000))
  }

  applySql(container, "CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;")
  const files = readdirSync(migrations).filter(name => name.endsWith(".sql")).sort()
  for (const file of files) {
    if (file === coreProductsMigration) {
      applySql(container, `
        INSERT INTO fidelity."Business" (id, name, email, "updatedAt")
        VALUES ('core-migration-fixture', 'Migración Core', 'core-migration@example.test', now())
      `)
    }
    console.log(`Aplicando ${file}`)
    applySql(container, readFileSync(new URL(file, migrations)))
  }
  applySql(container, readFileSync(permissions))
  if (files.includes(coreProductsMigration)) applySql(container, readFileSync(corePermissions))
} finally {
  docker(["stop", container])
}
