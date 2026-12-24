import { NextRequest, NextResponse } from "next/server"
import { cuerpoJson, getAccountPrincipal, handleApiError, requestIdFrom, ValidationError, withRequestId } from "@/lib/api-utils"
import { acceptCoreInvitation } from "@/lib/core-team"

/**
 * @openapi
 * /api/invitations/accept:
 *   post:
 *     tags: [Users]
 *     summary: Join a team with a single-use code
 *     security: [{ cookieAuth: [] }]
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
 *       200: { description: The account joined the team }
 *       403: { description: The invitation is for another email }
 *       404: { description: The invitation expired or was already used }
 *       409: { description: The account already belongs to a business }
 */
export async function POST(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    await getAccountPrincipal()
    const { token } = await cuerpoJson(request)
    if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) throw new ValidationError("Abre de nuevo el enlace de la invitación")
    // La siguiente petición copia la membresía de Core y abre el panel.
    await acceptCoreInvitation(token)
    return withRequestId(NextResponse.json({ success: true }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
