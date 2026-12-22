import { qrOrigin } from "@/lib/qr-navigation"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getCurrentAuthUser } from "@/lib/current-auth-user"
import { allowedQrLogo } from "@/lib/allowed-qr-logo"
import { siteConfig } from "@/lib/site-config"
import { CardQRClient } from "./card-qr-client"

export default async function CardQRPage({
  params,
  searchParams,
}: {
  params: Promise<{ cardId: string }>
  searchParams: Promise<{ from?: string | string[] }>
}) {
  const [{ cardId }, { from }] = await Promise.all([params, searchParams])

  const { data: { user } } = await getCurrentAuthUser()
  if (!user?.email) redirect("/login")

  const business = await prisma.business.findFirst({
    where: { users: { some: { authUserId: user.id } } },
    select: { id: true, name: true, logoUrl: true, iconName: true },
  })
  if (!business) redirect("/login")

  const card = await prisma.loyaltyCard.findUnique({
    where: { id: cardId },
    select: {
      id: true,
      businessId: true,
      isActive: true,
      name: true,
      brandColor: true,
    },
  })

  // Redirect if card doesn't exist, is archived, or belongs to another business
  if (!card || !card.isActive || card.businessId !== business.id) {
    redirect("/dashboard/qr-codes")
  }

  return (
    <CardQRClient key={card.id} card={card} from={qrOrigin(from)} business={{
      id: business.id,
      name: business.name,
      brandColor: card.brandColor,
      logoUrl: allowedQrLogo(business.logoUrl, business.id, siteConfig.url),
      iconName: business.iconName,
    }} />
  )
}
