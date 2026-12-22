import { readFileSync, existsSync } from "node:fs"
import { loadEnvFile } from "node:process"
import { localDemoBusinessId, localDemoProfiles } from "../lib/local-demo-profiles"

const cards = [
  { id: "demo-cafe", name: "Club Café", reward: "Café gratis", brandColor: "#9a3412", iconName: "coffee", stampsRequired: 1 },
  { id: "demo-pan", name: "Pan de la casa", reward: "Pan artesanal", brandColor: "#166534", selectedFinishCode: "gradiente", stampsRequired: 5 },
  { id: "demo-postres", name: "Pasaporte dulce", reward: "Postre de temporada", brandColor: "#9d174d", selectedFinishCode: "foil", stampsRequired: 8 },
  { id: "demo-reserva", name: "Reserva especial", reward: "Bebida de la casa", brandColor: "#3730a3", selectedFinishCode: "vidrio", stampsRequired: 10 },
]

async function main() {
  if (existsSync(".env.development.local")) loadEnvFile(".env.development.local")

  const state = JSON.parse(readFileSync("amplify.local.json", "utf8"))
  const backend = new URL(state.local.endpoint)
  if (!["localhost", "127.0.0.1", "[::1]"].includes(backend.hostname) || backend.protocol !== "http:") {
    throw new Error("La demo requiere un backend de Amplify local.")
  }
  process.env.AMPLIFY_BACKEND_URL = backend.origin
  const { prisma } = await import("../lib/prisma")
  const { activateManualSubscription } = await import("../lib/account-lifecycle")
  // Las identidades viven en Koda Core: aquí solo se usan sus subjects. El
  // lanzador indica el archivo que escribió Core, o el del simulador sin Core.
  const subjectsFile = process.env.KODA_DEMO_SUBJECTS_FILE ?? "local/koda-core-mock/demo-subjects.json"
  const subjects: Record<string, string> = JSON.parse(readFileSync(subjectsFile, "utf8"))
  function ensureIdentity(profile: { email: string }) {
    const subject = subjects[profile.email]
    if (!subject) throw new Error(`${subjectsFile} no tiene el subject de ${profile.email}.`)
    return subject
  }

  try {
    const adminId = ensureIdentity(localDemoProfiles.admin)
    const sellerId = ensureIdentity(localDemoProfiles.sellador)
    const customerId = ensureIdentity(localDemoProfiles.customer)
    const altaId = ensureIdentity(localDemoProfiles.alta)
    await prisma.$transaction(async tx => {
      const [previous, current] = await Promise.all([
        tx.business.findUnique({ where: { id: "fidelity-local-demo" }, select: { id: true } }),
        tx.business.findUnique({ where: { id: localDemoBusinessId }, select: { id: true } }),
      ])
      if (previous && current) throw new Error("Ya existen ambos IDs del negocio demo. Concilia los datos locales antes de sembrar.")
      if (previous) await tx.business.update({ where: { id: previous.id }, data: { id: localDemoBusinessId } })
      await tx.business.upsert({
        where: { id: localDemoBusinessId },
        create: { id: localDemoBusinessId, name: "Café Hola Koda", email: localDemoProfiles.admin.email, brandColor: "#ff6b35", iconName: "coffee" },
        update: { name: "Café Hola Koda", brandColor: "#ff6b35", iconName: "coffee" },
      })

      for (const [role, authUserId] of [["admin", adminId], ["sellador", sellerId]] as const) {
        await tx.user.upsert({
          where: { email: localDemoProfiles[role].email },
          create: { authUserId, ...localDemoProfiles[role], role, businessId: localDemoBusinessId, passwordSetupRequired: false },
          update: { authUserId },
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
        where: { emailNormalized: localDemoProfiles.customer.email },
        create: { authUserId: customerId, emailNormalized: localDemoProfiles.customer.email, name: localDemoProfiles.customer.name },
        update: { authUserId: customerId },
      })

      await tx.customer.upsert({
        where: { cardId_profileId: { cardId: cards[0].id, profileId: customer.id } },
        create: { cardId: cards[0].id, profileId: customer.id, name: customer.name, email: localDemoProfiles.customer.email },
        update: {},
      })
    })
    const { resetLocalOnboardingAccount } = await import("../lib/local-onboarding-account")
    await resetLocalOnboardingAccount(prisma, altaId)
    console.log("Demo preparada con cinco perfiles y cuatro tarjetas.")
  } finally {
    await prisma.$disconnect()
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
