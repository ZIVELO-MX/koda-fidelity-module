import type { ReactNode } from "react"

export function DashboardPageHeader({ title, description, children }: {
  title: string
  description: ReactNode
  children: ReactNode
}) {
  // Se mide el ancho de la cabecera y no el de la ventana: con la barra lateral,
  // a 1024 px queda tan poco espacio como en tablet y las acciones se partían.
  return (
    <div data-slot="dashboard-page-header" className="@container">
      <div className="flex flex-col gap-4 @4xl:flex-row @4xl:items-center @4xl:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="text-balance text-2xl font-bold text-foreground">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <div data-slot="page-actions" className="flex flex-wrap items-center gap-2 @4xl:shrink-0">
          {children}
        </div>
      </div>
    </div>
  )
}
