"use client"

import { Button } from "@/components/ui/button"
import { DashboardPageHeader } from "@/components/dashboard/page-header"
import { QrProgramCard, type QrProgram } from "@/components/dashboard/qr/qr-program-card"
import { Loader2 } from "lucide-react"
import { useState, useEffect } from "react"
import Link from "next/link"
import { enrollmentUrl } from "@/lib/card-enrollment-link"
import { isExpired } from "@/lib/card-utils"
import { allowedQrLogo } from "@/lib/allowed-qr-logo"

export default function QRCodesPage() {
  const [cards, setCards] = useState<QrProgram[]>([])
  const [businessLogo, setBusinessLogo] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState(false)
  const [origin, setOrigin] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    queueMicrotask(() => { if (!signal.aborted) setOrigin(window.location.origin) })
    fetch("/api/cards", { signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data) => { if (!signal.aborted) setCards(data.cards || []) })
      .catch(() => { if (!signal.aborted) setFetchError(true) })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    fetch("/api/business", { signal })
      .then((res) => res.ok ? res.json() : null)
      .then((data) => {
        if (!signal.aborted && data?.business) {
          const { id, logoUrl } = data.business
          setBusinessLogo(allowedQrLogo(logoUrl, id, process.env.NEXT_PUBLIC_BASE_URL || window.location.origin))
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  return (
    <div className="dashboard-content-enter @container space-y-5">
      <DashboardPageHeader title="Códigos QR" description="Imprime o comparte códigos QR para que tus clientes se unan a tu programa de lealtad.">{null}</DashboardPageHeader>
      {loading ? (
        <div className="flex justify-center py-16" role="status" aria-label="Cargando códigos QR">
          <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
        </div>
      ) : fetchError ? (
        <div className="space-y-3 py-16 text-center">
          <h2 className="text-lg font-semibold">Error al cargar</h2>
          <p className="text-sm text-muted-foreground">No pudimos cargar tus tarjetas. Intenta de nuevo.</p>
          <Button onClick={() => window.location.reload()}>Reintentar</Button>
        </div>
      ) : cards.length === 0 ? (
        <div className="space-y-3 py-16 text-center">
          <h2 className="text-lg font-semibold">No hay tarjetas</h2>
          <p className="text-sm text-muted-foreground">Crea una tarjeta de lealtad para generar su código QR.</p>
          <Button asChild><Link href="/dashboard/cards/new">Crear Tarjeta</Link></Button>
        </div>
      ) : (
        <div className="grid gap-4 @min-[45rem]:grid-cols-2 @min-[68rem]:grid-cols-3">
          {cards.map(card => <QrProgramCard key={card.id} card={card} businessLogo={businessLogo} url={enrollmentUrl(origin, card.id)}
            expired={isExpired(card.expiresAt)} />)}
        </div>
      )}
    </div>
  )
}
