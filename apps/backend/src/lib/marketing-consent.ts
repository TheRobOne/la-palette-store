/**
 * Marketing consent on `customer.metadata` (specs/008-customer-accounts
 * data-model.md "Customer"). Dependency-free on purpose: shared by the server
 * and the Admin widget bundle (src/admin/widgets/customer-marketing-consent.tsx).
 */
export const MARKETING_CONSENT_KEY = "marketing_consent"
export const MARKETING_CONSENT_AT_KEY = "marketing_consent_at"

export type MarketingConsent = {
  given: boolean
  /** ISO date-time of the last change; null when never set */
  at: string | null
}

/** Only a literal `true` counts as consent. */
export function readMarketingConsent(
  metadata: Record<string, unknown> | null | undefined
): MarketingConsent {
  const at = metadata?.[MARKETING_CONSENT_AT_KEY]
  return {
    given: metadata?.[MARKETING_CONSENT_KEY] === true,
    at: typeof at === "string" && at ? at : null,
  }
}

/** Both keys, stamped with the server time. */
export function marketingConsentMetadata(given: boolean, now: Date = new Date()) {
  return { [MARKETING_CONSENT_KEY]: given, [MARKETING_CONSENT_AT_KEY]: now.toISOString() }
}

/** The customer routes must not set consent themselves (research R-06). */
export function hasConsentKeys(metadata: unknown): boolean {
  if (!metadata || typeof metadata !== "object") {
    return false
  }
  return MARKETING_CONSENT_KEY in metadata || MARKETING_CONSENT_AT_KEY in metadata
}

export const CONSENT_GUARD_MESSAGE = "Zgodę marketingową zmienia się osobnym przełącznikiem."
