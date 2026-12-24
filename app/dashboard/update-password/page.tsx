import { Suspense } from "react"
import { connection } from "next/server"
import { AccessBrandPanel, AccessMobileLogo } from "@/components/auth/access-brand-panel"
import { UpdatePasswordForm } from "@/components/auth/update-password-form"
import { readAuthPolicy } from "@/lib/auth-policy"

export default async function UpdatePasswordPage() {
  await connection()
  const { passwordRules } = await readAuthPolicy()
  return (
    <main className="landing grid min-h-screen bg-canvas forced-light lg:grid-cols-2">
      <AccessBrandPanel />
      <div className="flex flex-col items-center justify-center p-6 sm:p-8">
        <AccessMobileLogo />
        <Suspense>
          <UpdatePasswordForm passwordRules={passwordRules} />
        </Suspense>
      </div>
    </main>
  )
}
