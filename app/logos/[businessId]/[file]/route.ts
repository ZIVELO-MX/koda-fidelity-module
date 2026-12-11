import { readAmplifyObject } from "@/lib/amplify-storage"
import { BUSINESS_LOGO_BUCKET } from "@/lib/business-logo-storage"
import { isAmplifyDeployment } from "@/lib/config"

export async function GET(_request: Request, { params }: RouteContext<"/logos/[businessId]/[file]">) {
  const { businessId, file } = await params
  if (!isAmplifyDeployment || !/^[a-z0-9_-]+$/i.test(businessId) || !/^[0-9a-f-]{36}\.png$/i.test(file)) {
    return new Response(null, { status: 404 })
  }

  try {
    const { Body } = await readAmplifyObject(BUSINESS_LOGO_BUCKET, `${businessId}/${file}`)
    if (!Body) return new Response(null, { status: 404 })
    return new Response(Body.transformToWebStream(), {
      headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300" },
    })
  } catch (error) {
    if (error instanceof Error && error.name === "NoSuchKey") return new Response(null, { status: 404 })
    throw error
  }
}
