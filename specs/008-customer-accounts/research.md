# Research: Optional Customer Accounts

All findings checked in the installed Medusa 2.21.1 source (`@medusajs/medusa`, `core-flows`,
`auth-google`, `framework`) on 2026-11-23; docs.medusajs.com is the reference for usage.

## R-01 Registration and login — Medusa native

- **Decision**: e-mail/password uses the built-in flow unchanged:
  `POST /auth/customer/emailpass/register` → registration token →
  `POST /store/customers` (creates the customer, `has_account: true`, links the auth identity) →
  `POST /auth/customer/emailpass` (login token). Logout = the storefront drops its cookie
  (+ `DELETE /auth/session` if a session was used).
- **Rationale**: constitution I and the Technology Stack "Customer authentication" bullet.
- **Facts**: `validateCustomerAccountCreation` refuses a second account for an e-mail
  (`Customer with this email already has an account`, 409-type duplicate error) but allows an
  account when only *guest* customers with that e-mail exist — a new `has_account` customer is
  created and guest records stay separate (spec FR-021).
- **Alternatives**: third-party identity service — rejected by the constitution.

## R-02 Session length

- **Decision**: set `projectConfig.http.jwtExpiresIn` to `30d` (env `JWT_EXPIRES_IN`, default
  `30d`). The storefront stores the token in its httpOnly cookie with the same max age.
- **Facts**: default is `1d` (`framework/dist/config/config.js`). The Admin dashboard uses a
  session cookie, not this token, so it is not affected; Admin API bearer tokens (not used here)
  would also live 30 days.
- **Alternatives**: keep `1d` and refresh via `POST /auth/token/refresh` on every visit — more
  storefront code, and an inactive customer is still logged out after a day (spec FR-005 wants 30).

## R-03 Password reset

- **Decision**: built-in `POST /auth/customer/emailpass/reset-password` `{ identifier: email }`;
  our subscriber on `auth.password_reset` (actor_type `customer`) sends the `password-reset`
  e-mail with a link `STOREFRONT_URL/catering/konto/nowe-haslo?token=…&email=…`; the storefront
  sets the password with `POST /auth/customer/emailpass/update` (Bearer = the reset token).
- **Facts**: token TTL is fixed at 15 minutes and single-use (`createPasswordResetTokenStep`,
  `jwtid`); the route answers 201 whether or not the e-mail exists (`throwOnError: false`) —
  satisfies FR-006/FR-007 without custom code. No e-mail is sent by Medusa itself.
- **Consequence**: an account created **only with Google** has no e-mail/password identity, so a
  reset sends nothing. Spec US5 scenario 3 ("set a password via reset") is dropped; such
  customers log in with Google. Linking a password later would need e-mail ownership proof.

## R-04 Google login and an existing e-mail

- **Decision**: provider `@medusajs/medusa/auth-google` (bundled, no new dependency) registered
  in the Auth module next to `emailpass`. Flow: `POST /auth/customer/google` → redirect to Google
  → Google redirects to the storefront callback page → storefront calls
  `POST /auth/customer/google/callback?code&state` → token. If the token has no `actor_id`, the
  storefront calls our **`POST /store/catering/customers/google`** (authenticated with
  `allowUnregistered`), which:
  - reads the Google provider identity (`user_metadata.email`, names; the provider refuses
    unverified e-mails — `email_verified` check in `auth-google`);
  - if a customer with `has_account` and that e-mail exists → links the auth identity to it
    (`setAuthAppMetadataStep`, `customer_id`) — spec FR-010;
  - otherwise → `createCustomerAccountWorkflow` with Google's name and e-mail (welcome e-mail via
    R-07) — FR-009;
  - then the storefront refreshes the token (`POST /auth/token/refresh`) to get `actor_id`.
- **Rationale**: Medusa creates a separate auth identity per provider and has no built-in
  linking; `POST /store/customers` would fail with "already has an account". Linking is safe only
  because Google verified the address.
- **Facts**: the provider stores OAuth `state` through the Auth module's state storage (in-memory
  cache outside production, Redis in production) — one backend instance on staging is fine.
- **Alternatives**: refuse Google for e-mails that have a password account — worse UX, contradicts
  the manager's decision.

## R-05 Cart and checkout for a logged-in customer

