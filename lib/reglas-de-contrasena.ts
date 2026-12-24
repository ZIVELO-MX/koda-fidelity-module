/** Una regla de contraseña tal como la publica Core (`lib/auth-policy.ts`). */
export type ReglaDeContrasena = { label: string; pattern: string }

export const cumpleLaRegla = (regla: ReglaDeContrasena, clave: string) => new RegExp(regla.pattern).test(clave)

export function cumpleLasReglas(reglas: ReglaDeContrasena[], clave: string): boolean {
  return reglas.every(regla => cumpleLaRegla(regla, clave))
}
