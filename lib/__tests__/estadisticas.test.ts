import { describe, expect, it } from "vitest"
import { csvDeEstadisticas, efectoDelPremio, limitesDelPeriodo, medianaConMuestra, resumirVisitas, variacion, type Estadisticas, type Visita } from "../estadisticas"

const ZONA = "America/Mexico_City"
// 14:00 en Ciudad de México del 30 de septiembre.
const AHORA = new Date("2026-09-30T20:00:00Z")
/** Mediodía local de hace `dias` días (CDMX es UTC-6 todo el año). */
const hace = (dias: number) => new Date(Date.UTC(2026, 8, 30 - dias, 18))

describe("limitesDelPeriodo", () => {
  it("el anterior dura lo mismo y termina a la misma hora local", () => {
    const l = limitesDelPeriodo(AHORA, ZONA, 7)
    expect(l.inicio.toISOString()).toBe("2026-09-24T06:00:00.000Z")
    expect(l.inicioAnterior.toISOString()).toBe("2026-09-17T06:00:00.000Z")
    expect(l.finAnterior.toISOString()).toBe("2026-09-23T20:00:00.000Z")
    expect(l.fin).toBe(AHORA)
  })
})

describe("resumirVisitas", () => {
  // Visitas ya deduplicadas por día, como las devuelve SQL.
  const visita = (persona: string, dias: number, intervalo: number | null, primera: number): Visita =>
    ({ persona, en: hace(dias), intervalo, primera: hace(primera) })
  const limites = limitesDelPeriodo(AHORA, ZONA, 30)

  it("cuenta visitas y clientes de cada periodo y deja fuera el hueco del anterior", () => {
    const r = resumirVisitas([
      visita("ana", 50, null, 50), visita("ana", 21, 29, 50), visita("ana", 2, 19, 50),
      visita("luis", 45, null, 45),
      // El día 30 a mediodía cae antes de las 14:00 y cuenta en el anterior;
      // a las 15:00 ya pasó la misma hora y no cuenta en ninguno.
      visita("sofia", 30, null, 30),
      { persona: "pedro", en: new Date(hace(30).getTime() + 3 * 3_600_000), intervalo: null, primera: new Date(hace(30).getTime() + 3 * 3_600_000) },
    ], limites)
    expect(r.actual).toEqual({ total: 2, clientes: 1, intervalo: { days: null, sample: 2 } })
    expect(r.anterior).toMatchObject({ total: 3, clientes: 3 })
  })

  it("la cohorte son los clientes cuya primera visita cayó en el periodo anterior", () => {
    const nuevos = Array.from({ length: 12 }, (_, i) => visita(`c${i}`, 45, null, 45))
    const vueltas = Array.from({ length: 5 }, (_, i) => visita(`c${i}`, 20, 25, 45))
    const viejo = [visita("ana", 21, 29, 70)]
    expect(resumirVisitas([...nuevos, ...vueltas, ...viejo], limites).retencion).toEqual({ cohort: 12, returned: 5, rate: 5 / 12 })
  })

  it("con menos de 10 clientes nuevos no da porcentaje", () => {
    const r = resumirVisitas([visita("c1", 45, null, 45), visita("c1", 20, 25, 45)], limites)
    expect(r.retencion).toEqual({ cohort: 1, returned: 1, rate: null })
  })
})

