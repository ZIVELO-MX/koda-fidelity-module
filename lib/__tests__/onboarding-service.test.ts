import { describe, expect, it, vi } from "vitest"
import { ConflictError, ForbiddenError } from "@/lib/api-utils"
import { advanceOnboarding, ensureCategories, getOnboarding, saveDraft } from "../onboarding-service"

const { createCoreBusiness, activateCoreFidelity } = vi.hoisted(() => ({
  createCoreBusiness: vi.fn(async () => "core-business-1"),
  activateCoreFidelity: vi.fn(async () => undefined),
}))
vi.mock("@/lib/core-auth", () => ({ createCoreBusiness, activateCoreFidelity }))

function firstCardDb(subscription: unknown, hasBusiness = true, hasUploadedLogo = false) {
  const progress = {
    id: "progress-1", status: "IN_PROGRESS", step: "CARD", draftVersion: 3, firstCardId: null,
    businessDraft: { name: "Café", categoryId: "category-1", ...(hasUploadedLogo && { hasUploadedLogo: true }) },
    cardDraft: { reward: "Café gratis", stampsRequired: 10, themeId: "theme-pro", finishCode: "gradiente", textColor: "LIGHT", iconName: "coffee", stampIconName: "star" },
  }
  const user = {
    id: "user-1", authUserId: "auth-1", email: "test@invalid.dev", role: "admin",
    businessId: hasBusiness ? "business-1" : null, onboardingProgress: progress,
  }
  const business = { id: "business-1", brandColor: "#ff6b35" }
  const tx = {
    onboardingProgress: { updateMany: vi.fn().mockResolvedValue({ count: 1 }), update: vi.fn() },
    business: { update: vi.fn().mockResolvedValue(business), create: vi.fn().mockResolvedValue(business) },
    user: { update: vi.fn() },
    subscription: { findFirst: vi.fn().mockResolvedValue(subscription) },
    loyaltyTheme: { findFirst: vi.fn().mockResolvedValue({ id: "theme-pro", plan: "PRO" }) },
    loyaltyCard: { create: vi.fn().mockResolvedValue({ id: "card-1" }) },
  }
  const persisted = {
    ...user, businessId: business.id, business,
    onboardingProgress: { ...progress, draftVersion: 4, step: "ACQUISITION", firstCardId: "card-1", firstCard: { id: "card-1" } },
  }
  const db = {
    user: { findUnique: vi.fn().mockResolvedValueOnce(user).mockResolvedValue(persisted) },
    subscription: { findFirst: vi.fn().mockResolvedValue(subscription) },
    onboardingProgress: { findFirst: vi.fn().mockResolvedValue(null) },
    businessCategory: { findUnique: vi.fn().mockResolvedValue({ id: "category-1", name: "Cafetería", isActive: true }) },
    $transaction: vi.fn(async (callback: (transaction: typeof tx) => unknown) => callback(tx)),
  }
  return { db: db as unknown as Parameters<typeof advanceOnboarding>[0], tx, persisted }
}

