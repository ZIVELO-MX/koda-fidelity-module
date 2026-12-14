"use client"

import type { ReactNode } from "react"
import { ImageIcon, Shapes } from "lucide-react"
import { RadioGroup, RadioGroupItem } from "./radio-group"
import { cn } from "@/lib/utils"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { CoverLogo } from "./cover-logo"
import { type CoverLogoShape, type MarkShape } from "./cover-shape"
import { IconPicker } from "./icon-picker"

const markTabClass = "text-foreground dark:text-foreground transition-colors motion-reduce:transition-none hover:bg-muted data-[state=active]:border-primary data-[state=active]:bg-primary/10 data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:border-primary dark:data-[state=active]:bg-primary/10"

const shapes = [
  { value: "square", label: "Cuadrado", corners: "rounded-none" },
  { value: "rounded", label: "Esquinas redondeadas", corners: "rounded-[4px]" },
  { value: "circle", label: "Circular", corners: "rounded-full" },
] as const

function MarkShapePicker({ label, shape, onChange }: {
  label: string
  shape: MarkShape
  onChange: (shape: MarkShape) => void
}) {
  return (
    <RadioGroup value={shape} aria-label={label} className="grid grid-cols-3 gap-2"
      onValueChange={value => {
        const option = shapes.find(candidate => candidate.value === value)
        if (option) onChange(option.value)
      }}>
      {shapes.map(({ value, label, corners }) => (
        <RadioGroupItem key={value} value={value} aria-label={label}
          className="flex aspect-auto h-auto min-h-14 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border-border bg-card px-2 py-2.5 text-center text-xs font-medium text-foreground shadow-none transition-colors motion-reduce:transition-none hover:bg-muted data-[state=checked]:border-primary data-[state=checked]:bg-primary/10">
          <span aria-hidden className={cn("size-5 border border-current", corners)} />
          {label}
        </RadioGroupItem>
      ))}
    </RadioGroup>
  )
}

export function LogoIconPicker({ mode, onModeChange, logo, logoShape = "square", onLogoChange, onLogoBusy, onLogoShapeChange, icon, onIconChange, iconShape, onIconShapeChange, logoOptions, iconOptions }: {
  mode: "logo" | "icon"
  onModeChange: (mode: "logo" | "icon") => void
  logo?: string | null
  logoShape?: CoverLogoShape
  onLogoChange: (logo: string | null) => void
  onLogoBusy: (busy: boolean) => void
  onLogoShapeChange?: (shape: MarkShape) => void
  icon: string | null
  onIconChange: (icon: string | null) => void
  iconShape: MarkShape
  onIconShapeChange: (shape: MarkShape) => void
  logoOptions?: ReactNode
  iconOptions?: ReactNode
}) {
  return (
    <Tabs value={mode} onValueChange={value => {
      if (value === "logo" || value === "icon") onModeChange(value)
    }}>
      <TabsList aria-label="Logo o icono" className="w-full">
        <TabsTrigger value="logo" className={markTabClass}><ImageIcon aria-hidden /> Logo</TabsTrigger>
        <TabsTrigger value="icon" className={markTabClass}><Shapes aria-hidden /> Icono</TabsTrigger>
      </TabsList>
      <TabsContent value="logo" className="fidelity-qr-enter space-y-3 pt-1">
        <CoverLogo src={logo} shape={logoShape} onChange={onLogoChange} onBusyChange={onLogoBusy} />
        {onLogoShapeChange ? (
          <MarkShapePicker label="Forma del logo" shape={logoShape === "rectangle" ? "rounded" : logoShape} onChange={onLogoShapeChange} />
        ) : null}
        {logoOptions}
      </TabsContent>
      <TabsContent value="icon" className="fidelity-qr-enter space-y-3 pt-1">
        {iconOptions}
        <IconPicker value={icon} onChange={onIconChange} />
        <MarkShapePicker label="Forma del ícono" shape={iconShape} onChange={onIconShapeChange} />
      </TabsContent>
    </Tabs>
  )
}
