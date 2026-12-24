import { getCurrentAuthUser } from "@/lib/current-auth-user"

export async function GET() {
  const { data: { user } } = await getCurrentAuthUser()
  const session = user ? {
    user: { email: user.email, user_metadata: { name: user.name } },
  } : null
  return Response.json({ session }, { headers: { "Cache-Control": "private, no-store" } })
}
