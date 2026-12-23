import { z } from "zod"

export const onboardingDraftSchema = z.object({
  draftVersion: z.number().int().min(0),
  business: z.object({ ownerName: z.string().trim().min(1).max(120).optional(), name: z.string().trim().min(1).max(120).optional(), categoryId: z.string().trim().min(1).optional(), iconName: z.string().regex(/^(?:[a-z0-9-]{1,48})?$/).optional(), hasUploadedLogo: z.literal(true).optional(), logo: z.string().max(400_000).regex(/^(?:data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2})?$/).optional() }).optional(),
  card: z.object({ name: z.string().trim().min(1).max(120).optional(), reward: z.string().trim().min(1).max(240).optional(), stampsRequired: z.number().int().min(1).max(100).optional(), brandColor: z.string().regex(/^#[0-9a-f]{6}$/i).optional(), themeId: z.string().trim().min(1).nullable().optional(), finishCode: z.string().trim().min(1).nullable().optional(), textColor: z.enum(["AUTO", "DARK", "LIGHT"]).optional(), iconName: z.string().nullable().optional(), stampIconName: z.string().nullable().optional() }).optional(),
  acquisitionSource: z.enum(["KODA_POS", "REFERRAL", "SOCIAL", "SEARCH", "EVENT", "SALES_TEAM", "OTHER"]).nullable().optional(),
  selectedBillingInterval: z.enum(["MONTHLY", "ANNUAL"]).nullable().optional(),
})

export const advanceSchema = z.object({
  action: z.enum(["complete_intro", "skip_intro", "complete_business", "complete_card", "complete_card_ready", "complete_acquisition", "skip_acquisition", "select_billing_interval", "open_paywall", "activate_demo_pro", "activate_onboarding_lite", "activate_onboarding_pro"]),
  draftVersion: z.number().int().min(0),
  billingInterval: z.enum(["MONTHLY", "ANNUAL"]).optional(),
})

export const manualSubscriptionSchema = z.object({
  businessId: z.string().min(1),
  action: z.enum(["activate", "renew", "set_plan", "cancel", "past_due"]),
  plan: z.enum(["LITE", "PRO"]).optional(),
  billingInterval: z.enum(["MONTHLY", "ANNUAL"]).optional(),
  amountMinor: z.number().int().nonnegative().optional(),
  externalReference: z.string().trim().max(200).optional(),
  periodStart: z.coerce.date().optional(),
  periodEnd: z.coerce.date().optional(),
  proTrialEndsAt: z.coerce.date().nullable().optional(),
  // La activación es manual en esta versión. Este campo permite al operador
  // conceder o retirar Pro explícitamente al cambiar el plan.
  proAccessGranted: z.boolean().optional(),
})
