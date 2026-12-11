import { NextRequest, NextResponse } from "next/server"
import { createSupabaseReqResClient } from "@/lib/supabase-req-res"
import { randomUUID } from "node:crypto"
import { isAmplifyDeployment } from "@/lib/config"
import { getAmplifyUser } from "@/lib/amplify-auth"

/**
 * Supabase devuelve el `code` del correo -- y los `error*` cuando algo falla --
 * a la raíz del sitio. Atender eso dentro de app/page.tsx obligaba a servir la
 * landing como dinámica y con `Cache-Control: no-store` en todas las visitas:
 * una página de marketing que no cambia, sin caché, por un caso que casi nunca
 * ocurre. Aquí se atiende antes, y la landing vuelve a ser estática.
 */
function callbackDeAuth(request: NextRequest) {
  const { searchParams } = request.nextUrl

  const code = searchParams.get("code")
  if (code) {
    const destino = new URL("/auth/callback", request.url)
    destino.searchParams.set("code", code)
    destino.searchParams.set("next", searchParams.get("next") || "/dashboard/my-cards")
    return NextResponse.redirect(destino)
  }

  if (searchParams.get("error") || searchParams.get("error_code")) {
    const destino = new URL("/auth/error", request.url)
    for (const clave of ["error", "error_code", "error_description"]) {
      const valor = searchParams.get(clave)
      if (valor) destino.searchParams.set(clave, valor)
    }
    return NextResponse.redirect(destino)
  }

  return null
}

export async function proxy(request: NextRequest) {
  // La raíz sale por aquí sin tocar Supabase: pedirle el usuario en cada visita
  // a la landing sería cambiar una página sin caché por una llamada de red.
  if (request.nextUrl.pathname === "/") {
    if (isAmplifyDeployment) return NextResponse.next()
    return callbackDeAuth(request) ?? NextResponse.next()
  }

  const requestId = request.headers.get("x-request-id") ?? randomUUID()
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set("x-request-id", requestId)
  const requestWithId = new NextRequest(request, { headers: requestHeaders })
  const isDashboard = requestWithId.nextUrl.pathname.startsWith("/dashboard")
  const isMyCards = requestWithId.nextUrl.pathname.startsWith("/dashboard/my-cards")
  const isLogin = requestWithId.nextUrl.pathname === "/login"
  const isAuthPage = isLogin || requestWithId.nextUrl.pathname === "/signup"
  const path = requestWithId.nextUrl.pathname
  const isRecovery = isAmplifyDeployment && path === "/dashboard/update-password"
    && requestWithId.nextUrl.searchParams.get("reason") === "recovery"
  const legacy = isAmplifyDeployment ? null : createSupabaseReqResClient(requestWithId)
  const response = legacy?.response ?? NextResponse.next({ request: { headers: requestHeaders } })
  const user = legacy
    ? (await legacy.supabase.auth.getUser()).data.user
    : (isDashboard && !isRecovery || isAuthPage) ? (await getAmplifyUser(requestWithId)).data.user : null

  if (isDashboard && !isMyCards && !isRecovery && !user) {
    const url = requestWithId.nextUrl.clone()
    url.pathname = "/login"
    return NextResponse.redirect(url)
  }

  if (isAuthPage && user) {
    const url = requestWithId.nextUrl.clone()
    url.pathname = "/dashboard"
    return NextResponse.redirect(url)
  }

  if (requestWithId.nextUrl.pathname.startsWith("/api/")) {
    response.headers.set("x-request-id", requestId)
  }

  return response
}

export const config = {
  matcher: ["/", "/api/:path*", "/dashboard/:path*", "/login", "/signup"],
}
