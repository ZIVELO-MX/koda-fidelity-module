import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { randomUUID } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { ConflictError, NotFoundError, ValidationError } from "@/lib/api-utils"
import { activateManualSubscription, cancelClosure, configurePrimaryCard, createCustomerProfile, deactivateManualSubscription, executeDueClosure, getEntitlements, scheduleClosure, syncExpiredEntitlements, syncExpiredEntitlementsBatch } from "../account-lifecycle"
import { latestPlanChangeNotice } from "@/lib/plan-change-notice"
import { advanceOnboarding, ensureCategories, getOnboarding, saveDraft } from "../onboarding-service"

// El CI no tiene Core: aquí se prueba la base de Fidelity.
vi.mock("@/lib/core-auth", () => ({ closeCoreUser: vi.fn(), retireCoreFidelity: vi.fn() }))

const integration = describe.skipIf(process.env.CI !== "true")

integration("account lifecycle PostgreSQL integration", () => {
  afterEach(() => vi.unstubAllEnvs())

  let businessId = ""
  let userId = ""
  let profileId = ""
  const extraBusinessIds: string[] = []

  beforeEach(async () => {
    const business = await prisma.business.create({ data: { name: "Lifecycle Test", email: `lifecycle-${Date.now()}-${Math.random()}@test.invalid` } })
    const user = await prisma.user.create({ data: { name: "Lifecycle User", email: business.email, authUserId: randomUUID(), businessId: business.id } })
    businessId = business.id
    userId = user.id
    await prisma.onboardingProgress.create({ data: { userId, businessId } })
    await ensureCategories(prisma)
  })

  afterAll(async () => { await prisma.$disconnect() })
  afterEach(async () => {
    if (profileId) await prisma.customerProfile.delete({ where: { id: profileId } })
    await Promise.all(extraBusinessIds.splice(0).map((id) => prisma.business.delete({ where: { id } })))
    if (businessId) await prisma.business.delete({ where: { id: businessId } })
    businessId = ""
    userId = ""
    profileId = ""
  })

  it("rejects a stale draft and allows only one concurrent writer", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
    const input = { draftVersion: 0, business: { name: "Updated" } }
    const writes = await Promise.allSettled([saveDraft(prisma, user.authUserId!, input), saveDraft(prisma, user.authUserId!, input)])
    expect(writes.filter((result) => result.status === "fulfilled")).toHaveLength(1)
    expect(writes.find((result) => result.status === "rejected")?.reason).toBeInstanceOf(ConflictError)
  })

  it("does not give an unclaimed card profile to an account with the same email", async () => {
    const email = `signup-customer-${randomUUID()}@test.invalid`
    const profile = await prisma.customerProfile.create({ data: { emailNormalized: email, name: "QR customer" } })
    profileId = profile.id
    await expect(createCustomerProfile(prisma, { authUserId: randomUUID(), email: email.toUpperCase(), name: "Customer" })).rejects.toThrow("otra identidad")
    expect((await prisma.customerProfile.findUniqueOrThrow({ where: { id: profile.id } })).authUserId).toBeNull()
  })

  it.each([
    ["LITE", "activate_onboarding_lite", true],
    ["PRO", "activate_onboarding_pro", false],
  ])("publishes the first card with Pro access when the owner selects %s", async (plan, action, trial) => {
    const owner = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
    const firstCard = await prisma.loyaltyCard.create({
      data: { businessId, name: "Café", reward: "R1", status: "DRAFT", isActive: false, selectedFinishCode: "foil" },
    })
    await prisma.onboardingProgress.update({
      where: { userId },
      data: { firstCardId: firstCard.id, step: "PAYWALL", status: "IN_PROGRESS", selectedBillingInterval: "MONTHLY" },
    })
    const { onboardingProgress } = await getOnboarding(prisma, owner.authUserId!)
    const version = onboardingProgress!.draftVersion
    vi.stubEnv("FID_REQUIRE_MANUAL_ACTIVATION", "true")
    await expect(advanceOnboarding(prisma, owner.authUserId!, action, version)).rejects.toThrow(/activación manual/)
    vi.stubEnv("FID_REQUIRE_MANUAL_ACTIVATION", "")
    await expect(advanceOnboarding(prisma, owner.authUserId!, action, version)).resolves.toMatchObject({
      onboardingProgress: { status: "ACTIVE", firstCard: { status: "ACTIVE", effectiveFinishCode: "foil" } },
    })
    await expect(advanceOnboarding(prisma, owner.authUserId!, action, version)).rejects.toThrow(/ya está activo/)
    expect(await prisma.subscription.count({ where: { businessId } })).toBe(1)
    expect(await getEntitlements(prisma, businessId)).toMatchObject({
      plan: "PRO", trial, subscription: { plan, billingInterval: "MONTHLY", amountMinor: 0, liteCardId: firstCard.id },
    })
  })

  it("publishes a Pro-styled onboarding draft as Lite and records the design adjustment on first activation", async () => {
    const card = await prisma.loyaltyCard.create({
      data: { businessId, name: "Café", reward: "R1", status: "DRAFT", isActive: false, selectedFinishCode: "foil" },
    })
    await prisma.onboardingProgress.update({ where: { userId }, data: { firstCardId: card.id, status: "AWAITING_PAYMENT" } })

    const idempotencyKey = `first-lite:${businessId}`
    const input = { businessId, plan: "LITE", proAccessGranted: false, idempotencyKey } as const
    await activateManualSubscription(prisma, input)
    await activateManualSubscription(prisma, input)

    await expect(prisma.loyaltyCard.findUniqueOrThrow({ where: { id: card.id } })).resolves.toMatchObject({
      status: "ACTIVE", isLite: true, selectedFinishCode: "foil", effectiveFinishCode: null,
    })
    const events = await prisma.billingAuditEvent.findMany({ where: { businessId, idempotencyKey } })
    expect(events).toHaveLength(1)
    expect(latestPlanChangeNotice(events, "LITE")).toMatchObject({ from: null, to: "LITE", liteFallbackCardName: "Café" })

    await activateManualSubscription(prisma, { businessId, plan: "PRO", idempotencyKey: `upgrade:${businessId}` })
    await expect(prisma.loyaltyCard.findUniqueOrThrow({ where: { id: card.id } })).resolves.toMatchObject({
      status: "ACTIVE", isLite: false, effectiveFinishCode: "foil",
    })
  })

  it("stores, expires and audits the included Pro month exactly once", async () => {
    const card = await prisma.loyaltyCard.createManyAndReturn({ data: [
      { businessId, name: "One", reward: "R1", isActive: false, isLite: true, selectedFinishCode: "foil" },
      { businessId, name: "Two", reward: "R2", isActive: false, isLite: false },
    ] })
    const primary = card.find(({ name }) => name === "One")!
    await prisma.onboardingProgress.update({ where: { userId }, data: { firstCardId: primary.id } })
    const periodStart = new Date("2026-01-31T12:00:00.000Z")
    const trialEndsAt = new Date("2026-02-28T12:00:00.000Z")
    const trial = await activateManualSubscription(prisma, { businessId, plan: "LITE", billingInterval: "MONTHLY", periodStart })
    expect(trial.proTrialEndsAt).toEqual(trialEndsAt)
    expect(await getEntitlements(prisma, businessId, new Date("2026-02-28T11:59:59.999Z"))).toMatchObject({ plan: "PRO", trial: true })
    vi.stubEnv("AMPLIFY_ENVIRONMENT_NAME", "staging")
    expect(await syncExpiredEntitlements(prisma, businessId, trialEndsAt)).toMatchObject({ plan: "PRO", trial: true })
    expect(await syncExpiredEntitlementsBatch(prisma, trialEndsAt)).toBe(0)
    expect(await prisma.billingAuditEvent.count({ where: { idempotencyKey: `trial-expired:${trial.id}` } })).toBe(0)
    expect(await prisma.loyaltyCard.count({ where: { businessId, status: "ACTIVE" } })).toBe(2)

    vi.stubEnv("AMPLIFY_ENVIRONMENT_NAME", "production")
    expect(await getEntitlements(prisma, businessId, trialEndsAt)).toMatchObject({ plan: "LITE", trial: false })

    await syncExpiredEntitlements(prisma, businessId, trialEndsAt)
    await syncExpiredEntitlements(prisma, businessId, new Date("2026-03-01T00:00:00.000Z"))
    const expired = await prisma.subscription.findUniqueOrThrow({ where: { id: trial.id } })
    expect(expired.proAccessGranted).toBe(false)
    expect(await prisma.billingAuditEvent.count({ where: { idempotencyKey: `trial-expired:${trial.id}` } })).toBe(1)
    await expect(prisma.billingAuditEvent.findUniqueOrThrow({ where: { idempotencyKey: `trial-expired:${trial.id}` } })).resolves.toMatchObject({
      metadata: expect.objectContaining({ previousPlan: "PRO", effectivePlan: "LITE", liteFallbackCardName: "One" }),
    })
    expect(await prisma.loyaltyCard.count({ where: { businessId, status: "ACTIVE" } })).toBe(1)
    expect(await prisma.loyaltyCard.count({ where: { businessId, status: "LOCKED_BY_PLAN" } })).toBe(1)

    const email = `person-${businessId}@example.com`
    const profile = await createCustomerProfile(prisma, { email, name: "Person", authUserId: randomUUID() })
    profileId = profile.id
    await expect(createCustomerProfile(prisma, { email: email.toUpperCase(), name: "Other", authUserId: randomUUID() })).rejects.toBeInstanceOf(ConflictError)
    const closure = await scheduleClosure(prisma, businessId, new Date("2026-01-31T00:00:00.000Z"))
    expect(closure.scheduledFor.toISOString()).toBe("2026-03-02T00:00:00.000Z")
    await expect(prisma.loyaltyCard.findUniqueOrThrow({ where: { id: primary.id } })).resolves.toMatchObject({ status: "ACTIVE", selectedFinishCode: "foil", effectiveFinishCode: null })
  }, 15_000)

  it("conserva la fecha inicial al repetir la activación y no concede otra tras cambiar a Lite", async () => {
    const periodStart = new Date("2026-01-15T12:00:00Z")
    const first = await activateManualSubscription(prisma, { businessId, plan: "LITE", periodStart })
    const repeat = await activateManualSubscription(prisma, {
      businessId, plan: "LITE", periodStart: new Date("2026-03-01T12:00:00Z"),
    })
    expect(repeat.proAccessGranted).toBe(true)
    expect(repeat.proTrialEndsAt).toEqual(first.proTrialEndsAt)

    await activateManualSubscription(prisma, { businessId, plan: "LITE", action: "set_plan", idempotencyKey: randomUUID() })
    const afterChange = await activateManualSubscription(prisma, { businessId, plan: "LITE", idempotencyKey: randomUUID() })
    expect(afterChange).toMatchObject({ proAccessGranted: false, proTrialEndsAt: null })
  })

  it("programa una sola vez, aísla el cierre por negocio y permite cancelar dentro de la gracia", async () => {
    const observer = await prisma.business.create({
      data: { name: "Otro negocio", email: `closure-${randomUUID()}@test.invalid` },
    })
    extraBusinessIds.push(observer.id)
    const start = new Date("2026-01-01T00:00:00Z")
    const due = new Date("2026-01-15T00:00:00Z")
    const otherClosure = await prisma.accountClosure.create({
      data: { businessId: observer.id, scheduledFor: due },
    })
    // Con historial, el cierre anonimiza el ledger inmutable antes de borrar el negocio.
    const observerCard = await prisma.loyaltyCard.create({ data: { businessId: observer.id, name: "Historial", reward: "Café" } })
    const observerCustomer = await prisma.customer.create({ data: { cardId: observerCard.id, name: "Cliente" } })
    const observerLog = await prisma.stampLog.create({
      data: { businessId: observer.id, cardId: observerCard.id, customerId: observerCustomer.id, type: "stamp", balanceAfter: 1, stampsRequiredSnapshot: 10 },
    })

    const pending = await scheduleClosure(prisma, businessId, start)
    const repeated = await scheduleClosure(prisma, businessId, due)
    expect(repeated.id).toBe(pending.id)
    expect(repeated.scheduledFor).toEqual(new Date("2026-01-31T00:00:00Z"))

    expect(await executeDueClosure(prisma, businessId, due)).toBe(0)
    expect((await prisma.accountClosure.findUniqueOrThrow({ where: { id: otherClosure.id } })).status).toBe("SCHEDULED")
    await expect(cancelClosure(prisma, businessId, due)).resolves.toEqual({ count: 1 })
    expect((await prisma.accountClosure.findUniqueOrThrow({ where: { id: pending.id } })).status).toBe("CANCELED")

    try {
      expect(await executeDueClosure(prisma, observer.id, due)).toBe(1)
      extraBusinessIds.splice(extraBusinessIds.indexOf(observer.id), 1)
      expect(await prisma.business.findUnique({ where: { id: observer.id } })).toBeNull()
      await expect(prisma.stampLog.findUniqueOrThrow({ where: { id: observerLog.id } })).resolves.toMatchObject({
        businessId: null, cardId: null, customerId: null, cycleId: null, type: "stamp", balanceAfter: 1,
      })
      expect(await prisma.business.findUnique({ where: { id: businessId } })).not.toBeNull()
      expect(await executeDueClosure(prisma, observer.id, due)).toBe(0)
      expect(await prisma.accountClosureExecution.findUniqueOrThrow({ where: { closureId: otherClosure.id } })).toMatchObject({
        businessId: observer.id,
        status: "COMPLETED",
        attempts: 1,
      })
    } finally {
      await prisma.accountClosureExecution.deleteMany({ where: { closureId: otherClosure.id } })
      await prisma.stampLog.deleteMany({ where: { id: observerLog.id } })
    }
  })

  it("preserves the current billing period when applying a plan change", async () => {
    const periodStart = new Date("2026-10-01T00:00:00.000Z")
    const periodEnd = new Date("2027-10-01T00:00:00.000Z")
    await activateManualSubscription(prisma, {
      businessId, plan: "LITE", billingInterval: "ANNUAL", proAccessGranted: false,
      periodStart, periodEnd, idempotencyKey: randomUUID(),
    })

    const changeStartedAt = new Date()
    const changed = await activateManualSubscription(prisma, {
      businessId, plan: "PRO", billingInterval: "ANNUAL", action: "set_plan",
      periodStart, periodEnd, idempotencyKey: randomUUID(),
    })

    expect(changed.periodStart).toEqual(periodStart)
    expect(changed.periodEnd).toEqual(periodEnd)
    expect(changed.activatedAt.getTime()).toBeGreaterThanOrEqual(changeStartedAt.getTime())
    expect(changed.activatedAt.getTime()).toBeLessThanOrEqual(Date.now())
  })

  it("cancels active and past-due subscriptions, locks every non-archived card, and waits all members", async () => {
    const now = new Date()
    await activateManualSubscription(prisma, { businessId, plan: "PRO", idempotencyKey: randomUUID() })
    await prisma.subscription.create({
      data: {
        businessId,
        plan: "LITE",
        billingInterval: "MONTHLY",
        status: "PAST_DUE",
        amountMinor: 0,
        currency: "MXN",
        activatedAt: now,
        periodStart: now,
        periodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      },
    })
    const cards = await prisma.loyaltyCard.createManyAndReturn({ data: [
      { businessId, name: "Active", reward: "R1", status: "ACTIVE", isActive: true, isLite: true },
      { businessId, name: "Draft", reward: "R2", status: "DRAFT", isActive: false, isLite: true },
      { businessId, name: "Locked", reward: "R3", status: "LOCKED_BY_PLAN", isActive: false, isLite: false },
      { businessId, name: "Archived", reward: "R4", status: "ARCHIVED", isActive: false, isLite: false },
    ] })
    const secondUser = await prisma.user.create({
      data: { name: "Second member", email: `member-${randomUUID()}@test.invalid`, authUserId: randomUUID(), businessId },
    })
    await prisma.onboardingProgress.create({ data: { userId: secondUser.id, businessId } })

    const result = await deactivateManualSubscription(prisma, {
      businessId, summary: "Cuenta inactiva", operator: "Support", idempotencyKey: randomUUID(),
    })

    expect(result).toMatchObject({ alreadyApplied: false, canceledSubscriptions: 2, lockedCards: 3, affectedUsers: 2 })
    expect(await prisma.subscription.count({ where: { businessId, status: "CANCELED" } })).toBe(2)
    const storedCards = await prisma.loyaltyCard.findMany({ where: { businessId }, orderBy: { createdAt: "asc" } })
    const archivedCardId = cards.find(({ name }) => name === "Archived")?.id
    expect(archivedCardId).toBeDefined()
    for (const card of storedCards.filter(({ id }) => id !== archivedCardId)) {
      expect(card).toMatchObject({ status: "LOCKED_BY_PLAN", isActive: false, isLite: false, effectiveThemeId: null })
    }
    expect(storedCards.find(({ id }) => id === archivedCardId)).toMatchObject({ status: "ARCHIVED", isActive: false })
    expect(await prisma.onboardingProgress.findMany({ where: { businessId } })).toEqual(expect.arrayContaining([
      expect.objectContaining({ userId, step: "PAYWALL", status: "AWAITING_PAYMENT" }),
      expect.objectContaining({ userId: secondUser.id, step: "PAYWALL", status: "AWAITING_PAYMENT" }),
    ]))
  })

  it("does not repeat deactivation when the idempotency key is reused", async () => {
    await activateManualSubscription(prisma, { businessId, plan: "PRO", idempotencyKey: randomUUID() })
    await prisma.loyaltyCard.create({ data: { businessId, name: "Keep once", reward: "R1", status: "ACTIVE", isActive: true } })
    const idempotencyKey = randomUUID()
    const input = { businessId, summary: "Cuenta inactiva", operator: "Support", idempotencyKey }

    const first = await deactivateManualSubscription(prisma, input)
    const second = await deactivateManualSubscription(prisma, input)

    expect(first.alreadyApplied).toBe(false)
    expect(second).toMatchObject({ alreadyApplied: true, canceledSubscriptions: 0, lockedCards: 0, affectedUsers: 0 })
    expect(await prisma.billingAuditEvent.count({ where: { businessId, idempotencyKey } })).toBe(1)
    expect(await prisma.subscription.count({ where: { businessId, status: "CANCELED" } })).toBe(1)
    expect(await prisma.loyaltyCard.count({ where: { businessId, status: "LOCKED_BY_PLAN" } })).toBe(1)
  })

  it("rejects a deactivation key that already belongs to another business", async () => {
    const otherBusiness = await prisma.business.create({ data: { name: "Other business", email: `other-${randomUUID()}@test.invalid` } })
    extraBusinessIds.push(otherBusiness.id)
    const idempotencyKey = randomUUID()
    await prisma.billingAuditEvent.create({
      data: { businessId: otherBusiness.id, action: "deactivate_plan", operator: "Support", idempotencyKey },
    })

    await expect(deactivateManualSubscription(prisma, {
      businessId, summary: "Cuenta inactiva", operator: "Support", idempotencyKey,
    })).rejects.toBeInstanceOf(ConflictError)
    expect(await prisma.billingAuditEvent.count({ where: { businessId, idempotencyKey } })).toBe(0)
  })

  it("keeps a Pro theme selected while clearing the effective theme on Lite", async () => {
    const proTheme = await prisma.loyaltyTheme.findFirstOrThrow({ where: { plan: "PRO", isActive: true }, orderBy: { code: "asc" } })
    const cards = await prisma.loyaltyCard.createManyAndReturn({ data: [
      { businessId, name: "Existing Lite card", reward: "R0", isLite: true },
      { businessId, name: "Themed one", reward: "R1", selectedThemeId: proTheme.id, effectiveThemeId: proTheme.id, selectedFinishCode: "gradiente", effectiveFinishCode: "gradiente" },
      { businessId, name: "Themed two", reward: "R2" },
    ] })

    const firstProKey = randomUUID()
    await activateManualSubscription(prisma, { businessId, plan: "PRO", idempotencyKey: firstProKey })
    expect((await prisma.loyaltyCard.findFirstOrThrow({ where: { businessId, selectedThemeId: proTheme.id } })).effectiveThemeId).toBe(proTheme.id)
    await configurePrimaryCard(prisma, businessId, cards[2].id)

    const liteKey = randomUUID()
    const lite = await activateManualSubscription(prisma, { businessId, plan: "LITE", proAccessGranted: false, idempotencyKey: liteKey })
    await expect(prisma.billingAuditEvent.findUniqueOrThrow({ where: { idempotencyKey: liteKey } })).resolves.toMatchObject({
      metadata: expect.objectContaining({ previousPlan: "PRO", effectivePlan: "LITE" }),
    })
    const refreshed = await prisma.loyaltyCard.findMany({ where: { businessId }, orderBy: { createdAt: "asc" } })
    expect(lite.liteCardId).toBeTruthy()
    expect(refreshed.filter((card) => card.status === "ACTIVE")).toHaveLength(1)
    const downgraded = refreshed.find((card) => card.selectedThemeId === proTheme.id)
    expect(refreshed.find((card) => card.id === cards[2].id)).toMatchObject({ status: "ACTIVE", isActive: true, isLite: true, effectiveThemeId: null })
    expect(downgraded).toMatchObject({ status: "LOCKED_BY_PLAN", isActive: false, selectedThemeId: proTheme.id, effectiveThemeId: null, selectedFinishCode: "gradiente", effectiveFinishCode: null, brandColor: "#ff6b35" })
    expect(refreshed.filter((card) => card.status === "LOCKED_BY_PLAN")).toHaveLength(2)

    const restoredProKey = randomUUID()
    await activateManualSubscription(prisma, { businessId, plan: "PRO", idempotencyKey: restoredProKey })
    await expect(prisma.billingAuditEvent.findUniqueOrThrow({ where: { idempotencyKey: restoredProKey } })).resolves.toMatchObject({
      metadata: expect.objectContaining({ previousPlan: "LITE", effectivePlan: "PRO" }),
    })
    const upgraded = await prisma.loyaltyCard.findMany({ where: { businessId }, orderBy: { createdAt: "asc" } })
    const restored = upgraded.find((card) => card.id === cards[1].id)
    expect(restored).toMatchObject({ selectedThemeId: proTheme.id, effectiveThemeId: proTheme.id, effectiveFinishCode: "gradiente", status: "ACTIVE", isActive: true, isLite: false })
    expect(upgraded.every((card) => card.status === "ACTIVE" && card.isActive)).toBe(true)
    expect((await prisma.subscription.findFirstOrThrow({ where: { businessId, status: "ACTIVE" } })).liteCardId).toBe(cards[2].id)

    await configurePrimaryCard(prisma, businessId, cards[1].id)
    await activateManualSubscription(prisma, { businessId, plan: "LITE", proAccessGranted: false, idempotencyKey: randomUUID() })
    const litePrimaryProTheme = await prisma.loyaltyCard.findUniqueOrThrow({ where: { id: cards[1].id } })
    expect(litePrimaryProTheme).toMatchObject({ selectedThemeId: proTheme.id, effectiveThemeId: null, status: "ACTIVE", isActive: true, isLite: true })

    await activateManualSubscription(prisma, { businessId, plan: "PRO", idempotencyKey: randomUUID() })
    await expect(prisma.loyaltyCard.findUniqueOrThrow({ where: { id: cards[1].id } })).resolves.toMatchObject({ selectedThemeId: proTheme.id, effectiveThemeId: proTheme.id, status: "ACTIVE", isActive: true, isLite: false })
  })

  it("lets Lite manually choose a previously locked card without changing archived cards or drafts", async () => {
    const proTheme = await prisma.loyaltyTheme.findFirstOrThrow({ where: { plan: "PRO", isActive: true }, orderBy: { code: "asc" } })
    const now = new Date()
    const current = await prisma.loyaltyCard.create({ data: { businessId, name: "Current", reward: "R0", isActive: true, isLite: true, status: "ACTIVE" } })
    const legacyLocked = await prisma.loyaltyCard.create({ data: { businessId, name: "Legacy locked", reward: "R1", selectedThemeId: proTheme.id, isActive: false, isLite: false, status: "LOCKED_BY_PLAN" } })
    const archived = await prisma.loyaltyCard.create({ data: { businessId, name: "Archived", reward: "R2", isActive: false, isLite: false, status: "ARCHIVED" } })
    const draft = await prisma.loyaltyCard.create({ data: { businessId, name: "Draft", reward: "R3", isActive: false, isLite: false, status: "DRAFT" } })
    await prisma.subscription.create({
      data: { businessId, plan: "LITE", billingInterval: "MONTHLY", status: "ACTIVE", amountMinor: 0, currency: "MXN", activatedAt: now, periodStart: now, periodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000) },
    })

    await expect(configurePrimaryCard(prisma, businessId, archived.id)).rejects.toBeInstanceOf(ValidationError)
    await expect(configurePrimaryCard(prisma, businessId, draft.id)).rejects.toBeInstanceOf(ValidationError)
    await expect(configurePrimaryCard(prisma, businessId, randomUUID())).rejects.toBeInstanceOf(NotFoundError)
    const challenge = await configurePrimaryCard(prisma, businessId, legacyLocked.id).catch(error => error)
    expect(challenge).toMatchObject({ message: expect.stringContaining("Current"), confirmation: expect.any(String) })
    await expect(prisma.loyaltyCard.findUniqueOrThrow({ where: { id: current.id } })).resolves.toMatchObject({ status: "ACTIVE" })
    await configurePrimaryCard(prisma, businessId, legacyLocked.id, challenge.confirmation)

    await expect(prisma.subscription.findFirstOrThrow({ where: { businessId, status: "ACTIVE" } })).resolves.toMatchObject({ liteCardId: legacyLocked.id })
    await expect(prisma.loyaltyCard.findUniqueOrThrow({ where: { id: legacyLocked.id } })).resolves.toMatchObject({ status: "ACTIVE", isActive: true, isLite: true, selectedThemeId: proTheme.id, effectiveThemeId: null })
    await expect(prisma.loyaltyCard.findUniqueOrThrow({ where: { id: current.id } })).resolves.toMatchObject({ status: "LOCKED_BY_PLAN", isActive: false })
    await expect(prisma.loyaltyCard.findUniqueOrThrow({ where: { id: archived.id } })).resolves.toMatchObject({ status: "ARCHIVED", isActive: false })
    await expect(prisma.loyaltyCard.findUniqueOrThrow({ where: { id: draft.id } })).resolves.toMatchObject({ status: "DRAFT", isActive: false })
  })

  it("keeps the onboarding card unpublished until support activates the plan", async () => {
    const proTheme = await prisma.loyaltyTheme.findFirstOrThrow({ where: { plan: "PRO", isActive: true }, orderBy: { code: "asc" } })
    const draft = await prisma.loyaltyCard.create({ data: { businessId, name: "Onboarding", reward: "R1", selectedThemeId: proTheme.id, effectiveThemeId: proTheme.id, isActive: false, isLite: true, status: "DRAFT" } })
    await prisma.onboardingProgress.update({ where: { userId }, data: { firstCardId: draft.id } })
    expect(draft).toMatchObject({ status: "DRAFT", isActive: false, selectedThemeId: proTheme.id, effectiveThemeId: proTheme.id })

    await activateManualSubscription(prisma, { businessId, plan: "PRO", idempotencyKey: randomUUID() })

    await expect(prisma.loyaltyCard.findUniqueOrThrow({ where: { id: draft.id } })).resolves.toMatchObject({ status: "ACTIVE", isActive: true, selectedThemeId: proTheme.id, effectiveThemeId: proTheme.id })
    await expect(prisma.subscription.findFirstOrThrow({ where: { businessId, status: "ACTIVE" } })).resolves.toMatchObject({ liteCardId: draft.id })
    await expect(prisma.onboardingProgress.findFirstOrThrow({ where: { businessId } })).resolves.toMatchObject({ status: "ACTIVE", step: "PAYWALL" })
  })

  it("offers the card icon and Christmas patterns on Lite and reserves catalog patterns and finishes for Pro", async () => {
    expect(await prisma.loyaltyTheme.findMany({ where: { plan: "LITE", isActive: true }, select: { code: true }, orderBy: { code: "asc" } })).toEqual([{ code: "icono-tarjeta" }, { code: "navidad" }])
    expect(await prisma.loyaltyTheme.count({ where: { plan: "PRO", isActive: true } })).toBe(17)
  })

  it("creates resumable onboarding state with the exact persisted version", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } })
    const state = await getOnboarding(prisma, user.authUserId!)
    expect(state.onboardingProgress?.draftVersion).toBe(0)
    await saveDraft(prisma, user.authUserId!, { draftVersion: 0, card: { reward: "Coffee" } })
    expect((await getOnboarding(prisma, user.authUserId!)).onboardingProgress?.draftVersion).toBe(1)
  })
})
