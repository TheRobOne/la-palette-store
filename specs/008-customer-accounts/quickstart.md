# Quickstart: Optional Customer Accounts

How to prove the feature works. Contracts: [store-api.md](contracts/store-api.md),
[admin-api.md](contracts/admin-api.md), [emails.md](contracts/emails.md).

## 1. Prerequisites

- Dev database reachable (`DATABASE_URL`, `DB_*` in `apps/backend/.env`), seed run.
- Google is optional locally: without `GOOGLE_CLIENT_ID` the Google provider is not registered and
  `POST /auth/customer/google` returns an error; everything else works.
- E-mails are only logged locally (no `RESEND_API_KEY`); the reset link is not logged — tests read
  the token from the `auth.password_reset` event / workflow result.

## 2. Automated checks

```bash
pnpm run lint
pnpm run test:unit
cd apps/backend && pnpm run test:integration:http -- integration-tests/http/customer-accounts.spec.ts
```

The whole HTTP suite must also pass (guest checkout unchanged, SC-005):

```bash
pnpm run test:integration
```

## 3. Validation scenarios

| # | Scenario | Expected |
|---|---|---|
| V1 | Register (contracts §1 steps 1–3), log in, `GET /store/customers/me` | customer with `has_account: true`; `customer-welcome` logged once |
| V2 | Register again with the same e-mail | refused (step 1 401 / step 2 400); no second customer |
| V3 | Reset: `reset-password` for an existing and an unknown e-mail | both 201; e-mail only for the existing one; new password works, old fails; reused token 401 |
| V4 | Guest cart with items → log in → `POST /store/carts/{id}/customer` → complete | same items; order `customer_id` = the customer; order listed in `GET /store/catering/me/orders` with term and fulfillment |
| V5 | On-request request while logged in | listed in `GET /store/catering/me/requests` with state |
| V6 | Customer B asks for A's order id / A's requests; guest order id | 404 / not listed; nothing of A revealed; no token → 401 |
| V7 | Staging only: Google login for a new e-mail and for an e-mail with a password account | new account + welcome / same account and same orders |
| V8 | Consent route on/off; `POST /store/customers/me` with `metadata.marketing_consent` | stored with server date; 400 |
| V9 | Admin: delete a customer with password + Google identities | login with both fails; order still in Admin; register with the same e-mail works |
| V10 | Admin order page / customer page | "Zamówienie z konta" with customer link or "jako gość"; consent shown |

## 4. Configuration

`apps/backend/.env` (and Railway variables per environment):

```text
JWT_EXPIRES_IN=30d
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=https://<storefront>/catering/konto/google
```

`AUTH_CORS` must include the storefront origin (already the case for the cart).

## 5. Google Workspace setup (administrator, once per environment)

1. https://console.cloud.google.com → create project "La Palette Catering" in the company
   organisation.
2. "APIs & Services" → "OAuth consent screen": user type **External**; app name "La Palette
   Garden – Catering"; support e-mail catering@; logo; links to `/catering/polityka-prywatnosci`
   and `/catering/regulamin`; authorised domain `lapalettegarden.pl`; scopes `openid`, `email`,
   `profile` only (no verification by Google needed for these). Publish the app ("In production").
3. "Credentials" → "Create credentials" → "OAuth client ID" → Web application. Authorised
   redirect URIs: `https://lapalettegarden.pl/catering/konto/google` and the staging/preview
   storefront URL with the same path (and `http://localhost:3000/catering/konto/google` for
   local work).
4. Put client ID and secret into Railway variables (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `GOOGLE_CALLBACK_URL` per environment); never commit them.

Vercel Firewall (la-palette-garden project): a rate-limit rule for the login, registration and
password reset paths under `/catering/konto/` (e.g. 10 requests per minute per IP → challenge).
If the plan does not offer it, skip and watch logs (spec Assumptions).

## 6. la-palette-garden follow-up (not in this repo)

Pages `/catering/konto` (+ `logowanie`, `rejestracja`, `reset-hasla`, `nowe-haslo`, `google`),
auth cookie in `medusa/cookies.ts` (httpOnly, `Path=/catering`, 30 days), login state read after
mount like the cart counter, prefill in `ContactStep`, "zapisz w koncie" checkboxes, cart transfer
on login, logout clears the cart cookie, update `src/catering/AGENTS.md`, `konto` already in
`RESERVED_CATEGORY_HANDLES`. Implementation follows contracts/store-api.md only.
