export const GIROS = [
  { valor: "cafeteria", etiqueta: "Cafetería" },
  { valor: "restaurante", etiqueta: "Restaurante o taquería" },
  { valor: "barberia", etiqueta: "Barbería o salón" },
  { valor: "gimnasio", etiqueta: "Gimnasio" },
  { valor: "panaderia", etiqueta: "Panadería o pastelería" },
  { valor: "otro", etiqueta: "Otro" },
] as const

export const SUCURSALES = [
  { valor: "1", etiqueta: "1 sucursal" },
  { valor: "2-5", etiqueta: "2 a 5 sucursales" },
  { valor: "6-15", etiqueta: "6 a 15 sucursales" },
  { valor: "16+", etiqueta: "Más de 15" },
] as const

export const PLANES = ["Lite", "Pro"] as const

export function esContactoDemo(contacto: string) {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contacto)) return true
  const digits = contacto.replace(/\D/g, "")
  return /^[+()\d .-]+$/.test(contacto) && digits.length >= 10 && digits.length <= 15
}
