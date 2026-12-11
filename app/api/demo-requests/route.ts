import { createHash } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { cuerpoJson, handleApiError, requestIdFrom, ValidationError, withRequestId } from "@/lib/api-utils"
import { enforceRateLimit, requestIp } from "@/lib/auth-security"
import { demoRequestSchema } from "@/lib/demo-request-contract"
import { demoMailTransport, demoMailWasRejected, sendDemoRequest } from "@/lib/demo-request-email"
import { prisma } from "@/lib/prisma"
import { isAmplifyDeployment } from "@/lib/config"

/**
 * @openapi
 * /api/demo-requests:
 *   post:
 *     tags: [Public]
 *     summary: Submit a demo request
 *     parameters:
 *       - in: header
 *         name: Idempotency-Key
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200: { description: This request was already accepted by mail transport }
 *       201: { description: Demo email accepted by mail transport }
 *       400: { description: Invalid request }
 *       409: { description: Request in progress or reference mismatch }
 *       413: { description: Request body is too large }
 *       429: { description: Too many requests }
 *       503: { description: Delivery unavailable or unconfirmed }
 */
export async function POST(request: NextRequest) {
  const requestId = requestIdFrom(request)
  const reply = (body: { success: true } | { error: string; retryable: boolean }, status: number) =>
    withRequestId(NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } }), requestId)

  if (isAmplifyDeployment) return reply({ error: "Funcionalidad no disponible en Amplify", retryable: false }, 501)

  try {
    await enforceRateLimit("demo-request-ip", requestIp(request.headers), 10, 60 * 60 * 1000)
    if (Number(request.headers.get("content-length")) > 4096) {
      return reply({ error: "La solicitud supera el tamaño permitido.", retryable: false }, 413)
    }
    const id = z.uuidv4().safeParse(request.headers.get("idempotency-key"))
    const payload = demoRequestSchema.safeParse(await cuerpoJson(request))
    if (!id.success || !payload.success) throw new ValidationError("Revisa los datos de la solicitud.")
    const payloadHash = createHash("sha256").update(JSON.stringify(payload.data)).digest("hex")

    await prisma.demoDeliveryReceipt.createMany({
      data: { id: id.data, payloadHash },
      skipDuplicates: true,
    })
    const receipt = await prisma.demoDeliveryReceipt.findUniqueOrThrow({ where: { id: id.data } })
    if (receipt.payloadHash !== payloadHash) {
      return reply({ error: "La referencia corresponde a otra solicitud.", retryable: false }, 409)
    }
    if (receipt.status === "ACCEPTED") return reply({ success: true }, 200)
    const timedOut = receipt.status === "SENDING" && Date.now() - receipt.updatedAt.getTime() > 60_000
    if (receipt.status === "UNCONFIRMED" || timedOut) {
      return reply({ error: "No pudimos confirmar la entrega. Escríbenos para verificar tu solicitud.", retryable: false }, 503)
    }

    const mail = demoMailTransport()
    if (!mail) return reply({ error: "El envío de solicitudes no está disponible por ahora.", retryable: true }, 503)
    const { count } = await prisma.demoDeliveryReceipt.updateMany({
      where: { id: receipt.id, status: "RETRYABLE" },
      data: { status: "SENDING" },
    })
    if (count !== 1) {
      return reply({ error: "Ya se está procesando esta solicitud. Vuelve a intentar en unos momentos.", retryable: true }, 409)
    }

    try {
      await sendDemoRequest(mail, payload.data, receipt.id)
    } catch (error) {
      const retryable = demoMailWasRejected(error)
      await prisma.demoDeliveryReceipt.update({
        where: { id: receipt.id },
        data: { status: retryable ? "RETRYABLE" : "UNCONFIRMED" },
      })
      console.error("No se pudo confirmar el envío de una demo", { requestId, retryable })
      return reply({ error: retryable
        ? "No pudimos enviar la solicitud. Intenta de nuevo."
        : "No pudimos confirmar la entrega. Escríbenos para verificar tu solicitud.",
      retryable }, 503)
    }

    await prisma.demoDeliveryReceipt.update({ where: { id: receipt.id }, data: { status: "ACCEPTED" } })
    return reply({ success: true }, 201)
  } catch (error) {
    return handleApiError(error, requestId)
  }
}
