import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { handleApiError, NotFoundError, ValidationError, UnauthorizedError, requestIdFrom, withRequestId } from "@/lib/api-utils"

/**
 * @openapi
 * /api/my-cards/{customerId}:
 *   delete:
 *     tags: [Customer]
 *     summary: Hide an expired membership from its owner
 *     responses: { 200: { description: Membership hidden from the customer portal } }
 */
import { isExpired } from "@/lib/card-utils"
import { assertBusinessWritable } from "@/lib/account-lifecycle"
import { normalizeEmail } from "@/lib/auth-security"
import { isAmplifyDemo } from "@/lib/config"

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ customerId: string }> },
) {
  const requestId = requestIdFrom(_request)
  try {
    const { data: { user } } = await getCurrentAuthUser()
    if (!user?.email) throw new UnauthorizedError()

    const { customerId } = await params

    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      include: { card: { select: { expiresAt: true, businessId: true } }, ...(isAmplifyDemo() && { profile: { select: { authUserId: true } } }) },
    })

    if (!customer) throw new NotFoundError("Cliente no encontrado")
    if (normalizeEmail(customer.email ?? "") !== normalizeEmail(user.email)) throw new NotFoundError("Cliente no encontrado")
    if (isAmplifyDemo() && customer.profile?.authUserId !== user.id) throw new NotFoundError("Cliente no encontrado")
    await assertBusinessWritable(prisma, customer.card.businessId)
    if (!isExpired(customer.card.expiresAt)) {
      throw new ValidationError("Solo puedes ocultar tarjetas vencidas")
    }

    const hidden = await prisma.customer.updateMany({
      where: { id: customerId, email: customer.email, card: { expiresAt: customer.card.expiresAt }, ...(isAmplifyDemo() && { profile: { authUserId: user.id } }) },
      data: { portalHiddenAt: new Date() },
    })
    if (hidden.count !== 1) throw new NotFoundError("Cliente no encontrado")

    return withRequestId(NextResponse.json({ success: true }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
