import { isAmplifyDeployment } from "@/lib/config"
import { removeAmplifyObject, uploadAmplifyObject } from "@/lib/amplify-storage"
import { createAdminClient } from "@/lib/supabase-admin"

export function avatarBucket() {
  return isAmplifyDeployment ? "avatars" : process.env.SUPABASE_PRIVATE_AVATAR_BUCKET || "avatars"
}

export async function uploadAvatar(bucket: string, path: string, body: Buffer, contentType: string) {
  if (isAmplifyDeployment) return uploadAmplifyObject(bucket, path, body, contentType)
  const { error } = await createAdminClient().storage.from(bucket).upload(path, body, { contentType, upsert: false })
  if (error) throw error
}

export async function removeAvatar(bucket: string, path: string) {
  if (isAmplifyDeployment) return removeAmplifyObject(bucket, path)
  const { error } = await createAdminClient().storage.from(bucket).remove([path])
  if (error) throw error
}
