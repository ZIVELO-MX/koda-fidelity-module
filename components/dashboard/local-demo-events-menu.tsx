"use client"

import { startTransition, useActionState } from "react"
import { ChevronDown, Code2 } from "lucide-react"
import { simulateLocalDemoEvent } from "@/lib/actions/local-demo-events"
import { localDemoEvents } from "@/lib/local-demo-events"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export function LocalDemoEventsMenu() {
  const [state, simulate, pending] = useActionState(simulateLocalDemoEvent, {})

  return (
    <div className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex max-w-[calc(100%-2rem)] flex-col items-end gap-2 lg:bottom-4">
      {state.error && <p role="alert" className="rounded-lg border border-border bg-card p-3 text-sm text-destructive">{state.error}</p>}
      {state.message && <p role="status" className="rounded-lg border border-border bg-card p-3 text-sm">{state.message}</p>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" disabled={pending}
            className="min-h-11 gap-2 rounded-xl bg-card px-3.5 shadow-md data-[state=open]:bg-accent">
            <Code2 aria-hidden="true" className="text-primary" />
            {pending ? "Aplicando evento…" : "Eventos"}
            <ChevronDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} collisionPadding={16}
          className="w-68 max-w-[calc(100vw-2rem)] rounded-2xl border-border p-1.5 shadow-lg">
          <DropdownMenuLabel>Simular evento</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {localDemoEvents.map(({ id, label }) => (
            <DropdownMenuItem key={id} className="min-h-11 cursor-pointer rounded-xl px-2.5"
              onSelect={() => {
                const requestId = crypto.randomUUID()
                startTransition(() => simulate({ event: id, requestId }))
              }}>
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
