import { beforeEach, describe, expect, it, vi } from "vitest"

const { getBusinessFromSession, prisma, signAmplifyObject } = vi.hoisted(() => ({
  getBusinessFromSession: vi.fn(),
  prisma: { businessAvatarAsset: { findFirst: vi.fn() } },
  signAmplifyObject: vi.fn(),
}))

vi.mock("@/lib/api-utils", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-utils")>("@/lib/api-utils")
  return { ...actual, getBusinessFromSession }
})
vi.mock("@/lib/prisma", () => ({ prisma }))
vi.mock("@/lib/amplify-storage", () => ({ signAmplifyObject, uploadAmplifyObject: vi.fn(), removeAmplifyObject: vi.fn() }))

import { GET as getBusiness } from "./business/route"

describe("avatar readback", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getBusinessFromSession.mockResolvedValue({ business: { id: "business-1", name: "Koda" }, user: { role: "admin" } })
    signAmplifyObject.mockResolvedValue("https://signed/avatar")
  })

  it("denies seller access before fetching the business avatar", async () => {
    getBusinessFromSession.mockResolvedValueOnce({ business: { id: "business-1" }, user: { role: "sellador" } })

    const response = await getBusiness(new Request("http://localhost/api/business") as never)

    expect(response.status).toBe(403)
    expect(prisma.businessAvatarAsset.findFirst).not.toHaveBeenCalled()
  })

  it("returns a fresh business avatarUrl from the latest pending asset", async () => {
    prisma.businessAvatarAsset.findFirst.mockResolvedValue({ storagePath: "business/business-1/avatar.webp" })

    const response = await getBusiness(new Request("http://localhost/api/business") as never)
    const body = await response.json()

    expect(response.headers.get("cache-control")).toBe("private, no-store")
    expect(body.business.avatarUrl).toBe("https://signed/avatar")
    expect(prisma.businessAvatarAsset.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { businessId: "business-1", status: "PENDING", deletedAt: null } }))
  })
})
