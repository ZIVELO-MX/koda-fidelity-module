import Image from "next/image"
import { CreditCard } from "lucide-react"
import { getCardIcon } from "@/lib/card-icons"
import { PatronDeIconos } from "@/components/patron-de-iconos"
import { derivarMarca } from "@/lib/color-marca"
import { iconosDelTema } from "@/lib/temas-de-tarjeta"
import { cardTextColor } from "@/lib/color-utils"
import { cn } from "@/lib/utils"

export const programPanel = "min-w-0 rounded-xl border border-t-4 bg-card shadow-xs transition-shadow hover:shadow-md"

export function ProgramBackdrop({ color, themeCode, iconName }: {
  color: string
  themeCode?: string | null
  iconName?: string | null
}) {
  const icons = iconosDelTema(themeCode, iconName) ?? [getCardIcon(iconName)?.Icon ?? CreditCard]
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]">
      <PatronDeIconos iconos={icons} color={derivarMarca(color).base} opacidad={0.08} escala={0.65} />
    </div>
  )
}

export function ProgramIcon({ iconName, color, logo, className }: {
  iconName?: string | null
  color: string
  logo?: string | null
  className?: string
}) {
  const Icon = getCardIcon(iconName)?.Icon ?? CreditCard
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg", className)}
      style={{ backgroundColor: color, color: cardTextColor(color) }}>
      {iconName === "logo" && logo
        ? <Image unoptimized src={logo} alt="" width={26} height={26} className="size-6 object-contain" />
        : <Icon className="size-4" aria-hidden />}
    </span>
  )
}

export function ProgramStatus({ expired, locked }: { expired?: boolean; locked?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
      expired || locked
        ? "bg-amber-100 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300"
        : "bg-green-100 text-green-700 dark:bg-green-950/30 dark:text-green-300")}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {locked ? "Bloqueada por plan" : expired ? "Vencida" : "Activa"}
    </span>
  )
}
