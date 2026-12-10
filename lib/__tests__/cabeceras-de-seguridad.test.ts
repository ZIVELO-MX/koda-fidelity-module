import { describe, expect, it } from "vitest"
import nextConfig from "../../next.config.mjs"

describe("cabeceras de seguridad", () => {
  it("se aplican a todas las rutas y prohíben incrustar la app", async () => {
    const reglas = await nextConfig.headers!()
    const todas = reglas.find((regla) => regla.source === "/:path*")
    const cabeceras = Object.fromEntries((todas?.headers ?? []).map(({ key, value }) => [key, value]))

    expect(cabeceras["Content-Security-Policy"]).toContain("frame-ancestors 'none'")
    expect(cabeceras["X-Frame-Options"]).toBe("DENY")
    expect(cabeceras["X-Content-Type-Options"]).toBe("nosniff")
    expect(nextConfig.poweredByHeader).toBe(false)
  })
})
