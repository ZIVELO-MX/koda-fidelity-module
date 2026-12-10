import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cuerpoJson, getBusinessFromSession, handleApiError, requestIdFrom, requireRole, UnauthorizedError, ValidationError, withApiContext, withRequestId } from "@/lib/api-utils"
import { secretoValido } from "@/lib/auth-security"
import { activateManualSubscription, assertBusinessWritable, getEntitlements, syncExpiredEntitlements } from "@/lib/account-lifecycle"
import { manualSubscriptionSchema } from "@/lib/onboarding-contracts"

/**
 * @openapi
 * /api/subscription:
 *   get:
 *     tags: [Billing]
 *     summary: Get current manual subscription entitlements
 *     security: [{ cookieAuth: [] }]
 *     responses: { 200: { description: Subscription entitlements } }
 *   post:
 *     tags: [Billing]
 *     summary: Apply an internal manual subscription action
 *     responses: { 201: { description: Subscription updated } }
 */

export async function GET(request: NextRequest) {
  return withApiContext(request, async (requestId) => {
    const { business, user } = await getBusinessFromSession()
    // Trae la fila de facturación completa (importe, referencia externa).
    requireRole(user, "admin")
    return withRequestId(NextResponse.json({ entitlements: await syncExpiredEntitlements(prisma, business.id) }), requestId)
  })()
}

export async function POST(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    if (!secretoValido(request.headers.get("x-billing-internal-secret"), process.env.BILLING_INTERNAL_SECRET)) throw new UnauthorizedError()
    const body = await cuerpoJson(request)
    const parsed = manualSubscriptionSchema.safeParse(body)
    if (!parsed.success) throw new ValidationError("Suscripción manual inválida")
    const businessId = parsed.data.businessId
    await assertBusinessWritable(prisma, businessId)
    if (parsed.data.action === "cancel" || parsed.data.action === "past_due") {
      const status = parsed.data.action === "cancel" ? "CANCELED" : "PAST_DUE"
      // Sin suscripción activa no hay acceso: se bloquean todas las tarjetas no
      // archivadas, igual que `INACTIVO` en PR #152. Antes solo cambiaba el
      // estado y las tarjetas seguían activas y con acabados Pro.
      // ponytail: misma escritura que deactivateManualSubscription de #152;
      // cuando ambos estén en dev, esta ruta puede llamarla directamente.
      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.subscription.updateMany({ where: { businessId, status: "ACTIVE" }, data: { status } })
        await tx.loyaltyCard.updateMany({
          where: { businessId, status: { not: "ARCHIVED" } },
          data: { isActive: false, isLite: false, status: "LOCKED_BY_PLAN", effectiveThemeId: null, effectiveFinishCode: null },
        })
        return result
      })
      return withRequestId(NextResponse.json(parsed.data.action === "cancel" ? { canceled: updated.count } : { updated: updated.count }), requestId)
    }
    const subscription = await activateManualSubscription(prisma, { ...parsed.data, operator: request.headers.get("x-operator") ?? "internal", idempotencyKey: request.headers.get("idempotency-key") ?? undefined })
    return withRequestId(NextResponse.json({ subscription, entitlements: await getEntitlements(prisma, businessId) }, { status: 201 }), requestId)
  } catch (error) { return withRequestId(handleApiError(error, requestId), requestId) }
}