- **Decision**: on login/registration the storefront calls the native
  `POST /store/carts/{id}/customer` (`transferCartCustomerWorkflow`) with the customer token. New
  carts created while logged in carry the token, so Medusa sets `customer_id`.
- **Facts** (`findOrCreateCustomerStep`, `updateCartWorkflow`):
  - a cart with a registered customer keeps `customer_id` when its e-mail is changed — the order
    is linked to the account even with another e-mail (spec edge case);
  - **a guest cart whose e-mail belongs to an account is attached to that account** (the step
    returns the `has_account` customer first). So a guest order placed *after* registration with
    the account's e-mail appears in that account. Accepted: the account owner already receives
    every e-mail about that order; the spec's FR-021 is narrowed to orders placed *before*
    registration (they belong to separate guest customer records).
- **Order rules**: unchanged — they run in `completeCart` hooks for every cart (FR-015).

## R-06 Saved invoice data, delivery address, marketing consent

- **Decision**:
  - Invoice data and delivery address = native **customer addresses** (`/store/customers/me/addresses`):
    the invoice address has `is_default_billing: true`, `company`, and `metadata.nip`; the delivery
    address has `is_default_shipping: true`. No new model; visible in the Admin customer page.
  - Marketing consent = `customer.metadata.marketing_consent` (`true`/`false`) and
    `marketing_consent_at` (ISO), written **only** by our route
    `POST /store/catering/customers/me/marketing-consent`, which stamps the server time. A
    middleware rejects `marketing_consent*` keys in `metadata` on `POST /store/customers` and
    `POST /store/customers/me` so a client cannot forge a consent date.
- **Alternatives**: a custom consent model with history — rejected (Principle VII); the latest
  state with its date is what FR-002/FR-019 require.

## R-07 Welcome e-mail

- **Decision**: subscriber on `customer.created`, sending `customer-welcome` only when
  `has_account` is true (guest checkouts emit the same event). Idempotency key
  `customer-welcome:<customer id>`, resource type `customer`. Works for password and Google
  registration.

## R-08 Customer's orders and requests

- **Decision**: custom routes under `/store/catering/me/*` (authenticated `customer`, bearer):
  - `GET /store/catering/me/orders` and `GET /store/catering/me/orders/{id}` — orders with
    `customer_id = actor_id`, combined with the booking (term, fulfillment, staff reschedule),
    invoice metadata, notes and discount — the same values as the e-mails (reuse
    `src/lib/emails/data.ts` / `request-dto.ts` builders);
  - `GET /store/catering/me/requests` — bookings with `requires_confirmation` whose cart has
    `customer_id = actor_id`, in the existing request DTO (`toStoreRequest`).
- **Rationale**: native `GET /store/orders` lists orders (and does return `metadata`), but not
  the term, which lives in the catering module's booking; a route that filters by `actor_id` on
  the server is the isolation guarantee of FR-022 / Principle VIII.
- **Facts**: native `GET /store/orders/{id}` is public by id (guest confirmation pages use it);
  this feature does not change it.

## R-08b Not using the native order transfer

Medusa has `POST /store/orders/{id}/transfer/request` (customer claims a guest order, the guest
confirms by e-mail). Out of scope (manager: drop guest-order linking); noted for a later feature.

## R-09 Account deletion

- **Decision**: staff use the native Admin "Delete customer" (`removeCustomerAccountWorkflow`).
  It deletes the customer and **only the first** linked auth identity. Our subscriber on
  `customer.deleted` deletes every remaining auth identity whose `app_metadata.customer_id` is
  that customer (a Google + password customer has two). Orders keep their own e-mail, addresses
  and invoice metadata (accounting) — FR-027.
- **Facts**: after deletion a new account with the same e-mail can be created (the soft-deleted
  customer is not listed by `listCustomers`).

## R-10 E-mail verification exists in Medusa ≥ 2.16

- `POST /auth/verification/request|confirm` and `http.authVerificationsPerActor` exist in 2.21.1.
  The manager chose no verification (constitution II); this is the building block for linking
  guest orders later. Not used now.

## R-11 Rate limiting

- No backend code (constitution). Vercel Firewall rule on the storefront pages
  `/catering/konto/logowanie`, `/catering/konto/rejestracja`, `/catering/konto/reset-hasla`
  and on the Server Action endpoints they post to — set up in la-palette-garden (quickstart §5).
