import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { EditCardForm } from "@/components/dashboard/edit-card-form"
import { expiryInputValue } from "@/lib/card-utils"
import { resolvePrimaryCard, syncExpiredEntitlements } from "@/lib/account-lifecycle"

export default async function EditCardPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const { data: { user } } = await getCurrentAuthUser()

  if (!user?.email) redirect("/login")

  const userRecord = await prisma.user.findUnique({
    where: { authUserId: user.id },
    include: {
      business: {
        select: {
          id: true,
          name: true,
          logoUrl: true,
          brandColor: true,
        },
      },
    },
  })

  if (!userRecord || !userRecord.business) {
    redirect("/dashboard/forbidden")
  }
  // El sellador vuelve al panel: la página de prohibido le habla al cliente.
  if (userRecord.role !== "admin") redirect("/dashboard")

  const entitlements = await syncExpiredEntitlements(prisma, userRecord.business.id)
  const [card, primaryCard] = await Promise.all([
    prisma.loyaltyCard.findUnique({
      where: { id },
      include: {
        selectedTheme: { select: { id: true, code: true, plan: true } },
        milestoneRewards: {
          orderBy: { stampNumber: "asc" },
        },
      },
    }),
    resolvePrimaryCard(prisma, userRecord.business.id, entitlements.subscription?.liteCardId, entitlements.plan),
  ])

  if (!card || card.businessId !== userRecord.business.id || !["ACTIVE", "LOCKED_BY_PLAN"].includes(card.status)) {
    redirect("/dashboard/cards")
  }

  return (
    <EditCardForm
      cardId={card.id}
      businessName={userRecord.business.name}
      businessLogo={userRecord.business.logoUrl}
      businessColor={userRecord.business.brandColor}
      initialName={card.name}
      initialReward={card.reward}
      initialColor={card.brandColor}
      initialStampsRequired={card.stampsRequired}
      initialIcon={card.iconName}
      initialStampIcon={card.stampIconName}
      initialThemeId={card.selectedThemeId}
      initialFinishCode={card.selectedFinishCode}
      initialTextColor={card.textColor}
      initialDescription={card.description}
      initialExpiresAt={card.expiresAt ? expiryInputValue(card.expiresAt) : null}
      initialMilestones={card.milestoneRewards.map((milestone) => ({
        id: milestone.id,
        stampNumber: milestone.stampNumber,
        label: milestone.label,
        iconName: milestone.iconName,
        probability: milestone.probability,
      }))}
      initialIsPrimary={primaryCard?.id === card.id}
      initialPrimaryCardId={primaryCard?.id ?? null}
      initialPrimaryCardName={primaryCard?.id === card.id ? null : primaryCard?.name ?? null}
    />
  )
}
