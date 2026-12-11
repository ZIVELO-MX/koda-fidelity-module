import { withSerializableRetry } from "@/lib/serializable-retry"
import { Prisma, PrismaClient, Subscription, SubscriptionPlan } from "@prisma/client"
import { AccountReadOnlyError, ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/api-utils"
import { primaryReplacement, requireCardChangeConfirmation } from "@/lib/card-change-confirmation"
import { isAutomaticProExpiryEnabled } from "@/lib/config"
import { createAdminClient } from "@/lib/supabase-admin"
import { avatarBucket, removeAvatar } from "@/lib/avatar-storage"
import { amplifyAuthAdmin } from "@/lib/amplify-auth"
import { isAmplifyDemo, isAmplifyDeployment } from "@/lib/config"

type QueryDb = PrismaClient | Prisma.TransactionClient

type ManualSubscriptionInput = {
  businessId: string
  plan?: "LITE" | "PRO"
  billingInterval?: "MONTHLY" | "ANNUAL"
  amountMinor?: number
  externalReference?: string
  periodStart?: Date
  periodEnd?: Date
  operator?: string
  idempotencyKey?: string
  action?: string
  proAccessGranted?: boolean
  proTrialEndsAt?: Date | null
  summary?: string
}

export function normalizeProfileEmail(email: string) { return email.trim().toLowerCase() }

export function addCalendarMonths(date: Date, months: number) {
  const result = new Date(date)
  const day = result.getDate()
  result.setDate(1)
  result.setMonth(result.getMonth() + months)
  result.setDate(Math.min(day, new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()))
  return result
}

export function addGraceDays(date: Date, days = 30) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000)
}

export function periodForInterval(start: Date, interval: "MONTHLY" | "ANNUAL") { return addCalendarMonths(start, interval === "ANNUAL" ? 12 : 1) }

