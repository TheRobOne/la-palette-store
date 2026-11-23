# Data Model: Optional Customer Accounts

No new tables and no migrations. Everything uses Medusa's Customer and Auth modules; the
catering module is only read.

## Customer (Medusa Customer module)

| Field | Use |
|---|---|
| `email` | login e-mail; one `has_account: true` customer per e-mail (Medusa rule, research R-01) |
| `has_account` | `true` = account; `false` = guest record created by checkout (unchanged) |
| `first_name`, `last_name`, `phone` | profile, editable by the customer (`POST /store/customers/me`) |
| `metadata.marketing_consent` | `true` / `false`; absent = never asked (treated as `false`) |
| `metadata.marketing_consent_at` | ISO date-time of the last change of consent, set by the server |

- `marketing_consent*` keys are written only by `POST /store/catering/customers/me/marketing-consent`
  (contracts/store-api.md §4); any request to the native customer routes containing them is
  rejected with 400.
- Changing `email` is not offered to the customer (staff edit it in the Admin).

## Customer address (Medusa Customer module)

At most one of each kind is used by the shop; other addresses are ignored.

| Kind | Flags | Fields |
|---|---|---|
| Invoice data | `is_default_billing: true` | `company` (required), `address_1`, `postal_code`, `city`, `country_code: "pl"`, `metadata.nip` (10 digits, validated like checkout's NIP) |
| Delivery address | `is_default_shipping: true` | `first_name`, `last_name`, `address_1`, `postal_code` (`XX-XXX`), `city`, `phone`, `country_code: "pl"` |

"Save to account" at checkout replaces the address with the same flag (update if it exists,
create otherwise).

## Auth identity (Medusa Auth module)

| Provider | `entity_id` | Linked to customer via |
|---|---|---|
| `emailpass` | e-mail | `app_metadata.customer_id` |
| `google` | Google `sub`; `user_metadata.email`, `given_name`, `family_name` | `app_metadata.customer_id` |

A customer has one or two identities. Deleting the customer deletes all of them (research R-09).

## Cart and order (existing)

- `cart.customer_id` / `order.customer_id` — set when the cart belongs to a logged-in customer
  (cart transfer on login, or created with the customer token); orders inherit it.
- Booking (catering module, unchanged) — the request/order term; joined via `cart_id` /
  `order_id` for the customer's lists.

## State: account lifecycle

```text
(none) --register (password)--> account [emailpass]
(none) --first Google login----> account [google]
account [emailpass] --Google login, same e-mail--> account [emailpass, google]
account --staff delete--> deleted (identities removed, orders kept, e-mail free again)
```
