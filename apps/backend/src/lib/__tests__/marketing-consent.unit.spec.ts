import { hasConsentKeys, marketingConsentMetadata, readMarketingConsent } from "../marketing-consent"

describe("marketing consent (unit, spec 008)", () => {
  it("reads no consent when absent", () => {
    expect(readMarketingConsent(null)).toEqual({ given: false, at: null })
    expect(readMarketingConsent({ marketing_consent: "true" })).toEqual({ given: false, at: null })
  })

  it("stores both keys with the given time", () => {
    const now = new Date("2026-12-12T09:15:00.000Z")
    const metadata = marketingConsentMetadata(true, now)
    expect(metadata).toEqual({ marketing_consent: true, marketing_consent_at: "2026-12-12T09:15:00.000Z" })
    expect(readMarketingConsent(metadata)).toEqual({ given: true, at: "2026-12-12T09:15:00.000Z" })
  })

  it("detects consent keys sent to the customer routes", () => {
    expect(hasConsentKeys({ marketing_consent: true })).toBe(true)
    expect(hasConsentKeys({ marketing_consent_at: "x" })).toBe(true)
    expect(hasConsentKeys({ nip: "1" })).toBe(false)
    expect(hasConsentKeys(undefined)).toBe(false)
  })
})
