"use server"

import { headers } from "next/headers"
import { login, type AuthResult } from "@/lib/actions/auth"
import { isLoopbackUrl, localDemoAccounts, localDemoEnabled, localDemoPassword } from "@/lib/local-demo-accounts"

export async function loginToLocalDemo(_previous: AuthResult, accountId: string): Promise<AuthResult> {
  if (!localDemoEnabled() || !isLoopbackUrl(`http://${(await headers()).get("host") ?? ""}`)) {
    return { error: "Las cuentas de demo solo están disponibles en el entorno local." }
  }

  const account = localDemoAccounts.find(({ id }) => id === accountId)
  if (!account) return { error: "Selecciona una cuenta de demo." }

  const fields = new FormData()
  fields.set("email", account.email)
  fields.set("password", localDemoPassword)
  return login({}, fields)
}
