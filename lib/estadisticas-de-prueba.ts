import type { Prisma } from "@prisma/client"
import { ConflictError } from "@/lib/api-utils"
import { desplazarFechaLocal, fechaLocal, inicioDeFechaLocal } from "@/lib/dia-local"
import { localDemoBusinessId, localDemoProfiles } from "@/lib/local-demo-profiles"
import { desplazarMes, ultimoMesCerrado } from "@/lib/resumen-mensual"

/**
 * Escenarios de Estadísticas para el negocio demo (modo dev → Eventos).
 * Las fechas son relativas a hoy en la zona del negocio, así que siguen
 * funcionando al cambiar de mes. M es el último mes cerrado:
 * - M: 120 sellos, 15 tarjetas llenadas y 15 canjes; M − 1: 100, 12 y 12
 *   (+20 %, +25 %, +25 %). Las 15 de M tardan de 0 a 14 días: mediana 7.
 * - M − 2: 9 tarjetas llenadas, muestra insuficiente. M − 3: sin actividad.
 * - Últimos 8 días: Ana 8 visitas, Bruno 6 y Carla 6, más reciente que Bruno.
 * Cifras esperadas: `docs/sdd/1.3.0-estadisticas-mvp.md`.
 */

/** «Pan de la casa»: en ella se llenan las tarjetas de los escenarios. */
export const TARJETA_QUE_SE_LLENA = "demo-pan"
export const SELLOS_POR_TARJETA = 5
/** «Reserva especial»: visitas que no llenan tarjeta, para el ranking y para completar los sellos del mes. */
export const TARJETA_DE_VISITAS = "demo-reserva"
const SELLOS_PARA_VISITAS = 10

type Fecha = string
export type CicloDePrueba = { inicio: Fecha; fin: Fecha }
export type VisitanteDePrueba = { nombre: string; dias: Fecha[]; sellosPorDia: number }

const diaDe = (mes: string, dia: number): Fecha => `${mes}-${String(dia).padStart(2, "0")}`

/** Visitas de un solo día, de hasta 5 sellos, del 18 al 27: existen en cualquier mes. */
function visitasSueltas(mes: string, sellos: number, primero: number): VisitanteDePrueba[] {
  return Array.from({ length: Math.ceil(sellos / 5) }, (_, i) => ({
    nombre: `Cliente de mostrador ${primero + i}`,
    dias: [diaDe(mes, 18 + (i % 10))],
    sellosPorDia: Math.min(5, sellos - 5 * i),
  }))
}

export function escenarioDeEstadisticas(ahora: Date, zona: string) {
  const M = ultimoMesCerrado(ahora, zona)
  const [M1, M2, M3] = [1, 2, 3].map(n => desplazarMes(M, -n))
  const hoy = fechaLocal(ahora, zona)
  /** De hace `desde` días a hace `hasta`, sin hoy: las cifras no dependen de la hora. */
  const dias = (desde: number, hasta: number) => Array.from({ length: desde - hasta + 1 }, (_, i) => desplazarFechaLocal(hoy, i - desde))

  const frecuentes: VisitanteDePrueba[] = [
    { nombre: "Ana Torres", dias: dias(8, 1), sellosPorDia: 1 },
    { nombre: "Bruno Salas", dias: dias(7, 2), sellosPorDia: 1 },
    { nombre: "Carla Ríos", dias: dias(6, 1), sellosPorDia: 1 },
  ]
  // Según el día, parte de esas visitas cae en M: las visitas sueltas completan sus 120 sellos.
  const recientesEnM = frecuentes.reduce((n, v) => n + v.dias.filter(d => d.startsWith(M)).length * v.sellosPorDia, 0)
  const ciclos: CicloDePrueba[] = [
    ...Array.from({ length: 15 }, (_, i) => ({ inicio: diaDe(M, 2), fin: diaDe(M, 2 + i) })),
    ...Array.from({ length: 12 }, (_, i) => ({ inicio: diaDe(M1, 3 + i), fin: diaDe(M1, 6 + i) })),
    ...Array.from({ length: 9 }, (_, i) => ({ inicio: diaDe(M2, 3 + i), fin: diaDe(M2, 5 + i) })),
  ]
  const sueltasM = visitasSueltas(M, 120 - 15 * SELLOS_POR_TARJETA - recientesEnM, 1)
  const visitantes = [...frecuentes, ...sueltasM, ...visitasSueltas(M1, 100 - 12 * SELLOS_POR_TARJETA, sueltasM.length + 1)]
  return { meses: { M, M1, M2, M3 }, alta: diaDe(M3, 1), ciclos, visitantes }
}

async function configuracion(tx: Prisma.TransactionClient, cardId: string) {
  const ultima = await tx.cardConfiguration.findFirst({ where: { cardId }, orderBy: { version: "desc" } })
  if (ultima) return ultima
  // Igual que el motor de lealtad al primer sello de una tarjeta.
  const card = await tx.loyaltyCard.findUniqueOrThrow({ where: { id: cardId }, include: { milestoneRewards: true } })
  return tx.cardConfiguration.create({ data: { cardId, version: 1, stampsRequired: card.stampsRequired, reward: card.reward, milestones: card.milestoneRewards } })
}

/**
 * Reemplaza los clientes y la actividad del negocio demo por los escenarios.
 * Conserva tarjetas, equipo, plan y la membresía del cliente demo (sin
 * historial). Repetirla da las mismas cifras.
 */
