import { afterEach, describe, expect, it, vi } from "vitest"
import { config, isAmplifyDemo, isAutomaticProExpiryEnabled, isEmailConfirmationRequired, isOnboardingSelfActivationEnabled } from "../config"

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
  it("production es la demo: alta sin confirmar correo y Pro que vence solo", () => {
    vi.stubEnv("AMPLIFY_ENVIRONMENT_NAME", "production")
    expect([isAmplifyDemo(), isEmailConfirmationRequired(), isAutomaticProExpiryEnabled()]).toEqual([true, false, true])
  })

  it.each([undefined, "staging", "dev"])("%j pide confirmar el correo y no vence el Pro", (value) => {
    vi.stubEnv("AMPLIFY_ENVIRONMENT_NAME", value)
    expect([isAmplifyDemo(), isEmailConfirmationRequired(), isAutomaticProExpiryEnabled()]).toEqual([false, true, false])
  })
})

describe("FID_REQUIRE_MANUAL_ACTIVATION", () => {
  it.each([[undefined, true], ["false", true], ["true", false]])("con %j el alta se activa sola: %s", (value, expected) => {
    vi.stubEnv("FID_REQUIRE_MANUAL_ACTIVATION", value)
    expect(isOnboardingSelfActivationEnabled()).toBe(expected)
  })
})
