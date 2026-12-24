import { describe, expect, it } from "vitest"
import { escenarioDeEstadisticas, SELLOS_POR_TARJETA } from "../estadisticas-de-prueba"
import { fechaLocal } from "../dia-local"
import { tiempoParaLlenar } from "../resumen-mensual"

const diasEntre = (a: string, b: string) => (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000

/** Cifras de un mes como las cuenta el resumen: sellos, lleno y canje por tarjeta, más las visitas. */
function cifras(escenario: ReturnType<typeof escenarioDeEstadisticas>, mes: string) {
  const ciclos = escenario.ciclos.filter(c => c.fin.startsWith(mes))
  const visitas = escenario.visitantes.flatMap(v => v.dias.filter(d => d.startsWith(mes)).map(() => v.sellosPorDia))
  return {
    stamps: ciclos.length * SELLOS_POR_TARJETA + visitas.reduce((a, b) => a + b, 0),
    completedCards: ciclos.length,
    redemptions: ciclos.length,
    tiempo: tiempoParaLlenar(ciclos.map(c => ({ dias: diasEntre(c.inicio, c.fin), visitas: c.inicio === c.fin ? 1 : 2 }))),
  }
}

describe("escenarioDeEstadisticas", () => {
  it.each([
    ["2026-12-09T18:00:00Z", "America/Mexico_City"],
    ["2027-01-01T07:00:00Z", "America/Mexico_City"], // 1 de enero: M es diciembre y M − 3 cruza el año
    ["2027-03-01T07:00:00Z", "America/Mexico_City"], // las visitas recientes caen en febrero
    ["2028-03-02T07:00:00Z", "America/Mexico_City"], // febrero bisiesto
    ["2027-03-31T23:00:00Z", "America/Mexico_City"],
    ["2027-03-15T09:00:00Z", "America/Tijuana"], // semana del cambio de horario
  ])("da las mismas cifras cualquier día (%s, %s)", (iso, zona) => {
    const ahora = new Date(iso)
    const escenario = escenarioDeEstadisticas(ahora, zona)
    const { M, M1, M2, M3 } = escenario.meses

    expect(cifras(escenario, M)).toMatchObject({ stamps: 120, completedCards: 15, redemptions: 15, tiempo: { days: 7, visits: 2, sample: 15 } })
    expect(cifras(escenario, M1)).toMatchObject({ stamps: 100, completedCards: 12, redemptions: 12, tiempo: { sample: 12 } })
    expect(cifras(escenario, M2)).toMatchObject({ completedCards: 9, tiempo: { days: null, sample: 9 } })
    expect(cifras(escenario, M3)).toMatchObject({ stamps: 0, completedCards: 0, redemptions: 0 })
    expect(escenario.alta).toBe(`${M3}-01`)

    // Cada tarjeta empieza y termina en su mes; las visitas sueltas no llenan la tarjeta de 10.
    for (const c of escenario.ciclos) expect(c.inicio.slice(0, 7)).toBe(c.fin.slice(0, 7))
    for (const v of escenario.visitantes) {
      expect(v.sellosPorDia).toBeGreaterThan(0)
      expect(v.dias.length * v.sellosPorDia).toBeLessThan(10)
    }

    // Ranking de los últimos 30 días: Ana 8, luego Carla y Bruno con 6, Carla más reciente. Nadie llega hoy.
    const hoy = fechaLocal(ahora, zona)
    const [ana, bruno, carla, ...resto] = escenario.visitantes
    expect([ana.nombre, ana.dias.length, bruno.nombre, bruno.dias.length, carla.nombre, carla.dias.length]).toEqual(["Ana Torres", 8, "Bruno Salas", 6, "Carla Ríos", 6])
    expect(carla.dias.at(-1)! > bruno.dias.at(-1)!).toBe(true)
    for (const dia of [ana, bruno, carla].flatMap(v => v.dias)) expect(diasEntre(dia, hoy)).toBeGreaterThan(0)
    for (const v of resto) expect(v.dias).toHaveLength(1)
  })
})
