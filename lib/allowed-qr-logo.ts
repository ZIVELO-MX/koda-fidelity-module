/**
 * La ruta local del logo propio de un negocio, o null si no lo es. El dominio
 * con el que se guardó no importa: puede ser uno anterior de Fidelity y siempre
 * se devuelve solo la ruta, que se sirve desde el sitio actual.
 */
export function allowedQrLogo(value: string | null, businessId: string) {
  if (!value) return null
  try {
    const logo = new URL(value, "https://fidelity.invalid")
    if (logo.username || logo.password || logo.search || logo.hash) return null
    const publicPath = `/logos/${encodeURIComponent(businessId)}/`
    return isLogoFile(logo.pathname, publicPath) ? logo.pathname : null
  } catch {
    return null
  }
}

function isLogoFile(path: string, prefix: string) {
  return path.startsWith(prefix) && /^[a-z0-9_-]+\.png$/i.test(path.slice(prefix.length))
}
