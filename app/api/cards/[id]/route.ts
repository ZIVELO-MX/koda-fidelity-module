import { withSerializableRetry } from "@/lib/serializable-retry"
import { primaryReplacement, requireCardChangeConfirmation } from "@/lib/card-change-confirmation"
import { motivoNoDisponible } from "@/lib/alta-estados"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cuerpoJson, ForbiddenError, getBusinessFromSession, handleApiError, NotFoundError, requestIdFrom, requireActivatedBusiness, requireRole, requireWritableBusinessPrincipal, ValidationError, withRequestId } from "@/lib/api-utils"
import { getEntitlements, persistPrimaryCardPreference, resolveEffectiveEntitlements, resolvePrimaryCard, syncExpiredEntitlements } from "@/lib/account-lifecycle"
import { isAutomaticProExpiryEnabled, isEmailConfirmationRequired } from "@/lib/config"
import { resolveFinish, resolveTheme } from "@/lib/card-themes"
import { validarCamposDeTarjeta } from "@/lib/campos-de-tarjeta"

/**
 * @openapi
 * /api/cards/{id}:
 *   get:
 *     tags:
 *       - Cards
 *     summary: Get loyalty card
 *     description: Returns public loyalty card details without requiring authentication.
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Card ID
 *     responses:
 *       200:
 *         description: Public card details or an availability response
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 card:
 *                   type: object
 *                   properties:
 *                     available:
 *                       type: boolean
 *                     requiresEmailConfirmation:
 *                       type: boolean
 *                       description: Email confirmation policy for available cards
 *                     reason:
 *                       type: string
 *                       enum: [vencida, no-disponible]
 *                     id:
 *                       type: string
 *                     name:
 *                       type: string
 *                     description:
 *                       type: string
 *                       nullable: true
 *                     reward:
 *                       type: string
 *                     stampsRequired:
 *                       type: integer
 *                     brandColor:
 *                       type: string
 *                     textColor:
 *                       type: string
 *                       enum: [AUTO, DARK, LIGHT]
 *                     iconName:
 *                       type: string
 *                       nullable: true
 *                     stampIconName:
 *                       type: string
 *                       nullable: true
 *                     expiresAt:
 *                       type: string
 *                       format: date-time
 *                       nullable: true
 *                     businessName:
 *                       type: string
 *                     businessBrandColor:
 *                       type: string
 *                     businessLogoUrl:
 *                       type: string
 *                       nullable: true
 *       404:
 *         description: Card not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *   put:
 *     tags:
 *       - Cards
 *     summary: Update loyalty card
 *     description: Updates an existing card. Requires ownership of the business.
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Card ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *               reward:
 *                 type: string
 *               stampsRequired:
 *                 type: integer
 *               brandColor:
 *                 type: string
 *               textColor:
 *                 type: string
 *                 enum: [AUTO, DARK, LIGHT]
 *               themeId:
 *                 type: string
 *                 nullable: true
 *               isPrimary:
 *                 type: boolean
 *                 description: Save or clear the preferred Lite card. Lite accounts must always keep a primary card.
 *               iconName:
 *                 type: string
 *                 nullable: true
 *               stampIconName:
 *                 type: string
 *                 nullable: true
 *               description:
 *                 type: string
 *                 nullable: true
 *               expiresAt:
 *                 type: string
 *                 format: date-time
 *                 nullable: true
 *     responses:
 *       200:
 *         description: Updated card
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
 *       404:
 *         description: Card not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *   delete:
 *     tags:
 *       - Cards
 *     summary: Delete loyalty card
 *     description: Deletes a card and all associated customers. Requires ownership of the business.
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Card ID
 *     responses:
 *       200:
 *         description: Deleted card
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: Card not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const requestId = requestIdFrom(request)
  try {
    const { id } = await params

    if (isAutomaticProExpiryEnabled()) {
      const owner = await prisma.loyaltyCard.findUnique({ where: { id }, select: { businessId: true, status: true } })
      if (!owner || owner.status === "DRAFT") throw new NotFoundError("Loyalty card not found")
      await syncExpiredEntitlements(prisma, owner.businessId)
    }

    const card = await prisma.loyaltyCard.findUnique({
      where: { id },
      include: {
        business: {
          select: { name: true, brandColor: true, logoUrl: true, iconName: true, website: true, instagram: true },
        },
        milestoneRewards: {
          orderBy: { stampNumber: "asc" },
        },
        effectiveTheme: { select: { code: true } },
      },
    })

    if (!card) {
      throw new NotFoundError("Tarjeta no encontrada")
    }
    if (card.status === "DRAFT") {
      throw new NotFoundError("Tarjeta no encontrada")
    }

    const reason = motivoNoDisponible(card)
    if (reason) return withRequestId(NextResponse.json({ card: { available: false, reason } }), requestId)

    return withRequestId(NextResponse.json({
      card: {
        available: true,
        requiresEmailConfirmation: isEmailConfirmationRequired(),
        id: card.id,
        name: card.name,
        description: card.description,
        reward: card.reward,
        stampsRequired: card.stampsRequired,
        brandColor: card.brandColor,
        iconName: card.iconName,
        textColor: card.textColor,
        effectiveFinishCode: card.effectiveFinishCode,
        effectiveTheme: card.effectiveTheme ? { code: card.effectiveTheme.code } : null,
        stampIconName: card.stampIconName,
        expiresAt: card.expiresAt,
        businessName: card.business.name,
        businessBrandColor: card.business.brandColor,
        businessLogoUrl: card.business.logoUrl,
        businessIconName: card.business.iconName,
        businessWebsite: card.business.website,
        businessInstagram: card.business.instagram,
        milestoneRewards: card.milestoneRewards.map(m => ({
          id: m.id, stampNumber: m.stampNumber, label: m.label, iconName: m.iconName, probability: m.probability,
        })),
      },
    }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await requireWritableBusinessPrincipal()
    await requireActivatedBusiness(business.id)
    requireRole(user, "admin")
    const { id } = await params

    const body = await cuerpoJson(request)
    await syncExpiredEntitlements(prisma, business.id)

    const card = await withSerializableRetry(() => prisma.$transaction(async tx => {
      const existing = await tx.loyaltyCard.findUnique({
        where: { id },
        include: { milestoneRewards: { select: { id: true } } },
      })
      if (!existing || existing.businessId !== business.id) {
        throw new NotFoundError("Tarjeta no encontrada")
      }

      validarCamposDeTarjeta(body, existing.brandColor)

      if (body.name !== undefined && (!body.name || typeof body.name !== "string" || !body.name.trim())) {
        throw new ValidationError("Escribe el nombre de la tarjeta")
      }
      if (body.reward !== undefined && (!body.reward || typeof body.reward !== "string" || !body.reward.trim())) {
        throw new ValidationError("Escribe la recompensa")
      }
      if (body.stampsRequired !== undefined) {
        const s = Number(body.stampsRequired)
        if (!Number.isInteger(s) || s < 1 || s > 100) throw new ValidationError("Los sellos para la recompensa deben ser entre 1 y 100")
      }
      if (body.textColor !== undefined && !["AUTO", "DARK", "LIGHT"].includes(String(body.textColor))) {
        throw new ValidationError("textColor must be AUTO, DARK, or LIGHT")
      }
      if (body.isPrimary !== undefined && typeof body.isPrimary !== "boolean") {
        throw new ValidationError("isPrimary must be a boolean")
      }

      const stampsRequired = body.stampsRequired !== undefined ? Number(body.stampsRequired) : existing.stampsRequired

      const subscription = await tx.subscription.findFirst({
        where: { businessId: business.id, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
      })
      if (!subscription) throw new ForbiddenError("La cuenta necesita un plan activo para editar tarjetas")
      const plan = resolveEffectiveEntitlements(subscription).plan
      const reward = body.reward?.trim() ?? existing.reward
      const updatesOpenCycles = stampsRequired !== existing.stampsRequired || reward !== existing.reward
      const hasProgress = updatesOpenCycles && await tx.customer.findFirst({
        where: { cardId: id, OR: [{ stamps: { gt: 0 } }, { currentCycle: { is: { redeemedAt: null, balance: { gt: 0 } } } }] },
        select: { id: true },
      })
      const currentPrimary = plan === "LITE" && body.isPrimary === true
        ? await resolvePrimaryCard(tx, business.id, null, plan)
        : null
      requireCardChangeConfirmation(
        request.headers.get("X-Confirm-Card-Change"),
        hasProgress ? {
          key: JSON.stringify([id, existing.stampsRequired, existing.reward, stampsRequired, reward]),
          message: "La nueva meta y recompensa se aplicarán a los ciclos abiertos. Subir la meta puede impedir un canje que ya estaba disponible; bajarla puede habilitarlo de inmediato. Los sellos y premios ya otorgados se conservan.",
        } : null,
        primaryReplacement(currentPrimary, id),
      )
      const finish = body.finishCode === undefined ? undefined : resolveFinish(body.finishCode, plan)
      const theme = body.themeId !== undefined
        ? await resolveTheme(tx, typeof body.themeId === "string" ? body.themeId : undefined, plan)
        : null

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

        const incomingIds = body.milestoneRewards.filter((m: { id?: string }) => m.id).map((m: { id: string }) => m.id)
        const toDelete = existing.milestoneRewards.filter(m => !incomingIds.includes(m.id)).map(m => m.id)

        if (toDelete.length > 0) {
          await tx.milestoneReward.deleteMany({ where: { id: { in: toDelete }, cardId: id } })
        }
        // El índice único (cardId, stampNumber) se revisa fila por fila: cada
        // UPDATE chocaba con la que aún tenía ese número, e intercambiar dos
        // sorpresas daba P2002. Se liberan en negativo y el bucle las reasigna.
        await tx.milestoneReward.updateMany({ where: { cardId: id }, data: { stampNumber: { multiply: -1 } } })
        for (const m of body.milestoneRewards) {
          if (m.id && incomingIds.includes(m.id)) {
            const updated = await tx.milestoneReward.updateMany({
              where: { id: m.id, cardId: id },
              data: { stampNumber: m.stampNumber, label: m.label.trim(), iconName: m.iconName || null, probability: m.probability },
            })
            if (updated.count !== 1) throw new NotFoundError("Sorpresa no encontrada")
          } else {
            await tx.milestoneReward.create({
              data: { cardId: id, stampNumber: m.stampNumber, label: m.label.trim(), iconName: m.iconName || null, probability: m.probability },
            })
          }
        }
      }

      const updatedCard = await tx.loyaltyCard.update({
        where: { id },
        data: {
          ...(body.name?.trim() && { name: body.name.trim() }),
          ...(body.reward?.trim() && { reward: body.reward.trim() }),
          ...(body.stampsRequired !== undefined && { stampsRequired }),
          ...(body.brandColor !== undefined && { brandColor: body.brandColor }),
          ...(body.textColor !== undefined && { textColor: body.textColor }),
          ...(body.iconName !== undefined && { iconName: body.iconName || null }),
          ...(body.stampIconName !== undefined && { stampIconName: body.stampIconName || null }),
          ...(body.description !== undefined && { description: body.description?.trim() || null }),
          ...(body.expiresAt !== undefined && { expiresAt: body.expiresAt ? new Date(body.expiresAt) : null }),
          ...finish,
          ...(theme && { selectedThemeId: theme.selectedThemeId, effectiveThemeId: theme.effectiveThemeId }),
        },
        include: { milestoneRewards: { orderBy: { stampNumber: "asc" } } },
      })

      if (body.isPrimary !== undefined) {
        await persistPrimaryCardPreference(tx, {
          businessId: business.id,
          subscription,
          cardId: id,
          plan,
          isPrimary: body.isPrimary,
        })
      }

      const latest = await tx.cardConfiguration.findFirst({ where: { cardId: id }, orderBy: { version: "desc" } })
      const milestones = updatedCard.milestoneRewards.map(m => ({ stampNumber: m.stampNumber, label: m.label, iconName: m.iconName, probability: m.probability }))
      const changed = !latest || latest.stampsRequired !== updatedCard.stampsRequired || latest.reward !== updatedCard.reward || JSON.stringify(latest.milestones) !== JSON.stringify(milestones)
      const configuration = changed
        ? await tx.cardConfiguration.create({
            data: { cardId: id, version: (latest?.version ?? 0) + 1, stampsRequired: updatedCard.stampsRequired, reward: updatedCard.reward, milestones },
          })
        : latest
      if (updatesOpenCycles && configuration) {
        const open = { cardId: id, redeemedAt: null }
        await tx.loyaltyCycle.updateMany({ where: open, data: { configurationId: configuration.id } })
        await tx.loyaltyCycle.updateMany({
          where: { ...open, balance: { lt: updatedCard.stampsRequired }, completedAt: { not: null } },
          data: { completedAt: null },
        })
        await tx.loyaltyCycle.updateMany({
          where: { ...open, balance: { gte: updatedCard.stampsRequired }, completedAt: null },
          data: { completedAt: new Date() },
        })
      }
      return updatedCard
    }, { isolationLevel: "Serializable" }))

    return withRequestId(NextResponse.json({ card: { ...card, themeLocked: Boolean((card.selectedThemeId && card.selectedThemeId !== card.effectiveThemeId) || card.selectedFinishCode !== card.effectiveFinishCode) }, milestoneRewards: card.milestoneRewards }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await requireWritableBusinessPrincipal()
    requireRole(user, "admin")
    const { id } = await params

    const existing = await prisma.loyaltyCard.findUnique({ where: { id } })
    if (!existing || existing.businessId !== business.id) {
      throw new NotFoundError("Tarjeta no encontrada")
    }

    const permanent = new URL(request.url).searchParams.get("permanent") === "true"
    await prisma.$transaction(async (tx) => {
      if (permanent) {
        await tx.loyaltyCard.delete({ where: { id } })
      } else {
        await tx.loyaltyCard.update({ where: { id }, data: { isActive: false, status: "ARCHIVED" } })
      }
      // Con Lite, si se va la única activa, entra la bloqueada más antigua. Sin
      // esto el negocio se quedaba sin ninguna tarjeta que aceptara clientes.
      if (existing.status !== "ACTIVE") return
      const { plan, subscription } = await getEntitlements(tx, business.id)
      // Sin suscripción activa no hay acceso (PR #152): no se activa ninguna.
      if (plan !== "LITE" || !subscription) return
      if (await tx.loyaltyCard.count({ where: { businessId: business.id, status: "ACTIVE" } }) > 0) return
      const siguiente = await tx.loyaltyCard.findFirst({ where: { businessId: business.id, status: "LOCKED_BY_PLAN" }, orderBy: { createdAt: "asc" }, select: { id: true } })
      if (siguiente) await tx.loyaltyCard.update({ where: { id: siguiente.id }, data: { isActive: true, isLite: true, status: "ACTIVE" } })
      if (subscription) await tx.subscription.update({ where: { id: subscription.id }, data: { liteCardId: siguiente?.id ?? null } })
    })

    return withRequestId(NextResponse.json({ success: true }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
