import { Suspense } from "react"
import { AccessBrandPanel, AccessMobileLogo } from "@/components/auth/access-brand-panel"
import { UpdatePasswordForm } from "@/components/auth/update-password-form"

export default function UpdatePasswordPage() {
  return (
    <main className="landing grid min-h-screen bg-canvas forced-light lg:grid-cols-2">
      <AccessBrandPanel />
      <div className="flex flex-col items-center justify-center p-6 sm:p-8">
        <AccessMobileLogo />
        <Suspense>
          <UpdatePasswordForm />
        </Suspense>
      </div>
    </main>
  )
}
