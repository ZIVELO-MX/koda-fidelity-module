import { beforeEach, describe, expect, it, vi } from "vitest"

const confirmacion = vi.hoisted(() => ({ exigida: true }))
const { signIn, getUser, memberFind, customerFind, redirect, intentFind, intentClaim, intentSave, provision } = vi.hoisted(() => ({
  intentFind: vi.fn(),
  intentClaim: vi.fn(),
  intentSave: vi.fn(),
  provision: vi.fn(),
  signIn: vi.fn(),
  getUser: vi.fn(),
  memberFind: vi.fn(),
  customerFind: vi.fn(),
  redirect: vi.fn(),
}))

vi.mock("@/lib/core-auth", () => ({ postCoreSession: signIn, getCoreUserForSession: (cookie: string) => getUser(cookie), CoreAuthError: class CoreAuthError extends Error {} }))
vi.mock("@/lib/signup-provisioning", () => ({ provisionSignup: provision }))
vi.mock("@/lib/config", () => ({ config: { isInviteOnly: false } }))
vi.mock("@/lib/auth-policy", () => ({ readAuthPolicy: async () => ({ passwordRules: [], emailConfirmationRequired: confirmacion.exigida }) }))
vi.mock("@/lib/core-membership", () => ({ syncCoreMembership: vi.fn() }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: memberFind },
    customerProfile: { findUnique: customerFind },
    signupIntent: { findUnique: intentFind, updateMany: intentClaim, upsert: intentSave },
  },
}))
vi.mock("@/lib/auth-security", () => ({
  normalizeEmail: (email: string) => email.toLowerCase(),
}))
vi.mock("@/lib/api-utils", () => ({
  safeNextPath: (path: string, fallback: string) => path.startsWith("/") && !path.startsWith("//") ? path : fallback,
}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/headers", () => ({ headers: async () => new Headers() }))
vi.mock("next/navigation", () => ({ redirect }))

import { CoreAuthError } from "@/lib/core-auth"
import { login, sendPasswordReset, signup, updatePassword } from "./auth"

describe("login destination for a QR customer", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    signIn.mockResolvedValue({ session: "amplifygen3.session_token=nueva" })
    getUser.mockResolvedValue({ data: { user: { id: "auth-user-1" } } })
    memberFind.mockResolvedValue(null)
    customerFind.mockResolvedValue(null)
    intentFind.mockResolvedValue(null)
  })

  it("provisions the signup intent with the session Core just issued", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "auth-new", email: "Nueva@Example.com" } } })
    intentFind.mockResolvedValue({ id: "intent-1", status: "pending" })
    const formData = new FormData()
    formData.set("email", "nueva@example.com")
    formData.set("password", "correct horse battery staple")

    await login({}, formData)

    expect(getUser).toHaveBeenCalledWith("amplifygen3.session_token=nueva")
    expect(intentFind).toHaveBeenCalledWith({ where: { authUserId: "auth-new" } })
    expect(provision).toHaveBeenCalledWith("auth-new")
  })

  it.each([
    ["alguien del equipo", { businessId: "business-1" }, null],
    ["un cliente", null, { id: "customer-1" }],
  ])("cierra sin aplicar la intención pendiente de %s", async (_tipo, member, customer) => {
    getUser.mockResolvedValue({ data: { user: { id: "auth-1", email: "ya@example.com" } } })
    intentFind.mockResolvedValue({ id: "intent-1", status: "pending" })
    memberFind.mockResolvedValue(member)
    customerFind.mockResolvedValue(customer)
    const formData = new FormData()
    formData.set("email", "ya@example.com")
    formData.set("password", "fixture-password")

    await login({}, formData)

    expect(provision).not.toHaveBeenCalled()
    expect(intentClaim).toHaveBeenCalledExactlyOnceWith({ where: { id: "intent-1", status: "pending" }, data: { status: "completed" } })
  })

  it("returns to the requested card even before a customer profile exists", async () => {
    const formData = new FormData()
    formData.set("email", "cliente@example.com")
    formData.set("password", "correct horse battery staple")
    formData.set("next", "/join/card-123")

    await login({}, formData)

    expect(redirect).toHaveBeenCalledWith("/join/card-123")
  })
  it.each([
    ["negocio", { businessId: "business-1" }, null, "/"],
    ["cliente", null, { id: "customer-1" }, "/dashboard/my-cards"],
    ["alta pendiente", { businessId: null, onboardingProgress: { status: "IN_PROGRESS" } }, null, "/onboarding"],
    ["quien salió de un equipo", { businessId: null }, null, "/onboarding/cuenta"],
    ["quien salió de un equipo y es cliente", { businessId: null }, { id: "customer-1" }, "/dashboard/my-cards"],
    ["cuenta Koda sin tipo en Fidelity", null, null, "/onboarding/cuenta"],
  ])("abre el destino para %s", async (_tipo, member, customer, destination) => {
    memberFind.mockResolvedValue(member)
    customerFind.mockResolvedValue(customer)
    const formData = new FormData()
    formData.set("email", "usuario@example.com")
    formData.set("password", "fixture-password")

    await login({}, formData)

    expect(redirect).toHaveBeenCalledWith(destination)
  })

  it("registra una referencia del fallo sin el mensaje del proveedor ni el correo", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    const data = new FormData()
    data.set("email", "cliente@correo-prueba.invalid")
    data.set("password", "fixture-password")
    signIn.mockRejectedValueOnce(new Error("Detalle del proveedor con datos de prueba"))

    try {
      const result = await login({}, data)
      expect(log).toHaveBeenCalledExactlyOnceWith("[login] Unexpected authentication failure", {
        requestId: expect.any(String),
        errorName: "Error",
      })
      expect(result.error).toContain(log.mock.calls[0][1].requestId)
      expect(result.error).not.toContain("Detalle del proveedor")
    } finally {
      log.mockRestore()
    }
  })

})

