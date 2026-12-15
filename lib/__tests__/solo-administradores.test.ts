import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  findUnique: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`) }),
}))
vi.mock("@/lib/supabase-server", () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser } }) }))
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUnique } } }))
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }))

import { soloAdministradores } from "../solo-administradores"

describe("soloAdministradores", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getUser.mockResolvedValue({ data: { user: { id: "auth-1", email: "equipo@test.invalid" } } })
  })

  it("deja pasar al administrador", async () => {
    mocks.findUnique.mockResolvedValue({ role: "admin", businessId: "biz-1" })
    await expect(soloAdministradores()).resolves.toBeUndefined()
  })

  it("devuelve al sellador al panel", async () => {
    mocks.findUnique.mockResolvedValue({ role: "sellador", businessId: "biz-1" })
    await expect(soloAdministradores()).rejects.toThrow("redirect:/dashboard")
    expect(mocks.redirect).toHaveBeenCalledWith("/dashboard")
  })

  it("manda a Mis tarjetas a quien no tiene negocio y a iniciar sesión sin sesión", async () => {
    mocks.findUnique.mockResolvedValue(null)
    await expect(soloAdministradores()).rejects.toThrow("redirect:/dashboard/forbidden")
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    await expect(soloAdministradores()).rejects.toThrow("redirect:/login")
  })
})
