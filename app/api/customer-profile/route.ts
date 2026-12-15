import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cuerpoJson, getAccountPrincipal, handleApiError, NotFoundError, requestIdFrom, ValidationError, withRequestId } from "@/lib/api-utils"
import { createCustomerProfile } from "@/lib/account-lifecycle"
import { withCustomerAvatarUrl } from "@/lib/private-avatar"

const noStore = { headers: { "Cache-Control": "private, no-store" } }

/**
 * @openapi
 * /api/customer-profile:
 *   get:
 *     tags: [Customer]
 *     summary: Get the authenticated customer profile
 *     security: [{ cookieAuth: [] }]
 *     responses: { 200: { description: Customer profile } }
 *   put:
 *     tags: [Customer]
 *     summary: Create or update the customer profile
 *     security: [{ cookieAuth: [] }]
 *     responses: { 200: { description: Customer profile } }
 *   patch:
 *     tags: [Customer]
 *     summary: Update customer profile fields
 *     security: [{ cookieAuth: [] }]
 *     responses: { 200: { description: Customer profile } }
 */

export async function GET(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const principal = await getAccountPrincipal()
    const profile = await prisma.customerProfile.findUnique({ where: { authUserId: principal.id } })
    return withRequestId(NextResponse.json({ profile: await withCustomerAvatarUrl(profile) }, noStore), requestId)
  } catch (error) { return withRequestId(handleApiError(error, requestId), requestId) }
}

export async function PUT(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const principal = await getAccountPrincipal()
    const body = await cuerpoJson(request)
    if (typeof body.name !== "string" || !body.name.trim()) throw new ValidationError("Nombre requerido")
    if (body.name.trim().length > 120) throw new ValidationError("El nombre puede tener hasta 120 caracteres")
    const profile = await createCustomerProfile(prisma, { authUserId: principal.id, email: principal.email ?? "", name: body.name })
    return withRequestId(NextResponse.json({ profile: await withCustomerAvatarUrl(profile) }, noStore), requestId)
  } catch (error) { return withRequestId(handleApiError(error, requestId), requestId) }
}

export async function PATCH(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const principal = await getAccountPrincipal()
    const body = await cuerpoJson(request)
    if (body.avatarRingColor !== undefined && (typeof body.avatarRingColor !== "string" || !/^#[0-9a-f]{6}$/i.test(body.avatarRingColor))) {
      throw new ValidationError("El color del marco debe ser hexadecimal")
    }
    // Igual que PUT: el nombre no puede quedar vacío.
    if (body.name !== undefined && (typeof body.name !== "string" || !body.name.trim())) throw new ValidationError("Nombre requerido")
    if (body.name !== undefined && body.name.trim().length > 120) throw new ValidationError("El nombre puede tener hasta 120 caracteres")
    // Sin perfil, `update` lanzaba P2025 y se respondía 500.
    if (!await prisma.customerProfile.findUnique({ where: { authUserId: principal.id }, select: { id: true } })) throw new NotFoundError("Perfil de cliente no encontrado")
    const profile = await prisma.customerProfile.update({ where: { authUserId: principal.id }, data: { ...(body.name !== undefined && { name: body.name.trim() }), ...(body.avatarRingColor !== undefined && { avatarRingColor: body.avatarRingColor }) } })
    return withRequestId(NextResponse.json({ profile: await withCustomerAvatarUrl(profile) }, noStore), requestId)
  } catch (error) { return withRequestId(handleApiError(error, requestId), requestId) }
}
