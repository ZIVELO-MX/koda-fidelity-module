import { getAmplifyUser } from "@/lib/amplify-auth"

export async function getCurrentAuthUser() {
  return getAmplifyUser()
}
