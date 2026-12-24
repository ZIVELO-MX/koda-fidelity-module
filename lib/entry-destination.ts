import { prisma } from "@/lib/prisma"

export async function resolveEntryDestination(
  authUserId: string,
): Promise<{ path: string; required: boolean }> {
  const member = await prisma.user.findUnique({
    where: { authUserId },
    select: { businessId: true, onboardingProgress: { select: { status: true } } },
  })

  if (member?.onboardingProgress?.status === "IN_PROGRESS") {
    return { path: "/onboarding", required: true }
  }

  const customer = await prisma.customerProfile.findUnique({ where: { authUserId }, select: { id: true } })
  if (customer) return { path: "/dashboard/my-cards", required: false }
  // Quien no tiene negocio ni tarjetas, o salió de su equipo, elige cómo va a usarlo.
  return { path: member?.businessId ? "/" : "/onboarding/cuenta", required: false }
}
