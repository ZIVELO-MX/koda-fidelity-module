import { isAmplifyDeployment } from "@/lib/config"
import { createClient } from "@/lib/supabase-server"
import { getAmplifyUser } from "@/lib/amplify-auth"

export async function getCurrentAuthUser() {
  if (isAmplifyDeployment) return getAmplifyUser()
  return (await createClient()).auth.getUser()
}