it("una contraseña que Core rechaza se explica en el registro", async () => {
  signIn.mockRejectedValueOnce(Object.assign(new CoreAuthError("INVALID_SIGNUP", 400), { code: "INVALID_SIGNUP" }))
  const data = new FormData()
  for (const [key, value] of Object.entries({ email: "ana@example.com", password: "corta", confirm: "corta", accountType: "BUSINESS" })) data.set(key, value)
  expect((await signup({}, data)).error).toContain("cumpla los requisitos")
})

describe("registro con un correo nuevo o con cuenta", () => {
  function form() {
    const data = new FormData()
    for (const [key, value] of Object.entries({ email: "Ana@example.com", password: "Clave-Segura1", confirm: "Clave-Segura1", accountType: "BUSINESS" })) data.set(key, value)
    return data
  }
  beforeEach(() => {
    vi.clearAllMocks()
    confirmacion.exigida = true
    intentSave.mockResolvedValue({})
  })

  it("guarda el tipo solo para el ID que Core acaba de crear y responde lo mismo en los dos casos", async () => {
    signIn.mockResolvedValueOnce({ newUserId: "auth-ana" })
    const nueva = await signup({}, form())
    const alta = { authUserId: "auth-ana", name: null, accountType: "BUSINESS", status: "pending" }
    // Reemplaza un alta anterior del mismo correo: la dejó una cuenta que ya no existe.
    expect(intentSave).toHaveBeenCalledExactlyOnceWith({ where: { email: "ana@example.com" }, create: { email: "ana@example.com", ...alta }, update: alta })

    signIn.mockResolvedValueOnce({ newUserId: undefined })
    expect(await signup({}, form())).toEqual(nueva)
    expect(nueva).toEqual({ success: true, confirmEmail: true })
    expect(intentSave).toHaveBeenCalledOnce()
  })

  it("no guarda el tipo si Core falla", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    signIn.mockRejectedValueOnce(new Error("sin Core"))
    expect((await signup({}, form())).error).toContain("No pudimos conectar")
    expect(intentSave).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it("si no puede guardar el tipo, la cuenta queda creada y se pregunta al entrar", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    signIn.mockResolvedValueOnce({ newUserId: "auth-ana" })
    intentSave.mockRejectedValueOnce(new Error("sin base"))
    expect(await signup({}, form())).toEqual({ success: true, confirmEmail: true })
    expect(log).toHaveBeenCalledWith("[signup] registration failed", expect.objectContaining({ stage: "persist_intent" }))
    log.mockRestore()
  })
})

