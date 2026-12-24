import { NextRequest, NextResponse } from "next/server"
import { getOpenApiSpec } from "@/lib/openapi"
import { getBusinessFromSession, handleApiError, requestIdFrom, requireRole, withRequestId } from "@/lib/api-utils"

/**
 * @openapi
 * /api/openapi:
 *   get:
 *     tags: [System]
 *     summary: OpenAPI contract (admin only)
 *     security: [{ cookieAuth: [] }]
 *     responses:
 *       200: { description: OpenAPI 3.1 document }
 */
export async function GET(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const { user } = await getBusinessFromSession()
    requireRole(user, "admin")
    return withRequestId(NextResponse.json(getOpenApiSpec(), { headers: { "Cache-Control": "private, no-store" } }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
