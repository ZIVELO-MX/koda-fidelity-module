"use client"

import { useEffect, useState } from "react"
import { QRCodeSVG } from "qrcode.react"
import Link from "next/link"
import { ExternalLink } from "lucide-react"
import { isLight } from "@/lib/color-utils"

interface CardQRInlineProps {
  cardId: string
  brandColor: string
}

export function CardQRInline({ cardId, brandColor }: CardQRInlineProps) {
  // `window` no existe al renderizar en el servidor: el origen se lee ya montado.
  const [baseUrl, setBaseUrl] = useState("")
  useEffect(() => {
    queueMicrotask(() => setBaseUrl(window.location.origin))
  }, [])
  const joinUrl = baseUrl ? `${baseUrl}/join/${cardId}` : ""

  return (
    <div className="bg-card rounded-xl border border-border p-4 flex items-center gap-4">
      <div className="bg-white rounded-lg p-2 border border-border shrink-0">
        {joinUrl ? (
          <QRCodeSVG value={joinUrl} size={80} level="H" fgColor={isLight(brandColor) ? "#1a1a1a" : brandColor} />
        ) : (
          <div className="w-20 h-20 bg-muted/30 rounded animate-pulse" />
        )}
      </div>
      <div className="min-w-0">
        <p className="font-medium text-sm text-foreground">Código QR</p>
        <p className="text-xs text-muted-foreground mt-0.5 mb-2">
          Comparte este código para que los clientes se unan
        </p>
        <Link
          href={`/dashboard/qr-codes/${cardId}`}
          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          Ver, descargar e imprimir
          <ExternalLink className="h-3 w-3" />
        </Link>
      </div>
    </div>
  )
}