export async function activateManualSubscription(db: QueryDb, input: ManualSubscriptionInput) {
  // Sin `plan`, renovar caía en LITE mensual y bajaba a un negocio Pro anual.
  const vigente = input.action === "renew" && (!input.plan || !input.billingInterval)
    ? await db.subscription.findFirst({ where: { businessId: input.businessId, status: "ACTIVE" }, orderBy: { createdAt: "desc" } })
    : null
  const plan = input.plan ?? vigente?.plan ?? "LITE"
  const billingInterval = input.billingInterval ?? vigente?.billingInterval ?? "MONTHLY"
  const periodStart = input.periodStart ?? new Date()
  const periodEnd = input.periodEnd ?? periodForInterval(periodStart, billingInterval)
  const action = input.action ?? "activate"
  const activatedAt = action === "set_plan" ? new Date() : periodStart
  if (periodEnd <= periodStart) throw new ValidationError("El periodo debe terminar después de iniciar")
  if (!await db.business.findUnique({ where: { id: input.businessId }, select: { id: true } })) throw new NotFoundError("Negocio no encontrado")
  // Los scripts de facturación llaman aquí directo, sin la guarda de la API, y
  // reactivaban un negocio con el cierre programado.
  await assertBusinessWritable(db, input.businessId)
  const idempotencyKey = input.idempotencyKey ?? `manual:${input.businessId}:${periodStart.toISOString()}`
  const previous = await db.billingAuditEvent.findUnique({ where: { idempotencyKey }, select: { businessId: true } })
  if (previous) {
    // Una clave de otro negocio respondía como si se hubiera activado este.
    if (previous.businessId !== input.businessId) throw new ConflictError("La clave de operación ya pertenece a otro negocio")
    return db.subscription.findFirstOrThrow({ where: { businessId: input.businessId, status: "ACTIVE" }, orderBy: { createdAt: "desc" } })
  }
  const activate = async (tx: Prisma.TransactionClient) => {
    const previousSubscription = await tx.subscription.findFirst({
      where: { businessId: input.businessId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
    })
    const onboardingProgress = await tx.onboardingProgress.findFirst({
      where: { businessId: input.businessId, firstCardId: { not: null } },
      select: { firstCardId: true },
      orderBy: { createdAt: "asc" },
    })
    // Cancelar, past_due o INACTIVO dejan la suscripción con su `liteCardId`: al
    // reactivar se conserva la principal elegida, no la tarjeta del alta.
    const lastSubscription = previousSubscription ? null : await tx.subscription.findFirst({
      where: { businessId: input.businessId },
      orderBy: { createdAt: "desc" },
      select: { liteCardId: true },
    })
    const firstActivation = action === "activate" && !previousSubscription && !lastSubscription
    const existingTrial = action === "activate" && previousSubscription?.plan === "LITE" &&
      previousSubscription.proAccessGranted ? previousSubscription.proTrialEndsAt : null
    const proAccessGranted = plan === "PRO" || (input.proAccessGranted ?? (firstActivation || Boolean(existingTrial)))
    const proTrialEndsAt = plan === "LITE" && proAccessGranted
      ? input.proTrialEndsAt ?? existingTrial ?? addCalendarMonths(periodStart, 1)
      : null
    if (proTrialEndsAt && proTrialEndsAt <= periodStart && proTrialEndsAt !== existingTrial) {
      throw new ValidationError("El trial Pro debe terminar después de iniciar")
    }
    if (input.proTrialEndsAt && !proAccessGranted) throw new ValidationError("El trial Pro requiere acceso Pro")
    const preferredCardId = previousSubscription
      ? previousSubscription.liteCardId
      : lastSubscription?.liteCardId ?? onboardingProgress?.firstCardId ?? null
    await tx.subscription.updateMany({ where: { businessId: input.businessId, status: "ACTIVE" }, data: { status: "CANCELED" } })
    const subscription = await tx.subscription.create({ data: { businessId: input.businessId, plan, billingInterval, amountMinor: input.amountMinor ?? 0, currency: "MXN", activatedAt, periodStart, periodEnd, externalReference: input.externalReference, proAccessGranted, proTrialEndsAt, liteCardId: preferredCardId } })
    const effective = resolveEffectiveEntitlements(subscription, activatedAt)
    const previousPlan = previousSubscription ? resolveEffectiveEntitlements(previousSubscription, activatedAt).plan : null
    const entitledCards = await applyEntitlements(tx, input.businessId, effective.plan, {
      preferProTheme: previousPlan === "PRO" && effective.plan === "LITE",
      preferredCardId,
      preserveDrafts: previousPlan === "PRO" && effective.plan === "LITE",
    })
    const primaryCard = entitledCards[0]
    const updatedSubscription = await tx.subscription.update({ where: { id: subscription.id }, data: { liteCardId: effective.plan === "LITE" ? (entitledCards[0]?.id ?? null) : preferredCardId } })
    await tx.onboardingProgress.updateMany({ where: { businessId: input.businessId }, data: { status: "ACTIVE", step: "PAYWALL" } })
    await tx.billingAuditEvent.create({ data: { businessId: input.businessId, action, operator: input.operator ?? "internal", idempotencyKey, externalReference: input.externalReference, metadata: { plan, previousPlan, effectivePlan: effective.plan, ...(primaryCard?.liteDesignFallback && { liteFallbackCardName: primaryCard.name }), billingInterval, amountMinor: input.amountMinor ?? 0, proTrialEndsAt: proTrialEndsAt?.toISOString() ?? null, summary: input.summary?.trim() || null } } })
    return updatedSubscription
  }
  return "$transaction" in db
    ? withSerializableRetry(() => db.$transaction(activate, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 }))
    : activate(db)
}

