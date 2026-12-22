import { getCoreUser } from "@/lib/core-auth"

export async function getCurrentAuthUser() {
  return getCoreUser()
}
