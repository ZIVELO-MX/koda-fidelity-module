import type { Role } from "@prisma/client"
import { rolDeCore } from "@/lib/core-membership"
import { readCoreTeam } from "@/lib/core-team"
import { prisma } from "@/lib/prisma"

export type TeamMember = { id: string; email: string; name: string; role: Role; hasLoggedIn: boolean }
export type TeamInvite = { id: string; email: string; role: Role; expiresAt: string }

export const teamMemberLimit = () => parseInt(process.env.TEAM_MEMBER_LIMIT ?? "3", 10)

/** El equipo según Core, con el nombre y el correo que Fidelity tiene de cada persona. */
export async function readTeam(businessId: string): Promise<{ users: TeamMember[]; invitations: TeamInvite[] }> {
  const { members, invitations } = await readCoreTeam(businessId)
  const known = await prisma.user.findMany({
    where: { authUserId: { in: members.map(member => member.id) } },
    orderBy: { createdAt: "asc" }, select: { authUserId: true, email: true, name: true },
  })
  const order = new Map(known.map((user, index) => [user.authUserId, index]))
  const users = members.map(({ id, role }) => {
    const user = known[order.get(id) ?? -1]
    return { id, role: rolDeCore(role), email: user?.email ?? "", name: user?.name ?? "Aún no entra a Fidelity", hasLoggedIn: Boolean(user) }
  }).sort((a, b) => (order.get(a.id) ?? known.length) - (order.get(b.id) ?? known.length))
  return { users, invitations: invitations.map(invite => ({ ...invite, role: rolDeCore(invite.role) })) }
}
