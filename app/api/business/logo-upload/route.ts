import { getBusinessFromSession, handleApiError, requestIdFrom, requireRole, withRequestId } from "@/lib/api-utils"
import { recordCoreLogoUpload } from "@/lib/core-auth"
import { siteConfig } from "@/lib/site-config"

const headers = { "Cache-Control": "private, no-store" }

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(siteConfig.url).origin) {
    return new Response(null, { status: 403, headers })
  }

  const requestId = requestIdFrom(request)
  try {
    const { business, user } = await getBusinessFromSession()
    requireRole(user, "admin")
    const result = await recordCoreLogoUpload(business.id)
    return Response.json({ firstUpload: !business.logoUrl && result.firstUpload }, { headers })
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
