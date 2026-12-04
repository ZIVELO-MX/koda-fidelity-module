import { mensajeDeAlta, motivoNoDisponible } from "@/lib/alta-estados"
import type { Metadata } from "next"
import { prisma } from "@/lib/prisma"
import { siteConfig } from "@/lib/site-config"

export async function generateMetadata({
  params,
}: {
  params: Promise<{ cardId: string }>
}): Promise<Metadata> {
  const { cardId } = await params

  const card = await prisma.loyaltyCard.findUnique({
    where: { id: cardId },
    include: { business: true },
  }).catch(() => null)

  if (!card || card.status === "DRAFT") {
    return {
      title: "Este enlace no lleva a ninguna tarjeta",
    }
  }

  const motivo = motivoNoDisponible(card)
  if (motivo) return { title: mensajeDeAlta(motivo).titulo }

  const ogImageUrl = `/join/${cardId}/opengraph-image`
  const pageTitle = `Únete a ${card.business.name}`
  const title = `${pageTitle} - ${siteConfig.name}`
  const description = `Obtén tu tarjeta de lealtad de ${card.business.name}. ${card.stampsRequired} sellos → ${card.reward}.`

  return {
    title: pageTitle,
    description,
    openGraph: {
      title,
      description,
      url: `/join/${cardId}`,
      images: [{ url: ogImageUrl, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImageUrl],
    },
  }
}

export default function JoinLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return children
}
