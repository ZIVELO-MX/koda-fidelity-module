export const localDemoPassword = "KodaLocal123!"
export const localDemoBusinessId = "business-local-fidelity"

export const localDemoAccounts = [
  { id: "admin", label: "Administrador", name: "Operador local", email: "operator.local@dev.invalid" },
  { id: "sellador", label: "Sellador", name: "Sellador local", email: "seller.local@dev.invalid" },
  { id: "cliente", label: "Cliente", name: "Cliente local", email: "customer.local@dev.invalid" },
] as const

export function isLoopbackUrl(value: string | undefined): boolean {
  if (!value || !URL.canParse(value)) return false
  return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(value).hostname)
}

export function localDemoEnabled() {
  return process.env.NODE_ENV === "development" &&
    process.env.KODA_LOCAL_ENVIRONMENT === "true" &&
    [process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.DATABASE_URL, process.env.DIRECT_URL].every(isLoopbackUrl)
}

export function isLocalDemoAdmin(member: { businessId: string | null; email: string; role: string }): member is { businessId: typeof localDemoBusinessId; email: string; role: string } {
  const [admin] = localDemoAccounts
  return member.businessId === localDemoBusinessId && member.email === admin.email && member.role === admin.id
}
