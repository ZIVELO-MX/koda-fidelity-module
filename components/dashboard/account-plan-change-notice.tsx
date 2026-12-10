"use client"

import { useState } from "react"
import { Bell } from "lucide-react"
import { acknowledgePlanChangeNotice } from "@/lib/actions/plan-change-notice"
import type { AccountPlan } from "@/lib/plan-change-notice"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

const planLabel = (plan: AccountPlan) => plan === "PRO" ? "Pro" : "Lite"

export function AccountPlanChangeNotice({
  notice,
  collapsed,
}: {
  notice: { eventId: string; from: AccountPlan; to: AccountPlan } | null
  collapsed: boolean
}) {
  const [acknowledgedEventId, setAcknowledgedEventId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  // El fallo se recuerda por aviso: uno nuevo llega sin el error del anterior.
  const [failedEventId, setFailedEventId] = useState<string | null>(null)
  const error = Boolean(notice && failedEventId === notice.eventId)

  async function dismiss() {
    setSaving(true)
    try {
      if (notice && await acknowledgePlanChangeNotice(notice.eventId)) {
        setAcknowledgedEventId(notice.eventId)
        setOpen(false)
      }
      else setFailedEventId(notice?.eventId ?? null)
    } catch {
      setFailedEventId(notice?.eventId ?? null)
    } finally {
      setSaving(false)
    }
  }

  const visible = Boolean(notice && acknowledgedEventId !== notice.eventId)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={visible ? "Notificaciones, 1 sin leer" : "Notificaciones"}
          className={`relative flex h-11 min-h-11 rounded-lg ${collapsed ? "size-11 justify-center px-0 has-[>svg]:px-0" : "w-full justify-start gap-3 px-3"}`}
        >
          <Bell aria-hidden="true" className="size-5 stroke-2 text-muted-foreground" />
          {!collapsed ? <span>Notificaciones</span> : null}
          {visible ? <span aria-hidden="true" className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-destructive ring-2 ring-background" /> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent side="right" align="end" className="w-80">
        {visible && notice ? (
          <section role="status" aria-live="polite" className="space-y-3">
            <p className="text-sm">
              El plan de tu cuenta cambió de <strong>{planLabel(notice.from)}</strong> a <strong>{planLabel(notice.to)}</strong>.
            </p>
            {error ? <p role="alert" className="text-xs text-destructive">No se pudo guardar el aviso. Inténtalo de nuevo.</p> : null}
            <Button type="button" onClick={() => void dismiss()} disabled={saving} className="w-full">
              {saving ? "Guardando…" : "Entendido"}
            </Button>
          </section>
        ) : (
          <p className="text-sm text-muted-foreground">No tienes notificaciones por ahora.</p>
        )}
      </PopoverContent>
    </Popover>
  )
}
