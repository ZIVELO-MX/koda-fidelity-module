import type { PrismaClient } from "@prisma/client"
import { localDemoBusinessId, localDemoProfiles } from "./local-demo-profiles"

/**
 * Deja el perfil demo de alta como un admin recién registrado, sin negocio y
 * con el alta en su primer paso. Solo elimina el negocio que ese perfil creó
 * sin otros miembros; el negocio demo compartido queda intacto.
 */
export async function resetLocalOnboardingAccount(db: PrismaClient, authUserId: string) {
  const { email, name } = localDemoProfiles.alta
  await db.$transaction(async tx => {
    const current = await tx.user.findUnique({ where: { email }, select: { id: true, businessId: true } })
    if (current?.businessId && current.businessId !== localDemoBusinessId) {
      const others = await tx.user.count({ where: { businessId: current.businessId, NOT: { id: current.id } } })
      if (others === 0) await tx.business.delete({ where: { id: current.businessId } })
    }
    // Por correo: el subject de Core cambia si se recrea su directorio local.
    const user = await tx.user.upsert({
      where: { email },
      create: { authUserId, email, name, role: "admin", passwordSetupRequired: false },
      update: { authUserId, name, role: "admin", businessId: null, passwordSetupRequired: false },
    })
    await tx.onboardingProgress.deleteMany({ where: { userId: user.id } })
    await tx.onboardingProgress.create({ data: { userId: user.id, status: "IN_PROGRESS" } })
  })
}
