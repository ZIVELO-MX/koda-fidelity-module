import { getCurrentAuthUser } from "@/lib/current-auth-user"

export async function GET() {
  const { data: { user } } = await getCurrentAuthUser()
  const session = user ? {
    user: { email: user.email, user_metadata: { name: user.name }, email_confirmed_at: user.email_confirmed_at },
  } : null
  return Response.json({ session }, { headers: { "Cache-Control": "private, no-store" } })
}