describe("first onboarding card theme entitlements", () => {
  it.each([
    { name: "a new business", subscription: null, hasBusiness: false },
    { name: "an existing business without a subscription", subscription: null, hasBusiness: true },
    { name: "Lite without a trial", subscription: { plan: "LITE", proAccessGranted: false }, hasBusiness: true },
    { name: "Pro", subscription: { plan: "PRO" }, hasBusiness: true },
    { name: "Lite with a current Pro trial", subscription: { plan: "LITE", proAccessGranted: true }, hasBusiness: true },
    { name: "Lite with an expired Pro trial", subscription: { plan: "LITE", proAccessGranted: true }, hasBusiness: true },
  ])("allows Pro configuration during onboarding for $name without publishing the draft", async ({ subscription, hasBusiness }) => {
    const { db, tx } = firstCardDb(subscription, hasBusiness)

    await advanceOnboarding(db, "auth-1", "complete_card", 3)

    expect(tx.loyaltyCard.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      selectedThemeId: "theme-pro", effectiveThemeId: "theme-pro", selectedFinishCode: "gradiente", effectiveFinishCode: "gradiente", status: "DRAFT", isActive: false,
      textColor: "LIGHT", iconName: "coffee", stampIconName: "star",
    }) })
  })

  it("creates a new business in Koda Core first and keeps Core's ID", async () => {
    createCoreBusiness.mockClear()
    const { db, tx } = firstCardDb(null, false)

    await advanceOnboarding(db, "auth-1", "complete_card", 3)

    expect(createCoreBusiness).toHaveBeenCalledWith({ name: "Café", category: "Cafetería", iconName: undefined })
    expect(tx.business.create).toHaveBeenCalledWith({ data: expect.objectContaining({ id: "core-business-1", name: "Café" }) })
    expect(activateCoreFidelity).toHaveBeenCalledWith("core-business-1")
  })

  it("remembers an onboarding logo upload even if the logo was removed from the draft", async () => {
    createCoreBusiness.mockClear()
    const { db } = firstCardDb(null, false, true)

    await advanceOnboarding(db, "auth-1", "complete_card", 3)

    expect(createCoreBusiness).toHaveBeenCalledWith(expect.objectContaining({ hasUploadedLogo: true }))
  })

  it("leaves Fidelity unchanged when Koda Core does not activate Fidelity", async () => {
    activateCoreFidelity.mockRejectedValueOnce(new Error("Koda Core rechazó la operación"))
    const { db, tx } = firstCardDb(null, false)

    await expect(advanceOnboarding(db, "auth-1", "complete_card", 3)).rejects.toThrow()
    expect(tx.business.create).not.toHaveBeenCalled()
  })

  it("does not create another Core business when Fidelity already has one", async () => {
    createCoreBusiness.mockClear()
    activateCoreFidelity.mockClear()
    const { db } = firstCardDb(null, true)

    await advanceOnboarding(db, "auth-1", "complete_card", 3)

    expect(createCoreBusiness).not.toHaveBeenCalled()
    expect(activateCoreFidelity).not.toHaveBeenCalled()
  })

  it("leaves Fidelity unchanged when Koda Core rejects the business", async () => {
    createCoreBusiness.mockRejectedValueOnce(new Error("Koda Core rechazó la operación"))
    const { db, tx } = firstCardDb(null, false)

    await expect(advanceOnboarding(db, "auth-1", "complete_card", 3)).rejects.toThrow()
    expect(tx.business.create).not.toHaveBeenCalled()
  })
})

describe("first card for a business connected from Koda Core", () => {
  it("creates the card without requiring a category or overwriting the shared profile", async () => {
    const { db, tx } = firstCardDb(null)
    vi.mocked(db.user.findUnique).mockReset().mockResolvedValue({
      id: "user-1", email: "test@invalid.dev", role: "admin", businessId: "business-1",
      business: { id: "business-1", name: "Café", brandColor: "#012345" },
      onboardingProgress: {
        id: "progress-1", status: "IN_PROGRESS", step: "CARD", draftVersion: 3, firstCardId: null,
        businessDraft: { name: "Café", coreBusinessId: "business-1" },
        cardDraft: { reward: "Café gratis", stampsRequired: 10 },
      },
    } as unknown as Awaited<ReturnType<typeof db.user.findUnique>>)

    await advanceOnboarding(db, "auth-1", "complete_card", 3)

    expect(db.businessCategory.findUnique).not.toHaveBeenCalled()
    expect(tx.business.update).not.toHaveBeenCalled()
    expect(activateCoreFidelity).toHaveBeenCalledWith("business-1")
    expect(tx.loyaltyCard.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      name: "Club Café", businessId: "business-1", brandColor: "#012345", status: "DRAFT",
    }) })
  })
})

describe("first card onboarding response", () => {
  it("returns persisted progress with the first card and the next draft version", async () => {
    const { db, persisted } = firstCardDb(null)

    const result = await advanceOnboarding(db, "auth-1", "complete_card", 3)

    expect(result).toEqual(persisted)
    expect(result.onboardingProgress).toMatchObject({
      firstCardId: "card-1", draftVersion: 4, step: "ACQUISITION",
    })
  })
})

