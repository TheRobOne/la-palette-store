---

description: "Task list for 008-customer-accounts"
---

# Tasks: Optional Customer Accounts

**Input**: Design documents from `/specs/008-customer-accounts/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/store-api.md](contracts/store-api.md),
[contracts/admin-api.md](contracts/admin-api.md), [contracts/emails.md](contracts/emails.md),
[quickstart.md](quickstart.md)

**Tests**: required — constitution Principle VI (registration and login with e-mail and password,
a customer reads only their own orders, requests and data, a guest cart is attached on login)
and SC-004 (0 responses with another customer's data).

**Organization**: by user story; paths relative to the repo root, backend in `apps/backend/`.
Integration tests run against the dev PostgreSQL; seed and checkout helpers as in
`apps/backend/integration-tests/http/discount-codes.spec.ts` and `pickup-requests.spec.ts`.
All new tests go to `apps/backend/integration-tests/http/customer-accounts.spec.ts` (one
`describe` per story) and `src/lib/**/__tests__/*.unit.spec.ts`.

The storefront (la-palette-garden) is not part of these tasks — quickstart §6.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1–US6 from spec.md

---

## Phase 1: Setup

**Purpose**: configuration shared by every story (research R-01, R-02, R-04)

- [ ] T001 In `apps/backend/medusa-config.ts` register the Auth module (`@medusajs/medusa/auth`) with providers `@medusajs/medusa/auth-emailpass` (id `emailpass`, always) and `@medusajs/medusa/auth-google` (id `google`, only when `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_CALLBACK_URL` are all set; options `clientId`, `clientSecret`, `callbackUrl`); set `projectConfig.http.jwtExpiresIn` to `process.env.JWT_EXPIRES_IN || "30d"` and `http.authMethodsPerActor` to `{ user: ["emailpass"], customer: ["emailpass", "google"] }`; comment each with the research id
- [ ] T002 [P] Document `JWT_EXPIRES_IN=30d`, `GOOGLE_CLIENT_ID=`, `GOOGLE_CLIENT_SECRET=`, `GOOGLE_CALLBACK_URL=` (optional, see specs/008 quickstart §4–5) in `apps/backend/.env.template`
- [ ] T003 [P] Create the test file skeleton `apps/backend/integration-tests/http/customer-accounts.spec.ts` with `medusaIntegrationTestRunner`, seed, publishable key, and helpers `registerCustomer(email, password, data)` (contracts store-api §1 steps 1–3, returns token + customer), `login(email, password)`, `authHeaders(token)` and a guest-cart helper reused from `discount-codes.spec.ts`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: e-mail plumbing for customer e-mails and the authenticated `/store/catering/me/*` scope

- [ ] T004 Extend `EmailResource` in `apps/backend/src/lib/emails/send.ts` with `type: "customer"`, and make sure `GET /admin/catering/notifications?resource_id=<customer id>` (existing route) returns rows with that resource type
- [ ] T005 [P] Add `CustomerWelcomeEmailData` (`first_name: string | null`, `links: { account, shop }`) and `PasswordResetEmailData` (`email`, `reset_url`) to `apps/backend/src/lib/emails/types.ts`, and a helper `customerEmailLinks()` next to `emailLinks()` in `apps/backend/src/lib/emails/data.ts` (`STOREFRONT_URL/catering/konto`, `STOREFRONT_URL/catering`, `STOREFRONT_URL/catering/konto/nowe-haslo?token=…&email=…` with both values URL-encoded)
- [ ] T006 In `apps/backend/src/api/middlewares.ts` add `authenticate("customer", ["bearer", "session"])` for matcher `/store/catering/me*` (all methods) and for `/store/catering/customers/me*`; for `/store/catering/customers/google` use `authenticate("customer", ["bearer"], { allowUnregistered: true })`

**Checkpoint**: config loads with and without `GOOGLE_*`; `GET /store/catering/me/orders` without a token is 401 once the route exists.

---

## Phase 3: User Story 1 - Customer creates an account and logs in (Priority: P1) 🎯 MVP

**Goal**: register, log in/out, duplicate refused, password reset by e-mail, welcome e-mail.

**Independent Test**: quickstart V1–V3.

### Tests for User Story 1

- [ ] T007 [P] [US1] Unit tests for the two templates in `apps/backend/src/lib/emails/__tests__/templates.unit.spec.ts`: `customer-welcome` subject "Witamy w La Palette Garden – Catering", contains the account link and "Jeśli to nie Ty zakładałeś konto, napisz do nas na catering@lapalettegarden.pl."; `password-reset` subject "Ustaw nowe hasło", contains the reset URL and "Link jest ważny 15 minut. Jeśli nie prosiłeś o zmianę hasła, zignoruj tę wiadomość." (contracts/emails.md)
- [ ] T008 [US1] Integration tests in `customer-accounts.spec.ts` › US1: register → `GET /store/customers/me` has `has_account: true`; one `customer-welcome` notification for the customer and none for a guest checkout customer; second registration with the same e-mail refused and still one account customer; password of 7 characters → 400; wrong password → 401 with the same message as an unknown e-mail; `reset-password` returns 201 for known and unknown e-mails, a `password-reset` notification only for the known one; `POST /auth/customer/emailpass/update` with the reset token sets a new password (new works, old fails) and a second use of the token → 401; registering when only a guest customer with that e-mail exists succeeds and leaves the guest record separate (FR-021)

### Implementation for User Story 1

- [ ] T009 [P] [US1] Templates `customerWelcome` and `passwordReset` in new `apps/backend/src/lib/emails/templates/customer.ts` using the shared layout, registered as `"customer-welcome"` and `"password-reset"` in `apps/backend/src/lib/emails/templates/index.ts` (texts exactly as in contracts/emails.md)
- [ ] T010 [P] [US1] Subscriber `apps/backend/src/subscribers/email-customer-welcome.ts` on `customer.created`: load the customer, send `customer-welcome` only when `has_account` is true; key `customer-welcome:<customer id>`, resource `{ type: "customer", id }`, trigger `customer.created`; errors logged, never thrown (pattern of `email-order-canceled.ts`)
- [ ] T011 [P] [US1] Subscriber `apps/backend/src/subscribers/email-password-reset.ts` on `auth.password_reset`: ignore `actor_type !== "customer"`; find the account customer by e-mail (`entity_id`) for the resource id (fallback resource `{ type: "customer", id: entity_id }`); send `password-reset` with `reset_url` from T005; key `password-reset:<jti of the token>` (decode without verifying, `jwtid`); never log the token or URL (contracts/emails.md)
- [ ] T012 [US1] Password length: in `apps/backend/src/api/middlewares.ts` add `validateAndTransformBody` with a zod schema (new `apps/backend/src/api/validators/catering-customers.ts`, `password: z.string().min(8)`, other keys passthrough) for `POST /auth/customer/emailpass/register` and `POST /auth/customer/emailpass/update`; verify in T008 that the native routes still receive the body unchanged

**Checkpoint**: US1 tests green; the MVP backend for login exists.

---

## Phase 4: User Story 2 - Logged-in customer orders faster (Priority: P1)

**Goal**: guest cart attached on login, orders and requests linked to the customer, saved invoice
data / delivery address, rules unchanged.

**Independent Test**: quickstart V4 (order part) and V5 (request linked).

### Tests for User Story 2

- [ ] T013 [US2] Integration tests in `customer-accounts.spec.ts` › US2: guest cart with two items → login → `POST /store/carts/{id}/customer` → same items and `customer_id` set; complete the pickup checkout (helpers from `pickup-scheduling.spec.ts`) → `order.customer_id` equals the customer; changing the cart e-mail to another address before completion keeps `customer_id`; a request sent from a customer cart has `cart.customer_id` set; minimum order value refusal is identical for a customer cart (FR-015); a guest checkout in the same test file still completes without any token (FR-011); saving addresses: create billing address with `company`, `metadata.nip` and `is_default_billing: true` and a shipping address with `is_default_shipping: true` via `/store/customers/me/addresses`, read them back in `GET /store/customers/me?fields=*addresses`

### Implementation for User Story 2

- [ ] T014 [US2] Confirm no backend change is needed for cart transfer and order linking (native `transferCartCustomerWorkflow`, `findOrCreateCustomerStep`, research R-05); if T013 shows the completion hooks in `apps/backend/src/workflows/hooks/` or `apps/backend/src/lib/pickup-booking.ts` drop or overwrite `customer_id`, fix it there
- [ ] T015 [US2] Validate saved invoice data: middleware in `apps/backend/src/api/middlewares.ts` for `POST /store/customers/me/addresses` and `/store/customers/me/addresses/:address_id` — when `metadata.nip` is present it must pass the existing NIP check in `apps/backend/src/lib/nip.ts` ("10 digits") and `company` must be non-empty, else 400 with the checkout's NIP message

**Checkpoint**: US1 + US2 = accounts usable at checkout.

---

## Phase 5: User Story 3 - Customer sees their orders and requests (Priority: P2)

**Goal**: `/store/catering/me/orders`, `/store/catering/me/orders/{id}`, `/store/catering/me/requests`
with strict isolation (contracts store-api §6–§9).

**Independent Test**: quickstart V4 (list part), V5, V6.

### Tests for User Story 3

- [ ] T016 [P] [US3] Unit tests `apps/backend/src/lib/__tests__/customer-orders.unit.spec.ts` for the DTO builders: list item (`term` incl. `rescheduled`, `fulfillment` pickup and delivery, `total`, `canceled`), detail (items, discount, invoice, notes, `request_cart_id`) equal to the e-mail data for the same input
- [ ] T017 [US3] Integration tests in `customer-accounts.spec.ts` › US3: customer A with one order (with discount code and invoice) and one pending request; list and detail match `loadOrderEmailData` for that order; request listed with its state; staff reschedule (existing admin route) → `term` updated and `rescheduled: true`; customer B gets 404 for A's order id and an empty list; a guest order id → 404 for A; no token → 401; paging `limit`/`offset`, newest first; a guest order placed before A registered with A's e-mail is not listed (FR-021)

### Implementation for User Story 3

- [ ] T018 [P] [US3] Pure DTO builders `toAccountOrderListItem` and `toAccountOrderDetail` in new `apps/backend/src/lib/customer-orders.ts`, reusing `bookingFulfillment` from `apps/backend/src/lib/request-dto.ts` and the item/discount/invoice/contact shapes of `apps/backend/src/lib/emails/data.ts` (extract shared pure helpers from `data.ts` if needed, without changing e-mail output)
- [ ] T019 [US3] Loader in `apps/backend/src/lib/customer-orders.ts`: `listCustomerOrders(container, customerId, { limit, offset })` and `getCustomerOrder(container, customerId, orderId)` via `query.graph` (order filtered by `customer_id`, joined with the booking by `order_id`); `getCustomerOrder` returns null when `customer_id` differs
- [ ] T020 [US3] Routes `apps/backend/src/api/store/catering/me/orders/route.ts` (GET list, `{ orders, count, limit, offset }`) and `apps/backend/src/api/store/catering/me/orders/[id]/route.ts` (GET detail, 404 via `MedusaError.Types.NOT_FOUND` when null); customer id only from `req.auth_context.actor_id`; query validator (`limit` 1–50 default 20, `offset` ≥ 0) in `apps/backend/src/api/validators/catering-customers.ts`, wired in `middlewares.ts`
- [ ] T021 [US3] Route `apps/backend/src/api/store/catering/me/requests/route.ts`: bookings with `requires_confirmation` whose cart has `customer_id = actor_id`, newest first, each `toStoreRequest(...)` plus `fulfillment` and `cart_id` (contracts store-api §8); same paging validator

**Checkpoint**: account history works and is isolated.

---

## Phase 6: User Story 4 - Customer manages account data (Priority: P2)

**Goal**: profile edit (native), server-stamped marketing consent, guard on consent metadata.

**Independent Test**: quickstart V8.

### Tests for User Story 4

- [ ] T022 [P] [US4] Unit tests `apps/backend/src/lib/__tests__/marketing-consent.unit.spec.ts`: `readMarketingConsent(metadata)` → `{ given: false, at: null }` when absent; `marketingConsentMetadata(given, now)` returns both keys; `hasConsentKeys(metadata)` detects `marketing_consent` and `marketing_consent_at`
- [ ] T023 [US4] Integration tests in `customer-accounts.spec.ts` › US4: `POST /store/catering/customers/me/marketing-consent { given: true }` → `{ marketing_consent: { given: true, at } }` with `at` within the last minute; then `false` stores a new date; `POST /store/customers/me` and `POST /store/customers` with `metadata.marketing_consent` → 400, other metadata keys still accepted; name and phone edit via native `POST /store/customers/me`; password change via login + `emailpass/update` works

### Implementation for User Story 4

- [ ] T024 [P] [US4] Pure helpers in new `apps/backend/src/lib/marketing-consent.ts`: metadata keys `marketing_consent` (`true`/`false`) and `marketing_consent_at` (ISO date-time), `readMarketingConsent`, `marketingConsentMetadata`, `hasConsentKeys` (data-model.md "Customer")
- [ ] T025 [US4] Workflow `apps/backend/src/workflows/set-marketing-consent.ts`: input `{ customer_id, given }`, merges the two keys into existing `customer.metadata` via `updateCustomersWorkflow` with the server time
- [ ] T026 [US4] Route `apps/backend/src/api/store/catering/customers/me/marketing-consent/route.ts` (POST, body `{ given: boolean }` validated in `catering-customers.ts`) running T025 for `actor_id`, returning `{ marketing_consent: { given, at } }`
- [ ] T027 [US4] Guard middleware in `apps/backend/src/api/middlewares.ts` for `POST /store/customers` and `POST /store/customers/me`: 400 "Zgodę marketingową zmienia się osobnym przełącznikiem." when `hasConsentKeys(req.body.metadata)` (research R-06)

**Checkpoint**: GDPR consent requirements met on the backend.

---

## Phase 7: User Story 5 - Login and registration with Google (Priority: P3)

**Goal**: link a Google identity to an existing account or create one (research R-04).

**Independent Test**: integration part below; real OAuth on staging = quickstart V7.

### Tests for User Story 5

- [ ] T028 [P] [US5] Unit test for the pure decision `googleLinkAction({ providerIdentity, existingAccount })` → `"link"` / `"create"` / error for a non-Google identity, in `apps/backend/src/lib/__tests__/google-customer.unit.spec.ts`
- [ ] T029 [US5] Integration tests in `customer-accounts.spec.ts` › US5: create an auth identity directly through the Auth module service with provider `google`, `entity_id` = a fake `sub`, `user_metadata { email, given_name, family_name }`, and sign a token for it like Medusa does (`generateJwtToken` with `http.jwtSecret`, `actor_id: ""`, `auth_identity_id`); `POST /store/catering/customers/google` → `created: true`, welcome notification; for an e-mail with a password account → `created: false`, the same customer id, the password still works, the account's orders list unchanged; calling it with an emailpass registration token → 400; second call for an already linked identity → 409; `POST /auth/token/refresh` afterwards yields a token whose `actor_id` is the customer

### Implementation for User Story 5

- [ ] T030 [P] [US5] Pure helper `googleLinkAction` and `googleProfile(providerIdentity)` (email lower-cased, first/last name from `given_name`/`family_name`) in new `apps/backend/src/lib/google-customer.ts`
- [ ] T031 [US5] Workflow `apps/backend/src/workflows/link-google-customer.ts`: input `{ auth_identity_id }`; load the identity with `provider_identities`; refuse if no `google` provider identity (400) or `app_metadata.customer_id` already set (409); find a customer with `has_account: true` and the Google e-mail → `setAuthAppMetadataStep({ authIdentityId, actorType: "customer", value: customer.id })`; else run `createCustomerAccountWorkflow` as a step with `{ email, first_name, last_name }` (welcome e-mail via T010); return `{ customer, created }`
- [ ] T032 [US5] Route `apps/backend/src/api/store/catering/customers/google/route.ts` (POST) running T031 with `req.auth_context.auth_identity_id`, responding `{ customer, created }` (contracts store-api §2)

**Checkpoint**: Google works end-to-end once the Workspace client exists (quickstart §5).

---

## Phase 8: User Story 6 - Staff see accounts in the Admin and delete on request (Priority: P3)

**Goal**: two widgets, full identity cleanup on delete (contracts/admin-api.md, research R-09).

**Independent Test**: quickstart V9–V10.

### Tests for User Story 6

- [ ] T033 [US6] Integration tests in `customer-accounts.spec.ts` › US6: customer with a password identity and a seeded Google identity (helper from T029) and one order; `DELETE /admin/customers/{id}` as admin → both identities gone (login 401, Google route token no longer resolves), the order still readable in `GET /admin/orders/{id}` with its e-mail and invoice metadata, registering again with the same e-mail creates a new customer with an empty `/store/catering/me/orders`

### Implementation for User Story 6

- [ ] T034 [P] [US6] Subscriber `apps/backend/src/subscribers/customer-deleted-identities.ts` on `customer.deleted`: list auth identities with `app_metadata.customer_id = id` through the Auth module and delete them (`deleteAuthIdentities`); log the count; errors logged, not thrown
- [ ] T035 [P] [US6] Admin widget `apps/backend/src/admin/widgets/order-customer.tsx` (zone `order.details.side.after`): "Zamówienie z konta" + link `/app/customers/{customer_id}` when `customer.has_account`, else "Zamówienie jako gość" (fetch `/admin/orders/{id}?fields=customer.id,customer.has_account`; style like `order-invoice.tsx`)
- [ ] T036 [P] [US6] Admin widget `apps/backend/src/admin/widgets/customer-marketing-consent.tsx` (zone `customer.details.after`): "Zgoda marketingowa: tak (od DD.MM.RRRR GG:MM)" / "nie (wycofana DD.MM.RRRR)" / "nie", from `customer.metadata` via `readMarketingConsent` (import from `src/lib/marketing-consent.ts` must stay dependency-free like `invoice-metadata.ts`), plus the hint "Usunięcie konta na prośbę klienta: menu ⋯ → Usuń. Zamówienia zostają."

**Checkpoint**: all stories done.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [ ] T037 [P] Add a "Customer accounts" section to `apps/backend/AGENTS.md` (providers and env, 30-day token, custom routes, consent keys and guard, Google linking, deletion subscriber, what is native) and the two e-mails to its "E-mails" triggers list
- [ ] T038 [P] Add the two templates to the catalogue table in `specs/006-transactional-emails/contracts/emails.md` with a link to specs/008 contracts/emails.md
- [ ] T039 Run `pnpm run lint`, `pnpm run test:unit` and `pnpm run test:integration` (whole suite, guest checkout unchanged — SC-005) and note the result in the PR description (constitution VI)
- [ ] T040 Update `docs/do-omowienia-z-managerem.md` §6 if any customer-facing text changed during implementation (AGENTS.md rule)

---

## Dependencies & Execution Order

- Phase 1 → Phase 2 → stories. T001 blocks everything (Auth module config).
- US1 (Phase 3) is the MVP and blocks US2–US6 tests (they use `registerCustomer`/login).
- US2, US3, US4 are independent of each other after US1; US3 tests reuse the checkout from US2's
  helpers but not its code.
- US5 depends on US1 (welcome e-mail subscriber T010).
- US6 depends on US1; its delete test reuses the Google identity helper from T029 (US5) — if US5
  is not done yet, test with the password identity only and extend later.
- Polish after all stories.

## Parallel Examples

- Phase 1: T002 and T003 alongside T001.
- US1: T007, T009, T010, T011 in parallel (different files), then T012, then T008.
- US3: T016 + T018 in parallel; T019 → T020/T021.
- US6: T034, T035, T036 in parallel.

## Implementation Strategy

1. **MVP** = Phase 1 + 2 + US1 + US2: accounts with e-mail login, reset, welcome e-mail, cart and
   orders linked. Garden can start login/registration and prefill from the contract.
2. Add US3 (account history) and US4 (profile, consent) — enough to enable accounts in production
   once the privacy policy is final.
3. Add US5 (Google) after the Workspace client exists, and US6 (Admin) before production.
4. Each phase ends with its integration tests green; one PR for the feature (or one per two
   phases if it grows), whole HTTP suite run before merge.
