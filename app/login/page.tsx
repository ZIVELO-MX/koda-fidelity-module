import Image from "next/image"
import Link from "next/link"
import { CheckCircle2 } from "lucide-react"
import { Suspense } from "react"
import { headers } from "next/headers"
import { LocalDemoMenu } from "@/components/auth/local-demo-menu"
import { getLocalDemoAccounts } from "@/lib/local-demo"
import { LoginForm } from "@/components/auth/login-form"
import { config } from "@/lib/config"
import { LoyaltyCardPreview } from "@/components/loyalty-card-preview"
import { siteConfig } from "@/lib/site-config"

const brandingFeatures = [
  "Tus clientes no instalan nada: escanean el QR",
  "Tus clientes acceden con su cuenta desde cualquier dispositivo",
  "Tu tarjeta queda lista en menos de dos minutos",
]

export default async function LoginPage() {
  const demos = process.env.NODE_ENV === "development" && getLocalDemoAccounts((await headers()).get("host"))
  return (
    <div className="landing min-h-screen bg-background forced-light">
      <div className="grid lg:grid-cols-2 min-h-screen">

        {/* Left branding panel */}
        <div
          className="relative hidden flex-col overflow-hidden text-white lg:flex"
          style={{ background: "radial-gradient(130% 120% at 82% -10%, #241d16 0%, #17130f 46%, #0e0b08 100%)" }}
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="absolute -top-40 -left-24 h-[620px] w-[620px] rounded-full bg-primary/25 blur-3xl" />
            <div className="absolute -bottom-44 right-0 h-[460px] w-[460px] rounded-full bg-primary/10 blur-3xl" />
          </div>
          <div className="ml-auto flex w-full max-w-[44rem] flex-1 flex-col justify-between gap-8 p-8 xl:p-12 2xl:mx-auto 2xl:max-w-4xl">
            <div className="min-h-11">
              <Link href={siteConfig.landingUrl} className="relative z-10 inline-flex min-h-11 w-fit items-center gap-2 2xl:absolute 2xl:top-12 2xl:left-[max(3rem,calc(100%_-_41rem))]">
                <Image src="/short-logo.svg" alt="Koda" width={36} height={36} className="size-9 shrink-0" />
                <span className="text-lg font-semibold text-white">Koda Fidelity</span>
              </Link>
            </div>

            {/* Desde xl la tarjeta va al lado del texto: apilados medían 957 px y a 1280 × 800 la tarjeta quedaba bajo el borde. */}
            <div className="relative z-10 grid items-center gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,15rem)] 2xl:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] 2xl:gap-10">
              <div className="space-y-6">
                <div className="max-w-[52ch] space-y-3">
                  <h2 className="text-balance text-2xl font-bold leading-snug text-white 2xl:text-4xl">
                    {siteConfig.hero.title}
                    <span className="text-primary">{siteConfig.hero.titleHighlight}</span>
                  </h2>
                  <p className="text-sm leading-relaxed text-white/72 2xl:text-base">
                    {siteConfig.hero.subtitle}
                  </p>
                </div>
                <ul className="space-y-2.5">
                  {brandingFeatures.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-sm text-white/80 2xl:text-base">
                      <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="card-float">
                <LoyaltyCardPreview
                  businessName={siteConfig.hero.demoCard.businessName}
                  currentStamps={siteConfig.hero.demoCard.currentStamps}
                  maxStamps={siteConfig.hero.demoCard.maxStamps}
                  reward={siteConfig.hero.demoCard.reward}
                  brandColor={siteConfig.hero.demoCard.brandColor}
                  showQR={false}
                  className="max-w-[280px] 2xl:max-w-xs"
                />
              </div>
            </div>

            <p className="relative z-10 text-xs text-white/55">{siteConfig.footer.tagline}</p>
          </div>
        </div>

        {/* Right form panel */}
        <div className="mr-auto flex w-full max-w-[44rem] flex-col items-center justify-center p-6 sm:p-8 max-lg:ml-auto 2xl:[&>[data-slot=card]]:max-w-lg">
          <div className="lg:hidden mb-8">
            <Link href={siteConfig.landingUrl} className="inline-flex min-h-11 items-center gap-2">
              <Image src="/short-logo.svg" alt="Koda" width={32} height={32} className="size-8 shrink-0" />
              <span className="font-semibold text-foreground">Koda Fidelity</span>
            </Link>
          </div>
          <Suspense>
            <LoginForm isInviteOnly={config.isInviteOnly} />
          </Suspense>
          {demos && <LocalDemoMenu />}
        </div>

      </div>
    </div>
  )
}
