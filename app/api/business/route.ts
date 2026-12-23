import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { ConflictError, cuerpoJson, getBusinessFromSession, handleApiError, requestIdFrom, requireRole, requireWritableBusinessPrincipal, ValidationError, withRequestId } from "@/lib/api-utils"
import { withBusinessAvatarUrl } from "@/lib/private-avatar"
import { normalizeBusinessLogo, removeStoredBusinessLogo, uploadBusinessLogo } from "@/lib/business-logo-storage"

const noStore = { headers: { "Cache-Control": "private, no-store" } }
const COLOR = /^#[0-9a-f]{6}$/i
/**
 * @openapi
 * /api/business:
 *   get:
 *     tags:
 *       - Business
 *     summary: Get business profile
 *     description: Returns the authenticated business profile. Requires an active session.
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: Business profile
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 business:
 *                   $ref: '#/components/schemas/Business'
 *       401:
 *         description: Unauthorized
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *   put:
 *     tags:
 *       - Business
 *     summary: Update business profile
 *     description: Updates the authenticated business data.
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name:
 *                 type: string
 *                 description: Business name
 *               brandColor:
 *                 type: string
 *                 description: Brand color in hexadecimal format
 *                 example: "#ff6b35"
 *               logoUrl:
 *                 type: string
 *                 nullable: true
 *                 description: PNG, JPEG or WebP data URL for the upload, or null to remove the logo.
 *     responses:
 *       200:
 *         description: Updated business
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 business:
 *                   $ref: '#/components/schemas/Business'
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
    return withRequestId(NextResponse.json({ business: await withBusinessAvatarUrl(prisma, business) }, noStore), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}

export async function PUT(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await requireWritableBusinessPrincipal()
    requireRole(user, "admin")
    const body = await cuerpoJson(request)

    if (body.name !== undefined && (!body.name || typeof body.name !== "string" || !body.name.trim())) {
      throw new ValidationError("Escribe el nombre del negocio")
    }
    // Los valores antiguos se pueden conservar al editar otros campos.
    if (body.brandColor !== undefined && body.brandColor !== business.brandColor &&
        (typeof body.brandColor !== "string" || !COLOR.test(body.brandColor))) {
      throw new ValidationError("El color debe ser hexadecimal, como #ff6b35")
    }
    for (const campo of ["nickname", "businessType", "address", "phone", "website", "instagram", "iconName", "stampIconName"]) {
      if (body[campo] !== undefined && body[campo] !== null && typeof body[campo] !== "string") throw new ValidationError(`${campo} debe ser texto`)
    }

    const logoChanged = body.logoUrl !== undefined && body.logoUrl !== business.logoUrl
    const uploadedLogo = logoChanged && body.logoUrl !== null && body.logoUrl !== ""
      ? await uploadBusinessLogo(business.id, await normalizeBusinessLogo(body.logoUrl))
      : null
    const updated = await prisma.business.update({
      where: { id: business.id, ...(logoChanged && { logoUrl: business.logoUrl }) },
      data: {
        ...(body.name?.trim() && { name: body.name.trim() }),
        ...(body.brandColor !== undefined && { brandColor: body.brandColor }),
        ...(logoChanged && { logoUrl: uploadedLogo }),
        ...(body.nickname !== undefined && { nickname: body.nickname?.trim() || null }),
        ...(body.businessType !== undefined && { businessType: body.businessType || null }),
        ...(body.address !== undefined && { address: body.address || null }),
        ...(body.phone !== undefined && { phone: body.phone || null }),
        ...(body.website !== undefined && { website: body.website || null }),
        ...(body.instagram !== undefined && { instagram: body.instagram || null }),
        ...(body.iconName !== undefined && { iconName: body.iconName || null }),
        ...(body.stampIconName !== undefined && { stampIconName: body.stampIconName || null }),
      },
    }).catch(async (error: unknown) => {
      await removeStoredBusinessLogo(business.id, uploadedLogo, requestId)
      if (logoChanged && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        throw new ConflictError("El logo cambió en otra sesión. Recarga antes de guardar")
      }
      throw error
    })
    if (logoChanged) await removeStoredBusinessLogo(business.id, business.logoUrl, requestId)

    return withRequestId(NextResponse.json({ business: await withBusinessAvatarUrl(prisma, updated) }, noStore), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
