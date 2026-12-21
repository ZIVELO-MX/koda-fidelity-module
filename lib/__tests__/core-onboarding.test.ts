import { describe, expect, it, vi } from "vitest"
import { linkCoreOnboarding } from "../core-onboarding"

const account = { id: "shared-subject", email: "Cliente@Example.com" }
const profile = { id: "shared-business", name: "Café de Menú", brandColor: "#001122", logoUrl: null }

function fixture() {
  const tx = {
    customerProfile: { findUnique: vi.fn().mockResolvedValue(null) },
    user: {
      findUnique: vi.fn().mockResolvedValue(null),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: "fidelity-user" }),
      update: vi.fn(),
    },
    business: { upsert: vi.fn().mockResolvedValue({ ...profile, subscriptions: [] }) },
    onboardingProgress: { upsert: vi.fn() },
  }
  const db = { $transaction: vi.fn((run: (client: typeof tx) => unknown) => run(tx)) }
  return { tx, db: db as unknown as Parameters<typeof linkCoreOnboarding>[0] }
}

describe("Fidelity onboarding with an authenticated Core business", () => {
  it("reuses the Core ID and brand, starts at the card and retains the existing login", async () => {
    const { db, tx } = fixture()
    await linkCoreOnboarding(db, account, profile)

    expect(tx.business.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: profile.id },
      create: { ...profile, email: "cliente@example.com" },
      update: {},
    }))
    expect(tx.user.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      authUserId: account.id, businessId: profile.id,
    }) })
    expect(tx.onboardingProgress.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({
        step: "CARD", businessId: profile.id, cardDraft: { brandColor: profile.brandColor },
      }),
    }))
  })

  it("reuses the identity and collects business details when Core has no profile", async () => {
    const { db, tx } = fixture()
    await linkCoreOnboarding(db, account, null)
    expect(tx.user.create).toHaveBeenCalledWith({ data: expect.objectContaining({ authUserId: account.id }) })
    expect(tx.business.upsert).not.toHaveBeenCalled()
    expect(tx.onboardingProgress.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: { userId: "fidelity-user", step: "BUSINESS" },
    }))
  })

  it("leaves a repeated link on its current onboarding step", async () => {
    const { db, tx } = fixture()
    tx.user.findUnique.mockResolvedValue({ role: "admin", businessId: profile.id })
    await linkCoreOnboarding(db, account, profile)
    expect(tx.onboardingProgress.upsert).not.toHaveBeenCalled()
  })

  it("rejects replacing the local account's business", async () => {
    const { db, tx } = fixture()
    tx.user.findUnique.mockResolvedValue({ role: "admin", businessId: "other-business" })
    await expect(linkCoreOnboarding(db, account, profile)).rejects.toThrow("ya tiene un alta")
    expect(tx.business.upsert).not.toHaveBeenCalled()
  })

  it("preserves an existing Fidelity customer's account", async () => {
    const { db, tx } = fixture()
    tx.customerProfile.findUnique.mockResolvedValue({ id: "fidelity-customer" })
    await expect(linkCoreOnboarding(db, account, profile)).rejects.toThrow("como cliente")
    expect(tx.user.create).not.toHaveBeenCalled()
  })
})
