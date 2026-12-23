/**
 * Cliente del alta guiada contra `/api/onboarding`.
 *
 * La primera versión de esta pantalla guardaba el borrador en `localStorage`
 * porque el backend no tenía dónde ponerlo. Ya lo tiene: `OnboardingProgress`
 * persiste paso, estado, los dos borradores, el origen y la modalidad de cobro,
 * con `draftVersion` para no pisar escrituras. Guardar en el navegador ahora
 * sería mentir: el negocio cambiaría de equipo y se encontraría el alta vacía.
 *
 * Aquí no se decide nada del flujo. El servidor es el dueño del paso y del
 * estado; esto solo lee, guarda y pide avanzar.
 */
export type OnboardingStep = "INTRO" | "BUSINESS" | "CARD" | "CARD_READY" | "ACQUISITION" | "PAYWALL"
export type OnboardingStatus = "IN_PROGRESS" | "AWAITING_PAYMENT" | "ACTIVE"
export type BillingInterval = "MONTHLY" | "ANNUAL"

/** Los valores que acepta el contrato. No son texto libre. */
export const ORIGENES = [
  { valor: "REFERRAL", etiqueta: "Un conocido me lo recomendó" },
  { valor: "SOCIAL", etiqueta: "Lo vi en redes sociales" },
  { valor: "SEARCH", etiqueta: "Lo busqué en internet" },
  // Hasta el 22 de diciembre de 2026 decía «Ya uso Koda POS».
  { valor: "KODA_POS", etiqueta: "Soy usuario del ecosistema Koda" },
  { valor: "EVENT", etiqueta: "Lo conocí en un evento" },
  { valor: "SALES_TEAM", etiqueta: "El equipo de ventas hace buen trabajo" },
  { valor: "OTHER", etiqueta: "Otro" },
] as const

export type AcquisitionSource = (typeof ORIGENES)[number]["valor"]

/** Las opciones de sellos del diseño. Ni un campo libre ni un número al azar. */

export type Categoria = { id: string; name: string }

export type Tema = { id: string; code: string; plan: "LITE" | "PRO" }

/**
 * De dónde sale el estado. `mock` es el onboarding temporal de development: no
 * persiste nada y vive mientras el proceso esté arriba. La pantalla lo dice,
 * porque probar sobre datos que no se guardan y no saberlo es peor que no
 * poder probar.
 */
export type ModoDelAlta = "live" | "mock"

export type BorradorDeNegocio = { ownerName?: string; name?: string; categoryId?: string; iconName?: string; logo?: string; hasUploadedLogo?: boolean }
export type BorradorDeTarjeta = {
  name?: string
  reward?: string
  stampsRequired?: number
  brandColor?: string
  /** El tema **elegido**. No se toca al degradar: lo que cambia es el efectivo. */
  themeId?: string | null
  finishCode?: string | null
  textColor?: "AUTO" | "DARK" | "LIGHT"
  iconName?: string | null
  stampIconName?: string | null
}

export type EstadoDelAlta = {
  step: OnboardingStep
  status: OnboardingStatus
  draftVersion: number
  negocio: BorradorDeNegocio
  tarjeta: BorradorDeTarjeta
  acquisitionSource: AcquisitionSource | null
  selectedBillingInterval: BillingInterval | null
  primeraTarjetaId: string | null
  categorias: Categoria[]
  temas: Tema[]
  modo: ModoDelAlta
  /** Plan efectivo de la cuenta. Decide si un acabado Pro llega a verse. */
  plan: "LITE" | "PRO"
  /** Nombre real del negocio, si ya existe en la cuenta. */
  nombreDeLaCuenta: string | null
  /** Correo de la sesión. Va en el correo a soporte de FID-0028. */
  correoDeLaCuenta: string | null
}

/** Motivo por el que una llamada del alta no se pudo completar. */
export type FalloDelAlta =
  | { tipo: "sesion" }
  | { tipo: "conflicto"; mensaje: string }
  | { tipo: "validacion"; mensaje: string }
  | { tipo: "red" }
  | { tipo: "servidor"; mensaje: string; requestId?: string }

