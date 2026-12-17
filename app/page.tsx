import { redirect } from "next/navigation"
import DashboardLayout from "@/app/dashboard/(main)/layout"
import DashboardHome from "@/components/dashboard/dashboard-home"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { resolveEntryDestination } from "@/lib/entry-destination"

export default async function HomePage() {
  const { data: { user } } = await getCurrentAuthUser()
  if (!user?.email) redirect("/login")

  const { path: destination } = await resolveEntryDestination(user.id)
  if (destination !== "/") redirect(destination)

  return (
    <DashboardLayout>
      <DashboardHome />
    </DashboardLayout>
  )
}
