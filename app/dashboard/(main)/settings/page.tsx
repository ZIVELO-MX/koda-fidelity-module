import { prisma } from "@/lib/prisma"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { coreMenuLink } from "@/lib/core-menu-link"
import { redirect } from "next/navigation"
import { maskedEmail } from "@/lib/masked-email"
import { SettingsClient } from "./settings-client"

// El sufijo lo pone la plantilla de app/layout.tsx.
export const metadata = { title: "Configuración" }

/**
 * Configuración deja de ser una pantalla solo de administradores: cualquiera
 * entra a su propio perfil. El rol se lee aquí porque el cliente no tiene de
 * dónde saberlo, y decide qué bloques del negocio se pintan.
 */
export default async function SettingsPage() {
  const { data: { user } } = await getCurrentAuthUser()
  if (!user?.email) redirect("/login")

  const userRecord = await prisma.user.findUnique({
    where: { authUserId: user.id },
    select: { role: true, businessId: true },
  })
  if (!userRecord || !userRecord.businessId) redirect("/dashboard/forbidden")

  const menuLink = userRecord.role === "admin" ? await coreMenuLink(userRecord.businessId) : undefined
  return <SettingsClient role={userRecord.role} menuLink={menuLink}
    account={{ email: maskedEmail(user.email), verified: user.emailVerified }} />
}
