import { inicioDelDia } from "./dia-local"

/**
 * Definiciones y cálculos de Estadísticas de Fidelity, sin React ni Prisma.
 * La API calcula con esto, la vista y el CSV solo formatean. Una futura Koda
 * Statistics puede reutilizarlo tal cual. Reglas de origen: SDD
 * `docs/sdd/1.3.0-estadisticas-mvp.md` y MET-01 a MET-03 del PR #182.
 */

/** Por debajo de 10, un solo cliente mueve un porcentaje más de 10 puntos. */
export const MUESTRA_MINIMA = 10

export const PERIODOS = [7, 30, 90] as const
export type Periodo = (typeof PERIODOS)[number]

/** Mediana de días entre visitas; `days` es `null` si la muestra no alcanza. */
export type Mediana = { days: number | null; sample: number }

export type Estadisticas = {
  period: { from: string; to: string; timezone: string }
  /** Mismo largo que el periodo: los días previos hasta la misma hora. */
  previousPeriod: { from: string; to: string }
  totals: {
    activeCards: number
    activeCustomers: number
    stamps: number
    redemptions: number
    completedCycles: number
    /** `null` cuando no hay ciclos completados: es falta de dato, no un cero. */
    redemptionRate: number | null
  }
  previousTotals: { stamps: number; redemptions: number; completedCycles: number }
  customers: {
    registered: number
    registeredAtStart: number
    newInPeriod: number
    withActiveMembership: number
    withVisits: number
    withVisitsPrevious: number
  }
  visits: { total: number; previous: number; interval: Mediana; previousInterval: Mediana }
  /** `rate` es `null` si el grupo tiene menos de `MUESTRA_MINIMA` clientes. */
  retention: { cohort: number; returned: number; rate: number | null }
  daily: { date: string; stamps: number; redemptions: number }[]
  weeklyNewCustomers: { weekStart: string; count: number }[]
  topCards: { id: string; name: string; brandColor?: string; iconName?: string | null; stamps: number; redemptions: number; lastActivityAt: string | null }[]
}

/** Lo que significa cada cifra. La vista y el SDD usan estos textos. */
export const DEFINICIONES = [
  { termino: "Sellos otorgados y recompensas canjeadas", texto: "Eventos de sello y de canje del negocio en el periodo. Un canje no es una tarjeta llenada: se cuentan por separado." },
  { termino: "Clientes registrados", texto: "Acumulado al cierre del periodo. Una persona cuenta una vez aunque tenga varias tarjetas o registros: se identifica por su correo; sin correo, por su membresía. Incluye bajas, porque se registraron." },
  { termino: "Membresía vigente", texto: "Personas con al menos una membresía sin baja en una tarjeta activa, hoy." },
  { termino: "Clientes con visitas", texto: "Clientes activos por actividad: visitaron al menos una vez en el periodo. No es lo mismo que tener membresía vigente." },
  { termino: "Visita", texto: "Un día local, en la zona del negocio, con al menos un sello o canje del cliente. Varios sellos el mismo día son una visita; un canje sin sello también cuenta." },
  { termino: "Días entre visitas", texto: `Mediana de los días entre dos visitas seguidas del mismo cliente, para las visitas del periodo. Se muestra con al menos ${MUESTRA_MINIMA} intervalos.` },
  { termino: "Clientes nuevos que volvieron", texto: `Clientes cuya primera visita cayó en el periodo anterior y que volvieron otro día hasta hoy. Se muestra con al menos ${MUESTRA_MINIMA} clientes en el grupo.` },
  { termino: "Periodo anterior", texto: `Los mismos días justo antes, hasta la misma hora de hoy, para comparar tramos iguales. El porcentaje de cambio se muestra si el periodo anterior tuvo al menos ${MUESTRA_MINIMA}.` },
] as const

/**
 * Límites del periodo en la zona del negocio. El actual empieza a medianoche
 * local de hace `dias - 1` días y llega a `ahora`. El anterior dura lo mismo:
 * empieza `dias` días antes y termina a la misma hora local, como el «ayer a
 * esta hora» del Panel.
 */
export function limitesDelPeriodo(ahora: Date, zona: string, dias: number) {
  const inicio = inicioDelDia(ahora, zona, dias - 1)
  const transcurridoHoy = ahora.getTime() - inicioDelDia(ahora, zona).getTime()
  return {
    inicio,
    fin: ahora,
    inicioAnterior: inicioDelDia(ahora, zona, 2 * dias - 1),
    finAnterior: new Date(inicioDelDia(ahora, zona, dias).getTime() + transcurridoHoy),
  }
}

/**
 * Una visita ya deduplicada por cliente y día local (eso lo hace SQL).
 * `intervalo` son los días desde su visita anterior; `primera` es la primera
 * visita del cliente en la historia del negocio.
 */
export type Visita = { persona: string; en: Date; intervalo: number | null; primera: Date }

type Limites = ReturnType<typeof limitesDelPeriodo>

