import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

const { session } = vi.hoisted(() => ({ session: vi.fn() }))
vi.mock("@/lib/browser-session", () => ({ getBrowserSession: session }))
import { ClaimCard } from "../claim-card"

const fetchMock = vi.fn()

describe("ClaimCard", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock)
    window.history.replaceState(null, "", "/recuperar-tarjeta#codigo-1")
  })
  afterEach(() => {
    cleanup()
    sessionStorage.clear()
    vi.resetAllMocks()
    vi.unstubAllGlobals()
  })

  it("quita el código de la dirección y no lo pasa a los enlaces de acceso", async () => {
    session.mockResolvedValue(null)
    render(<ClaimCard />)
    const login = await screen.findByRole("link", { name: "Iniciar sesión" })
    expect(window.location.hash).toBe("")
    expect(login.getAttribute("href")).toBe("/login?next=%2Frecuperar-tarjeta")
    expect(screen.getByRole("link", { name: "Crear cuenta" }).getAttribute("href")).not.toContain("codigo-1")
  })

  it("vincula solo cuando la persona confirma y después olvida el código", async () => {
    session.mockResolvedValue({ user: { email: "nueva@example.com" } })
    fetchMock.mockResolvedValue({ ok: true, status: 200 })
    render(<ClaimCard />)
    const button = await screen.findByRole("button", { name: "Recuperar tarjeta" })
    expect(screen.getByText(/nueva@example.com/)).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(button)
    await screen.findByText("Tu tarjeta está lista")
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ token: "codigo-1" })
    expect(sessionStorage.length).toBe(0)
  })

  it("muestra por qué el código no sirvió", async () => {
    session.mockResolvedValue({ user: { email: "nueva@example.com" } })
    fetchMock.mockResolvedValue({ ok: false, status: 404, json: async () => ({ error: "Este código ya no sirve. Pide otro al negocio." }) })
    render(<ClaimCard />)
    fireEvent.click(await screen.findByRole("button", { name: "Recuperar tarjeta" }))
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("ya no sirve"))
  })

  it("sin código pide escanearlo", async () => {
    window.history.replaceState(null, "", "/recuperar-tarjeta")
    render(<ClaimCard />)
    expect(await screen.findByText("Escanea el código del negocio")).toBeTruthy()
    expect(session).not.toHaveBeenCalled()
  })
})
