import { createHash, randomBytes } from "node:crypto"
import { Prisma, type PrismaClient } from "@prisma/client"
import { CODIGO_TARJETA_PROPIA } from "@/lib/alta-estados"
import { assertBusinessWritable } from "@/lib/account-lifecycle"
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/api-utils"
import { normalizeEmail } from "@/lib/auth-security"

const VIGENCIA_MS = 15 * 60_000
const CODIGO_INVALIDO = "Este código ya no sirve. Pide otro al negocio."
const YA_TIENE_TARJETA = "Tu cuenta ya tiene esta tarjeta. Pide ayuda al negocio."

const hash = (token: string) => createHash("sha256").update(token).digest("hex")

/** Crea el código de un solo uso de un cliente y reemplaza el anterior. */
export async function createCustomerClaim(db: PrismaClient, input: { customerId: string; businessId: string }) {
  const customer = await db.customer.findFirst({
    where: { id: input.customerId, isActive: true, card: { businessId: input.businessId } },
    select: { id: true },
  })
  if (!customer) throw new NotFoundError("Cliente no encontrado")
  const token = randomBytes(32).toString("base64url")
  const data = { tokenHash: hash(token), expiresAt: new Date(Date.now() + VIGENCIA_MS) }
  await db.customerClaim.upsert({
    where: { customerId: customer.id },
    create: { customerId: customer.id, ...data },
    update: { ...data, createdAt: new Date() },
  })
  return { token, expiresAt: data.expiresAt }
}

/** Vincula la membresía a la cuenta que presenta el código y lo consume. */
export async function redeemCustomerClaim(db: PrismaClient, token: string, user: { id: string; email: string; name?: string | null }) {
  const tokenHash = hash(token)
  const email = normalizeEmail(user.email)
  try {
    return await db.$transaction(async tx => {
      const claim = await tx.customerClaim.findUnique({
        where: { tokenHash },
        select: { expiresAt: true, customer: { select: { id: true, name: true, cardId: true, card: { select: { businessId: true } } } } },
      })
      if (!claim || claim.expiresAt <= new Date()) throw new NotFoundError(CODIGO_INVALIDO)
      const { customer } = claim
      const { businessId } = customer.card
      await assertBusinessWritable(tx, businessId)
      const member = await tx.user.findUnique({ where: { authUserId: user.id }, select: { businessId: true } })
      if (member?.businessId === businessId) {
        throw new ForbiddenError("Esta tarjeta es de tu negocio: no puedes vincularla a tu cuenta.", CODIGO_TARJETA_PROPIA)
      }

      // Comparte el candado de inscripción para evitar membresías duplicadas.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`join:${customer.cardId}:${email}`}))`
      // Quien borra el código lo usa: una segunda petición ya no lo encuentra.
      const used = await tx.customerClaim.deleteMany({ where: { tokenHash, expiresAt: { gt: new Date() } } })
      if (used.count !== 1) throw new NotFoundError(CODIGO_INVALIDO)

      const profile = await tx.customerProfile.upsert({
        where: { authUserId: user.id },
        create: { authUserId: user.id, emailNormalized: email, name: user.name?.trim().slice(0, 120) || customer.name },
        update: {},
        select: { id: true },
      })
      const others = await tx.customer.findMany({
        where: {
          id: { not: customer.id }, cardId: customer.cardId,
          OR: [{ profileId: profile.id }, { email: { equals: email, mode: "insensitive" } }],
        },
        select: { email: true, profileId: true },
      })
      if (others.some(other => other.profileId === profile.id || normalizeEmail(other.email ?? "") === email)) {
        throw new ConflictError(YA_TIENE_TARJETA)
      }
      const linked = await tx.customer.updateMany({
        where: { id: customer.id, isActive: true },
        data: { profileId: profile.id, email, portalHiddenAt: null },
      })
      if (linked.count !== 1) throw new NotFoundError(CODIGO_INVALIDO)
      return { customerId: customer.id }
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictError("No pudimos vincular la tarjeta a esta cuenta. Pide ayuda al negocio.")
    }
    throw error
  }
}
