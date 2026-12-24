import { Prisma, type Role } from "@prisma/client"
import type { CoreUser } from "@/lib/core-auth"
import { normalizeEmail } from "@/lib/auth-security"
import { prisma } from "@/lib/prisma"

export const rolDeCore = (role: string): Role => role === "admin" ? "admin" : "sellador"

/** Quita a la persona del negocio y conserva su registro y lo que hizo en él. */
export async function detachMember(db: Prisma.TransactionClient, id: string) {
  await db.onboardingProgress.deleteMany({ where: { userId: id, status: "ACTIVE" } })
  // Sin negocio, el rol no da permisos: es el que necesita para abrir el suyo.
  await db.user.update({ where: { id }, data: { businessId: null, role: "admin" } })
}

/**
 * Core decide a qué negocio pertenece una cuenta y con qué rol. Fidelity guarda
 * una copia en `User` para sus relaciones y la corrige aquí en cada petición,
 * antes de que nadie la lea.
 */
export async function syncCoreMembership(user: CoreUser) {
  if (!user.email) return
  const [membership] = user.businesses
  const local = await prisma.user.findUnique({
    where: { authUserId: user.id }, select: { id: true, role: true, businessId: true },
  })
  if (!membership) {
    if (local?.businessId) await prisma.$transaction(tx => detachMember(tx, local.id))
    return
  }
  const role = rolDeCore(membership.role)
  if (local?.businessId === membership.id && local.role === role) return
  // Un negocio de Menu que todavía no usa Fidelity se conecta en /onboarding/koda.
  if (!await prisma.business.findUnique({ where: { id: membership.id }, select: { id: true } })) {
    if (local?.businessId) await prisma.$transaction(tx => detachMember(tx, local.id))
    return
  }
  const access = { businessId: membership.id, role }
  try {
    if (local) await prisma.user.update({ where: { id: local.id }, data: access })
    else await prisma.user.create({ data: {
      ...access, authUserId: user.id, email: normalizeEmail(user.email),
      name: user.name?.trim().slice(0, 120) || user.email.split("@")[0],
    } })
  } catch (error) {
    // Otra petición de la misma persona la creó al mismo tiempo, o el correo ya
    // pertenece a otra cuenta de Fidelity: en ese caso se queda sin acceso.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error
  }
}
