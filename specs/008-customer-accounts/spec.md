# Feature Specification: Optional Customer Accounts

**Feature Branch**: `008-customer-accounts`

**Created**: 2026-11-23

**Status**: Draft

**Input**: User description: "Optional customer accounts for the catering shop, per
constitution v2.5.0 and the manager's decisions of 2026-11-23 (docs/do-omowienia-z-managerem.md
section 6). Register with e-mail + password or Google, optional unticked marketing consent,
welcome e-mail instead of e-mail verification, password reset. Guest checkout unchanged. Logged-in
checkout prefilled; guest cart attached on login. Account page lists orders and on-request
requests placed while logged in, with term, fulfillment, totals, discount and invoice data. Edit
profile, password, saved invoice data, consent. No guest-order linking, no perks, deletion on
e-mail request by staff. Staff see in the Admin whether an order came from an account and the
customer's consent. Storefront UI is built in la-palette-garden from this feature's Store API
contract."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Customer creates an account and logs in (Priority: P1)

A customer who orders catering for company events wants an account, like in any other online
shop. They register with their e-mail, a password, first and last name (phone optional), may
tick a separate marketing consent box, and are logged in straight away. They receive a welcome
e-mail. Later they log in and out, and can reset a forgotten password through a link sent to
their e-mail.

**Why this priority**: everything else (prefilled checkout, order history) needs a logged-in
customer; this is the smallest slice that makes the shop "have accounts".

**Independent Test**: register through the Store API, log out, log in again, request a password
reset, set a new password with the link from the e-mail and log in with it.

**Acceptance Scenarios**:

1. **Given** no account for anna@example.com, **When** the customer registers with that e-mail,
   a password of at least 8 characters, first and last name, **Then** the account exists, the
   customer is logged in and a welcome e-mail is sent to that address.
2. **Given** the registration form, **When** the customer leaves the marketing consent box
   unticked, **Then** the account is created without consent; **When** they tick it, **Then** the
   consent and its date are stored.
3. **Given** an account already exists for the e-mail, **When** someone registers with it again,
   **Then** registration is refused with "Konto z tym adresem e-mail już istnieje. Zaloguj się
   (także przez Google) albo zresetuj hasło." and no account is changed.
4. **Given** an account, **When** the customer logs in with a wrong password, **Then** login is
   refused with a message that does not reveal whether the e-mail has an account.
5. **Given** a password reset request for any e-mail, **When** it is submitted, **Then** the
   customer always sees the same confirmation, and only an e-mail with an account receives a
   reset link, valid for a limited time and usable once.
6. **Given** a logged-in customer, **When** they log out, **Then** account pages are no longer
   accessible in that browser.

---

### User Story 2 - Logged-in customer orders faster (Priority: P1)

A logged-in customer adds products, goes to checkout and finds their contact data (and saved
company invoice data, if any) already filled in. A cart they started before logging in is kept
and becomes theirs. They can save invoice data and a delivery address to the account for next
time. The order (or on-request request) is linked to their account.

**Why this priority**: the visible benefit of an account at checkout; without it the account is
only a login form.

**Independent Test**: as a guest add a product, log in, check the same cart is now the
customer's; place an order and check it is linked to the customer and carries the prefilled data.

**Acceptance Scenarios**:

1. **Given** a guest cart with two products, **When** the customer logs in, **Then** the same cart
   with the same products belongs to the customer and nothing is lost.
2. **Given** a logged-in customer with saved invoice data, **When** they reach the contact step,
   **Then** e-mail, name, phone and invoice data are prefilled and can be changed for this order.
3. **Given** a logged-in customer, **When** they tick "Zapisz dane do faktury w koncie" and place
   the order, **Then** the invoice data on the account is replaced with the data from this order.
4. **Given** a logged-in customer, **When** they place an order or send an on-request request,
   **Then** it is linked to their account; all order rules (minimum value, term, zones, capacity)
   apply exactly as for a guest.
5. **Given** a guest, **When** they go through checkout or send an on-request request, **Then**
   nothing asks them to log in or register and the flow is unchanged.

---

### User Story 3 - Customer sees their orders and requests (Priority: P2)

On the account page the customer sees a list of the orders and on-request requests placed
while logged in, newest first, each with number, date placed, status, the pickup or delivery
date and window, fulfillment method (pickup / delivery address), and total. Opening one shows
products, quantities, prices, discount, delivery cost, invoice data and notes.

**Why this priority**: the main reason customers open an account after ordering; it also
replaces asking staff "what did I order".

**Independent Test**: place one order and one on-request request as a logged-in customer, then
read the list and the details through the Store API and compare with the order.

