import { useId } from "react"
import { Circle, FoldVertical, QrCode, RectangleHorizontal, RectangleVertical, Square, type LucideIcon } from "lucide-react"
import { QRCodeSVG } from "qrcode.react"
import type { MarkShape } from "./cover-shape"
import { QrPatternDefinition, resolveQrPattern } from "./qr-pattern-picker"

export const qrFormats = {
  raw: { label: "QR crudo", icon: QrCode, width: 240, height: 240, qr: 240, message: "", mm: [50, 50] },
  vertical: { label: "Tarjeta vertical", icon: RectangleVertical, width: 240, height: 340, qr: 148, message: "Descubre nuestra tarjeta", mm: [90, 127.5] },
  horizontal: { label: "Tarjeta horizontal", icon: RectangleHorizontal, width: 340, height: 220, qr: 154, message: "Escanea para unirte", mm: [127.5, 82.5] },
  tent: { label: "Tent de mesa", icon: FoldVertical, width: 240, height: 640, qr: 148, message: "Escanea para unirte", mm: [90, 240] },
  sticker: { label: "Sticker circular", icon: Circle, width: 260, height: 260, qr: 126, message: "Unirme", mm: [90, 90] },
  coaster: { label: "Posavasos cuadrado", icon: Square, width: 260, height: 260, qr: 138, message: "Unirme", mm: [95, 95] },
} as const

export type QrFormat = keyof typeof qrFormats
export type QrSpacingMode = "inside" | "outside"
export type QrElement = "title" | "primary" | "qr" | "secondary"
const standardOrder: readonly QrElement[] = ["title", "primary", "qr", "secondary"]
const compactOrder: readonly QrElement[] = ["title", "qr", "primary", "secondary"]

export function defaultQrOrder(format: QrFormat) {
  return format === "coaster" || format === "sticker" ? compactOrder : standardOrder
}

function markCornerRadius(shape: MarkShape, size: number) {
  if (shape === "circle") return size / 2
  return shape === "square" ? 0 : size * 0.2
}

function titleMarkSize(compact: boolean) {
  return compact ? 21 : 26
}

// The available chord gets narrower near the curved edge of a sticker.
function circleContentWidth(radius: number, centerOffset: number, blockHeight: number) {
  const extent = Math.abs(centerOffset) + blockHeight / 2
  return 2 * Math.sqrt(Math.max(0, radius ** 2 - extent ** 2))
}

function textLines(text: string, limit: number) {
  const words = text.trim().split(/\s+/)
  const lines: string[] = []
  for (const word of words) {
    const current = lines.at(-1)
    if (!current || (lines.length < 2 && current.length + word.length + 1 > limit)) lines.push(word)
    else lines[lines.length - 1] = `${current} ${word}`
  }
  return lines.filter(Boolean)
}

function svgSize(text: string, maxWidth: number, limit: number) {
  return Math.min(limit, maxWidth / (Math.max(text.length, 1) * 0.62))
}

export type QrTitle = {
  name: string
  logo?: string
  icon?: LucideIcon
  shape: MarkShape
}

function QrBusinessTitle({ title, x, y, maxWidth, compact, color, clipId }: {
  title: QrTitle
  x: number
  y: number
  maxWidth: number
  compact: boolean
  color: string
  clipId: string
}) {
  const { name, logo, icon: Icon, shape } = title
  const hasMark = Boolean(logo || Icon)
  const size = titleMarkSize(compact)
  const markWidth = hasMark ? size : 0
  const gap = hasMark ? 7 : 0
  const fontSize = svgSize(name, maxWidth - markWidth - gap, compact ? 13 : 16)
  const nameWidth = name.length * fontSize * 0.55
  const left = -(markWidth + gap + nameWidth) / 2
  const corner = markCornerRadius(shape, size)

  return (
    <g transform={`translate(${x} ${y})`} data-qr-element="title">
      {logo ? (
        <>
          <clipPath id={clipId}><rect x={left} y={-size / 2} width={markWidth} height={size} rx={corner} /></clipPath>
          <image href={logo} x={left} y={-size / 2} width={markWidth} height={size}
            preserveAspectRatio="xMidYMid meet" clipPath={`url(#${clipId})`} />
        </>
      ) : Icon ? (
        <>
          <rect data-qr-icon-shape={shape} x={left} y={-size / 2} width={markWidth} height={size} rx={corner} fill={color} opacity={0.12} />
          <Icon x={left + markWidth / 2 - size / 4} y={-size / 4} size={size / 2} color={color} />
        </>
      ) : null}
      <text x={hasMark ? left + markWidth + gap : 0} y={fontSize * 0.34}
        textAnchor={hasMark ? "start" : "middle"} textLength={hasMark ? nameWidth : undefined}
        lengthAdjust="spacingAndGlyphs" fill="#261b17" fontSize={fontSize} fontWeight={700}>{name}</text>
    </g>
  )
}

