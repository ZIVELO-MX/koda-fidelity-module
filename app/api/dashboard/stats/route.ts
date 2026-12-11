import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getBusinessFromSession, handleApiError, requestIdFrom, withRequestId } from "@/lib/api-utils"
import { statsQuerySchema } from "@/lib/dashboard-contracts"
import { desplazarFechaLocal, fechaLocal } from "@/lib/dia-local"
import { efectoDelPremio, limitesDelPeriodo, resumirVisitas, VENTANA_DEL_PREMIO, type Estadisticas } from "@/lib/estadisticas"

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
    const { business, user } = await getBusinessFromSession()
    // Decisión de Benji: el sellador no recibe agregados de clientes y visitas.
    const admin = user.role === "admin"
    const parsed = statsQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
    if (!parsed.success) return withRequestId(NextResponse.json({ error: "Parámetros inválidos", code: "KF-REQUEST-001", action: "Usa days entre 1 y 90.", requestId, retryable: false }, { status: 400 }), requestId)
    const days = parsed.data.days
    const zona = business.timezone
    // Los días son del negocio: el periodo empieza a medianoche local de hace
    // `days - 1` días y cuenta hoy. El anterior dura lo mismo.
    const limites = limitesDelPeriodo(new Date(), zona, days)
    const { inicio: periodStart, fin: periodEnd, inicioAnterior, finAnterior } = limites
    const hoy = fechaLocal(periodEnd, zona)
    const firstDate = desplazarFechaLocal(hoy, 1 - days)
    const desdeVentana = desplazarFechaLocal(hoy, 1 - VENTANA_DEL_PREMIO)
    const soloAdmin = <T,>(consulta: () => Promise<T[]>) => admin ? consulta() : Promise.resolve([] as T[])
    const [totals, daily, weekly, topCards, frecuentes, customers, visitas, intervalosDelPremio, porRecuperar] = await Promise.all([
      prisma.$queryRaw<Array<{ activeCards: bigint; activeCustomers: bigint; stamps: bigint; redemptions: bigint; completedCycles: bigint; previousStamps: bigint; previousRedemptions: bigint; previousCompletedCycles: bigint }>>`SELECT (SELECT count(*) FROM "LoyaltyCard" c WHERE c."businessId" = ${business.id} AND c."isActive" = true) AS "activeCards", (SELECT count(*) FROM "Customer" cu JOIN "LoyaltyCard" c ON c.id = cu."cardId" WHERE c."businessId" = ${business.id} AND cu."isActive" = true) AS "activeCustomers", count(*) FILTER (WHERE l.type = 'stamp' AND l."createdAt" >= ${periodStart}) AS stamps, count(*) FILTER (WHERE l.type = 'redeem' AND l."createdAt" >= ${periodStart}) AS redemptions, count(*) FILTER (WHERE l.type = 'completion' AND l."createdAt" >= ${periodStart}) AS "completedCycles", count(*) FILTER (WHERE l.type = 'stamp' AND l."createdAt" < ${finAnterior}) AS "previousStamps", count(*) FILTER (WHERE l.type = 'redeem' AND l."createdAt" < ${finAnterior}) AS "previousRedemptions", count(*) FILTER (WHERE l.type = 'completion' AND l."createdAt" < ${finAnterior}) AS "previousCompletedCycles" FROM "StampLog" l WHERE l."businessId" = ${business.id} AND l."createdAt" >= ${inicioAnterior} AND l."createdAt" < ${periodEnd}`,
      // `createdAt` es TIMESTAMP sin zona y guarda UTC. Un solo `AT TIME ZONE`
      // lo leía como hora local y lo movía al revés: lo de la tarde caía al día
      // siguiente. Primero se declara UTC y luego se pasa a la zona del negocio.
      prisma.$queryRaw<Array<{ date: string; stamps: bigint; redemptions: bigint }>>`SELECT ((l."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date::text AS date, count(*) FILTER (WHERE l.type = 'stamp') AS stamps, count(*) FILTER (WHERE l.type = 'redeem') AS redemptions FROM "StampLog" l WHERE l."businessId" = ${business.id} AND l."createdAt" >= ${periodStart} AND l."createdAt" < ${periodEnd} GROUP BY 1 ORDER BY 1`,
      prisma.$queryRaw<Array<{ weekStart: string; count: bigint }>>`SELECT date_trunc('week', (l."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date::text AS "weekStart", count(*) AS count FROM "StampLog" l WHERE l."businessId" = ${business.id} AND l.type = 'customer_joined' AND l."createdAt" >= ${periodStart} AND l."createdAt" < ${periodEnd} GROUP BY 1 ORDER BY 1`,
      // Sin borradores, y una tarjeta borrada solo si tuvo sellos o canjes en el periodo.
      // El orden es por lo que se muestra (sellos y canjes), no por altas u otros eventos.
      prisma.$queryRaw<Array<{ id: string; name: string; brandColor: string; iconName: string | null; stamps: bigint; redemptions: bigint; lastActivityAt: Date | null }>>`SELECT c.id, c.name, c."brandColor", c."iconName", count(l.id) FILTER (WHERE l.type = 'stamp') AS stamps, count(l.id) FILTER (WHERE l.type = 'redeem') AS redemptions, max(l."createdAt") AS "lastActivityAt" FROM "LoyaltyCard" c LEFT JOIN "StampLog" l ON l."cardId" = c.id AND l."createdAt" >= ${periodStart} AND l."createdAt" < ${periodEnd} WHERE c."businessId" = ${business.id} AND c.status <> 'DRAFT' GROUP BY c.id HAVING c.status <> 'ARCHIVED' OR count(l.id) FILTER (WHERE l.type IN ('stamp', 'redeem')) > 0 ORDER BY count(l.id) FILTER (WHERE l.type IN ('stamp', 'redeem')) DESC, max(l."createdAt") DESC NULLS LAST, c.id LIMIT 10`,
      // MET-06: los 5 clientes con más visitas del periodo, con su nombre más
      // reciente y sus tarjetas. En empate, va primero quien vino más tarde y luego por nombre.
      prisma.$queryRaw<Array<{ name: string; cards: string; visits: bigint }>>`SELECT (array_agg(cu.name ORDER BY l."createdAt" DESC))[1] AS name, string_agg(DISTINCT c.name, ', ' ORDER BY c.name) AS cards, count(DISTINCT ((l."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date) AS visits FROM "StampLog" l JOIN "Customer" cu ON cu.id = l."customerId" JOIN "LoyaltyCard" c ON c.id = cu."cardId" LEFT JOIN "CustomerProfile" p ON p.id = cu."profileId" WHERE l."businessId" = ${business.id} AND l.type IN ('stamp', 'redeem') AND l."createdAt" >= ${periodStart} AND l."createdAt" < ${periodEnd} GROUP BY ${PERSONA} ORDER BY visits DESC, max(l."createdAt") DESC, name LIMIT 5`,
      soloAdmin(() => prisma.$queryRaw<Array<{ registered: bigint; registeredAtStart: bigint; withActiveMembership: bigint }>>`SELECT count(DISTINCT ${PERSONA}) FILTER (WHERE cu."createdAt" < ${periodEnd}) AS registered, count(DISTINCT ${PERSONA}) FILTER (WHERE cu."createdAt" < ${periodStart}) AS "registeredAtStart", count(DISTINCT ${PERSONA}) FILTER (WHERE cu."isActive" AND c."isActive") AS "withActiveMembership" FROM "Customer" cu JOIN "LoyaltyCard" c ON c.id = cu."cardId" LEFT JOIN "CustomerProfile" p ON p.id = cu."profileId" WHERE c."businessId" = ${business.id}`),
      // Visitas por cliente y día local en toda la historia, para saber la
      // visita anterior y la primera; solo vuelven las de ambos periodos.
      // Eventos sin membresía no se atribuyen a nadie y quedan fuera.
      soloAdmin(() => prisma.$queryRaw<Array<{ persona: string; en: Date; intervalo: number | null; primera: Date }>>`WITH visitas AS (SELECT ${PERSONA} AS persona, ((l."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date AS dia, min(l."createdAt") AS en FROM "StampLog" l JOIN "Customer" cu ON cu.id = l."customerId" LEFT JOIN "CustomerProfile" p ON p.id = cu."profileId" WHERE l."businessId" = ${business.id} AND l.type IN ('stamp', 'redeem') AND l."createdAt" < ${periodEnd} GROUP BY 1, 2), ordenadas AS (SELECT persona, en, (dia - lag(dia) OVER (PARTITION BY persona ORDER BY dia))::int AS intervalo, min(en) OVER (PARTITION BY persona) AS primera FROM visitas) SELECT persona, en, intervalo, primera FROM ordenadas WHERE en >= ${inicioAnterior}`),
      // MET-04: cada visita cierra con los sellos que faltaban tras su último
      // evento del día, con la meta vigente en ese sello (un canje deja 0 de
      // saldo). Vuelven los intervalos que terminan en la ventana de 90 días.
      soloAdmin(() => prisma.$queryRaw<Array<{ faltantes: number; dias: number }>>`WITH eventos AS (SELECT ${PERSONA} AS persona, ((l."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date AS dia, l."createdAt" AS en, l."stampsRequiredSnapshot" - l."balanceAfter" AS faltantes FROM "StampLog" l JOIN "Customer" cu ON cu.id = l."customerId" LEFT JOIN "CustomerProfile" p ON p.id = cu."profileId" WHERE l."businessId" = ${business.id} AND l.type IN ('stamp', 'redeem') AND l."createdAt" < ${periodEnd}), visitas AS (SELECT DISTINCT ON (persona, dia) persona, dia, faltantes FROM eventos ORDER BY persona, dia, en DESC), intervalos AS (SELECT faltantes, lead(dia) OVER (PARTITION BY persona ORDER BY dia) AS fin, lead(dia) OVER (PARTITION BY persona ORDER BY dia) - dia AS dias FROM visitas) SELECT faltantes, dias FROM intervalos WHERE fin >= ${desdeVentana}::date AND faltantes IS NOT NULL`),
      // MET-07, a hoy: clientes con 2 o más visitas cuya última fue hace más de
      // 14 días y del doble de su intervalo mediano, sin pasar de 90. De sus
      // membresías vigentes en tarjetas disponibles (como `motivoOperacion`),
      // la más cercana al premio.
      soloAdmin(() => prisma.$queryRaw<Array<{ name: string; card: string; daysAway: number; missing: number }>>`WITH visitas AS (SELECT ${PERSONA} AS persona, ((l."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${zona})::date AS dia FROM "StampLog" l JOIN "Customer" cu ON cu.id = l."customerId" LEFT JOIN "CustomerProfile" p ON p.id = cu."profileId" WHERE l."businessId" = ${business.id} AND l.type IN ('stamp', 'redeem') GROUP BY 1, 2), ritmo AS (SELECT persona, count(*) AS visitas, max(dia) AS ultima, percentile_cont(0.5) WITHIN GROUP (ORDER BY intervalo) AS mediana FROM (SELECT persona, dia, dia - lag(dia) OVER (PARTITION BY persona ORDER BY dia) AS intervalo FROM visitas) v GROUP BY persona), membresias AS (SELECT ${PERSONA} AS persona, cu.name, c.name AS card, coalesce(cfg."stampsRequired", c."stampsRequired") - coalesce(cy.balance, cu.stamps) AS faltantes FROM "Customer" cu JOIN "LoyaltyCard" c ON c.id = cu."cardId" LEFT JOIN "CustomerProfile" p ON p.id = cu."profileId" LEFT JOIN "LoyaltyCycle" cy ON cy.id = cu."currentCycleId" LEFT JOIN "CardConfiguration" cfg ON cfg.id = cy."configurationId" WHERE c."businessId" = ${business.id} AND cu."isActive" AND c."isActive" AND c.status = 'ACTIVE' AND (c."expiresAt" IS NULL OR c."expiresAt"::date >= (now() AT TIME ZONE 'UTC')::date)), elegidos AS (SELECT DISTINCT ON (r.persona) m.name, m.card, (${hoy}::date - r.ultima)::int AS "daysAway", greatest(m.faltantes, 0)::int AS missing FROM ritmo r JOIN membresias m ON m.persona = r.persona WHERE r.visitas >= 2 AND ${hoy}::date - r.ultima > greatest(14, 2 * r.mediana) AND ${hoy}::date - r.ultima <= ${VENTANA_DEL_PREMIO} ORDER BY r.persona, m.faltantes) SELECT name, card, "daysAway", missing FROM elegidos ORDER BY missing, "daysAway" DESC LIMIT 20`),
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
    const ranking = frecuentes.map((row) => ({ name: row.name, cards: row.cards, visits: Number(row.visits) }))
    const cuerpo: Estadisticas = {
      period: { from: periodStart.toISOString(), to: periodEnd.toISOString(), timezone: zona },
      previousPeriod: { from: inicioAnterior.toISOString(), to: finAnterior.toISOString() },
      totals: { activeCards: Number(total.activeCards), activeCustomers: Number(total.activeCustomers), stamps: Number(total.stamps), redemptions: Number(total.redemptions), completedCycles, redemptionRate: completedCycles ? Number(total.redemptions) / completedCycles : null },
      previousTotals: { stamps: Number(total.previousStamps), redemptions: Number(total.previousRedemptions), completedCycles: Number(total.previousCompletedCycles) },
      ...(admin && {
        customers: { registered: Number(clientes.registered), registeredAtStart: Number(clientes.registeredAtStart), newInPeriod: Number(clientes.registered) - Number(clientes.registeredAtStart), withActiveMembership: Number(clientes.withActiveMembership), withVisits: resumen.actual.clientes, withVisitsPrevious: resumen.anterior.clientes },
        visits: { total: resumen.actual.total, previous: resumen.anterior.total, interval: resumen.actual.intervalo, previousInterval: resumen.anterior.intervalo },
        retention: resumen.retencion,
        rewardEffect: efectoDelPremio(intervalosDelPremio.map((row) => ({ faltantes: Number(row.faltantes), dias: Number(row.dias) }))),
        toRecover: porRecuperar.map((row) => ({ name: row.name, card: row.card, daysAway: Number(row.daysAway), missing: Number(row.missing) })),
      }),
      // MET-06 aparece cuando al menos un cliente visitó 2 días.
      frequentCustomers: (ranking[0]?.visits ?? 0) >= 2 ? ranking : [],
      daily: dailySeries,
      weeklyNewCustomers: weekly.map((row) => ({ weekStart: row.weekStart, count: Number(row.count) })),
      topCards: topCards.map((row) => ({ id: row.id, name: row.name, brandColor: row.brandColor, iconName: row.iconName, stamps: Number(row.stamps), redemptions: Number(row.redemptions), lastActivityAt: row.lastActivityAt?.toISOString() ?? null })),
    }
    return withRequestId(NextResponse.json(cuerpo), requestId)
  } catch (error) { return withRequestId(handleApiError(error, requestId), requestId) }
}
