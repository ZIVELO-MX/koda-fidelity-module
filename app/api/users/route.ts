import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getBusinessFromSession, handleApiError, requestIdFrom, requireRole, withRequestId } from "@/lib/api-utils"

/**
 * @openapi
 * /api/users:
 *   get:
 *     tags: [Users]
 *     summary: List business users
 *     security: [{ cookieAuth: [] }]
 *     responses: { 200: { description: User list } }
 */

export async function GET(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await getBusinessFromSession()
    requireRole(user, "admin")

    const users = await prisma.user.findMany({
      where: { businessId: business.id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    })
    const invitations = await prisma.teamInvitation.findMany({
      where: { businessId: business.id }, orderBy: { createdAt: "desc" },
      select: { id: true, email: true, name: true, role: true, status: true, expiresAt: true, createdAt: true },
    })

    return withRequestId(NextResponse.json({ users, invitations }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
