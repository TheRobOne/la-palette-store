import { googleLinkAction, googleProfile } from "../google-customer"

const google = {
  provider: "google",
  entity_id: "1234",
  user_metadata: { email: "Anna@Example.com", given_name: "Anna", family_name: "Nowak" },
}

describe("Google customers (unit, spec 008)", () => {
  it("reads the lower-cased e-mail and names", () => {
    expect(googleProfile(google)).toEqual({ email: "anna@example.com", first_name: "Anna", last_name: "Nowak" })
    expect(googleProfile({ provider: "google", user_metadata: {} })).toBeNull()
  })

  it("links to an existing account or creates one", () => {
    const base = { providerIdentities: [google], appMetadata: {} }
    expect(googleLinkAction({ ...base, existingCustomerId: "cus_1" })).toBe("link")
    expect(googleLinkAction({ ...base, existingCustomerId: null })).toBe("create")
  })

  it("refuses other identities and linked ones", () => {
    expect(
      googleLinkAction({
        providerIdentities: [{ provider: "emailpass", entity_id: "a@b.pl" }],
        appMetadata: {},
        existingCustomerId: null,
      })
    ).toBe("not_google")
    expect(
      googleLinkAction({ providerIdentities: [google], appMetadata: { customer_id: "cus_1" }, existingCustomerId: null })
    ).toBe("already_linked")
  })
})
