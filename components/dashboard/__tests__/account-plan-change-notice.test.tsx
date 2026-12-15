import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { AccountPlanChangeNotice } from "../account-plan-change-notice"

const { acknowledgePlanChangeNotice } = vi.hoisted(() => ({ acknowledgePlanChangeNotice: vi.fn() }))
vi.mock("@/lib/actions/plan-change-notice", () => ({ acknowledgePlanChangeNotice }))
const { acknowledgeMonthlySummary } = vi.hoisted(() => ({ acknowledgeMonthlySummary: vi.fn() }))
vi.mock("@/lib/actions/monthly-summary", () => ({ acknowledgeMonthlySummary }))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("AccountPlanChangeNotice", () => {
  it("shows an empty state when there is no plan change", () => {
    render(<AccountPlanChangeNotice notice={null} collapsed={false} />)
    const trigger = screen.getByRole("button", { name: "Notificaciones" })
    expect(trigger.querySelector("svg")).toHaveClass("text-muted-foreground")
    fireEvent.click(trigger)
    expect(screen.getByText("No tienes notificaciones por ahora.")).toBeInTheDocument()
  })

  it("shows the Pro month reminder even without a plan change", () => {
    render(<AccountPlanChangeNotice notice={null} collapsed={false} proMonthNotice={{
      title: "Tu mes Pro está por terminar",
      description: "Tu mes Pro termina el 12 de diciembre de 2026.",
    }} />)

    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, aviso del mes Pro" }))

    expect(screen.getByRole("heading", { name: "Tu mes Pro está por terminar" })).toBeInTheDocument()
    expect(screen.getByText("Tu mes Pro termina el 12 de diciembre de 2026.")).toBeInTheDocument()
    expect(screen.queryByText("No tienes notificaciones por ahora.")).not.toBeInTheDocument()
  })

  it.each([
    ["PRO", "LITE", "Pro", "Lite"],
    ["LITE", "PRO", "Lite", "Pro"],
  ] as const)("announces a change from %s to %s", async (from, to, fromLabel, toLabel) => {
    render(<AccountPlanChangeNotice notice={{ eventId: "event-1", from, to }} collapsed={false} />)
    expect(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }))
    expect(screen.getByRole("status")).toHaveTextContent(`El plan de tu cuenta cambió de ${fromLabel} a ${toLabel}.`)
  })

  it("acknowledges the notice and removes its unread indicator", async () => {
    acknowledgePlanChangeNotice.mockResolvedValue(true)
    render(<AccountPlanChangeNotice notice={{ eventId: "event-1", from: "PRO", to: "LITE" }} collapsed={false} />)
    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }))
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }))

    await waitFor(() => expect(screen.getByRole("button", { name: "Notificaciones" })).toBeInTheDocument())
    expect(acknowledgePlanChangeNotice).toHaveBeenCalledWith("event-1")
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })

  it("keeps the unread indicator and allows retry when acknowledgement fails", async () => {
    acknowledgePlanChangeNotice.mockResolvedValue(false)
    render(<AccountPlanChangeNotice notice={{ eventId: "event-1", from: "LITE", to: "PRO" }} collapsed={false} />)
    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }))
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }))

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No se pudo guardar el aviso"))
    expect(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Entendido" })).toBeEnabled()
  })

  const resumen = { month: "2026-11", label: "noviembre de 2026" }

  it("announces the monthly summary and opens its month", async () => {
    acknowledgeMonthlySummary.mockResolvedValue(true)
    render(<AccountPlanChangeNotice notice={null} monthlySummary={resumen} collapsed={false} />)
    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 1 sin leer" }))
    const aviso = screen.getByRole("region", { name: "Resumen mensual" })
    expect(aviso).toHaveTextContent("Ya está disponible el resumen de tu mes")
    expect(aviso).toHaveTextContent("noviembre de 2026")
    const enlace = screen.getByRole("link", { name: "Ver resumen" })
    expect(enlace).toHaveAttribute("href", "/dashboard/stats?mes=2026-11#resumenes")

    fireEvent.click(enlace)
    expect(acknowledgeMonthlySummary).toHaveBeenCalledWith("2026-11")
    await waitFor(() => expect(screen.getByRole("button", { name: "Notificaciones" })).toBeInTheDocument())
  })

  it("counts both notices", () => {
    render(<AccountPlanChangeNotice notice={{ eventId: "event-1", from: "PRO", to: "LITE" }} monthlySummary={resumen} collapsed />)
    fireEvent.click(screen.getByRole("button", { name: "Notificaciones, 2 sin leer" }))
    expect(screen.getByRole("status")).toHaveTextContent("El plan de tu cuenta cambió de Pro a Lite.")
    expect(screen.getByRole("link", { name: "Ver resumen" })).toBeInTheDocument()
  })
})
