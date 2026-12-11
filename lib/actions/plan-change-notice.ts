"use server"

import { prisma } from "@/lib/prisma"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { planNoticeForEvent } from "@/lib/plan-change-notice"

export async function acknowledgePlanChangeNotice(eventId: string): Promise<boolean> {
  if (!eventId || eventId.length > 64) return false

  const { data: { user } } = await getCurrentAuthUser()
  if (!user) return false

  const member = await prisma.user.findUnique({
    where: { authUserId: user.id },
    select: { id: true, businessId: true, planChangeNoticeSeenAt: true },
  })
  if (!member?.businessId) return false

  const event = await prisma.billingAuditEvent.findFirst({
    where: {
      id: eventId,
      businessId: member.businessId,
      createdAt: { gt: member.planChangeNoticeSeenAt },
    },
    select: { createdAt: true, metadata: true },
  })
  if (!event) return false
  const noticeEvent = { id: eventId, ...event }
  let isTransition = Boolean(planNoticeForEvent([noticeEvent], noticeEvent))
  if (!isTransition) {
    const events = await prisma.billingAuditEvent.findMany({
      where: { businessId: member.businessId, createdAt: { lte: event.createdAt } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 50,
      select: { id: true, metadata: true, createdAt: true },
    })
    isTransition = Boolean(planNoticeForEvent(events, noticeEvent))
  }
  if (!isTransition) return false

  await prisma.user.update({
    where: { id: member.id },
    data: { planChangeNoticeSeenAt: event.createdAt },
  })
  return true
}
