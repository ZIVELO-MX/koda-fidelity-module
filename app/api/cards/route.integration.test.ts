import { afterAll, afterEach, describe, expect, it, vi } from "vitest"
import { prisma } from "@/lib/prisma"
import { executeLoyaltyOperation } from "@/lib/loyalty-engine"
import { activateManualSubscription } from "@/lib/account-lifecycle"

const { getBusinessFromSession, requireWritableBusinessPrincipal } = vi.hoisted(() => ({
  getBusinessFromSession: vi.fn(),
  requireWritableBusinessPrincipal: vi.fn(),
}))

vi.mock("@/lib/api-utils", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api-utils")>("@/lib/api-utils")),
  getBusinessFromSession,
  requireWritableBusinessPrincipal,
}))

import { GET as listCards, POST as createCard } from "./route"
import { DELETE as deleteCard, GET as getCard, PUT as updateCard } from "./[id]/route"

import { POST as restoreCard } from "./[id]/restore/route"

const integration = describe.skipIf(process.env.CI !== "true")

integration("Cards API CRUD contract", () => {
  const businessIds: string[] = []

  afterEach(async () => {
    await Promise.all(businessIds.splice(0).map((id) => prisma.business.delete({ where: { id } })))
    vi.clearAllMocks()
  })

  afterAll(async () => prisma.$disconnect())

  it("creates, reads, updates, and deletes a card", async () => {
    const suffix = crypto.randomUUID()
    const business = await prisma.business.create({
      data: { name: "Cards API CRUD", email: `cards-api-${suffix}@test.invalid` },
    })
    businessIds.push(business.id)
    await activateManualSubscription(prisma, {
      businessId: business.id,
      plan: "PRO",
      idempotencyKey: `cards-crud-fixture:${suffix}`,
    })

    const principal = {
      business,
      user: {
        id: `admin-${suffix}`,
        email: business.email,
        name: "Cards API test admin",
        role: "admin" as const,
        passwordSetupRequired: false,
      },
    }
    getBusinessFromSession.mockResolvedValue(principal)
    requireWritableBusinessPrincipal.mockResolvedValue(principal)

    const createdResponse = await createCard(new Request("http://localhost/api/cards", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Test card", reward: "Test reward" }),
    }) as never)
    expect(createdResponse.status).toBe(201)
    const createdBody = await createdResponse.json()
    const cardId = createdBody.card.id as string
    expect(createdBody.card).toMatchObject({ name: "Test card", reward: "Test reward" })

    const listResponse = await listCards(new Request("http://localhost/api/cards") as never)
    expect(listResponse.status).toBe(200)
    expect((await listResponse.json()).cards).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: cardId, name: "Test card", reward: "Test reward" }),
    ]))

    const itemParams = { params: Promise.resolve({ id: cardId }) }
    const readResponse = await getCard(new Request(`http://localhost/api/cards/${cardId}`) as never, itemParams)
    expect(readResponse.status).toBe(200)
    expect((await readResponse.json()).card).toMatchObject({ id: cardId, name: "Test card", reward: "Test reward" })

    const updateResponse = await updateCard(new Request(`http://localhost/api/cards/${cardId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Updated test card", reward: "Updated test reward" }),
    }) as never, itemParams)
    expect(updateResponse.status).toBe(200)
    expect((await updateResponse.json()).card).toMatchObject({ id: cardId, name: "Updated test card", reward: "Updated test reward" })
    await expect(prisma.loyaltyCard.findUnique({ where: { id: cardId } })).resolves.toMatchObject({
      name: "Updated test card",
      reward: "Updated test reward",
    })

    const deleteResponse = await deleteCard(new Request(`http://localhost/api/cards/${cardId}?permanent=true`, {
      method: "DELETE",
    }) as never, itemParams)
    expect(deleteResponse.status).toBe(200)
    expect(await deleteResponse.json()).toEqual({ success: true })
    await expect(prisma.loyaltyCard.findUnique({ where: { id: cardId } })).resolves.toBeNull()

    const missingResponse = await getCard(new Request(`http://localhost/api/cards/${cardId}`) as never, itemParams)
    expect(missingResponse.status).toBe(404)
  }, 30_000)

  // El historial es inmutable y sus llaves son ON DELETE SET NULL: el
  // disparador rechazaba ese UPDATE y la tarjeta con sellos no se podía borrar.
  it("deletes a card with history permanently and keeps its stamps without references", async () => {
    const suffix = crypto.randomUUID()
    const business = await prisma.business.create({ data: { name: "Delete with history", email: `cards-history-${suffix}@test.invalid` } })
    businessIds.push(business.id)
    await activateManualSubscription(prisma, { businessId: business.id, plan: "PRO", idempotencyKey: `cards-history-fixture:${suffix}` })
    requireWritableBusinessPrincipal.mockResolvedValue({ business, user: { role: "admin" } })
    const card = await prisma.loyaltyCard.create({ data: { businessId: business.id, name: "Con historial", reward: "Café", stampsRequired: 2 } })
    const customer = await prisma.customer.create({ data: { cardId: card.id, name: "Cliente" } })
    for (const type of ["stamp", "stamp", "redeem", "stamp"] as const) {
      await executeLoyaltyOperation(prisma, { businessId: business.id, customerId: customer.id, type, idempotencyKey: crypto.randomUUID() })
    }
    const logs = await prisma.stampLog.findMany({ where: { cardId: card.id }, select: { id: true } })
    expect(logs.length).toBeGreaterThanOrEqual(4)

    const response = await deleteCard(new Request(`http://localhost/api/cards/${card.id}?permanent=true`, { method: "DELETE" }) as never, {
      params: Promise.resolve({ id: card.id }),
    })

    expect(response.status).toBe(200)
    await expect(prisma.loyaltyCard.findUnique({ where: { id: card.id } })).resolves.toBeNull()
    await expect(prisma.customer.findUnique({ where: { id: customer.id } })).resolves.toBeNull()
    const kept = await prisma.stampLog.findMany({ where: { id: { in: logs.map((log) => log.id) } } })
    expect(kept).toHaveLength(logs.length)
    expect(kept.every((log) => log.businessId === business.id && !log.cardId && !log.customerId && !log.cycleId)).toBe(true)
    await expect(prisma.stampLog.update({ where: { id: kept[0].id }, data: { balanceAfter: 99 } })).rejects.toThrow("StampLog is immutable")
    await expect(prisma.stampLog.update({ where: { id: kept[0].id }, data: { businessId: null, balanceAfter: 99 } })).rejects.toThrow("StampLog is immutable")
  }, 30_000)

  it("keeps an earned surprise claim and its stamp log when PUT removes the surprise", async () => {
    const suffix = crypto.randomUUID()
    const business = await prisma.business.create({
      data: { name: "Preserve claims", email: `claims-${suffix}@test.invalid` },
    })
    businessIds.push(business.id)
    await activateManualSubscription(prisma, {
      businessId: business.id,
      plan: "PRO",
      idempotencyKey: `claims-fixture:${suffix}`,
    })
    const card = await prisma.loyaltyCard.create({
      data: {
        businessId: business.id,
        name: "Claim card",
        reward: "Coffee",
        stampsRequired: 5,
        milestoneRewards: { create: [{ stampNumber: 3, label: "Pan dulce", iconName: "cookie", probability: 100 }] },
      },
      include: { milestoneRewards: true },
    })
    const customer = await prisma.customer.create({ data: { name: "Claim customer", cardId: card.id } })
    const milestone = card.milestoneRewards[0]
    const claim = await prisma.customerMilestoneClaim.create({
      data: {
        customerId: customer.id,
        milestoneId: milestone.id,
        stampNumberSnapshot: milestone.stampNumber,
        cardId: card.id,
        label: milestone.label,
        iconName: milestone.iconName,
      },
    })
    const stampLog = await prisma.stampLog.create({
      data: {
        businessId: business.id,
        cardId: card.id,
        customerId: customer.id,
        type: "milestone",
        balanceAfter: milestone.stampNumber,
        stampsRequiredSnapshot: card.stampsRequired,
        metadata: { outcome: "awarded", milestoneClaimId: claim.id },
      },
    })
    const principal = {
      business,
      user: {
        id: `admin-${suffix}`,
        email: business.email,
        name: "Claims admin",
        role: "admin" as const,
        passwordSetupRequired: false,
      },
    }
    getBusinessFromSession.mockResolvedValue(principal)
    requireWritableBusinessPrincipal.mockResolvedValue(principal)

    const response = await updateCard(new Request(`http://localhost/api/cards/${card.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ milestoneRewards: [] }),
    }) as never, { params: Promise.resolve({ id: card.id }) })

    expect(response.status).toBe(200)
    expect(await prisma.milestoneReward.findUnique({ where: { id: milestone.id } })).toBeNull()
    await expect(prisma.customerMilestoneClaim.findUnique({ where: { id: claim.id } })).resolves.toMatchObject({
      id: claim.id,
      milestoneId: null,
      stampNumberSnapshot: 3,
      label: "Pan dulce",
      iconName: "cookie",
    })
    await expect(prisma.stampLog.findUnique({ where: { id: stampLog.id } })).resolves.toMatchObject({
      metadata: { outcome: "awarded", milestoneClaimId: claim.id },
    })
  }, 30_000)

  // Cada UPDATE chocaba con la fila que todavía ocupaba ese número y el
  // índice único (cardId, stampNumber) respondía P2002 como 500.
  it("swaps two milestones' stamp numbers", async () => {
    const suffix = crypto.randomUUID()
    const business = await prisma.business.create({
      data: { name: "Cards API swap", email: `cards-swap-${suffix}@test.invalid` },
    })
    businessIds.push(business.id)
    await activateManualSubscription(prisma, { businessId: business.id, plan: "PRO", idempotencyKey: `cards-swap-fixture:${suffix}` })
    const principal = {
      business,
      user: { id: `admin-${suffix}`, email: business.email, name: "Swap admin", role: "admin" as const, passwordSetupRequired: false },
    }
    getBusinessFromSession.mockResolvedValue(principal)
    requireWritableBusinessPrincipal.mockResolvedValue(principal)

    const created = await (await createCard(new Request("http://localhost/api/cards", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Swap", reward: "Café", milestoneRewards: [
        { stampNumber: 3, label: "Pan", probability: 100 },
        { stampNumber: 5, label: "Galleta", probability: 100 },
      ] }),
    }) as never)).json()
    const [pan, galleta] = created.milestoneRewards as Array<{ id: string; label: string }>

    const response = await updateCard(new Request(`http://localhost/api/cards/${created.card.id}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ milestoneRewards: [
        { id: pan.id, stampNumber: 5, label: "Pan", probability: 100 },
        { id: galleta.id, stampNumber: 3, label: "Galleta", probability: 100 },
      ] }),
    }) as never, { params: Promise.resolve({ id: created.card.id }) })

    expect(response.status).toBe(200)
    await expect(prisma.milestoneReward.findMany({ where: { cardId: created.card.id }, orderBy: { stampNumber: "asc" }, select: { label: true, stampNumber: true } }))
      .resolves.toEqual([{ label: "Galleta", stampNumber: 3 }, { label: "Pan", stampNumber: 5 }])
  }, 30_000)

  it("requires confirmation before changing open cycles and recalculates redeem eligibility", async () => {
    const suffix = crypto.randomUUID()
    const business = await prisma.business.create({ data: { name: "Cycle rules", email: `cycles-${suffix}@test.invalid` } })
    businessIds.push(business.id)
    await activateManualSubscription(prisma, { businessId: business.id, plan: "PRO" })
    requireWritableBusinessPrincipal.mockResolvedValue({ business, user: { role: "admin" } })
    const card = await prisma.loyaltyCard.create({ data: {
      businessId: business.id, name: "Club", reward: "Café", stampsRequired: 2,
      milestoneRewards: { create: { stampNumber: 1, label: "Sorpresa", probability: 100 } },
    } })
    const customer = await prisma.customer.create({ data: { cardId: card.id, name: "Cliente" } })
    const operate = (type: "stamp" | "redeem") => executeLoyaltyOperation(prisma, {
      businessId: business.id, customerId: customer.id, type, idempotencyKey: crypto.randomUUID(),
    })
    await operate("stamp")
    await operate("stamp")
    const firstRedemption = await operate("redeem")
    await operate("stamp")
    const open = await operate("stamp")
    const openId = open.cycleId
    const historicalId = firstRedemption.cycleId
    if (!openId || !historicalId) throw new Error("Se esperaban ciclos de prueba")
    const prior = await prisma.loyaltyCycle.findUniqueOrThrow({ where: { id: openId } })
    const historical = await prisma.loyaltyCycle.findUniqueOrThrow({ where: { id: historicalId } })
    const params = { params: Promise.resolve({ id: card.id }) }
    const update = (stampsRequired: number, reward: string, confirmation?: string) => updateCard(new Request("http://localhost/api/cards/item", {
      method: "PUT",
      headers: confirmation ? { "X-Confirm-Card-Change": confirmation } : undefined,
      body: JSON.stringify({ stampsRequired, reward }),
    }) as never, params)

    const challenge = await update(3, "Té")
    expect(challenge.status).toBe(409)
    const { confirmation } = await challenge.json()
    await expect(prisma.loyaltyCard.findUniqueOrThrow({ where: { id: card.id } })).resolves.toMatchObject({ stampsRequired: 2, reward: "Café" })
    await expect(prisma.loyaltyCycle.findUniqueOrThrow({ where: { id: openId } })).resolves.toMatchObject({ configurationId: prior.configurationId })
    expect((await update(3, "Té", confirmation)).status).toBe(200)
    await expect(operate("redeem")).rejects.toThrow("Falta 1 sello para poder canjear.")
    await expect(prisma.loyaltyCycle.findUniqueOrThrow({ where: { id: openId } })).resolves.toMatchObject({ balance: 2, completedAt: null })

    const lower = await update(1, "Pan")
    expect(lower.status).toBe(409)
    expect((await update(1, "Pan", (await lower.json()).confirmation)).status).toBe(200)
    const current = await prisma.loyaltyCycle.findUniqueOrThrow({ where: { id: openId } })
    expect(current).toMatchObject({ balance: 2, completedAt: expect.any(Date) })
    await expect(operate("redeem")).resolves.toMatchObject({ message: expect.stringContaining("Pan") })
    await expect(prisma.loyaltyCycle.findUniqueOrThrow({ where: { id: historicalId } })).resolves.toEqual(historical)
    expect(await prisma.customerMilestoneClaim.count({ where: { customerId: customer.id } })).toBe(2)
  })

  it("keeps the published Lite card until an edit or restore replacement is confirmed", async () => {
    const suffix = crypto.randomUUID()
    const business = await prisma.business.create({ data: { name: "Primary rules", email: `primary-${suffix}@test.invalid` } })
    businessIds.push(business.id)
    const [current, locked, archived] = await prisma.loyaltyCard.createManyAndReturn({ data: [
      { businessId: business.id, name: "Actual", reward: "Café", isLite: true },
      { businessId: business.id, name: "Bloqueada", reward: "Café", status: "LOCKED_BY_PLAN", isActive: false },
      { businessId: business.id, name: "Archivada", reward: "Café", status: "ARCHIVED", isActive: false },
    ] })
    const subscription = await activateManualSubscription(prisma, { businessId: business.id, plan: "LITE", proAccessGranted: false })
    requireWritableBusinessPrincipal.mockResolvedValue({ business, user: { role: "admin" } })
    const edit = (confirmation?: string) => updateCard(new Request("http://localhost/api/cards/item", {
      method: "PUT",
      headers: confirmation ? { "X-Confirm-Card-Change": confirmation } : undefined,
      body: JSON.stringify({ isPrimary: true }),
    }) as never, { params: Promise.resolve({ id: locked.id }) })
    const editChallenge = await edit()
    expect(editChallenge.status).toBe(409)
    expect(await prisma.loyaltyCard.findUniqueOrThrow({ where: { id: current.id } })).toMatchObject({ status: "ACTIVE" })
    expect((await edit((await editChallenge.json()).confirmation)).status).toBe(200)
    expect(await prisma.loyaltyCard.findUniqueOrThrow({ where: { id: current.id } })).toMatchObject({ status: "LOCKED_BY_PLAN" })

    // Una preferencia antigua por la tarjeta archivada provocaba un reemplazo al restaurarla.
    await prisma.subscription.update({ where: { id: subscription.id }, data: { liteCardId: archived.id } })
    const restore = (confirmation?: string) => restoreCard(new Request("http://localhost/api/cards/item/restore", {
      method: "POST",
      headers: confirmation ? { "X-Confirm-Card-Change": confirmation } : undefined,
    }) as never, { params: Promise.resolve({ id: archived.id }) })
    const restoreChallenge = await restore()
    expect(restoreChallenge.status).toBe(409)
    expect(await prisma.loyaltyCard.findUniqueOrThrow({ where: { id: archived.id } })).toMatchObject({ status: "ARCHIVED" })
    expect(await prisma.loyaltyCard.findUniqueOrThrow({ where: { id: locked.id } })).toMatchObject({ status: "ACTIVE" })
    expect((await restore((await restoreChallenge.json()).confirmation)).status).toBe(200)
    expect(await prisma.loyaltyCard.findUniqueOrThrow({ where: { id: archived.id } })).toMatchObject({ status: "ACTIVE" })
    expect(await prisma.loyaltyCard.findUniqueOrThrow({ where: { id: locked.id } })).toMatchObject({ status: "LOCKED_BY_PLAN" })
  })

})
