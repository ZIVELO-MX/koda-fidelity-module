import { NextRequest, NextResponse } from "next/server"
import { ConflictError, cuerpoJson, handleApiError, requestIdFrom, requireRole, requireWritableBusinessPrincipal, ValidationError, withRequestId } from "@/lib/api-utils"
import { RUTA_INVITACION } from "@/lib/alta-estados"
import { normalizeEmail } from "@/lib/auth-security"
import { inviteToCore } from "@/lib/core-team"
import { siteConfig } from "@/lib/site-config"
import { readTeam, teamMemberLimit } from "@/lib/team"

/**
 * @openapi
 * /api/invitations:
 *   post:
 *     tags: [Users]
 *     summary: Create a single-use link that adds a person to the team
 *     security: [{ cookieAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [email, role]
 *             properties:
 *               email: { type: string, format: email }
 *               role: { type: string, enum: [admin, sellador] }
 *     responses:
 *       201: { description: Invitation created }
 *       409: { description: The team is full }
 */
export async function POST(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await requireWritableBusinessPrincipal()
    requireRole(user, "admin")
    const body = await cuerpoJson(request)
    const email = typeof body.email === "string" ? normalizeEmail(body.email) : ""
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw new ValidationError("Escribe un correo electrónico válido")
    if (body.role !== "admin" && body.role !== "sellador") throw new ValidationError("Selecciona Administrador o Sellador")

    const { users, invitations } = await readTeam(business.id)
    if (users.some(member => member.email && normalizeEmail(member.email) === email)) throw new ConflictError("Esa persona ya está en tu equipo")
    if (users.length + invitations.filter(invite => invite.email !== email).length >= teamMemberLimit()) {
      throw new ConflictError("Llegaste al límite de personas de tu equipo, contando las invitaciones pendientes")
    }
    const { id, token, expiresAt } = await inviteToCore(business.id, email, body.role)
    // Después de «#», el código no llega a los registros de ningún servidor.
    const url = `${new URL(RUTA_INVITACION, siteConfig.url).href}#${token}`
    return withRequestId(NextResponse.json({ invitation: { id, email, role: body.role, expiresAt }, url }, { status: 201 }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
