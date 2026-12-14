export function allowedQrLogo(value: string | null, businessId: string, siteUrl: string) {
  if (!value) return null
  try {
    const site = new URL(siteUrl)
    const logo = new URL(value, site)
    if (logo.username || logo.password || logo.search || logo.hash) return null
    const escapedId = encodeURIComponent(businessId)
    const publicPath = `/logos/${escapedId}/`
    const storagePath = `/storage/v1/object/public/business-logos/${escapedId}/`
    const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL
    if (logo.origin === site.origin && isLogoFile(logo.pathname, publicPath)) return logo.pathname
    if (supabase && logo.origin === new URL(supabase).origin && isLogoFile(logo.pathname, storagePath)) return logo.href
  } catch {
    return null
  }
  return null
}

function isLogoFile(path: string, prefix: string) {
  return path.startsWith(prefix) && /^[a-z0-9_-]+\.png$/i.test(path.slice(prefix.length))
}
