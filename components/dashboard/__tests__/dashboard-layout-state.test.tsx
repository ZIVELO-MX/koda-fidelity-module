import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { DashboardLayoutClient } from "../dashboard-layout-client"

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }))
vi.mock("../sidebar", () => ({
  DashboardSidebar: ({ collapsed, onToggleCollapse, planChangeNotice }: { collapsed: boolean; onToggleCollapse: () => void; planChangeNotice: { eventId: string } | null }) =>
    <><button onClick={onToggleCollapse}>{collapsed ? "Expandir" : "Colapsar"}</button><output data-testid="notice-event">{planChangeNotice?.eventId ?? "none"}</output></>,
}))
vi.mock("../header", () => ({ DashboardHeader: () => null }))

const props = { userEmail: "admin@dev.invalid", businessName: "Negocio", brandColor: "#123456", role: "admin" as const, accountPlan: "PRO" as const, planChangeNotice: null }
const layout = () => <DashboardLayoutClient {...props}>Contenido</DashboardLayoutClient>

beforeEach(() => {
  refresh.mockClear()
  window.localStorage.clear()
  document.documentElement.classList.remove("sidebar-collapsed")
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("Preferencia persistida del sidebar", () => {
  it("renderiza en servidor y recupera el estado guardado en el cliente", () => {
    window.localStorage.setItem("dashboard-sidebar-state", "true")
    expect(renderToString(layout())).toContain("Contenido")
    render(layout())
    expect(screen.getByRole("button", { name: "Expandir" })).toBeVisible()
    expect(document.documentElement).toHaveClass("sidebar-collapsed")
  })

  it("persiste el toggle y conserva el estado al volver a montar", () => {
    render(layout())
    fireEvent.click(screen.getByRole("button", { name: "Colapsar" }))
    expect(window.localStorage.getItem("dashboard-sidebar-state")).toBe("true")
    cleanup()
    render(layout())
    fireEvent.click(screen.getByRole("button", { name: "Expandir" }))
    expect(window.localStorage.getItem("dashboard-sidebar-state")).toBe("false")
    expect(document.documentElement).not.toHaveClass("sidebar-collapsed")
  })

  it("actualiza la vista al recibir un cambio de almacenamiento", () => {
    render(layout())
    act(() => {
      window.localStorage.setItem("dashboard-sidebar-state", "true")
      window.dispatchEvent(new StorageEvent("storage", { key: "dashboard-sidebar-state" }))
    })
    expect(screen.getByRole("button", { name: "Expandir" })).toBeVisible()
  })

  it("con el cierre programado remite a soporte, que es quien puede cancelarlo", () => {
    render(<DashboardLayoutClient {...props} closureDate="30 de noviembre de 2026">Contenido</DashboardLayoutClient>)
    expect(screen.getByText(/termina el 30 de noviembre de 2026\. Contacta a soporte para solicitar la cancelación del cierre\./)).toBeInTheDocument()
  })

  it("pasa el aviso de cambio de plan al sidebar", () => {
    render(<DashboardLayoutClient {...props} planChangeNotice={{ eventId: "event-42", from: "PRO", to: "LITE" }}>Contenido</DashboardLayoutClient>)
    expect(screen.getByTestId("notice-event")).toHaveTextContent("event-42")
  })

  it("refreshes server data when the dashboard regains focus", () => {
    render(layout())
    fireEvent.focus(window)
    expect(refresh).toHaveBeenCalledOnce()
  })

  it("refreshes server data when the tab becomes visible", () => {
    render(layout())
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" })
    act(() => document.dispatchEvent(new Event("visibilitychange")))

    expect(refresh).toHaveBeenCalledOnce()
  })

  it("does not refresh the dashboard on a timer", () => {
    vi.useFakeTimers()
    render(layout())
    act(() => vi.advanceTimersByTime(60_000))

    expect(refresh).not.toHaveBeenCalled()
  })
})
