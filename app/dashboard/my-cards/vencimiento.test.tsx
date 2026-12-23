import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import DashboardMyCardsPage from "./page"

vi.mock("@/lib/browser-session", () => ({ getBrowserSession: vi.fn(async () => ({ user: { email: "ana@example.com" } })) }))
vi.mock("@/lib/actions/auth", () => ({ logout: vi.fn() }))

type Cambios = { stamps?: number; isActive?: boolean; card?: { isActive?: boolean; expiresAt?: string | null } }

function pintar({ card, ...cliente }: Cambios) {
  const tarjeta = {
    id: "cliente-1", name: "Ana", stamps: 4, isActive: true, createdAt: "2026-01-01", milestoneClaims: [],
    ...cliente,
    card: {
      id: "tarjeta-1", name: "Café frecuente", stampsRequired: 10, reward: "Café", brandColor: "#123456",
      iconName: null, stampIconName: null, isActive: true, expiresAt: null,
      business: { name: "Café Sol", brandColor: "#123456", logoUrl: null },
      ...card,
    },
  }
  vi.stubGlobal("fetch", vi.fn(async (ruta: string) => Response.json(ruta.startsWith("/api/join") ? { customers: [tarjeta] } : { hasDashboard: false })))
  render(<DashboardMyCardsPage />)
  return screen.findAllByText("Café frecuente")
}

// Mediodía del 14 de octubre en México.
beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); vi.setSystemTime(new Date("2026-10-14T18:00:00Z")) })
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals() })

describe("vencimiento en Mis tarjetas", () => {
  it.each([
    ["2026-10-14", "Vence hoy", "Esta tarjeta vence hoy, úsala antes de que expire"],
    ["2026-10-15", "Vence mañana", "Esta tarjeta vence mañana, úsala antes de que expire"],
    ["2026-10-17", "3d restantes", "Esta tarjeta vence en 3 días"],
  ])("si vence el %s avisa «%s»", async (expiresAt, etiqueta, aviso) => {
    await pintar({ card: { expiresAt } })
    expect(screen.getByText(etiqueta)).toBeInTheDocument()
    expect(screen.getByText(aviso)).toBeInTheDocument()
  })

  it.each([
    [10, "Completaste la tarjeta, pero venció antes de canjear tu recompensa"],
    [9, "¡Tan cerca y tan lejos! Solo te faltó 1 sello 😅"],
    [4, "¡Ups! No alcanzaste los 10 sellos, llegaste a 4 🫠"],
  ])("vencida con %i de 10 sellos dice lo que pasó", async (stamps, mensaje) => {
    vi.stubGlobal("scrollTo", vi.fn())
    const pintada = pintar({ stamps, card: { expiresAt: "2026-10-01" } })
    const seccion = await screen.findByRole("button", { name: /vencidas/i })
    fireEvent.click(seccion)
    await pintada
    expect(screen.getByText(mensaje)).toBeInTheDocument()
  })
})

describe("tarjetas que ya no se pueden usar", () => {
  it.each([
    [{ card: { isActive: false } }, "El negocio archivó esta tarjeta. Tu progreso se conserva, pero no se puede sellar ni canjear."],
    [{ isActive: false }, "El negocio te dio de baja de esta tarjeta. Tu progreso se conserva, pero no se puede sellar ni canjear."],
  ])("explica quién la cerró y no pide mostrar el QR", async (cambios, mensaje) => {
    await pintar(cambios)
    expect(screen.getByText(mensaje)).toBeInTheDocument()
    expect(screen.queryByText(/muestra este código qr/i)).not.toBeInTheDocument()
  })
})
