"use server"

import { headers } from "next/headers"
import { login, type AuthResult } from "@/lib/actions/auth"
import { getLocalDemoAccounts } from "@/lib/local-demo"

export async function loginToLocalDemo(_state: AuthResult, role: string): Promise<AuthResult> {
  const accounts = getLocalDemoAccounts((await headers()).get("host"))
  if (!accounts || (role !== "admin" && role !== "sellador" && role !== "customer")) {
    return { error: "Las cuentas demo solo están disponibles en el entorno local." }
  }

  const credentials = new FormData()
  credentials.set("email", accounts[role].email)
  if (role === "sellador") credentials.set("next", "/dashboard/scan")
  credentials.set("password", process.env.FID_LOCAL_DEMO_PASSWORD!)
  return login({}, credentials)
}
