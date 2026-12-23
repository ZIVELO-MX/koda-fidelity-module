import { beforeEach, describe, expect, it, vi } from "vitest"

const confirmacion = vi.hoisted(() => ({ exigida: true }))
const { signIn, getUser, memberFind, customerFind, redirect, intentFind, intentClaim, intentSave, intentDelete, provision } = vi.hoisted(() => ({
  intentFind: vi.fn(),
  intentClaim: vi.fn(),
  intentSave: vi.fn(),
  intentDelete: vi.fn(),
  provision: vi.fn(),
  signIn: vi.fn(),
  getUser: vi.fn(),
  memberFind: vi.fn(),
  customerFind: vi.fn(),
  redirect: vi.fn(),
}))

vi.mock("@/lib/core-auth", () => ({ postCoreSession: signIn, getCoreUserForSession: (cookie: string) => getUser(cookie), CoreAuthError: class CoreAuthError extends Error {} }))
vi.mock("@/lib/signup-provisioning", () => ({ provisionSignup: provision }))
vi.mock("@/lib/config", () => ({ isAmplifyDemo: () => false, isEmailConfirmationRequired: () => confirmacion.exigida, config: { isInviteOnly: false } }))
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: memberFind },
    customerProfile: { findUnique: customerFind },
    signupIntent: { findUnique: intentFind, updateMany: intentClaim, upsert: intentSave, deleteMany: intentDelete },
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
    getUser.mockResolvedValue({ data: { user: { id: "auth-new", email: "Nueva@Example.com", email_confirmed_at: "koda-core" } } })
    intentFind.mockResolvedValue({ id: "intent-1", status: "pending", authUserId: null })
    const formData = new FormData()
    formData.set("email", "nueva@example.com")
    formData.set("password", "correct horse battery staple")

    await login({}, formData)

    expect(getUser).toHaveBeenCalledWith("amplifygen3.session_token=nueva")
    expect(intentFind).toHaveBeenCalledWith({ where: { email: "nueva@example.com" } })
    expect(intentClaim).toHaveBeenCalledWith({ where: { id: "intent-1", authUserId: null }, data: { authUserId: "auth-new" } })
    expect(provision).toHaveBeenCalledWith("auth-new")
  })

  it.each([
    ["alguien del equipo", { businessId: "business-1" }, null],
    ["un cliente", null, { id: "customer-1" }],
  ])("cierra sin aplicar la intención pendiente de %s", async (_tipo, member, customer) => {
    getUser.mockResolvedValue({ data: { user: { id: "auth-1", email: "ya@example.com", email_confirmed_at: "koda-core" } } })
    intentFind.mockResolvedValue({ id: "intent-1", status: "pending", authUserId: null })
    memberFind.mockResolvedValue(member)
    customerFind.mockResolvedValue(customer)
    const formData = new FormData()
    formData.set("email", "ya@example.com")
    formData.set("password", "fixture-password")

    await login({}, formData)

    expect(provision).not.toHaveBeenCalled()
    expect(intentClaim).toHaveBeenCalledExactlyOnceWith({ where: { id: "intent-1", status: "pending" }, data: { status: "completed" } })
  })

  it.each([
    [false, 1],
    [true, 0],
  ])("with an unverified email and confirmation required = %s, provisions %i times", async (exigida, veces) => {
    confirmacion.exigida = exigida
    getUser.mockResolvedValue({ data: { user: { id: "auth-new", email: "nueva@example.com" } } })
    intentFind.mockResolvedValue({ id: "intent-1", status: "pending", authUserId: null })
    const formData = new FormData()
    formData.set("email", "nueva@example.com")
    formData.set("password", "correct horse battery staple")

    await login({}, formData)

    expect(provision).toHaveBeenCalledTimes(veces)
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
    ["alta pendiente", { businessId: null }, null, "/onboarding"],
    ["contraseña pendiente", { passwordSetupRequired: true }, null, "/dashboard/update-password"],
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

describe("signup password rules on the server", () => {
  it("rejects a weak password sent straight to the action, before contacting Amplify Auth", async () => {
    vi.clearAllMocks()
    const form = new FormData()
    for (const [key, value] of Object.entries({ email: "nuevo@example.com", password: "aaaaaaaa", confirm: "aaaaaaaa", accountType: "BUSINESS" })) form.set(key, value)

    await expect(signup({}, form)).resolves.toEqual({ error: "A la contraseña le falta: una letra mayúscula (a–z)" })
    expect(signIn).not.toHaveBeenCalled()
  })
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
    intentDelete.mockResolvedValue({ count: 1 })
  })

  it("responde lo mismo al navegador en los dos casos y solo descarta la intención propia si la cuenta existía", async () => {
    signIn.mockResolvedValueOnce({ created: true })
    const nueva = await signup({}, form())
    expect(intentDelete).not.toHaveBeenCalled()

    signIn.mockResolvedValueOnce({ created: false })
    const existente = await signup({}, form())
    expect(nueva).toEqual({ success: true, confirmEmail: true })
    expect(existente).toEqual(nueva)
    const { create, update } = intentSave.mock.calls[1][0]
    expect(update).toEqual({})
    expect(intentDelete).toHaveBeenCalledExactlyOnceWith({ where: { id: create.id, authUserId: null } })
  })

  it("conserva la intención si Core no sabe si la cuenta es nueva", async () => {
    signIn.mockResolvedValueOnce({ created: undefined })
    expect(await signup({}, form())).toEqual({ success: true, confirmEmail: true })
    expect(intentDelete).not.toHaveBeenCalled()
  })

  it("no delata la cuenta si falla el descarte", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    signIn.mockResolvedValueOnce({ created: false })
    intentDelete.mockRejectedValueOnce(new Error("sin base"))
    expect(await signup({}, form())).toEqual({ success: true, confirmEmail: true })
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
    intentDelete.mockResolvedValue({ count: 1 })
    memberFind.mockResolvedValue(null)
    customerFind.mockResolvedValue(null)
    getUser.mockResolvedValue({ data: { user: { id: "auth-ana", email: "ana@example.com" } } })
    intentFind.mockResolvedValue({ id: "intent-1", status: "pending", authUserId: null })
  })

  it("abre la sesión, aplica el alta y vuelve a la tarjeta", async () => {
    signIn.mockResolvedValueOnce({ created: true }).mockResolvedValueOnce({ session: "s=1" })
    await signup({}, form())
    expect(signIn).toHaveBeenNthCalledWith(2, "login", { email: "ana@example.com", password: "Clave-Segura1" })
    expect(provision).toHaveBeenCalledWith("auth-ana")
    expect(redirect).toHaveBeenCalledExactlyOnceWith("/join/card-1")
  })

  it("con un correo que ya tenía otra contraseña deja el mensaje neutral, sin registrar un fallo", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    signIn.mockResolvedValueOnce({ created: false }).mockRejectedValueOnce(rechazo())
    expect(await signup({}, form())).toEqual({ success: true, confirmEmail: false })
    expect(redirect).not.toHaveBeenCalled()
    expect(log).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it("si Core falla al entrar, la cuenta queda creada y se ofrece iniciar sesión", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    signIn.mockResolvedValueOnce({ created: true }).mockRejectedValueOnce(new Error("sin Core"))
    expect(await signup({}, form())).toEqual({ success: true, confirmEmail: false })
    expect(log).toHaveBeenCalledWith("[signup] registration failed", expect.objectContaining({ stage: "auto_login" }))
    log.mockRestore()
  })

  it("no intenta entrar cuando hay que confirmar el correo", async () => {
    confirmacion.exigida = true
    signIn.mockResolvedValueOnce({ created: true })
    expect(await signup({}, form())).toEqual({ success: true, confirmEmail: true })
    expect(signIn).toHaveBeenCalledOnce()
  })

  it.each([
    ["el QR de una tarjeta", {}, 2],
    ["un negocio", { accountType: "BUSINESS", next: "" }, 1],
    ["un cliente sin tarjeta", { next: "/dashboard/my-cards" }, 1],
    ["un destino externo", { next: "//evil.com/join/card-1" }, 1],
  ])("solo entra solo quien viene de una tarjeta: %s", async (_origen, extra, llamadas) => {
    signIn.mockResolvedValueOnce({ created: true }).mockResolvedValue({ session: "s=1" })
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
    intentDelete.mockResolvedValue({ count: 1 })
  })

  it.each([["el acceso", login], ["la recuperación", sendPasswordReset], ["la contraseña nueva", updatePassword]])("pide esperar en %s", async (_paso, action) => {
    signIn.mockRejectedValueOnce(limite())
    expect(await action({}, form())).toEqual(espera)
    expect(signIn).toHaveBeenCalledOnce()
  })

  it("pide esperar en el registro y no deja un alta pendiente", async () => {
    signIn.mockRejectedValueOnce(limite())
    expect(await signup({}, form())).toEqual(espera)
    const { create } = intentSave.mock.calls[0][0]
    expect(intentDelete).toHaveBeenCalledExactlyOnceWith({ where: { id: create.id, authUserId: null } })
  })

  it("si se alcanza al entrar tras el QR, la cuenta queda creada", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {})
    signIn.mockResolvedValueOnce({ created: true }).mockRejectedValueOnce(limite())
    expect(await signup({}, form({ accountType: "CUSTOMER", name: "Ana", next: "/join/card-1" }))).toEqual({ success: true, confirmEmail: false })
    expect(log).not.toHaveBeenCalled()
    log.mockRestore()
  })
})
