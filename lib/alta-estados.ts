import { isExpired } from "@/lib/card-utils"

export type MotivoNoDisponible = "vencida" | "no-disponible"
export type MotivoAlta = MotivoNoDisponible | "no-encontrada" | "sin-conexion" | "sesion-vencida" | "tarjeta-propia"

export function motivoNoDisponible(card: {
  isActive: boolean
  status?: string | null
  expiresAt: Date | string | null
}): MotivoNoDisponible | null {
  if (isExpired(card.expiresAt)) return "vencida"
  return !card.isActive || (card.status && card.status !== "ACTIVE") ? "no-disponible" : null
}

/** Código con el que `POST /api/join` rechaza al negocio dueño de la tarjeta. */
export const CODIGO_TARJETA_PROPIA = "KF-JOIN-OWN-CARD"

const MIS_TARJETAS = { texto: "Ver mis tarjetas", href: "/my-cards" }
const CONSERVACION = "Si ya tenías sellos, siguen guardados en tus tarjetas."

const MENSAJES = {
  "no-encontrada": {
    titulo: "Este enlace no lleva a ninguna tarjeta",
    detalle: "Revisa el enlace o pídele al negocio que te lo comparta de nuevo.",
    accion: { texto: "Ir al inicio", href: "/" },
  },
  vencida: {
    titulo: "Esta tarjeta no está disponible por ahora",
    detalle: CONSERVACION,
    accion: MIS_TARJETAS,
  },
  "no-disponible": {
    titulo: "Esta tarjeta no está disponible",
    detalle: CONSERVACION,
    accion: MIS_TARJETAS,
  },
  "sesion-vencida": {
    titulo: "Vuelve a iniciar sesión",
    detalle: "Necesitamos verificar tu sesión para mostrarte esta tarjeta.",
    accion: { texto: "Iniciar sesión", href: "/login" },
  },
  // El enlace lleva el id de la tarjeta: la página lo arma.
  "tarjeta-propia": {
    titulo: "Esta tarjeta es de tu negocio",
    detalle: "Con la sesión de tu negocio no puedes darte de alta como cliente. Mira cómo la ven tus clientes en la vista previa.",
    accion: { texto: "Ver la vista previa", href: "" },
  },
  "sin-conexion": {
    titulo: "No pudimos cargar la tarjeta",
    detalle: "Inténtalo de nuevo en unos momentos.",
    accion: { texto: "Reintentar", href: "" },
  },
} satisfies Record<MotivoAlta, { titulo: string; detalle: string; accion: { texto: string; href: string } }>

export function mensajeDeAlta(motivo: MotivoAlta) {
  return MENSAJES[motivo]
}

/** Pantalla del QR con el que un negocio devuelve su tarjeta a un cliente. */
export const RUTA_RECUPERAR_TARJETA = "/recuperar-tarjeta"

/** Pantalla del enlace con el que un negocio suma a alguien a su equipo. */
export const RUTA_INVITACION = "/invitacion"

/** El alta de quien aceptará una invitación: Core le da su negocio y su rol. */
export function esAltaDeEquipo(accountType: unknown, next: string | null | undefined) {
  return accountType === "TEAM" && next === RUTA_INVITACION
}

/** El alta de cliente que viene de un QR: vuelve a su pantalla con la sesión abierta. */
export function esAltaDesdeQr(accountType: unknown, next: string | null | undefined) {
  return accountType === "CUSTOMER" && (next === RUTA_RECUPERAR_TARJETA || /^\/join\/[A-Za-z0-9_-]+$/.test(next ?? ""))
}