export async function cargarEstadisticasDePrueba(tx: Prisma.TransactionClient, ahora = new Date()) {
  const businessId = localDemoBusinessId
  const tarjetas = await tx.loyaltyCard.count({ where: { businessId, OR: [
    { id: TARJETA_QUE_SE_LLENA, stampsRequired: SELLOS_POR_TARJETA },
    { id: TARJETA_DE_VISITAS, stampsRequired: SELLOS_PARA_VISITAS },
  ] } })
  if (tarjetas < 2) throw new ConflictError(`Los escenarios necesitan «Pan de la casa» con ${SELLOS_POR_TARJETA} sellos y «Reserva especial» con ${SELLOS_PARA_VISITAS}.`)

  const { timezone: zona } = await tx.business.findUniqueOrThrow({ where: { id: businessId }, select: { timezone: true } })
  const escenario = escenarioDeEstadisticas(ahora, zona)
  const en = (fecha: Fecha, minutos = 0) => new Date(inicioDeFechaLocal(fecha, zona).getTime() + (12 * 60 + minutos) * 60_000)

  const conservar = (await tx.customer.findMany({
    where: { card: { businessId }, profile: { emailNormalized: localDemoProfiles.customer.email } }, select: { id: true },
  })).map(({ id }) => id)
  // Antes que los clientes: su baja conserva el historial, solo lo desliga.
  await tx.stampLog.deleteMany({ where: { businessId } })
  await tx.monthlySummary.deleteMany({ where: { businessId } })
  await tx.user.updateMany({ where: { businessId }, data: { monthlySummarySeenMonth: null } })
  await tx.customer.updateMany({ where: { id: { in: conservar } }, data: { stamps: 0, currentCycleId: null } })
  await tx.loyaltyCycle.deleteMany({ where: { customerId: { in: conservar } } })
  await tx.customer.deleteMany({ where: { card: { businessId }, id: { notIn: conservar } } })
  // El resumen mensual está apagado por defecto; los escenarios lo encienden para poder revisarlo.
  await tx.business.update({ where: { id: businessId }, data: { createdAt: en(escenario.alta, -3 * 60), monthlySummaryEnabled: true } })
  const [llenada, visitas] = [await configuracion(tx, TARJETA_QUE_SE_LLENA), await configuracion(tx, TARJETA_DE_VISITAS)]

  const clientes: Prisma.CustomerCreateManyInput[] = []
  const ciclos: Prisma.LoyaltyCycleCreateManyInput[] = []
  const sellos: Prisma.StampLogCreateManyInput[] = []
  escenario.ciclos.forEach(({ inicio, fin }, i) => {
    const id = `cust-prueba-tarjeta-${i + 1}`
    const cycleId = `cycle-prueba-tarjeta-${i + 1}`
    // Todos los sellos menos uno el primer día y el último al llenarla: dos visitas.
    const [primero, ultimo] = [en(inicio), en(fin, 30)]
    const lleno = new Date(ultimo.getTime() + 1000)
    const canje = new Date(ultimo.getTime() + 60_000)
    clientes.push({ id, name: `Cliente de prueba ${i + 1}`, email: `${id}@dev.invalid`, cardId: TARJETA_QUE_SE_LLENA, stamps: 0, createdAt: primero })
    ciclos.push({ id: cycleId, customerId: id, cardId: TARJETA_QUE_SE_LLENA, configurationId: llenada.id, balance: 0, completedAt: lleno, redeemedAt: canje, createdAt: primero })
    const base = { businessId, cardId: TARJETA_QUE_SE_LLENA, customerId: id, cycleId, stampsRequiredSnapshot: SELLOS_POR_TARJETA }
    sellos.push(
      ...Array.from({ length: SELLOS_POR_TARJETA }, (_, s) => ({
        ...base, type: "stamp" as const, balanceAfter: s + 1, createdAt: s === SELLOS_POR_TARJETA - 1 ? ultimo : en(inicio, s),
      })),
      { ...base, type: "completion", balanceAfter: SELLOS_POR_TARJETA, createdAt: lleno },
      { ...base, type: "redeem", balanceAfter: 0, createdAt: canje },
    )
  })
  escenario.visitantes.forEach(({ nombre, dias, sellosPorDia }, i) => {
    const id = `cust-prueba-visitas-${i + 1}`
    const cycleId = `cycle-prueba-visitas-${i + 1}`
    const momentos = dias.flatMap(dia => Array.from({ length: sellosPorDia }, (_, s) => en(dia, s)))
    clientes.push({ id, name: nombre, email: `${id}@dev.invalid`, cardId: TARJETA_DE_VISITAS, stamps: momentos.length, createdAt: momentos[0] })
    ciclos.push({ id: cycleId, customerId: id, cardId: TARJETA_DE_VISITAS, configurationId: visitas.id, balance: momentos.length, createdAt: momentos[0] })
    momentos.forEach((createdAt, s) => sellos.push({
      businessId, cardId: TARJETA_DE_VISITAS, customerId: id, cycleId, stampsRequiredSnapshot: SELLOS_PARA_VISITAS, type: "stamp", balanceAfter: s + 1, createdAt,
    }))
  })
  await tx.customer.createMany({ data: clientes })
  await tx.loyaltyCycle.createMany({ data: ciclos })
  for (const { customerId, id, completedAt } of ciclos) {
    if (!completedAt) await tx.customer.update({ where: { id: customerId }, data: { currentCycleId: id } })
  }
  await tx.stampLog.createMany({ data: sellos })
  return escenario.meses
}
