import { QRCodeSVG } from "qrcode.react"
import { getCardIcon } from "@/lib/card-icons"
import { contraste, derivarMarca } from "@/lib/color-marca"
import { cn } from "@/lib/utils"
import { qrEncoding } from "./qr-encoding"

export function QrProgramPreview({ url, name, brandColor, iconName, businessLogo, className }: {
  url: string
  name: string
  brandColor: string
  iconName?: string | null
  businessLogo?: string | null
  className?: string
}) {
  const { available, canShowMark, level } = qrEncoding(url)
  const mark = iconName === "logo" ? businessLogo : null
  const Icon = getCardIcon(iconName)?.Icon
  const adornment = canShowMark && (mark || Icon)
  const { base, ink } = derivarMarca(brandColor)
  const moduleColor = contraste(base, "#FFFFFF") >= 7 ? base : ink

  return (
    <div className={cn("relative grid aspect-square min-w-0 place-items-center overflow-hidden rounded-xl border bg-white shadow-sm", className)}>
      {available ? (
        <svg xmlns="http://www.w3.org/2000/svg" width={240} height={240} viewBox="0 0 240 240"
          role="img" aria-label={`QR de ${name}`} className="block h-auto w-full">
          <QRCodeSVG value={url} size={240} marginSize={4} level={level} fgColor={moduleColor}
            imageSettings={adornment ? {
              src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E",
              width: 40, height: 40, excavate: true, opacity: 0,
            } : undefined} />
          {adornment && mark ? <image href={mark} x={104} y={104} width={32} height={32} /> : adornment && Icon ? (
            <g color="#ffffff">
              <rect x={103} y={103} width={34} height={34} rx={8} fill={moduleColor} />
              <Icon x={110} y={110} size={20} />
            </g>
          ) : null}
        </svg>
      ) : <span className="px-2 text-center text-xs text-neutral-700">{url ? "QR no disponible" : "Cargando QR…"}</span>}
    </div>
  )
}
