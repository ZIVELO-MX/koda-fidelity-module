import { Prisma, PrismaClient } from "@prisma/client"
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/lib/api-utils"
import { resolveFinish, resolveTheme } from "@/lib/card-themes"
import { activateManualSubscription } from "@/lib/account-lifecycle"
import { normalizeBusinessLogo, uploadBusinessLogo } from "@/lib/business-logo-storage"
import { isAmplifyDemo, isOnboardingSelfActivationEnabled } from "@/lib/config"
import { activateCoreFidelity, createCoreBusiness } from "@/lib/core-auth"

type Db = PrismaClient
const categories = ["Café", "Restaurante", "Retail", "Belleza", "Salud y bienestar", "Servicios profesionales", "Entretenimiento", "Otro"]

// Solo crea las que faltan: con `isActive: true` en el update, cada paso del
// alta volvía a activar las categorías retiradas del catálogo.
export async function ensureCategories(db: Db) {
  return db.businessCategory.createMany({ data: categories.map(name => ({ name })), skipDuplicates: true })
}

export async function getOnboarding(db: Db, authUserId: string) {
  const user = await db.user.findUnique({
    where: { authUserId },
    include: { onboardingProgress: { include: { firstCard: true } }, business: { include: { subscriptions: { orderBy: { createdAt: "desc" }, take: 1 } } } },
  })
  if (!user) throw new NotFoundError("Cuenta no encontrada")
  if (!user.onboardingProgress) {
    // Un miembro invitado no tiene progreso. Crearlo IN_PROGRESS con el negocio
    // ya activo lo mandaba al alta en cada inicio de sesión.
    const negocioActivo = user.business?.subscriptions[0]?.status === "ACTIVE"
    await db.onboardingProgress.create({ data: { userId: user.id, businessId: user.businessId ?? undefined, ...(negocioActivo && { status: "ACTIVE", step: "PAYWALL" }) } })
    return getOnboarding(db, authUserId)
  }
  if (user.businessId && user.onboardingProgress.status !== "AWAITING_PAYMENT") {
    const [activeSubscription, waitingMember] = await Promise.all([
      db.subscription.findFirst({ where: { businessId: user.businessId, status: "ACTIVE" }, select: { id: true } }),
      db.onboardingProgress.findFirst({ where: { businessId: user.businessId, status: "AWAITING_PAYMENT" }, select: { id: true } }),
    ])
    if (!activeSubscription && waitingMember) {
      await db.onboardingProgress.update({
        where: { id: user.onboardingProgress.id },
        data: { businessId: user.businessId, step: "PAYWALL", status: "AWAITING_PAYMENT" },
      })
      return getOnboarding(db, authUserId)
    }
  }
  return user
}

// Ninguna acción puede adelantarse a los pasos que crean el negocio y la
// tarjeta: `complete_acquisition` en INTRO llevaba al paywall sin ninguno de
// los dos, y la cuenta quedaba atascada. Repetir un paso ya hecho sigue valiendo
// (`complete_card` es idempotente), y la adquisición puede saltarse la revisión
// de la tarjeta lista.
const ORDEN_DE_PASOS = ["INTRO", "BUSINESS", "CARD", "CARD_READY", "ACQUISITION", "PAYWALL"]
const PASO_MINIMO: Record<string, string> = {
  complete_business: "BUSINESS",
  complete_card: "CARD",
  complete_acquisition: "CARD_READY",
  skip_acquisition: "CARD_READY",
}

// El alta la hace quien crea el negocio. Un miembro invitado ya tiene
// `businessId`, y un sellador renombraba el negocio y creaba tarjetas.
function exigirAdmin(user: { businessId: string | null; role: string }) {
  if (user.businessId && user.role !== "admin") throw new ForbiddenError("Solo un administrador puede configurar el negocio")
}

type DraftInput = { draftVersion: number; business?: Record<string, unknown>; card?: Record<string, unknown>; acquisitionSource?: string | null; selectedBillingInterval?: "MONTHLY" | "ANNUAL" | null }