**Acceptance Scenarios**:

1. **Given** a customer with an order for pickup on 12.12.2026 10:00–11:00 with a discount and
   invoice, **When** they open its detail, **Then** they see the term, the discount line, the
   invoice data and the total exactly as on the order confirmation.
2. **Given** a pending on-request request, **When** the customer opens the list, **Then** it shows
   as a request with its state ("czeka na potwierdzenie kuchni", "potwierdzone — zapłać do …",
   "odrzucone", "wygasło") and, when confirmed, the way to pay.
3. **Given** staff rescheduled an order, **When** the customer opens it, **Then** the new term is
   shown.
4. **Given** customer A, **When** they ask for an order or request of customer B or of a guest
   (by any identifier), **Then** nothing is returned and no data of B is revealed.
5. **Given** orders placed as a guest with the same e-mail before registering, **When** the
   customer opens the list, **Then** those orders are not listed.

---

### User Story 4 - Customer manages account data (Priority: P2)

The customer edits first name, last name and phone, changes the password (giving the current
one), edits or removes saved invoice data and delivery address, and switches marketing consent
on or off. The account page explains how to have the account deleted.

**Why this priority**: required for a credible account and for GDPR (consent withdrawal,
deletion information), but needed only after accounts exist.

**Independent Test**: change each field through the Store API and read it back; withdraw consent
and check the stored consent state and date.

**Acceptance Scenarios**:

1. **Given** a customer with consent, **When** they switch it off, **Then** consent is stored as
   withdrawn with the date; switching it on again stores a new consent date.
2. **Given** a password change, **When** the current password is wrong, **Then** it is refused;
   when right, the new password works and the old one does not.
3. **Given** the account page, **Then** it shows "Aby usunąć konto, napisz na
   catering@lapalettegarden.pl z adresu przypisanego do konta. Usuniemy je w ciągu 30 dni;
   złożone zamówienia zostają w naszej dokumentacji księgowej."

---

### User Story 5 - Login and registration with Google (Priority: P3)

The customer chooses "Zaloguj się przez Google", confirms in Google and is logged in. On first
use an account is created from the Google name and e-mail; marketing consent is not ticked (they
can switch it on in the account). If an account with that e-mail already exists (created with a
password), Google logs them into that same account.

**Why this priority**: convenience; e-mail/password already covers everyone, and Google needs
setup in the company's Google Workspace first.

**Independent Test**: on staging with the Google client configured, log in with a Google
account for a new e-mail (account created, welcome e-mail sent) and for an e-mail that already
has a password account (same account, same order history).

**Acceptance Scenarios**:

1. **Given** no account for the Google e-mail, **When** the customer logs in with Google,
   **Then** an account is created with name and e-mail from Google, they are logged in and a
   welcome e-mail is sent.
2. **Given** a password account for the same e-mail, **When** the customer logs in with Google,
   **Then** they are logged into that existing account; the password keeps working.
3. **Given** an account created with Google only, **When** the customer uses "Nie pamiętam
   hasła" for that e-mail, **Then** they see the usual confirmation but no e-mail is sent; such an
   account logs in with Google only (research R-03).
4. **Given** the customer cancels in Google or Google returns an error, **Then** they come back to
   the login page with "Nie udało się zalogować przez Google. Spróbuj ponownie albo zaloguj się
   e-mailem." and are not logged in.

---

### User Story 6 - Staff see accounts in the Admin and delete on request (Priority: P3)

Staff see on an order whether it was placed by a logged-in customer or a guest, and on the
customer whether they gave marketing consent and when. When a customer asks by e-mail to delete
their account, staff delete it in the Admin; the customer can no longer log in, and their orders
stay with the order data needed for accounting.

**Why this priority**: operations and GDPR; low volume, so a plain Admin action is enough.

**Independent Test**: place an order as a logged-in customer and as a guest and check the Admin
marking; delete the account in the Admin and check login fails while the order is still there.

**Acceptance Scenarios**:

1. **Given** an order from a logged-in customer, **When** staff open it, **Then** they see it was
   placed from an account and can open the customer.
2. **Given** a customer with marketing consent, **When** staff open the customer, **Then** they
   see consent "tak" with its date; without consent, "nie".
3. **Given** staff delete an account, **Then** the customer cannot log in (neither with password
   nor Google), the account's saved data (profile, invoice data, address, consent) is gone, and
   the customer's orders remain intact; registering again with that e-mail creates a new, empty
   account.

---

### Edge Cases

- Registration with an e-mail that was used for guest orders: allowed; those orders stay
  unlinked (FR-021).
