import { describe, it, expect, vi, afterEach, beforeAll, afterAll } from "vitest"
import { render, screen, cleanup, fireEvent, waitFor, configure, getConfig } from "@testing-library/react"
import { MetricasHistoricas } from "../metricas-historicas"

const DATOS = {
  period: { from: "2026-08-24T06:00:00.000Z", to: "2026-09-22T20:00:00.000Z", timezone: "America/Mexico_City" },
  previousPeriod: { from: "2026-07-25T06:00:00.000Z", to: "2026-08-23T20:00:00.000Z" },
  totals: { activeCards: 2, activeCustomers: 40, stamps: 120, redemptions: 8, completedCycles: 10, redemptionRate: 0.8 },
  previousTotals: { stamps: 100, redemptions: 3, completedCycles: 0 },
  customers: { registered: 17, registeredAtStart: 16, newInPeriod: 1, withActiveMembership: 16, withVisits: 8, withVisitsPrevious: 15 },
  visits: { total: 15, previous: 15, interval: { days: 14, sample: 15 }, previousInterval: { days: null, sample: 2 } },
  retention: { cohort: 13, returned: 6, rate: 6 / 13 },
  frequentCustomers: [] as { name: string; cards: string; visits: number }[],
  daily: [
    { date: "2026-09-21", stamps: 4, redemptions: 1 },
    { date: "2026-09-22", stamps: 9, redemptions: 0 },
  ],
  weeklyNewCustomers: [{ weekStart: "2026-09-21", count: 3 }],
  topCards: [
    { id: "c1", name: "Club Café", stamps: 100, redemptions: 8, lastActivityAt: "2026-09-22T18:00:00.000Z" },
    { id: "c2", name: "Club Postres", stamps: 0, redemptions: 0, lastActivityAt: null },
  ],
}

