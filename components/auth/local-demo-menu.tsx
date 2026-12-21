"use client"

import { startTransition, useActionState } from "react"
import { ChevronDown, Code2, CreditCard, ShieldCheck, Sparkles, Stamp } from "lucide-react"
import { loginToLocalDemo } from "@/lib/actions/local-demo"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const profiles = {
  admin: { icon: ShieldCheck, description: "Gestiona el programa y el equipo" },
  sellador: { icon: Stamp, description: "Registra sellos y canjes" },
  customer: { icon: CreditCard, description: "Consulta sus tarjetas y premios" },
  alta: { icon: Sparkles, description: "Empieza el alta de un negocio desde cero" },
}

const accounts = [
  { id: "admin", label: "Administrador" },
  { id: "sellador", label: "Sellador" },
  { id: "customer", label: "Cliente" },
  { id: "alta", label: "Alta nueva" },
] as const

export function LocalDemoMenu() {
  const [state, selectAccount, pending] = useActionState(loginToLocalDemo, {})

  return (
    <div className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 flex max-w-[calc(100%-2rem)] flex-col items-end gap-2">
      {state.error && <p role="alert" className="rounded-lg border border-border bg-card p-3 text-sm text-destructive">{state.error}</p>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" disabled={pending}
            className="min-h-11 gap-2 rounded-xl bg-card px-3.5 shadow-md data-[state=open]:bg-accent">
            <Code2 aria-hidden="true" className="text-primary" />
            {pending ? "Iniciando sesión…" : "Demos"}
            <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} collisionPadding={16}
          className="w-68 max-w-[calc(100vw-2rem)] rounded-2xl border-border p-1.5 shadow-lg">
          <DropdownMenuLabel className="px-2.5 py-2">Cuentas de prueba</DropdownMenuLabel>
          <DropdownMenuSeparator className="mx-1.5 mt-0 mb-1" />
          {accounts.map(({ id, label }) => {
            const { icon: Icon, description } = profiles[id]
            return (
              <DropdownMenuItem key={id} className="min-h-14 cursor-pointer gap-3 rounded-xl p-2.5"
                onSelect={() => startTransition(() => selectAccount(id))}>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10">
                  <Icon aria-hidden="true" className="size-4 text-primary" />
                </span>
                <span className="min-w-0">
                  <span className="block font-medium">{label}</span>
                  <span className="block text-xs text-muted-foreground">{description}</span>
                </span>
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