- Someone not logged in orders with the e-mail of an existing account: the order lands in that
  account (FR-021); the confirmation e-mail goes to that address in any case.
- Someone registers with e-mail and password for an address that already has a Google-only
  account: refused as a duplicate (US1 scenario 3); they log in with Google.
- Customer logs in while a cart from an earlier session on another device exists: the cart in
  the current browser is the one used; carts are not merged between devices.
- Customer logs in with a cart that has a discount code or a chosen term: the cart keeps them;
  all rules are re-checked at payment as today.
- Customer logs out with a non-empty cart: the browser starts with an empty cart; the cart is
  not shown to the next person using the browser.
- Session expired during checkout: the customer is asked to log in again or can continue as a
  guest; the cart is not lost.
- Customer changes e-mail on an order at checkout to a different address: the order uses that
  address for e-mails, but stays linked to the account.
- Changing the account's login e-mail is not offered (customer asks staff); see Assumptions.
- Repeated failed logins or mass registrations: limited by the rate-limit rule at the
  storefront's edge (FR-024), not by the backend.
- Welcome or reset e-mail fails to send: the account is still created; the failed e-mail is
  retried like other transactional e-mails.
- A deleted customer's session is still open in a browser: the next request is refused and the
  customer is logged out.
- Outside production, e-mails go only to the allowlist (as for all transactional e-mails).

## Requirements *(mandatory)*

### Functional Requirements

**Registration, login, password**

- **FR-001**: Customers MUST be able to register with e-mail, password (minimum 8 characters),
  first name and last name; phone is optional. E-mail is compared case-insensitively.
- **FR-002**: Registration MUST offer a separate, unticked marketing consent; the account MUST
  be created whether or not it is ticked. When given, the consent and the date it was given
  MUST be stored.
- **FR-003**: Registration MUST be refused when an account with the e-mail already exists, with
  the message from US1 scenario 3. E-mail ownership is not verified.
- **FR-004**: After registration (by password or Google) the system MUST send a welcome e-mail
  containing a line for people who did not create the account (text in Assumptions → texts).
- **FR-005**: Customers MUST be able to log in and log out. A login session MUST last up to
  30 days unless the customer logs out.
- **FR-006**: Failed login and password reset responses MUST NOT reveal whether an e-mail has an
  account.
- **FR-007**: Customers MUST be able to reset a forgotten password through a link e-mailed to the
  account address; the link MUST expire (15 minutes) and work once.
- **FR-008**: Logged-in customers MUST be able to change their password by giving the current one.

**Google**

- **FR-009**: Customers MUST be able to log in with Google. A first Google login for an e-mail
  without an account MUST create one from Google's name and e-mail, without marketing consent.
- **FR-010**: A Google login for an e-mail that already has an account MUST log into that account
  (Google confirms ownership of the address); the existing password remains valid.

**Checkout and cart**

- **FR-011**: Checkout, on-request requests and order confirmation MUST work for guests exactly as
  before; nothing in them MAY require an account.
- **FR-012**: When a customer logs in or registers, the cart currently in that browser MUST be
  assigned to the customer with all its contents (items, discount code, term, address).
- **FR-013**: For a logged-in customer the contact step MUST be prefilled from the account
  (e-mail, first name, last name, phone, saved invoice data, saved delivery address); the
  customer MAY change them for the order.
- **FR-014**: At checkout a logged-in customer MUST be able to save the order's invoice data and
  delivery address to the account (replacing what was saved).
- **FR-015**: Orders and on-request requests placed while logged in MUST be linked to the
  customer. All order rules (minimum value, lead time, blocked dates, capacity, zones, discount
  conditions) MUST be enforced identically for guests and customers.

**Account page**

- **FR-016**: A logged-in customer MUST be able to list their orders and on-request requests,
  newest first, with number, date placed, status, term (date and window), fulfillment method
  (pickup or delivery address) and total.
- **FR-017**: The order detail MUST show products, quantities, prices, discount (code and amount),
  delivery cost, total, term, fulfillment, invoice data and customer notes — the same values as
  the order confirmation and e-mails, including a term changed by staff.
- **FR-018**: A request in the list MUST show its state (awaiting kitchen, confirmed with payment
  deadline and the way to pay, declined, expired, cancelled for non-payment) consistent with the
  request status page.
- **FR-019**: Customers MUST be able to edit first name, last name and phone, edit or remove
  saved invoice data and delivery address, and switch marketing consent on and off (each change
  of consent stores its date).
- **FR-020**: The account page MUST show how to request account deletion (text in US4
  scenario 3).

**Privacy and isolation**

