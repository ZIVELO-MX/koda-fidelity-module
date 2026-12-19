import { withCurrentCycleMilestoneClaims } from "@/lib/milestone-cycle"
import { motivoOperacion } from "@/lib/operacion-de-tarjeta"
import { CODIGO_TARJETA_PROPIA, mensajeDeAlta, motivoNoDisponible } from "@/lib/alta-estados"
import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { ConflictError, cuerpoJson, ForbiddenError, getBusinessFromSession, handleApiError, NotFoundError, requestIdFrom, UnauthorizedError, ValidationError, withRequestId } from "@/lib/api-utils"
import { isExpired } from "@/lib/card-utils"
import { assertBusinessWritable, syncExpiredEntitlements } from "@/lib/account-lifecycle"
import { normalizeEmail } from "@/lib/auth-security"
import { hasUsableCustomerEmail } from "@/lib/customer-session"
import { isAmplifyDemo } from "@/lib/config"

/**
 * @openapi
 * /api/join:
 *   post:
 *     tags:
 *       - Membership
 *     summary: Join a loyalty card
 *     description: Registers a customer for a loyalty card using the authenticated user's email. Confirmation is required only when enabled.
 *     security: [{ cookieAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - name
 *               - email
 *               - cardId
 *             properties:
 *               name:
 *                 type: string
 *                 description: Customer name
 *               email:
 *                 type: string
 *                 format: email
 *                 description: Customer email
 *               cardId:
 *                 type: string
 *                 description: Loyalty card ID
 *     responses:
 *       200:
 *         description: Existing or created customer for the session email
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 customerId:
 *                   type: string
 *                   description: Only present when existing is false (new customer)
 *                 existing:
 *                   type: boolean
 *                   description: true when already registered (customerId omitted), false when newly created
 *       400:
 *         description: Validation error
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       401:
 *         description: An authenticated session with an eligible email is required
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       403:
 *         description: The body email does not match the session email, or the session belongs to the card's business (code KF-JOIN-OWN-CARD)
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: Card not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *   get:
 *     tags:
 *       - Membership
 *     summary: Find customer by ID or email
 *     description: |
 *       Finds a customer by ID or email.
 *       - ?id=xxx requires an authenticated business session
 *       - ?email=xxx requires the matching authenticated customer and returns all cards for that email
 *       - ?email=xxx&cardId=xxx also filters by card
 *     parameters:
 *       - in: query
 *         name: id
 *         required: false
 *         schema:
 *           type: string
 *         description: Customer ID
 *       - in: query
 *         name: email
 *         required: false
 *         schema:
 *           type: string
 *           format: email
 *         description: Customer email (requires authentication)
 *       - in: query
 *         name: cardId
 *         required: false
 *         schema:
 *           type: string
 *         description: Card ID (optional filter used with email)
 *     responses:
 *       200:
 *         description: Found customer or customers
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 customer:
 *                   $ref: '#/components/schemas/Customer'
 *                 customers:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/Customer'
 *       400:
 *         description: Missing parameters
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       401:
 *         description: Unauthorized for email lookup
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: Customer not found
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */

