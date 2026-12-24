/**
 * El código llega después de «#» y pasa a la memoria de esta pestaña: así
 * sobrevive al inicio de sesión sin quedar en la dirección ni en el historial.
 */
export function takeCode(route: string) {
  const code = window.location.hash.slice(1)
  if (code) {
    sessionStorage.setItem(route, code)
    window.history.replaceState(null, "", route)
  }
  return sessionStorage.getItem(route)
}
export const readCode = (route: string) => sessionStorage.getItem(route)
export const clearCode = (route: string) => sessionStorage.removeItem(route)
