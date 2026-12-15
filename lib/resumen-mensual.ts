import { fechaLocal, inicioDeFechaLocal } from "./dia-local"
import { medianaConMuestra, MUESTRA_MINIMA, variacion } from "./estadisticas"

/**
 * Resumen de un mes cerrado, sin React ni Prisma. Las cifras son las de MET-05
 * (sellos, tarjetas llenadas y canjes) y se guardan al cierre del mes en la
 * zona del negocio. La vista y el PDF leen la misma instantánea y escriben sus
 * textos con `textosDelResumen`, así que no pueden diferir. Reglas: SDD
 * `docs/sdd/1.3.0-resumen-mensual.md`.
 */

export type CifrasDelMes = { stamps: number; completedCards: number; redemptions: number }

export type ResumenMensual = {
  /** AAAA-MM en la zona del negocio. */
  month: string
  timezone: string
  /** Primer instante del mes y del mes siguiente, en ISO. */
  from: string
  to: string
  totals: CifrasDelMes
  previous: CifrasDelMes
  /** Medianas de los ciclos completados en el mes; `null` con menos de `MUESTRA_MINIMA`. */
  timeToComplete: { days: number | null; visits: number | null; sample: number }
  /** Cuándo se guardó la instantánea. */
  savedAt: string
}

/**
 * Colores de Koda Fidelity (`:root` de `app/globals.css`). El panel cambia
 * `--primary` por el color de cada negocio; el resumen lleva los de Koda.
 * Naranja sobre tinta da 6:1 y crema sobre tinta 16:1.
 */
export const COLORES_KODA = { naranja: "#FF6B35", tinta: "#1C1B17", crema: "#FAFAF7", durazno: "#FFF1E9" } as const

/** Máximo de meses en el selector, del más reciente hacia atrás. */
export const MESES_EN_SELECTOR = 24

const MES = /^\d{4}-(0[1-9]|1[0-2])$/

export const esMes = (valor: unknown): valor is string => typeof valor === "string" && MES.test(valor)

/** Mes en curso en la zona, AAAA-MM. */
export const mesLocal = (ahora: Date, zona: string) => fechaLocal(ahora, zona).slice(0, 7)

export function desplazarMes(mes: string, meses: number): string {
  const [anio, numero] = mes.split("-").map(Number)
  const total = anio * 12 + numero - 1 + meses
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`
}

export const ultimoMesCerrado = (ahora: Date, zona: string) => desplazarMes(mesLocal(ahora, zona), -1)

export const esMesCerrado = (mes: string, ahora: Date, zona: string) => mes < mesLocal(ahora, zona)

/** Medianoche local del día 1 del mes y del mes siguiente. */
export function limitesDelMes(mes: string, zona: string) {
  return { inicio: inicioDeFechaLocal(`${mes}-01`, zona), fin: inicioDeFechaLocal(`${desplazarMes(mes, 1)}-01`, zona) }
}

/** Meses cerrados desde el alta del negocio, del más reciente hacia atrás. */
export function mesesDelSelector(altaDelNegocio: Date, ahora: Date, zona: string): string[] {
  const primero = mesLocal(altaDelNegocio, zona)
  const meses: string[] = []
  for (let mes = ultimoMesCerrado(ahora, zona); mes >= primero && meses.length < MESES_EN_SELECTOR; mes = desplazarMes(mes, -1)) meses.push(mes)
  return meses
}

/**
 * Días de calendario y visitas de cada ciclo completado en el mes. 0 días es
 * «el mismo día». Con menos de `MUESTRA_MINIMA` ciclos no hay medianas.
 */
export function tiempoParaLlenar(ciclos: { dias: number; visitas: number }[]): ResumenMensual["timeToComplete"] {
  const dias = medianaConMuestra(ciclos.map(c => c.dias))
  return { days: dias.days, visits: medianaConMuestra(ciclos.map(c => c.visitas)).days, sample: dias.sample }
}

export const conActividad = (r: ResumenMensual) => r.totals.stamps + r.totals.completedCards + r.totals.redemptions > 0

const numero = new Intl.NumberFormat("es-MX")
const nombreDelMes = (mes: string, conAnio = true) =>
  new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", month: "long", ...(conAnio && { year: "numeric" }) }).format(new Date(`${mes}-15T12:00:00Z`))

/** «noviembre de 2026», para encabezados y nombres de archivo legibles. */
export const etiquetaDelMes = (mes: string) => nombreDelMes(mes)

/** Todos los textos del resumen. La vista y el PDF solo los acomodan. */
export function textosDelResumen(r: ResumenMensual) {
  const anterior = nombreDelMes(desplazarMes(r.month, -1), false)
  const cifra = (etiqueta: string, actual: number, antes: number) => {
    const cambio = variacion(actual, antes)
    return {
      etiqueta,
      valor: numero.format(actual),
      direccion: cambio.tipo === "porcentaje" ? Math.sign(cambio.valor) : null,
      cambio: cambio.tipo === "sin-datos" ? null
        : cambio.tipo === "sin-porcentaje" ? `Antes: ${numero.format(cambio.anterior)} en ${anterior}`
        : cambio.valor === 0 ? `Igual que en ${anterior}`
        : `${cambio.valor > 0 ? "+" : "−"}${Math.abs(cambio.valor)}% frente a ${anterior}`,
    }
  }
  const { days, visits, sample } = r.timeToComplete
  const ultimoDia = new Date(new Date(r.to).getTime() - 1)
  return {
    mes: etiquetaDelMes(r.month),
    cifras: [
      cifra("Sellos otorgados", r.totals.stamps, r.previous.stamps),
      cifra("Tarjetas llenadas", r.totals.completedCards, r.previous.completedCards),
      cifra("Recompensas canjeadas", r.totals.redemptions, r.previous.redemptions),
    ],
    tiempo: {
      etiqueta: "Tiempo para llenar una tarjeta",
      valor: days === null ? "—" : days === 0 ? "El mismo día" : `${numero.format(days)} ${days === 1 ? "día" : "días"}`,
      nota: days === null
        ? `Muestra insuficiente: ${sample} de ${MUESTRA_MINIMA} tarjetas llenadas`
        : `Mediana de ${numero.format(visits ?? 0)} ${visits === 1 ? "visita" : "visitas"} · ${numero.format(sample)} tarjetas llenadas`,
    },
    periodo: new Intl.DateTimeFormat("es-MX", { timeZone: r.timezone, day: "numeric", month: "short", year: "numeric" }).formatRange(new Date(r.from), ultimoDia),
    zona: `Zona horaria del negocio: ${r.timezone}`,
    // Un mes anterior a esta función se guarda la primera vez que se abre: la fecha lo dice.
    guardado: `Cifras guardadas el ${new Intl.DateTimeFormat("es-MX", { timeZone: r.timezone, dateStyle: "long" }).format(new Date(r.savedAt))}.`,
  }
}
