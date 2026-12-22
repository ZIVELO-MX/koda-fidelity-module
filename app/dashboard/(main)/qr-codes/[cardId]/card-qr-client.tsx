"use client"

import { useSyncExternalStore } from "react"
import Link from "next/link"
import { ArrowLeft, Copy, ExternalLink } from "lucide-react"
import { qrEditorHref, type QrOrigin, qrReturn } from "@/lib/qr-navigation"
import { copyEnrollment, enrollmentUrl } from "@/lib/card-enrollment-link"
import { Button } from "@/components/ui/button"
import { LogoUploadTipProvider } from "@/components/dashboard/logo-upload-tip"
import { FidelityQrSection } from "@/components/dashboard/qr/qr-section"
import "@/components/dashboard/qr/qr-editor.css"

const subscribe = () => () => {}
const getOrigin = () => window.location.origin
const getServerOrigin = () => ""

export function CardQRClient({ card, business, from }: {
  from?: QrOrigin
  card: { id: string; name: string }
  business: { id: string; name: string; brandColor: string; logoUrl: string | null; iconName: string | null }
}) {
  const origin = useSyncExternalStore(subscribe, getOrigin, getServerOrigin)
  const joinUrl = enrollmentUrl(origin, card.id)

  const back = qrReturn(card.id, from)

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
            <Link href={back.href}>
              <ArrowLeft aria-hidden /> {back.label}
            </Link>
          </Button>
          <h1 className="text-2xl font-bold text-foreground">{card.name}</h1>
        </div>
        <Button asChild variant="outline">
          <Link href={qrEditorHref(card.id, from, "preview")}>
            <ExternalLink aria-hidden /> Abrir vista de registro
          </Link>
        </Button>
      </div>
      <LogoUploadTipProvider businessId={business.id} hasLogo={Boolean(business.logoUrl)}>
        <FidelityQrSection business={business} href={joinUrl} filename={`koda-${card.id}`} />
      </LogoUploadTipProvider>
      <section aria-label="URL de destino" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
        <div className="min-w-0">
          <p className="text-sm font-medium">URL de destino</p>
          <p className="break-all font-mono text-sm text-muted-foreground" translate="no">{joinUrl}</p>
        </div>
        <Button type="button" variant="outline" disabled={!joinUrl} onClick={() => void copyEnrollment(joinUrl)}>
          <Copy aria-hidden /> Copiar link
        </Button>
      </section>
    </div>
  )
}
