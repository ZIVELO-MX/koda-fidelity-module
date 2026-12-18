import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

vi.mock("next/navigation", () => ({ useParams: () => ({ cardId: "card-1" }), useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/lib/browser-session", () => ({
  getBrowserSession: async () => ({ user: { email: "duena@test.invalid", email_confirmed_at: "2026-12-01T00:00:00Z" } }),
}))

import JoinCardPage from "./page"

describe("El negocio abre el QR de su propia tarjeta", () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it("avisa que la tarjeta es suya y lleva a la vista previa, no a un error genérico", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/cards/card-1") return Response.json({ card: { available: true, name: "Club", stampsRequired: 8, reward: "Café" } })
      if (init?.method === "POST") return Response.json({ error: "Esta tarjeta es de tu negocio", code: "KF-JOIN-OWN-CARD" }, { status: 403 })
      return Response.json({ customers: [] })
    }))

    render(<JoinCardPage />)

    expect(await screen.findByRole("heading", { name: "Esta tarjeta es de tu negocio" })).toBeVisible()
    expect(screen.getByRole("link", { name: "Ver la vista previa" })).toHaveAttribute("href", "/dashboard/qr-codes/card-1/preview")
    expect(screen.queryByText("Vuelve a iniciar sesión")).not.toBeInTheDocument()
  })
})
