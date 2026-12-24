import type { Metadata } from "next"
import { ClaimCard } from "@/components/join/claim-card"

export const metadata: Metadata = {
  title: "Recuperar tarjeta",
  robots: { index: false, follow: false },
}

export default function ClaimCardPage() {
  return (
    <main className="min-h-screen bg-background forced-light flex flex-col items-center justify-center p-4">
      <ClaimCard />
    </main>
  )
}
