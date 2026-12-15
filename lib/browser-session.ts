import { isAmplifyDeployment } from "@/lib/config"
import { createBrowserSupabase } from "@/lib/supabase-browser"

export type BrowserSession = { user: { email?: string; user_metadata?: { name?: string }; email_confirmed_at?: string } }

export async function getBrowserSession(): Promise<BrowserSession | null> {
  if (!isAmplifyDeployment) return (await createBrowserSupabase().auth.getSession()).data.session
  const response = await fetch("/api/session", { cache: "no-store" })
  if (!response.ok) throw new Error("No se pudo recuperar la sesión")
  return (await response.json()).session
}
