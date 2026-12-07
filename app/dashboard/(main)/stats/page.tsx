import { redirect } from "next/navigation"
import { DashboardPageHeader } from "@/components/dashboard/page-header"
import { prisma } from "@/lib/prisma"
import { createClient } from "@/lib/supabase-server"

export const metadata = { title: "Estadísticas" }

export default async function StatsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login")

  const member = await prisma.user.findUnique({
    where: { authUserId: user.id },
    select: { businessId: true, role: true },
  })

  if (!member?.businessId || member.role !== "admin") redirect("/dashboard")

  return (
    <div className="dashboard-content-enter space-y-8">
      <DashboardPageHeader title="Estadísticas" description={null}>{null}</DashboardPageHeader>
    </div>
  )
}