export async function deactivateManualSubscription(db: PrismaClient, input: {
  businessId: string
  summary: string
  operator: string
  idempotencyKey: string
}) {
  const summary = input.summary.trim()
  const operator = input.operator.trim()
  if (!summary) throw new ValidationError("Escribe el resumen del cambio")
  if (!operator) throw new ValidationError("Identifica al operador")
  if (!await db.business.findUnique({ where: { id: input.businessId }, select: { id: true } })) {
    throw new NotFoundError("Negocio no encontrado")
  }

  const existingAudit = await db.billingAuditEvent.findUnique({ where: { idempotencyKey: input.idempotencyKey }, select: { businessId: true } })
  if (existingAudit) {
    if (existingAudit.businessId !== input.businessId) throw new ConflictError("La clave de operación ya pertenece a otro negocio")
    return { businessId: input.businessId, alreadyApplied: true, canceledSubscriptions: 0, lockedCards: 0, affectedUsers: 0 }
  }

  return db.$transaction(async (tx) => {
    const users = await tx.user.findMany({ where: { businessId: input.businessId }, select: { id: true } })
    const canceled = await tx.subscription.updateMany({
      where: { businessId: input.businessId, status: { in: ["ACTIVE", "PAST_DUE"] } },
      data: { status: "CANCELED" },
    })
    const locked = await tx.loyaltyCard.updateMany({
      where: { businessId: input.businessId, status: { not: "ARCHIVED" } },
      data: { isActive: false, isLite: false, status: "LOCKED_BY_PLAN", effectiveThemeId: null, effectiveFinishCode: null },
    })
    if (users.length) {
      await tx.onboardingProgress.updateMany({
        where: { userId: { in: users.map(({ id }) => id) } },
        data: { businessId: input.businessId, step: "PAYWALL", status: "AWAITING_PAYMENT" },
      })
      await tx.onboardingProgress.createMany({
        data: users.map(({ id }) => ({ userId: id, businessId: input.businessId, step: "PAYWALL" as const, status: "AWAITING_PAYMENT" as const })),
        skipDuplicates: true,
      })
    }
    await tx.onboardingProgress.updateMany({
      where: { businessId: input.businessId },
      data: { step: "PAYWALL", status: "AWAITING_PAYMENT" },
    })
    await tx.billingAuditEvent.create({
      data: {
        businessId: input.businessId,
        action: "deactivate_plan",
        operator,
        idempotencyKey: input.idempotencyKey,
        metadata: { summary, canceledSubscriptions: canceled.count, lockedCards: locked.count, affectedUsers: users.length },
      },
    })
    return { businessId: input.businessId, alreadyApplied: false, canceledSubscriptions: canceled.count, lockedCards: locked.count, affectedUsers: users.length }
  })
}

type EntitlementOptions = { preferProTheme?: boolean; preferredCardId?: string | null; preserveDrafts?: boolean }

export function resolveNewCardPrimarySelection(
  plan: SubscriptionPlan,
  currentPrimaryCardId: string | null,
  requestedPrimary: boolean | undefined,
) {
  const isPrimary = plan === SubscriptionPlan.LITE && !currentPrimaryCardId
    ? true
    : requestedPrimary ?? !currentPrimaryCardId
  return { isPrimary, status: plan === SubscriptionPlan.LITE && !isPrimary ? "LOCKED_BY_PLAN" as const : "ACTIVE" as const }
}

export async function applyEntitlements(db: PrismaClient | Prisma.TransactionClient, businessId: string, plan: SubscriptionPlan, options: EntitlementOptions = {}) {
  const cards = await db.loyaltyCard.findMany({ where: { businessId }, orderBy: { createdAt: "asc" } })
  if (plan === "PRO") {
    for (const card of cards.filter((candidate) => candidate.status !== "ARCHIVED")) {
      await db.loyaltyCard.update({ where: { id: card.id }, data: { isActive: true, isLite: false, status: "ACTIVE", effectiveThemeId: card.selectedThemeId, effectiveFinishCode: card.selectedFinishCode } })
    }
    return cards.filter((candidate) => candidate.status !== "ARCHIVED").map((card) => ({ ...card, liteDesignFallback: false }))
  }
  const proThemeIds = options.preferProTheme
    ? new Set((await db.loyaltyTheme.findMany({ where: { plan: "PRO" }, select: { id: true } })).map(({ id }) => id))
    : null
  const managedCards = cards.filter((card) => card.status !== "ARCHIVED" && !(options.preserveDrafts && card.status === "DRAFT"))
  const candidates = managedCards
  const keep = candidates.find((card) => card.id === options.preferredCardId)
    ?? (options.preferProTheme ? candidates.find((card) => card.selectedFinishCode || (card.selectedThemeId && proThemeIds?.has(card.selectedThemeId))) : undefined)
    ?? candidates.find((card) => card.isLite)
    ?? candidates[0]
  if (!keep) return []
  let liteDesignFallback = false
  for (const card of managedCards) {
    const effectiveThemeId = card.selectedThemeId
      ? (await db.loyaltyTheme.findUnique({ where: { id: card.selectedThemeId }, select: { plan: true } }))?.plan === "PRO"
        ? null
        : card.selectedThemeId
      : null
    if (card.id === keep.id) {
      const previousFinish = card.status === "DRAFT" ? card.selectedFinishCode : card.effectiveFinishCode
      const previousTheme = card.status === "DRAFT" ? card.selectedThemeId : card.effectiveThemeId
      liteDesignFallback = Boolean(previousFinish || (previousTheme && previousTheme !== effectiveThemeId))
      await db.loyaltyCard.update({ where: { id: card.id }, data: { isActive: true, isLite: true, status: "ACTIVE", effectiveThemeId, effectiveFinishCode: null } })
    } else {
      await db.loyaltyCard.update({ where: { id: card.id }, data: { isActive: false, isLite: false, status: "LOCKED_BY_PLAN", effectiveThemeId, effectiveFinishCode: null } })
    }
  }
  return [{ ...keep, liteDesignFallback }]
}

