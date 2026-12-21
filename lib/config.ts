/** El entorno `production` de Amplify es la demo estable: el alta no pide confirmar el correo. */
export function isAmplifyDemo() {
  return process.env.AMPLIFY_ENVIRONMENT_NAME === "production"
}

export function isOnboardingSelfActivationEnabled() {
  return process.env.FID_REQUIRE_MANUAL_ACTIVATION !== "true"
}

export function isEmailConfirmationRequired() {
  return !isAmplifyDemo()
}

export const config = {
  get isInviteOnly() {
    return process.env.INVITE_ONLY === "true"
  },
}
