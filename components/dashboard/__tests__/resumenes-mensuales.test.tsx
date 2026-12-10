import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { ResumenesMensuales } from "../resumenes-mensuales"
import type { ResumenMensual } from "@/lib/resumen-mensual"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

const RESUMEN: ResumenMensual = {
  month: "2026-11",
  timezone: "America/Mexico_City",
  from: "2026-11-01T06:00:00.000Z",
  to: "2026-12-01T06:00:00.000Z",
  totals: { stamps: 61, completedCards: 13, redemptions: 10 },
  previous: { stamps: 12, completedCards: 0, redemptions: 0 },
  timeToComplete: { days: 0, visits: 1, sample: 13 },
  savedAt: "2026-12-01T06:20:00.000Z",
}

afterEach(cleanup)

describe("ResumenesMensuales", () => {
  it("muestra las cifras del mes con su comparación, el tiempo y el corte", () => {
    render(<ResumenesMensuales meses={["2026-11", "2026-10"]} resumen={RESUMEN} negocio="Café Mensual" />)
    const seccion = screen.getByRole("region", { name: "Resúmenes mensuales" })
    expect(seccion).toHaveTextContent("Tu mes en Café Mensual")
    expect(seccion).toHaveTextContent("Noviembre de 2026")
    expect(seccion).toHaveTextContent("Sellos otorgados61+408% frente a octubre")
    expect(seccion).toHaveTextContent("Tarjetas llenadas13Antes: 0 en octubre")
    expect(seccion).toHaveTextContent("Tiempo para llenar una tarjetaEl mismo díaMediana de 1 visita · 13 tarjetas llenadas")
    expect(seccion).toHaveTextContent("Zona horaria del negocio: America/Mexico_City")
    expect(screen.getByRole("combobox", { name: "Mes" })).toHaveTextContent("Noviembre de 2026")
    expect(screen.getByRole("button", { name: "Descargar PDF" })).toBeEnabled()
  })

  it("un mes sin actividad muestra Empty y no ofrece PDF", () => {
    render(<ResumenesMensuales meses={["2026-11"]} resumen={{ ...RESUMEN, totals: { stamps: 0, completedCards: 0, redemptions: 0 } }} negocio="Café" />)
    expect(screen.getByText("Sin actividad en noviembre de 2026")).toBeInTheDocument()
    expect(screen.getByRole("combobox", { name: "Mes" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Descargar PDF" })).toBeNull()
  })

  it("antes del primer cierre lo dice", () => {
    render(<ResumenesMensuales meses={[]} resumen={null} negocio="Café" />)
    expect(screen.getByText("Aún no cierra ningún mes")).toBeInTheDocument()
    expect(screen.queryByRole("combobox")).toBeNull()
  })
})
