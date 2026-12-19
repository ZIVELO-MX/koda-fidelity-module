"use client"

import { QRCodeSVG } from "qrcode.react"
import { Stamp } from "lucide-react"
import { cn } from "@/lib/utils"
import { mezclar } from "@/lib/color-marca"
import { getCardIcon } from "@/lib/card-icons"
import { PatronDeIconos } from "@/components/patron-de-iconos"
import { iconosDelTema, pielDeTarjeta } from "@/lib/temas-de-tarjeta"

/** Columnas para repartir los sellos en filas parejas de hasta cinco: 8 → 4 + 4, 7 → 4 + 3. */
export function columnasDeSellos(total: number) {
  const filas = Math.max(1, Math.ceil(total / 5))
  return Math.max(1, Math.ceil(total / filas))
}

interface LoyaltyCardPreviewProps {
  businessName: string
  businessLogo?: string
  iconName?: string | null
  stampIconName?: string | null
  customerName?: string
  currentStamps: number
  maxStamps: number
  reward: string
  expirationDate?: string
  brandColor?: string
  className?: string
  showQR?: boolean
  qrValue?: string
  onMemberClick?: () => void
  milestoneClaims?: { stampNumber: number; iconName: string | null }[]
  /**
   * Código del tema **efectivo**, no del elegido. Cuando el negocio tiene un
   * acabado Pro sin plan que lo sostenga, el servidor manda `effectiveThemeId`
   * en null y aquí llega null: la tarjeta se pinta con el color del negocio,
   * que es lo que pide el diseño. La selección no se pierde, solo no se aplica.
   */
  themeCode?: string | null
  finishCode?: string | null
  textColor?: "AUTO" | "DARK" | "LIGHT"
}

