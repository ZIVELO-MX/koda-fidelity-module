import { prisma } from "@/lib/prisma"

export async function resolveEntryDestination(
  authUserId: string,
): Promise<{ path: string; required: boolean }> {
  const member = await prisma.user.findUnique({
    where: { authUserId },
    select: { passwordSetupRequired: true, businessId: true, onboardingProgress: { select: { status: true } } },
  })

  if (member?.passwordSetupRequired) return { path: "/dashboard/update-password", required: true }
  if (member && (!member.businessId || member.onboardingProgress?.status === "IN_PROGRESS")) {
    return { path: "/onboarding", required: true }
  }

  const customer = await prisma.customerProfile.findUnique({ where: { authUserId }, select: { id: true } })
  if (customer) return { path: "/dashboard/my-cards", required: false }
  // Una cuenta Koda que Fidelity no conoce todavía elige cómo va a usarlo.
  return { path: member ? "/" : "/onboarding/cuenta", required: false }
}
