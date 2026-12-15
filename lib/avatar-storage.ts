import { removeAmplifyObject, uploadAmplifyObject } from "@/lib/amplify-storage"

export function avatarBucket() {
  return "avatars"
}

export const uploadAvatar = uploadAmplifyObject
export const removeAvatar = removeAmplifyObject
