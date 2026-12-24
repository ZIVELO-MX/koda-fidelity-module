import { NextRequest, NextResponse } from "next/server"
import { handleApiError, requestIdFrom, requireRole, requireWritableBusinessPrincipal, withRequestId } from "@/lib/api-utils"
import { cancelCoreInvitation } from "@/lib/core-team"

/**
 * @openapi
 * /api/invitations/{id}:
 *   delete:
 *     tags: [Users]
 *     summary: Cancel a pending invitation
 *     security: [{ cookieAuth: [] }]
 *     responses:
 *       200: { description: Invitation canceled }
 *       404: { description: The invitation no longer exists }
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await requireWritableBusinessPrincipal()
    requireRole(user, "admin")
    await cancelCoreInvitation(business.id, (await params).id)
    return withRequestId(NextResponse.json({ success: true }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
