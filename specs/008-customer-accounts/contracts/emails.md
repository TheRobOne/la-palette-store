# E-mail contract: customer accounts

Same rules as [006 emails.md](../../006-transactional-emails/contracts/emails.md): shared layout,
sender `EMAIL_FROM`, `sendEmail` with an idempotency key, retries, non-production allowlist,
history in `GET /admin/catering/notifications?resource_id=<customer id>`. Texts need the
manager's approval (docs/do-omowienia-z-managerem.md §6).

| Template | Trigger | Subject | Must contain |
|---|---|---|---|
| `customer-welcome` | `customer.created` with `has_account: true` (password or Google); key `customer-welcome:<customer id>`, resource `customer` | `Witamy w La Palette Garden – Catering` | greeting with first name, link to the account `/catering/konto` and to the shop, "Jeśli to nie Ty zakładałeś konto, napisz do nas na catering@lapalettegarden.pl." |
| `password-reset` | `auth.password_reset` with `actor_type: "customer"`; key `password-reset:<token jti>`, resource `customer` (id looked up by e-mail; `auth` when none) | `Ustaw nowe hasło` | button "Ustaw nowe hasło" → `STOREFRONT_URL/catering/konto/nowe-haslo?token=<token>&email=<email>`, "Link jest ważny 15 minut. Jeśli nie prosiłeś o zmianę hasła, zignoruj tę wiadomość." |

- The reset token is a credential: it is put in the link only, never logged. In the logged-only
  mode (no `RESEND_API_KEY`) the log line shows the template and recipient, not the link.
- No staff e-mail for new accounts.
- Admin users' password reset (`actor_type: "user"`) is not handled by this subscriber.