describe("repeating onboarding with an existing first card", () => {
  it("advances without creating a second card", async () => {
    const progress = {
      id: "progress-1",
      status: "IN_PROGRESS",
      step: "CARD",
      draftVersion: 3,
      firstCardId: "card-1",
      businessDraft: { name: "Café", categoryId: "category-1", reward: "Café gratis", stampsRequired: 10 },
      cardDraft: { reward: "Café gratis", stampsRequired: 10 },
    }
    const user = { id: "user-1", authUserId: "auth-1", businessId: "business-1", email: "test@invalid.dev", role: "admin", onboardingProgress: progress }
    const db = {
      user: { findUnique: vi.fn().mockResolvedValueOnce(user).mockResolvedValueOnce(user) },
      subscription: { findFirst: vi.fn().mockResolvedValue(null) },
      businessCategory: { findUnique: vi.fn().mockResolvedValue({ id: "category-1", isActive: true }) },
      onboardingProgress: { findFirst: vi.fn().mockResolvedValue(null), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    } as any

    const result = await advanceOnboarding(db, "auth-1", "complete_card", 3)

    expect(result).toBe(user)
    expect(db.onboardingProgress.updateMany).toHaveBeenCalledWith({
      where: { id: "progress-1", draftVersion: 3 },
      data: { step: "CARD_READY", draftVersion: { increment: 1 } },
    })
    expect(db).not.toHaveProperty("loyaltyCard")
  })
})

describe("onboarding activation wall", () => {
  it("does not allow an awaiting account to advance or edit its draft", async () => {
    const progress = {
      id: "progress-1", status: "AWAITING_PAYMENT", step: "PAYWALL", draftVersion: 4,
      businessDraft: {}, cardDraft: {},
    }
    const user = { id: "user-1", authUserId: "auth-1", businessId: "business-1", email: "test@invalid.dev", role: "admin", onboardingProgress: progress }
    const db = {
      user: { findUnique: vi.fn().mockResolvedValue(user) },
      onboardingProgress: { updateMany: vi.fn() },
    } as any

    await expect(advanceOnboarding(db, "auth-1", "complete_acquisition", 4)).rejects.toThrow(/todavía no está activo/i)
    await expect(advanceOnboarding(db, "auth-1", "complete_intro", 4)).rejects.toThrow(/todavía no está activo/i)
    await expect(saveDraft(db, "auth-1", { draftVersion: 4, card: { reward: "Nueva" } })).rejects.toThrow(/esperando la activación/i)
    expect(db.onboardingProgress.updateMany).not.toHaveBeenCalled()
  })
})

describe("business onboarding identity", () => {
  it("requires the owner name and saves it when completing the business step", async () => {
    const progress = { id: "progress-1", step: "BUSINESS", draftVersion: 0, firstCardId: null, businessDraft: { ownerName: "Alex García", name: "Café", categoryId: "category-1" }, cardDraft: {} }
    const user = { id: "user-1", authUserId: "auth-1", email: "test@invalid.dev", role: "admin", businessId: null, onboardingProgress: progress }
    const tx = { onboardingProgress: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) }, user: { update: vi.fn() } }
    const updated = { ...user, name: "Alex García", onboardingProgress: { ...progress, draftVersion: 1, step: "CARD" } }
    const db = { user: { findUnique: vi.fn().mockResolvedValueOnce(user).mockResolvedValue(updated) }, $transaction: vi.fn(async (fn: (transaction: any) => unknown) => fn(tx)) } as any

    await advanceOnboarding(db, "auth-1", "complete_business", 0)

    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: "user-1" }, data: { name: "Alex García" } })
    expect(tx.onboardingProgress.updateMany).toHaveBeenCalledWith({ where: { id: "progress-1", draftVersion: 0 }, data: { step: "CARD", draftVersion: { increment: 1 } } })
  })
})

// Cada POST del alta volvía a activar las categorías que se habían retirado.
describe("ensureCategories", () => {
  it("crea las que faltan sin reactivar las desactivadas", async () => {
    const createMany = vi.fn()
    await ensureCategories({ businessCategory: { createMany } } as never)
    expect(createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([{ name: "Otro" }]),
      skipDuplicates: true,
    })
  })
})

