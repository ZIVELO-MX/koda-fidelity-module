"use server"

import { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { randomUUID } from "node:crypto"
import { headers } from "next/headers"
import { activateManualSubscription, assertBusinessWritable, getEntitlements } from "@/lib/account-lifecycle"
import { AccountReadOnlyError, ConflictError } from "@/lib/api-utils"
import { isAutomaticProExpiryEnabled } from "@/lib/config"
import { cargarEstadisticasDePrueba } from "@/lib/estadisticas-de-prueba"
import { getLocalDemoAccounts } from "@/lib/local-demo"
import { localDemoBusinessId } from "@/lib/local-demo-profiles"
import { localDemoEvents, type LocalDemoEventResult } from "@/lib/local-demo-events"
import { issueManualPlanChangeNotice, previewManualPlanChangeNotice } from "@/lib/manual-plan-change-notice"
import { prisma } from "@/lib/prisma"
import { withSerializableRetry } from "@/lib/serializable-retry"
import { getCurrentAuthUser } from "@/lib/current-auth-user"

const day = 24 * 60 * 60 * 1000
const operator = "demo-local"

export async function simulateLocalDemoEvent(
  _previous: LocalDemoEventResult,
  eventId: string,
): Promise<LocalDemoEventResult> {
  const accounts = getLocalDemoAccounts((await headers()).get("host"))
  if (!accounts) {
    return { error: "Los eventos de demo solo están disponibles en el entorno local." }
  }

  const event = localDemoEvents.find(({ id }) => id === eventId)
  if (!event) {
    return { error: "Selecciona un evento de demo válido." }
  }
  if (event.id === "pro-ended" && isAutomaticProExpiryEnabled()) {
    return { error: "Este escenario requiere la política manual de fin del mes Pro." }
  }

  const { data: { user } } = await getCurrentAuthUser()
  if (!user) return { error: "Inicia sesión como administrador de demo." }

  const requestId = randomUUID()
  let href: string | undefined
  try {
    await withSerializableRetry(() => prisma.$transaction(async tx => {
      const member = await tx.user.findUnique({
        where: { authUserId: user.id },
        select: { id: true, email: true, businessId: true, role: true },
      })
      if (!member || member.role !== "admin" || member.businessId !== localDemoBusinessId || member.email !== accounts.admin.email) {
        throw new ConflictError("Inicia sesión como administrador de demo.")
      }
      const { businessId } = member
      const key = `local-demo:${member.id}:${requestId}`
      await assertBusinessWritable(tx, businessId)
      if (await tx.billingAuditEvent.findUnique({ where: { idempotencyKey: key }, select: { id: true } })) return

      const { subscription, plan } = await getEntitlements(tx, businessId)
      const changePlan = (target: "PRO" | "LITE", step: string) => activateManualSubscription(tx, {
        businessId,
        plan: target,
        billingInterval: subscription?.billingInterval,
        periodStart: subscription?.periodStart,
        periodEnd: subscription?.periodEnd,
        amountMinor: subscription?.amountMinor,
        action: "set_plan",
        proAccessGranted: false,
        operator,
        idempotencyKey: `${key}:${step}`,
      })

      switch (event.id) {
        case "pro-to-lite":
        case "lite-to-pro": {
          const from = event.id === "pro-to-lite" ? "PRO" : "LITE"
          if (!subscription || plan !== from) await changePlan(from, "prepare")
          await changePlan(from === "PRO" ? "LITE" : "PRO", "change")
          break
        }
        case "pro-ending":
        case "pro-ended": {
          const now = Date.now()
          await activateManualSubscription(tx, {
            businessId,
            plan: "LITE",
            periodStart: new Date(now - 20 * day),
            proAccessGranted: true,
            proTrialEndsAt: new Date(now + (event.id === "pro-ending" ? 3 : -2) * day),
            action: "set_plan",
            operator,
            idempotencyKey: `${key}:trial`,
          })
          break
        }
        case "historical-notice": {
          const current = subscription ?? await changePlan("PRO", "prepare")
          const currentPlan = subscription ? plan : "PRO"
          const createdAt = new Date(Math.max(Date.now(), current.createdAt.getTime() + 2))
          const { billingInterval, amountMinor, currency, periodStart, periodEnd, liteCardId } = current
          const snapshot = { businessId, billingInterval, amountMinor, currency, periodStart, periodEnd, liteCardId }
          // Reproduce una transición antigua sin metadata explícita, conservando el acceso actual.
          await tx.subscription.create({ data: {
            ...snapshot,
            plan: currentPlan === "PRO" ? "LITE" : "PRO",
            status: "CANCELED",
            createdAt: new Date(createdAt.getTime() - 1),
          } })
          await tx.subscription.update({ where: { id: current.id }, data: { status: "CANCELED" } })
          await tx.subscription.create({ data: {
            ...snapshot,
            plan: current.plan,
            activatedAt: current.activatedAt,
            externalReference: current.externalReference,
            proAccessGranted: current.proAccessGranted,
            proTrialEndsAt: current.proTrialEndsAt,
            createdAt,
          } })
          await tx.billingAuditEvent.create({ data: {
            businessId, operator, action: "set_plan", idempotencyKey: `${key}:legacy`, createdAt,
            metadata: { plan: current.plan },
          } })
          const candidate = await previewManualPlanChangeNotice(tx, businessId)
          await issueManualPlanChangeNotice(tx, { ...candidate, operator, summary: "Simulación local de un cambio anterior" })
          break
        }
        case "test-stats": {
          const { M } = await cargarEstadisticasDePrueba(tx)
          href = `/dashboard/stats?mes=${M}#resumenes`
          break
        }
        case "reset": {
          await changePlan("PRO", "reset")
          const latest = await tx.billingAuditEvent.findFirst({ where: { businessId }, orderBy: { createdAt: "desc" } })
          if (latest) await tx.user.updateMany({
            where: { id: member.id, planChangeNoticeSeenAt: { lt: latest.createdAt } },
            data: { planChangeNoticeSeenAt: latest.createdAt },
          })
          break
        }
      }
      await tx.billingAuditEvent.create({ data: {
        businessId, operator, action: "local_demo_event", idempotencyKey: key, metadata: { scenario: event.id },
      } })
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 }))
  } catch (error) {
    if (error instanceof ConflictError || error instanceof AccountReadOnlyError) return { error: error.message }
    console.error("Error al simular un evento local", error)
    return { error: "No se pudo simular el evento. Inténtalo de nuevo." }
  }

  revalidatePath("/dashboard", "layout")
  if (event.id === "test-stats") return { message: "Estadísticas de prueba cargadas en el negocio demo.", href }
  return { message: event.id === "reset" ? "Escenario restablecido a Pro." : `Evento aplicado: ${event.label}.` }
}
