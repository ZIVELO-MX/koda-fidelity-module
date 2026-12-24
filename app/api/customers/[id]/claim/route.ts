import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { handleApiError, requestIdFrom, requireRole, requireWritableBusinessPrincipal, withRequestId } from "@/lib/api-utils"
import { createCustomerClaim } from "@/lib/customer-claim"

/**
 * @openapi
 * /api/customers/{id}/claim:
 *   post:
 *     tags: [Customers]
 *     summary: Create a single-use code that links the membership to the customer's account
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       201: { description: Code created; it replaces the previous one }
 *       403: { description: Only an administrator can create it }
 *       404: { description: Customer not found }
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await requireWritableBusinessPrincipal()
    requireRole(user, "admin")
    const { id } = await params
    const claim = await createCustomerClaim(prisma, { customerId: id, businessId: business.id })
    return withRequestId(NextResponse.json(claim, { status: 201, headers: { "Cache-Control": "private, no-store" } }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
