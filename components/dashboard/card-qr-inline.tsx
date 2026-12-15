"use client"

import { useSyncExternalStore } from "react"
import Link from "next/link"
import { QrCode } from "lucide-react"
import { Button } from "@/components/ui/button"
import { enrollmentUrl } from "@/lib/card-enrollment-link"
import { qrEditorHref } from "@/lib/qr-navigation"
import { ProgramBackdrop, programPanel } from "./program-identity"
import { QrProgramPreview } from "./qr/qr-program-preview"

const subscribe = () => () => {}
const getOrigin = () => window.location.origin
const getServerOrigin = () => ""

export function CardQRInline({ cardId, name, brandColor, iconName, themeCode, businessLogo }: {
  cardId: string
  name: string
  brandColor: string
  iconName?: string | null
  themeCode?: string | null
  businessLogo?: string | null
}) {
  const origin = useSyncExternalStore(subscribe, getOrigin, getServerOrigin)

  return (
    <section aria-label="Código QR de registro" className={`${programPanel} relative isolate flex items-center gap-3 p-3 sm:gap-4 sm:p-4`}
      style={{ borderTopColor: brandColor }}>
      <ProgramBackdrop color={brandColor} themeCode={themeCode} iconName={iconName} />
      <QrProgramPreview url={enrollmentUrl(origin, cardId)} name={name} brandColor={brandColor} iconName={iconName}
        businessLogo={businessLogo} className="size-24 shrink-0 sm:size-28" />
      <div className="min-w-0">
        <h2 className="text-sm font-semibold">Código QR</h2>
        <p className="mt-0.5 mb-2 text-xs text-muted-foreground">Comparte este código para que los clientes se unan.</p>
        <Button asChild size="sm" className="bg-primary text-white hover:bg-primary/90">
          <Link href={qrEditorHref(cardId, "card")}><QrCode aria-hidden /> Generar QR</Link>
        </Button>
      </div>
    </section>
  )
}
