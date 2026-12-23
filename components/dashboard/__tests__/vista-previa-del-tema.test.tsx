import { describe, it, expect, vi, afterEach, beforeEach } from "vitest"
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react"
import { EditCardForm } from "../edit-card-form"

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn(), back: vi.fn() }) }))
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
// jsdom descarta los degradados al leer el CSS: se captura qué tema recibe la
// vista previa en lugar de mirar cómo se pinta.
vi.mock("@/components/loyalty-card-preview", () => ({
  LoyaltyCardPreview: ({ themeCode, finishCode }: { themeCode?: string | null; finishCode?: string | null }) => <div data-testid="vista-previa" data-tema={finishCode ?? themeCode ?? ""} />,
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    themes: [{ id: "theme-gradiente", code: "gradiente", plan: "PRO" }], plan: "LITE",
  }), { status: 200, headers: { "Content-Type": "application/json" } })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe("Editar una tarjeta con plan Lite", () => {
  it("previsualiza Pro, pero bloquea el guardado Lite y ofrece contactar a soporte", async () => {
    render(<EditCardForm cardId="c1" businessName="Café Aurora" initialName="Club" initialReward="Un café" initialColor="#c2410c" initialStampsRequired={10} />)
    fireEvent.click(await screen.findByRole("radio", { name: /Gradiente vivo/ }))
    expect(screen.getByTestId("vista-previa")).toHaveAttribute("data-tema", "gradiente")
    expect(await screen.findByRole("alert")).toHaveTextContent(/no puede guardarse con el plan Lite/i)
    fireEvent.click(screen.getByRole("button", { name: /guardar/i }))
    expect(screen.getByRole("link", { name: /escribir a soporte/i })).toHaveAttribute("href", expect.stringContaining("mailto:soporte@zivelo.dev"))
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining("/api/cards/c1"), expect.objectContaining({ method: "PUT" }))
  })

  it("sends the primary checkbox state when saving a Pro card", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/card-themes") {
        return new Response(JSON.stringify({ themes: [], plan: "PRO", primaryCardId: "c1", primaryCardName: "Club" }), { status: 200 })
      }
      if (String(input) === "/api/cards/c1" && init?.method === "PUT") {
        return new Response(JSON.stringify({ card: { id: "c1" } }), { status: 200 })
      }
      throw new Error(`Unexpected fetch: ${String(input)}`)
    }))
    render(<EditCardForm cardId="c1" businessName="Café Aurora" initialName="Club" initialReward="Un café" initialColor="#c2410c" initialStampsRequired={10} initialIsPrimary initialPrimaryCardName="Club" />)

    const checkbox = await screen.findByRole("checkbox", { name: "Marcar como tarjeta principal" })
    expect(checkbox).toBeChecked()
    fireEvent.click(checkbox)
    fireEvent.click(screen.getByRole("button", { name: "Azul" }))
    expect(screen.getByRole("textbox", { name: "Color en hexadecimal" })).toHaveValue("#3B82F6")
    fireEvent.click(screen.getByRole("button", { name: /guardar cambios/i }))

    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/cards/c1"))
    const putCall = vi.mocked(fetch).mock.calls.find(([url, init]) => url === "/api/cards/c1" && init?.method === "PUT")
    expect(JSON.parse(String(putCall?.[1]?.body))).toMatchObject({ isPrimary: false, brandColor: "#3b82f6" })
  })

  it("allows editing a Lite card whose selected Pro theme is already using its Lite fallback", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/card-themes") {
        return new Response(JSON.stringify({
          themes: [{ id: "theme-gradiente", code: "gradiente", plan: "PRO" }],
          plan: "LITE",
          primaryCardId: "c1",
          primaryCardName: "Club",
        }), { status: 200 })
      }
      if (String(input) === "/api/cards/c1" && init?.method === "PUT") {
        return new Response(JSON.stringify({ card: { id: "c1" } }), { status: 200 })
      }
      throw new Error(`Unexpected fetch: ${String(input)}`)
    }))
    render(<EditCardForm cardId="c1" businessName="Café Aurora" initialName="Club" initialReward="Un café" initialColor="#c2410c" initialStampsRequired={10} initialFinishCode="gradiente" initialIsPrimary initialPrimaryCardName="Club" />)

    expect(await screen.findByRole("radio", { name: /Gradiente vivo/ })).toBeChecked()
    fireEvent.click(screen.getByRole("button", { name: /guardar cambios/i }))

    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/cards/c1"))
    const putCall = vi.mocked(fetch).mock.calls.find(([url, init]) => url === "/api/cards/c1" && init?.method === "PUT")
    expect(JSON.parse(String(putCall?.[1]?.body))).toMatchObject({ isPrimary: true })
    expect(JSON.parse(String(putCall?.[1]?.body))).not.toHaveProperty("finishCode")
  })

  // Con un 500 del catálogo se leía `primaryCardId` del cuerpo de error, se
  // desmarcaba la principal y guardar mandaba `isPrimary: false`.
  it("keeps the primary choice when the theme catalog fails to load", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === "/api/card-themes") {
        return new Response(JSON.stringify({ error: "Internal server error", code: "KF-SYS-001" }), { status: 500 })
      }
      if (String(input) === "/api/cards/c1" && init?.method === "PUT") {
        return new Response(JSON.stringify({ card: { id: "c1" } }), { status: 200 })
      }
      throw new Error(`Unexpected fetch: ${String(input)}`)
    }))
    render(<EditCardForm cardId="c1" businessName="Café Aurora" initialName="Club" initialReward="Un café" initialColor="#c2410c" initialStampsRequired={10} initialIsPrimary initialPrimaryCardName="Club" />)

    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/card-themes"))
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
    expect(screen.getByRole("checkbox", { name: "Marcar como tarjeta principal" })).toBeChecked()
    fireEvent.click(screen.getByRole("button", { name: /guardar cambios/i }))

    await waitFor(() => expect(push).toHaveBeenCalledWith("/dashboard/cards/c1"))
    const putCall = vi.mocked(fetch).mock.calls.find(([url, init]) => url === "/api/cards/c1" && init?.method === "PUT")
    expect(JSON.parse(String(putCall?.[1]?.body))).toMatchObject({ isPrimary: true })
  })
})
