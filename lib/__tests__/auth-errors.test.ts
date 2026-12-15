import { describe, it, expect } from "vitest"
import { classifyLoginError } from "../auth-errors"

describe("classifyLoginError", () => {
  it("classifies invalid credentials", () => {
    expect(classifyLoginError(Object.assign(new Error("Invalid login credentials"), { code: "invalid_credentials", status: 400 }))).toBe("invalid_credentials")
  })
  it("classifies application and provider rate limits", () => {
    expect(classifyLoginError(new Error("RATE_LIMITED"))).toBe("rate_limited")
    expect(classifyLoginError({ code: "too_many_requests", status: 429 })).toBe("rate_limited")
  })
  it("classifies missing tables and unknown errors as infrastructure", () => {
    expect(classifyLoginError(new Error("The table AuthRateLimit does not exist"))).toBe("infrastructure")
    expect(classifyLoginError(new Error("unexpected database failure"))).toBe("infrastructure")
  })
})
