import type { Metadata } from "next"
import { AcceptInvitation } from "@/components/auth/accept-invitation"

export const metadata: Metadata = {
  title: "Invitación al equipo",
  robots: { index: false, follow: false },
}

export default function InvitationPage() {
  return (
    <main className="min-h-screen bg-background forced-light flex flex-col items-center justify-center p-4">
      <AcceptInvitation />
    </main>
  )
}
