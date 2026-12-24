import { NextRequest, NextResponse } from "next/server"
import { getBusinessFromSession, handleApiError, requestIdFrom, requireRole, withRequestId } from "@/lib/api-utils"
import { readTeam } from "@/lib/team"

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
    return withRequestId(NextResponse.json(await readTeam(business.id)), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
