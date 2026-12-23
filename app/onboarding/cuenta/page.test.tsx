import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { getUser, destination, redirect } = vi.hoisted(() => ({
  getUser: vi.fn(), destination: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`) }),
}))
vi.mock("next/navigation", () => ({ redirect }))
vi.mock("@/lib/current-auth-user", () => ({ getCurrentAuthUser: getUser }))
vi.mock("@/lib/entry-destination", () => ({ resolveEntryDestination: destination }))
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/lib/account-lifecycle", () => ({ createCustomerProfile: vi.fn() }))
vi.mock("@/lib/actions/auth", () => ({ logout: vi.fn() }))

import ChooseAccountPage from "./page"

const open = () => ChooseAccountPage({ searchParams: Promise.resolve({}) })

describe("elegir el tipo de cuenta", () => {
  beforeEach(() => getUser.mockResolvedValue({ data: { user: { id: "auth-1", email: "ana@example.com" } } }))

  it("pregunta a una cuenta Koda que todavía no usa Fidelity", async () => {
    destination.mockResolvedValue({ path: "/onboarding/cuenta", required: false })
    const html = renderToStaticMarkup(await open())
    expect(html).toContain("Quiero guardar mis tarjetas")
    expect(html).toContain("Tengo un negocio")
  })

  it.each(["/", "/dashboard/my-cards", "/onboarding"])("no pregunta a quien ya tiene su lugar en %s", async path => {
    destination.mockResolvedValue({ path, required: false })
    await expect(open()).rejects.toThrow(`redirect:${path}`)
  })

  it("pide iniciar sesión", async () => {
    getUser.mockResolvedValue({ data: { user: null } })
    await expect(open()).rejects.toThrow("redirect:/login")
  })
})