export function LoyaltyCardPreview({
  businessName,
  businessLogo,
  iconName,
  stampIconName,
  customerName = "Tu Nombre",
  currentStamps,
  maxStamps,
  reward,
  expirationDate,
  brandColor = "#f97316",
  className,
  showQR = true,
  qrValue = "https://fidelity.zivelo.dev/card/demo",
  onMemberClick,
  milestoneClaims = [],
  themeCode = null,
  finishCode,
  textColor = "LIGHT",
}: LoyaltyCardPreviewProps) {
  const stamps = Array.from({ length: maxStamps }, (_, i) => i < currentStamps)
  const columnas = columnasDeSellos(maxStamps)
  const anchoDeSello = `calc((100% - ${(columnas - 1) * 0.5}rem) / ${columnas})`
  const milestonePositions = new Map(milestoneClaims.map(c => [c.stampNumber, c]))

  // La piel sale del tema efectivo. Sin tema, el color del negocio.
  const piel = pielDeTarjeta(finishCode ?? themeCode, brandColor, textColor)

  const patron = iconosDelTema(themeCode, iconName)

  // La piel mantiene el fondo y la decoración constantes. Solo cambia la tinta;
  // el aviso del selector informa si la combinación queda con poco contraste.
  const fg = piel.texto
  const capa = (a: number) => (piel.aparta === 255 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`)
  const overlay = capa(0.12)
  const overlayIcon = capa(0.2)
  const stampBg = "rgba(255,255,255,0.95)"
  const stampBorder = capa(0.3)
  const footerBg = capa(0.1)

  return (
    <div
      className={cn(
        "relative w-full max-w-sm mx-auto rounded-3xl overflow-hidden shadow-xl dark:ring-1 dark:ring-white/10",
        className,
      )}
      style={{ backgroundImage: piel.fondo, backgroundColor: brandColor }}
    >
      {/* El acabado, si el tema lo pide: va encima del fondo y debajo de todo
          lo demás, así que no toca la forma de la tarjeta. */}
      {piel.velo && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: piel.velo }} />
      )}

      {/* El patrón. Sin él la tarjeta es un color plano, y era la pieza que
          separaba la landing del producto. */}
      {patron && <PatronDeIconos iconos={patron} opacidad={0.12} />}

      {/* Hero section */}
      <div className="relative px-6 pt-6 pb-4">
        <div className="flex items-center gap-3 mb-4">
          {iconName === "logo" && businessLogo ? (
            <img
              src={businessLogo}
              alt={businessName}
              className="w-16 h-16 rounded-2xl object-contain p-1"
            />
          ) : (() => {
            const icon = getCardIcon(iconName)
            const IconComp = icon?.Icon
            return (
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center font-bold text-2xl"
                style={{ backgroundColor: overlayIcon, color: fg }}
              >
                {IconComp ? <IconComp className="h-7 w-7" /> : businessName.charAt(0)}
              </div>
            )
          })()}
          <div>
            <p className="text-xs uppercase tracking-wide" style={{ color: fg }}>Tarjeta de Lealtad</p>
            <p className="font-semibold text-lg leading-tight" style={{ color: fg }}>{businessName}</p>
          </div>
        </div>

        {/* Customer name */}
        <div
          className={`rounded-xl px-4 py-3 mb-2 ${onMemberClick ? "cursor-pointer hover:opacity-80 transition-opacity" : ""}`}
          style={{ backgroundColor: overlay }}
          onClick={onMemberClick}
          role={onMemberClick ? "button" : undefined}
          tabIndex={onMemberClick ? 0 : undefined}
          onKeyDown={onMemberClick ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onMemberClick() } } : undefined}
        >
          <p className="text-xs mb-0.5" style={{ color: fg }}>Miembro</p>
          <p className="font-medium" style={{ color: fg }}>{customerName}</p>
        </div>
      </div>

      {/* Stamps section */}
      <div className="px-6 pb-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-medium" style={{ color: fg }}>Tu Progreso</p>
          <p className="text-sm" style={{ color: fg }}>
            {currentStamps}/{maxStamps}
          </p>
        </div>
        {/* Cada sello mide lo mismo que en una fila de cinco; la última fila corta queda centrada. */}
        <div
          className="mx-auto flex flex-wrap justify-center gap-2"
          style={{ width: `calc((100% - 2rem) / 5 * ${columnas} + ${(columnas - 1) * 0.5}rem)` }}
        >
          {stamps.map((filled, i) => {
            const stampPosition = i + 1
            const milestoneClaim = milestonePositions.get(stampPosition)
            const isMilestone = !!milestoneClaim

            return (
              <div
                key={i}
                className={cn(
                  "aspect-square shrink-0 rounded-xl flex items-center justify-center",
                  isMilestone && filled
                    ? "shadow-md"
                    : filled
                      ? "stamp-filled shadow-sm"
                      : "border-2 border-dashed",
                )}
                style={{
                  width: anchoDeSello,
                  ...(isMilestone && filled
                    ? { backgroundColor: brandColor, boxShadow: "0 0 0 2px rgba(255,255,255,0.4) inset" }
                    : filled
                      ? {
                          backgroundColor: stampBg,
                          transitionDelay: `${i * 55}ms`,
                        }
                      : { borderColor: stampBorder }),
                }}
              >
                {filled && (() => {
                  if (isMilestone) {
                    const milestoneIcon = getCardIcon(milestoneClaim.iconName)
                    const MilestoneIconComp = milestoneIcon?.Icon ?? Stamp
                    return <MilestoneIconComp className="w-5 h-5" style={{ color: "#ffffff" }} strokeWidth={2} />
                  }
                  // El sello no hereda el ícono de la tarjeta: son dos decisiones
                  // distintas, y heredarlo hacía que elegir el ícono de la
                  // tarjeta cambiara los sellos sin pedirlo. Sin elección propia,
                  // un sello es un sello.
                  if (stampIconName === "logo" && businessLogo) {
                    return <img src={businessLogo} alt="" className="w-5 h-5 object-contain rounded" />
                  }
                  const cardIcon = getCardIcon(stampIconName)
                  const StampIcon = cardIcon?.Icon ?? Stamp
                  return <StampIcon className="w-5 h-5" style={{ color: brandColor }} strokeWidth={2} />
                })()}
              </div>
            )
          })}
        </div>
      </div>

      {/* Reward */}
      <div className="px-6 pb-4">
        <div
          className="rounded-xl px-4 py-3 text-center"
          style={{ backgroundColor: overlay }}
        >
          <p className="text-xs mb-0.5" style={{ color: fg }}>Premio</p>
          <p className="font-semibold" style={{ color: fg }}>{reward}</p>
        </div>
      </div>

      {/* QR Code */}
      {showQR && (
        <div className="flex justify-center pb-4">
          <div
            className="rounded-xl p-2"
            style={{ backgroundColor: "rgba(255,255,255,0.95)" }}
          >
            <QRCodeSVG
              value={qrValue}
              size={80}
              level="M"
              fgColor={brandColor}
            />
          </div>
        </div>
      )}

      {/* Footer */}
      <div
        className="flex items-center justify-between px-6 py-3 text-xs"
        style={{ backgroundColor: footerBg }}
      >
        {expirationDate && <span style={{ color: fg }}>Vence: {expirationDate}</span>}
        <span className="ml-auto" style={{ color: fg }}>Con tecnología de Koda</span>
      </div>
    </div>
  )
}
