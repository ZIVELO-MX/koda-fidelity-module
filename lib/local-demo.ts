import "server-only"
import { localDemoProfiles } from "@/lib/local-demo-profiles"

export function getLocalDemoAccounts(host: string | null) {
  if (process.env.NODE_ENV !== "development" || !process.env.FID_LOCAL_DEMO_PASSWORD) return null

  const backend = URL.parse(process.env.AMPLIFY_BACKEND_URL ?? "")
  const app = URL.parse(process.env.NEXT_PUBLIC_BASE_URL ?? "")
  if (!backend || !app || !["localhost", "127.0.0.1", "[::1]"].includes(backend.hostname)) return null
  if (host !== app.host && host !== `localhost:${app.port}` && host !== `127.0.0.1:${app.port}`) return null

  return localDemoProfiles
}
