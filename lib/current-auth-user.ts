import { cache } from "react"
import { getCoreUser } from "@/lib/core-auth"
import { syncCoreMembership } from "@/lib/core-membership"

/** La persona de la sesión, con su negocio y su rol ya copiados de Core. */
export const getCurrentAuthUser = cache(async () => {
  const result = await getCoreUser()
  if (result.data.user) await syncCoreMembership(result.data.user)
  return result
})
