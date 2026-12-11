import { getCurrentAuthUser } from "@/lib/current-auth-user"

export async function GET() {
  const { data: { user } } = await getCurrentAuthUser()
  const session = user ? {
    user: { email: user.email, user_metadata: { name: "name" in user ? user.name : user.user_metadata?.name }, email_confirmed_at: user.email_confirmed_at },
  } : null
  return Response.json({ session }, { headers: { "Cache-Control": "private, no-store" } })
}
