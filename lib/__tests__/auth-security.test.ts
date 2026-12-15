import { describe, expect, it } from "vitest"
import { normalizeEmail } from "@/lib/auth-security"

describe("auth security", () => {
  it("normalizes email identity", () => expect(normalizeEmail(" User@Example.COM ")).toBe("user@example.com"))
})
