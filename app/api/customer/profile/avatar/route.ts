import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { NextRequest, NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase-admin"
import { prisma } from "@/lib/prisma"
import { getAccountPrincipal, handleApiError, NotFoundError, ValidationError, requestIdFrom, withRequestId } from "@/lib/api-utils"
import { cleanupPendingCustomerAvatars, replaceCustomerAvatar } from "@/lib/account-lifecycle"
import { signPrivateAvatarPathWithClient, withCustomerAvatarUrl } from "@/lib/private-avatar"

const MAX_BYTES = 2 * 1024 * 1024

/**
 * @openapi
 * /api/customer/profile/avatar:
 *   put:
 *     tags: [Customer]
 *     summary: Upload a customer avatar
 *     security: [{ cookieAuth: [] }]
 *     responses: { 200: { description: Updated profile } }
 *   delete:
 *     tags: [Customer]
 *     summary: Remove a customer avatar
 *     security: [{ cookieAuth: [] }]
 *     responses: { 200: { description: Updated profile } }
 */

export async function PUT(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const principal = await getAccountPrincipal()
    const profile = await prisma.customerProfile.findUnique({ where: { authUserId: principal.id } })
    if (!profile) throw new NotFoundError("Perfil de cliente no encontrado")
    const form = await request.formData()
    const file = form.get("file")
    if (!(file instanceof File) || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new ValidationError("El avatar debe ser JPG, PNG o WEBP")
    if (file.size > MAX_BYTES) throw new ValidationError("El avatar no puede superar 2 MB")
    const bucket = process.env.SUPABASE_PRIVATE_AVATAR_BUCKET || "avatars"
    const path = `customer/${profile.id}/${randomUUID()}.webp`
    // El tipo lo declara el cliente: un archivo que no es imagen hacía lanzar a sharp y respondía 500.
    const output = await sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 16_000_000 }).resize(512, 512, { fit: "cover" }).webp().toBuffer()
      .catch(() => { throw new ValidationError("El avatar debe ser JPG, PNG o WEBP") })
    const admin = createAdminClient()
    const { error } = await admin.storage.from(bucket).upload(path, output, { contentType: "image/webp", upsert: false })
    if (error) throw error
    const updated = await replaceCustomerAvatar(prisma, profile.id, bucket, path)
    await cleanupPendingCustomerAvatars(prisma, profile.id)
    const avatarUrl = await signPrivateAvatarPathWithClient(admin, path, `customer/${profile.id}`)
    const { avatarPath: _avatarPath, ...publicProfile } = updated
    return withRequestId(NextResponse.json({ profile: { ...publicProfile, avatarUrl }, signedUrl: avatarUrl }, { headers: { "Cache-Control": "private, no-store" } }), requestId)
  } catch (error) { return withRequestId(handleApiError(error, requestId), requestId) }
}

export async function DELETE(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const principal = await getAccountPrincipal()
    const profile = await prisma.customerProfile.findUnique({ where: { authUserId: principal.id } })
    if (!profile) throw new NotFoundError("Perfil de cliente no encontrado")
    const updated = await prisma.customerProfile.update({ where: { id: profile.id }, data: { avatarPath: null } })
    if (profile.avatarPath) await prisma.avatarCleanupJob.create({ data: { profileId: profile.id, bucket: process.env.SUPABASE_PRIVATE_AVATAR_BUCKET || "avatars", storagePath: profile.avatarPath } })
    // El cliente pidió quitar su foto: el archivo se borra ahora, no queda en el bucket.
    await cleanupPendingCustomerAvatars(prisma, profile.id)
    return withRequestId(NextResponse.json({ profile: await withCustomerAvatarUrl(updated) }, { headers: { "Cache-Control": "private, no-store" } }), requestId)
  } catch (error) { return withRequestId(handleApiError(error, requestId), requestId) }
}
