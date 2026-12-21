import { Prisma, type PrismaClient } from "@prisma/client"
import { ConflictError, ForbiddenError } from "@/lib/api-utils"
import { normalizeEmail } from "@/lib/auth-security"

type Account = { id: string; email: string; user_metadata?: { name?: unknown } }
type Profile = { id: string; name: string; brandColor: string | null; logoUrl: string | null }

export async function linkCoreOnboarding(db: PrismaClient, account: Account, profile: Profile | null) {
  const email = normalizeEmail(account.email)
  const displayName = account.user_metadata?.name
  const name = typeof displayName === "string" && displayName.trim()
    ? displayName.trim().slice(0, 120)
    : email.split("@")[0]

  return db.$transaction(async tx => {
    if (await tx.customerProfile.findUnique({ where: { authUserId: account.id }, select: { id: true } })) {
      throw new ForbiddenError("Esta cuenta ya usa Fidelity como cliente")
    }
    const existing = await tx.user.findUnique({
      where: { authUserId: account.id },
      include: { onboardingProgress: true },
    })
    if (existing?.passwordSetupRequired || (existing && existing.role !== "admin")) {
      throw new ForbiddenError("La cuenta no puede configurar un negocio")
    }
    if (profile && existing?.businessId === profile.id) return
    if (existing?.businessId || (existing?.onboardingProgress &&
      (existing.onboardingProgress.status !== "IN_PROGRESS" ||
        !["INTRO", "BUSINESS"].includes(existing.onboardingProgress.step)))) {
      throw new ConflictError("Esta cuenta ya tiene un alta en Fidelity")
    }

    if (!profile) {
      const user = existing ?? await tx.user.create({ data: { authUserId: account.id, email, name } })
      await tx.onboardingProgress.upsert({
        where: { userId: user.id },
        create: { userId: user.id, step: "BUSINESS" },
        update: {},
      })
      return
    }

    const business = await tx.business.upsert({
      where: { id: profile.id },
      create: {
        id: profile.id, name: profile.name, email,
        brandColor: profile.brandColor ?? undefined, logoUrl: profile.logoUrl,
      },
      update: {},
      include: { subscriptions: { select: { id: true }, take: 1 } },
    })
    // Fidelity liga el alta inicial al primer administrador. Un negocio que
    // ya tuvo alta conserva su flujo de membresías y su historial local.
    if (business.subscriptions.length || await tx.user.findFirst({
      where: { businessId: business.id }, select: { id: true },
    })) throw new ConflictError("El negocio ya tiene una cuenta en Fidelity")

    const user = existing
      ? await tx.user.update({ where: { id: existing.id }, data: { businessId: business.id } })
      : await tx.user.create({ data: { authUserId: account.id, email, name, businessId: business.id } })
    const businessDraft = { name: business.name, coreBusinessId: business.id }
    const cardDraft = { brandColor: business.brandColor }
    await tx.onboardingProgress.upsert({
      where: { userId: user.id },
      create: { userId: user.id, businessId: business.id, step: "CARD", businessDraft, cardDraft },
      update: { businessId: business.id, step: "CARD", businessDraft, cardDraft, draftVersion: { increment: 1 } },
    })
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
}
