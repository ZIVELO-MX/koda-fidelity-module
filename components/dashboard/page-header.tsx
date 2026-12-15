import type { ReactNode } from "react"

export function DashboardPageHeader({ title, description, children }: {
  title: string
  description: ReactNode
  children: ReactNode
}) {
  return (
    <div data-slot="dashboard-page-header" className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
      <div className="min-w-0 space-y-1">
        <h1 className="text-balance text-2xl font-bold text-foreground">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <div data-slot="page-actions" className="flex flex-wrap items-center gap-2">
        {children}
      </div>
    </div>
  )
}
