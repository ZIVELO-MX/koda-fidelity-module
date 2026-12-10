"use server"

import { prisma } from "@/lib/prisma"
import { createClient } from "@/lib/supabase-server"
import { esMes, esMesCerrado } from "@/lib/resumen-mensual"

/** Apaga el aviso de la campana hasta ese mes. Solo administradores y meses cerrados. */
export async function acknowledgeMonthlySummary(month: string): Promise<boolean> {
  if (!esMes(month)) return false

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return false

  const member = await prisma.user.findUnique({
    where: { authUserId: user.id },
    select: { id: true, role: true, monthlySummarySeenMonth: true, business: { select: { timezone: true } } },
  })
  if (!member?.business || member.role !== "admin" || !esMesCerrado(month, new Date(), member.business.timezone)) return false
  // Abrir un mes viejo no vuelve a encender el aviso de uno más reciente.
  if (member.monthlySummarySeenMonth && member.monthlySummarySeenMonth >= month) return true

  await prisma.user.update({ where: { id: member.id }, data: { monthlySummarySeenMonth: month } })
  return true
}
