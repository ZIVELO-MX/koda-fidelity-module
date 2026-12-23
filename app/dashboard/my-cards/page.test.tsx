import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

const { getBrowserSession } = vi.hoisted(() => ({ getBrowserSession: vi.fn() }))
vi.mock("@/lib/browser-session", () => ({ getBrowserSession }))
vi.mock("@/lib/actions/auth", () => ({ logout: vi.fn() }))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock("@/components/loyalty-card-preview", () => ({ LoyaltyCardPreview: () => <div /> }))

import DashboardMyCardsPage from "./page"

const membership = {
  id: "m1", name: "Ana", stamps: 2, isActive: true, createdAt: "2026-12-01T00:00:00Z", milestoneClaims: [],
  card: {
    id: "c1", name: "Club Aurora", stampsRequired: 8, reward: "Un café", brandColor: "#c2410c", iconName: null, stampIconName: null,
    isActive: true, expiresAt: null, business: { name: "Café Aurora", brandColor: "#c2410c", logoUrl: null },
  },
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

function stubJoin(...responses: Response[]) {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    if (String(input) === "/api/me") return json({ hasDashboard: false })
    if (String(input).startsWith("/api/join?email=")) return responses.shift() ?? json({ customers: [] })
    throw new Error(`Unexpected fetch: ${String(input)}`)
  }))
}

beforeEach(() => {
  vi.clearAllMocks()
  getBrowserSession.mockResolvedValue({ user: { email: "ana@example.com" } })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe("Mis tarjetas", () => {
  it("dice que no cargó en vez de decir que no hay tarjetas", async () => {
    stubJoin(json({ error: "Internal server error" }, 500))
    render(<DashboardMyCardsPage />)

    expect(await screen.findByRole("alert")).toHaveTextContent("No fue posible cargar tus tarjetas")
    expect(screen.queryByText("No tienes tarjetas de lealtad")).not.toBeInTheDocument()
  })

  it("no se queda cargando si falla la sesión", async () => {
    getBrowserSession.mockRejectedValue(new Error("No se pudo recuperar la sesión"))
    stubJoin()
    render(<DashboardMyCardsPage />)

    expect(await screen.findByRole("alert")).toHaveTextContent("No fue posible cargar tus tarjetas")
  })

  it("al recargar quita las tarjetas que ya no llegan", async () => {
    stubJoin(json({ customers: [membership] }), json({ customers: [] }))
    render(<DashboardMyCardsPage />)
    expect(await screen.findByText("Club Aurora")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Recargar tarjetas" }))

    await waitFor(() => expect(screen.queryByText("Club Aurora")).not.toBeInTheDocument())
    expect(screen.getByText("No tienes tarjetas de lealtad")).toBeInTheDocument()
  })
})
