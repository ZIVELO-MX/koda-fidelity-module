import { randomUUID } from "node:crypto"

/**
 * El identificador de la petición. El que manda el cliente solo se conserva si
 * parece un identificador: se repite en registros y en los mensajes de error,
 * y cualquiera podía meter ahí texto arbitrario de varios kilobytes.
 */
export function idDePeticion(recibido: string | null | undefined) {
  return recibido && /^[\w.:-]{1,128}$/.test(recibido) ? recibido : randomUUID()
}
