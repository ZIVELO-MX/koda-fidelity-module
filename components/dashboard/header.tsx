"use client"

import { AyudaContextual } from "./ayuda-contextual"

interface DashboardHeaderProps {
  businessName: string
}

export function DashboardHeader({ businessName }: DashboardHeaderProps) {
  return (
    <header className="material-translucido sticky top-0 z-30 bg-background/80 backdrop-blur-sm">
      <div className="flex min-h-12 items-center gap-2 px-4 py-2 lg:min-h-14 lg:px-6 lg:py-4">
        {/* En móvil la barra lateral no está a la vista, así que el encabezado
            dice de qué negocio es este panel. */}
        <span className="truncate text-sm font-semibold text-foreground lg:hidden">
          {businessName}
        </span>

        <div className="ml-auto">
          <AyudaContextual />
        </div>
      </div>
    </header>
  )
}
