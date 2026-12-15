import type { LucideIcon } from "lucide-react"
import { useId } from "react"

/**
 * El patrón de íconos que convierte un degradado en un tema.
 *
 * Sin él una tarjeta se ve como un color sólido: el patrón es lo que hace que
 * una cafetería se vea de cafetería. Lo usan el carrusel de la landing y la
 * tarjeta del producto, para que enseñen lo mismo.
 *
 * Se repite en mosaicos de 150px con seis íconos por mosaico, en las
 * posiciones, tamaños y giros del diseño. El grosor del trazo se corrige por
 * escala para que un ícono de 16px no se vea más gordo que uno de 30.
 */
const POSICIONES = [
  { x: 34, y: 30, tamano: 30, giro: -14 },
  { x: 104, y: 52, tamano: 22, giro: 20 },
  { x: 60, y: 96, tamano: 26, giro: 10 },
  { x: 118, y: 112, tamano: 18, giro: -26 },
  { x: 22, y: 120, tamano: 16, giro: 34 },
  { x: 126, y: 22, tamano: 16, giro: 6 },
]

const LADO = 150

/** El diseño dibuja a 1.7 sobre un viewBox de 24. */
function grosor(tamano: number): number {
  return (1.7 * 24) / tamano
}

export function PatronDeIconos({
  iconos,
  opacidad = 0.14,
  color = "#ffffff",
  escala = 1,
}: {
  iconos: LucideIcon[]
  opacidad?: number
  color?: string
  escala?: number
}) {
  const patternId = useId()
  if (iconos.length === 0) return null
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
      style={{ opacity: opacidad, color }}
    >
      <defs>
        <pattern id={patternId} patternUnits="userSpaceOnUse" width={LADO * escala} height={LADO * escala}
          viewBox={`0 0 ${LADO} ${LADO}`}>
          {POSICIONES.map(({ x, y, tamano, giro }, i) => {
            const Icono = iconos[i % iconos.length]
            return (
              <g key={i} transform={`translate(${x} ${y}) rotate(${giro})`}>
                <Icono x={-tamano / 2} y={-tamano / 2} size={tamano}
                  strokeWidth={grosor(tamano * escala)} />
              </g>
            )
          })}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  )
}