describe("alta de cliente desde el QR", () => {
  function form(extra: Record<string, string> = {}) {
    const data = new FormData()
    for (const [key, value] of Object.entries({ email: "Ana@example.com", password: "Clave-Segura1", confirm: "Clave-Segura1", accountType: "CUSTOMER", name: "Ana", next: "/join/card-1", ...extra })) data.set(key, value)
    return data
  }
  const rechazo = () => Object.assign(new Error("rechazada"), { code: "INVALID_CREDENTIALS", status: 401 })

  beforeEach(() => {
    vi.clearAllMocks()
    confirmacion.exigida = false
    intentSave.mockResolvedValue({})
    memberFind.mockResolvedValue(null)
    customerFind.mockResolvedValue(null)
    getUser.mockResolvedValue({ data: { user: { id: "auth-ana", email: "ana@example.com" } } })
    intentFind.mockResolvedValue({ id: "intent-1", status: "pending" })
  })

  it("abre la sesión, aplica el alta y vuelve a la tarjeta", async () => {
    signIn.mockResolvedValueOnce({ newUserId: "auth-ana" }).mockResolvedValueOnce({ session: "s=1" })
    await signup({}, form())
    expect(signIn).toHaveBeenNthCalledWith(2, "login", { email: "ana@example.com", password: "Clave-Segura1" })
    expect(provision).toHaveBeenCalledWith("auth-ana")
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/join/card-1")
  })

  it("con un correo que ya tenía otra contraseña deja el mensaje neutral, sin registrar un fallo", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    signIn.mockResolvedValueOnce({ newUserId: undefined }).mockRejectedValueOnce(rechazo())
    expect(await signup({}, form())).toEqual({ success: true, confirmEmail: false })
    expect(redirect).not.toHaveBeenCalled()
    expect(log).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it("si Core falla al entrar, la cuenta queda creada y se ofrece iniciar sesión", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    signIn.mockResolvedValueOnce({ newUserId: "auth-ana" }).mockRejectedValueOnce(new Error("sin Core"))
    expect(await signup({}, form())).toEqual({ success: true, confirmEmail: false })
    expect(log).toHaveBeenCalledWith("[signup] registration failed", expect.objectContaining({ stage: "auto_login" }))
    log.mockRestore()
  })

  it("no intenta entrar cuando hay que confirmar el correo", async () => {
    confirmacion.exigida = true
    signIn.mockResolvedValueOnce({ newUserId: "auth-ana" })
    expect(await signup({}, form())).toEqual({ success: true, confirmEmail: true })
    expect(signIn).toHaveBeenCalledOnce()
  })

  it.each([
    ["el QR de una tarjeta", {}, 2],
    ["un negocio", { accountType: "BUSINESS", next: "" }, 1],
    ["una invitación al equipo", { accountType: "TEAM", next: "/invitacion" }, 2],
    ["un cliente sin tarjeta", { next: "/dashboard/my-cards" }, 1],
    ["un destino externo", { next: "//evil.com/join/card-1" }, 1],
  ])("solo entra solo quien viene de una tarjeta: %s", async (_origen, extra, llamadas) => {
    signIn.mockResolvedValueOnce({ newUserId: "auth-ana" }).mockResolvedValue({ session: "s=1" })
    await signup({}, form(extra))
    expect(signIn).toHaveBeenCalledTimes(llamadas)
  })
})

describe("límite de intentos de Core", () => {
  const limite = () => Object.assign(new Error("rechazada"), { code: "TRY_LATER", status: 429 })
  const espera = { error: "Demasiados intentos. Espera unos minutos e inténtalo de nuevo." }
  function form(extra: Record<string, string> = {}) {
    const data = new FormData()
    for (const [key, value] of Object.entries({ email: "ana@example.com", password: "Clave-Segura1", confirm: "Clave-Segura1", accountType: "BUSINESS", recoveryToken: "token", ...extra })) data.set(key, value)
    return data
  }
  beforeEach(() => {
    vi.clearAllMocks()
    confirmacion.exigida = false
    intentSave.mockResolvedValue({})
  })

  it.each([["el acceso", login], ["la recuperación", sendPasswordReset], ["la contraseña nueva", updatePassword]])("pide esperar en %s", async (_paso, action) => {
    signIn.mockRejectedValueOnce(limite())
    expect(await action({}, form())).toEqual(espera)
    expect(signIn).toHaveBeenCalledOnce()
  })

  it("pide esperar en el registro y no deja un alta pendiente", async () => {
    signIn.mockRejectedValueOnce(limite())
    expect(await signup({}, form())).toEqual(espera)
    expect(intentSave).not.toHaveBeenCalled()
  })

  it("si se alcanza al entrar tras el QR, la cuenta queda creada", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    signIn.mockResolvedValueOnce({ newUserId: "auth-ana" }).mockRejectedValueOnce(limite())
    expect(await signup({}, form({ accountType: "CUSTOMER", name: "Ana", next: "/join/card-1" }))).toEqual({ success: true, confirmEmail: false })
    expect(log).not.toHaveBeenCalled()
    log.mockRestore()
  })
})

it("con la contraseña correcta y el correo sin confirmar, pide confirmarlo", async () => {
  signIn.mockRejectedValueOnce(Object.assign(new Error("rechazada"), { code: "VERIFY_EMAIL", status: 403 }))
  const data = new FormData()
  data.set("email", "ana@example.com")
  data.set("password", "Clave-Segura1")
  expect((await login({}, data)).error).toContain("Confirma tu correo")
})

it("quien se registra por una invitación no recibe un tipo de cuenta", async () => {
  intentSave.mockClear()
  confirmacion.exigida = true
  signIn.mockResolvedValueOnce({ newUserId: "auth-luz" })
  const data = new FormData()
  for (const [key, value] of Object.entries({ email: "luz@example.com", password: "Clave-Segura1", confirm: "Clave-Segura1", accountType: "TEAM", name: "Luz", next: "/invitacion" })) data.set(key, value)
  expect(await signup({}, data)).toEqual({ success: true, confirmEmail: true })
  expect(intentSave).not.toHaveBeenCalled()
})
