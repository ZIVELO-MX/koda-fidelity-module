import "@testing-library/jest-dom/vitest"

if (process.env.CI === "true") {
  for (const name of ["DATABASE_URL", "DIRECT_URL"] as const) {
    const value = process.env[name]
    const url = value && URL.canParse(value) ? new URL(value) : null
    if (
      !url ||
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      url.searchParams.has("host") ||
      url.searchParams.has("hostaddr")
    ) {
      throw new Error(`Las pruebas de integración requieren una URL PostgreSQL local en ${name}.`)
    }
  }
}
