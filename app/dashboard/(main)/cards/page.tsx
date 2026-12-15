import { DashboardPageHeader } from "@/components/dashboard/page-header"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Plus, Search, Archive, CreditCard } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { LoyaltyProgramCard } from "@/components/dashboard/loyalty-program-card"
import { daysUntilExpiry, formatExpiryDate, isExpired } from "@/lib/card-utils"
import { resolveEffectiveEntitlements, syncExpiredEntitlements } from "@/lib/account-lifecycle"
import { PrimaryCardConfigurator } from "@/components/dashboard/primary-card-configurator"
import type { Prisma } from "@prisma/client"

const STATUS_OPTIONS = [
  { value: "all", label: "Todas" },
  { value: "active", label: "Activas" },
  { value: "expired", label: "Vencidas" },
] as const

type Status = "all" | "active" | "expired"

export default async function CardsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>
}) {
  const { q, status: statusParam } = await searchParams
  const status: Status = (["all", "active", "expired"].includes(statusParam ?? "") ? statusParam : "all") as Status

  const query = (nextStatus: Status) => `?${new URLSearchParams({ ...(q ? { q } : {}), status: nextStatus })}`

  const { data: { user } } = await getCurrentAuthUser()

  if (!user?.email) redirect("/login")

  const business = await prisma.business.findFirst({
    where: { users: { some: { authUserId: user.id } } },
    include: { users: { where: { authUserId: user.id }, select: { role: true }, take: 1 } },
  })
  if (!business) redirect("/login")
  // El sellador ve las tarjetas, pero crearlas y editarlas es del administrador.
  const esAdmin = business.users[0]?.role === "admin"
  await syncExpiredEntitlements(prisma, business.id)

  const where: Prisma.LoyaltyCardWhereInput = {
    businessId: business.id,
    status: { in: ["ACTIVE", "LOCKED_BY_PLAN"] },
  }
  if (q?.trim()) where.name = { contains: q.trim(), mode: "insensitive" }

  const [allCards, primaryCards, subscription] = await Promise.all([
    prisma.loyaltyCard.findMany({
      where,
      include: {
        _count: { select: { customers: { where: { isActive: true } } } },
        effectiveTheme: { select: { code: true } },
        milestoneRewards: { select: { stampNumber: true, label: true, iconName: true, probability: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.loyaltyCard.findMany({
      where: { businessId: business.id, status: { in: ["ACTIVE", "LOCKED_BY_PLAN"] } },
      select: { id: true, name: true, reward: true, status: true, iconName: true, brandColor: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.subscription.findFirst({ where: { businessId: business.id, status: "ACTIVE" }, orderBy: { createdAt: "desc" } }),
  ])

  // La misma regla que /join y el sellado: comparar el instante marcaba vencida
  // la tarjeta desde el inicio de su último día, mientras seguía operando.
  const enriched = allCards.map((c) => ({ ...c, expired: isExpired(c.expiresAt) }))

  const cards = status === "active"
    ? enriched.filter((c) => c.status === "ACTIVE" && !c.expired)
    : status === "expired"
    ? enriched.filter((c) => c.status === "ACTIVE" && c.expired)
    : enriched.sort((a, b) => Number(a.expired) - Number(b.expired))

  const expiredCount = enriched.filter((c) => c.status === "ACTIVE" && c.expired).length
  const accountPlan = subscription ? resolveEffectiveEntitlements(subscription).plan : null
  const primaryCardId = subscription?.liteCardId && primaryCards.some((card) => card.id === subscription.liteCardId)
    ? subscription.liteCardId
    : accountPlan === "LITE" ? primaryCards.find((card) => card.status === "ACTIVE")?.id ?? null : null

  const canCreate = Boolean(accountPlan && business.users[0]?.role === "admin")
  const showCreation = canCreate && status !== "expired" && !q?.trim()

  return (
    <div className="dashboard-content-enter @container space-y-5">
      <DashboardPageHeader title="Tarjetas de Lealtad" description="Gestiona tus campañas de tarjetas de lealtad digitales">
          {esAdmin && subscription && primaryCards.length > 0 && (
            <PrimaryCardConfigurator
              cards={primaryCards.filter((card) => card.status === "ACTIVE" || card.status === "LOCKED_BY_PLAN")}
              primaryCardId={primaryCardId}
              plan={accountPlan!}
              businessLogo={business.logoUrl}
            />
          )}
          <Button size="touch" variant="outline" asChild>
            <Link href="/dashboard/cards/archived">
              <Archive className="size-4" aria-hidden="true" />
              Archivadas
            </Link>
          </Button>
          {esAdmin && (
            <Button size="touch" asChild={canCreate} disabled={!canCreate} className="bg-primary text-white hover:bg-primary/90">
              {canCreate ? <Link href="/dashboard/cards/new"><Plus aria-hidden /> Crear Tarjeta</Link> : <span>Crear Tarjeta</span>}
            </Button>
          )}
      </DashboardPageHeader>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <form method="GET">
            <Input name="q" aria-label="Buscar tarjetas" placeholder="Buscar tarjetas…" className="h-11 pl-10" defaultValue={q ?? ""} autoComplete="off" />
            {statusParam && <input type="hidden" name="status" value={statusParam} />}
          </form>
        </div>
        <div className="flex min-h-11 max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-muted p-1">
          {STATUS_OPTIONS.map((opt) => (
            <Link
              key={opt.value}
              href={query(opt.value)}
              aria-current={status === opt.value ? "true" : undefined}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
                status === opt.value
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {opt.label}
              {opt.value === "expired" && expiredCount > 0 && (
                <span className="ml-1.5 text-[10px] bg-destructive/15 text-destructive px-1.5 py-0.5 rounded-full font-semibold">
                  {expiredCount}
                </span>
              )}
            </Link>
          ))}
        </div>
      </div>

      {cards.length === 0 && !showCreation ? (
        <Empty className="border border-solid bg-card">
          <EmptyHeader>
            <EmptyMedia variant="icon"><CreditCard aria-hidden="true" /></EmptyMedia>
            <EmptyTitle role="heading" aria-level={2}>
              {q ? "No se encontraron tarjetas" : status === "expired" ? "Sin tarjetas vencidas" : status === "active" ? "Sin tarjetas activas" : "Aún no tienes tarjetas"}
            </EmptyTitle>
            <EmptyDescription>
              {q ? "Intenta con otro término de búsqueda."
                : status === "expired" ? "Las tarjetas vencidas aparecerán aquí."
                : "Crea una tarjeta de lealtad para empezar."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}

      {(cards.length > 0 || showCreation) && (
        <div data-card-grid="" className="grid auto-rows-fr gap-4 @min-[45rem]:grid-cols-2 @min-[68rem]:grid-cols-3">
          {cards.map((card) => {
            const days = daysUntilExpiry(card.expiresAt)
            const expiryMessage = card.expired && card.expiresAt ? `Venció el ${formatExpiryDate(card.expiresAt)}`
              : days === 0 ? "Vence hoy" : days !== null && days <= 7 ? `Vence en ${days} día${days === 1 ? "" : "s"}` : undefined
            return (
              <LoyaltyProgramCard key={card.id} id={card.id} canDuplicate={canCreate}
                primary={card.id === primaryCardId} locked={card.status === "LOCKED_BY_PLAN"} expired={card.expired}
                expiryMessage={expiryMessage} customers={card._count.customers}
                draft={{
                  name: card.name, description: card.description, reward: card.reward, stampsRequired: card.stampsRequired,
                  brandColor: card.brandColor, textColor: card.textColor, iconName: card.iconName, stampIconName: card.stampIconName,
                  expiresAt: card.expiresAt?.toISOString() ?? null,
                  themeId: accountPlan === "LITE" ? card.effectiveThemeId : card.selectedThemeId,
                  finishCode: accountPlan === "LITE" ? card.effectiveFinishCode : card.selectedFinishCode,
                  milestoneRewards: card.milestoneRewards,
                }}
                preview={{
                  name: card.name, logo: business.logoUrl, iconName: card.iconName, stampGoal: card.stampsRequired,
                  color: card.brandColor, textColor: card.textColor, themeCode: card.effectiveTheme?.code, finishCode: card.effectiveFinishCode,
                }}
              />
            )
          })}
          {showCreation && (
            <Link href="/dashboard/cards/new" className="flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed bg-muted/25 p-4 text-center hover:border-primary/50 hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring">
              <span className="mb-3 grid size-11 place-items-center rounded-xl bg-primary/10 text-primary"><Plus aria-hidden /></span>
              <span className="font-semibold">Crear nueva tarjeta</span>
              <span className="mt-1 max-w-48 text-sm text-muted-foreground">Lanza una nueva campaña de lealtad para tus clientes.</span>
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
