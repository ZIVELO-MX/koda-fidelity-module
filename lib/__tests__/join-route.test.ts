import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

const { mockPrisma, mockAuthUser, demo } = vi.hoisted(() => {
  const mockAuthUser: { current: Record<string, unknown> | null } = { current: null }
  const mockPrisma = {
    loyaltyCard: { findUnique: vi.fn() },
    customer: { findFirst: vi.fn(), create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    customerProfile: { upsert: vi.fn() },
    stampLog: { create: vi.fn() },
    $transaction: vi.fn(),
    $executeRaw: vi.fn(),
    user: { findUnique: vi.fn() },
  }
  return { mockPrisma, mockAuthUser, demo: vi.fn(() => false) }
})

vi.mock("@/lib/config", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/config")>(),
  isAmplifyDemo: demo,
  // Como en lib/config: solo la demo deja entrar sin confirmar el correo.
  isEmailConfirmationRequired: () => !demo(),
}))
vi.mock("@/lib/current-auth-user", () => ({
  getCurrentAuthUser: vi.fn(async () => ({ data: { user: mockAuthUser.current }, error: null })),
}))

vi.mock("@/lib/prisma", () => ({ prisma: mockPrisma }))
vi.mock("@/lib/account-lifecycle", () => ({
  assertBusinessWritable: vi.fn(),
  syncExpiredEntitlements: vi.fn(),
}))

vi.mock("next/server", () => ({
  NextRequest: class {},
  NextResponse: {
    json: (body: unknown, init?: ResponseInit) =>
      new Response(JSON.stringify(body), { status: init?.status ?? 200 }),
  },
}))

import { GET, POST } from "@/app/api/join/route"
import { getCurrentAuthUser } from "@/lib/current-auth-user"

function makeRequest(body: unknown) {
  return { json: async () => body } as never
}

const validCard = { id: "card1", businessId: "business1", expiresAt: null, isActive: true }

function authenticate(email = "a@b.com", confirmed = true) {
  mockAuthUser.current = {
    id: "auth-user-1",
    email,
    email_confirmed_at: confirmed ? "2026-10-15T00:00:00.000Z" : null,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  demo.mockReturnValue(false)
  authenticate()
  mockPrisma.loyaltyCard.findUnique.mockResolvedValue(validCard)
  mockPrisma.customer.findMany.mockResolvedValue([])
  mockPrisma.customer.create.mockResolvedValue({ id: "cust1" })
  mockPrisma.$transaction.mockImplementation(async (callback: (tx: typeof mockPrisma) => unknown) => callback(mockPrisma))
})

afterEach(() => vi.unstubAllEnvs())

