# Store API contract: customer accounts

For la-palette-garden (`src/catering`). Every call needs `x-publishable-api-key`. Calls marked
**auth** also need `Authorization: Bearer <customer token>`. The token is kept only in an
httpOnly cookie scoped to `/catering` and used only in Server Components / Server Actions
(constitution, Technology Stack). Amounts are gross PLN in major units; dates/times as in
[004 store-api.md](../../004-pickup-scheduling/contracts/store-api.md). Errors are Medusa's
`{ type, message }`.

**Not breaking**: guest checkout, requests and confirmation pages are unchanged.

## 1. Register and log in with e-mail (native Medusa)

| Step | Call | Result |
|---|---|---|
| 1 | `POST /auth/customer/emailpass/register` `{ email, password }` | `{ token }` (registration token) |
| 2 | `POST /store/customers` (Bearer = registration token) `{ email, first_name, last_name, phone? }` | `{ customer }` — sends the welcome e-mail |
| 3 | `POST /auth/customer/emailpass` `{ email, password }` | `{ token }` — store it in the cookie (30 days) |
| 4 | if consent ticked: §4 with the new token | |
| 5 | if a cart cookie exists: §3 | |

- Password: at least 8 characters — validate in the form; the backend rejects shorter ones in
  step 1 with 400 (custom validation middleware).
- Step 1 returns 401 `Identity with email already exists` when the e-mail has a password identity;
  step 2 returns 400 `Customer with this email already has an account` when a Google-only account
  exists. Both → "Konto z tym adresem e-mail już istnieje. Zaloguj się (także przez Google) albo
  zresetuj hasło."
- Login errors (401) → one message for every cause: "Nieprawidłowy e-mail lub hasło."
- Logout: delete the cookie (and `_medusa_cart_id`, spec edge case).
- A token without `actor_id` after login (identity exists, customer missing — e.g. step 2 failed)
  → run step 2 again with this token.

## 2. Google (native + one custom route)

1. `POST /auth/customer/google` `{ callback_url: "<STOREFRONT_URL>/catering/konto/google" }`
   → `{ location }`; redirect the browser there.
2. Google returns to `/catering/konto/google?code&state`. Call
   `POST /auth/customer/google/callback?code=…&state=…` → `{ token }`.
3. Decode the token (no verification needed on the storefront). If `actor_id` is empty, call
   **`POST /store/catering/customers/google`** (Bearer = that token) → `{ customer, created }`,
   then `POST /auth/token/refresh` (Bearer = same token) → `{ token }` with `actor_id`.
4. Store the token; §3 for the cart.

`POST /store/catering/customers/google` — **auth** (unregistered token allowed):

- links to the existing account with the Google e-mail, or creates one (name and e-mail from
  Google, no marketing consent; welcome e-mail) — `created: true|false`;
- 400 `Not a Google identity` for any other token; 409 if the identity is already linked.

Errors in steps 2–3 → back to the login page with "Nie udało się zalogować przez Google. Spróbuj
ponownie albo zaloguj się e-mailem."

## 3. Attach the cart on login — native

`POST /store/carts/{cart_id}/customer` (**auth**) → `{ cart }`. Ignore 404 / completed carts.
Carts created later while logged in: create them with the token so `customer_id` is set. The
cart's e-mail can differ from the account's; the order still belongs to the account.

## 4. Profile, consent, saved data

| What | Call |
|---|---|
| Read profile | `GET /store/customers/me?fields=*addresses` (**auth**) |
| Edit name / phone | `POST /store/customers/me` `{ first_name, last_name, phone }` (**auth**) |
| Marketing consent | `POST /store/catering/customers/me/marketing-consent` `{ given: boolean }` (**auth**) → `{ marketing_consent: { given, at } }` |
| Saved invoice data | address with `is_default_billing: true`, `company`, `metadata.nip` — `POST /store/customers/me/addresses[/{id}]`, `DELETE …/{id}` (**auth**) |
| Saved delivery address | address with `is_default_shipping: true` — same routes |
| Change password | `POST /auth/customer/emailpass` (current password) to check it, then `POST /auth/customer/emailpass/update` `{ email, password }` with that token |

- Consent in the profile: `customer.metadata.marketing_consent` (`true`/`false`/absent) and
  `marketing_consent_at`. Sending `metadata.marketing_consent*` to `/store/customers` or
  `/store/customers/me` → 400.
