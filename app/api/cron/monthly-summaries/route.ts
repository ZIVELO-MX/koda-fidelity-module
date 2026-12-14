import { timingSafeEqual } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { handleApiError, requestIdFrom, withRequestId } from "@/lib/api-utils"
import { mesLocal, ultimoMesCerrado } from "@/lib/resumen-mensual"
import { obtenerResumen } from "@/lib/resumen-mensual-servidor"

/**
 * @openapi
 * /api/cron/monthly-summaries:
 *   post:
 *     tags: [System]
 *     summary: Save the closed-month summary of each business with monthly summaries enabled
 *     responses: { 200: { description: Number of businesses checked }, 500: { description: Some businesses failed; the rest were saved } }
 */

/**
 * Guarda la instantánea del último mes cerrado de cada negocio con el resumen
 * encendido, en su zona. Los meses sin actividad no se guardan.
 * Llamarlo cada hora deja la instantánea a menos de una hora del cierre; las
 * que ya existen no se tocan.
 */
export async function POST(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const expected = process.env.CRON_SECRET
    const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "")
    if (!expected || !supplied || !mismoSecreto(supplied, expected)) {
      return withRequestId(NextResponse.json({ error: "Unauthorized", code: "KF-AUTH-001", action: "Proporciona la credencial del scheduler.", requestId, retryable: false }, { status: 401 }), requestId)
    }
    const ahora = new Date()
    const negocios = await prisma.business.findMany({ where: { monthlySummaryEnabled: true }, select: { id: true, timezone: true, createdAt: true } })
    let processed = 0
    let failed = 0
    for (const negocio of negocios) {
      // Un negocio que falla no deja sin resumen a los demás; se reintenta en la siguiente hora.
      try {
        const mes = ultimoMesCerrado(ahora, negocio.timezone)
        if (mesLocal(negocio.createdAt, negocio.timezone) > mes) continue
        await obtenerResumen(prisma, negocio, mes, ahora)
        processed++
      } catch (error) {
        failed++
        console.error("No se pudo guardar el resumen mensual", { requestId, businessId: negocio.id, errorName: error instanceof Error ? error.name : "UnknownError" })
      }
    }
    if (failed) {
      return withRequestId(NextResponse.json({ error: "Internal server error", code: "KF-SYS-001", action: "Revisa los registros; el scheduler lo reintenta en la siguiente hora.", requestId, retryable: true, processed, failed }, { status: 500 }), requestId)
    }
    return withRequestId(NextResponse.json({ processed }), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}

/** Comparación en tiempo constante, para no filtrar el secreto por el tiempo de respuesta. */
function mismoSecreto(recibido: string, esperado: string) {
  const [a, b] = [Buffer.from(recibido), Buffer.from(esperado)]
  return a.length === b.length && timingSafeEqual(a, b)
}
