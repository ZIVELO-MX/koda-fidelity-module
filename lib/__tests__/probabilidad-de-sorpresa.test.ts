import { describe, expect, it } from "vitest"
import { getRarityDescription } from "@/lib/card-utils"

describe("getRarityDescription", () => {
  it.each([
    [0, "Ningún cliente obtendrá este bonus"],
    [1, "1 de cada 100 clientes obtendrá este bonus"],
    [40, "40 de cada 100 clientes obtendrán este bonus"],
    [80, "80 de cada 100 clientes obtendrán este bonus"],
    [100, "Todos los clientes obtendrán este bonus"],
  ])("con %i%% no redondea la probabilidad", (probabilidad, texto) => {
    expect(getRarityDescription(probabilidad)).toBe(texto)
  })
})
