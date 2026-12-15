import { PrismaClient } from "@prisma/client"
import { createAdminClient } from "../lib/supabase-admin"
import { isLoopbackUrl, localDemoAccounts, localDemoBusinessId, localDemoPassword } from "../lib/local-demo-accounts"
import { ensureSeedAuthUser } from "../prisma/seed-auth"
import { cuentasDeEstadisticas, prepararEstadisticasLocales } from "./estadisticas-local"

const prisma = new PrismaClient()

async function main() {
  for (const name of ["DATABASE_URL", "DIRECT_URL", "NEXT_PUBLIC_SUPABASE_URL"] as const) {
    if (!isLoopbackUrl(process.env[name])) {
      throw new Error(`El fixture local rechaza ${name} fuera de loopback`)
    }
  }

  const supabase = createAdminClient()
  const [operator, seller, customer] = localDemoAccounts
  const operatorAuthId = await ensureSeedAuthUser(supabase.auth.admin, operator, localDemoPassword)
  const sellerAuthId = await ensureSeedAuthUser(supabase.auth.admin, seller, localDemoPassword)
  const customerAuthId = await ensureSeedAuthUser(supabase.auth.admin, customer, localDemoPassword)
  const businessId = localDemoBusinessId
  const cardId = "card-local-fidelity"

  await prisma.$transaction(async tx => {
    await tx.business.upsert({
      where: { id: businessId },
      create: { id: businessId, name: "Koda Local", email: operator.email },
      update: {},
    })
    for (const { account, authUserId } of [
      { account: operator, authUserId: operatorAuthId },
      { account: seller, authUserId: sellerAuthId },
    ]) {
      await tx.user.upsert({
        where: { authUserId },
        create: { authUserId, email: account.email, name: account.name, role: account.id, businessId, passwordSetupRequired: false },
        update: { role: account.id, businessId, passwordSetupRequired: false },
      })
    }
    await tx.loyaltyCard.upsert({
      where: { id: cardId },
      create: { id: cardId, businessId, name: "Café local", reward: "Café gratis", stampsRequired: 2 },
      update: {},
    })
    const profile = await tx.customerProfile.upsert({
      where: { emailNormalized: customer.email },
      create: { authUserId: customerAuthId, emailNormalized: customer.email, name: customer.name },
      update: { authUserId: customerAuthId },
    })
    await tx.customer.upsert({
      where: { cardId_profileId: { cardId, profileId: profile.id } },
      create: { cardId, profileId: profile.id, name: customer.name, email: customer.email },
      update: {},
    })
  })

  const { data: buckets, error } = await supabase.storage.listBuckets()
  if (error) throw error
  for (const [name, isPublic] of [["avatars", false], ["pass-images", true], ["business-logos", true]] as const) {
    if (buckets.some(bucket => bucket.name === name && bucket.public === isPublic)) continue
    const result = buckets.some(bucket => bucket.name === name)
      ? await supabase.storage.updateBucket(name, { public: isPublic })
      : await supabase.storage.createBucket(name, { public: isPublic })
    if (result.error) throw result.error
  }

  await prepararEstadisticasLocales(prisma, supabase.auth.admin)

  console.log(`Operador: ${operator.email} · Tarjeta: /join/${cardId}`)
  console.log(`Estadísticas: ${cuentasDeEstadisticas.conDatos.email} · Sin actividad: ${cuentasDeEstadisticas.vacio.email} · Cerca del premio: ${cuentasDeEstadisticas.premio.email}`)
}

main()
  .catch(error => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
