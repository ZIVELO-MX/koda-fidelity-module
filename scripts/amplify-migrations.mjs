import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"

const sourceDir = new URL("../prisma/migrations/", import.meta.url)
const targetDir = new URL("../migrations/", import.meta.url)
const check = process.argv.includes("--check")

if (!check) mkdirSync(targetDir, { recursive: true })

for (const source of readdirSync(sourceDir, { withFileTypes: true })) {
  if (!source.isDirectory()) continue

  const baseline = source.name === "0_init"
  const name = baseline ? "20260527000000_init" : source.name
  if (!/^\d{14}_[a-z0-9_]+$/.test(name)) {
    throw new Error(`Nombre inválido de migración: ${name}`)
  }

  const sourceSql = readFileSync(new URL(`${source.name}/migration.sql`, sourceDir), "utf8")
  const sql = baseline
    ? sourceSql.replace('-- CreateSchema\nCREATE SCHEMA IF NOT EXISTS "public";\n\n', "").trimEnd() + "\n"
    : sourceSql
  const createSchema = baseline ? "CREATE SCHEMA fidelity;\n" : ""
  const migration = `-- Generada desde prisma/migrations/${source.name}/migration.sql.\n${createSchema}SET LOCAL search_path TO fidelity;\n\n${sql}`
  const target = new URL(`${name}.sql`, targetDir)
  if (!check && !existsSync(target)) writeFileSync(target, migration, { flag: "wx" })
  if (readFileSync(target, "utf8") !== migration) {
    throw new Error(`La migración ${name} difiere de Prisma. Agrega una migración nueva para corregirla.`)
  }
}
