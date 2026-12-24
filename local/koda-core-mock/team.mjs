// Reglas de acceso y equipo del contrato v1 de Koda Core, para los simuladores de
// Fidelity y Menu. Este archivo es igual en los dos repositorios.
import { randomBytes } from "node:crypto"

export const authPolicy = {
  passwordRules: [
    { label: "Mínimo 8 caracteres", pattern: "^[\\s\\S]{8,}$" },
    { label: "Una letra mayúscula (A–Z)", pattern: "[A-Z]" },
    { label: "Un carácter especial (!@#$%...)", pattern: "[^a-zA-Z0-9\\s]" },
  ],
  emailConfirmationRequired: false,
}

const route = /^\/v1\/businesses\/([A-Za-z0-9_-]{1,120})\/(members|invitations)(?:\/([A-Za-z0-9_-]{1,128}))?$/
const roles = new Set(["admin", "member"])
const week = 7 * 24 * 60 * 60_000
const reply = (status, body) => ({ status, body })

/** Devuelve `{ status, body }`, o null si la ruta no es del equipo. */
export function teamReply({ method, pathname, trusted, account, email, body, state, save }) {
  const accept = pathname === "/v1/invitations/accept"
  const [, businessId, collection, id] = route.exec(pathname) ?? []
  if (!accept && !businessId) return null
  const allowed = accept || (collection === "invitations" && !id) ? ["POST"]
    : collection === "invitations" ? ["DELETE"] : id ? ["PUT", "DELETE"] : ["GET"]
  if (!allowed.includes(method)) return reply(405, { error: "METHOD_NOT_ALLOWED" })
  if (method !== "GET" && !trusted) return reply(403, { error: "FORBIDDEN" })
  if (!account) return reply(401, { error: "SIGN_IN_REQUIRED" })

  state.invitations = (state.invitations ?? []).filter(item => item.until > Date.now())
  if (accept) {
    const invitation = state.invitations.find(item => item.token === body?.token)
    if (!invitation) return reply(404, { error: "INVITATION_INVALID" })
    if (invitation.email !== email) return reply(403, { error: "INVITATION_FOR_ANOTHER_ACCOUNT" })
    if (account.membership) return reply(409, { error: "ALREADY_HAS_BUSINESS" })
    account.membership = { businessId: invitation.businessId, role: invitation.role }
    state.invitations = state.invitations.filter(item => item !== invitation)
    save()
    return reply(200, account.membership)
  }

  if (account.membership?.businessId !== businessId || account.membership.role !== "admin") return reply(403, { error: "FORBIDDEN" })
  const members = Object.values(state.accounts).filter(item => item.membership?.businessId === businessId)
  const invitations = state.invitations.filter(item => item.businessId === businessId)
  if (method === "GET") {
    return reply(200, {
      members: members.map(item => ({ id: item.id, role: item.membership.role })),
      invitations: invitations.map(item => ({ id: item.id, email: item.email, role: item.role, expiresAt: new Date(item.until).toISOString() })),
    })
  }
  if (method === "POST") {
    const invited = typeof body?.email === "string" ? body.email.trim().toLowerCase() : ""
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(invited) || !roles.has(body.role)) return reply(400, { error: "INVALID_INVITATION" })
    if (invitations.filter(item => item.email !== invited).length >= 20) return reply(409, { error: "TOO_MANY_INVITATIONS" })
    const created = { id: randomBytes(8).toString("hex"), token: randomBytes(32).toString("base64url"), businessId, email: invited, role: body.role, until: Date.now() + week }
    state.invitations = [...state.invitations.filter(item => item.businessId !== businessId || item.email !== invited), created]
    save()
    return reply(201, { id: created.id, token: created.token, expiresAt: new Date(created.until).toISOString() })
  }
  if (collection === "invitations") {
    if (!invitations.some(item => item.id === id)) return reply(404, { error: "NOT_FOUND" })
    state.invitations = state.invitations.filter(item => item.id !== id)
  } else {
    if (method === "PUT" && !roles.has(body?.role)) return reply(400, { error: "INVALID_ROLE" })
    if (id === account.id) return reply(403, { error: "FORBIDDEN" })
    const member = members.find(item => item.id === id)
    if (!member) return reply(404, { error: "NOT_FOUND" })
    member.membership = method === "PUT" ? { businessId, role: body.role } : null
  }
  save()
  return reply(204)
}
