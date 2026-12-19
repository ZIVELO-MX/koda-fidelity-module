import Link from "next/link"
import { redirect } from "next/navigation"
import { Button } from "@/components/ui/button"
import { config } from "@/lib/config"
import { readCoreAccount, readCoreBusiness } from "@/lib/core-menu-link"
import { linkCoreOnboarding } from "@/lib/core-onboarding"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { resolveEntryDestination } from "@/lib/entry-destination"
import { prisma } from "@/lib/prisma"

const route = "/onboarding/koda"
const login = "/login?next=%2Fonboarding%2Fkoda"

async function continueWithBusiness(form: FormData) {
  "use server"

  if (!process.env.KODA_CORE_URL || config.isInviteOnly) redirect("/signup")
  const { data: { user } } = await getCurrentAuthUser()
  if (!user?.email) redirect(login)

  try {
    const account = await readCoreAccount()
    const selected = form.get("business")
    const business = account.businesses.find(item => item.id === selected && item.role === "admin")
    if (!business) throw new Error("El negocio no está autorizado")
    await linkCoreOnboarding(prisma, { ...user, email: user.email }, await readCoreBusiness(business.id))
  } catch {
    redirect(`${route}?result=unavailable`)
  }

  redirect((await resolveEntryDestination(user.id)).path)
}

export default async function ConnectKodaPage({
  searchParams,
}: { searchParams: Promise<{ result?: string }> }) {
  if (!process.env.KODA_CORE_URL || config.isInviteOnly) redirect("/signup")
  const { data: { user } } = await getCurrentAuthUser()
  if (!user?.email) redirect(login)

  const local = await prisma.user.findUnique({
    where: { authUserId: user.id },
    select: { businessId: true, passwordSetupRequired: true },
  })
  if (local?.businessId || local?.passwordSetupRequired) redirect((await resolveEntryDestination(user.id)).path)
  if (await prisma.customerProfile.findUnique({ where: { authUserId: user.id }, select: { id: true } })) {
    redirect("/dashboard/my-cards")
  }

  const [account, params] = await Promise.all([readCoreAccount().catch(() => null), searchParams])
  const businesses = account?.businesses.filter(business => business.role === "admin") ?? []

  return (
    <main className="landing forced-light grid min-h-screen place-items-center bg-background p-6">
      <section className="w-full max-w-md space-y-5">
        <h1 className="text-2xl font-bold">Conecta tu negocio a Fidelity</h1>
        {params.result === "unavailable" || !account ? (
          <p role="alert">No pudimos verificar o conectar el negocio. Inténtalo de nuevo o contacta a soporte.</p>
        ) : businesses.length === 0 ? (
          <p>Esta cuenta no tiene un negocio que puedas administrar en Koda.</p>
        ) : (
          <p>Usaremos el perfil del negocio que ya tienes en Koda. Después configurarás tu tarjeta de lealtad.</p>
        )}
        {businesses.length > 0 && (
          <form action={continueWithBusiness} className="space-y-3">
            {businesses.map(business => (
              <Button className="min-h-11 w-full justify-start" variant="outline" key={business.id}
                name="business" value={business.id} type="submit">
                Continuar con {business.name}
              </Button>
            ))}
          </form>
        )}
        <Link href={local ? "/onboarding" : "/signup"} className="inline-flex min-h-11 items-center underline">
          Volver al registro
        </Link>
      </section>
    </main>
  )
}
