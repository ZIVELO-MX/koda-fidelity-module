import { redirect } from "next/navigation"
import { ActividadPaginada } from "@/components/dashboard/actividad-paginada"
import { MetricasHistoricas } from "@/components/dashboard/metricas-historicas"
import { DashboardPageHeader } from "@/components/dashboard/page-header"
import { ResumenesMensuales } from "@/components/dashboard/resumenes-mensuales"
import { prisma } from "@/lib/prisma"
import { mesesDelSelector } from "@/lib/resumen-mensual"
import { obtenerResumen } from "@/lib/resumen-mensual-servidor"
import { createClient } from "@/lib/supabase-server"

export const metadata = { title: "Estadísticas" }

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login")

  const member = await prisma.user.findUnique({
    where: { authUserId: user.id },
    select: { role: true, business: { select: { id: true, name: true, logoUrl: true, timezone: true, createdAt: true } } },
  })

  if (!member?.business || member.role !== "admin") redirect("/dashboard")

  // Un mes fuera de la lista (abierto, futuro o anterior al alta) abre el último cerrado.
  const { business } = member
  const meses = mesesDelSelector(business.createdAt, new Date(), business.timezone)
  const pedido = (await searchParams).mes
  const mes = typeof pedido === "string" && meses.includes(pedido) ? pedido : meses[0]
  const resumen = mes ? await obtenerResumen(prisma, business, mes) : null

  return (
    <div className="dashboard-content-enter space-y-8">
      <DashboardPageHeader title="Estadísticas" description="Consulta el desempeño y la actividad de tu programa de lealtad.">
        {null}
      </DashboardPageHeader>
      <MetricasHistoricas businessLogo={business.logoUrl} detalle />
      <ResumenesMensuales meses={meses} resumen={resumen} negocio={business.name} />
      <ActividadPaginada businessLogo={business.logoUrl} />
    </div>
  )
}