describe("medianaConMuestra", () => {
  it("no calcula con menos de 10 intervalos", () => {
    expect(medianaConMuestra([1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual({ days: null, sample: 9 })
  })
  it("usa el promedio de los dos centrales con muestra par", () => {
    expect(medianaConMuestra([10, 1, 9, 2, 8, 3, 7, 4, 6, 5])).toEqual({ days: 5.5, sample: 10 })
  })
})

describe("efectoDelPremio", () => {
  const grupo = (faltantes: number, dias: number, n = 10) => Array.from({ length: n }, () => ({ faltantes, dias }))

  it("compara 1 o 2 faltantes contra 3 o más y deja fuera los de 0", () => {
    const r = efectoDelPremio([...grupo(1, 4, 5), ...grupo(2, 4, 5), ...grupo(3, 7, 5), ...grupo(5, 7, 5), ...grupo(0, 1, 30)])
    expect(r).toEqual({ near: { days: 4, sample: 10 }, rest: { days: 7, sample: 10 }, visible: true })
  })

  it("no se muestra si un grupo tiene menos de 10 intervalos", () => {
    expect(efectoDelPremio([...grupo(1, 4), ...grupo(3, 7, 9)]).visible).toBe(false)
  })

  it("no se muestra si cerca del premio no vuelven al menos un día antes", () => {
    expect(efectoDelPremio([...grupo(1, 6.5), ...grupo(3, 7)]).visible).toBe(false)
    expect(efectoDelPremio([...grupo(1, 6), ...grupo(3, 7)]).visible).toBe(true)
  })
})

describe("variacion", () => {
  it("da porcentaje solo con al menos 10 en el periodo anterior", () => {
    expect(variacion(17, 15)).toEqual({ tipo: "porcentaje", valor: 13 })
    expect(variacion(8, 15)).toEqual({ tipo: "porcentaje", valor: -47 })
    expect(variacion(5, 1)).toEqual({ tipo: "sin-porcentaje", anterior: 1 })
    expect(variacion(2, 0)).toEqual({ tipo: "sin-porcentaje", anterior: 0 })
    expect(variacion(0, 0)).toEqual({ tipo: "sin-datos" })
  })
})

describe("csvDeEstadisticas", () => {
  const datos: Estadisticas = {
    period: { from: "2026-09-24T06:00:00.000Z", to: "2026-09-30T20:00:00.000Z", timezone: ZONA },
    previousPeriod: { from: "2026-09-17T06:00:00.000Z", to: "2026-09-23T20:00:00.000Z" },
    totals: { activeCards: 2, activeCustomers: 3, stamps: 5, redemptions: 1, completedCycles: 0, redemptionRate: null },
    previousTotals: { stamps: 0, redemptions: 1, completedCycles: 0 },
    customers: { registered: 17, registeredAtStart: 17, newInPeriod: 0, withActiveMembership: 16, withVisits: 3, withVisitsPrevious: 1 },
    visits: { total: 5, previous: 1, interval: { days: null, sample: 5 }, previousInterval: { days: null, sample: 0 } },
    retention: { cohort: 0, returned: 0, rate: null },
    rewardEffect: { near: { days: 4, sample: 12 }, rest: { days: 7, sample: 12 }, visible: true },
    frequentCustomers: [{ name: "Ana", cards: "Café de la casa", visits: 9 }],
    daily: [{ date: "2026-09-30", stamps: 2, redemptions: 0 }],
    weeklyNewCustomers: [],
    topCards: [
      { id: "a", name: 'Postres "de temporada", fríos', stamps: 1, redemptions: 0, lastActivityAt: null },
      { id: "b", name: "=HYPERLINK(1)", stamps: 0, redemptions: 0, lastActivityAt: null },
    ],
  }
  const csv = csvDeEstadisticas(datos)
  const filas = csv.slice(1).split("\r\n")

  it("abre con acentos y saltos de Excel", () => {
    expect(csv.startsWith("﻿Sección,Indicador,Valor,Periodo anterior,Desde,Hasta,Zona horaria,Nota\r\n")).toBe(true)
    expect(csv.endsWith("\r\n")).toBe(true)
  })

  it("lleva el rango y la zona del negocio en cada fila y las mismas cifras", () => {
    expect(filas).toContain("Resumen,Sellos otorgados,5,0,2026-09-24,2026-09-30,America/Mexico_City,")
    expect(filas).toContain("Resumen,Clientes registrados (acumulado),17,17,2026-09-24,2026-09-30,America/Mexico_City,Anterior: acumulado al inicio del periodo")
    expect(filas).toContain("Resumen,Días entre visitas (mediana),,,2026-09-24,2026-09-30,America/Mexico_City,Muestra insuficiente: 5 de 10 intervalos")
    expect(filas).toContain("Por día,Sellos,2,,2026-09-30,2026-09-30,America/Mexico_City,")
  })

  // El nombre siempre va después de «Sellos · », así que nunca abre la celda.
  it("entrecomilla comas y comillas y no deja que un nombre abra la celda", () => {
    expect(filas).toContain('Por tarjeta,"Sellos · Postres ""de temporada"", fríos",1,,2026-09-24,2026-09-30,America/Mexico_City,')
    expect(filas).toContain("Por tarjeta,Sellos · =HYPERLINK(1),0,,2026-09-24,2026-09-30,America/Mexico_City,")
  })

  it("lleva clientes frecuentes y el efecto del premio con su ventana de 90 días", () => {
    expect(filas).toContain("Clientes frecuentes,Ana · Café de la casa,9,,2026-09-24,2026-09-30,America/Mexico_City,Visitas")
    expect(filas).toContain("Cerca del premio,\"Días hasta volver, faltando 1 o 2 sellos (mediana)\",4,,2026-07-03,2026-09-30,America/Mexico_City,Muestra: 12 intervalos")
  })

  it("sin los agregados del administrador no escribe filas de clientes", () => {
    const texto = csvDeEstadisticas({ ...datos, customers: undefined, visits: undefined, retention: undefined, rewardEffect: undefined })
    expect(texto).not.toContain("Clientes registrados")
    expect(texto).not.toContain("Cerca del premio")
    expect(texto).toContain("Resumen,Sellos otorgados,5,0")
  })
})
