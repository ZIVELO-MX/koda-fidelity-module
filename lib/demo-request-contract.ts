import { z } from "zod"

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
export const DEMO_RECIPIENT = "contacto@zivelo.dev"

export function esContactoDemo(contacto: string) {
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contacto)) return true
  const digits = contacto.replace(/\D/g, "")
  return /^[+()\d .-]+$/.test(contacto) && digits.length >= 10 && digits.length <= 15
}

export const demoRequestSchema = z.object({
  nombre: z.string().trim().min(2).max(120),
  negocio: z.string().trim().min(1).max(120),
  giro: z.enum(GIROS.map(giro => giro.valor)),
  sucursales: z.enum(SUCURSALES.map(sucursales => sucursales.valor)),
  contacto: z.string().trim().max(254).refine(esContactoDemo),
  plan: z.enum(["", ...PLANES]).default(""),
}).strict()

export type DemoRequest = z.infer<typeof demoRequestSchema>
