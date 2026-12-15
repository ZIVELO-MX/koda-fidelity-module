import type { PrismaClient } from "@prisma/client"
import { signAmplifyObject } from "@/lib/amplify-storage"
import { avatarBucket } from "@/lib/avatar-storage"

const PRIVATE_AVATAR_URL_TTL_SECONDS = 60 * 60

function isOwnedAvatarPath(path: string | null | undefined, ownerPrefix: string) {
  return Boolean(path && path.startsWith(`${ownerPrefix}/`) && !path.split("/").includes(".."))
}

export async function signPrivateAvatarPath(path: string | null | undefined, ownerPrefix: string) {
  if (!isOwnedAvatarPath(path, ownerPrefix)) return null
  return signAmplifyObject(avatarBucket(), path!, PRIVATE_AVATAR_URL_TTL_SECONDS)
}

export async function withBusinessAvatarUrl<T extends { id: string }>(db: PrismaClient, business: T) {
  const asset = await db.businessAvatarAsset.findFirst({
    where: { businessId: business.id, status: "PENDING", deletedAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { storagePath: true },
  })
  return {
    ...business,
    avatarUrl: await signPrivateAvatarPath(asset?.storagePath, `business/${business.id}`),
  }
}