export async function saveDraft(db: Db, authUserId: string, input: DraftInput) {
  const user = await getOnboarding(db, authUserId)
  exigirAdmin(user)
  const progress = user.onboardingProgress!
  if (progress.status !== "IN_PROGRESS") throw new ConflictError("Tu cuenta está esperando la activación del plan y no admite cambios de onboarding")
  if (progress.draftVersion !== input.draftVersion) throw new ConflictError("El borrador cambió; recarga el onboarding")
  const business = progress.businessDraft && typeof progress.businessDraft === "object" ? progress.businessDraft as Record<string, unknown> : {}
  const card = progress.cardDraft && typeof progress.cardDraft === "object" ? progress.cardDraft as Record<string, unknown> : {}
  const updated = await db.onboardingProgress.updateMany({ where: { id: progress.id, draftVersion: input.draftVersion }, data: { draftVersion: { increment: 1 }, businessDraft: input.business ? { ...business, ...input.business } as Prisma.InputJsonValue : progress.businessDraft ?? undefined, cardDraft: input.card ? { ...card, ...input.card } as Prisma.InputJsonValue : progress.cardDraft ?? undefined, acquisitionSource: input.acquisitionSource === undefined ? undefined : input.acquisitionSource, selectedBillingInterval: input.selectedBillingInterval === undefined ? undefined : input.selectedBillingInterval } })
  if (updated.count !== 1) throw new ConflictError("El borrador cambió; recarga el onboarding")
  return getOnboarding(db, authUserId)
}

