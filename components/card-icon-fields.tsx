"use client"

import { IconPicker } from "@/components/dashboard/icon-picker"

export function CardIconFields({
  iconName, stampIconName, onIconChange, onStampIconChange, businessLogoUrl,
}: {
  iconName: string | null
  stampIconName: string | null
  onIconChange: (icon: string | null) => void
  onStampIconChange: (icon: string | null) => void
  businessLogoUrl?: string | null
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div role="group" aria-label="Ícono de la tarjeta" className="space-y-2">
        <p className="text-sm font-medium">Ícono de la tarjeta</p>
        <p className="text-xs text-muted-foreground">Identifica la tarjeta y puede repetirse como patrón.</p>
        <IconPicker value={iconName} onChange={onIconChange} businessLogoUrl={businessLogoUrl} />
      </div>
      <div role="group" aria-label="Ícono del sello" className="space-y-2">
        <p className="text-sm font-medium">Ícono del sello</p>
        <p className="text-xs text-muted-foreground">Si dejas este campo vacío, se usa el sello predeterminado.</p>
        <IconPicker value={stampIconName} onChange={onStampIconChange} businessLogoUrl={businessLogoUrl} />
      </div>
    </div>
  )
}
