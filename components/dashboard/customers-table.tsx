import Link from "next/link"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { CustomerActionsMenu } from "@/components/dashboard/customer-actions-menu"
import { CustomerCardListIcon } from "@/components/dashboard/customer-card-list-icon"
import { CustomerRowAction } from "@/components/dashboard/customer-row-action"
import { Gift, Calendar, Stamp, ChevronUp, ChevronDown, ChevronsUpDown } from "lucide-react"

export type SortField = "name" | "stamps" | "createdAt"
export type SortOrder = "asc" | "desc"

export interface TableCustomer {
  id: string
  name: string
  email?: string | null
  stamps: number
  createdAt: Date
  card: {
    name: string
    stampsRequired: number
    reward: string
    brandColor: string
    iconName?: string | null
  }
  _count: {
    stampsLog: number
    milestoneClaims?: number
  }
}

export interface CustomersTableProps {
  customers: TableCustomer[]
  sort: SortField
  order: SortOrder
  basePath: string
  baseParams: URLSearchParams
  showCardColumn?: boolean
  businessLogo?: string | null
  footerSuffix?: string
  /** Las acciones de membresía requieren un administrador. */
  puedeArchivar?: boolean
}

export function timeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000)
  if (seconds < 60) return "hace unos segundos"
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `hace ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `hace ${hours}h`
  const days = Math.floor(hours / 24)
  return `hace ${days}d`
}

export function buildSortLink(
  field: SortField,
  currentSort: SortField,
  currentOrder: SortOrder,
  base: URLSearchParams,
  basePath: string,
): string {
  const p = new URLSearchParams(base)
  p.set("sort", field)
  p.set("order", currentSort === field && currentOrder === "asc" ? "desc" : "asc")
  return `${basePath}?${p.toString()}`
}

function SortIcon({ field, currentSort, currentOrder }: { field: SortField; currentSort: SortField; currentOrder: SortOrder }) {
  if (field !== currentSort) return <ChevronsUpDown className="h-3.5 w-3.5 opacity-40 shrink-0" aria-hidden="true" />
  return currentOrder === "asc"
    ? <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    : <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
}

export function CustomersTable({
  customers,
  sort,
  order,
  basePath,
  baseParams,
  showCardColumn = true,
  footerSuffix = "",
  puedeArchivar = false,
  businessLogo = null,
}: CustomersTableProps) {
  return (
    <div className="@container bg-card rounded-2xl border border-border overflow-hidden">
      <div className="xl:overflow-x-auto">
        <nav aria-label="Ordenar clientes" className="border-b border-border px-3 py-2 xl:hidden">
          <p className="mb-1 text-xs font-medium text-muted-foreground">Ordenar por</p>
          <div className="grid grid-cols-3 gap-1">
            {([{ field: "name", label: "Cliente" }, { field: "stamps", label: "Sellos" }, { field: "createdAt", label: "Registro" }] as const).map(({ field, label }) => (
              <Button asChild key={field} size="sm" variant={sort === field ? "secondary" : "ghost"} className="min-h-11 w-full min-w-0 gap-1 px-1 text-xs has-[>svg]:px-1">
                <Link href={buildSortLink(field, sort, order, baseParams, basePath)}
                  aria-label={sort === field ? `${label}, orden ${order === "asc" ? "ascendente" : "descendente"}` : `Ordenar por ${label}`}>
                  {label}<SortIcon field={field} currentSort={sort} currentOrder={order} />
                </Link>
              </Button>
            ))}
          </div>
        </nav>
        <table role="table" aria-label="Clientes" data-slot="customer-mobile-list" className="block w-full xl:table xl:min-w-[760px]">
          <thead role="rowgroup" className="hidden xl:table-header-group">
            <tr role="row" className="border-b border-border bg-muted/30">
              <th role="columnheader" scope="col" className="text-left text-sm font-medium text-muted-foreground px-6 py-4">
                <Link
                  href={buildSortLink("name", sort, order, baseParams, basePath)}
                  className="inline-flex items-center gap-1 transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  Cliente
                  <SortIcon field="name" currentSort={sort} currentOrder={order} />
                </Link>
              </th>
              {showCardColumn && (
                <th role="columnheader" scope="col" className="text-left text-sm font-medium text-muted-foreground px-6 py-4">
                  Tarjeta
                </th>
              )}
              <th role="columnheader" scope="col" className="text-left text-sm font-medium text-muted-foreground px-6 py-4">
                <Link
                  href={buildSortLink("stamps", sort, order, baseParams, basePath)}
                  className="inline-flex items-center gap-1 transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  Progreso
                  <SortIcon field="stamps" currentSort={sort} currentOrder={order} />
                </Link>
              </th>
              <th role="columnheader" scope="col" className="text-left text-sm font-medium text-muted-foreground px-6 py-4">
                <Link
                  href={buildSortLink("createdAt", sort, order, baseParams, basePath)}
                  className="inline-flex items-center gap-1 transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  Registro
                  <SortIcon field="createdAt" currentSort={sort} currentOrder={order} />
                </Link>
              </th>
              <th role="columnheader" scope="col" className="text-left text-sm font-medium text-muted-foreground px-6 py-4">
                Canjes
              </th>
              <th role="columnheader" scope="col" className="text-left text-sm font-medium text-muted-foreground px-6 py-4">
                Bonos
              </th>
              <th role="columnheader" scope="col" className="text-right text-sm font-medium text-muted-foreground px-6 py-4">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="block divide-y divide-border xl:table-row-group">
            {customers.map((customer) => (
              <tr
                key={customer.id}
                role="row"
                className={cn("grid grid-cols-2 items-center gap-x-3 gap-y-2 px-4 py-3 xl:table-row xl:p-0",
                  customer.stamps >= customer.card.stampsRequired
                    ? "bg-green-50 transition-colors hover:bg-green-100 dark:bg-green-950/20 dark:hover:bg-green-950/30"
                    : "transition-colors hover:bg-muted/30"
                )}
              >
                <td role="cell" className="col-span-2 min-w-0 xl:px-6 xl:py-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="h-10 w-10">
                      <AvatarFallback className="bg-primary/10 text-primary text-sm font-medium">
                        {customer.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
                      </AvatarFallback>
                    </Avatar>
                    <p className="min-w-0 max-w-[14rem] truncate font-medium text-foreground">{customer.name}</p>
                  </div>
                </td>
                {showCardColumn && (
                  <td role="cell" className="min-w-0 xl:px-6 xl:py-4">
                    <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-muted py-1 pl-1 pr-2.5 text-xs font-medium text-foreground">
                      <span aria-hidden="true">
                        <CustomerCardListIcon iconName={customer.card.iconName ?? null} businessLogo={businessLogo}
                          businessName={customer.card.name} brandColor={customer.card.brandColor} className="size-6 rounded-full [&_svg]:size-3.5" />
                      </span>
                      <span className="inline-block max-w-[10rem] truncate align-bottom">{customer.card.name}</span>
                    </span>
                  </td>
                )}
                <td role="cell" className="min-w-0 xl:px-6 xl:py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground xl:hidden">Sellos</span>
                    <div className="hidden min-w-[80px] max-w-[120px] flex-1 xl:block">
                      <div className="h-2 bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full transition-[width]"
                          style={{ width: `${Math.min((customer.stamps / customer.card.stampsRequired) * 100, 100)}%` }}
                        />
                      </div>
                    </div>
                    <span className="text-sm text-muted-foreground whitespace-nowrap">
                      {customer.stamps}/{customer.card.stampsRequired}
                    </span>
                    {customer.stamps >= customer.card.stampsRequired && (
                      <span className="flex items-center gap-1 text-xs text-green-600 font-medium">
                        <Gift className="h-3 w-3" />
                        Listo
                      </span>
                    )}
                  </div>
                </td>
                <td role="cell" className="min-w-0 xl:px-6 xl:py-4">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Calendar className="size-4 shrink-0" aria-hidden="true" />
                    <span className="xl:whitespace-nowrap"><span className="xl:sr-only">Registro </span>{timeAgo(customer.createdAt)}</span>
                  </div>
                </td>
                <td role="cell" className="min-w-0 xl:px-6 xl:py-4">
                  <div className="flex items-center gap-2">
                    <Stamp className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="text-sm text-foreground"><span className="xl:sr-only">Canjes </span>{customer._count.stampsLog}</span>
                  </div>
                </td>
                <td role="cell" className="min-w-0 xl:px-6 xl:py-4">
                  {customer._count.milestoneClaims ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-purple-600 bg-purple-50 dark:bg-purple-950/30 px-2 py-0.5 rounded-full">
                      <span className="xl:sr-only">Bonos </span>{customer._count.milestoneClaims}
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground"> <span className="xl:sr-only">Sin bonos </span><span aria-hidden="true">—</span></span>
                  )}
                </td>
                <td role="cell" className="min-w-0 xl:px-6 xl:py-4">
                  {/* En la tabla de escritorio el «…» caía debajo de «Sellar». */}
                  <div className="flex flex-wrap items-center justify-end gap-2 xl:flex-nowrap">
                    {puedeArchivar ? (
                      <CustomerActionsMenu
                        customerId={customer.id}
                        customerName={customer.name}
                        customerEmail={customer.email}
                        currentStamps={customer.stamps}
                        maxStamps={customer.card.stampsRequired}
                      />
                    ) : (
                      <CustomerRowAction
                        customerId={customer.id}
                        currentStamps={customer.stamps}
                        maxStamps={customer.card.stampsRequired}
                      />
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="px-6 py-3 border-t border-border bg-muted/10">
        <p className="text-xs text-muted-foreground">
          {customers.length} cliente{customers.length !== 1 ? "s" : ""}{footerSuffix}
        </p>
      </div>
    </div>
  )
}
