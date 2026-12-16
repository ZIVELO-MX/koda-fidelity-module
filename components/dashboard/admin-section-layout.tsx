import type { ReactNode } from "react"
import { redirect } from "next/navigation"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { prisma } from "@/lib/prisma"

export default async function AdminSectionLayout({ children }: { children: ReactNode }) {
  const { data: { user } } = await getCurrentAuthUser()
  if (!user) redirect("/login")

  const member = await prisma.user.findUnique({
    where: { authUserId: user.id },
    select: { role: true, businessId: true },
  })
  if (!member?.businessId || member.role !== "admin") redirect("/dashboard")
  return children
}
