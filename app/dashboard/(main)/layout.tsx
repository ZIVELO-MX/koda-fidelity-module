import { headers } from "next/headers"
import { LocalDemoEventsMenu } from "@/components/dashboard/local-demo-events-menu"
import { getLocalDemoAccounts } from "@/lib/local-demo"
import { localDemoBusinessId } from "@/lib/local-demo-profiles"
import { DashboardLayoutClient } from "@/components/dashboard/dashboard-layout-client"
import { derivarMarca } from "@/lib/color-marca"
import { prisma } from "@/lib/prisma"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { resolveEffectiveEntitlements, syncExpiredEntitlements } from "@/lib/account-lifecycle"
import { latestPlanChangeNotice } from "@/lib/plan-change-notice"
import { avisoDelResumen } from "@/lib/resumen-mensual-servidor"
import { isAutomaticProExpiryEnabled } from "@/lib/config"
import { getProMonthNotice } from "@/lib/pro-month-notice"
import { redirect } from "next/navigation"

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { data: { user } } = await getCurrentAuthUser()
  if (!user?.email) redirect("/login")

  const userRecord = await prisma.user.findUnique({
    where: { authUserId: user.id },
    include: {
      business: {
        select: {
          id: true, name: true, brandColor: true, nickname: true, timezone: true, createdAt: true, monthlySummaryEnabled: true,
          onboardingProgresses: { where: { status: { not: "ACTIVE" } }, select: { id: true }, take: 1 },
          subscriptions: { where: { status: "ACTIVE" }, select: { id: true }, take: 1 },
        },
      },
      onboardingProgress: { select: { status: true } },
    },
  })

  if (!userRecord || !userRecord.business) {
    redirect("/dashboard/forbidden")
  }
  if (userRecord.passwordSetupRequired) redirect("/dashboard/update-password")
  const businessAwaitingActivation = userRecord.business.subscriptions.length === 0
    && ((userRecord.onboardingProgress && userRecord.onboardingProgress.status !== "ACTIVE") || userRecord.business.onboardingProgresses.length > 0)
  if (businessAwaitingActivation) redirect("/onboarding")

  await syncExpiredEntitlements(prisma, userRecord.business.id)
  const [closure, activeSubscription] = userRecord.role === "admin" ? await Promise.all([
    prisma.accountClosure.findFirst({ where: { businessId: userRecord.business.id, status: { in: ["SCHEDULED", "PROCESSING", "FAILED"] } }, orderBy: { scheduledFor: "asc" }, select: { scheduledFor: true } }),
    prisma.subscription.findFirst({ where: { businessId: userRecord.business.id, status: "ACTIVE" }, orderBy: { createdAt: "desc" } }),
  ]) : [null, null]
  const accountPlan = activeSubscription ? resolveEffectiveEntitlements(activeSubscription).plan : null
  const planChangeEvents = accountPlan ? await prisma.billingAuditEvent.findMany({
    where: { businessId: userRecord.business.id, createdAt: { gt: userRecord.planChangeNoticeSeenAt } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 50,
    select: { id: true, metadata: true, createdAt: true },
  }) : []
  const planChangeNotice = latestPlanChangeNotice(planChangeEvents, accountPlan)
  // Con el resumen encendido, cualquier visita después del cierre guarda la instantánea del mes; solo el administrador recibe el aviso.
  // Si falla, el panel carga sin el aviso: el resumen se guarda en la próxima visita o con el cron.
  const avisoMensual = userRecord.business.monthlySummaryEnabled
    ? await avisoDelResumen(prisma, userRecord.business, userRecord.monthlySummarySeenMonth).catch((error: unknown) => {
      console.error("No se pudo guardar el resumen mensual", error)
      return null
    })
    : null
  const monthlySummaryNotice = userRecord.role === "admin" ? avisoMensual : null
  const { business, role } = { business: userRecord.business, role: userRecord.role }
  const proMonthNotice = role === "admin" && !isAutomaticProExpiryEnabled()
    && activeSubscription?.plan === "LITE" && activeSubscription.proAccessGranted
    ? getProMonthNotice(activeSubscription.proTrialEndsAt, business.timezone)
    : null

  // El color del negocio no se inyecta crudo: de él se derivan los estados y el
  // color de texto que sí se lee encima.
  const marca = derivarMarca(business.brandColor)
  const demos = business.id === localDemoBusinessId && role === "admin"
    ? getLocalDemoAccounts((await headers()).get("host"))
    : null

  return (
    <div className="min-h-screen bg-background">
      <style>{`:root {
        --primary: ${marca.base};
        --primary-foreground: ${marca.texto};
        --ring: ${marca.base};
        --sidebar-primary: ${marca.base};
        --sidebar-primary-foreground: ${marca.texto};
        --sidebar-ring: ${marca.base};
        --chart-1: ${marca.base};
      }`}</style>
      <DashboardLayoutClient
        userEmail={user.email}
        businessName={business.name}
        brandColor={business.brandColor}
        nickname={business.nickname ?? undefined}
        role={role}
        accountPlan={accountPlan}
        planChangeNotice={planChangeNotice}
        monthlySummaryNotice={monthlySummaryNotice}
        proMonthNotice={proMonthNotice}
        closureDate={closure ? new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: business.timezone }).format(closure.scheduledFor) : undefined}
      >
        {children}
        {demos?.admin.email === user.email && <LocalDemoEventsMenu />}
      </DashboardLayoutClient>
    </div>
  )
}
