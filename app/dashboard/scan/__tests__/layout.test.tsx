import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), findUser: vi.fn() }))

vi.mock("@/lib/current-auth-user", () => ({ getCurrentAuthUser: () => mocks.getUser() }))
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.findUser } } }))
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`) } }))

import ScanLayout from "../layout"

describe("El escáner es solo del negocio", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getUser.mockResolvedValue({ data: { user: { id: "auth-user", email: "ana@test.invalid" } } })
  })

  it("manda a iniciar sesión a quien no tiene sesión", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } })
    await expect(ScanLayout({ children: null })).rejects.toThrow("redirect:/login")
  })

  it("no deja entrar a un cliente, que no tiene usuario de negocio", async () => {
    mocks.findUser.mockResolvedValue(null)
    await expect(ScanLayout({ children: null })).rejects.toThrow("redirect:/dashboard/forbidden")
  })

  it("no deja entrar a un usuario sin negocio", async () => {
    mocks.findUser.mockResolvedValue({ businessId: null })
    await expect(ScanLayout({ children: null })).rejects.toThrow("redirect:/dashboard/forbidden")
  })

  it("deja pasar al equipo del negocio sin cambiar la pantalla", async () => {
    mocks.findUser.mockResolvedValue({ businessId: "business-1" })
    await expect(ScanLayout({ children: "escáner" })).resolves.toBe("escáner")
  })
})
