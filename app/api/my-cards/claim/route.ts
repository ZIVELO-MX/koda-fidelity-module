import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cuerpoJson, handleApiError, requestIdFrom, UnauthorizedError, ValidationError, withRequestId } from "@/lib/api-utils"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { redeemCustomerClaim } from "@/lib/customer-claim"
import { hasUsableCustomerEmail } from "@/lib/customer-session"

/**
 * @openapi
 * /api/my-cards/claim:
 *   post:
 *     tags: [Customer]
 *     summary: Link a membership to the signed-in account with a single-use code
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [token]
 *             properties:
 *               token: { type: string }
 *     responses:
 *       200: { description: Membership linked }
 *       404: { description: The code expired or was already used }
 *       409: { description: The account already has this card }
 */
export async function POST(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const { data: { user }, error } = await getCurrentAuthUser()
    if (error || !hasUsableCustomerEmail(user)) throw new UnauthorizedError()
    const { token } = await cuerpoJson(request)
    if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) throw new ValidationError("Escanea de nuevo el código del negocio")
    return withRequestId(NextResponse.json(await redeemCustomerClaim(prisma, token, user)), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
