import { DashboardPageHeader } from "@/components/dashboard/page-header"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Gift, Search } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { createClient } from "@/lib/supabase-server"
import { CustomerCardListIcon } from "@/components/dashboard/customer-card-list-icon"
import { CustomersTable, SortField, SortOrder } from "@/components/dashboard/customers-table"

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; sort?: string; order?: string; card?: string; listos?: string }>
}) {
  const { q, sort: sortParam, order: orderParam, card: cardFilter, listos } = await searchParams
  const soloListos = listos === "1"

  const sort: SortField = (["name", "stamps", "createdAt"].includes(sortParam ?? "") ? sortParam : "createdAt") as SortField
  const order: SortOrder = orderParam === "asc" ? "asc" : "desc"

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user?.email) redirect("/login")

  const business = await prisma.business.findFirst({ where: { users: { some: { authUserId: user.id } } } })
  if (!business) redirect("/login")
  const miembro = await prisma.user.findUnique({ where: { authUserId: user.id }, select: { role: true } })

  const [loyaltyCards, customers] = await Promise.all([
    prisma.loyaltyCard.findMany({
      where: { businessId: business.id, isActive: true },
      select: { id: true, name: true, iconName: true, brandColor: true },
      orderBy: { name: "asc" },
    }),
    prisma.customer.findMany({
      where: {
        card: { businessId: business.id },
        isActive: true,
        ...(q?.trim() ? { name: { contains: q.trim(), mode: "insensitive" } } : {}),
        ...(cardFilter ? { cardId: cardFilter } : {}),
      },
      include: {
        card: { select: { name: true, stampsRequired: true, reward: true, brandColor: true, iconName: true } },
        _count: { select: { stampsLog: { where: { type: "redeem" } }, milestoneClaims: true } },
        currentCycle: { select: { configuration: { select: { stampsRequired: true } } } },
      },
      orderBy: { [sort]: order },
    }),
  ])

  const baseParams = new URLSearchParams({
    ...(q ? { q } : {}),
    ...(cardFilter ? { card: cardFilter } : {}),
    ...(soloListos ? { listos: "1" } : {}),
  })

  // Enlace que conserva los filtros vigentes y cambia solo lo que se le pasa.
  // Un valor undefined quita ese filtro.
  const conFiltros = (cambios: Record<string, string | undefined> = {}) => {
    const p = new URLSearchParams(baseParams)
    if (sortParam) p.set("sort", sortParam)
    if (orderParam) p.set("order", orderParam)
    for (const [clave, valor] of Object.entries(cambios)) {
      if (valor === undefined) p.delete(clave)
      else p.set(clave, valor)
    }
    return `/dashboard/customers?${p.toString()}`
  }

  const activeCard = loyaltyCards.find((c) => c.id === cardFilter)

  // La meta es la del ciclo en curso, con la que el motor canjea: la actual de la
  // tarjeta puede haber cambiado a mitad del ciclo y marcaba «listo» a quien el
  // servidor no deja canjear.
  const conMeta = customers.map(({ currentCycle, ...c }) => ({
    ...c,
    card: { ...c.card, stampsRequired: currentCycle?.configuration.stampsRequired ?? c.card.stampsRequired },
  }))

  // El filtro sale de los datos que la página ya recibió: Prisma no compara dos
  // columnas del mismo registro en un where.
  const estaListo = (c: (typeof conMeta)[number]) => c.stamps >= c.card.stampsRequired
  const listosCount = conMeta.filter(estaListo).length
  const visibles = soloListos ? conMeta.filter(estaListo) : conMeta

  return (
    <div className="space-y-8">
      <DashboardPageHeader title="Clientes" description="Consulta y gestiona los miembros de tu programa de lealtad">
        <Button size="touch" asChild variant="outline" className="w-full sm:w-auto">
          <Link href="/dashboard/cards">Ver tarjetas</Link>
        </Button>
      </DashboardPageHeader>

      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative w-full flex-1 sm:max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" aria-hidden="true" />
            <form method="GET">
              <Input
                name="q"
                aria-label="Buscar clientes"
                placeholder="Buscar clientes…"
                className="pl-10"
                defaultValue={q ?? ""}
                autoComplete="off"
              />
              {cardFilter && <input type="hidden" name="card" value={cardFilter} />}
              {soloListos && <input type="hidden" name="listos" value="1" />}
              {sortParam && <input type="hidden" name="sort" value={sortParam} />}
              {orderParam && <input type="hidden" name="order" value={orderParam} />}
            </form>
          </div>
          {visibles.length > 0 && (q || cardFilter || soloListos) && (
            <Button asChild variant="ghost">
              <Link href="/dashboard/customers">Limpiar filtros</Link>
            </Button>
          )}
        </div>

        {listosCount > 0 && (
          <Link
            href={conFiltros({ listos: soloListos ? undefined : "1" })}
            aria-pressed={soloListos}
            className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
              soloListos
                ? "bg-green-600 text-white hover:bg-green-700"
                : "bg-green-50 text-green-800 hover:bg-green-100 dark:bg-green-950/30 dark:text-green-300"
            }`}
          >
            <Gift className="h-4 w-4" aria-hidden="true" />
            Listos para canjear ({listosCount})
          </Link>
        )}

        {loyaltyCards.length > 1 && (
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
            <Link
              href={conFiltros({ card: undefined })}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
                !cardFilter
                  ? "bg-primary/10 text-primary"
                  : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              Todas las tarjetas
            </Link>
            {loyaltyCards.map((card) => (
              <Link
                key={card.id}
                href={conFiltros({ card: card.id })}
                aria-current={cardFilter === card.id ? "true" : undefined}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
                  cardFilter === card.id
                    ? "bg-primary/10 text-primary"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                <span aria-hidden="true">
                  <CustomerCardListIcon iconName={card.iconName} businessLogo={business.logoUrl}
                    businessName={card.name} brandColor={card.brandColor} className="size-6 rounded-full [&_svg]:size-3.5" />
                </span>
                {card.name}
              </Link>
            ))}
          </div>
        )}
      </div>

      {visibles.length === 0 ? (
        <Empty className="border border-border bg-card">
          <EmptyHeader>
            <EmptyTitle>{q || cardFilter || soloListos ? "No se encontraron clientes" : "Aún no tienes clientes"}</EmptyTitle>
            <EmptyDescription>
              {soloListos
                ? "Nadie tiene la tarjeta completa con estos filtros"
                : q
                ? "Intenta con otro término de búsqueda"
                : cardFilter
                ? `No hay clientes en "${activeCard?.name ?? "esta tarjeta"}"`
                : "Los clientes se registrarán al unirse a tus tarjetas"}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild variant="outline">
              {q || cardFilter || soloListos
                ? <Link href="/dashboard/customers">Limpiar filtros</Link>
                : <Link href="/dashboard/cards">Ver tarjetas</Link>}
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <CustomersTable
          businessLogo={business.logoUrl}
          customers={visibles}
          sort={sort}
          order={order}
          basePath="/dashboard/customers"
          baseParams={baseParams}
          footerSuffix={activeCard ? ` en "${activeCard.name}"` : ""}
          puedeArchivar={miembro?.role === "admin"}
        />
      )}
    </div>
  )
}
