import { type NextRequest, NextResponse } from "next/server"
import { getAccountPrincipal, handleApiError, requestIdFrom, withRequestId } from "@/lib/api-utils"
import { prisma } from "@/lib/prisma"

/**
 * @openapi
 * /api/me:
 *   get:
 *     tags: [Account]
 *     summary: Read the signed-in user's dashboard access
 *     security: [{ cookieAuth: [] }]
 *     responses: { 200: { description: Dashboard access } }
 */
export async function GET(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const principal = await getAccountPrincipal()
    const member = await prisma.user.findUnique({
      where: { authUserId: principal.id },
      select: { businessId: true },
    })
    return withRequestId(NextResponse.json({ hasDashboard: Boolean(member?.businessId) }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
