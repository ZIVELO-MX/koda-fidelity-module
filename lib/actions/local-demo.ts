"use server"

import { headers } from "next/headers"
import { login, type AuthResult } from "@/lib/actions/auth"
import { getLocalDemoAccounts } from "@/lib/local-demo"
import { resetLocalOnboardingAccount } from "@/lib/local-onboarding-account"
import { prisma } from "@/lib/prisma"

export async function loginToLocalDemo(_state: AuthResult, role: string): Promise<AuthResult> {
  const accounts = getLocalDemoAccounts((await headers()).get("host"))
  if (!accounts || (role !== "admin" && role !== "sellador" && role !== "customer" && role !== "alta")) {
    return { error: "Las cuentas demo solo están disponibles en el entorno local." }
  }
  if (role === "alta") {
    // Cada entrada repite el alta desde el primer paso.
    const member = await prisma.user.findUnique({ where: { email: accounts.alta.email }, select: { authUserId: true } })
    if (!member?.authUserId) return { error: "Ejecuta pnpm demo:seed para preparar el perfil de alta." }
    await resetLocalOnboardingAccount(prisma, member.authUserId)
  }

  const credentials = new FormData()
  credentials.set("email", accounts[role].email)
  if (role === "sellador") credentials.set("next", "/dashboard/scan")
  credentials.set("password", process.env.FID_LOCAL_DEMO_PASSWORD!)
  return login({}, credentials)
}
