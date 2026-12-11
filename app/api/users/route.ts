import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { cuerpoJson, getBusinessFromSession, handleApiError, requestIdFrom, requireRole, requireWritableBusinessPrincipal, ValidationError, withRequestId } from "@/lib/api-utils"

/**
 * @openapi
 * /api/users:
 *   get:
 *     tags: [Users]
 *     summary: List business users
 *     security: [{ cookieAuth: [] }]
 *     responses: { 200: { description: User list } }
 *   post:
 *     tags: [Users]
 *     summary: Invite a business user
 *     security: [{ cookieAuth: [] }]
 *     responses: { 202: { description: Invitation created } }
 */
import { createAdminClient } from "@/lib/supabase-admin"
import { createInvitationToken, enforceRateLimit, normalizeEmail } from "@/lib/auth-security"
import { sendSecureInviteEmail } from "@/lib/invite-email"
import { isAmplifyDeployment } from "@/lib/config"

export async function GET(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await getBusinessFromSession()
    requireRole(user, "admin")

    const users = await prisma.user.findMany({
      where: { businessId: business.id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
      },
    })
    const invitations = await prisma.teamInvitation.findMany({
      where: { businessId: business.id }, orderBy: { createdAt: "desc" },
      select: { id: true, email: true, name: true, role: true, status: true, expiresAt: true, createdAt: true },
    })

    return withRequestId(NextResponse.json({ users, invitations }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}

export async function POST(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await requireWritableBusinessPrincipal()
    requireRole(user, "admin")
    if (isAmplifyDeployment) {
      return withRequestId(NextResponse.json({ error: "Funcionalidad no disponible en Amplify" }, { status: 501 }), requestId)
    }

    const body = await cuerpoJson(request)
    const { name, role } = body
    const email = typeof body.email === "string" ? normalizeEmail(body.email) : ""

    if (!email || typeof email !== "string" || !email.includes("@")) {
      throw new ValidationError("Escribe un correo electrónico válido")
    }
    if (!name || typeof name !== "string" || !name.trim()) {
      throw new ValidationError("Escribe el nombre de la persona")
    }
    if (role !== "admin" && role !== "sellador") {
      throw new ValidationError("Selecciona Administrador o Sellador")
    }

    const memberLimit = parseInt(process.env.TEAM_MEMBER_LIMIT ?? "3", 10)
    await enforceRateLimit("invitation-business", business.id, 10, 60 * 60 * 1000)
    await enforceRateLimit("invitation-recipient", email, 3, 60 * 60 * 1000)
    await enforceRateLimit("invitation-ip", request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown", 20, 60 * 60 * 1000)
    // Las invitaciones vigentes ocupan lugar. Si no, se mandaban más que plazas y
    // los últimos en aceptar chocaban con el límite. La de este mismo correo no
    // cuenta, porque la nueva la reemplaza.
    const [memberCount, pendingCount] = await Promise.all([
      prisma.user.count({ where: { businessId: business.id } }),
      prisma.teamInvitation.count({ where: { businessId: business.id, status: "pending", expiresAt: { gt: new Date() }, email: { not: email } } }),
    ])
    if (memberCount + pendingCount >= memberLimit) {
      throw new ValidationError(`El equipo ya ocupa sus ${memberLimit} lugares, contando las invitaciones pendientes.`)
    }

    const existing = await prisma.user.findUnique({ where: { email } })
    if (existing) {
      throw new ValidationError("Ya existe un usuario con ese correo")
    }

    const { token, tokenHash } = createInvitationToken()
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000)
    const invitation = await prisma.teamInvitation.create({
      data: { email, name: name.trim(), role, tokenHash, expiresAt, businessId: business.id, invitedById: user.id },
      select: { id: true, email: true, name: true, role: true, status: true, expiresAt: true, createdAt: true },
    })
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000"
    const supabase = createAdminClient()
    const callbackTarget = `${baseUrl}/auth/callback?next=${encodeURIComponent(`/invite?token=${token}`)}`
    // Si el correo no sale por cualquier camino, la invitación no puede quedar
    // pendiente: ocuparía un lugar y nadie la recibiría.
    try {
      const { data: invitationData, error: authError } = await supabase.auth.admin.inviteUserByEmail(email, {
        redirectTo: callbackTarget,
        data: { name: name.trim() },
      })

      if (authError) {
        if (!authError.message.includes("already been registered")) throw new Error(authError.message)
        const { data: link, error: linkError } = await supabase.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo: callbackTarget } })
        if (linkError || !link.properties?.action_link) throw new Error(linkError?.message || "Could not create invitation link")
        await sendSecureInviteEmail({ email, name: name.trim(), businessName: business.name, url: link.properties.action_link })
      }
      if (invitationData.user?.id) {
        await prisma.teamInvitation.update({ where: { id: invitation.id }, data: { authUserId: invitationData.user.id } })
      }
    } catch (error) {
      await prisma.teamInvitation.update({ where: { id: invitation.id }, data: { status: "delivery_failed" } })
      throw error
    }
    // Reinvitar deja una sola vigente por correo: la anterior ya no sirve.
    await prisma.teamInvitation.updateMany({ where: { businessId: business.id, email, status: "pending", id: { not: invitation.id } }, data: { status: "replaced" } })
    return withRequestId(NextResponse.json({ invitation }, { status: 202 }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
