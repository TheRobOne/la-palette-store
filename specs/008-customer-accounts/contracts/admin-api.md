# Admin contract: customer accounts

No new Admin API routes. Staff use native Medusa Admin pages plus two widgets.

## Order page — widget "Klient" (`order.details.side.after`)

- "Zamówienie z konta" with a link to `/app/customers/{customer_id}` when the order's customer has
  `has_account: true`; otherwise "Zamówienie jako gość".
- Data from the native `GET /admin/orders/{id}?fields=customer.id,customer.has_account`.

## Customer page — widget "Zgoda marketingowa" (`customer.details.after`)

- "Zgoda marketingowa: tak (od 12.12.2026 10:15)" / "nie (wycofana 12.12.2026)" / "nie".
- Read-only; from `customer.metadata.marketing_consent*`.
- Hint under it: "Usunięcie konta na prośbę klienta: menu ⋯ → Usuń. Zamówienia zostają."

## Deleting an account

Native Admin "Delete" on the customer (`DELETE /admin/customers/{id}`). Our `customer.deleted`
subscriber removes every remaining login identity (research R-09). Orders are not touched.

## Existing lists

The native customers list already distinguishes registered and guest customers
(`has_account`). Staff e-mail history for a customer: the existing
`GET /admin/catering/notifications?resource_id=<customer id>`.
