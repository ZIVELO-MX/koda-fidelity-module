import { afterEach, describe, expect, it, vi } from "vitest"
import { coreOrigin } from "../core-menu-link"

describe("coreOrigin", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("acepta solo orígenes HTTPS sin ruta ni credenciales", () => {
    expect(coreOrigin("https://core.example.com")?.href).toBe("https://core.example.com/")
    expect(coreOrigin("https://core.example.com/v1")).toBeUndefined()
    expect(coreOrigin("https://user:pass@core.example.com")).toBeUndefined()
  })

  it("admite el Koda Core simulado en loopback solo en desarrollo", () => {
    vi.stubEnv("NODE_ENV", "development")
    expect(coreOrigin("http://localhost:3100")?.href).toBe("http://localhost:3100/")
    expect(coreOrigin("http://core.example.com")).toBeUndefined()
    vi.stubEnv("NODE_ENV", "production")
    expect(coreOrigin("http://localhost:3100")).toBeUndefined()
  })
})
