import { Stamp } from "lucide-react"
import { PatronDeIconos } from "@/components/patron-de-iconos"
import { iconosDelTema, pielDeTarjeta } from "@/lib/temas-de-tarjeta"
import { ProgramIcon } from "./program-identity"

export type ProgramThumbnailProps = {
  name: string
  color: string
  iconName?: string | null
  logo?: string | null
  stampGoal: number
  themeCode?: string | null
  finishCode?: string | null
  textColor?: "AUTO" | "DARK" | "LIGHT"
}

export function ProgramThumbnail({ name, color, iconName, logo, stampGoal, themeCode, finishCode, textColor }: ProgramThumbnailProps) {
  const skin = pielDeTarjeta(finishCode ?? themeCode, color, textColor)
  const pattern = iconosDelTema(themeCode, iconName)
  return (
    <div role="img" aria-label={`Vista previa de ${name}, ${stampGoal} ${stampGoal === 1 ? "sello" : "sellos"}`}
      className="relative flex aspect-[1.55] w-full max-w-56 min-w-0 flex-col justify-between overflow-hidden rounded-xl p-2.5 shadow-sm sm:p-3"
      style={{ backgroundColor: color, backgroundImage: skin.fondo, color: skin.texto }}>
      {skin.velo && <div aria-hidden="true" className="absolute inset-0" style={{ backgroundImage: skin.velo }} />}
      {pattern && <PatronDeIconos iconos={pattern} opacidad={0.12} escala={0.65} />}
      <div aria-hidden="true" className="relative flex min-w-0 items-center gap-1.5">
        <ProgramIcon iconName={iconName} color={color} logo={logo} className="size-7 rounded-md ring-1 ring-white/25" />
        <span className="line-clamp-2 min-w-0 break-words text-xs leading-tight font-semibold">{name}</span>
      </div>
      <span aria-hidden="true" className="relative mt-1 flex w-fit items-center gap-1 rounded-full border border-current/25 px-1.5 py-0.5 text-[11px] leading-tight font-medium">
        <Stamp className="size-3" /> {stampGoal} {stampGoal === 1 ? "sello" : "sellos"}
      </span>
    </div>
  )
}
