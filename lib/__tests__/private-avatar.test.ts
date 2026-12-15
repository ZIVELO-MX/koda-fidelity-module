import { beforeEach, describe, expect, it, vi } from "vitest"

const { signAmplifyObject } = vi.hoisted(() => ({ signAmplifyObject: vi.fn() }))

vi.mock("@/lib/amplify-storage", () => ({ signAmplifyObject, uploadAmplifyObject: vi.fn(), removeAmplifyObject: vi.fn() }))

import { signPrivateAvatarPath, withBusinessAvatarUrl } from "../private-avatar"

describe("private avatar URLs", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    signAmplifyObject.mockResolvedValue("https://signed/avatar")
  })

  it("returns null without signing a missing or foreign path", async () => {
    await expect(signPrivateAvatarPath(null, "business/business-1")).resolves.toBeNull()
    await expect(signPrivateAvatarPath("business/business-2/avatar.webp", "business/business-1")).resolves.toBeNull()
    await expect(signPrivateAvatarPath("business/business-1/../business-2/avatar.webp", "business/business-1")).resolves.toBeNull()
    expect(signAmplifyObject).not.toHaveBeenCalled()
  })

  it("signs only an owned path in the avatars bucket with a one-hour TTL", async () => {
    await expect(signPrivateAvatarPath("business/business-1/avatar.webp", "business/business-1")).resolves.toBe("https://signed/avatar")
    expect(signAmplifyObject).toHaveBeenCalledWith("avatars", "business/business-1/avatar.webp", 3600)
  })

  it("uses the latest pending business asset and returns null when none exists", async () => {
    const findFirst = vi.fn().mockResolvedValue({ storagePath: "business/business-1/avatar.webp" })
    const business = await withBusinessAvatarUrl({ businessAvatarAsset: { findFirst } } as never, { id: "business-1", name: "Koda" })
    expect(findFirst).toHaveBeenCalledWith({
      where: { businessId: "business-1", status: "PENDING", deletedAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { storagePath: true },
    })
    expect(business.avatarUrl).toBe("https://signed/avatar")

    const empty = await withBusinessAvatarUrl({ businessAvatarAsset: { findFirst: vi.fn().mockResolvedValue(null) } } as never, { id: "business-1" })
    expect(empty.avatarUrl).toBeNull()
  })

  it("propagates storage signing failures", async () => {
    signAmplifyObject.mockRejectedValue(new Error("storage down"))
    await expect(signPrivateAvatarPath("business/business-1/avatar.webp", "business/business-1")).rejects.toThrow("storage down")
  })
})