export async function advanceOnboarding(db: Db, authUserId: string, action: string, draftVersion: number, billingInterval?: "MONTHLY" | "ANNUAL") {
  const user = await getOnboarding(db, authUserId)
  exigirAdmin(user)
  const progress = user.onboardingProgress!
  if (progress.status === "ACTIVE") throw new ConflictError("Tu plan ya está activo; continúa desde el panel")
  if (progress.status === "AWAITING_PAYMENT" && action !== "open_paywall" && action !== "activate_demo_pro") {
    throw new ConflictError("Tu plan todavía no está activo. Espera a que soporte active tu cuenta")
  }
  if (progress.draftVersion !== draftVersion) throw new ConflictError("El borrador cambió; recarga el onboarding")
  const businessDraft = (progress.businessDraft ?? {}) as Record<string, unknown>
  const linkedBusiness = user.business && businessDraft.coreBusinessId === user.business.id ? user.business : null
  const cardDraft = (progress.cardDraft ?? {}) as Record<string, unknown>
  if (action === "complete_business" && linkedBusiness) throw new ConflictError("El perfil de este negocio ya viene de Koda")
  if (action === "complete_business" && (!businessDraft.ownerName || !businessDraft.name || !businessDraft.categoryId)) throw new ValidationError("Completa tu nombre, el nombre y la categoría del negocio")
  if (action === "complete_card" && (!cardDraft.reward || !cardDraft.stampsRequired)) throw new ValidationError("Completa recompensa y sellos de la tarjeta")
  if (action === "complete_card_ready" && (progress.step !== "CARD_READY" || !progress.firstCardId)) {
    throw new ValidationError("Primero revisa la tarjeta del negocio")
  }
  const legacyDemo = action === "activate_demo_pro"
  if (legacyDemo || action === "activate_onboarding_lite" || action === "activate_onboarding_pro") {
    if (!isOnboardingSelfActivationEnabled() || (legacyDemo && !isAmplifyDemo())) {
      throw new ForbiddenError("Tu plan requiere activación manual")
    }
    const activationStatus = legacyDemo ? "AWAITING_PAYMENT" : "IN_PROGRESS"
    if (progress.status !== activationStatus || progress.step !== "PAYWALL" || !progress.firstCardId || !user.businessId) {
      throw new ValidationError("Primero confirma tu plan para llegar al último paso")
    }
    const businessId = user.businessId
    const plan = action === "activate_onboarding_pro" ? "PRO" : "LITE"
    await db.$transaction(async (tx) => {
      const claimed = await tx.onboardingProgress.updateMany({
        where: { id: progress.id, draftVersion, step: "PAYWALL", status: activationStatus },
        data: { draftVersion: { increment: 1 } },
      })
      if (claimed.count !== 1) throw new ConflictError("El borrador cambió; recarga el onboarding")
      if (await tx.subscription.findFirst({ where: { businessId }, select: { id: true } })) {
        throw new ConflictError("La prueba Pro solo está disponible al activar el negocio por primera vez")
      }
      await activateManualSubscription(tx, {
        businessId, plan, billingInterval: progress.selectedBillingInterval ?? "ANNUAL", proAccessGranted: true, operator: "onboarding",
        idempotencyKey: `onboarding-activation:${businessId}`,
      })
    })
    return getOnboarding(db, authUserId)
  }
  if (action === "select_billing_interval" && !billingInterval) throw new ValidationError("Selecciona una modalidad de cobro")
  if (action === "open_paywall" && progress.step !== "PAYWALL") throw new ValidationError("Primero llega al paso de selección del plan")
  if (PASO_MINIMO[action] && ORDEN_DE_PASOS.indexOf(progress.step) < ORDEN_DE_PASOS.indexOf(PASO_MINIMO[action])) {
    throw new ConflictError("Ese paso del alta todavía no corresponde; recarga el onboarding")
  }
  const next: Prisma.OnboardingProgressUncheckedUpdateInput = {}
  if (action === "complete_intro" || action === "skip_intro") next.step = "BUSINESS"
  if (action === "complete_business") next.step = "CARD"
  if (action === "complete_card") next.step = "CARD_READY"
  if (action === "complete_card_ready") next.step = "ACQUISITION"
  if (action === "complete_acquisition" || action === "skip_acquisition") next.step = "PAYWALL"
  if (action === "open_paywall") next.status = "AWAITING_PAYMENT"
  if (action === "skip_intro") next.introSkippedAt = new Date()
  if (action === "skip_acquisition") next.acquisitionSkippedAt = new Date()
  if (billingInterval) next.selectedBillingInterval = billingInterval
  if (action === "complete_business") {
    await db.$transaction(async (tx) => {
      const claimed = await tx.onboardingProgress.updateMany({ where: { id: progress.id, draftVersion }, data: { ...next, draftVersion: { increment: 1 } } })
      if (claimed.count !== 1) throw new ConflictError("El borrador cambió; recarga el onboarding")
      await tx.user.update({ where: { id: user.id }, data: { name: String(businessDraft.ownerName).trim() } })
    })
    return getOnboarding(db, authUserId)
  }
  if (action === "complete_card") {
    const category = linkedBusiness ? null : await db.businessCategory.findUnique({ where: { id: String(businessDraft.categoryId) } })
    if (!linkedBusiness && !category?.isActive) throw new ValidationError("Categoría inválida")
    if (progress.firstCardId) {
      const updated = await db.onboardingProgress.updateMany({
        where: { id: progress.id, draftVersion },
        data: { ...next, draftVersion: { increment: 1 } },
      })
      if (updated.count !== 1) throw new ConflictError("El borrador cambió; recarga el onboarding")
      return getOnboarding(db, authUserId)
    }
    const name = linkedBusiness?.name ?? String(businessDraft.name)
    const iconName = typeof businessDraft.iconName === "string" ? businessDraft.iconName || undefined : undefined
    // El logo se valida antes de crear el negocio para no dejar un alta a medias.
    const logo = !linkedBusiness && typeof businessDraft.logo === "string" && businessDraft.logo ? await normalizeBusinessLogo(businessDraft.logo) : null
    const stampsRequired = Number(cardDraft.stampsRequired)
    if (!Number.isInteger(stampsRequired) || stampsRequired < 1 || stampsRequired > 100) throw new ValidationError("La tarjeta debe tener entre 1 y 100 sellos")
    // Koda Core es dueño de los negocios: el alta lo crea primero en Core y
    // Fidelity guarda el suyo con el mismo ID. Si la transacción falla, Core
    // devuelve el mismo negocio al reintentar.
    const coreBusinessId = linkedBusiness || user.businessId
      ? undefined
      : await createCoreBusiness({
        name, category: category?.name, iconName,
        ...((logo || businessDraft.hasUploadedLogo === true) && { hasUploadedLogo: true }),
      })
    // El negocio de Core queda con Fidelity activo, como Menu activa el suyo.
    // Antes de tocar Fidelity: si Core falla, el alta se reintenta completa.
    const sharedBusinessId = coreBusinessId ?? linkedBusiness?.id
    if (sharedBusinessId) await activateCoreFidelity(sharedBusinessId)
    const created = await db.$transaction(async (tx) => {
      const claimed = await tx.onboardingProgress.updateMany({ where: { id: progress.id, draftVersion }, data: { draftVersion: { increment: 1 } } })
      if (claimed.count !== 1) throw new ConflictError("El borrador cambió; recarga el onboarding")
      const business = linkedBusiness ?? (user.businessId
        ? await tx.business.update({ where: { id: user.businessId }, data: { name, categoryId: category?.id, iconName } })
        : await tx.business.create({ data: { id: coreBusinessId, name, categoryId: category?.id, email: user.email, iconName } }))
      if (!user.businessId) await tx.user.update({ where: { id: user.id }, data: { businessId: business.id } })
      // Onboarding grants temporary Pro access for configuration. The card
      // remains a draft until support activates the account.
      const finish = resolveFinish(cardDraft.finishCode, "PRO")
      const theme = await resolveTheme(tx, typeof cardDraft.themeId === "string" ? cardDraft.themeId : undefined, "PRO")
      const card = await tx.loyaltyCard.create({ data: { businessId: business.id, name: typeof cardDraft.name === "string" && cardDraft.name.trim() ? cardDraft.name.trim() : `Club ${name}`, reward: String(cardDraft.reward), stampsRequired, brandColor: typeof cardDraft.brandColor === "string" ? cardDraft.brandColor : business.brandColor, textColor: cardDraft.textColor === "DARK" || cardDraft.textColor === "LIGHT" || cardDraft.textColor === "AUTO" ? cardDraft.textColor : "LIGHT", iconName: cardDraft.iconName === null ? null : typeof cardDraft.iconName === "string" ? cardDraft.iconName : business.iconName, stampIconName: cardDraft.stampIconName === null ? null : typeof cardDraft.stampIconName === "string" ? cardDraft.stampIconName : business.stampIconName, isActive: false, isLite: true, status: "DRAFT", selectedThemeId: theme.selectedThemeId, effectiveThemeId: theme.effectiveThemeId, ...finish } })
      await tx.onboardingProgress.update({ where: { id: progress.id }, data: { ...next, businessId: business.id, firstCardId: card.id } })
      return business
    })
    if (logo && !created.logoUrl) {
      try {
        const logoUrl = await uploadBusinessLogo(created.id, logo)
        await db.business.updateMany({ where: { id: created.id, logoUrl: null }, data: { logoUrl } })
      } catch {
        // El negocio ya existe; el logo es opcional y se puede subir desde el panel.
        console.error("No se pudo guardar el logo del alta", { businessId: created.id })
      }
    }
    return getOnboarding(db, authUserId)
  }
  const updated = await db.onboardingProgress.updateMany({ where: { id: progress.id, draftVersion }, data: { ...next, draftVersion: { increment: 1 } } })
  if (updated.count !== 1) throw new ConflictError("El borrador cambió; recarga el onboarding")
  return getOnboarding(db, authUserId)
}
