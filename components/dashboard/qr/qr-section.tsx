"use client"

import { useRef, useState } from "react"
import { Download, ImageIcon, Palette, QrCode, SlidersHorizontal, Square, Type } from "lucide-react"
import { BrandColorField } from "./brand-color-field"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { getCardIcon } from "@/lib/card-icons"
import { cn } from "@/lib/utils"
import { QrField, QrOptionalSection, QrSettingsDisclosure } from "./fields"
import { IconPicker } from "./icon-picker"
import { FidelityQrMarkPicker, useFidelityQrMark } from "./qr-mark"
import { FidelityQrArtwork, defaultQrOrder, qrFormats, type QrElement, type QrFormat, type QrSpacingMode, type QrTitle } from "./qr-artwork"
import { qrEncoding } from "./qr-encoding"
import type { QrFileFormat } from "./qr-export"
import { FidelityQrPatternPicker } from "./qr-pattern-picker"

import { FidelityQrElementOrder, type QrDropTarget } from "./qr-element-order"

export function FidelityQrSection({ business, href, filename }: {
  business: { name: string; brandColor: string; logoUrl: string | null; iconName: string | null }
  href: string
  filename: string
}) {
  const iconName = business.iconName ?? undefined
  const [format, setFormat] = useState<QrFormat>("vertical")
  const [pattern, setPattern] = useState("cafeteria")
  const [patternIconName, setPatternIconName] = useState<string | null>(null)
  const [customColor, setCustomColor] = useState<string>()
  const [primary, setPrimary] = useState<Partial<Record<QrFormat, string>>>({})
  const [secondary, setSecondary] = useState("")
  const [showPrimary, setShowPrimary] = useState(true)
  const [showSecondary, setShowSecondary] = useState(false)
  const [showTitle, setShowTitle] = useState(true)
  const [orders, setOrders] = useState<Partial<Record<QrFormat, QrElement[]>>>({})
  const [spacingOpen, setSpacingOpen] = useState(true)
  const [backgroundOpen, setBackgroundOpen] = useState(false)
  const [spacing, setSpacing] = useState(16)
  const [spacingMode, setSpacingMode] = useState<QrSpacingMode>("inside")
  const [qrOptionsOpen, setQrOptionsOpen] = useState(false)
  const [plate, setPlate] = useState(true)
  const centerMark = useFidelityQrMark(business.logoUrl, iconName)
  const titleMark = useFidelityQrMark(business.logoUrl, iconName)
  const logoBusy = format !== "raw" && (centerMark.busy || titleMark.busy)
  const [file, setFile] = useState<QrFileFormat>("png")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const previewRef = useRef<HTMLDivElement>(null)
  const color = customColor ?? business.brandColor
  const { available, canShowMark, level } = qrEncoding(href)
  const BusinessIcon = getCardIcon(iconName)?.Icon
  const PatternIcon = getCardIcon(patternIconName)?.Icon
  const titleName = business.name.trim()
  const title: QrTitle | undefined = showTitle && titleName ? {
    name: titleName,
    logo: titleMark.activeLogo,
    icon: titleMark.activeIcon,
    shape: titleMark.mode === "logo" ? titleMark.logoShape : titleMark.iconShape,
  } : undefined
  const layout = qrFormats[format]
  const raw = format === "raw"
  const order = orders[format] ?? defaultQrOrder(format)
  function moveElement(item: QrElement, target: QrDropTarget) {
    setOrders(current => {
      const next = (current[format] ?? defaultQrOrder(format)).filter(element => element !== item)
      next.splice(next.indexOf(target.item) + Number(target.after), 0, item)
      return { ...current, [format]: next }
    })
  }

  async function download() {
    const artwork = previewRef.current?.querySelector("svg")
    if (!artwork || !available || busy || logoBusy) return
    setError("")
    setBusy(true)
    try {
      const { exportFidelityQr } = await import("./qr-export")
      await exportFidelityQr(artwork, file, `${filename}-qr-${format}`, layout.mm)
    } catch {
      setError("No se pudo descargar el QR. Intenta de nuevo.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fidelity-qr-theme space-y-4">
      <Card className="py-4 shadow-none">
        <CardContent>
          <fieldset className="min-w-0" disabled={busy}>
            <legend className="mb-2 text-sm font-medium">Formato de la pieza</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              {(Object.entries(qrFormats) as [QrFormat, typeof layout][]).map(([value, { label, icon: Icon }]) => (
                <label key={value} className="relative min-w-0 cursor-pointer">
                  <input className="peer sr-only" type="radio" name="fidelity-qr-format" value={value} checked={format === value}
                    onChange={() => { setFormat(value); setError("") }} />
                  <span className="flex h-full flex-col items-center justify-center gap-1.5 rounded-lg border bg-card px-2 py-2.5 text-center text-xs font-medium transition-colors motion-reduce:transition-none hover:bg-muted peer-checked:border-primary peer-checked:bg-primary/10 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">
                    <Icon className="size-5" aria-hidden />{label}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </CardContent>
      </Card>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.14fr)_minmax(0,1fr)] md:items-start">
        <Card className="py-5 shadow-none">
          <CardContent>
            {raw ? <p className="text-sm text-muted-foreground">Exporta únicamente el código con su margen blanco de lectura.</p> : (
              <fieldset className="grid min-w-0 gap-4" disabled={busy}>
                <QrSettingsDisclosure icon={SlidersHorizontal} title="Separación de la pieza" expanded={spacingOpen} onToggle={setSpacingOpen}>
                  <div className="grid grid-cols-2 gap-2">
                    {([{ value: "inside", label: "Interna" }, { value: "outside", label: "Interna y bordes" }] as const)
                      .map(({ value, label }) => (
                        <Button key={value} type="button" variant={spacingMode === value ? "secondary" : "outline"}
                          aria-pressed={spacingMode === value} onClick={() => setSpacingMode(value)}>{label}</Button>
                      ))}
                  </div>
                  <QrField label={`Separación · ${spacing} px`}>
                    {id => <input id={id} type="range" min={4} max={20} step={2} value={spacing} className="h-6 w-full accent-primary"
                      onChange={event => setSpacing(event.currentTarget.valueAsNumber)} />}
                  </QrField>
                </QrSettingsDisclosure>
                <QrSettingsDisclosure icon={Palette} title="Fondo" expanded={backgroundOpen} onToggle={setBackgroundOpen}>
                  <BrandColorField label="Color del fondo" value={color} onChange={setCustomColor} useCoverPalette
                    brandPreset={{ name: "Color de marca", color: business.brandColor, selected: customColor === undefined, onSelect: () => setCustomColor(undefined) }} />
                  <FidelityQrPatternPicker value={pattern} onChange={setPattern} color={color} businessIcon={BusinessIcon} customIcon={PatternIcon} />
                  {pattern === "custom" ? <div className="grid gap-2">
                    <p className="text-sm font-medium">Ícono del patrón</p>
                    <IconPicker value={patternIconName} onChange={setPatternIconName} />
                  </div> : null}
                </QrSettingsDisclosure>
                <FidelityQrElementOrder order={order} onMove={moveElement} renderElement={(item, grip) => {
                  if (item === "title") return (
                    <QrOptionalSection icon={Type} title="Título del negocio" enabled={showTitle} headerAction={grip} onToggle={setShowTitle}>
                      <QrOptionalSection icon={ImageIcon} title="Logo o ícono junto al nombre"
                        enabled={titleMark.enabled} onToggle={titleMark.setEnabled}>
                        <FidelityQrMarkPicker mark={titleMark} />
                      </QrOptionalSection>
                    </QrOptionalSection>
                  )
                  if (item === "primary") return (
                    <QrOptionalSection icon={Type} title="Mensaje principal" enabled={showPrimary} headerAction={grip} onToggle={setShowPrimary}>
                      <Input className="placeholder:text-muted-foreground" aria-label="Texto del mensaje principal" maxLength={64} value={primary[format] ?? layout.message}
                        onChange={event => setPrimary({ ...primary, [format]: event.target.value })} />
                    </QrOptionalSection>
                  )
                  if (item === "secondary") return (
                    <QrOptionalSection icon={Type} title="Mensaje secundario" enabled={showSecondary} headerAction={grip} onToggle={setShowSecondary}>
                      <Input className="placeholder:text-muted-foreground" aria-label="Texto del mensaje secundario" placeholder="Escribe un mensaje complementario" maxLength={55} value={secondary}
                        onChange={event => setSecondary(event.target.value)} />
                    </QrOptionalSection>
                  )
                  return (
                    <QrSettingsDisclosure icon={QrCode} title="Código QR" expanded={qrOptionsOpen} onToggle={setQrOptionsOpen} headerAction={grip}>
                      <QrOptionalSection icon={Square} title="Fondo blanco alrededor del QR"
                        description="Agrega un recuadro extra por fuera del código." enabled={plate} onToggle={setPlate} />
                      <fieldset disabled={!canShowMark} className="grid gap-2">
                        <QrOptionalSection icon={ImageIcon} title="Logo o ícono en el centro"
                          enabled={canShowMark && centerMark.enabled} onToggle={centerMark.setEnabled}>
                          <FidelityQrMarkPicker mark={centerMark} />
                        </QrOptionalSection>
                        {available && !canShowMark ? <p className="text-xs text-muted-foreground">El logo y los íconos centrales requieren un enlace público corto.</p> : null}
                      </fieldset>
                    </QrSettingsDisclosure>
                  )
                }} />
              </fieldset>
            )}
          </CardContent>
        </Card>
        <Card className="py-5 shadow-none md:sticky md:top-20">
          <CardContent className="grid gap-3">
            <figure className="grid gap-3">
              <figcaption className="flex items-center justify-between gap-2 text-sm font-medium">
                Vista previa <span className="text-right text-xs font-normal text-muted-foreground">{layout.label}</span>
              </figcaption>
              <div ref={previewRef} className="grid min-h-56 place-items-center rounded-lg border bg-muted p-4">
                {available ? (
                  <div key={format} className={cn("fidelity-qr-enter max-w-full", format === "tent" && "max-w-34")}>
                    <FidelityQrArtwork format={format} url={href} level={level} color={color} pattern={pattern}
                      businessIcon={BusinessIcon} patternIcon={PatternIcon} centerIcon={canShowMark ? centerMark.activeIcon : undefined}
                      centerLogo={canShowMark ? centerMark.activeLogo : undefined} centerLogoShape={centerMark.logoShape} centerIconShape={centerMark.iconShape} title={title}
                      primary={showPrimary ? primary[format] ?? layout.message : ""} secondary={showSecondary ? secondary : ""} plate={plate} spacing={spacing} spacingMode={spacingMode} order={order} />
                  </div>
                ) : (
                  <div className="space-y-3 text-center text-sm text-muted-foreground">
                    <p>{href ? "El enlace de registro es demasiado largo para generar un QR."
                      : "El enlace de registro todavía no está disponible."}</p>
                  </div>
                )}
              </div>
              {available && format === "tent" ? <p className="text-xs text-muted-foreground">La línea punteada marca el doblez.</p> : null}
            </figure>
            <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
              {error ? <p className="mr-auto text-sm text-destructive" role="alert">{error}</p> : null}
              <Select value={file} onValueChange={value => setFile(value as QrFileFormat)} disabled={busy}>
                <SelectTrigger aria-label="Tipo de archivo"><SelectValue /></SelectTrigger>
                <SelectContent className="fidelity-qr-theme">
                  <SelectItem value="png">PNG</SelectItem>
                  <SelectItem value="svg">SVG</SelectItem>
                  <SelectItem value="pdf">PDF</SelectItem>
                </SelectContent>
              </Select>
              <Button type="button" className="bg-primary text-white hover:bg-primary/90" onClick={download} disabled={!available || busy || logoBusy}><Download aria-hidden />{busy ? "Preparando…" : "Descargar"}</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
