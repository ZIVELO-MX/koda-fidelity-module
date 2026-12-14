"use client"

import Link from "next/link"
import { Copy, Link2, QrCode, Share } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ProgramBackdrop, ProgramIcon, ProgramStatus, programPanel } from "../program-identity"
import { copyEnrollment, shareEnrollment } from "@/lib/card-enrollment-link"
import { QrProgramPreview } from "./qr-program-preview"

export type QrProgram = {
  id: string
  name: string
  brandColor: string
  iconName?: string | null
  effectiveTheme?: { code: string } | null
  expiresAt?: string | null
}

export function QrProgramCard({ card, url, businessLogo, expired }: {
  card: QrProgram
  url: string
  businessLogo: string | null
  expired: boolean
}) {
  return (
    <article className={programPanel} style={{ borderTopColor: card.brandColor }}>
      <header className="relative flex min-w-0 items-center gap-2.5 px-3 pt-3 sm:px-4">
        <ProgramIcon iconName={card.iconName} color={card.brandColor} logo={businessLogo} className="rounded-full" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold" title={card.name}>{card.name}</h2>
          <p className="text-xs text-muted-foreground">Programa de lealtad</p>
        </div>
        <ProgramStatus expired={expired} />
      </header>

      <div className="relative isolate mt-2 grid rounded-b-xl grid-cols-[minmax(0,0.95fr)_minmax(0,1fr)] items-center gap-3 px-3 pt-3 pb-4 sm:px-4">
        <ProgramBackdrop color={card.brandColor} themeCode={card.effectiveTheme?.code} iconName={card.iconName} />
        <QrProgramPreview url={url} name={card.name} brandColor={card.brandColor} iconName={card.iconName}
          businessLogo={businessLogo} className="mx-auto w-full max-w-52" />
        <div className="relative grid min-w-0 gap-2">
          <div className="min-w-0">
            <p className="mb-1 text-xs font-medium text-muted-foreground">URL de destino</p>
            <div className="flex min-w-0 items-center rounded-md bg-muted/85 pl-2">
              <Link2 aria-hidden className="mr-1 size-3.5 shrink-0 text-muted-foreground" />
              {url ? <a href={url} target="_blank" rel="noreferrer" title={url} className="min-w-0 flex-1 truncate text-xs hover:underline">{url.replace(/^https?:\/\//, "")}</a>
                : <span className="flex-1 text-xs text-muted-foreground">Cargando…</span>}
              <Button type="button" size="icon-sm" variant="ghost" disabled={!url} aria-label={`Copiar enlace de ${card.name}`}
                onClick={() => void copyEnrollment(url)}><Copy aria-hidden /></Button>
            </div>
          </div>
          <Button type="button" variant="secondary" size="sm" disabled={!url} onClick={() => void shareEnrollment(url, card.name)}>
            <Share aria-hidden /> Compartir
          </Button>
          <Button asChild size="sm" className="bg-primary text-white hover:bg-primary/90">
            <Link href={`/dashboard/qr-codes/${card.id}`} aria-label={`Generar QR: ${card.name}`}>
              <QrCode aria-hidden /> Generar QR
            </Link>
          </Button>
        </div>
      </div>
    </article>
  )
}