export function FidelityQrArtwork({ format, url, level, businessIcon, patternIcon, centerIcon: Icon, centerLogo, centerLogoShape, centerIconShape, color, pattern, primary, secondary, plate, title, spacing, spacingMode, order }: {
  format: QrFormat
  url: string
  level: "H" | "M" | "L"
  businessIcon?: LucideIcon
  patternIcon?: LucideIcon
  centerIcon?: LucideIcon
  centerLogo?: string
  centerLogoShape: MarkShape
  centerIconShape: MarkShape
  color: string
  pattern: string
  primary: string
  secondary: string
  plate: boolean
  title?: QrTitle
  spacing: number
  spacingMode: QrSpacingMode
  order: readonly QrElement[]
}) {
  const id = useId()
  const patternId = `${id}-pattern`
  const faceId = `${id}-face`
  const { width, height, qr: preferredQr } = qrFormats[format]
  const raw = format === "raw"
  const tent = format === "tent"
  const circle = format === "sticker"
  const horizontal = format === "horizontal"
  const faceHeight = tent ? height / 2 : height
  const compact = circle || format === "coaster"
  const outside = spacingMode === "outside"
  const edge = outside ? spacing : 16
  const radius = width / 2 - edge
  const platePadding = plate && !raw ? 5 : 0
  const primaryText = primary.trim()
  const secondaryText = secondary.trim()
  const shortCaption = /^unirme[.!?]?$/i.test(primaryText)
  const accentWord = !compact && !horizontal && !shortCaption ? primaryText.match(/\s+(tarjeta[.!?]?)$/i) : null
  const regularText = accentWord ? primaryText.slice(0, accentWord.index) : primaryText
  const lines = horizontal || shortCaption ? [regularText].filter(Boolean) : textLines(regularText, compact ? 21 : 15)
  const lineHeight = horizontal || compact ? 18 : 24
  const accentHeight = accentWord ? 31 : 0
  const heights = {
    title: title ? titleMarkSize(compact || horizontal) : 0,
    primary: lines.length * lineHeight + accentHeight,
    secondary: secondaryText ? 15 : 0,
    qr: 0,
  }
  const visible = order.filter(item => item === "qr" || heights[item] > 0)
  const heightOf = (items: QrElement[]) => items.reduce((sum, item) => sum + heights[item] + spacing, 0)
  const qrIndex = visible.indexOf("qr")
  const beforeQr = heightOf(visible.slice(0, qrIndex))
  const afterQr = heightOf(visible.slice(qrIndex + 1))
  const qrOffset = Math.abs(beforeQr - afterQr) / 2
  const verticalEdge = circle && visible.length > 1 ? edge + 12 : edge
  const circleLimit = Math.sqrt(Math.max(0, 2 * radius ** 2 - qrOffset ** 2)) - qrOffset
  const maxOuterQr = Math.min(faceHeight - verticalEdge * 2 - beforeQr - afterQr, width - edge * 2, circle ? circleLimit : Infinity)
  const qr = raw ? preferredQr : Math.min(preferredQr, maxOuterQr - 2 * platePadding)
  heights.qr = qr + 2 * platePadding
  const stackHeight = beforeQr + heights.qr + afterQr
  const stackTop = (faceHeight - stackHeight) / 2
  const positions = { title: 0, primary: 0, qr: 0, secondary: 0 }
  let top = stackTop
  for (const item of visible) {
    positions[item] = top
    top += heights[item] + spacing
  }
  const centerX = width / 2
  const qrX = (width - qr) / 2
  const qrTop = raw ? 0 : positions.qr + platePadding
  function blockWidth(item: QrElement) {
    const middle = positions[item] + heights[item] / 2
    return circle ? circleContentWidth(radius, middle - faceHeight / 2, heights[item]) : width - 2 * edge
  }
  const channels = color.replace(/^#/, "").match(/.{2}/g)?.map(channel => parseInt(channel, 16)) ?? [38, 27, 23]
  const fill = channels.map(channel => Math.round(250 * 0.83 + channel * 0.17))
  const accent = channels.map((channel, index) => Math.round(channel * 0.42 + [38, 27, 23][index] * 0.58))
  const textColor = "#261b17"
  const icons = resolveQrPattern(pattern, businessIcon, patternIcon)
  const hasCenterMark = !raw && Boolean(Icon || centerLogo)
  const inset = qr * 0.17
  const markX = qrX + (qr - inset) / 2
  const markY = qrTop + (qr - inset) / 2
  const logoInset = inset * 0.84
  const logoX = markX + (inset - logoInset) / 2
  const logoY = markY + (inset - logoInset) / 2
  const iconSize = logoInset * 0.78
  const logoClipId = `${id}-center-logo`
  const matrix = (
    <QRCodeSVG x={qrX} y={qrTop} value={url} size={qr} level={level} marginSize={4} title="Código QR de registro"
      imageSettings={hasCenterMark ? {
        src: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E",
        width: inset, height: inset, excavate: true, opacity: 0,
      } : undefined} />
  )

  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}
      className="block h-auto max-w-full" role="img" aria-label={qrFormats[format].label}>
      {raw ? matrix : (
        <>
          <defs>
            <QrPatternDefinition id={patternId} icons={icons} color={color} />
            <g id={faceId} fontFamily="Arial, sans-serif" textAnchor="middle">
              {circle ? <circle cx={width / 2} cy={height / 2} r={width / 2} fill={`rgb(${fill.join(",")})`} />
                : <rect width={width} height={faceHeight} rx={format === "coaster" ? 24 : 0} fill={`rgb(${fill.join(",")})`} />}
              {icons.length > 0 ? (
                circle ? <circle cx={width / 2} cy={height / 2} r={width / 2} fill={`url(#${patternId})`} opacity={0.23} />
                  : <rect width={width} height={faceHeight} rx={format === "coaster" ? 24 : 0} fill={`url(#${patternId})`} opacity={0.23} />
              ) : null}
              {visible.map(item => {
                if (item === "title" && title) return <QrBusinessTitle key={item} title={title} x={centerX}
                  y={positions.title + heights.title / 2} maxWidth={blockWidth(item)}
                  compact={compact || horizontal} color={color} clipId={`${id}-title-mark`} />
                if (item === "primary") return (
                  <g key={item} data-qr-element="primary" transform={`translate(${centerX} ${positions.primary})`}>
                    {lines.map((line, index) => (
                      <text key={index} y={index * lineHeight + lineHeight * 0.77} fill={shortCaption ? `rgb(${accent.join(",")})` : textColor}
                        fontFamily="Georgia, serif" fontWeight={700} fontStyle={shortCaption ? "italic" : undefined}
                        fontSize={svgSize(line, blockWidth(item), compact || horizontal ? 17 : 24)}>{line}</text>
                    ))}
                    {accentWord ? <text y={heights.primary - 7} fontFamily="Georgia, serif" fontWeight={700}
                      fontStyle="italic" textDecoration="underline" fill={`rgb(${accent.join(",")})`}
                      fontSize={svgSize(accentWord[1], blockWidth(item), 30)}>{accentWord[1]}</text> : null}
                  </g>
                )
                if (item === "secondary") return <text key={item} data-qr-element="secondary" x={centerX} y={positions.secondary + 11}
                  fontSize={svgSize(secondaryText, blockWidth(item), 12)} fill={textColor}>{secondaryText}</text>
                return (
                  <g key={item} data-qr-element="qr">
                    {plate ? <rect x={qrX - platePadding} y={qrTop - platePadding} width={heights.qr} height={heights.qr} rx={8} fill="#fff" /> : null}
                    {matrix}
                    {hasCenterMark ? (
                      <g aria-hidden>
                        <rect x={markX} y={markY} width={inset} height={inset} rx={inset * 0.12} fill="#fff" />
                        {centerLogo ? (
                          <>
                            <clipPath id={logoClipId}>
                              <rect x={logoX} y={logoY} width={logoInset} height={logoInset} rx={markCornerRadius(centerLogoShape, logoInset)} />
                            </clipPath>
                            <image href={centerLogo} x={logoX} y={logoY} width={logoInset} height={logoInset}
                              preserveAspectRatio="xMidYMid meet" clipPath={`url(#${logoClipId})`} />
                          </>
                        )
                          : Icon ? (
                          <>
                            <rect data-qr-icon-shape={centerIconShape} x={logoX} y={logoY} width={logoInset}
                              height={logoInset} rx={markCornerRadius(centerIconShape, logoInset)} fill={`rgb(${fill.join(",")})`} />
                            <Icon x={markX + (inset - iconSize) / 2} y={markY + (inset - iconSize) / 2} size={iconSize} color={textColor} strokeWidth={1.8} />
                          </>
                        ) : null}
                      </g>
                    ) : null}
                  </g>
                )
              })}
            </g>
          </defs>
          {tent ? <use href={`#${faceId}`} transform={`translate(${width} ${faceHeight}) rotate(180)`} /> : null}
          <use href={`#${faceId}`} y={tent ? faceHeight : 0} />
          {tent ? <line x1={0} x2={width} y1={faceHeight} y2={faceHeight} stroke="#62564d" strokeDasharray="6 4" /> : null}
        </>
      )}
    </svg>
  )
}
