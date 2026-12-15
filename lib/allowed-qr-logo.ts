export function allowedQrLogo(value: string | null, businessId: string, siteUrl: string) {
  if (!value) return null
  try {
    const site = new URL(siteUrl)
    const logo = new URL(value, site)
    if (logo.username || logo.password || logo.search || logo.hash) return null
    const escapedId = encodeURIComponent(businessId)
    const publicPath = `/logos/${escapedId}/`
    if (logo.origin === site.origin && isLogoFile(logo.pathname, publicPath)) return logo.pathname
  } catch {
    return null
  }
  return null
}

function isLogoFile(path: string, prefix: string) {
  return path.startsWith(prefix) && /^[a-z0-9_-]+\.png$/i.test(path.slice(prefix.length))
}
