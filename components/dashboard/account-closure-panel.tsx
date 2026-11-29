"use client"

import { useEffect, useState } from "react"
import { AlertTriangle } from "lucide-react"

type ClosureImpact = {
  business?: { timezone: string }
  scheduledClosure?: { scheduledFor: string } | null
}

function closedUntil(impact: ClosureImpact | null): string | null {
  if (!impact?.scheduledClosure?.scheduledFor || !impact.business?.timezone) return null
  try {
    return new Intl.DateTimeFormat("es-MX", {
      dateStyle: "long", timeZone: impact.business.timezone,
    }).format(new Date(impact.scheduledClosure.scheduledFor))
  } catch {
    return null
  }
}

export function AccountClosurePanel() {
  const [impact, setImpact] = useState<ClosureImpact | null>(null)
  const [unavailable, setUnavailable] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void fetch("/api/account/deletion-impact", { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("No se pudo consultar el cierre")
        return response.json()
      })
      .then(impact => {
        if (!controller.signal.aborted) setImpact(impact)
      })
      .catch(() => {
        if (!controller.signal.aborted) setUnavailable(true)
      })
    return () => controller.abort()
  }, [])

  const closingDate = closedUntil(impact)

  return (
    <section className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6">
      <div className="flex gap-3">
        <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 text-destructive" />
        <div>
          <h2 className="font-semibold">Cerrar cuenta</h2>
          <p className="text-sm text-muted-foreground">
            {impact?.scheduledClosure
              ? "La cuenta está en solo lectura. Contacta a soporte para consultar el plazo o solicitar la cancelación del cierre."
              : "Contacta a soporte para solicitar el cierre de la cuenta. Si se programa, tienes 30 días para solicitar la cancelación."}
          </p>
          {closingDate && <p className="text-sm text-muted-foreground">El periodo de gracia termina el {closingDate}.</p>}
          {unavailable && <p role="status" className="text-sm text-muted-foreground">No pudimos consultar si hay un cierre programado.</p>}
        </div>
      </div>
    </section>
  )
}
