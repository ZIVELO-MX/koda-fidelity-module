/** «be•••@zivelo.dev»: deja reconocer el correo propio sin mostrarlo completo en pantalla. */
export function maskedEmail(email: string) {
  const at = email.lastIndexOf("@")
  return `${email.slice(0, Math.min(2, Math.max(1, at - 1)))}•••${email.slice(at)}`
}
