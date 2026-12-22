"use client"

import { useState, useId } from "react"
import { CARD_ICONS } from "@/lib/card-icons"
import { cn } from "@/lib/utils"
import { X, Search } from "lucide-react"
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip"

interface IconPickerProps {
  value: string | null
  onChange: (name: string | null) => void
}

export function IconPicker({ value, onChange }: IconPickerProps) {
  const [query, setQuery] = useState("")
  const searchId = useId()
  const search = query.trim().toLowerCase()
  const filtered = CARD_ICONS.filter(({ label, name, grupo }) =>
    [label, name, grupo].some(text => text.toLowerCase().includes(search)),
  )

  return (
    <div className="rounded-lg border bg-card p-2">
    <div className="relative mb-2">
      <label htmlFor={searchId} className="sr-only">Buscar ícono</label>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <input
        id={searchId}
        name="icon-search"
        type="text"
        placeholder="Buscar ícono…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
        className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
    </div>

    {filtered.length === 0 ? (
      <p className="text-sm text-muted-foreground py-4 text-center">Sin resultados</p>
    ) : (
      // Una sola parrilla, sin encabezados de rubro. El scroll vive aquí
      // dentro, no en la ventana: min-h-0 es lo que deja encoger a este hijo
      // del flex para que el desbordamiento sea suyo y no de la página.
      <div className="max-h-36 overflow-y-auto p-1">
        <div className="flex flex-wrap gap-1.5">
          {filtered.map(({ name, label, Icon }) => (
            <Tooltip key={name}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => { onChange(value === name ? null : name) }}
                  aria-label={label}
                  aria-pressed={value === name}
                  className={cn(
                    "group flex h-9 w-9 items-center justify-center rounded-lg border transition-[border-color,background-color,color,box-shadow] focus-visible:ring-[3px] focus-visible:ring-ring/50",
                    value === name
                      ? "border-primary bg-primary/10 text-primary"
                      // Al pasar el cursor se ve igual que el ícono elegido.
                      : "border-transparent text-foreground hover:border-primary hover:bg-primary/10 hover:text-primary",
                  )}
                >
                  {/* El color va en el propio ícono para que el trazo cambie con el borde. */}
                  <Icon className={cn("h-4 w-4 transition-colors group-hover:text-primary", value === name && "text-primary")} aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top">{label}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      </div>
    )}

    {value && (
      <button
        type="button"
        onClick={() => { onChange(null) }}
        className="mt-2 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-destructive transition-colors hover:bg-destructive/10 focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <X className="h-4 w-4" aria-hidden="true" />
        Quitar ícono
      </button>
    )}
    </div>
  )
}
