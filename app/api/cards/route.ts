import { withSerializableRetry } from "@/lib/serializable-retry"
import { primaryReplacement, requireCardChangeConfirmation } from "@/lib/card-change-confirmation"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cuerpoJson, ForbiddenError, getBusinessFromSession, handleApiError, requestIdFrom, requireActivatedBusiness, requireRole, requireWritableBusinessPrincipal, ValidationError, withRequestId } from "@/lib/api-utils"
import { persistPrimaryCardPreference, resolveEffectiveEntitlements, resolveNewCardPrimarySelection, resolvePrimaryCard, syncExpiredEntitlements } from "@/lib/account-lifecycle"
import { resolveFinish, resolveTheme } from "@/lib/card-themes"
import { validarCamposDeTarjeta } from "@/lib/campos-de-tarjeta"
import type { CardSummary } from "@/lib/fidelity-contracts"

/**
 * @openapi
 * /api/cards:
 *   get:
 *     tags:
 *       - Cards
 *     summary: List loyalty cards
 *     description: Returns all loyalty cards for the authenticated business with statistics.
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Card list
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 cards:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/LoyaltyCardWithStats'
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *   post:
 *     tags:
 *       - Cards
 *     summary: Create loyalty card
 *     description: Creates a new loyalty card for the business.
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - reward
 *             properties:
 *               name:
 *                 type: string
 *                 description: Card name
 *               reward:
 *                 type: string
 *                 description: Reward on completion
 *               stampsRequired:
 *                 type: integer
 *                 description: Required stamps (1-100)
 *                 default: 10
 *               brandColor:
 *                 type: string
 *                 description: Brand color in hexadecimal format
 *               textColor:
 *                 type: string
 *                 enum: [AUTO, DARK, LIGHT]
 *                 default: LIGHT
 *               iconName:
 *                 type: string
 *                 nullable: true
 *               stampIconName:
 *                 type: string
 *                 nullable: true
 *               themeId:
 *                 type: string
 *                 description: Selected theme ID or code
 *               isPrimary:
 *                 type: boolean
 *                 description: Save this as the preferred Lite card; when omitted, the first card becomes primary.
 *               description:
 *                 type: string
 *                 description: Optional description
 *               expiresAt:
 *                 type: string
 *                 format: date-time
 *                 description: Optional expiration date
 *     responses:
 *       201:
 *         description: Created card
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 card:
 *                   $ref: '#/components/schemas/LoyaltyCard'
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
export async function GET(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await getBusinessFromSession()
    requireRole(user, "admin")
    await syncExpiredEntitlements(prisma, business.id)

    const cards = await prisma.loyaltyCard.findMany({
      where: { businessId: business.id, isActive: true, status: "ACTIVE" },
      include: {
        _count: { select: { customers: { where: { isActive: true } } } },
        selectedTheme: { select: { id: true, code: true, plan: true } },
        effectiveTheme: { select: { id: true, code: true, plan: true } },
      },
      orderBy: { createdAt: "desc" },
    })
    // Se sumaba el saldo abierto de cada cliente, que vuelve a 0 al canjear:
    // el total acumulado son los sellos dados.
    const sellos = await prisma.stampLog.groupBy({ by: ["cardId"], where: { businessId: business.id, type: "stamp", cardId: { in: cards.map((card) => card.id) } }, _count: { _all: true } })
    const sellosPorTarjeta = new Map(sellos.map((fila) => [fila.cardId, fila._count._all]))

    const result: CardSummary[] = cards.map((card) => ({
      id: card.id,
      name: card.name,
      description: card.description,
      reward: card.reward,
      stampsRequired: card.stampsRequired,
      brandColor: card.brandColor,
      textColor: card.textColor,
      iconName: card.iconName,
      stampIconName: card.stampIconName,
      isActive: card.isActive,
      status: card.status,
      selectedFinishCode: card.selectedFinishCode,
      effectiveFinishCode: card.effectiveFinishCode,
      selectedThemeId: card.selectedThemeId,
      effectiveThemeId: card.effectiveThemeId,
      selectedTheme: card.selectedTheme,
      effectiveTheme: card.effectiveTheme,
      themeLocked: Boolean((card.selectedTheme && card.selectedTheme.plan === "PRO" && card.selectedThemeId !== card.effectiveThemeId) || card.selectedFinishCode !== card.effectiveFinishCode),
      expiresAt: card.expiresAt,
      createdAt: card.createdAt,
      updatedAt: card.updatedAt,
      customers: card._count.customers,
      totalStamps: sellosPorTarjeta.get(card.id) ?? 0,
    }))

    return withRequestId(NextResponse.json({ cards: result }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}

export async function POST(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await requireWritableBusinessPrincipal()
    await requireActivatedBusiness(business.id)
    requireRole(user, "admin")

    const body = await cuerpoJson(request)
    validarCamposDeTarjeta(body, business.brandColor)

    if (body.textColor !== undefined && !["AUTO", "DARK", "LIGHT"].includes(String(body.textColor))) {
      throw new ValidationError("textColor must be AUTO, DARK, or LIGHT")
    }
    if (body.isPrimary !== undefined && typeof body.isPrimary !== "boolean") {
      throw new ValidationError("isPrimary must be a boolean")
    }

    if (!body.name || typeof body.name !== "string" || !body.name.trim()) {
      throw new ValidationError("Escribe el nombre de la tarjeta")
    }
    if (!body.reward || typeof body.reward !== "string" || !body.reward.trim()) {
      throw new ValidationError("Escribe la recompensa")
    }

    const stampsRequired = typeof body.stampsRequired === "number" ? body.stampsRequired : 10
    if (stampsRequired < 1 || stampsRequired > 100) {
      throw new ValidationError("Los sellos para la recompensa deben ser entre 1 y 100")
    }

    if (body.milestoneRewards !== undefined) {
      if (!Array.isArray(body.milestoneRewards)) {
        throw new ValidationError("milestoneRewards must be an array")
      }
      for (const m of body.milestoneRewards) {
        if (m.stampNumber < 1 || m.stampNumber > stampsRequired) {
          throw new ValidationError(`El sello ${m.stampNumber} está fuera de la tarjeta (1 a ${stampsRequired})`)
        }
        if (!m.label || typeof m.label !== "string" || !m.label.trim()) {
          throw new ValidationError("Escribe el nombre de cada sorpresa")
        }
        if (typeof m.probability !== "number" || m.probability < 0 || m.probability > 100) {
          throw new ValidationError("La probabilidad debe estar entre 0 y 100")
        }
      }
      const seen = new Set<number>()
      for (const m of body.milestoneRewards) {
        if (seen.has(m.stampNumber)) {
          throw new ValidationError(`Hay dos sorpresas en el sello ${m.stampNumber}`)
        }
        seen.add(m.stampNumber)
      }
    }

    await syncExpiredEntitlements(prisma, business.id)
    const card = await withSerializableRetry(() => prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.findFirst({
        where: { businessId: business.id, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
      })
      if (!subscription) throw new ForbiddenError("La cuenta necesita un plan activo para crear tarjetas")

      const plan = resolveEffectiveEntitlements(subscription).plan
      const currentPrimary = await resolvePrimaryCard(tx, business.id, plan === "LITE" ? null : subscription.liteCardId, plan)
      const primarySelection = resolveNewCardPrimarySelection(plan, currentPrimary?.id ?? null, body.isPrimary)
      if (plan === "LITE" && primarySelection.isPrimary) {
        requireCardChangeConfirmation(request.headers.get("X-Confirm-Card-Change"), primaryReplacement(currentPrimary))
      }
      const finish = resolveFinish(body.finishCode, plan)
      const theme = await resolveTheme(tx, typeof body.themeId === "string" ? body.themeId : undefined, plan)
      const created = await tx.loyaltyCard.create({
        data: {
          businessId: business.id,
          name: body.name.trim(),
          reward: body.reward.trim(),
          stampsRequired,
          brandColor: body.brandColor || business.brandColor,
          textColor: body.textColor ?? "LIGHT",
          iconName: body.iconName === undefined ? business.iconName || null : body.iconName || null,
          stampIconName: body.stampIconName ?? null,
          description: body.description?.trim() || null,
          expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
          selectedThemeId: theme.selectedThemeId,
          effectiveThemeId: theme.effectiveThemeId,
          ...finish,
          isActive: primarySelection.status === "ACTIVE",
          isLite: plan === "LITE" && primarySelection.isPrimary,
          status: primarySelection.status,
          milestoneRewards: body.milestoneRewards
            ? {
                create: body.milestoneRewards.map((m: { stampNumber: number; label: string; iconName?: string | null; probability: number }) => ({
                  stampNumber: m.stampNumber,
                  label: m.label.trim(),
                  iconName: m.iconName || null,
                  probability: m.probability,
                })),
              }
            : undefined,
        },
        include: { milestoneRewards: { orderBy: { stampNumber: "asc" } } },
      })

      if (primarySelection.isPrimary) {
        await persistPrimaryCardPreference(tx, {
          businessId: business.id,
          subscription,
          cardId: created.id,
          plan,
          isPrimary: true,
        })
      }

      const savedCard = await tx.loyaltyCard.findUniqueOrThrow({
        where: { id: created.id },
        include: { milestoneRewards: { orderBy: { stampNumber: "asc" } } },
      })
      return { ...savedCard, themeLocked: theme.themeLocked }
    }, { isolationLevel: "Serializable" }))

    return withRequestId(NextResponse.json({ card, milestoneRewards: card.milestoneRewards }, { status: 201 }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
