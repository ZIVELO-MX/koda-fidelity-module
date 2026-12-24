import { z } from "zod"
import { coreOrigin } from "@/lib/core-origin"

const schema = z.object({
  passwordRules: z.array(z.object({ label: z.string(), pattern: z.string() })),
  emailConfirmationRequired: z.boolean(),
})
export type AuthPolicy = z.infer<typeof schema>

/**
 * Las reglas de acceso que decide Core. Sin respuesta, las pantallas omiten la
 * lista de requisitos y Core sigue rechazando una contraseña inválida.
 */
export async function readAuthPolicy(): Promise<AuthPolicy> {
  try {
    const origin = coreOrigin(process.env.KODA_CORE_URL)
    if (!origin) throw new Error("Koda Core no está configurado")
    const response = await fetch(new URL("/v1/auth-policy", origin), {
      next: { revalidate: 300 }, redirect: "error", signal: AbortSignal.timeout(3000),
    })
    if (!response.ok) throw new Error(`Koda Core respondió ${response.status}`)
    return schema.parse(await response.json())
  } catch (error) {
    console.error("[acceso] no se pudieron leer las reglas de Core", { errorName: error instanceof Error ? error.name : undefined })
    return { passwordRules: [], emailConfirmationRequired: false }
  }
}
