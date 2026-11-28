import { invoiceAddressError, passwordError } from "../customer-account-checks"

describe("customer account checks (unit, spec 008)", () => {
  it("requires a password of at least 8 characters", () => {
    expect(passwordError({ email: "a@b.pl", password: "1234567" })).toMatch(/co najmniej 8/)
    expect(passwordError({ email: "a@b.pl" })).not.toBeNull()
    expect(passwordError(null)).not.toBeNull()
    expect(passwordError({ password: "12345678" })).toBeNull()
  })

  it("lets addresses without a NIP through", () => {
    expect(invoiceAddressError({ address_1: "ul. Długa 1" })).toBeNull()
    expect(invoiceAddressError({ metadata: { note: "x" } })).toBeNull()
    expect(invoiceAddressError(null)).toBeNull()
  })

  it("checks the NIP and the company name of saved invoice data", () => {
    expect(invoiceAddressError({ company: "Firma", metadata: { nip: "1234567890" } })).toMatch(/NIP/)
    expect(invoiceAddressError({ company: "", metadata: { nip: "5260250274" } })).toMatch(/firmy/)
    expect(invoiceAddressError({ company: "Firma", metadata: { nip: "526-025-02-74" } })).toBeNull()
  })
})
