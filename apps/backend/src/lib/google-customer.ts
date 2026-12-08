/**
 * Google login for customers (specs/008-customer-accounts research R-05,
 * contracts/store-api.md §2): pure decisions of the link-or-create route.
 */

export type ProviderIdentityLike = {
  provider: string
  entity_id?: string | null
  user_metadata?: Record<string, unknown> | null
}

export type GoogleProfile = {
  email: string
  first_name: string | null
  last_name: string | null
}

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null)

/** E-mail (lower-cased) and names Google sent; null without an e-mail. */
export function googleProfile(identity: ProviderIdentityLike | null | undefined): GoogleProfile | null {
  const email = text(identity?.user_metadata?.email)?.toLowerCase()
  if (!email) {
    return null
  }
  return {
    email,
    first_name: text(identity?.user_metadata?.given_name),
    last_name: text(identity?.user_metadata?.family_name),
  }
}

export type GoogleLinkAction = "link" | "create" | "not_google" | "already_linked"

/**
 * - `not_google`: the token's identity has no Google provider identity (400);
 * - `already_linked`: the identity already belongs to a customer (409);
 * - `link`: an account with the Google e-mail exists — attach the identity to it;
 * - `create`: a new account from the Google profile.
 */
export function googleLinkAction(input: {
  providerIdentities: ProviderIdentityLike[] | null | undefined
  appMetadata: Record<string, unknown> | null | undefined
  existingCustomerId: string | null | undefined
}): GoogleLinkAction {
  const google = (input.providerIdentities ?? []).find((p) => p.provider === "google")
  if (!google || !googleProfile(google)) {
    return "not_google"
  }
  if (input.appMetadata?.customer_id) {
    return "already_linked"
  }
  return input.existingCustomerId ? "link" : "create"
}
