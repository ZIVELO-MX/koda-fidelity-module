import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cuerpoJson, ForbiddenError, handleApiError, requestIdFrom, requireRole, requireWritableBusinessPrincipal, ValidationError, withRequestId } from "@/lib/api-utils"
import { detachMember } from "@/lib/core-membership"
import { removeCoreMember, setCoreRole } from "@/lib/core-team"
import { getCurrentAuthUser } from "@/lib/current-auth-user"

/**
 * `id` es el de la cuenta en Core, que decide y guarda el cambio.
 *
 * @openapi
 * /api/users/{id}:
 *   put:
 *     tags: [Users]
 *     summary: Update a business user
 *     security: [{ cookieAuth: [] }]
 *     responses:
 *       200: { description: User updated }
 *       403: { description: Only another administrator can change this person }
 *   delete:
 *     tags: [Users]
 *     summary: Remove a business user
 *     security: [{ cookieAuth: [] }]
 *     responses:
 *       200: { description: User removed }
 *       403: { description: Only another administrator can change this person }
 */

async function adminPrincipal(id: string, ownAccount: string) {
  const { business, user } = await requireWritableBusinessPrincipal()
  requireRole(user, "admin")
  // Nadie cambia su propio acceso: así el negocio siempre conserva un administrador.
  const { data: { user: account } } = await getCurrentAuthUser()
  if (account?.id === id) throw new ForbiddenError(ownAccount)
  return { business, user }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const requestId = requestIdFrom(request)
  try {
    const { id } = await params
    const { business } = await adminPrincipal(id, "No puedes cambiar tu propio rol")
    const { role } = await cuerpoJson(request)
    if (role !== "admin" && role !== "sellador") {
      throw new ValidationError("Selecciona Administrador o Sellador")
    }
    await setCoreRole(business.id, id, role)
    await prisma.user.updateMany({ where: { authUserId: id, businessId: business.id }, data: { role } })
    return withRequestId(NextResponse.json({ user: { id, role } }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const requestId = requestIdFrom(request)
  try {
    const { id } = await params
    const { business, user } = await adminPrincipal(id, "No puedes eliminarte del equipo")
    await removeCoreMember(business.id, id)
    // Core ya le quitó el acceso. Lo que sigue solo ordena la copia de Fidelity.
    await prisma.$transaction(async (tx) => {
      const member = await tx.user.findUnique({ where: { authUserId: id }, select: { id: true, businessId: true } })
      if (member?.businessId !== business.id) return
      // Las solicitudes de activación se borran en cascada con quien las hizo.
      // Pasan a quien retira, para no perder el folio que soporte puede atender.
      await tx.subscriptionRequest.updateMany({ where: { requestedByUserId: member.id }, data: { requestedByUserId: user.id } })
      await tx.teamInvitation.updateMany({ where: { invitedById: member.id }, data: { invitedById: user.id } })
      await detachMember(tx, member.id)
    })
    return withRequestId(NextResponse.json({ success: true }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
