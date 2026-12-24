import { prisma } from "@/lib/prisma"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { redirect } from "next/navigation"
import { readTeam, teamMemberLimit } from "@/lib/team"
import { TeamClient } from "./team-client"

// El sufijo lo pone la plantilla de app/layout.tsx.
export const metadata = { title: "Equipo" }

export default async function TeamPage() {
  const { data: { user } } = await getCurrentAuthUser()
  if (!user?.email) redirect("/login")

  const userRecord = await prisma.user.findUnique({
    where: { authUserId: user.id },
    select: { name: true, role: true, businessId: true, business: { select: { name: true } } },
  })

  if (!userRecord || !userRecord.businessId || !userRecord.business || userRecord.role !== "admin") redirect("/")

  const { users, invitations } = await readTeam(userRecord.businessId)

  return (
    <TeamClient
      currentUserId={user.id}
      currentUserName={userRecord.name}
      businessName={userRecord.business.name}
      initialUsers={users}
      initialInvitations={invitations}
      memberLimit={teamMemberLimit()}
    />
  )
}
