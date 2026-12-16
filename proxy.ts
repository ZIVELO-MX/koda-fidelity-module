import { NextRequest, NextResponse } from "next/server"
import { idDePeticion } from "@/lib/id-de-peticion"
import { getAmplifyUser } from "@/lib/amplify-auth"

/**
 * SameSite=Lax no frena una petición desde un subdominio del mismo sitio: con
 * un fallo en cualquiera de ellos se podía sellar o borrar con la sesión de
 * otro. Una escritura a la API con un Origin distinto del propio se rechaza;
 * el cron y los servicios internos no envían Origin.
 */
function escrituraDeOtroOrigen(request: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return false
  const origen = request.headers.get("origin")
  if (!origen) return false
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host
  try {
    return new URL(origen).host !== host.split(",")[0].trim()
  } catch {
    return true
  }
}

export async function proxy(request: NextRequest) {
  const requestId = idDePeticion(request.headers.get("x-request-id"))
  if (request.nextUrl.pathname.startsWith("/api/") && escrituraDeOtroOrigen(request)) {
    return NextResponse.json(
      { error: "Forbidden", code: "KF-ACCESS-001", action: "Usa la aplicación desde su propio dominio.", requestId, retryable: false },
      { status: 403, headers: { "x-request-id": requestId } },
    )
  }
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set("x-request-id", requestId)
  const requestWithId = new NextRequest(request, { headers: requestHeaders })
  const path = requestWithId.nextUrl.pathname
  const isHome = path === "/"
  const isDashboard = path === "/dashboard" || path.startsWith("/dashboard/")
  const isMyCards = requestWithId.nextUrl.pathname.startsWith("/dashboard/my-cards")
  const isLogin = requestWithId.nextUrl.pathname === "/login"
  const isAuthPage = isLogin || requestWithId.nextUrl.pathname === "/signup"
  const isRecovery = path === "/dashboard/update-password"
    && requestWithId.nextUrl.searchParams.get("reason") === "recovery"
  const response = NextResponse.next({ request: { headers: requestHeaders } })
  const user = (isHome || isDashboard && !isRecovery || isAuthPage) ? (await getAmplifyUser(requestWithId)).data.user : null

  if ((isHome || isDashboard && !isMyCards && !isRecovery) && !user) {
    const url = requestWithId.nextUrl.clone()
    url.pathname = "/login"
    const redirect = NextResponse.redirect(url)
    if (isHome) redirect.headers.set("Cache-Control", "private, no-store")
    return redirect
  }

  if (isAuthPage && user) {
    const url = requestWithId.nextUrl.clone()
    url.pathname = "/"
    return NextResponse.redirect(url)
  }

  if (isHome) response.headers.set("Cache-Control", "private, no-store")

  if (path.startsWith("/api/")) {
    response.headers.set("x-request-id", requestId)
  }

  return response
}

export const config = {
  matcher: ["/", "/api/:path*", "/dashboard/:path*", "/login", "/signup"],
}
