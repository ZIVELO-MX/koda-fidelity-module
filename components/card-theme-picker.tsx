"use client"

import { Check, Shapes } from "lucide-react"
import { useId } from "react"
import { PatronDeIconos } from "@/components/patron-de-iconos"
import { CARD_ICON_PATTERN_CODE, esAcabadoPro, iconosDelTema, nombreDeTema, pielDeTarjeta, type ColorDeTexto } from "@/lib/temas-de-tarjeta"

type Option = { id: string; code: string | null; plan: string }
const suggestedColors: Readonly<Partial<Record<string, string>>> = {
  barberia: "#1e3a5f",
  cafeteria: "#704226",
  farmacia: "#0f6562",
  futbol: "#216247",
  gimnasio: "#4b3b74",
  hamburguesas: "#8a451b",
  heladeria: "#943d71",
  navidad: "#14532d",
  panaderia: "#8b5519",
  pizzeria: "#8a3826",
  "salon-belleza": "#774382",
  sushi: "#a1283a",
  taqueria: "#4b642b",
  veterinaria: "#17647c",
}

const brandOption: Option = { id: "", code: null, plan: "LITE" }

export function CardThemePicker({
  themes, value, onChange, finishCode, onFinishChange, brandColor, iconName, textColor,
}: {
  themes: Option[]
  value: string
  onChange: (value: string) => void
  finishCode: string
  onFinishChange: (code: string) => void
  brandColor: string
  iconName?: string | null
  textColor: ColorDeTexto
}) {
  const name = useId()
  const pattern = themes.find(({ id }) => id === value)
  const patternGroups = [
    { title: "Patrón propio", options: [brandOption, ...themes.filter(({ code }) => code === CARD_ICON_PATTERN_CODE)] },
    { title: "Patrones de íconos", options: themes.filter(({ code }) => iconosDelTema(code)) },
    { title: "Otros temas", options: themes.filter(({ code }) => code !== CARD_ICON_PATTERN_CODE && !iconosDelTema(code) && !esAcabadoPro(code)) },
  ]
  const finishGroups = [{ title: "", options: [brandOption, ...themes.filter(({ code }) => esAcabadoPro(code))] }]

  return (
    <div className="space-y-4">
      {[{ legend: "Patrón", groups: patternGroups, isFinish: false }, { legend: "Acabado", groups: finishGroups, isFinish: true }].map(({ legend, groups, isFinish }) => (
        <fieldset key={legend} className="min-w-0 space-y-3">
          <legend className="mb-1 text-sm font-medium text-foreground">{legend}</legend>
          {groups.filter(({ options }) => options.length > 0).map(({ title, options }) => (
            <div key={title} className="space-y-2">
              {title && <p className="text-xs text-muted-foreground">{title}</p>}
              {title === "Patrones de íconos" && (
                <p className="text-xs text-muted-foreground">
                  Las muestras usan colores sugeridos. Al elegir un patrón, tu tarjeta conserva su color.
                </p>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {options.map(({ id, code, plan }) => {
                  const optionValue = isFinish ? code ?? "" : id
                  const selected = (isFinish ? finishCode : value) === optionValue
                  const patternIcons = iconosDelTema(isFinish ? pattern?.code : code, iconName)
                  const sampleColor = (!isFinish && code && suggestedColors[code]) || brandColor
                  const skin = pielDeTarjeta(isFinish ? code : null, sampleColor, textColor)
                  return (
                    <label key={id} className="relative min-w-0 cursor-pointer">
                      <input type="radio" name={isFinish ? `${name}-finish` : name} value={optionValue} checked={selected}
                        onChange={() => (isFinish ? onFinishChange : onChange)(optionValue)} className="peer sr-only" />
                      <span className="block h-full rounded-xl border border-border bg-card p-1.5 transition-colors hover:border-primary/60 peer-checked:border-primary peer-checked:ring-1 peer-checked:ring-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring">
                        <span data-theme-swatch="" aria-hidden="true" className="relative block h-14 overflow-hidden rounded-lg"
                          style={{ backgroundColor: sampleColor, backgroundImage: skin.fondo }}>
                          {skin.velo && <span className="absolute inset-0" style={{ backgroundImage: skin.velo }} />}
                          {patternIcons && (
                            <PatronDeIconos iconos={patternIcons} opacidad={0.76}
                              escala={0.5} columnas={4} filas={1} />
                          )}
                          {code === CARD_ICON_PATTERN_CODE && !patternIcons && (
                            <Shapes className="absolute inset-0 m-auto size-5 text-white/80" />
                          )}
                          {selected && (
                            <span className="absolute right-1 top-1 rounded-full bg-primary p-1 text-primary-foreground">
                              <Check className="size-3" />
                            </span>
                          )}
                        </span>
                        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 px-1 py-1.5 text-xs font-medium text-foreground">
                          {code ? nombreDeTema(code) : isFinish ? "Estándar" : "Solo color de marca"}
                          {plan === "PRO" && <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-bold text-foreground">Pro</span>}
                        </span>
                        {code === CARD_ICON_PATTERN_CODE && !patternIcons && (
                          <span className="block px-1 pb-1 text-[11px] text-muted-foreground">{iconName === "logo" ? "El logo no se repite. Elige un ícono del catálogo." : "Elige un ícono para repetirlo."}</span>
                        )}
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          ))}
        </fieldset>
      ))}
    </div>
  )
}