function responder(estado: number, cuerpo: unknown, requestId = "req-abc-123") {
  const llamadas: string[] = []
  global.fetch = vi.fn(async (url: string) => {
    llamadas.push(url)
    return {
      ok: estado >= 200 && estado < 300,
      status: estado,
      headers: { get: (n: string) => (n === "x-request-id" ? requestId : null) },
      json: async () => cuerpo,
    }
  }) as unknown as typeof fetch
  return llamadas
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("MetricasHistoricas", () => {
  const timeoutOriginal = getConfig().asyncUtilTimeout
  beforeAll(() => configure({ asyncUtilTimeout: 2_500 }))
  afterAll(() => configure({ asyncUtilTimeout: timeoutOriginal }))

  it("fecha la última actividad de cada tarjeta en la zona del negocio", async () => {
    // 18:00 UTC del 22 ya es el 23 en Tokio, aquí y en el CI.
    responder(200, { ...DATOS, period: { ...DATOS.period, timezone: "Asia/Tokyo" } })
    render(<MetricasHistoricas />)
    const fecha = await screen.findByText(/^23 sep/)
    expect(fecha).toHaveAttribute("datetime", "2026-09-22T18:00:00.000Z")
  })

  it("pide el periodo por defecto y lo cambia sin recargar la página", async () => {
    const llamadas = responder(200, DATOS)
    render(<MetricasHistoricas />)
    await waitFor(() => expect(screen.getByText("Club Café")).toBeInTheDocument())
    expect(llamadas[0]).toBe("/api/dashboard/stats?days=30")

    fireEvent.click(screen.getByRole("radio", { name: "7 días" }))
    await waitFor(() => expect(llamadas).toContain("/api/dashboard/stats?days=7"))
  })

  it("reemplaza los datos anteriores por el indicador de carga del periodo nuevo", async () => {
    const pending = Promise.withResolvers<Response>()
    global.fetch = vi.fn()
      .mockResolvedValueOnce(Response.json(DATOS))
      .mockReturnValueOnce(pending.promise)
    render(<MetricasHistoricas />)
    expect(await screen.findByText("Club Café")).toBeInTheDocument()

    const inicio = performance.now()
    fireEvent.click(screen.getByRole("radio", { name: "7 días" }))
    expect(screen.getByRole("status")).toHaveTextContent("Consultando la actividad de los últimos 7 días…")
    expect(screen.getByRole("status").querySelector("svg")).toHaveClass("animate-spin")
    expect(screen.queryByText("Club Café")).not.toBeInTheDocument()

    pending.resolve(Response.json({ ...DATOS, topCards: [{ ...DATOS.topCards[0], name: "Club Nuevo" }] }))
    expect(await screen.findByText("Club Nuevo")).toBeInTheDocument()
    expect(performance.now() - inicio).toBeGreaterThanOrEqual(1_000)
    expect(screen.queryByText("Club Café")).not.toBeInTheDocument()
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })

  it("un canje sin tarjetas llenas no se pinta como 0%", async () => {
    responder(200, { ...DATOS, totals: { ...DATOS.totals, completedCycles: 0, redemptionRate: null } })
    render(<MetricasHistoricas />)
    await waitFor(() => expect(screen.getByText("Sin tarjetas llenas todavía")).toBeInTheDocument())
    expect(screen.getByText("—")).toBeInTheDocument()
    expect(screen.queryByText("0%")).toBeNull()
  })

  it("una tarjeta sin movimiento no lleva fecha inventada", async () => {
    responder(200, DATOS)
    render(<MetricasHistoricas />)
    await waitFor(() => expect(screen.getByText("Club Postres")).toBeInTheDocument())
    expect(screen.getByText(/sin movimiento/i)).toBeInTheDocument()
  })

  it("sin actividad lo dice, en vez de pintar un panel en ceros", async () => {
    responder(200, { ...DATOS, totals: { ...DATOS.totals, stamps: 0, redemptions: 0, completedCycles: 0, redemptionRate: null } })
    render(<MetricasHistoricas />)
    await waitFor(() => expect(screen.getByText(/todavía no hay movimiento/i)).toBeInTheDocument())
  })

  it("un permiso que falta se nombra como permiso y no se ofrece reintentar", async () => {
    responder(403, { error: "Forbidden", code: "KF-ACCESS-001", action: "Solicita permisos a un administrador.", requestId: "req-403", retryable: false })
    render(<MetricasHistoricas />)
    const alerta = await screen.findByRole("alert")
    expect(alerta).toHaveTextContent(/no tienes acceso/i)
    expect(alerta).toHaveTextContent("Solicita permisos a un administrador.")
    expect(alerta).toHaveTextContent("req-403")
    expect(screen.queryByRole("button", { name: /reintentar/i })).toBeNull()
  })

  it("una sesión caída se distingue de un error del servidor", async () => {
    responder(401, { error: "No autorizado", code: "KF-AUTH-001", action: "Inicia sesión de nuevo.", requestId: "req-401", retryable: false })
    render(<MetricasHistoricas />)
    expect(await screen.findByText(/tu sesión terminó/i)).toBeInTheDocument()
  })

  it("un error del servidor sí ofrece reintentar y enseña su referencia", async () => {
    responder(500, { error: "Internal server error", code: "KF-SYS-001", action: "Inténtalo de nuevo más tarde.", requestId: "req-500", retryable: true })
    render(<MetricasHistoricas />)
    const alerta = await screen.findByRole("alert")
    expect(alerta).toHaveTextContent("req-500")
    expect(screen.getByRole("button", { name: /reintentar/i })).toBeEnabled()
  })

  it("un contrato roto se dice, no se pinta como si no hubiera pasado nada", async () => {
    responder(200, { algo: "que no es el contrato" })
    render(<MetricasHistoricas />)
    expect(await screen.findByText(/no tiene la forma esperada/i)).toBeInTheDocument()
  })

  it("compara con el periodo anterior con flecha y texto, y sin porcentaje si la base es chica", async () => {
    responder(200, DATOS)
    render(<MetricasHistoricas />)
    expect(await screen.findByText("+20% frente a los 30 días anteriores")).toBeInTheDocument()
    expect(screen.getByText("Antes: 3 en los 30 días anteriores")).toBeInTheDocument()
    expect(screen.getByText("Antes: 0 en los 30 días anteriores")).toBeInTheDocument()
    expect(screen.getByText(/zona horaria del negocio: America\/Mexico_City/i)).toBeInTheDocument()
    // Clientes, CSV y definiciones son del detalle del administrador.
    expect(screen.queryByText("Clientes y visitas")).toBeNull()
    expect(screen.queryByRole("button", { name: /exportar csv/i })).toBeNull()
  })

  it("en el detalle muestra clientes, visitas, frecuencia y retención con su grupo", async () => {
    responder(200, DATOS)
    render(<MetricasHistoricas detalle />)
    const clientes = await screen.findByRole("region", { name: "Clientes y visitas" })
    expect(clientes).toHaveTextContent("Clientes registrados17")
    expect(clientes).toHaveTextContent("1 nuevo · 16 con membresía vigente hoy")
    expect(clientes).toHaveTextContent("Clientes con visitas8")
    expect(clientes).toHaveTextContent("−47% frente a los 30 días anteriores")
    expect(clientes).toHaveTextContent("Igual que los 30 días anteriores")
    expect(clientes).toHaveTextContent("14 díasMediana de 15 intervalos")
    expect(clientes).toHaveTextContent("46%6 de 13 clientes con primera visita del")
  })

  it("enseña los clientes más frecuentes también fuera del detalle", async () => {
    responder(200, { ...DATOS, frequentCustomers: [{ name: "Ana", cards: "Club Café", visits: 9 }] })
    render(<MetricasHistoricas />)
    expect(await screen.findByText("Tus clientes más frecuentes")).toBeInTheDocument()
    expect(screen.getByText("Ana")).toBeInTheDocument()
    expect(screen.getByText("9 visitas")).toBeInTheDocument()
  })

  it("con la respuesta del sellador el detalle no pinta clientes ni falla", async () => {
    const { customers, visits, retention, ...delSellador } = DATOS
    expect([customers, visits, retention]).toHaveLength(3)
    responder(200, delSellador)
    render(<MetricasHistoricas detalle />)
    await screen.findByText("Club Café")
    expect(screen.queryByRole("region", { name: "Clientes y visitas" })).toBeNull()
  })

  it("en el detalle muestra el efecto del premio solo si es visible y la lista por recuperar", async () => {
    const efecto = { near: { days: 4, sample: 12 }, rest: { days: 7, sample: 12 } }
    responder(200, { ...DATOS, rewardEffect: { ...efecto, visible: true }, toRecover: [{ name: "Juan", card: "Club Café", daysAway: 21, missing: 2 }] })
    render(<MetricasHistoricas detalle />)
    expect(await screen.findByText("Cerca del premio vuelven en")).toBeInTheDocument()
    expect(screen.getByText(/con 3 o más, en 7 días/)).toBeInTheDocument()
    const lista = screen.getByRole("region", { name: "Por recuperar (1)" })
    expect(lista).toHaveTextContent("Juan")
    expect(lista).toHaveTextContent("Club Café · le faltan 2 sellos")
    expect(lista).toHaveTextContent("hace 21 días")

    cleanup()
    responder(200, { ...DATOS, rewardEffect: { ...efecto, visible: false }, toRecover: [] })
    render(<MetricasHistoricas detalle />)
    await screen.findByRole("region", { name: "Clientes y visitas" })
    expect(screen.queryByText("Cerca del premio vuelven en")).toBeNull()
    expect(screen.queryByRole("region", { name: /por recuperar/i })).toBeNull()
  })

  it("con muestra insuficiente dice cuánto falta y no da cifra", async () => {
    responder(200, { ...DATOS, visits: { ...DATOS.visits, interval: { days: null, sample: 5 } }, retention: { cohort: 4, returned: 1, rate: null } })
    render(<MetricasHistoricas detalle />)
    expect(await screen.findByText("Muestra insuficiente: 5 de 10 intervalos")).toBeInTheDocument()
    expect(screen.getByText("Muestra insuficiente: 4 de 10 clientes nuevos")).toBeInTheDocument()
  })

  it("exporta el CSV de las cifras visibles con el rango en el nombre", async () => {
    responder(200, DATOS)
    let blob: Blob | undefined
    URL.createObjectURL = vi.fn((b: Blob) => { blob = b; return "blob:csv" })
    URL.revokeObjectURL = vi.fn()
    const clic = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("estadisticas-2026-08-24-a-2026-09-22.csv")
    })
    render(<MetricasHistoricas detalle />)
    fireEvent.click(await screen.findByRole("button", { name: /exportar csv/i }))
    expect(clic).toHaveBeenCalledOnce()
    expect(await blob!.text()).toContain("Resumen,Sellos otorgados,120,100,2026-08-24,2026-09-22,America/Mexico_City,")
  })

  it("las flechas mueven el periodo y el foco se queda en el selector", async () => {
    const llamadas = responder(200, DATOS)
    render(<MetricasHistoricas />)
    await screen.findByText("Club Café")
    const treinta = screen.getByRole("radio", { name: "30 días" })
    expect(treinta).toHaveAttribute("tabindex", "0")
    expect(screen.getByRole("radio", { name: "7 días" })).toHaveAttribute("tabindex", "-1")
    fireEvent.keyDown(treinta, { key: "ArrowRight" })
    expect(screen.getByRole("radio", { name: "90 días" })).toHaveFocus()
    await waitFor(() => expect(llamadas).toContain("/api/dashboard/stats?days=90"))
  })

  it("sin conexión no promete una referencia que no existe", async () => {
    global.fetch = vi.fn(async () => { throw new Error("offline") }) as unknown as typeof fetch
    render(<MetricasHistoricas />)
    const alerta = await screen.findByRole("alert")
    expect(alerta).toHaveTextContent(/no hay conexión/i)
    expect(alerta).not.toHaveTextContent(/Referencia:/)
  })
})
