import { beforeEach, describe, expect, it, vi } from "vitest"

const { getAccountPrincipal, createCustomerProfile, prisma } = vi.hoisted(() => ({
  getAccountPrincipal: vi.fn(),
  createCustomerProfile: vi.fn(),
  prisma: { customerProfile: { findUnique: vi.fn(), update: vi.fn() } },
}))

vi.mock("@/lib/api-utils", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-utils")>("@/lib/api-utils")
  return { ...actual, getAccountPrincipal }
})
vi.mock("@/lib/prisma", () => ({ prisma }))
vi.mock("@/lib/account-lifecycle", () => ({ createCustomerProfile }))

import { PATCH, PUT } from "./route"

const pedir = (method: "PUT" | "PATCH", name: string) => new Request("http://localhost/api/customer-profile", {
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name }),
}) as never

describe("nombre del perfil de cliente", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getAccountPrincipal.mockResolvedValue({ id: "auth-1", email: "ada@example.com" })
  })

  it.each(["PUT", "PATCH"] as const)("%s rechaza un nombre de más de 120 caracteres sin tocar la base", async (method) => {
    const response = await (method === "PUT" ? PUT : PATCH)(pedir(method, "a".repeat(121)))

    expect(response.status).toBe(400)
    expect((await response.json()).error).toBe("El nombre puede tener hasta 120 caracteres")
    expect(createCustomerProfile).not.toHaveBeenCalled()
    expect(prisma.customerProfile.update).not.toHaveBeenCalled()
  })
})
