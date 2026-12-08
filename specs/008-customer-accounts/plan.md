# Implementation Plan: Optional Customer Accounts

**Branch**: `008-customer-accounts` | **Date**: 2026-11-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/008-customer-accounts/spec.md`

## Summary

Optional accounts on top of Medusa's native Customer and Auth modules. E-mail/password
registration, login, password reset, cart transfer, profile and saved addresses are native Store
API calls; the backend adds configuration (Auth module with `emailpass` + `google`, 30-day token,
providers allowed per actor), two e-mails (welcome, password reset), a small Google linking route
(Medusa has no linking of a Google identity to an existing account), a server-stamped marketing
consent route, three read routes for the customer's own orders and requests (the term lives in
the catering booking, not in the order), a cleanup subscriber for account deletion, and two Admin
widgets. No new tables, no migrations, no new npm packages. The storefront UI is built in
la-palette-garden from [contracts/store-api.md](contracts/store-api.md).

## Technical Context

**Language/Version**: TypeScript (strict), Node.js 24 LTS

**Primary Dependencies**: Medusa 2.21.1 — Customer and Auth modules, `@medusajs/medusa/auth-emailpass`
and `@medusajs/medusa/auth-google` (bundled with `@medusajs/medusa`), Admin SDK widgets; no new
npm packages

**Storage**: PostgreSQL — no schema change; customer `metadata` (consent), customer addresses
(invoice data with `metadata.nip`, delivery address), auth identities

**Testing**: Jest unit tests (consent DTO, order/request DTO for the account, e-mail templates,
Google linking decision); HTTP integration test `integration-tests/http/customer-accounts.spec.ts`
against the dev PostgreSQL: register/login/duplicate, password reset token + update, cart
transfer and order linked to the customer, `/store/catering/me/*` isolation between two
customers and a guest, consent route and forbidden metadata keys, deletion removes all
identities while the order stays, Google linking route with a seeded Google auth identity (the
OAuth redirect itself is checked manually on staging, quickstart V7)

**Target Platform**: Railway (staging, later production); storefront on Vercel

**Project Type**: web service (Medusa backend + Admin extensions)

**Performance Goals**: account lists within normal Store API latency (< 1 s for 20 orders);
volume: tens of orders per day, hundreds of accounts

**Constraints**: guest checkout unchanged (SC-005); catalog stays static (FR-023, storefront
side); the Store API never returns another customer's data (constitution VIII); reset token
never logged

**Scale/Scope**: ~4 new Store routes, 1 middleware, 3 subscribers, 2 e-mail templates, 2 Admin
widgets, config changes in `medusa-config.ts`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle / rule | Status | Notes |
|---|---|---|
| I. Medusa-native | Pass | Native Customer/Auth modules, native register/login/reset/cart-transfer/addresses; custom code only where Medusa has no feature (Google linking R-04, term in account lists R-08, server-stamped consent R-06, removing all identities on delete R-09) |
| II. Ordering UX | Pass | Account optional; guest checkout and requests unchanged; prefill and saved data; lists of orders and requests; no guest-order linking, no verification, welcome e-mail, no perks |
| III. Brand | N/A | No storefront UI here; e-mails reuse the 006 layout |
| IV. Consumer law / GDPR | Pass | Separate unticked consent with server date; deletion by staff on request; policy texts listed for the manager; placeholder only outside production |
| V. Mobile/A11y | N/A | Storefront repo |
| VI. Tests | Pass | Registration/login, own-data isolation, cart attached on login, consent, deletion (quickstart V1–V8) |
| VII. Simplicity | Pass | No tables, no packages, no rate-limit code; addresses and metadata instead of new models; Google provider only registered when configured |
| VIII. Backend truth & contracts | Pass | Ownership decided from the token on the server; `contracts/store-api.md`, `admin-api.md`, `emails.md` |
| Stack → Customer authentication | Pass | `emailpass` + `google`; token in an httpOnly cookie in garden; Vercel Firewall rule; Google client in the company Workspace (quickstart §5) |

**Post-design re-check**: all pass against constitution v2.5.0. Two spec adjustments came out of
research and are already in spec.md: a Google-only account cannot set a password by reset
(R-03), and a guest order placed after registration with the account's e-mail is attached to
that account by Medusa (R-05, FR-021).

## Project Structure

### Documentation (this feature)

```text
specs/008-customer-accounts/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── store-api.md
│   ├── admin-api.md
│   └── emails.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
apps/backend/
├── medusa-config.ts            # Auth module: emailpass + google (only when GOOGLE_* set);
│                               # http.jwtExpiresIn (JWT_EXPIRES_IN, default 30d);
│                               # http.authMethodsPerActor { user: [emailpass], customer: [emailpass, google] }
├── .env.template               # GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL, JWT_EXPIRES_IN
├── integration-tests/http/customer-accounts.spec.ts   # new
└── src/
    ├── api/
    │   ├── middlewares.ts                              # auth for /store/catering/me/*, password length,
    │   │                                               # reject metadata.marketing_consent* on native customer routes
    │   ├── validators/catering-customers.ts            # new
    │   └── store/catering/
    │       ├── customers/google/route.ts               # new (R-04)
    │       ├── customers/me/marketing-consent/route.ts # new (R-06)
    │       └── me/orders/route.ts, me/orders/[id]/route.ts, me/requests/route.ts   # new (R-08)
    ├── workflows/
    │   ├── link-google-customer.ts                     # new: link or create account
    │   └── set-marketing-consent.ts                    # new
    ├── lib/
    │   ├── customer-orders.ts                          # new: account order/request DTOs, reusing
    │   │                                               # emails/data.ts and request-dto.ts builders
    │   ├── marketing-consent.ts                        # new: metadata keys + DTO (pure)
    │   └── emails/{types.ts,data.ts,templates/customer.ts,templates/index.ts}   # 2 templates
    ├── subscribers/
    │   ├── email-customer-welcome.ts                   # customer.created (has_account)
    │   ├── email-password-reset.ts                     # auth.password_reset (customer)
    │   └── customer-deleted-identities.ts              # customer.deleted → remove remaining identities
    └── admin/widgets/
        ├── order-customer.tsx                          # "Zamówienie z konta / jako gość"
        └── customer-marketing-consent.tsx
```

**Structure Decision**: everything stays in the existing Medusa backend app; pure DTO and
consent logic in `src/lib` (unit-testable without a DB, constitution CI rule), business logic in
workflows per AGENTS.md, routes only resolve and run them.

Docs updated in the same PR: `apps/backend/AGENTS.md` (new "Customer accounts" section and the
two e-mails in "E-mails"), `docs/do-omowienia-z-managerem.md` §6 (already updated),
la-palette-garden follow-up listed in quickstart §6.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Custom Google linking route | Google login for an e-mail that has a password account must reach the same account (FR-010) | Native `POST /store/customers` refuses a second account for the e-mail; refusing Google for such e-mails contradicts the manager's decision |
| Custom account order/request routes | The account must show the term and fulfillment (FR-016–FR-018) | Native `GET /store/orders` has no booking data; joining it in the storefront would need a second public call per order and leave isolation to the client |
| Consent route + metadata guard | Consent date must come from the server (GDPR proof) | Native `POST /store/customers/me` lets the client write any metadata, including a back-dated consent |
