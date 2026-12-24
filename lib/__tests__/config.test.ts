import { afterEach, describe, expect, it, vi } from "vitest"
import { config, isAmplifyDemo, isAutomaticProExpiryEnabled, isOnboardingSelfActivationEnabled } from "../config"

afterEach(() => vi.unstubAllEnvs())

describe("INVITE_ONLY", () => {
  it.each([[undefined, false], ["false", false], ["0", false], ["yes", false], ["", false], ["true", true]])(
    "con %j el registro cerrado es %s",
    (value, expected) => {
      vi.stubEnv("INVITE_ONLY", value)
      expect(config.isInviteOnly).toBe(expected)
    },
  )
})

describe("AMPLIFY_ENVIRONMENT_NAME", () => {
  it("production es la demo: el Pro vence solo", () => {
    vi.stubEnv("AMPLIFY_ENVIRONMENT_NAME", "production")
    expect([isAmplifyDemo(), isAutomaticProExpiryEnabled()]).toEqual([true, true])
  })

  it.each([undefined, "staging", "dev"])("%j no vence el Pro", (value) => {
    vi.stubEnv("AMPLIFY_ENVIRONMENT_NAME", value)
    expect([isAmplifyDemo(), isAutomaticProExpiryEnabled()]).toEqual([false, false])
  })
})

describe("FID_REQUIRE_MANUAL_ACTIVATION", () => {
  it.each([[undefined, true], ["false", true], ["true", false]])("con %j el alta se activa sola: %s", (value, expected) => {
    vi.stubEnv("FID_REQUIRE_MANUAL_ACTIVATION", value)
    expect(isOnboardingSelfActivationEnabled()).toBe(expected)
  })
})
