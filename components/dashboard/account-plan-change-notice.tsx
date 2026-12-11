"use client"

import { useState } from "react"
import { Bell } from "lucide-react"
import { acknowledgePlanChangeNotice } from "@/lib/actions/plan-change-notice"
import type { AccountPlan, PlanChangeNotice } from "@/lib/plan-change-notice"
import type { ProMonthNotice } from "@/lib/pro-month-notice"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

const planLabel = (plan: AccountPlan) => plan === "PRO" ? "Pro" : "Lite"

export function AccountPlanChangeNotice({
  notice,
  proMonthNotice,
  collapsed,
  side = "right",
}: {
  notice: PlanChangeNotice | null
  proMonthNotice?: ProMonthNotice | null
  collapsed: boolean
  side?: "right" | "bottom"
}) {
  const [acknowledgedEventId, setAcknowledgedEventId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [failedEventId, setFailedEventId] = useState<string | null>(null)

  async function dismiss() {
    if (!notice) return
    setFailedEventId(null)
    setSaving(true)
    try {
      if (await acknowledgePlanChangeNotice(notice.eventId)) {
        setAcknowledgedEventId(notice.eventId)
        setOpen(false)
      } else setFailedEventId(notice.eventId)
    } catch {
      setFailedEventId(notice.eventId)
    } finally {
      setSaving(false)
    }
  }

  const visible = Boolean(notice && acknowledgedEventId !== notice.eventId)
  const triggerLabel = [
    "Notificaciones",
    visible && "1 sin leer",
    proMonthNotice && "aviso del mes Pro",
  ].filter(Boolean).join(", ")
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={triggerLabel}
          className={`relative flex h-11 min-h-11 rounded-lg ${collapsed ? "size-11 justify-center px-0 has-[>svg]:px-0" : "w-full justify-start gap-3 px-3"}`}
        >
          <Bell aria-hidden="true" className="size-5 stroke-2 text-muted-foreground" />
          {!collapsed ? <span>Notificaciones</span> : null}
          {(visible || proMonthNotice) && (
            <span aria-hidden="true" className={cn(
              "absolute size-2.5 rounded-full bg-destructive ring-2 ring-background",
              collapsed ? "right-2 top-2" : "right-3 top-1/2 -translate-y-1/2",
            )} />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent side={side} align="end" className="w-80 max-w-[calc(100vw-2rem)] space-y-4">
        {proMonthNotice && (
          <section className="space-y-1 text-sm">
            <h2 className="font-semibold text-foreground">{proMonthNotice.title}</h2>
            <p className="text-muted-foreground">{proMonthNotice.description}</p>
          </section>
        )}
        {visible && notice && (
          <section role="status" aria-live="polite" className="space-y-3">
            <p className="text-sm">
              {notice.from
                ? <>El plan de tu cuenta cambió de <strong>{planLabel(notice.from)}</strong> a <strong>{planLabel(notice.to)}</strong>.</>
                : <>Tu cuenta está activa con el plan <strong>Lite</strong>.</>}
            </p>
            {notice.liteFallbackCardName && (
              <p className="text-sm text-muted-foreground">
                La tarjeta principal <strong>{notice.liteFallbackCardName}</strong> está activa con un diseño compatible con Lite. El diseño Pro quedó guardado y se aplicará al activar Pro.
              </p>
            )}
            {failedEventId === notice.eventId ? <p role="alert" className="text-xs text-destructive">No se pudo guardar el aviso. Inténtalo de nuevo.</p> : null}
            <Button type="button" onClick={() => void dismiss()} disabled={saving} className="w-full">
              {saving ? "Guardando…" : "Entendido"}
            </Button>
          </section>
        )}
        {!visible && !proMonthNotice && (
          <p className="text-sm text-muted-foreground">No tienes notificaciones por ahora.</p>
        )}
      </PopoverContent>
    </Popover>
  )
}