export class ErrorDelAlta extends Error {
  constructor(readonly fallo: FalloDelAlta) {
    super(fallo.tipo === "sesion" ? "Sesión expirada" : "mensaje" in fallo ? fallo.mensaje : "Error del alta")
    this.name = "ErrorDelAlta"
  }
}

const objeto = (valor: unknown): Record<string, unknown> =>
  valor && typeof valor === "object" ? (valor as Record<string, unknown>) : {}

const texto = (valor: unknown): string | undefined => (typeof valor === "string" && valor ? valor : undefined)

function normalizar(cuerpo: unknown): EstadoDelAlta {
  const raiz = objeto(cuerpo)
  const onboarding = objeto(raiz.onboarding)
  const progreso = objeto(onboarding.onboardingProgress)
  if (typeof progreso.draftVersion !== "number") {
    throw new ErrorDelAlta({ tipo: "servidor", mensaje: "La respuesta del alta no trae el progreso." })
  }
  const negocio = objeto(progreso.businessDraft)
  const tarjeta = objeto(progreso.cardDraft)
  const categorias = Array.isArray(raiz.categories) ? raiz.categories : []
  const temas = Array.isArray(raiz.themes) ? raiz.themes : []

  return {
    step: (texto(progreso.step) as OnboardingStep) ?? "INTRO",
    status: (texto(progreso.status) as OnboardingStatus) ?? "IN_PROGRESS",
    draftVersion: progreso.draftVersion,
    negocio: { ownerName: texto(negocio.ownerName), name: texto(negocio.name), categoryId: texto(negocio.categoryId), iconName: texto(negocio.iconName), logo: texto(negocio.logo), ...(negocio.hasUploadedLogo === true && { hasUploadedLogo: true }) },
    tarjeta: {
      name: texto(tarjeta.name),
      reward: texto(tarjeta.reward),
      stampsRequired: typeof tarjeta.stampsRequired === "number" ? tarjeta.stampsRequired : undefined,
      brandColor: texto(tarjeta.brandColor),
      themeId: texto(tarjeta.themeId),
      finishCode: texto(tarjeta.finishCode),
      textColor: tarjeta.textColor === "DARK" || tarjeta.textColor === "AUTO" || tarjeta.textColor === "LIGHT" ? tarjeta.textColor : "LIGHT",
      iconName: typeof tarjeta.iconName === "string" ? tarjeta.iconName : tarjeta.iconName === null ? null : undefined,
      stampIconName: typeof tarjeta.stampIconName === "string" ? tarjeta.stampIconName : tarjeta.stampIconName === null ? null : undefined,
    },
    acquisitionSource: (texto(progreso.acquisitionSource) as AcquisitionSource) ?? null,
    selectedBillingInterval: (texto(progreso.selectedBillingInterval) as BillingInterval) ?? null,
    primeraTarjetaId: texto(progreso.firstCardId) ?? null,
    categorias: categorias
      .map((c) => objeto(c))
      .filter((c) => texto(c.id) && texto(c.name))
      .map((c) => ({ id: String(c.id), name: String(c.name) })),
    temas: temas
      .map((t) => objeto(t))
      .filter((t) => texto(t.id) && texto(t.code))
      .map((t) => ({
        id: String(t.id),
        code: String(t.code),
        plan: t.plan === "PRO" ? ("PRO" as const) : ("LITE" as const),
      })),
    modo: texto(raiz.mode) === "mock" ? "mock" : "live",
    plan: texto(objeto(raiz.accountContext).plan) === "PRO" ? "PRO" : "LITE",
    nombreDeLaCuenta: texto(objeto(objeto(raiz.accountContext).business).name) ?? null,
    correoDeLaCuenta: texto(objeto(objeto(raiz.accountContext).user).email) ?? null,
  }
}

