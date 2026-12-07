import { redirect } from "next/navigation"
import { ActividadPaginada } from "@/components/dashboard/actividad-paginada"
import { MetricasHistoricas } from "@/components/dashboard/metricas-historicas"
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
    select: { role: true, business: { select: { logoUrl: true } } },
  })

  if (!member?.business || member.role !== "admin") redirect("/dashboard")

  return (
    <div className="dashboard-content-enter space-y-8">
      <DashboardPageHeader title="Estadísticas" description="Consulta el desempeño y la actividad de tu programa de lealtad.">
        {null}
      </DashboardPageHeader>
      <MetricasHistoricas businessLogo={member.business.logoUrl} mostrarBorrador />
      <ActividadPaginada businessLogo={member.business.logoUrl} />
    </div>
  )
}
