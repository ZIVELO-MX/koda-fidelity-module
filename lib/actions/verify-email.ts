"use server"

import { RateLimitError } from "@/lib/api-utils"
import { enforceRateLimit } from "@/lib/auth-security"
import { CoreAuthError, postCoreSession } from "@/lib/core-auth"
import { getCurrentAuthUser } from "@/lib/current-auth-user"

export type VerifyEmailResult = "sent" | "verified" | "retry" | "error"

/** Pide a Core el enlace de verificación. Core toma el destinatario de la sesión. */
export async function sendVerificationEmail(): Promise<VerifyEmailResult> {
  const { data: { user } } = await getCurrentAuthUser()
  if (!user) return "error"
  try {
    await enforceRateLimit("verify-email", user.id, 3, 15 * 60 * 1000)
    await postCoreSession("verification-email", {}, true)
    return "sent"
  } catch (error) {
    if (error instanceof RateLimitError) return "retry"
    if (error instanceof CoreAuthError) {
      if (error.code === "ALREADY_VERIFIED") return "verified"
      if (error.code === "TRY_LATER") return "retry"
    }
    console.error("[verify-email] No se envió la verificación", {
      errorName: error instanceof Error ? error.name : "UnknownError",
      status: error instanceof CoreAuthError ? error.status : undefined,
    })
    return "error"
  }
}
