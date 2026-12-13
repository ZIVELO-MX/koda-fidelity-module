import { DashboardPageHeader } from "@/components/dashboard/page-header"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Button, buttonVariants } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Plus, Search, Archive, CreditCard } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { LoyaltyCardPreview } from "@/components/loyalty-card-preview"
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

  const { data: { user } } = await getCurrentAuthUser()

  if (!user?.email) redirect("/login")

  const business = await prisma.business.findFirst({
    where: { users: { some: { authUserId: user.id } } },
    include: { users: { where: { authUserId: user.id }, select: { role: true }, take: 1 } },
  })
  if (!business) redirect("/login")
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
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.loyaltyCard.findMany({
      where: { businessId: business.id, status: { in: ["ACTIVE", "LOCKED_BY_PLAN"] } },
      select: { id: true, name: true, reward: true, status: true },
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

  return (
    <div className="dashboard-content-enter space-y-8">
      <DashboardPageHeader title="Tarjetas de Lealtad" description="Gestiona tus campañas de tarjetas de lealtad digitales">
          {business.users[0]?.role === "admin" && subscription && primaryCards.length > 0 && (
            <PrimaryCardConfigurator
              cards={primaryCards.filter((card) => card.status === "ACTIVE" || card.status === "LOCKED_BY_PLAN")}
              primaryCardId={primaryCardId}
              plan={accountPlan!}
            />
          )}
          <Button size="touch" variant="outline" asChild>
            <Link href="/dashboard/cards/archived">
              <Archive className="size-4" aria-hidden="true" />
              Archivadas
            </Link>
          </Button>
          <Button size="touch" asChild>
            <Link href="/dashboard/cards/new">
              <Plus className="size-4" aria-hidden="true" />
              Crear Tarjeta
            </Link>
          </Button>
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
              href={`?${new URLSearchParams({ ...(q ? { q } : {}), status: opt.value }).toString()}`}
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

      {cards.length === 0 ? (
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
          {!q && status !== "expired" && (
            <EmptyContent>
              <Button asChild>
                <Link href="/dashboard/cards/new"><Plus aria-hidden="true" />Crear Tarjeta</Link>
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <div data-card-grid="" className="grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {/* La tarjeta se muestra tal como la ve el cliente. Antes era una
              franja de color con la inicial del nombre, que no dice nada de lo
              que se publicó. */}
          {cards.map((card) => {
            const diasParaVencer = daysUntilExpiry(card.expiresAt)
            const vencimientoRequiereAtencion =
              card.expired || (diasParaVencer !== null && diasParaVencer <= 7)
            const isPrimary = card.id === primaryCardId
            const locked = card.status === "LOCKED_BY_PLAN"
            const action = locked ? "Editar tarjeta" : "Ver tarjeta"
            return (
              <Link
                key={card.id}
                href={locked ? `/dashboard/cards/${card.id}/edit` : `/dashboard/cards/${card.id}`}
                aria-label={`${action}: ${card.name}`}
                className={`row-span-5 grid min-w-0 grid-rows-subgrid gap-y-3 overflow-hidden rounded-2xl border bg-card p-5 transition-[border-color,box-shadow] hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${
                  isPrimary
                    ? `border-primary ring-1 ring-inset ring-primary shadow-md shadow-primary/15 ${card.expired ? "opacity-80" : ""}`
                    : `border-border ${card.expired ? "opacity-80" : ""}`
                }`}
              >
                <div className="min-w-0 self-start">
                  <LoyaltyCardPreview
                    businessName={business.name}
                    businessLogo={business.logoUrl ?? undefined}
                    iconName={card.iconName}
                    stampIconName={card.stampIconName}
                    customerName="Tus clientes"
                    currentStamps={0}
                    maxStamps={card.stampsRequired}
                    reward={card.reward}
                    showQR={false}
                    brandColor={card.brandColor}
                    textColor={card.textColor}
                    themeCode={card.effectiveTheme?.code}
                    finishCode={card.effectiveFinishCode}
                  />
                </div>

                <div className="flex min-w-0 items-start justify-between gap-2">
                  <h3 className="min-w-0 line-clamp-2 font-semibold text-foreground">{card.name}</h3>
                  <div className="flex max-w-[50%] flex-wrap justify-end gap-1">
                    {isPrimary && (
                      <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">Principal</span>
                    )}
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        card.status === "LOCKED_BY_PLAN"
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                          : card.expired
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
                          : "bg-green-100 text-green-700 dark:bg-green-950/30 dark:text-green-300"
                      }`}
                    >
                      {card.status === "LOCKED_BY_PLAN" ? "Bloqueada por plan" : card.expired ? "Vencida" : "Activa"}
                    </span>
                  </div>
                </div>

                <p className="truncate text-sm text-muted-foreground">{card.reward}</p>

                <div className="min-w-0 space-y-1">
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">{card._count.customers}</span>{" "}
                    cliente{card._count.customers !== 1 ? "s" : ""}
                  </p>

                  {/* El vencimiento solo aparece cuando pide algo. */}
                  {vencimientoRequiereAtencion && card.expiresAt && (
                    <p className="text-sm font-medium text-amber-700 dark:text-amber-400">
                      {card.expired
                        ? `Venció el ${formatExpiryDate(card.expiresAt)}`
                        : diasParaVencer === 0
                        ? "Vence hoy"
                        : `Vence en ${diasParaVencer} día${diasParaVencer !== 1 ? "s" : ""}`}
                    </p>
                  )}
                </div>

                <span className={buttonVariants({ variant: "outline", size: "touch", className: "w-full self-end" })}>
                  {action}
                </span>
              </Link>
            )
          })}

          {status !== "expired" && (
            <Link
              href="/dashboard/cards/new"
              className="row-span-5 flex min-h-[200px] flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-muted/30 p-8 text-center transition-[border-color,background-color] hover:border-primary/50 hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:min-h-[400px]"
            >
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
                <Plus className="h-8 w-8 text-primary" />
              </div>
              <h3 className="font-semibold text-lg text-foreground mb-2">Crear Nueva Tarjeta</h3>
              <p className="text-sm text-muted-foreground max-w-[200px]">
                Inicia una nueva campaña de lealtad y atrae a tus clientes
              </p>
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
