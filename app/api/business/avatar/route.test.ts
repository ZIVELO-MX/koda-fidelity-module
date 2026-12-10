// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { NextRequest } from "next/server"
import sharp from "sharp"

const { upload } = vi.hoisted(() => ({ upload: vi.fn() }))
vi.mock("@/lib/prisma", () => ({ prisma: {} }))
vi.mock("@/lib/supabase-admin", () => ({ createAdminClient: () => ({ storage: { from: () => ({ upload }) } }) }))
vi.mock("@/lib/api-utils", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api-utils")>("@/lib/api-utils")),
  requireWritableBusinessPrincipal: vi.fn().mockResolvedValue({ business: { id: "business-1" }, user: { role: "admin" } }),
}))
vi.mock("@/lib/account-lifecycle", () => ({ registerBusinessAvatar: vi.fn().mockResolvedValue({ id: "asset-1", storagePath: "x" }) }))
vi.mock("@/lib/private-avatar", () => ({ signPrivateAvatarPathWithClient: vi.fn().mockResolvedValue("https://signed/avatar") }))

import { POST } from "./route"

const subir = (archivo: File) => {
  const datos = new FormData()
  datos.set("file", archivo)
  return POST(new Request("http://localhost/api/business/avatar", { method: "POST", body: datos }) as NextRequest)
}

// Se guardaba el archivo tal cual y con el tipo que declaraba el cliente: un SVG
// con <script> quedaba servido como imagen desde el almacenamiento.
describe("POST /api/business/avatar", () => {
  beforeEach(() => upload.mockReset().mockResolvedValue({ error: null }))

  it("rechaza un SVG", async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    const response = await subir(new File([svg], "logo.svg", { type: "image/svg+xml" }))
    expect(response.status).toBe(400)
    expect(upload).not.toHaveBeenCalled()
  })

  it("rechaza un archivo que dice ser PNG y no lo es", async () => {
    const response = await subir(new File(["<html><script>alert(1)</script>"], "logo.png", { type: "image/png" }))
    expect(response.status).toBe(400)
    expect(upload).not.toHaveBeenCalled()
  })

  it("guarda la imagen vuelta a codificar como WEBP", async () => {
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#ff0000" } }).png().toBuffer()
    const response = await subir(new File([new Uint8Array(png)], "logo.png", { type: "image/png" }))
    expect(response.status).toBe(201)
    const [ruta, bytes, opciones] = upload.mock.calls[0]
    expect(ruta).toMatch(/^business\/business-1\/[0-9a-f-]{36}\.webp$/)
    expect(opciones).toMatchObject({ contentType: "image/webp" })
    expect((await sharp(bytes).metadata()).format).toBe("webp")
  })
})