describe("POST /api/join", () => {
  it("returns 400 when name is missing", async () => {
    const res = await POST(makeRequest({ email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe("Escribe tu nombre")
  })

  it("returns 400 when name is blank", async () => {
    const res = await POST(makeRequest({ name: "   ", email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(400)
  })

  it("returns 400 when the name is longer than 120 characters", async () => {
    const res = await POST(makeRequest({ name: "a".repeat(121), email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe("El nombre puede tener hasta 120 caracteres")
    expect(mockPrisma.customer.create).not.toHaveBeenCalled()
  })

  it("returns 400 when email lacks @", async () => {
    const res = await POST(makeRequest({ name: "Ana", email: "invalidemail", cardId: "card1" }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe("Escribe un correo electrónico válido")
  })

  it("returns 400 when cardId is missing", async () => {
    const res = await POST(makeRequest({ name: "Ana", email: "a@b.com" }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe("Identificador de tarjeta inválido")
  })

  it("returns 404 when card does not exist", async () => {
    mockPrisma.loyaltyCard.findUnique.mockResolvedValue(null)
    const res = await POST(makeRequest({ name: "Ana", email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(404)
  })

  it("returns 400 when card is expired", async () => {
    mockPrisma.loyaltyCard.findUnique.mockResolvedValue({ id: "card1", expiresAt: new Date("2020-01-01"), isActive: true })
    const res = await POST(makeRequest({ name: "Ana", email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe("Esta tarjeta no está disponible por ahora")
    expect(mockPrisma.$transaction).not.toHaveBeenCalled()
  })

  it.each(["ARCHIVED", "LOCKED_BY_PLAN"])("rechaza el alta en %s sin modificar membresías", async (status) => {
    mockPrisma.loyaltyCard.findUnique.mockResolvedValue({ ...validCard, status, isActive: false })
    const res = await POST(makeRequest({ name: "Ana", email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toBe("Esta tarjeta no está disponible")
    expect(mockPrisma.$transaction).not.toHaveBeenCalled()
  })

  it("returns existing:true and does NOT call create when customer already joined", async () => {
    mockPrisma.customer.findMany.mockResolvedValue([{ email: "a@b.com" }])
    const res = await POST(makeRequest({ name: "Ana", email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.existing).toBe(true)
    expect(mockPrisma.customer.create).not.toHaveBeenCalled()
  })

  it("asocia el alta de demo a la identidad de la sesión, aunque el correo esté sin confirmar", async () => {
    demo.mockReturnValue(true)
    authenticate("a@b.com", false)
    mockPrisma.customerProfile.upsert.mockResolvedValue({ id: "profile1" })

    const res = await POST(makeRequest({ name: "Ana", email: "a@b.com", cardId: "card1" }))

    expect(res.status).toBe(200)
    expect(mockPrisma.customerProfile.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { authUserId: "auth-user-1" } }))
    expect(mockPrisma.customer.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { cardId: "card1", profileId: "profile1" } }))
    expect(mockPrisma.customer.create).toHaveBeenCalledWith({ data: { name: "Ana", email: "a@b.com", cardId: "card1", profileId: "profile1" } })
  })

  it("outside the demo requires a confirmed session email", async () => {
    authenticate("a@b.com", false)
    const res = await POST(makeRequest({ name: "Ana", email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(401)
    expect(mockPrisma.loyaltyCard.findUnique).not.toHaveBeenCalled()
  })

  it("rejects an email that does not match the confirmed session", async () => {
    authenticate("ana@b.com")
    const res = await POST(makeRequest({ name: "Ana", email: "otra@b.com", cardId: "card1" }))
    expect(res.status).toBe(403)
    expect(mockPrisma.loyaltyCard.findUnique).not.toHaveBeenCalled()
  })

  // Con la sesión del negocio abierta, la página daba de alta al dueño como su propio cliente.
  it("rechaza que el negocio dueño de la tarjeta se dé de alta como cliente", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({ businessId: "business1" })
    const res = await POST(makeRequest({ name: "Ana", email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: "KF-JOIN-OWN-CARD", error: "Esta tarjeta es de tu negocio: no puedes darte de alta como cliente." })
    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { authUserId: "auth-user-1" }, select: { businessId: true } })
    expect(mockPrisma.customer.create).not.toHaveBeenCalled()
    expect(mockPrisma.stampLog.create).not.toHaveBeenCalled()
  })

  it("deja unirse a quien trabaja en otro negocio", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({ businessId: "otro-negocio" })
    const res = await POST(makeRequest({ name: "Ana", email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(200)
    expect(mockPrisma.customer.create).toHaveBeenCalled()
  })

  it("creates customer with trimmed name on happy path", async () => {
    const res = await POST(makeRequest({ name: "  Ana  ", email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.existing).toBe(false)
    expect(body.customerId).toBe("cust1")
    expect(mockPrisma.customer.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: "Ana", email: "a@b.com", cardId: "card1" }),
      }),
    )
  })

  // El teclado del celular escribe «Ana@…» y Auth guarda «ana@…». Al volver a
  // la página se repite el alta: tiene que encontrar la primera.
  it("guarda el correo en minúsculas y busca sin distinguir mayúsculas", async () => {
    authenticate("ANA@gmail.com")
    await POST(makeRequest({ name: "Ana", email: "  Ana@Gmail.COM ", cardId: "card1" }))
    expect(mockPrisma.customer.findMany).toHaveBeenCalledWith({
      where: { email: { equals: "ana@gmail.com", mode: "insensitive" }, cardId: "card1" },
      select: { id: true, email: true, isActive: true },
    })
    expect(mockPrisma.customer.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ email: "ana@gmail.com" }) }),
    )
  })
})

// El negocio lo dio de baja (`isActive: false`). Responder `existing: true`
// lo dejaba sin salida: la página mostraba un QR que el motor ya no sella.
describe("un cliente dado de baja vuelve a unirse", () => {
  it("reactiva su registro cuando la sesión es de ese correo", async () => {
    vi.mocked(getCurrentAuthUser).mockResolvedValueOnce({ data: { user: { email: "A@b.com", email_confirmed_at: "2026-10-15T00:00:00.000Z" } } } as never)
    mockPrisma.customer.findMany.mockResolvedValue([{ id: "cust-baja", email: "a@b.com", isActive: false }])
    const res = await POST(makeRequest({ name: "Ana", email: "a@b.com", cardId: "card1" }))
    expect(await res.json()).toEqual({ customerId: "cust-baja", existing: false })
    expect(mockPrisma.customer.update).toHaveBeenCalledWith({ where: { id: "cust-baja" }, data: { isActive: true } })
    expect(mockPrisma.customer.create).not.toHaveBeenCalled()
  })

  // El POST es público: sin probar el correo, cualquiera revertía la baja y se
  // llevaba el id del cliente.
  it("sin sesión responde igual sin consultar ni modificar clientes", async () => {
    mockAuthUser.current = null
    const res = await POST(makeRequest({ name: "Ana", email: "a@b.com", cardId: "card1" }))
    expect(res.status).toBe(401)
    expect(mockPrisma.loyaltyCard.findUnique).not.toHaveBeenCalled()
    expect(mockPrisma.customer.findMany).not.toHaveBeenCalled()
    expect(mockPrisma.customer.create).not.toHaveBeenCalled()
    expect(mockPrisma.customer.update).not.toHaveBeenCalled()
  })

  it("en /join no devuelve un registro dado de baja como listo", async () => {
    vi.mocked(getCurrentAuthUser).mockResolvedValueOnce({ data: { user: { email: "a@b.com", email_confirmed_at: "2026-10-15T00:00:00.000Z" } } } as never)
    await GET({ url: "http://x/api/join?email=a%40b.com&cardId=card1" } as never)
    expect(mockPrisma.customer.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { email: { equals: "a@b.com", mode: "insensitive" }, cardId: "card1", isActive: true },
    }))
  })
})

// No hay índice único en (cardId, email): dos altas a la vez (doble toque, el
// efecto de la página que corre dos veces) veían las dos que no había nadie y
// creaban dos clientes; los sellos se repartían entre ambos.
describe("altas simultáneas", () => {
  it("bloquea el correo en la tarjeta antes de buscarlo, dentro de la misma transacción", async () => {
    const orden: string[] = []
    mockPrisma.$executeRaw.mockImplementation(async () => { orden.push("bloqueo") })
    mockPrisma.customer.findMany.mockImplementation(async () => { orden.push("buscar"); return [] })
    mockPrisma.customer.create.mockImplementation(async () => { orden.push("crear"); return { id: "cust1" } })
    mockPrisma.$transaction.mockImplementation(async (callback: (tx: typeof mockPrisma) => unknown) => {
      orden.push("transacción")
      return callback(mockPrisma)
    })
    await POST(makeRequest({ name: "Ana", email: "a@b.com", cardId: "card1" }))
    expect(orden).toEqual(["transacción", "bloqueo", "buscar", "crear"])
  })
})

describe("GET /api/join?email=", () => {
  it("en la demo consulta por identidad aunque el correo de la sesión no esté confirmado", async () => {
    demo.mockReturnValue(true)
    authenticate("a@b.com", false)
    const res = await GET({ url: "http://x/api/join?email=a%40b.com" } as never)
    expect(res.status).toBe(200)
    expect(mockPrisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { profile: { authUserId: "auth-user-1" } } }),
    )
  })

  it("fuera de la demo exige confirmación para consultar membresías", async () => {
    authenticate("a@b.com", false)
    const res = await GET({ url: "http://x/api/join?email=a%40b.com" } as never)
    expect(res.status).toBe(401)
    expect(mockPrisma.customer.findMany).not.toHaveBeenCalled()
  })

  it("encuentra las tarjetas aunque el correo se haya guardado con mayúsculas", async () => {
    vi.mocked(getCurrentAuthUser).mockResolvedValueOnce({ data: { user: { email: "ana@gmail.com", email_confirmed_at: "2026-10-15T00:00:00.000Z" } } } as never)
    mockPrisma.customer.findMany.mockResolvedValue([])
    const res = await GET({ url: "http://x/api/join?email=Ana%40Gmail.com" } as never)
    expect(res.status).toBe(200)
    expect(mockPrisma.customer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: { equals: "ana@gmail.com", mode: "insensitive" } } }),
    )
  })

  // Si la base resuelve `insensitive` con ILIKE, `_` es comodín: no puede
  // colarse la tarjeta de otro correo.
  it("solo devuelve las tarjetas de ese correo exacto", async () => {
    vi.mocked(getCurrentAuthUser).mockResolvedValueOnce({ data: { user: { email: "ana_l@x.com", email_confirmed_at: "2026-10-15T00:00:00.000Z" } } } as never)
    mockPrisma.customer.findMany.mockResolvedValue([
      { id: "propia", email: "Ana_L@x.com", milestoneClaims: [], stampsLog: [] },
      { id: "ajena", email: "anaxl@x.com", milestoneClaims: [], stampsLog: [] },
    ])
    const res = await GET({ url: "http://x/api/join?email=ana_l%40x.com" } as never)
    expect((await res.json()).customers.map((c: { id: string }) => c.id)).toEqual(["propia"])
  })

  it("no da por existente un alta de otro correo parecido", async () => {
    authenticate("ana_l@x.com")
    mockPrisma.customer.findMany.mockResolvedValue([{ email: "anaxl@x.com" }])
    const res = await POST(makeRequest({ name: "Ana", email: "ana_l@x.com", cardId: "card1" }))
    expect((await res.json()).existing).toBe(false)
  })
})

// Las pantallas del cliente y el escáner leen la meta de `card`. El motor canjea
// con la del ciclo en curso: si la meta cambió a mitad del ciclo, se veía «9/8»
// o se ofrecía canjear algo que el servidor rechaza.
describe("GET /api/join con la meta del ciclo en curso", () => {
  it("entrega la meta, el saldo y la recompensa del ciclo", async () => {
    vi.mocked(getCurrentAuthUser).mockResolvedValueOnce({ data: { user: { email: "a@b.com", email_confirmed_at: "2026-10-15T00:00:00.000Z" } } } as never)
    mockPrisma.customer.findMany.mockResolvedValue([{
      id: "c1", email: "a@b.com", stamps: 9, milestoneClaims: [], stampsLog: [],
      card: { stampsRequired: 8, reward: "Café" },
      currentCycle: { balance: 9, configuration: { stampsRequired: 10, reward: "Pan" } },
    }])
    const res = await GET({ url: "http://x/api/join?email=a%40b.com&cardId=card1" } as never)
    expect((await res.json()).customers[0]).toMatchObject({ stamps: 9, card: { stampsRequired: 10, reward: "Pan" } })
  })
})

// AUD-01: la consulta por QR del escáner no ofrece una membresía que el motor
// rechazaría, y explica el motivo en español.
describe("GET /api/join?id= desde el escáner", () => {
  const operador = { id: "u1", email: "op@b.com", name: "Op", role: "sellador", passwordSetupRequired: false, business: { id: "business1" } }

  function miembro(card: Record<string, unknown> = {}, isActive = true, businessId = "business1") {
    mockPrisma.user.findUnique.mockResolvedValue(operador)
    mockPrisma.customer.findUnique.mockResolvedValue({
      id: "c1", cardId: "card1", isActive, stamps: 2, milestoneClaims: [], stampsLog: [],
      card: { stampsRequired: 8, reward: "Café", isActive: true, status: "ACTIVE", expiresAt: null, milestoneRewards: [], ...card },
    })
    mockPrisma.loyaltyCard.findUnique.mockResolvedValue({ businessId })
  }
  const consultar = () => GET({ url: "http://x/api/join?id=c1" } as never)

  it.each([
    ["archivada", { status: "ARCHIVED", isActive: false }, "Esta tarjeta no está disponible para sellar o canjear."],
    ["bloqueada por plan", { status: "LOCKED_BY_PLAN", isActive: false }, "Esta tarjeta no está disponible para sellar o canjear."],
    ["vencida", { expiresAt: new Date("2020-01-01T00:00:00Z") }, "Esta tarjeta ya venció."],
  ])("rechaza el miembro activo de una tarjeta %s", async (_, card, mensaje) => {
    miembro(card)
    const res = await consultar()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe(mensaje)
  })

  it("rechaza a un cliente dado de baja", async () => {
    miembro({}, false)
    const res = await consultar()
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe("Este cliente está dado de baja.")
  })

  it("entrega al miembro activo de una tarjeta disponible", async () => {
    miembro({ expiresAt: new Date(Date.now() + 86_400_000) })
    const res = await consultar()
    expect(res.status).toBe(200)
    expect((await res.json()).customer).toMatchObject({ id: "c1" })
  })

  it("no revela el estado de un cliente de otro negocio", async () => {
    miembro({ status: "ARCHIVED", isActive: false }, true, "otro")
    const res = await consultar()
    expect(res.status).toBe(404)
    expect((await res.json()).error).toBe("Cliente no encontrado")
  })

  it("explica en español que la cuenta ya no tiene acceso al negocio", async () => {
    mockPrisma.user.findUnique.mockResolvedValue(null)
    const res = await consultar()
    expect(res.status).toBe(404)
    expect((await res.json()).error).toBe("Tu cuenta no tiene acceso al panel de un negocio.")
  })
})
