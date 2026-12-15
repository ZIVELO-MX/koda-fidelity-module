"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { getCardIcon } from "@/lib/card-icons"
import type { CoverLogoShape, MarkShape } from "./cover-shape"
import { LogoIconPicker } from "./logo-icon-picker"

export function useFidelityQrMark(businessLogo: string | null, iconName?: string, preferredMode?: "logo" | "icon", shape?: CoverLogoShape, preferredIconShape?: MarkShape) {
  const businessIcon = getCardIcon(iconName)
  const [enabled, setEnabled] = useState(false)
  const [mode, setMode] = useState<"logo" | "icon">(
    businessIcon && (preferredMode === "icon" || !businessLogo) ? "icon" : "logo",
  )
  const [logoOverride, setLogoOverride] = useState<string | null>()
  const [logoShape, setLogoShape] = useState<MarkShape>(shape === "square" || shape === "circle" ? shape : "rounded")
  const [iconShape, setIconShape] = useState<MarkShape>(preferredIconShape ?? "rounded")
  const [icon, setIcon] = useState<string | null>(businessIcon?.name ?? null)
  const [busy, setBusy] = useState(false)
  const logo = logoOverride === undefined ? businessLogo : logoOverride

  return {
    enabled, setEnabled, mode, setMode, logo, logoShape, setLogoShape, icon, setIcon, iconShape, setIconShape, busy, setBusy,
    setLogoOverride, canRestoreLogo: Boolean(businessLogo && logoOverride !== undefined), businessIcon,
    activeLogo: enabled && mode === "logo" ? logo ?? undefined : undefined,
    activeIcon: enabled && mode === "icon" ? getCardIcon(icon)?.Icon : undefined,
  }
}

export function FidelityQrMarkPicker({ mark }: { mark: ReturnType<typeof useFidelityQrMark> }) {
  const BusinessIcon = mark.businessIcon?.Icon
  const businessIconName = mark.businessIcon?.name

  return (
    <LogoIconPicker mode={mark.mode} onModeChange={mark.setMode} logo={mark.logo}
      onLogoChange={mark.setLogoOverride} onLogoBusy={mark.setBusy}
      logoShape={mark.logoShape} onLogoShapeChange={mark.setLogoShape}
      icon={mark.icon} onIconChange={mark.setIcon} iconShape={mark.iconShape} onIconShapeChange={mark.setIconShape}
      logoOptions={mark.canRestoreLogo ? (
        <Button type="button" variant="outline" onClick={() => mark.setLogoOverride(undefined)}>Usar el logo del negocio</Button>
      ) : null}
      iconOptions={BusinessIcon && businessIconName ? (
        <Button type="button" variant={mark.icon === businessIconName ? "secondary" : "outline"}
          className="justify-start" aria-pressed={mark.icon === businessIconName}
          onClick={() => mark.setIcon(mark.icon === businessIconName ? null : businessIconName)}>
          <BusinessIcon aria-hidden /> Usar ícono del negocio
        </Button>
      ) : null} />
  )
}
