import { describe, expect, it } from "vitest"
import { conActividad, desplazarMes, esMes, limitesDelMes, MESES_EN_SELECTOR, mesesDelSelector, textosDelResumen, tiempoParaLlenar, ultimoMesCerrado, type ResumenMensual } from "../resumen-mensual"

const ZONA = "America/Mexico_City"

describe("meses", () => {
  it("cruza el año al desplazar", () => {
    expect(desplazarMes("2026-01", -1)).toBe("2025-12")
    expect(desplazarMes("2026-12", 1)).toBe("2027-01")
    expect(desplazarMes("2026-03", -14)).toBe("2025-01")
  })

  it("valida AAAA-MM", () => {
    expect(esMes("2026-11")).toBe(true)
    for (const valor of ["2026-13", "2026-1", "2026-11-01", 202611, null]) expect(esMes(valor)).toBe(false)
  })

  // 1 de diciembre a las 03:00 UTC todavía es 30 de noviembre en Ciudad de México.
  it("el mes cierra a medianoche de la zona del negocio", () => {
    expect(ultimoMesCerrado(new Date("2026-12-01T03:00:00Z"), ZONA)).toBe("2026-10")
    expect(ultimoMesCerrado(new Date("2026-12-01T06:00:00Z"), ZONA)).toBe("2026-11")
    expect(ultimoMesCerrado(new Date("2026-12-01T03:00:00Z"), "UTC")).toBe("2026-11")
  })

  it("los límites son medianoche local, también con cambio de horario", () => {
    expect(limitesDelMes("2026-11", ZONA)).toEqual({ inicio: new Date("2026-11-01T06:00:00Z"), fin: new Date("2026-12-01T06:00:00Z") })
    // Tijuana: marzo empieza en horario estándar (UTC-8) y abril en verano (UTC-7).
    expect(limitesDelMes("2026-03", "America/Tijuana")).toEqual({ inicio: new Date("2026-03-01T08:00:00Z"), fin: new Date("2026-04-01T07:00:00Z") })
  })

  it("el selector va del último mes cerrado al del alta, con tope", () => {
    const ahora = new Date("2026-12-09T18:00:00Z")
    expect(mesesDelSelector(new Date("2026-09-20T18:00:00Z"), ahora, ZONA)).toEqual(["2026-11", "2026-10", "2026-09"])
    expect(mesesDelSelector(new Date("2026-12-02T18:00:00Z"), ahora, ZONA)).toEqual([])
    expect(mesesDelSelector(new Date("2020-01-01T18:00:00Z"), ahora, ZONA)).toHaveLength(MESES_EN_SELECTOR)
  })
})

describe("tiempoParaLlenar", () => {
  const ciclos = (n: number, dias: number, visitas: number) => Array.from({ length: n }, () => ({ dias, visitas }))

  it("da medianas de días y visitas con el tamaño de la muestra", () => {
    expect(tiempoParaLlenar([...ciclos(2, 0, 1), ...ciclos(10, 8, 5), { dias: 10, visitas: 2 }])).toEqual({ days: 8, visits: 5, sample: 13 })
  })

  it("con menos de 10 tarjetas no da medianas", () => {
    expect(tiempoParaLlenar(ciclos(9, 3, 3))).toEqual({ days: null, visits: null, sample: 9 })
  })
})

describe("textosDelResumen", () => {
  const resumen: ResumenMensual = {
    month: "2026-11",
    timezone: ZONA,
    from: "2026-11-01T06:00:00.000Z",
    to: "2026-12-01T06:00:00.000Z",
    totals: { stamps: 61, completedCards: 13, redemptions: 8 },
    previous: { stamps: 12, completedCards: 0, redemptions: 10 },
    timeToComplete: { days: 8, visits: 5, sample: 13 },
    savedAt: "2026-12-01T06:20:00.000Z",
  }

  it("escribe cifras, comparación con el mes anterior y el tiempo para llenar", () => {
    const t = textosDelResumen(resumen)
    expect(t.mes).toBe("noviembre de 2026")
    expect(t.cifras).toEqual([
      { etiqueta: "Sellos otorgados", valor: "61", direccion: 1, cambio: "+408% frente a octubre" },
      { etiqueta: "Tarjetas llenadas", valor: "13", direccion: null, cambio: "Antes: 0 en octubre" },
      { etiqueta: "Recompensas canjeadas", valor: "8", direccion: -1, cambio: "−20% frente a octubre" },
    ])
    expect(t.tiempo).toEqual({ etiqueta: "Tiempo para llenar una tarjeta", valor: "8 días", nota: "Mediana de 5 visitas · 13 tarjetas llenadas" })
    expect(t.zona).toBe("Zona horaria del negocio: America/Mexico_City")
    expect(t.guardado).toBe("Cifras guardadas el 1 de diciembre de 2026.")
  })

  it("dice «el mismo día», un día y la muestra insuficiente", () => {
    const con = (days: number | null, visits: number | null, sample: number) => textosDelResumen({ ...resumen, timeToComplete: { days, visits, sample } }).tiempo
    expect(con(0, 1, 12)).toMatchObject({ valor: "El mismo día", nota: "Mediana de 1 visita · 12 tarjetas llenadas" })
    expect(con(1, 2, 10).valor).toBe("1 día")
    expect(con(null, null, 4)).toMatchObject({ valor: "—", nota: "Muestra insuficiente: 4 de 10 tarjetas llenadas" })
  })

  it("enero se compara con diciembre y un mes en ceros no tiene actividad", () => {
    expect(textosDelResumen({ ...resumen, month: "2027-01" }).cifras[0].cambio).toBe("+408% frente a diciembre")
    expect(conActividad({ ...resumen, totals: { stamps: 0, completedCards: 0, redemptions: 0 } })).toBe(false)
    expect(conActividad({ ...resumen, totals: { stamps: 0, completedCards: 0, redemptions: 1 } })).toBe(true)
  })
})