async function pedir(init: RequestInit & { method: string }): Promise<EstadoDelAlta> {
  let res: Response
  try {
    res = await fetch("/api/onboarding", {
      ...init,
      headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
    })
  } catch {
    throw new ErrorDelAlta({ tipo: "red" })
  }

  const cuerpo = await res.json().catch(() => null)

  if (!res.ok) {
    const sobre = objeto(cuerpo)
    const mensaje = texto(sobre.error) ?? "El servidor no pudo completar la operación."
    if (res.status === 401 || res.status === 403) throw new ErrorDelAlta({ tipo: "sesion" })
    if (res.status === 409) throw new ErrorDelAlta({ tipo: "conflicto", mensaje })
    if (res.status === 400 || res.status === 422) throw new ErrorDelAlta({ tipo: "validacion", mensaje })
    throw new ErrorDelAlta({
      tipo: "servidor",
      mensaje,
      requestId: texto(sobre.requestId) ?? res.headers.get("x-request-id") ?? undefined,
    })
  }

  return normalizar(cuerpo)
}

export const leerAlta = () => pedir({ method: "GET" })

export const guardarBorrador = (
  draftVersion: number,
  cambios: {
    business?: BorradorDeNegocio
    card?: BorradorDeTarjeta
    acquisitionSource?: AcquisitionSource | null
    selectedBillingInterval?: BillingInterval | null
  },
) => pedir({ method: "PATCH", body: JSON.stringify({ draftVersion, ...cambios }) })

export type AccionDelAlta =
  | "complete_intro" | "skip_intro" | "complete_business" | "complete_card" | "complete_card_ready"
  | "complete_acquisition" | "skip_acquisition" | "select_billing_interval" | "open_paywall" | "activate_demo_pro" | "activate_onboarding_lite" | "activate_onboarding_pro"

export const avanzar = (accion: AccionDelAlta, draftVersion: number, billingInterval?: BillingInterval) =>
  pedir({ method: "POST", body: JSON.stringify({ action: accion, draftVersion, billingInterval }) })

/**
 * Conserva lo que ya sabíamos cuando la respuesta no lo trae.
 *
 * `normalizar` reconstruye el estado entero desde el cuerpo, así que una
 * respuesta sin `themes` dejaba `temas: []` y el selector de temas desaparecía a
 * mitad del alta; sin `accountContext`, `plan` caía a `LITE` y un acabado Pro ya
 * elegido se repintaba como Lite sin que nadie lo pidiera.
 *
 * El servidor ya manda el contexto en los tres verbos, pero esta pantalla no
 * debería romperse si algún día deja de hacerlo: vaciar un catálogo es inventar
 * un catálogo vacío, y eso es tan falso como inventar un dato.
 *
 * La regla es solo para lo que **nunca** es legítimamente vacío a mitad del
 * alta: los catálogos y la identidad de la cuenta. El paso, el estado, los
 * borradores y la versión siempre vienen de la respuesta, porque ahí sí manda
 * el servidor.
 */
export function conservarContexto(previo: EstadoDelAlta | null, nuevo: EstadoDelAlta): EstadoDelAlta {
  if (!previo) return nuevo
  // Una respuesta sin ningún catálogo es una respuesta sin contexto: es el
  // marcador de que el servidor contestó solo con el progreso. Con ese marcador
  // se conserva también el plan, que `normalizar` habría dejado en LITE por
  // defecto y no porque el servidor lo dijera.
  const sinContexto = !nuevo.categorias.length && !nuevo.temas.length
  return {
    ...nuevo,
    categorias: nuevo.categorias.length ? nuevo.categorias : previo.categorias,
    temas: nuevo.temas.length ? nuevo.temas : previo.temas,
    plan: sinContexto ? previo.plan : nuevo.plan,
    nombreDeLaCuenta: nuevo.nombreDeLaCuenta ?? previo.nombreDeLaCuenta,
    correoDeLaCuenta: nuevo.correoDeLaCuenta ?? previo.correoDeLaCuenta,
  }
}