describe("quién y cuándo avanza el alta", () => {
  const progreso = (step: string) => ({ id: "progress-1", status: "IN_PROGRESS", step, draftVersion: 1, firstCardId: null, businessDraft: { ownerName: "Ana", name: "Café", categoryId: "category-1" }, cardDraft: { reward: "Café", stampsRequired: 10 } })
  const db = (user: object) => ({
    user: { findUnique: vi.fn().mockResolvedValue(user) },
    subscription: { findFirst: vi.fn().mockResolvedValue({ id: "sub-1" }) },
    onboardingProgress: { findFirst: vi.fn().mockResolvedValue(null), updateMany: vi.fn() },
    businessCategory: { findUnique: vi.fn().mockResolvedValue({ id: "category-1", isActive: true }) },
    $transaction: vi.fn(),
  }) as any

  // Un invitado ya tiene `businessId`: con `complete_card` renombraba el negocio
  // y creaba una tarjeta.
  it("no deja a un sellador avanzar ni editar el borrador", async () => {
    const base = db({ id: "user-2", authUserId: "auth-2", email: "s@invalid.dev", role: "sellador", businessId: "business-1", onboardingProgress: progreso("CARD") })
    await expect(advanceOnboarding(base, "auth-2", "complete_card", 1)).rejects.toThrow(ForbiddenError)
    await expect(saveDraft(base, "auth-2", { draftVersion: 1, business: { name: "X" } })).rejects.toThrow(ForbiddenError)
    expect(base.$transaction).not.toHaveBeenCalled()
    expect(base.onboardingProgress.updateMany).not.toHaveBeenCalled()
  })

  // `complete_acquisition` en INTRO llevaba al paywall sin negocio ni tarjeta.
  it.each([
    ["complete_acquisition", "INTRO"],
    ["skip_acquisition", "CARD"],
    ["complete_card", "BUSINESS"],
    ["complete_business", "INTRO"],
  ])("rechaza %s en el paso %s", async (accion, paso) => {
    const base = db({ id: "user-1", authUserId: "auth-1", email: "a@invalid.dev", role: "admin", businessId: null, onboardingProgress: progreso(paso) })
    await expect(advanceOnboarding(base, "auth-1", accion, 1)).rejects.toThrow(ConflictError)
    expect(base.onboardingProgress.updateMany).not.toHaveBeenCalled()
  })
})

describe("getOnboarding de un miembro invitado", () => {
  // Crear su progreso IN_PROGRESS con el negocio activo lo mandaba al alta en
  // cada inicio de sesión.
  it("crea su progreso como activo si el negocio tiene plan", async () => {
    const miembro = { id: "user-2", authUserId: "auth-2", businessId: "business-1", role: "sellador", onboardingProgress: null, business: { subscriptions: [{ status: "ACTIVE" }] } }
    const create = vi.fn()
    const db = { user: { findUnique: vi.fn().mockResolvedValueOnce(miembro).mockResolvedValue({ ...miembro, onboardingProgress: { status: "ACTIVE" } }) }, subscription: { findFirst: vi.fn().mockResolvedValue({ id: "sub-1" }) }, onboardingProgress: { create, findFirst: vi.fn().mockResolvedValue(null) } } as any
    await getOnboarding(db, "auth-2")
    expect(create).toHaveBeenCalledWith({ data: { userId: "user-2", businessId: "business-1", status: "ACTIVE", step: "PAYWALL" } })
  })

  it("deja el alta normal en curso", async () => {
    const nuevo = { id: "user-1", authUserId: "auth-1", businessId: null, role: "admin", onboardingProgress: null, business: null }
    const create = vi.fn()
    const db = { user: { findUnique: vi.fn().mockResolvedValueOnce(nuevo).mockResolvedValue({ ...nuevo, onboardingProgress: { status: "IN_PROGRESS" } }) }, onboardingProgress: { create } } as any
    await getOnboarding(db, "auth-1")
    expect(create).toHaveBeenCalledWith({ data: { userId: "user-1", businessId: undefined } })
  })
})
