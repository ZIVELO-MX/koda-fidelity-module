import { cookies } from "next/headers"
import { z } from "zod"

const sessionCookieNames = new Set([
  "__Host-amplifygen3.session_token",
  "__Secure-amplifygen3.session_token",
  "amplifygen3.session_token",
])

const coreAccount = z.object({
  businesses: z.array(z.object({
    id: z.string(),
    role: z.string(),
    products: z.array(z.string()),
  })),
})

export async function coreMenuLink(businessId: string) {
  const configuredCore = process.env.KODA_CORE_URL
  const configuredMenu = process.env.KODA_MENU_PANEL_ORIGIN
  if (!configuredCore || !configuredMenu) return undefined

  try {
    const core = new URL(configuredCore)
    const menu = new URL(configuredMenu)
    if ([core, menu].some(url => url.protocol !== "https:" || url.href !== url.origin + "/")) return undefined

    const jar = await cookies()
    const session = jar.getAll().filter(cookie => sessionCookieNames.has(cookie.name))
      .map(cookie => `${cookie.name}=${encodeURIComponent(cookie.value)}`).join("; ")
    if (!session) return undefined

    const response = await fetch(new URL("/v1/me", core), {
      headers: { Cookie: session }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
    })
    if (!response.ok) return undefined

    const account = coreAccount.parse(await response.json())
    if (!account.businesses.some(value => value.id === businessId && value.role === "admin" && value.products.includes("menu"))) {
      return undefined
    }
    const destination = new URL("/", menu)
    destination.searchParams.set("business", businessId)
    return destination.href
  } catch {
    return undefined
  }
}