export async function configurePrimaryCard(db: PrismaClient, businessId: string, cardId: string, confirmation?: string | null) {
  return withSerializableRetry(() => db.$transaction(async (tx) => {
    const subscription = await tx.subscription.findFirst({
      where: { businessId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
    })
    if (!subscription) throw new ForbiddenError("La cuenta necesita un plan activo para configurar su tarjeta principal")

    const card = await tx.loyaltyCard.findUnique({ where: { id: cardId } })
    if (!card || card.businessId !== businessId) throw new NotFoundError("Tarjeta no encontrada")
    if (card.status !== "ACTIVE" && card.status !== "LOCKED_BY_PLAN") {
      throw new ValidationError("Solo puedes elegir una tarjeta publicada y no archivada")
    }

    const plan = resolveEffectiveEntitlements(subscription).plan
    if (plan === SubscriptionPlan.LITE) {
      const current = await resolvePrimaryCard(tx, businessId, null, plan)
      requireCardChangeConfirmation(confirmation, primaryReplacement(current, card.id))
    }
    await tx.subscription.update({ where: { id: subscription.id }, data: { liteCardId: card.id } })

    if (plan === SubscriptionPlan.LITE) {
      await applyEntitlements(tx, businessId, plan, { preferredCardId: card.id, preserveDrafts: true })
    } else if (card.status === "LOCKED_BY_PLAN") {
      await tx.loyaltyCard.update({
        where: { id: card.id },
        data: { isActive: true, isLite: false, status: "ACTIVE", effectiveThemeId: card.selectedThemeId, effectiveFinishCode: card.selectedFinishCode },
      })
    }

    return { cardId: card.id, plan }
  }, { isolationLevel: "Serializable" }))
}

export async function resolvePrimaryCard(
  db: QueryDb,
  businessId: string,
  preferredCardId: string | null | undefined,
  plan: SubscriptionPlan,
) {
  const preferredCard = preferredCardId
    ? await db.loyaltyCard.findFirst({
        where: { id: preferredCardId, businessId, status: { in: ["ACTIVE", "LOCKED_BY_PLAN"] } },
        select: { id: true, name: true },
      })
    : null
  if (preferredCard || plan !== SubscriptionPlan.LITE) return preferredCard

  return db.loyaltyCard.findFirst({
    where: { businessId, status: "ACTIVE", isActive: true },
    select: { id: true, name: true },
    orderBy: { createdAt: "asc" },
  })
}

export async function persistPrimaryCardPreference(
  db: Prisma.TransactionClient,
  input: {
    businessId: string
    subscription: Pick<Subscription, "id" | "liteCardId">
    cardId: string
    plan: SubscriptionPlan
    isPrimary: boolean
  },
) {
  if (!input.isPrimary) {
    if (input.plan === SubscriptionPlan.LITE) {
      const currentPrimary = await resolvePrimaryCard(db, input.businessId, input.subscription.liteCardId, input.plan)
      if (currentPrimary?.id === input.cardId) {
        throw new ValidationError("Lite necesita una tarjeta principal. Elige otra antes de cambiar esta selección")
      }
      return []
    }
    if (input.subscription.liteCardId === input.cardId) {
      await db.subscription.update({ where: { id: input.subscription.id }, data: { liteCardId: null } })
    }
    return []
  }

  await db.subscription.update({ where: { id: input.subscription.id }, data: { liteCardId: input.cardId } })
  if (input.plan === SubscriptionPlan.LITE) {
    return applyEntitlements(db, input.businessId, input.plan, {
      preferredCardId: input.cardId,
      preserveDrafts: true,
    })
  }
  return []
}

export function resolveEffectiveEntitlements(subscription: Pick<Subscription, "plan" | "proAccessGranted" | "proTrialEndsAt"> | null, now = new Date()) {
  if (!subscription) return { plan: SubscriptionPlan.LITE, trial: false }
  const trial = subscription.plan === SubscriptionPlan.LITE
    && subscription.proAccessGranted
    && (!isAutomaticProExpiryEnabled() || Boolean(subscription.proTrialEndsAt && subscription.proTrialEndsAt > now))
  return {
    plan: subscription.plan === SubscriptionPlan.PRO || trial ? SubscriptionPlan.PRO : SubscriptionPlan.LITE,
    trial,
  }
}

export async function getEntitlements(db: QueryDb, businessId: string, now = new Date()) {
  const subscription = await db.subscription.findFirst({ where: { businessId, status: "ACTIVE" }, orderBy: { createdAt: "desc" } })
  const effective = resolveEffectiveEntitlements(subscription, now)
  return { ...effective, billingInterval: subscription?.billingInterval ?? null, subscription }
}

export async function syncExpiredEntitlements(db: PrismaClient, businessId: string, now = new Date()) {
  const entitlements = await getEntitlements(db, businessId, now)
  if (!isAutomaticProExpiryEnabled()) return entitlements

  const subscription = entitlements.subscription
  const expiredTrial = subscription?.plan === SubscriptionPlan.LITE
    && subscription.proAccessGranted
    && (!subscription.proTrialEndsAt || subscription.proTrialEndsAt <= now)
  if (!subscription || !expiredTrial) return entitlements

  return db.$transaction(async (tx) => {
    const claimed = await tx.subscription.updateMany({
      where: {
        id: subscription.id,
        status: "ACTIVE",
        plan: SubscriptionPlan.LITE,
        proAccessGranted: true,
        OR: [{ proTrialEndsAt: { lte: now } }, { proTrialEndsAt: null }],
      },
      data: { proAccessGranted: false },
    })
    if (claimed.count !== 1) return getEntitlements(tx, businessId, now)

    const entitledCards = await applyEntitlements(tx, businessId, SubscriptionPlan.LITE, { preferProTheme: true, preferredCardId: subscription.liteCardId, preserveDrafts: true })
    const updatedSubscription = await tx.subscription.update({
      where: { id: subscription.id },
      data: { liteCardId: entitledCards[0]?.id ?? null },
    })
    const primaryCard = entitledCards[0]
    await tx.billingAuditEvent.upsert({
      where: { idempotencyKey: `trial-expired:${subscription.id}` },
      create: {
        businessId,
        action: "expire_pro_trial",
        operator: "system",
        idempotencyKey: `trial-expired:${subscription.id}`,
        metadata: { previousPlan: "PRO", effectivePlan: "LITE", ...(primaryCard?.liteDesignFallback && { liteFallbackCardName: primaryCard.name }), proTrialEndsAt: subscription.proTrialEndsAt?.toISOString() ?? null, expiredAt: now.toISOString() },
      },
      update: {},
    })
    const effective = resolveEffectiveEntitlements(updatedSubscription, now)
    return { ...effective, billingInterval: updatedSubscription.billingInterval, subscription: updatedSubscription }
  })
}

export async function syncExpiredEntitlementsBatch(db: PrismaClient, now = new Date(), take = 25) {
  if (!isAutomaticProExpiryEnabled()) return 0

  const candidates = await db.subscription.findMany({
    where: {
      status: "ACTIVE",
      plan: SubscriptionPlan.LITE,
      proAccessGranted: true,
      OR: [{ proTrialEndsAt: { lte: now } }, { proTrialEndsAt: null }],
    },
    select: { businessId: true },
    orderBy: { activatedAt: "asc" },
    take,
  })
  for (const candidate of candidates) await syncExpiredEntitlements(db, candidate.businessId, now)
  return candidates.length
}

export async function createCustomerProfile(db: PrismaClient, input: { authUserId: string; email: string; name: string; avatarPath?: string | null }) {
  const emailNormalized = normalizeProfileEmail(input.email)
  if (!emailNormalized || !emailNormalized.includes("@") || !input.name.trim()) throw new ValidationError("Perfil de cliente inválido")
  const byAuth = await db.customerProfile.findUnique({ where: { authUserId: input.authUserId } })
  const byEmail = await db.customerProfile.findUnique({ where: { emailNormalized } })
  if (byAuth && byEmail && byAuth.id !== byEmail.id) throw new ConflictError("La identidad y el correo pertenecen a perfiles distintos")
  if (byEmail?.authUserId && byEmail.authUserId !== input.authUserId) throw new ConflictError("El correo ya pertenece a otra identidad")
  if (isAmplifyDemo() && byEmail && byEmail.authUserId !== input.authUserId) throw new ConflictError("El perfil ya existe")
  if (byAuth) return db.customerProfile.update({ where: { id: byAuth.id }, data: { name: input.name.trim(), emailNormalized, avatarPath: input.avatarPath === undefined ? byAuth.avatarPath : input.avatarPath } })
  if (byEmail && !byEmail.authUserId) return db.customerProfile.update({ where: { id: byEmail.id }, data: { authUserId: input.authUserId, name: input.name.trim(), avatarPath: input.avatarPath ?? byEmail.avatarPath } })
  return db.customerProfile.create({ data: { authUserId: input.authUserId, emailNormalized, name: input.name.trim(), avatarPath: input.avatarPath ?? null } })
}

export async function scheduleClosure(db: PrismaClient, businessId: string, now = new Date()) {
  return withSerializableRetry(() => db.$transaction(async (tx) => {
    const active = await tx.accountClosure.findFirst({
      where: { businessId, status: { in: ["SCHEDULED", "PROCESSING", "FAILED"] } },
    })
    if (active?.status === "SCHEDULED") return active
    if (active) throw new ConflictError("El cierre ya está en proceso y no puede reprogramarse")
    return tx.accountClosure.create({ data: { businessId, scheduledFor: addGraceDays(now, 30) } })
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }))
}

export async function cancelClosure(db: PrismaClient, businessId: string, now = new Date()) {
  const canceled = await db.accountClosure.updateMany({ where: { businessId, status: "SCHEDULED", scheduledFor: { gt: now } }, data: { status: "CANCELED", canceledAt: now } })
  if (canceled.count !== 1) throw new ConflictError("El cierre ya no puede cancelarse")
  return canceled
}

export async function assertBusinessWritable(db: QueryDb, businessId: string) {
  const closure = await db.accountClosure.findFirst({
    where: { businessId, status: { in: ["SCHEDULED", "PROCESSING", "FAILED"] } },
    orderBy: { scheduledFor: "asc" },
    select: { scheduledFor: true, business: { select: { timezone: true } } },
  })
  if (closure) throw new AccountReadOnlyError(closure.scheduledFor, closure.business.timezone)
}


export async function previewClosure(db: PrismaClient, businessId: string) {
  const [business, cards, customers, closure] = await Promise.all([
    db.business.findUnique({ where: { id: businessId }, select: { id: true, name: true, timezone: true } }),
    db.loyaltyCard.count({ where: { businessId } }),
    db.customer.count({ where: { card: { businessId } } }),
    db.accountClosure.findFirst({ where: { businessId, status: { in: ["SCHEDULED", "PROCESSING", "FAILED"] } }, orderBy: { scheduledFor: "asc" } }),
  ])
  if (!business) throw new NotFoundError("Negocio no encontrado")
  return { business, cards, customers, scheduledClosure: closure }
}

export async function registerBusinessAvatar(db: PrismaClient, businessId: string, storagePath: string) {
  if (!storagePath.trim()) throw new ValidationError("Ruta de avatar requerida")
  return db.businessAvatarAsset.create({ data: { businessId, storagePath: storagePath.trim() } })
}

export async function replaceCustomerAvatar(db: PrismaClient, profileId: string, bucket: string, storagePath: string) {
  const profile = await db.customerProfile.findUnique({ where: { id: profileId } })
  if (!profile) throw new NotFoundError("Perfil de cliente no encontrado")
  return db.$transaction(async (tx) => {
    if (profile.avatarPath) {
      await tx.avatarCleanupJob.create({ data: { profileId, bucket, storagePath: profile.avatarPath } })
    }
    return tx.customerProfile.update({ where: { id: profileId }, data: { avatarPath: storagePath } })
  })
}

export async function cleanupAvatarJob(db: PrismaClient, jobId: string) {
  const job = await db.avatarCleanupJob.findUnique({ where: { id: jobId } })
  if (!job) throw new NotFoundError("Trabajo de limpieza no encontrado")
  try {
    await removeAvatar(job.bucket, job.storagePath)
    return db.avatarCleanupJob.update({ where: { id: job.id }, data: { status: "COMPLETED", attempts: { increment: 1 }, deletedAt: new Date(), lastError: null } })
  } catch (error) {
    return db.avatarCleanupJob.update({ where: { id: job.id }, data: { status: "FAILED", attempts: { increment: 1 }, lastError: error instanceof Error ? error.message : "Error de limpieza" } })
  }
}

/**
 * Borra ya las fotos que el cliente reemplazó o quitó. `cleanupAvatarJob` no
 * tenía llamadores: los trabajos se quedaban PENDING y el archivo seguía en el
 * bucket. Si el borrado falla, el trabajo queda FAILED con su error y se
 * reintenta en el siguiente cambio de foto.
 */
export async function cleanupPendingCustomerAvatars(db: PrismaClient, profileId: string) {
  const jobs = await db.avatarCleanupJob.findMany({ where: { profileId, status: { not: "COMPLETED" } }, select: { id: true } })
  await Promise.all(jobs.map((job) => cleanupAvatarJob(db, job.id)))
}

export async function cleanupBusinessAvatar(db: PrismaClient, assetId: string) {
  const asset = await db.businessAvatarAsset.findUnique({ where: { id: assetId } })
  if (!asset) throw new NotFoundError("Avatar no encontrado")
  try {
    const bucket = avatarBucket()
    await removeAvatar(bucket, asset.storagePath)
    return db.businessAvatarAsset.update({ where: { id: asset.id }, data: { status: "COMPLETED", attempts: { increment: 1 }, deletedAt: new Date(), lastError: null } })
  } catch (error) {
    return db.businessAvatarAsset.update({ where: { id: asset.id }, data: { status: "FAILED", attempts: { increment: 1 }, lastError: error instanceof Error ? error.message : "Error de limpieza" } })
  }
}

async function prepareExecution(db: PrismaClient, closureId: string, businessId: string, now: Date) {
  const execution = await db.accountClosureExecution.upsert({
    where: { closureId },
    create: { closureId, businessId, status: "PROCESSING", attempts: 1, leaseUntil: new Date(now.getTime() + 5 * 60 * 1000) },
    update: { status: "PROCESSING", attempts: { increment: 1 }, lastError: null, leaseUntil: new Date(now.getTime() + 5 * 60 * 1000) },
  })
  const [assets, users, invitations] = await Promise.all([
    db.businessAvatarAsset.findMany({ where: { businessId }, select: { id: true, storagePath: true } }),
    db.user.findMany({ where: { businessId, authUserId: { not: null } }, select: { authUserId: true } }),
    db.teamInvitation.findMany({ where: { businessId, authUserId: { not: null } }, select: { authUserId: true } }),
  ])
  const authUserIds = [...new Set([...users, ...invitations].flatMap((record) => record.authUserId ? [record.authUserId] : []))]
  // Una invitación guarda el `authUserId` aunque no se acepte. Si esa persona es
  // cliente o ya entró a otro negocio, borrar su cuenta la dejaba fuera de él.
  const [profiles, otherMembers] = await Promise.all([
    db.customerProfile.findMany({ where: { authUserId: { in: authUserIds } }, select: { authUserId: true } }),
    db.user.findMany({ where: { authUserId: { in: authUserIds }, OR: [{ businessId: { not: businessId } }, { businessId: null }] }, select: { authUserId: true } }),
  ])
  const sharedIds = new Set([...profiles, ...otherMembers].flatMap((record) => record.authUserId ? [record.authUserId] : []))
  await db.accountClosureCleanupTask.createMany({
    data: [
      ...assets.map((asset) => ({ executionId: execution.id, kind: "BUSINESS_AVATAR" as const, subjectId: asset.id, bucket: avatarBucket(), storagePath: asset.storagePath })),
      ...authUserIds.filter((authUserId) => !sharedIds.has(authUserId)).map((subjectId) => ({ executionId: execution.id, kind: "AUTH_USER" as const, subjectId })),
    ],
    skipDuplicates: true,
  })
  return execution
}

async function runCleanupTask(db: PrismaClient, task: { id: string; kind: "BUSINESS_AVATAR" | "AUTH_USER"; subjectId: string; bucket: string | null; storagePath: string | null }) {
  try {
    if (task.kind === "BUSINESS_AVATAR") {
      await removeAvatar(task.bucket!, task.storagePath!)
    } else if (isAmplifyDeployment) {
      const { error } = await amplifyAuthAdmin().deleteUser({ userId: task.subjectId })
      if (error && error.status !== 404) throw error
    } else {
      const admin = createAdminClient()
      const { error: signOutError } = await admin.auth.admin.signOut(task.subjectId, "global")
      if (signOutError && !/not found/i.test(signOutError.message)) throw signOutError
      const { error } = await admin.auth.admin.deleteUser(task.subjectId)
      if (error && !/not found/i.test(error.message)) throw error
    }
    await db.accountClosureCleanupTask.update({ where: { id: task.id }, data: { status: "COMPLETED", attempts: { increment: 1 }, completedAt: new Date(), lastError: null } })
    return true
  } catch (error) {
    await db.accountClosureCleanupTask.update({ where: { id: task.id }, data: { status: "FAILED", attempts: { increment: 1 }, lastError: error instanceof Error ? error.message : "Error de limpieza" } })
    return false
  }
}

export async function executeDueClosure(db: PrismaClient, businessId: string, now = new Date()) {
  const eligible: Prisma.AccountClosureWhereInput = {
    businessId,
    OR: [
      { status: "SCHEDULED", scheduledFor: { lte: now } },
      { status: "FAILED" },
      { status: "PROCESSING", updatedAt: { lt: new Date(now.getTime() - 5 * 60 * 1000) } },
    ],
  }
  const closure = await db.accountClosure.findFirst({
    where: eligible,
    orderBy: { scheduledFor: "asc" },
    select: { id: true, businessId: true, status: true },
  })
  if (!closure) return 0

  const claim = await db.accountClosure.updateMany({
    where: { ...eligible, id: closure.id, status: closure.status },
    data: { status: "PROCESSING" },
  })
  if (claim.count !== 1) return 0

  try {
    const execution = await prepareExecution(db, closure.id, closure.businessId, now)
    const tasks = await db.accountClosureCleanupTask.findMany({ where: { executionId: execution.id, status: { not: "COMPLETED" } } })
    const results = await Promise.all(tasks.map((task) => runCleanupTask(db, task)))
    if (results.some((result) => !result)) throw new Error("Una o más tareas de limpieza fallaron")
    await db.$transaction(async (tx) => {
      await tx.stampLog.updateMany({ where: { businessId: closure.businessId }, data: { businessId: null, cardId: null, customerId: null, cycleId: null } })
      await tx.business.delete({ where: { id: closure.businessId } })
      await tx.accountClosureExecution.update({ where: { id: execution.id }, data: { status: "COMPLETED", completedAt: now, leaseUntil: null, lastError: null } })
    })
    return 1
  } catch (error) {
    await db.accountClosure.updateMany({ where: { id: closure.id }, data: { status: "FAILED" } })
    await db.accountClosureExecution.updateMany({ where: { closureId: closure.id }, data: { status: "FAILED", lastError: error instanceof Error ? error.message : "Error al cerrar la cuenta", leaseUntil: null } })
    return 0
  }
}
