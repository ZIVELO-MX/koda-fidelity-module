import { useId } from "react"
import { Check, Shapes, type LucideIcon } from "lucide-react"
import { getCardIcon } from "@/lib/card-icons"
import { grosor, ICONOS_POR_GIRO, LADO, NOMBRES_DE_TEMA, POSICIONES, suggestedColors } from "@/lib/qr-patterns"

export function resolveQrPattern(pattern: string, businessIcon?: LucideIcon, customIcon?: LucideIcon) {
  if (pattern === "business" && businessIcon) return [businessIcon]
  if (pattern === "custom" && customIcon) return [customIcon]
  return (ICONOS_POR_GIRO[pattern] ?? []).flatMap(name => getCardIcon(name)?.Icon ?? [])
}

export function QrPatternDefinition({ id, icons, color, scale = 1 }: {
  id: string
  icons: LucideIcon[]
  color: string
  scale?: number
}) {
  if (icons.length === 0) return null
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width={LADO * scale} height={LADO * scale} viewBox={`0 0 ${LADO} ${LADO}`}>
      {POSICIONES.map(({ x, y, tamano, giro }, index) => {
        const Icon = icons[index % icons.length]
        return (
          <g key={index} transform={`translate(${x} ${y}) rotate(${giro})`} color={color}>
            <Icon x={-tamano / 2} y={-tamano / 2} size={tamano} strokeWidth={grosor(tamano * scale)} />
          </g>
        )
      })}
    </pattern>
  )
}

export function FidelityQrPatternPicker({ value, onChange, color, businessIcon, customIcon }: {
  value: string
  onChange: (pattern: string) => void
  color: string
  businessIcon?: LucideIcon
  customIcon?: LucideIcon
}) {
  const id = useId()
  const groups = [
    { label: "Patrón propio", entries: [
      ["plain", "Solo color de marca"],
      ["custom", "Elegir ícono"],
      ...(businessIcon ? [["business", "Ícono del negocio"]] : []),
    ] },
    { label: "Patrones de íconos", entries: Object.entries(NOMBRES_DE_TEMA) },
  ]
  return (
    <fieldset className="grid min-w-0 gap-3">
      <legend className="mb-2 text-sm font-medium">Patrón</legend>
      {groups.map(({ label, entries }) => (
        <div key={label} className="grid gap-2">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {entries.map(([pattern, name]) => {
              const selected = value === pattern
              const patternId = `${id}-${pattern}`
              const icons = resolveQrPattern(pattern, businessIcon, customIcon)
              return (
                <label key={pattern} className="relative min-w-0 cursor-pointer">
                  <input type="radio" name={id} value={pattern} checked={selected} onChange={() => onChange(pattern)} className="peer sr-only" />
                  <span className="block h-full rounded-xl border border-border bg-card p-1 hover:border-primary/60 peer-checked:border-primary peer-checked:ring-1 peer-checked:ring-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">
                    <span className="relative block h-10 overflow-hidden rounded-md" style={{ backgroundColor: suggestedColors[pattern] ?? color }} aria-hidden>
                      {icons.length > 0 ? (
                        <svg className="absolute inset-0 size-full">
                          <defs><QrPatternDefinition id={patternId} icons={icons} color="#fff" scale={0.5} /></defs>
                          <rect width="100%" height="100%" fill={`url(#${patternId})`} opacity={0.76} />
                        </svg>
                      ) : pattern === "custom" ? <Shapes className="absolute inset-0 m-auto size-4 text-white" /> : null}
                      {selected ? <span className="absolute top-1 right-1 rounded-full bg-primary p-1 text-primary-foreground"><Check className="size-3" /></span> : null}
                    </span>
                    <span className="block px-0.5 py-1 text-center text-xs font-medium">{name}</span>
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      ))}
    </fieldset>
  )
}
