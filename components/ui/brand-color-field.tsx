"use client"

import { Check, Pipette } from "lucide-react"
import { useId, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

const presets = [
  { name: "Naranja", value: "#f97316" },
  { name: "Azul", value: "#3b82f6" },
  { name: "Verde", value: "#10b981" },
  { name: "Púrpura", value: "#8b5cf6" },
  { name: "Rosa", value: "#ec4899" },
  { name: "Ámbar", value: "#f59e0b" },
]

type ScreenColorPicker = Window & {
  EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> }
}

export function BrandColorField({ value, onChange, brandPreset }: {
  value: string
  onChange: (color: string) => void
  brandPreset?: { color: string | null; businessName: string }
}) {
  const businessColor = brandPreset?.color?.toLowerCase()
  const businessSwatch = businessColor && /^#[0-9a-f]{6}$/.test(businessColor)
    ? { name: brandPreset?.businessName.trim() ? `Color de ${brandPreset.businessName.trim()}` : "Color de marca", value: businessColor }
    : null
  const swatches = businessSwatch
    ? [businessSwatch, ...presets.filter(preset => preset.value !== businessSwatch.value)]
    : presets
  const errorId = useId()
  const nativePicker = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)

  function select(color: string) {
    setDraft(null)
    setInvalid(false)
    if (color.toLowerCase() !== value.toLowerCase()) onChange(color)
  }

  function commitHex() {
    if (draft === null) return
    const hex = draft.trim().replace(/^#/, "")
    if (/^[a-f0-9]{6}$/i.test(hex)) select(`#${hex.toLowerCase()}`)
    else setInvalid(true)
  }

  async function pickFromScreen() {
    const EyeDropper = (window as ScreenColorPicker).EyeDropper
    if (!EyeDropper) {
      nativePicker.current?.click()
      return
    }
    try {
      select((await new EyeDropper().open()).sRGBHex)
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) nativePicker.current?.focus()
    }
  }

  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium text-foreground">Color de marca</legend>
      <div className="space-y-3 rounded-xl border border-border bg-card p-3">
        <div className="flex items-center gap-2">
          <label className="relative size-10 shrink-0 overflow-hidden rounded-lg border border-border focus-within:ring-2 focus-within:ring-ring" style={{ backgroundColor: value }}>
            <input ref={nativePicker} type="color" aria-label="Abrir selector de color" value={value}
              onChange={(event) => select(event.currentTarget.value)}
              className="absolute inset-0 size-full cursor-pointer opacity-0" />
          </label>
          <Input aria-label="Color en hexadecimal" placeholder="Escribe el código HEX" value={draft ?? value.toUpperCase()} maxLength={7}
            aria-invalid={invalid || undefined} aria-describedby={invalid ? errorId : undefined}
            className="h-10 min-w-0 max-w-32 font-mono uppercase"
            onChange={(event) => { setDraft(event.currentTarget.value); setInvalid(false) }}
            onBlur={commitHex}
            onKeyDown={(event) => {
              if (event.key === "Enter") { event.preventDefault(); commitHex() }
              if (event.key === "Escape") { setDraft(null); setInvalid(false) }
            }} />
          <Button type="button" variant="outline" size="icon" className="size-10 shrink-0"
            aria-label="Cuentagotas" title="Cuentagotas" onClick={() => void pickFromScreen()}>
            <Pipette aria-hidden="true" className="size-4" />
          </Button>
        </div>
        {invalid && <p id={errorId} role="alert" className="text-xs text-destructive">Escribe seis dígitos hexadecimales, como #F97316.</p>}
        <div className="flex flex-wrap gap-2" aria-label="Colores sugeridos" role="group">
          {swatches.map(swatch => {
            const { name, value: color } = swatch
            const active = color === value.toLowerCase()
            const button = (
              <button key={color} type="button" aria-label={name} aria-pressed={active} onClick={() => select(color)}
                className={cn("grid size-8 place-items-center rounded-full border border-black/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring", active && "ring-2 ring-ring ring-offset-2 ring-offset-card")}
                style={{ backgroundColor: color }}>
                {active && <Check aria-hidden="true" className="size-4 rounded-full bg-black/65 p-0.5 text-white" />}
              </button>
            )

            return swatch === businessSwatch ? (
              <Tooltip key={color}>
                <TooltipTrigger asChild>{button}</TooltipTrigger>
                <TooltipContent sideOffset={6}>{name}</TooltipContent>
              </Tooltip>
            ) : button
          })}
        </div>
      </div>
    </fieldset>
  )
}
