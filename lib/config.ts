/** El entorno `production` de Amplify es la demo estable: alta sin confirmar correo y mes Pro con vencimiento automático. */
export function isAmplifyDemo() {
  return process.env.AMPLIFY_ENVIRONMENT_NAME === "production"
}

export function isOnboardingSelfActivationEnabled() {
  return process.env.FID_REQUIRE_MANUAL_ACTIVATION !== "true"
}

export function isAutomaticProExpiryEnabled() {
  return isAmplifyDemo()
}

export function isEmailConfirmationRequired() {
  return !isAmplifyDemo()
}

export const config = {
  get isInviteOnly() {
    return process.env.INVITE_ONLY === "true"
  },
}
