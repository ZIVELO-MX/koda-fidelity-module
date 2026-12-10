"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { Bell } from "lucide-react"
import { acknowledgePlanChangeNotice } from "@/lib/actions/plan-change-notice"
import { acknowledgeMonthlySummary } from "@/lib/actions/monthly-summary"
import type { AccountPlan } from "@/lib/plan-change-notice"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

const planLabel = (plan: AccountPlan) => plan === "PRO" ? "Pro" : "Lite"

export function AccountPlanChangeNotice({
  notice,
  monthlySummary = null,
  collapsed,
}: {
  notice: { eventId: string; from: AccountPlan; to: AccountPlan } | null
  /** Último mes cerrado con actividad que el administrador no ha abierto. */
  monthlySummary?: { month: string; label: string } | null
  collapsed: boolean
}) {
  const [acknowledgedEventId, setAcknowledgedEventId] = useState<string | null>(null)
  const [openedMonth, setOpenedMonth] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    setError(false)
    setAcknowledgedEventId(null)
  }, [notice?.eventId])

  async function dismiss() {
    setSaving(true)
    try {
      if (notice && await acknowledgePlanChangeNotice(notice.eventId)) {
        setAcknowledgedEventId(notice.eventId)
        setOpen(false)
      }
      else setError(true)
    } catch {
      setError(true)
    } finally {
      setSaving(false)
    }
  }

  function openSummary(month: string) {
    // La navegación no espera: si no se guarda, el aviso vuelve en la próxima carga.
    setOpenedMonth(month)
    setOpen(false)
    void acknowledgeMonthlySummary(month).catch(() => false)
  }

  const visible = Boolean(notice && acknowledgedEventId !== notice.eventId)
  const summaryVisible = Boolean(monthlySummary && openedMonth !== monthlySummary.month)
  const unread = Number(visible) + Number(summaryVisible)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          aria-label={unread ? `Notificaciones, ${unread} sin leer` : "Notificaciones"}
          className={`relative flex h-11 min-h-11 rounded-lg ${collapsed ? "size-11 justify-center px-0 has-[>svg]:px-0" : "w-full justify-start gap-3 px-3"}`}
        >
          <Bell aria-hidden="true" className="size-5 stroke-2 text-muted-foreground" />
          {!collapsed ? <span>Notificaciones</span> : null}
          {unread ? <span aria-hidden="true" className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-destructive ring-2 ring-background" /> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent side="right" align="end" className="w-80 divide-y divide-border p-0">
        {visible && notice ? (
          <section role="status" aria-live="polite" className="space-y-3 p-4">
            <p className="text-sm">
              El plan de tu cuenta cambió de <strong>{planLabel(notice.from)}</strong> a <strong>{planLabel(notice.to)}</strong>.
            </p>
            {error ? <p role="alert" className="text-xs text-destructive">No se pudo guardar el aviso. Inténtalo de nuevo.</p> : null}
            <Button type="button" onClick={() => void dismiss()} disabled={saving} className="w-full">
              {saving ? "Guardando…" : "Entendido"}
            </Button>
          </section>
        ) : null}
        {summaryVisible && monthlySummary ? (
          <section aria-label="Resumen mensual" className="space-y-3 p-4">
            <div className="space-y-1">
              <p className="text-sm font-medium">Ya está disponible el resumen de tu mes</p>
              <p className="text-xs text-muted-foreground first-letter:uppercase">{monthlySummary.label}</p>
            </div>
            <Button asChild className="w-full">
              <Link href={`/dashboard/stats?mes=${monthlySummary.month}#resumenes`} onClick={() => openSummary(monthlySummary.month)}>
                Ver resumen
              </Link>
            </Button>
          </section>
        ) : null}
        {!unread ? <p className="p-4 text-sm text-muted-foreground">No tienes notificaciones por ahora.</p> : null}
      </PopoverContent>
    </Popover>
  )
}
