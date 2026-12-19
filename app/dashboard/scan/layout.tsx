import { redirect } from "next/navigation"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { prisma } from "@/lib/prisma"

/**
 * El escáner va a pantalla completa, fuera de `(main)`, y por eso no heredaba
 * su guardia: un cliente con sesión podía abrirlo. Misma comprobación, sin el
 * marco del panel.
 */
export default async function ScanLayout({ children }: { children: React.ReactNode }) {
  const { data: { user } } = await getCurrentAuthUser()
  if (!user?.email) redirect("/login")

  const member = await prisma.user.findUnique({ where: { authUserId: user.id }, select: { businessId: true } })
  if (!member?.businessId) redirect("/dashboard/forbidden")

  return children
}
