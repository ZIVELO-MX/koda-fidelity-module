import { Suspense } from "react"
import { headers } from "next/headers"
import { AccessBrandPanel, AccessMobileLogo } from "@/components/auth/access-brand-panel"
import { LocalDemoMenu } from "@/components/auth/local-demo-menu"
import { getLocalDemoAccounts } from "@/lib/local-demo"
import { LoginForm } from "@/components/auth/login-form"
import { config } from "@/lib/config"

export default async function LoginPage() {
  const demos = process.env.NODE_ENV === "development" && getLocalDemoAccounts((await headers()).get("host"))
  return (
    <div className="landing min-h-screen bg-background max-lg:bg-canvas forced-light">
      <div className="grid lg:grid-cols-2 min-h-screen">

        <AccessBrandPanel />

        {/* Right form panel */}
        <div className="mr-auto flex w-full max-w-[44rem] flex-col items-center justify-center p-6 sm:p-8 max-lg:ml-auto 2xl:[&>[data-slot=card]]:max-w-lg">
          <AccessMobileLogo />
          <Suspense>
            <LoginForm isInviteOnly={config.isInviteOnly} />
          </Suspense>
          {demos && <LocalDemoMenu />}
        </div>

      </div>
    </div>
  )
}
