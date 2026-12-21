import { readFileSync, existsSync } from "node:fs"
import { loadEnvFile } from "node:process"
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server"
import { localDemoBusinessId, localDemoProfiles } from "../lib/local-demo-profiles"

const cards = [
  { id: "demo-cafe", name: "Club Café", reward: "Café gratis", brandColor: "#9a3412", iconName: "coffee", stampsRequired: 1 },
  { id: "demo-pan", name: "Pan de la casa", reward: "Pan artesanal", brandColor: "#166534", selectedFinishCode: "gradiente", stampsRequired: 5 },
  { id: "demo-postres", name: "Pasaporte dulce", reward: "Postre de temporada", brandColor: "#9d174d", selectedFinishCode: "foil", stampsRequired: 8 },
  { id: "demo-reserva", name: "Reserva especial", reward: "Bebida de la casa", brandColor: "#3730a3", selectedFinishCode: "vidrio", stampsRequired: 10 },
]

async function main() {
  if (existsSync(".env.development.local")) loadEnvFile(".env.development.local")
  const password = process.env.FID_LOCAL_DEMO_PASSWORD
  if (!password) throw new Error("Configura FID_LOCAL_DEMO_PASSWORD en .env.development.local.")

  const state = JSON.parse(readFileSync("amplify.local.json", "utf8"))
  const backend = new URL(state.local.endpoint)
  if (!["localhost", "127.0.0.1", "[::1]"].includes(backend.hostname) || backend.protocol !== "http:") {
    throw new Error("La demo requiere un backend de Amplify local.")
  }
  process.env.AMPLIFY_BACKEND_URL = backend.origin
  const { prisma } = await import("../lib/prisma")
  const { activateManualSubscription } = await import("../lib/account-lifecycle")
  const auth = createServerAdmin({ baseUrl: new URL("/auth", backend).href })

  async function ensureIdentity(profile: { email: string; name: string }) {
    const existing = await auth.listUsers({ search: { field: "email", value: profile.email } })
    if (existing.error) throw existing.error
    let user = existing.data.users.find(candidate => candidate.email === profile.email)
    if (!user) {
      const created = await auth.createUser({ ...profile, password })
      if (created.error) throw created.error
      user = created.data.user ?? undefined
    }
    if (!user) throw new Error(`No se pudo preparar ${profile.email}.`)
    if (!user.emailVerified) {
      const verified = await auth.updateUser({ userId: user.id, data: { emailVerified: true } })
      if (verified.error) throw verified.error
    }
    return user.id
  }

  try {
    const adminId = await ensureIdentity(localDemoProfiles.admin)
    const sellerId = await ensureIdentity(localDemoProfiles.sellador)
    const customerId = await ensureIdentity(localDemoProfiles.customer)
    const onboardingId = await ensureIdentity(localDemoProfiles.alta)
    await prisma.$transaction(async tx => {
      await tx.business.upsert({
        where: { id: localDemoBusinessId },
        create: { id: localDemoBusinessId, name: "Café Demo Fidelity", email: localDemoProfiles.admin.email },
        update: {},
      })

      for (const [role, authUserId] of [["admin", adminId], ["sellador", sellerId]] as const) {
        await tx.user.upsert({
          where: { authUserId },
          create: { authUserId, ...localDemoProfiles[role], role, businessId: localDemoBusinessId, passwordSetupRequired: false },
          update: {},
        })
      }

      for (const card of cards) {
        await tx.loyaltyCard.upsert({
          where: { id: card.id },
          create: { ...card, businessId: localDemoBusinessId, effectiveFinishCode: card.selectedFinishCode },
          update: {},
        })
      }

      if (!await tx.subscription.findFirst({ where: { businessId: localDemoBusinessId, status: "ACTIVE" } })) {
        await activateManualSubscription(tx, { businessId: localDemoBusinessId, plan: "PRO", operator: "demo-local" })
      }

      const customer = await tx.customerProfile.upsert({
        where: { authUserId: customerId },
        create: { authUserId: customerId, emailNormalized: localDemoProfiles.customer.email, name: localDemoProfiles.customer.name },
        update: {},
      })

      await tx.customer.upsert({
        where: { cardId_profileId: { cardId: cards[0].id, profileId: customer.id } },
        create: { cardId: cards[0].id, profileId: customer.id, name: customer.name, email: localDemoProfiles.customer.email },
        update: {},
      })
    })
    const { resetLocalOnboardingAccount } = await import("../lib/local-onboarding-account")
    await resetLocalOnboardingAccount(prisma, onboardingId)
    console.log("Demo preparada con cuatro perfiles, incluida el alta desde cero, y cuatro tarjetas.")
  } finally {
    await prisma.$disconnect()
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
