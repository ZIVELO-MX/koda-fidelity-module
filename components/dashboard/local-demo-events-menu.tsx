"use client"

import { startTransition, useActionState } from "react"
import { useRouter } from "next/navigation"
import { ArrowDownCircle, ArrowUpCircle, BellRing, CalendarCheck, CalendarClock, ChartNoAxesCombined, ChevronDown, Code2, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { simulateLocalDemoEvent } from "@/lib/actions/local-demo-events"
import { localDemoEvents, type LocalDemoEvent } from "@/lib/local-demo-events"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

const eventIcons = {
  "pro-to-lite": ArrowDownCircle,
  "lite-to-pro": ArrowUpCircle,
  "pro-ending": CalendarClock,
  "pro-ended": CalendarCheck,
  "historical-notice": BellRing,
  "test-stats": ChartNoAxesCombined,
  reset: RotateCcw,
} satisfies Record<LocalDemoEvent, typeof Code2>

export function LocalDemoEventsMenu() {
  const router = useRouter()
  const [, simulate, pending] = useActionState(async (_previous: null, input: { event: LocalDemoEvent; requestId: string }) => {
    try {
      const result = await simulateLocalDemoEvent({}, input)
      if (result.error) toast.error(result.error)
      const href = result.href
      if (result.message) toast.success(result.message, href
        ? { duration: 10_000, action: { label: "Ver Estadísticas", onClick: () => router.push(href) } }
        : { duration: 3000 })
    } catch {
      toast.error("No se pudo simular el evento. Inténtalo de nuevo.")
    }
    return null
  }, null)

  return (
    <div className="fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex max-w-[calc(100%-2rem)] flex-col items-end gap-2 lg:bottom-4">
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
          {localDemoEvents.map(({ id, label }) => {
            const Icon = eventIcons[id]
            return (
              <DropdownMenuItem key={id} className="min-h-11 cursor-pointer rounded-xl px-2.5"
                onSelect={() => {
                  const requestId = crypto.randomUUID()
                  startTransition(() => simulate({ event: id, requestId }))
                }}>
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                {label}
              </DropdownMenuItem>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