const customerInclude = {
  card: {
    select: {
      id: true,
      name: true,
      stampsRequired: true,
      reward: true,
      brandColor: true,
      textColor: true,
      iconName: true,
      stampIconName: true,
      isActive: true,
      status: true,
      selectedThemeId: true,
      effectiveThemeId: true,
      effectiveFinishCode: true,
      effectiveTheme: { select: { code: true } },
      expiresAt: true,
      business: { select: { name: true, brandColor: true, logoUrl: true, iconName: true, website: true, instagram: true } },
      milestoneRewards: { select: { stampNumber: true, iconName: true, label: true } },
    },
  },
  milestoneClaims: {
    select: {
      id: true,
      label: true,
      iconName: true,
      stampNumberSnapshot: true,
      createdAt: true,
      milestone: { select: { stampNumber: true, iconName: true } },
    },
    orderBy: { createdAt: "desc" },
  },
  stampsLog: {
    where: { type: "redeem" },
    select: { createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 1,
  },
  // El escáner muestra la meta del ciclo en curso, con la que canjea el motor.
  currentCycle: { select: { balance: true, configuration: { select: { stampsRequired: true, reward: true } } } },
} as const

// La meta, el saldo y la recompensa que valen para el cliente son los del ciclo
// en curso, con los que canjea el motor. Las pantallas del cliente y el escáner
// leen los de `card`: si la meta cambió a mitad del ciclo, se veía «9/8» o se
// ofrecía canjear algo que el servidor rechaza.
function conMetaDelCiclo<T extends {
  stamps: number
  card: { stampsRequired: number; reward: string }
  currentCycle?: { balance: number; configuration: { stampsRequired: number; reward: string } } | null
}>(customer: T): T {
  const ciclo = customer.currentCycle
  if (!ciclo) return customer
  return { ...customer, stamps: ciclo.balance, card: { ...customer.card, stampsRequired: ciclo.configuration.stampsRequired, reward: ciclo.configuration.reward } }
}

// Auth guarda el correo en minúsculas y el teclado del celular suele escribir
// «Ana@…». Comparar tal cual no encontraba al cliente al volver a la página, y
// la página lo daba de alta otra vez.
// ponytail: `insensitive` no usa el índice de email; si la tabla crece, pasar a
// minúsculas los correos existentes y volver a igualdad exacta.
const mismoCorreo = (email: string) => ({ equals: email, mode: "insensitive" as const })
// Prisma puede resolver `insensitive` con ILIKE, donde `_` y `%` son comodines
// («ana_l@» encontraría «anaxl@»). Se confirma la igualdad exacta aquí.
const delCorreo = (correo: string) => (customer: { email: string | null }) => normalizeEmail(customer.email ?? "") === correo

export async function POST(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const body = await cuerpoJson(request)
    const { name, email, cardId } = body

    if (!name || typeof name !== "string" || !name.trim()) {
      throw new ValidationError("Escribe tu nombre")
    }
    // Como en el resto de la app: sin tope, el negocio recibía nombres de megabytes en su lista y su CSV.
    if (name.trim().length > 120) throw new ValidationError("El nombre puede tener hasta 120 caracteres")
    if (!email || typeof email !== "string" || !email.includes("@")) {
      throw new ValidationError("Escribe un correo electrónico válido")
    }
    if (!cardId || typeof cardId !== "string") {
      throw new ValidationError("Identificador de tarjeta inválido")
    }

    const { data: { user }, error: authError } = await getCurrentAuthUser()
    if (authError || !hasUsableCustomerEmail(user)) throw new UnauthorizedError()

    const correo = normalizeEmail(email)
    if (normalizeEmail(user.email) !== correo) {
      throw new ForbiddenError("Inicia sesión con el correo que usaste para el alta")
    }

    const initialCard = await prisma.loyaltyCard.findUnique({ where: { id: cardId } })
    if (!initialCard) {
      throw new NotFoundError("Tarjeta no encontrada")
    }
    // AUD-09: una cuenta de negocio puede inscribirse en tarjetas de otros negocios, nunca en las del suyo
    // (antes el dueño que abría su QR quedaba como cliente e inflaba «Clientes nuevos»).
    const member = await prisma.user.findUnique({ where: { authUserId: user.id }, select: { businessId: true } })
    if (member?.businessId && member.businessId === initialCard.businessId) {
      throw new ForbiddenError("Esta tarjeta es de tu negocio: no puedes darte de alta como cliente.", CODIGO_TARJETA_PROPIA)
    }
    await syncExpiredEntitlements(prisma, initialCard.businessId)
    const card = await prisma.loyaltyCard.findUnique({ where: { id: cardId } })
    if (!card) throw new NotFoundError("Tarjeta no encontrada")
    await assertBusinessWritable(prisma, card.businessId)

    if (card.status === "DRAFT") throw new NotFoundError("Tarjeta no encontrada")
    const motivo = motivoNoDisponible(card)
    if (motivo) throw new ValidationError(mensajeDeAlta(motivo).titulo)

    const resultado = await prisma.$transaction(async (tx) => {
      // No hay índice único en (cardId, email): dos altas a la vez (doble toque,
      // el efecto de la página que corre dos veces) veían las dos que no había
      // nadie y creaban dos clientes, con los sellos repartidos entre ambos.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`join:${cardId}:${correo}`}))`
      const profile = isAmplifyDemo() ? await tx.customerProfile.upsert({
        where: { authUserId: user.id },
        create: { authUserId: user.id, emailNormalized: correo, name: name.trim() },
        update: {},
        select: { id: true },
      }) : null
      const candidatos = await tx.customer.findMany({
        where: profile ? { profileId: profile.id, cardId } : { email: mismoCorreo(correo), cardId },
        select: { id: true, email: true, isActive: true },
      })
      const previo = candidatos.find(delCorreo(correo))
      if (previo?.isActive === false) {
        await tx.customer.update({ where: { id: previo.id }, data: { isActive: true } })
        return { customerId: previo.id, existing: false }
      }
      if (previo) return { existing: true }

      const created = await tx.customer.create({ data: { name: name.trim(), email: correo, cardId, ...(profile && { profileId: profile.id }) } })
      await tx.stampLog.create({ data: { businessId: card.businessId, cardId: card.id, customerId: created.id, type: "customer_joined" } })
      return { customerId: created.id, existing: false }
    })

    return withRequestId(NextResponse.json(resultado), requestId)
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}

export async function GET(request: NextRequest) {
  const requestId = requestIdFrom(request)
  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get("id")
    const email = searchParams.get("email")
    const cardId = searchParams.get("cardId")

    if (id) {
      const { business } = await getBusinessFromSession()

      const customer = await prisma.customer.findUnique({
        where: { id },
        include: customerInclude,
      })
      if (!customer) throw new NotFoundError("Cliente no encontrado")

      const card = await prisma.loyaltyCard.findUnique({
        where: { id: customer.cardId },
        select: { businessId: true },
      })
      if (!card || card.businessId !== business.id) {
        throw new NotFoundError("Cliente no encontrado")
      }

      const unavailable = customer.isActive === false
        ? "Este cliente está dado de baja."
        : motivoOperacion(customer.card)
      if (unavailable) throw new ConflictError(unavailable)

      return withRequestId(NextResponse.json({ customer: withCurrentCycleMilestoneClaims(conMetaDelCiclo(customer)) }), requestId)
    }

    if (email) {
      const { data: { user }, error: authError } = await getCurrentAuthUser()
      if (authError || !hasUsableCustomerEmail(user) || normalizeEmail(user.email) !== normalizeEmail(email)) {
        throw new UnauthorizedError()
      }

      const correo = normalizeEmail(email)
      const where: Record<string, unknown> = isAmplifyDemo() ? { profile: { authUserId: user.id } } : { email: mismoCorreo(correo) }
      // En /join una baja no es un registro listo: su QR ya no se sella. Sin
      // `cardId` (my-cards) se omiten las vencidas que el titular ocultó.
      if (cardId) Object.assign(where, { cardId, isActive: true })

      const customers = (await prisma.customer.findMany({
        where,
        include: customerInclude,
        orderBy: { createdAt: "desc" },
      })).filter(delCorreo(correo)).filter(customer =>
        Boolean(cardId) || !customer.portalHiddenAt || !isExpired(customer.card.expiresAt),
      )

      return withRequestId(NextResponse.json({
        customers: customers.map((customer) => withCurrentCycleMilestoneClaims(conMetaDelCiclo(customer))),
      }), requestId)
    }

    throw new ValidationError("Indica el identificador o el correo para la consulta")
  } catch (error) {
    return withRequestId(handleApiError(error, requestId), requestId)
  }
}
