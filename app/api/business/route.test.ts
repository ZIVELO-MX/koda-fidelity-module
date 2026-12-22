import { beforeEach, describe, expect, it, vi } from "vitest"
import sharp from "sharp"
import { Prisma } from "@prisma/client"

const { requireWritableBusinessPrincipal, update, upload, remove } = vi.hoisted(() => ({
  requireWritableBusinessPrincipal: vi.fn(), update: vi.fn(), upload: vi.fn(), remove: vi.fn(),
}))
vi.mock("@/lib/amplify-storage", () => ({ uploadAmplifyObject: upload, removeAmplifyObject: remove }))
vi.mock("@/lib/api-utils", async () => ({ ...(await vi.importActual<typeof import("@/lib/api-utils")>("@/lib/api-utils")), requireWritableBusinessPrincipal }))
vi.mock("@/lib/prisma", () => ({ prisma: { business: { update } } }))
vi.mock("@/lib/private-avatar", () => ({ withBusinessAvatarUrl: async (_db: unknown, business: unknown) => business }))

import { PUT } from "./route"
import { siteConfig } from "@/lib/site-config"

const publicLogo = (path: string) => new URL(`/logos/${path}`, siteConfig.url).href

const guardar = (body: unknown) => PUT({ json: async () => body, headers: new Headers() } as never)

// El color y el logo se pintan en la tarjeta pública: antes se guardaba cualquier texto.
describe("PUT /api/business", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    requireWritableBusinessPrincipal.mockResolvedValue({ business: { id: "biz1", logoUrl: null }, user: { id: "u1", role: "admin" } })
    update.mockReset().mockResolvedValue({ id: "biz1" })
    upload.mockReset().mockResolvedValue(undefined)
    remove.mockReset().mockResolvedValue(undefined)
  })

  it.each([
    ["a color that is not #rrggbb", { brandColor: "red" }],
    ["a logo that is not an image", { logoUrl: "javascript:alert(1)" }],
    ["a logo over 2 MB", { logoUrl: `data:image/png;base64,${"A".repeat(3_000_000)}` }],
    ["an SVG instead of an allowed format", { logoUrl: "data:image/svg+xml;base64,PHN2Zy8+" }],
    ["a malformed PNG", { logoUrl: "data:image/png;base64,AAAA" }],
    ["a text field that is not text", { nickname: 42 }],
  ])("rejects %s", async (_caso, body) => {
    expect((await guardar(body)).status).toBe(400)
    expect(update).not.toHaveBeenCalled()
  })

  it("converts a WebP upload to a PNG URL and removes the replaced logo", async () => {
    const oldPath = "biz1/05a111ef-6dc2-4d9d-b87a-89fd27766cc4.png"
    const oldLogo = publicLogo(oldPath)
    requireWritableBusinessPrincipal.mockResolvedValue({ business: { id: "biz1", logoUrl: oldLogo }, user: { role: "admin" } })
    const image = await sharp({ create: { width: 640, height: 320, channels: 3, background: "teal" } }).webp().toBuffer()
    const logoUrl = `data:image/webp;base64,${image.toString("base64")}`

    expect((await guardar({ brandColor: "#F97316", logoUrl })).status).toBe(200)
    const [bucket, path, buffer, contentType] = upload.mock.calls[0]
    expect([bucket, contentType]).toEqual(["business-logos", "image/png"])
    expect(await sharp(buffer).metadata()).toMatchObject({ format: "png", width: 512, height: 256 })
    expect(update).toHaveBeenCalledWith({
      where: { id: "biz1", logoUrl: oldLogo },
      data: { brandColor: "#F97316", logoUrl: publicLogo(path) },
    })
    expect(remove).toHaveBeenCalledWith("business-logos", oldPath)
  })

  it("removes a replaced logo that was saved under a previous domain", async () => {
    const oldPath = "biz1/05a111ef-6dc2-4d9d-b87a-89fd27766cc4.png"
    const logoUrl = `https://dominio-anterior.example/logos/${oldPath}`
    requireWritableBusinessPrincipal.mockResolvedValue({ business: { id: "biz1", logoUrl }, user: { role: "admin" } })
    expect((await guardar({ logoUrl: null })).status).toBe(200)
    expect(remove).toHaveBeenCalledWith("business-logos", oldPath)
  })

  it("cleans up just the new upload when another session changed the logo", async () => {
    const oldPath = "biz1/05a111ef-6dc2-4d9d-b87a-89fd27766cc4.png"
    requireWritableBusinessPrincipal.mockResolvedValue({
      business: { id: "biz1", logoUrl: publicLogo(oldPath) }, user: { role: "admin" },
    })
    const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: "teal" } }).png().toBuffer()
    update.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError("Not found", {
      code: "P2025", clientVersion: "test",
    }))

    const response = await guardar({ logoUrl: `data:image/png;base64,${image.toString("base64")}` })
    expect(response.status).toBe(409)
    expect(remove).toHaveBeenCalledExactlyOnceWith("business-logos", upload.mock.calls[0][1])
  })

  it("conserves a legacy AVIF logo when saving unrelated changes", async () => {
    const logoUrl = "data:image/avif;base64,AAAA"
    requireWritableBusinessPrincipal.mockResolvedValue({ business: { id: "biz1", logoUrl }, user: { role: "admin" } })
    expect((await guardar({ logoUrl, name: "Café" })).status).toBe(200)
    expect(update).toHaveBeenCalledWith({ where: { id: "biz1" }, data: { name: "Café" } })
    expect(upload).not.toHaveBeenCalled()
  })

  it("does not block saving when the stored color is an old invalid value", async () => {
    requireWritableBusinessPrincipal.mockResolvedValue({ business: { id: "biz1", brandColor: "orange", logoUrl: null }, user: { id: "u1", role: "admin" } })
    expect((await guardar({ brandColor: "orange", name: "Café" })).status).toBe(200)
  })

  it("still lets the logo be removed", async () => {
    const oldPath = "biz1/05a111ef-6dc2-4d9d-b87a-89fd27766cc4.png"
    const logoUrl = publicLogo(oldPath)
    requireWritableBusinessPrincipal.mockResolvedValue({ business: { id: "biz1", logoUrl }, user: { role: "admin" } })
    expect((await guardar({ logoUrl: null })).status).toBe(200)
    expect(update).toHaveBeenCalledWith({ where: { id: "biz1", logoUrl }, data: { logoUrl: null } })
    expect(remove).toHaveBeenCalledWith("business-logos", oldPath)
  })
})
