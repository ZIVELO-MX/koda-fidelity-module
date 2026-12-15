import { Prisma, type PrismaClient } from "@prisma/client"
import { conActividad, desplazarMes, esMesCerrado, etiquetaDelMes, limitesDelMes, mesLocal, tiempoParaLlenar, ultimoMesCerrado, type CifrasDelMes, type ResumenMensual } from "./resumen-mensual"

type Db = Pick<PrismaClient, "$queryRaw" | "monthlySummary">
type Negocio = { id: string; timezone: string }

async function contar(db: Db, businessId: string, inicio: Date, fin: Date): Promise<CifrasDelMes> {
  const [fila] = await db.$queryRaw<Array<{ stamps: bigint; completedCards: bigint; redemptions: bigint }>>`SELECT count(*) FILTER (WHERE type = 'stamp') AS stamps, count(*) FILTER (WHERE type = 'completion') AS "completedCards", count(*) FILTER (WHERE type = 'redeem') AS redemptions FROM "StampLog" WHERE "businessId" = ${businessId} AND "createdAt" >= ${inicio} AND "createdAt" < ${fin}`
  return { stamps: Number(fila?.stamps ?? 0), completedCards: Number(fila?.completedCards ?? 0), redemptions: Number(fila?.redemptions ?? 0) }
}

const leer = (db: Db, businessId: string, month: string) =>
  db.monthlySummary.findUnique({ where: { businessId_month: { businessId, month } }, select: { data: true } })

/**
 * La instantánea del mes, o la guarda si todavía no existe. Una vez guardada
 * no se recalcula. Solo acepta meses cerrados en la zona del negocio, y solo
 * guarda los que tuvieron actividad.
 */
export async function obtenerResumen(db: Db, negocio: Negocio, mes: string, ahora = new Date()): Promise<ResumenMensual> {
  const guardado = await leer(db, negocio.id, mes)
  if (guardado) return guardado.data as unknown as ResumenMensual
  const zona = negocio.timezone
  if (!esMesCerrado(mes, ahora, zona)) throw new Error(`El mes ${mes} todavía no cierra en ${zona}`)

  const { inicio, fin } = limitesDelMes(mes, zona)
  const anterior = limitesDelMes(desplazarMes(mes, -1), zona)
  // Tiempo para llenar: del primer sello del ciclo a su `completion`, en días
  // de calendario locales, y los días distintos con sello. Sin `cycleId` (una
  // tarjeta borrada lo deja nulo) el ciclo no entra a la muestra.
  const [totals, previoGuardado, ciclos] = await Promise.all([
    contar(db, negocio.id, inicio, fin),
    leer(db, negocio.id, desplazarMes(mes, -1)),
    db.$queryRaw<Array<{ dias: number; visitas: number }>>`SELECT (((c."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date - ((min(s."createdAt") AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date)::int AS dias, count(DISTINCT ((s."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date)::int AS visitas FROM "StampLog" c JOIN "StampLog" s ON s."cycleId" = c."cycleId" AND s.type = 'stamp' AND s."createdAt" <= c."createdAt" WHERE c."businessId" = ${negocio.id} AND c.type = 'completion' AND c."createdAt" >= ${inicio} AND c."createdAt" < ${fin} GROUP BY c.id, c."createdAt"`,
  ])
  const resumen: ResumenMensual = {
    month: mes,
    timezone: zona,
    from: inicio.toISOString(),
    to: fin.toISOString(),
    totals,
    // Si el mes anterior ya tiene instantánea, se compara contra ella y no contra un recálculo.
    previous: previoGuardado ? (previoGuardado.data as unknown as ResumenMensual).totals : await contar(db, negocio.id, anterior.inicio, anterior.fin),
    timeToComplete: tiempoParaLlenar(ciclos.map(c => ({ dias: Number(c.dias), visitas: Number(c.visitas) }))),
    savedAt: ahora.toISOString(),
  }
  // Un mes sin actividad no deja instantánea: se muestra vacío y sin PDF.
  if (!conActividad(resumen)) return resumen
  try {
    await db.monthlySummary.create({ data: { businessId: negocio.id, month: mes, timezone: zona, data: resumen as unknown as Prisma.InputJsonObject } })
    return resumen
  } catch (error) {
    // Otra petición la guardó primero: gana la suya.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const otra = await leer(db, negocio.id, mes)
      if (otra) return otra.data as unknown as ResumenMensual
    }
    throw error
  }
}

/**
 * Guarda la instantánea del último mes cerrado y dice si el administrador
 * tiene aviso: un mes sin actividad no avisa.
 */
export async function avisoDelResumen(db: Db, negocio: Negocio & { createdAt: Date }, vistoHasta: string | null, ahora = new Date()) {
  const mes = ultimoMesCerrado(ahora, negocio.timezone)
  if (mesLocal(negocio.createdAt, negocio.timezone) > mes) return null
  const resumen = await obtenerResumen(db, negocio, mes, ahora)
  if (!conActividad(resumen) || (vistoHasta !== null && vistoHasta >= mes)) return null
  return { month: mes, label: etiquetaDelMes(mes) }
}
