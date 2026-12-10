"use client"

import { AyudaContextual } from "./ayuda-contextual"

interface DashboardHeaderProps {
  businessName: string
}

export function DashboardHeader({ businessName }: DashboardHeaderProps) {
  return (
    <header className="material-translucido sticky top-0 z-30 bg-background/80 backdrop-blur-sm">
      <div className="flex min-h-12 items-center gap-2 px-4 py-2 lg:min-h-18 lg:px-6 lg:py-4">
        <span className="min-w-0 truncate text-sm font-semibold text-foreground lg:font-normal lg:text-muted-foreground">
          {businessName}
        </span>

        <div className="ml-auto shrink-0">
          <AyudaContextual />
        </div>
      </div>
    </header>
  )
}
