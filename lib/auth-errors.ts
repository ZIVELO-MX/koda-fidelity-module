export type LoginErrorKind = "verify_email" | "invalid_credentials" | "rate_limited" | "infrastructure"

/** Maps provider and server errors to a safe, stable login category. */
export function classifyLoginError(error: unknown): LoginErrorKind {
  const message = error instanceof Error ? error.message.toLowerCase() : ""
  const code = String((error as { code?: unknown })?.code ?? "").toLowerCase()
  const status = (error as { status?: unknown })?.status

  if (
    code === "rate_limited" ||
    code === "too_many_requests" ||
    message === "rate_limited" ||
    message === "rate_limit" ||
    message === "too many requests" ||
    status === 429
  ) return "rate_limited"

  if (code === "verify_email") return "verify_email"

  if (
    code === "invalid_credentials" ||
    code === "invalid_login_credentials" ||
    code === "invalid_email_or_password" ||
    message === "invalid login credentials" ||
    message === "invalid credentials"
  ) return "invalid_credentials"

  return "infrastructure"
}
