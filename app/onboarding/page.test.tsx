import { beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  findUser: vi.fn(),
  findSubscription: vi.fn(),
  findPlanEvent: vi.fn(),
  findCustomerProfile: vi.fn(),
}))

vi.mock("@/lib/current-auth-user", () => ({ getCurrentAuthUser: () => mocks.getUser() }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.findUser },
    subscription: { findFirst: mocks.findSubscription },
    billingAuditEvent: { findFirst: mocks.findPlanEvent },
    customerProfile: { findUnique: mocks.findCustomerProfile },
  },
}))
vi.mock("@/components/onboarding/alta", () => ({
  Alta: ({ allowPlanSelectionWhileAwaitingActivation = false }: { allowPlanSelectionWhileAwaitingActivation?: boolean }) => (
    <div data-testid="alta" data-show-plans={String(allowPlanSelectionWhileAwaitingActivation)}>Onboarding</div>
  ),
}))
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(`redirect:${path}`) } }))

import OnboardingPage from "./page"

describe("Onboarding para un negocio inactivo", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.getUser.mockResolvedValue({ data: { user: { id: "auth-user", email: "member@test.invalid" } } })
    mocks.findSubscription.mockResolvedValue(null)
    mocks.findPlanEvent.mockResolvedValue({ action: "deactivate_plan" })
  })

  it("muestra al sellador un aviso sin la solicitud de activación", async () => {
    mocks.findUser.mockResolvedValue({
      role: "sellador",
      businessId: "business-1",
      business: { id: "business-1", name: "Café Luna" },
    })

    render(await OnboardingPage())

    expect(screen.getByRole("status")).toHaveTextContent(
      "La cuenta de Café Luna está inactiva. Pide a un administrador que la reactive.",
    )
    expect(screen.queryByTestId("alta")).not.toBeInTheDocument()
    expect(screen.queryByText(/Solicitar activación/)).not.toBeInTheDocument()
  })

  it("deja al administrador abrir el selector de planes para reactivar el negocio", async () => {
    mocks.findUser.mockResolvedValue({
      role: "admin",
      businessId: "business-1",
      business: { id: "business-1", name: "Café Luna" },
    })

    render(await OnboardingPage())

    expect(screen.getByTestId("alta")).toHaveAttribute("data-show-plans", "true")
  })
})

describe("Onboarding para una cuenta de cliente", () => {
  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    mocks.getUser.mockResolvedValue({ data: { user: { id: "auth-user", email: "ana@test.invalid" } } })
    mocks.findUser.mockResolvedValue(null)
  })

  it("lleva al cliente a sus tarjetas en lugar de un alta que no existe", async () => {
    mocks.findCustomerProfile.mockResolvedValue({ id: "profile-1" })

    await expect(OnboardingPage()).rejects.toThrow("redirect:/dashboard/my-cards")
    expect(mocks.findCustomerProfile).toHaveBeenCalledWith(expect.objectContaining({ where: { authUserId: "auth-user" } }))
  })

  it("sin perfil de cliente sigue mostrando el alta", async () => {
    mocks.findCustomerProfile.mockResolvedValue(null)

    render(await OnboardingPage())

    expect(screen.getByTestId("alta")).toBeInTheDocument()
  })
})
