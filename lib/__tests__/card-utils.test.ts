import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { isExpired, daysUntilExpiry, addDays, addMonths, addYears, toDateInputValue, pickMilestoneReward, formatExpiryDate, expiryInputValue } from "../card-utils"

const NOW = new Date("2026-06-05T12:00:00Z")

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW) })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe("isExpired", () => {
  it("returns false for null", () => expect(isExpired(null)).toBe(false))
  it("returns false for undefined", () => expect(isExpired(undefined)).toBe(false))
  it("returns false for future date", () => expect(isExpired(new Date(NOW.getTime() + 86_400_000))).toBe(false))
  it("returns true for past date", () => expect(isExpired(new Date(NOW.getTime() - 86_400_000))).toBe(true))
  it("returns true for past date string", () => expect(isExpired("2026-01-01T00:00:00Z")).toBe(true))
  it("returns false for future date string", () => expect(isExpired("2027-01-01T00:00:00Z")).toBe(false))
})

// `expiresAt` llega de un <input type="date">: «2026-10-14» es medianoche UTC
// y su fecha UTC es el día del calendario. El día de hoy es el de México.
describe("isExpired corta el día en la hora de México", () => {
  it("sigue vigente a las 18:30 de su último día", () => {
    vi.setSystemTime(new Date("2026-10-15T00:30:00Z"))
    expect(isExpired("2026-10-14")).toBe(false)
    expect(daysUntilExpiry("2026-10-14")).toBe(0)
  })
  it("vence al empezar el día siguiente en México", () => {
    vi.setSystemTime(new Date("2026-10-15T06:30:00Z"))
    expect(isExpired("2026-10-14")).toBe(true)
    expect(daysUntilExpiry("2026-10-14")).toBe(-1)
  })
})

describe("daysUntilExpiry", () => {
  it("returns null for null", () => expect(daysUntilExpiry(null)).toBeNull())
  it("returns null for undefined", () => expect(daysUntilExpiry(undefined)).toBeNull())
  it("returns 1 for expiry tomorrow", () =>
    expect(daysUntilExpiry(new Date(NOW.getTime() + 86_400_000))).toBe(1))
  it("returns 7 for expiry in 7 days", () =>
    expect(daysUntilExpiry(new Date(NOW.getTime() + 7 * 86_400_000))).toBe(7))
  it("returns negative for past date", () =>
    expect(daysUntilExpiry(new Date(NOW.getTime() - 86_400_000))).toBe(-1))
})

describe("addDays", () => {
  it("adds 7 days keeping same day-of-month where possible", () => {
    const result = addDays(7)
    const expected = new Date(NOW)
    expected.setDate(expected.getDate() + 7)
    expect(toDateInputValue(result)).toBe(toDateInputValue(expected))
  })
})

describe("addMonths — calendar arithmetic", () => {
  it("adds 1 month: June 5 → July 5", () => {
    expect(toDateInputValue(addMonths(1))).toBe("2026-07-05")
  })
  it("adds 3 months: June 5 → September 5", () => {
    expect(toDateInputValue(addMonths(3))).toBe("2026-09-05")
  })
  it("adds 6 months: June 5 → December 5", () => {
    expect(toDateInputValue(addMonths(6))).toBe("2026-12-05")
  })
})

describe("fin de mes", () => {
  it.each([
    ["2026-01-31T12:00:00", () => addMonths(1), "2026-02-28"],
    ["2026-08-31T12:00:00", () => addMonths(3), "2026-11-30"],
    ["2026-08-31T12:00:00", () => addMonths(6), "2027-02-28"],
    ["2028-02-29T12:00:00", () => addYears(1), "2029-02-28"],
  ])("desde %s se queda en el último día del mes", (hoy, calcular, esperado) => {
    vi.setSystemTime(new Date(hoy))
    expect(toDateInputValue(calcular())).toBe(esperado)
  })
})

describe("addYears", () => {
  it("adds 1 year: June 5 2026 → June 5 2027", () => {
    expect(toDateInputValue(addYears(1))).toBe("2027-06-05")
  })
})

describe("toDateInputValue", () => {
  it("returns YYYY-MM-DD using local date components", () => {
    const d = new Date(2026, 11, 31, 23, 59, 59) // Dec 31 local, could be Jan 1 UTC+offset
    expect(toDateInputValue(d)).toBe("2026-12-31")
  })
})

describe("pickMilestoneReward", () => {
  const milestones = [
    { stampNumber: 3, label: "Café gratis", iconName: "coffee", probability: 30 },
    { stampNumber: 5, label: "Pastel sorpresa", iconName: "cake", probability: 100 },
    { stampNumber: 7, label: "5% descuento", iconName: "tag", probability: 0 },
  ]

  it("returns null when no milestone matches the stamp number", () => {
    expect(pickMilestoneReward(1, milestones)).toBeNull()
  })

  it("returns milestone when Math.random roll is below probability", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.2)
    expect(pickMilestoneReward(3, milestones)).toEqual(milestones[0])
  })

  it("returns null when Math.random roll is at or above probability", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5)
    expect(pickMilestoneReward(3, milestones)).toBeNull()
  })

  it("always returns milestone with probability 100", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99)
    expect(pickMilestoneReward(5, milestones)).toEqual(milestones[1])
  })

  it("never returns milestone with probability 0", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.001)
    expect(pickMilestoneReward(7, milestones)).toBeNull()
  })

  it("only matches the correct stampNumber among multiple milestones", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.01)
    expect(pickMilestoneReward(3, milestones)).toEqual(milestones[0])
    expect(pickMilestoneReward(5, milestones)).toEqual(milestones[1])
    expect(pickMilestoneReward(7, milestones)).toBeNull()
  })

  it("returns null for empty milestones array", () => {
    expect(pickMilestoneReward(3, [])).toBeNull()
  })
})

// El vencimiento es un día del calendario guardado como medianoche UTC. Con la
// zona del navegador, en México se mostraba un día antes.
describe("formatExpiryDate", () => {
  it("muestra el día guardado sin importar la zona", () => {
    expect(formatExpiryDate("2026-10-14T00:00:00.000Z")).toBe("14/10/2026")
    expect(formatExpiryDate(new Date("2026-10-14T00:00:00.000Z"), { day: "numeric", month: "long", year: "numeric" })).toBe("14 de octubre de 2026")
  })
})

// La edición calculaba el día con la zona del servidor: con una zona al oeste de
// UTC, cada guardado corría el vencimiento un día atrás.
describe("expiryInputValue", () => {
  it("da el día guardado para el campo de fecha", () => {
    expect(expiryInputValue(new Date("2026-10-14T00:00:00.000Z"))).toBe("2026-10-14")
  })
})