export function resumirVisitas(visitas: Visita[], { inicio, fin, inicioAnterior, finAnterior }: Limites) {
  const entre = (fecha: Date, desde: Date, hasta: Date) => fecha >= desde && fecha < hasta
  const tramo = (desde: Date, hasta: Date) => {
    const del = visitas.filter(v => entre(v.en, desde, hasta))
    return {
      total: del.length,
      clientes: new Set(del.map(v => v.persona)).size,
      intervalo: medianaConMuestra(del.flatMap(v => v.intervalo === null ? [] : [v.intervalo])),
    }
  }
  const cohorte = new Set(visitas.filter(v => entre(v.primera, inicioAnterior, finAnterior)).map(v => v.persona))
  const visitasDe = new Map<string, number>()
  for (const v of visitas) if (cohorte.has(v.persona) && v.en < fin) visitasDe.set(v.persona, (visitasDe.get(v.persona) ?? 0) + 1)
  const volvieron = [...visitasDe.values()].filter(n => n > 1).length
  return {
    actual: tramo(inicio, fin),
    anterior: tramo(inicioAnterior, finAnterior),
    retencion: { cohort: cohorte.size, returned: volvieron, rate: cohorte.size >= MUESTRA_MINIMA ? volvieron / cohorte.size : null },
  }
}

export function medianaConMuestra(valores: number[]): Mediana {
  if (valores.length < MUESTRA_MINIMA) return { days: null, sample: valores.length }
  const orden = [...valores].sort((a, b) => a - b)
  const medio = Math.floor(orden.length / 2)
  return { days: orden.length % 2 ? orden[medio] : (orden[medio - 1] + orden[medio]) / 2, sample: orden.length }
}

/** Cambio frente al periodo anterior, con la regla de muestra de MET-01/MET-05. */
export type Variacion =
  | { tipo: "porcentaje"; valor: number }
  | { tipo: "sin-porcentaje"; anterior: number }
  | { tipo: "sin-datos" }

export function variacion(actual: number, anterior: number): Variacion {
  if (anterior >= MUESTRA_MINIMA) return { tipo: "porcentaje", valor: Math.round(((actual - anterior) / anterior) * 100) }
  return actual || anterior ? { tipo: "sin-porcentaje", anterior } : { tipo: "sin-datos" }
}

/** Fecha local del negocio como AAAA-MM-DD, para rangos legibles y el CSV. */
export function fechaEnZona(iso: string, zona: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso))
}

function celda(valor: string | number | null) {
  if (valor === null) return ""
  if (typeof valor === "number") return String(valor)
  // Un texto que empieza con = + - @ se ejecutaría como fórmula en una hoja.
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor
  return /[",\r\n]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro
}

const porcentaje = (tasa: number | null) => tasa === null ? null : Math.round(tasa * 100)

/**
 * CSV agregado con las mismas cifras que la vista. UTF-8 con BOM y CRLF para
 * que las hojas de cálculo lean acentos y saltos; cada fila lleva su rango.
 */
export function csvDeEstadisticas(datos: Estadisticas): string {
  const zona = datos.period.timezone
  const desde = fechaEnZona(datos.period.from, zona)
  const hasta = fechaEnZona(datos.period.to, zona)
  const { totals, previousTotals, customers, visits, retention } = datos
  const filas: (string | number | null)[][] = [["Sección", "Indicador", "Valor", "Periodo anterior", "Desde", "Hasta", "Zona horaria", "Nota"]]
  const resumen = (indicador: string, valor: number | null, anterior: number | null, nota = "") =>
    filas.push(["Resumen", indicador, valor, anterior, desde, hasta, zona, nota])

  resumen("Sellos otorgados", totals.stamps, previousTotals.stamps)
  resumen("Recompensas canjeadas", totals.redemptions, previousTotals.redemptions)
  resumen("Tarjetas llenadas", totals.completedCycles, previousTotals.completedCycles)
  resumen("Canje por tarjeta llena (%)", porcentaje(totals.redemptionRate), null, totals.redemptionRate === null ? "Sin tarjetas llenas" : "")
  resumen("Clientes registrados (acumulado)", customers.registered, customers.registeredAtStart, "Anterior: acumulado al inicio del periodo")
  resumen("Clientes nuevos registrados", customers.newInPeriod, null)
  resumen("Clientes con membresía vigente (hoy)", customers.withActiveMembership, null)
  resumen("Clientes con visitas", customers.withVisits, customers.withVisitsPrevious)
  resumen("Visitas", visits.total, visits.previous)
  resumen("Días entre visitas (mediana)", visits.interval.days, visits.previousInterval.days, notaDeMuestra(visits.interval.sample, "intervalos"))
  resumen("Clientes nuevos que volvieron (%)", porcentaje(retention.rate), null, `${retention.returned} de ${retention.cohort} clientes con primera visita en el periodo anterior${retention.rate === null && retention.cohort > 0 ? "; muestra insuficiente" : ""}`)

  for (const dia of datos.daily) {
    filas.push(["Por día", "Sellos", dia.stamps, null, dia.date, dia.date, zona, ""])
    filas.push(["Por día", "Canjes", dia.redemptions, null, dia.date, dia.date, zona, ""])
  }
  for (const tarjeta of datos.topCards) {
    filas.push(["Por tarjeta", `Sellos · ${tarjeta.name}`, tarjeta.stamps, null, desde, hasta, zona, ""])
    filas.push(["Por tarjeta", `Canjes · ${tarjeta.name}`, tarjeta.redemptions, null, desde, hasta, zona, ""])
  }
  return "﻿" + filas.map(fila => fila.map(celda).join(",")).join("\r\n") + "\r\n"
}

function notaDeMuestra(muestra: number, unidad: string) {
  return muestra < MUESTRA_MINIMA ? `Muestra insuficiente: ${muestra} de ${MUESTRA_MINIMA} ${unidad}` : `Muestra: ${muestra} ${unidad}`
}