- Checkout prefill: e-mail, names, phone from the customer; invoice fields from the billing
  address (`company`, `metadata.nip`, `address_1`, `postal_code`, `city`); delivery from the
  shipping address. "Zapisz dane do faktury w koncie" / "Zapisz adres dostawy w koncie" →
  update or create the address with the same flag after the order is placed.

## 5. Password reset — native

1. `POST /auth/customer/emailpass/reset-password` `{ identifier: email }` → always 201. Show
   "Jeśli konto istnieje, wysłaliśmy link do ustawienia nowego hasła."
2. The e-mail links to `/catering/konto/nowe-haslo?token=…&email=…` (contracts/emails.md).
3. `POST /auth/customer/emailpass/update` `{ email, password }` with `Authorization: Bearer
   <token>` → 200; 401 = expired/used → "Link wygasł. Poproś o nowy."

## 6. My orders — `GET /store/catering/me/orders` (**auth**)

Query: `limit` (default 20, max 50), `offset`. Newest first. Only orders with
`customer_id` = the token's customer.

```json
{
  "orders": [
    {
      "id": "order_01…",
      "display_id": 1042,
      "created_at": "2026-12-01T10:15:00.000Z",
      "status": "pending",
      "canceled": false,
      "term": { "date": "2026-12-12", "start": "10:00", "end": "11:00", "rescheduled": false },
      "fulfillment": { "method": "pickup", "address": null },
      "total": 412.5
    }
  ],
  "count": 1, "limit": 20, "offset": 0
}
```

- `status`: Medusa order status; `canceled: true` when canceled — show "Anulowane".
- `fulfillment` is the shape of [007 store-api.md §6](../../007-delivery-zones/contracts/store-api.md)
  (`method`, `address`, `phone`, `postal_code`, `zone_name`, `out_of_zone`, `delivery_cost`);
  the list may return only `method` and `address`.
- `term` is the current term (after a staff reschedule, `rescheduled: true`).

## 7. Order detail — `GET /store/catering/me/orders/{id}` (**auth**)

404 when the order does not exist **or** belongs to anyone else (no difference visible).

```json
{
  "order": {
    "id": "order_01…", "display_id": 1042, "created_at": "…", "status": "pending", "canceled": false,
    "email": "anna@example.com",
    "term": { "date": "2026-12-12", "start": "10:00", "end": "11:00", "rescheduled": false },
    "fulfillment": { "method": "delivery", "address": "ul. Przykładowa 5/2, 31-870 Kraków", "phone": "+48…", "postal_code": "31-870", "zone_name": "Strefa 1 (do 5 km)", "out_of_zone": false, "delivery_cost": 30 },
    "items": [ { "title": "Boks finger food", "variant_title": "M", "quantity": 2, "total": 380 } ],
    "discount": { "codes": ["WESELE30"], "items_amount": 30, "shipping_amount": 0 },
    "total": 380,
    "contact": { "name": "Anna Nowak", "email": "anna@example.com", "phone": "+48…" },
    "invoice": { "company": "Firma Sp. z o.o.", "nip": "1234567890", "address": "…" },
    "notes": "Bez cebuli",
    "request_cart_id": "cart_01…"
  }
}
```

- `items`, `discount`, `total` (items after discount, without delivery), `contact`, `invoice`,
  `notes` have exactly the meaning of the e-mail data (006 `EmailOrderData`) — the same values as
  the confirmation and e-mails. Order total with delivery = `total + (delivery_cost ?? 0)`.
- `request_cart_id`: set when the order was paid from an on-request request.

## 8. My requests — `GET /store/catering/me/requests` (**auth**)

Query and paging as §6. Requests (on-request terms) whose cart belongs to the customer, newest
first, each in the request shape of
[005 store-api.md §2](../../005-on-request-terms/contracts/store-api.md) extended by 007
(`fulfillment`), plus `cart_id`. Detail and payment: the existing status page
`/catering/zapytanie/{cart_id}` (`GET /store/catering/requests/{cart_id}`), unchanged. A paid
request also appears in §6 as an order.

## 9. Isolation (all `/store/catering/me/*` routes)

- 401 without a valid customer token (also after the account was deleted).
- The customer is taken only from the token; no route accepts a customer id.
