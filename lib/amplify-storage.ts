import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"

let client: S3Client | undefined

function storage(bucket: string) {
  const Bucket = process.env.BUCKET_NAME
  const region = process.env.BUCKET_REGION
  if (!Bucket || !region) throw new Error("Configura la integración S3 de Amplify")
  client ??= new S3Client({ region })
  return { client, Bucket, prefix: `${bucket}/` }
}

export async function uploadAmplifyObject(bucket: string, path: string, body: Buffer, contentType: string) {
  const { client, Bucket, prefix } = storage(bucket)
  await client.send(new PutObjectCommand({
    Bucket, Key: prefix + path, Body: body, ContentType: contentType, IfNoneMatch: "*",
  }))
}

export async function removeAmplifyObject(bucket: string, path: string) {
  const { client, Bucket, prefix } = storage(bucket)
  await client.send(new DeleteObjectCommand({ Bucket, Key: prefix + path }))
}

export async function signAmplifyObject(bucket: string, path: string, expiresIn: number) {
  const { client, Bucket, prefix } = storage(bucket)
  return getSignedUrl(client, new GetObjectCommand({ Bucket, Key: prefix + path }), { expiresIn })
}

export async function readAmplifyObject(bucket: string, path: string) {
  const { client, Bucket, prefix } = storage(bucket)
  return client.send(new GetObjectCommand({ Bucket, Key: prefix + path }))
}
