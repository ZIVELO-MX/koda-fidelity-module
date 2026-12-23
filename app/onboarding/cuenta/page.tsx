import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { Button } from "@/components/ui/button"
import { createCustomerProfile } from "@/lib/account-lifecycle"
import { logout } from "@/lib/actions/auth"
import { config } from "@/lib/config"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { hasUsableCustomerEmail } from "@/lib/customer-session"
import { resolveEntryDestination } from "@/lib/entry-destination"
import { prisma } from "@/lib/prisma"

export const metadata: Metadata = {
  title: "Elige tu cuenta",
  robots: { index: false, follow: false },
}

const route = "/onboarding/cuenta"

/** La cuenta de la sesión, si todavía no usa Fidelity. Si ya lo usa, va a su lugar. */
async function newAccount() {
  const { data: { user } } = await getCurrentAuthUser()
  if (!user?.email) redirect("/login")
  const { path } = await resolveEntryDestination(user.id)
  if (path !== route) redirect(path)
  return user
}

async function continueAsCustomer() {
  "use server"

  const user = await newAccount()
  if (!hasUsableCustomerEmail(user)) redirect(`${route}?result=unavailable`)
  try {
    await createCustomerProfile(prisma, { authUserId: user.id, email: user.email, name: user.name?.trim().slice(0, 120) || user.email.split("@")[0] })
  } catch (error) {
    console.error("[alta] no se pudo crear el perfil de cliente", { errorName: error instanceof Error ? error.name : undefined })
    redirect(`${route}?result=unavailable`)
  }
  redirect("/dashboard/my-cards")
}

async function continueAsBusiness() {
  "use server"

  redirect("/onboarding/koda")
}

/** Para una cuenta Koda que entra a Fidelity sin un tipo confirmado al registrarse. */
export default async function ChooseAccountPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  await newAccount()
  const { result } = await searchParams

  return (
    <main className="landing forced-light grid min-h-screen place-items-center bg-background p-6">
      <section className="w-full max-w-md space-y-5">
        <h1 className="text-2xl font-bold">¿Cómo vas a usar Koda Fidelity?</h1>
        <p className="text-muted-foreground">Ya tienes una cuenta Koda. Elige una opción para continuar.</p>
        {result === "unavailable" && (
          <p role="alert">No pudimos preparar tu cuenta. Inténtalo de nuevo o escribe a contacto@zivelo.dev.</p>
        )}
        <div className="space-y-3">
          <form action={continueAsCustomer}>
            <Button className="min-h-11 w-full" type="submit">Quiero guardar mis tarjetas</Button>
          </form>
          {!config.isInviteOnly && (
            <form action={continueAsBusiness}>
              <Button className="min-h-11 w-full" type="submit" variant="outline">Tengo un negocio</Button>
            </form>
          )}
        </div>
        <form action={logout}>
          <Button className="min-h-11 px-0" type="submit" variant="link">Cerrar sesión</Button>
        </form>
      </section>
    </main>
  )
}
