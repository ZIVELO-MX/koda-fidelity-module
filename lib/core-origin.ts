const loopback = ["localhost", "127.0.0.1", "[::1]"]

/** El origen de Core (o de Menu) solo si es HTTPS, o HTTP en loopback en desarrollo. */
export function coreOrigin(value: string | undefined) {
  if (!value) return undefined
  const url = new URL(value)
  // HTTP solo para Core o su simulado en local.
  const local = process.env.NODE_ENV === "development" && url.protocol === "http:" && loopback.includes(url.hostname)
  return (url.protocol === "https:" || local) && !url.username && !url.password && url.href === url.origin + "/" ? url : undefined
}