- **FR-021**: Orders placed as a guest before the account existed MUST NOT appear in the
  account registered later with the same e-mail. A guest order placed after registration with
  the account's e-mail is attached to that account (Medusa behaviour, research R-05); the
  account owner receives that order's e-mails anyway.
- **FR-022**: A customer MUST only ever receive their own account data, orders and requests;
  any request for another customer's or a guest's data MUST return nothing and reveal nothing.
- **FR-023**: Catalog pages MUST stay as fast and cacheable as today; login state MUST NOT make
  them per-user.
- **FR-024**: Protection against brute-force login and mass registration MUST be a rate-limit
  rule at the storefront's edge on the login, registration and password reset pages
  (configuration, not code in this repository).

**Admin**

- **FR-025**: Staff MUST see on an order whether it was placed from an account or as a guest, and
  be able to open the customer.
- **FR-026**: Staff MUST see a customer's marketing consent (yes/no and date).
- **FR-027**: Staff MUST be able to delete a customer account in the Admin. After deletion the
  customer cannot log in by any method, the account's saved data is removed, the orders and
  their order data remain, and the e-mail can be used to register a new, empty account.

**E-mails**

- **FR-028**: Welcome and password reset e-mails MUST be sent through the existing transactional
  e-mail setup (same sender, layout, retries and non-production allowlist) and listed in the
  e-mail history like other e-mails.

### Key Entities

- **Customer account**: a registered customer — e-mail (unique among accounts), first name, last
  name, optional phone, login methods (password, Google), marketing consent (given / withdrawn
  and date), saved invoice data, saved delivery address. Guest checkouts keep creating guest
  customer records that are not accounts.
- **Login identity**: a way to log in to an account — e-mail + password or a Google identity;
  one account may have both.
- **Saved invoice data**: company name, NIP and company address used to prefill the invoice
  fields at checkout.
- **Saved delivery address**: one address used to prefill delivery at checkout.
- **Order / on-request request** (existing): gains a link to the customer account when placed
  while logged in; nothing else changes.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A new customer can create an account in under 1 minute, and a returning customer
  can log in in under 15 seconds.
- **SC-002**: A logged-in customer with saved data completes the contact step without typing
  anything (all fields prefilled) in 100% of test runs.
- **SC-003**: 100% of orders and requests placed while logged in appear in the customer's
  account within 5 seconds, with the same term, totals and invoice data as the confirmation.
- **SC-004**: In tests, 0 responses return another customer's or a guest's orders or data.
- **SC-005**: Guest checkout has no additional steps compared with today (same number of steps
  and required fields).
- **SC-006**: Catalog page load performance is unchanged (Core Web Vitals stay "good").
- **SC-007**: Staff can delete an account on request in under 2 minutes in the Admin.

## Assumptions

- Accounts are for everyone (private customers and companies); no perks or company prices.
- E-mail ownership is not verified at registration (manager decision); hence guest orders are
  not linked (FR-021). Google logins are trusted to own their e-mail (FR-010).
- Changing the account's e-mail is not offered in the account; the customer asks staff. Staff
  change it in the Admin.
- One saved invoice data set and one saved delivery address per account are enough.
- Session length 30 days, matching the cart cookie; reset links valid 15 minutes.
- Account deletion is a staff action (no self-service), within one month of the e-mail request.
  Order data needed for accounting stays on the orders.
- Privacy policy and terms: placeholder on staging, final text from the manager before accounts
  go live in production (constitution IV). Until then accounts may be hidden in production.
- The Google OAuth client is set up by the Google Workspace administrator from instructions
  written in this feature's quickstart.
- The rate-limit rule (FR-024) is configured in the storefront hosting's firewall; if the plan
  lacks it, accounts launch without it and logs are watched.
- The storefront UI (login, registration, account pages, prefill) is built in la-palette-garden
  from this feature's Store API contract; this repository delivers the backend, e-mails and
  Admin changes.
- **Customer-facing texts to approve** (to be listed in docs/do-omowienia-z-managerem.md §6):
  - welcome e-mail, subject "Witamy w La Palette Garden – Catering", with the line "Jeśli to
    nie Ty zakładałeś konto, napisz do nas na catering@lapalettegarden.pl.";
  - password reset e-mail, subject "Ustaw nowe hasło", "Link jest ważny 15 minut. Jeśli nie
    prosiłeś o zmianę hasła, zignoruj tę wiadomość.";
  - marketing consent: "Chcę otrzymywać e-mailem informacje o ofertach i nowościach La Palette
    Garden. Zgodę mogę wycofać w każdej chwili w koncie.";
  - messages from US1 scenario 3, US4 scenario 3 and US5 scenario 4.
