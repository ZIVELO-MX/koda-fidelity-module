import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getBusinessFromSession, handleApiError, requestIdFrom, withRequestId } from "@/lib/api-utils"
import { statsQuerySchema } from "@/lib/dashboard-contracts"
import { desplazarFechaLocal, fechaLocal } from "@/lib/dia-local"
import { limitesDelPeriodo, resumirVisitas, type Estadisticas } from "@/lib/estadisticas"

/** Una persona por negocio: su correo normalizado; sin correo, su membresía. */
const PERSONA = Prisma.sql`coalesce(nullif(lower(btrim(cu.email)), ''), p."emailNormalized", 'membresia:' || cu.id)`

/**
 * @openapi
 * /api/dashboard/stats:
 *   get:
 *     tags: [Dashboard]
 *     summary: Historical dashboard metrics
 *     security: [{ cookieAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: days
 *         schema: { type: integer, minimum: 1, maximum: 90, default: 30 }
 *     responses:
 *       200: { description: Historical metrics, content: { application/json: { schema: { $ref: '#/components/schemas/DashboardStatsV2' } } } }
 *       400: { description: Invalid query, content: { application/json: { schema: { $ref: '#/components/schemas/ApiError' } } } }
 */
export async function GET(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const { business } = await getBusinessFromSession()
    const parsed = statsQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) return withRequestId(NextResponse.json({ error: "Parámetros inválidos", code: "KF-REQUEST-001", action: "Usa days entre 1 y 90.", requestId, retryable: false }, { status: 400 }), requestId)
    const days = parsed.data.days
    const zona = business.timezone
    // Los días son del negocio: el periodo empieza a medianoche local de hace
    // `days - 1` días y cuenta hoy. El anterior dura lo mismo.
    const limites = limitesDelPeriodo(new Date(), zona, days)
    const { inicio: periodStart, fin: periodEnd, inicioAnterior, finAnterior } = limites
    const firstDate = desplazarFechaLocal(fechaLocal(periodEnd, zona), 1 - days)
    const [totals, daily, weekly, topCards, customers, visitas] = await Promise.all([
      prisma.$queryRaw<Array<{ activeCards: bigint; activeCustomers: bigint; stamps: bigint; redemptions: bigint; completedCycles: bigint; previousStamps: bigint; previousRedemptions: bigint; previousCompletedCycles: bigint }>>`SELECT (SELECT count(*) FROM "LoyaltyCard" c WHERE c."businessId" = ${business.id} AND c."isActive" = true) AS "activeCards", (SELECT count(*) FROM "Customer" cu JOIN "LoyaltyCard" c ON c.id = cu."cardId" WHERE c."businessId" = ${business.id} AND cu."isActive" = true) AS "activeCustomers", count(*) FILTER (WHERE l.type = 'stamp' AND l."createdAt" >= ${periodStart}) AS stamps, count(*) FILTER (WHERE l.type = 'redeem' AND l."createdAt" >= ${periodStart}) AS redemptions, count(*) FILTER (WHERE l.type = 'completion' AND l."createdAt" >= ${periodStart}) AS "completedCycles", count(*) FILTER (WHERE l.type = 'stamp' AND l."createdAt" < ${finAnterior}) AS "previousStamps", count(*) FILTER (WHERE l.type = 'redeem' AND l."createdAt" < ${finAnterior}) AS "previousRedemptions", count(*) FILTER (WHERE l.type = 'completion' AND l."createdAt" < ${finAnterior}) AS "previousCompletedCycles" FROM "StampLog" l WHERE l."businessId" = ${business.id} AND l."createdAt" >= ${inicioAnterior} AND l."createdAt" < ${periodEnd}`,
      // `createdAt` es TIMESTAMP sin zona y guarda UTC. Un solo `AT TIME ZONE`
      // lo leía como hora local y lo movía al revés: lo de la tarde caía al día
      // siguiente. Primero se declara UTC y luego se pasa a la zona del negocio.
      prisma.$queryRaw<Array<{ date: string; stamps: bigint; redemptions: bigint }>>`SELECT ((l."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date::text AS date, count(*) FILTER (WHERE l.type = 'stamp') AS stamps, count(*) FILTER (WHERE l.type = 'redeem') AS redemptions FROM "StampLog" l WHERE l."businessId" = ${business.id} AND l."createdAt" >= ${periodStart} AND l."createdAt" < ${periodEnd} GROUP BY 1 ORDER BY 1`,
      prisma.$queryRaw<Array<{ weekStart: string; count: bigint }>>`SELECT date_trunc('week', (l."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date::text AS "weekStart", count(*) AS count FROM "StampLog" l WHERE l."businessId" = ${business.id} AND l.type = 'customer_joined' AND l."createdAt" >= ${periodStart} AND l."createdAt" < ${periodEnd} GROUP BY 1 ORDER BY 1`,
      prisma.$queryRaw<Array<{ id: string; name: string; brandColor: string; iconName: string | null; stamps: bigint; redemptions: bigint; lastActivityAt: Date | null }>>`SELECT c.id, c.name, c."brandColor", c."iconName", count(l.id) FILTER (WHERE l.type = 'stamp') AS stamps, count(l.id) FILTER (WHERE l.type = 'redeem') AS redemptions, max(l."createdAt") AS "lastActivityAt" FROM "LoyaltyCard" c LEFT JOIN "StampLog" l ON l."cardId" = c.id AND l."createdAt" >= ${periodStart} AND l."createdAt" < ${periodEnd} WHERE c."businessId" = ${business.id} GROUP BY c.id, c.name ORDER BY count(l.id) DESC, c.id LIMIT 10`,
      prisma.$queryRaw<Array<{ registered: bigint; registeredAtStart: bigint; withActiveMembership: bigint }>>`SELECT count(DISTINCT ${PERSONA}) FILTER (WHERE cu."createdAt" < ${periodEnd}) AS registered, count(DISTINCT ${PERSONA}) FILTER (WHERE cu."createdAt" < ${periodStart}) AS "registeredAtStart", count(DISTINCT ${PERSONA}) FILTER (WHERE cu."isActive" AND c."isActive") AS "withActiveMembership" FROM "Customer" cu JOIN "LoyaltyCard" c ON c.id = cu."cardId" LEFT JOIN "CustomerProfile" p ON p.id = cu."profileId" WHERE c."businessId" = ${business.id}`,
      // Visitas por cliente y día local en toda la historia, para saber la
      // visita anterior y la primera; solo vuelven las de ambos periodos.
      // Eventos sin membresía no se atribuyen a nadie y quedan fuera.
      prisma.$queryRaw<Array<{ persona: string; en: Date; intervalo: number | null; primera: Date }>>`WITH visitas AS (SELECT ${PERSONA} AS persona, ((l."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date AS dia, min(l."createdAt") AS en FROM "StampLog" l JOIN "Customer" cu ON cu.id = l."customerId" LEFT JOIN "CustomerProfile" p ON p.id = cu."profileId" WHERE l."businessId" = ${business.id} AND l.type IN ('stamp', 'redeem') AND l."createdAt" < ${periodEnd} GROUP BY 1, 2), ordenadas AS (SELECT persona, en, (dia - lag(dia) OVER (PARTITION BY persona ORDER BY dia))::int AS intervalo, min(en) OVER (PARTITION BY persona) AS primera FROM visitas) SELECT persona, en, intervalo, primera FROM ordenadas WHERE en >= ${inicioAnterior}`,
    ])
    const total = totals[0] ?? { activeCards: 0, activeCustomers: 0, stamps: 0, redemptions: 0, completedCycles: 0, previousStamps: 0, previousRedemptions: 0, previousCompletedCycles: 0 }
    const clientes = customers[0] ?? { registered: 0, registeredAtStart: 0, withActiveMembership: 0 }
    const resumen = resumirVisitas(visitas, limites)
    const completedCycles = Number(total.completedCycles)
    const dailyByDate = new Map(daily.map((row) => [row.date, row]))
    const dailySeries = Array.from({ length: days }, (_, index) => {
      const date = desplazarFechaLocal(firstDate, index)
      const row = dailyByDate.get(date)
      return { date, stamps: Number(row?.stamps ?? 0), redemptions: Number(row?.redemptions ?? 0) }
    })
    const cuerpo: Estadisticas = {
      period: { from: periodStart.toISOString(), to: periodEnd.toISOString(), timezone: zona },
      previousPeriod: { from: inicioAnterior.toISOString(), to: finAnterior.toISOString() },
      totals: { activeCards: Number(total.activeCards), activeCustomers: Number(total.activeCustomers), stamps: Number(total.stamps), redemptions: Number(total.redemptions), completedCycles, redemptionRate: completedCycles ? Number(total.redemptions) / completedCycles : null },
      previousTotals: { stamps: Number(total.previousStamps), redemptions: Number(total.previousRedemptions), completedCycles: Number(total.previousCompletedCycles) },
      customers: { registered: Number(clientes.registered), registeredAtStart: Number(clientes.registeredAtStart), newInPeriod: Number(clientes.registered) - Number(clientes.registeredAtStart), withActiveMembership: Number(clientes.withActiveMembership), withVisits: resumen.actual.clientes, withVisitsPrevious: resumen.anterior.clientes },
      visits: { total: resumen.actual.total, previous: resumen.anterior.total, interval: resumen.actual.intervalo, previousInterval: resumen.anterior.intervalo },
      retention: resumen.retencion,
      daily: dailySeries,
      weeklyNewCustomers: weekly.map((row) => ({ weekStart: row.weekStart, count: Number(row.count) })),
      topCards: topCards.map((row) => ({ id: row.id, name: row.name, brandColor: row.brandColor, iconName: row.iconName, stamps: Number(row.stamps), redemptions: Number(row.redemptions), lastActivityAt: row.lastActivityAt?.toISOString() ?? null })),
    }
    return withRequestId(NextResponse.json(cuerpo), requestId)
  } catch (error) { return withRequestId(handleApiError(error, requestId), requestId) }
}
