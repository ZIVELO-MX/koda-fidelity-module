import { prisma } from "@/lib/prisma"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { redirect } from "next/navigation"
import { TeamClient } from "./team-client"

// El sufijo lo pone la plantilla de app/layout.tsx.
export const metadata = { title: "Equipo" }

export default async function TeamPage() {
  const { data: { user } } = await getCurrentAuthUser()
  if (!user?.email) redirect("/login")

  const userRecord = await prisma.user.findUnique({
    where: { authUserId: user.id },
    select: { id: true, name: true, role: true, businessId: true, business: { select: { name: true } } },
  })

  if (!userRecord || !userRecord.businessId || !userRecord.business || userRecord.role !== "admin") redirect("/dashboard")

  const dbUsers = await prisma.user.findMany({
    where: { businessId: userRecord.businessId },
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true, authUserId: true, name: true, role: true, createdAt: true },
  })

  // Un miembro con cuenta de Auth vinculada ya entró; sin ella sigue invitado.
  const users = dbUsers.map(({ authUserId, ...u }) => ({ ...u, hasLoggedIn: Boolean(authUserId) }))

  const memberLimit = parseInt(process.env.TEAM_MEMBER_LIMIT ?? "3", 10)

  return (
    <TeamClient
      currentUserId={userRecord.id}
      currentUserName={userRecord.name}
      businessName={userRecord.business.name}
      initialUsers={users}
      memberLimit={memberLimit}
    />
  )
}
