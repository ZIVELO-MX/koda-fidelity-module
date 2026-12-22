import { cookies } from "next/headers"
import { getKodaSessionCookie } from "@/lib/amplify-auth"
import { z } from "zod"

const coreAccount = z.object({
  businesses: z.array(z.object({
    id: z.string().regex(/^[A-Za-z0-9_-]{1,120}$/),
    name: z.string(),
    role: z.string(),
    products: z.array(z.string()),
  })),
})

const loopback = ["localhost", "127.0.0.1", "[::1]"]

export function coreOrigin(value: string | undefined) {
  if (!value) return undefined
  const url = new URL(value)
  // HTTP solo para el Koda Core simulado de `pnpm local:dev --core-mock`.
  const localMock = process.env.NODE_ENV === "development" && url.protocol === "http:" && loopback.includes(url.hostname)
  return (url.protocol === "https:" || localMock) && !url.username && !url.password && url.href === url.origin + "/" ? url : undefined
}

async function readCore<T>(path: string, schema: z.ZodType<T>): Promise<T> {
  const origin = coreOrigin(process.env.KODA_CORE_URL)
  if (!origin) throw new Error("Koda Core no está configurado")
  const session = await getKodaSessionCookie()
  if (!session) throw new Error("No hay sesión Koda")
  const response = await fetch(new URL(path, origin), {
    headers: { Cookie: session }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
  })
  if (!response.ok) throw new Error("No se pudo verificar el acceso en Koda Core")
  return schema.parse(await response.json())
}

export async function readCoreAccount() {
  return readCore("/v1/me", coreAccount)
}

const coreProfile = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(120),
  brandColor: z.string().regex(/^#[a-f0-9]{6}$/i).nullable(),
  logoUrl: z.url({ protocol: /^https$/ }).nullish().transform(value => value ?? null).catch(null),
})

export async function readCoreBusiness(id: string) {
  const profile = await readCore(`/v1/businesses/${encodeURIComponent(id)}`, coreProfile)
  if (profile.id !== id) throw new Error("Core devolvió un negocio distinto")
  return profile
}

export async function coreMenuLink(businessId: string) {
  try {
    const menu = coreOrigin(process.env.KODA_MENU_PANEL_ORIGIN)
    if (!menu) return undefined
    const account = await readCoreAccount()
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

export async function resetCoreDemoProfile() {
  if (process.env.NODE_ENV !== "development" || process.env.KODA_LOCAL_SHARED_CORE !== "true") return
  const core = coreOrigin(process.env.KODA_CORE_URL)
  const app = coreOrigin(process.env.NEXT_PUBLIC_BASE_URL)
  if (!core || !app || ![core, app].every(url => loopback.includes(url.hostname))) {
    throw new Error("El reinicio demo requiere Core y Fidelity locales")
  }
  const session = (await cookies()).getAll()
    .filter(({ name }) => ["amplifygen3.session_token", "__Host-amplifygen3.session_token", "__Secure-amplifygen3.session_token"].includes(name))
    .map(({ name, value }) => `${name}=${encodeURIComponent(value)}`).join("; ")
  const response = await fetch(new URL("/v1/demo/reset", core), {
    method: "POST", headers: { Cookie: session, Origin: app.origin },
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3000),
  })
  if (!response.ok) throw new Error("No se pudo reiniciar el perfil de alta en Koda Core")
}
