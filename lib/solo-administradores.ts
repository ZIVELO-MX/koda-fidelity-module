import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { createClient } from "@/lib/supabase-server"

/**
 * Para las páginas del panel que solo usa el administrador. El menú no se las
 * muestra al sellador, pero llegaba por la URL a formularios que al guardar
 * fallan con «sin permiso». Vuelve al panel, como en Equipo: `/dashboard/forbidden`
 * le habla al cliente que no tiene negocio.
 */
export async function soloAdministradores() {
  const { data: { user } } = await (await createClient()).auth.getUser()
  if (!user?.email) redirect("/login")
  const miembro = await prisma.user.findUnique({ where: { authUserId: user.id }, select: { role: true, businessId: true } })
  if (!miembro?.businessId) redirect("/dashboard/forbidden")
  if (miembro.role !== "admin") redirect("/dashboard")
}
