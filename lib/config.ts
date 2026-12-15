import { localDemoEnabled } from "@/lib/local-demo-accounts"

export const isAmplifyDeployment = process.env.NEXT_PUBLIC_KODA_AMPLIFY === "true"

export function isAmplifyDemo() {
  return isAmplifyDeployment && process.env.AMPLIFY_ENVIRONMENT_NAME === "production"
}

export function isOnboardingDemoEnabled() {
  return isAmplifyDemo() || localDemoEnabled()
}

export function isOnboardingSelfActivationEnabled() {
  return process.env.FID_REQUIRE_MANUAL_ACTIVATION !== "true"
}

export function isDebugAuthEnabled() {
  if (isAmplifyDeployment || process.env.FID_DEBUG_AUTH !== "true") return false
  if (process.env.VERCEL_ENV === "production") return false
  if (process.env.VERCEL_ENV === "preview") return true
  if (process.env.NODE_ENV === "production") return false
  return true
}

/** Wallet issuance stays opt-in until certificates and publication are verified. */
export function isWalletEnabled() {
  return !isAmplifyDeployment && process.env.FID_WALLET_ENABLED === "true"
}

export function isAutomaticProExpiryEnabled() {
  return isOnboardingDemoEnabled() || (!isAmplifyDeployment && process.env.FID_AUTOMATIC_PRO_EXPIRY === "true")
}

export function isEmailConfirmationRequired() {
  if (isAmplifyDeployment) return !isAmplifyDemo()
  return process.env.FID_REQUIRE_EMAIL_CONFIRMATION === "true"
}

export const config = {
  get isInviteOnly() {
    return process.env.INVITE_ONLY === "true"
  },
  get isDebugAuthEnabled() { return isDebugAuthEnabled() },
  get isWalletEnabled() { return isWalletEnabled() },
  isDebugEmail(email: string) {
    return this.isDebugAuthEnabled && email.toLowerCase().endsWith("@invalid.dev")
  },
}
