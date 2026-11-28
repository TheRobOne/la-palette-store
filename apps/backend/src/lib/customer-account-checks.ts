import { isValidNip } from "./nip"

/**
 * Pure checks the Store API runs in front of Medusa's native account routes
 * (specs/008-customer-accounts). Each returns a customer-facing message, or
 * null when the request may continue unchanged.
 */

export const MIN_PASSWORD_LENGTH = 8

/** `POST /auth/customer/emailpass/register` and `/update` (FR-001). */
export function passwordError(body: unknown): string | null {
  const password = (body as { password?: unknown } | null)?.password
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return `Hasło musi mieć co najmniej ${MIN_PASSWORD_LENGTH} znaków.`
  }
  return null
}

/**
 * Saved invoice data on a customer address (data-model.md "Customer
 * address"): when `metadata.nip` is sent it must be a valid NIP and the
 * address must name the company. Other addresses pass unchanged.
 */
export function invoiceAddressError(body: unknown): string | null {
  const address = body as { company?: unknown; metadata?: Record<string, unknown> | null } | null
  const metadata = address?.metadata
  if (!metadata || !("nip" in metadata)) {
    return null
  }
  const nip = metadata.nip
  if (typeof nip !== "string" || !isValidNip(nip)) {
    return "Podany NIP jest nieprawidłowy. Sprawdź numer i spróbuj ponownie."
  }
  if (typeof address?.company !== "string" || !address.company.trim()) {
    return "Podaj nazwę firmy do faktury."
  }
  return null
}
