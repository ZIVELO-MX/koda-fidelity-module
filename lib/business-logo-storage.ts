import { randomUUID } from "node:crypto"
import sharp from "sharp"
import { ValidationError } from "@/lib/api-utils"
import { createAdminClient } from "@/lib/supabase-admin"
import { isAmplifyDeployment } from "@/lib/config"
import { removeAmplifyObject, uploadAmplifyObject } from "@/lib/amplify-storage"
import { siteConfig } from "@/lib/site-config"

export const BUSINESS_LOGO_BUCKET = "business-logos"
const MAX_BYTES = 2 * 1024 * 1024
const MAX_BASE64_LENGTH = 4 * Math.ceil(MAX_BYTES / 3)
const dataUrlPrefix = /^data:image\/(png|jpeg|webp);base64,/i

export async function normalizeBusinessLogo(value: unknown): Promise<Buffer> {
  const message = "El logo debe ser PNG, JPG o WEBP y pesar hasta 2 MB"
  if (typeof value !== "string" || value.length > MAX_BASE64_LENGTH + 32) {
    throw new ValidationError(message)
  }
  const prefix = value.match(dataUrlPrefix)
  if (!prefix) throw new ValidationError(message)
  const encoded = value.slice(prefix[0].length)
  const bytes = Buffer.from(encoded, "base64")
  if (!bytes.length || bytes.length > MAX_BYTES || bytes.toString("base64") !== encoded) {
    throw new ValidationError(message)
  }

  try {
    const logo = sharp(bytes, { limitInputPixels: 16_000_000 })
    const { format } = await logo.metadata()
    if (format !== prefix[1].toLowerCase()) throw new ValidationError(message)
    // PNG conserva la transparencia y admite el mismo logo en web y en PDF.
    return await logo.rotate().resize(512, 512, { fit: "inside", withoutEnlargement: true }).png().toBuffer()
  } catch {
    throw new ValidationError(message)
  }
}

export async function uploadBusinessLogo(businessId: string, image: Buffer) {
  const path = `${businessId}/${randomUUID()}.png`
  if (isAmplifyDeployment) {
    await uploadAmplifyObject(BUSINESS_LOGO_BUCKET, path, image, "image/png")
    return new URL(`/logos/${path}`, siteConfig.url).href
  }
  const bucket = createAdminClient().storage.from(BUSINESS_LOGO_BUCKET)
  const { error } = await bucket.upload(path, image, { contentType: "image/png", upsert: false })
  if (error) throw error
  return bucket.getPublicUrl(path).data.publicUrl
}

export async function removeStoredBusinessLogo(businessId: string, logoUrl: string | null | undefined, requestId: string) {
  if (isAmplifyDeployment) {
    const prefix = new URL(`/logos/${businessId}/`, siteConfig.url).href
    if (!logoUrl?.startsWith(prefix)) return
    const file = logoUrl.slice(prefix.length)
    if (!/^[0-9a-f-]{36}\.png$/i.test(file)) return
    try {
      await removeAmplifyObject(BUSINESS_LOGO_BUCKET, `${businessId}/${file}`)
    } catch {
      console.error("No se pudo limpiar el logo anterior", { requestId })
    }
    return
  }
  if (!logoUrl?.includes(`/object/public/${BUSINESS_LOGO_BUCKET}/`)) return
  try {
    const bucket = createAdminClient().storage.from(BUSINESS_LOGO_BUCKET)
    const prefix = bucket.getPublicUrl(`${businessId}/`).data.publicUrl
    if (!logoUrl.startsWith(prefix)) return
    const file = logoUrl.slice(prefix.length)
    if (!/^[0-9a-f-]{36}\.png$/i.test(file)) return
    const { error } = await bucket.remove([`${businessId}/${file}`])
    if (error) throw error
  } catch {
    console.error("No se pudo limpiar el logo anterior", { requestId })
  }
}
