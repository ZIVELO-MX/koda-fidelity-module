import { isEmailConfirmationRequired } from "@/lib/config"

type CustomerSessionUser = { email?: string | null; email_confirmed_at?: string | null }

export function hasUsableCustomerEmail<T extends CustomerSessionUser>(
  user: T | null | undefined,
): user is T & { email: string } {
  return Boolean(user?.email && (!isEmailConfirmationRequired() || user.email_confirmed_at))
}
