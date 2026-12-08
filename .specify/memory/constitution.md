<!--
Sync Impact Report
==================
Version change: 2.4.1 → 2.5.0
Bump rationale: MINOR — materially expanded guidance: optional customer accounts (manager
decisions 2026-11-23, docs/do-omowienia-z-managerem.md section 6). No principle removed or
redefined; guest checkout stays.

Modified principles:
- II. Event-Catering Ordering UX — optional account (e-mail + password or Google), never
  required; prefilled checkout; account lists orders/requests placed while logged in; no
  guest-order linking, no e-mail verification (welcome e-mail instead), no account perks.
- IV. Food & Consumer-Law Transparency — marketing consent (separate, unticked, dated);
  account deletion on e-mail request within one month, orders kept; privacy policy and terms
  cover accounts before production.
- VI. Tested Critical Commerce Paths — registration/login, own-data isolation, guest cart
  attached on login.
- VIII. Backend as Source of Truth & Store API Contracts — backend decides order ownership;
  Store API never exposes another customer's data.

Changed sections:
- Technology Stack & Constraints → Store API client (customer token server-side in an
  httpOnly cookie scoped to /catering; catalog stays static) and new Customer authentication
  bullet (Medusa Auth module: emailpass + Google; no third-party identity service; Vercel
  Firewall rate limit; Google OAuth client in the company Google Workspace).

Added sections: none
Removed sections: none
Follow-up TODOs: none.

Documents requiring updates:
- ⚠ specs/008-customer-accounts/* — to be written against this wording.
- ⚠ la-palette-garden src/catering/AGENTS.md — cookies section ("the only cookie file",
  `_medusa_cart_id`) must add the customer auth cookie and the logged-in cart rules.
- ⚠ apps/backend/AGENTS.md "E-mails" — add the auth e-mails (password reset, welcome) when
  008 is implemented.
- ✅ .specify/templates/* — read principles at runtime; no change needed.
-->

# La Palette Store Constitution

## Core Principles

### I. Medusa-Native Commerce

- The backend MUST be built on the latest stable release of Medusa (v2 line) available when a
  feature's plan is written; the exact version MUST be pinned in `package.json` and lockfile.
- Custom business logic (e.g. per-guest portions, delivery slots, lead-time rules) MUST be
  implemented through Medusa extension points: custom modules, workflows, subscribers,
  API routes, links, and Admin widgets/routes. Forking or patching Medusa core is prohibited.
- Standard commerce concerns (products, pricing, carts, orders, customers, payments,
  fulfillment, regions, taxes) MUST use Medusa's built-in modules before any custom code is
  written; a custom replacement requires a written justification in the feature plan.
- Medusa major/minor upgrades MUST follow the official upgrade guide and be done in a dedicated
  change, never bundled with feature work.

Rationale: staying on Medusa's supported extension surface keeps the store upgradeable and
avoids maintaining a private fork of the commerce engine.

### II. Event-Catering Ordering UX (Megusta-inspired)

The shopping experience MUST follow the UX patterns of https://megustacatering.pl/, adapted
to our catalog. This principle binds the storefront in la-palette-garden (`/catering`) as a
business requirement, even though its code lives outside this repository:

- Customers MUST be able to browse by category/occasion (e.g. finger food, sets/boxes,
  hot dishes, desserts, drinks) and see price, portion size and minimum order quantity on
  product cards without opening the product page.
- Products MUST support catering-specific quantities: minimum order quantity, quantity steps,
  and sets priced per piece, per portion or per person, clearly labelled.
- At launch the customer chooses between two fulfillment methods in a dedicated
  "fulfillment method" step of checkout: in-person pickup at the La Palette Garden venue, or
  city delivery to an address in a delivery zone. Delivery zones are lists of full Polish
  postal codes (XX-XXX); zones, their postal codes and delivery prices MUST be editable by
  staff in the Admin without a deploy.
- Checkout MUST collect the event date and time slot for the chosen method (pickup window or
  delivery window) and, for delivery, the delivery address; the backend MUST enforce the
  minimum order lead time, blocked dates and daily capacity limits per method
  (Principle VIII), and the storefront MAY repeat these checks to give early feedback.
- A minimum order value applies regardless of the fulfillment method. It MUST be configurable
  by staff without a deploy (launch value: 100 zł gross), validated before payment and shown
  to the customer in the cart, not only at the final step.
- The delivery zone and delivery cost MUST likewise be validated before payment and
  communicated in the cart, as soon as the customer gives a postal code.
- A delivery address outside every zone MUST NOT be rejected outright: it goes through the
  on-request path below, and staff set the delivery cost when confirming.
- The customer MAY request a company invoice (NIP and company name/address). Invoice data
  MUST be saved on the order and visible to staff in the Admin.
- The path from landing page to placed order MUST remain short: product → cart → checkout
  (contact, fulfillment method, date/slot, payment) → confirmation, with guest checkout
  allowed. An account MUST never be required to order or to send an on-request request.
- **Customer accounts** are optional: the customer MAY register and log in with e-mail and
  password or with Google. For a logged-in customer the checkout MUST be prefilled from the
  account (contact data, saved company invoice data), and the account MUST list the orders and
  on-request requests placed while logged in. Rules:
  - orders placed as a guest before registering are NOT linked to the account (linking needs
    proof of e-mail ownership and is out of scope until e-mail verification exists);
  - registration does not verify the e-mail address; a welcome e-mail is sent instead;
  - an account gives no perks (discounts, company prices) until a feature adds them.
- **On-request terms**: staff MAY mark pickup or delivery windows (e.g. days the kitchen does
  not normally work) as requiring confirmation; a delivery address outside every zone always
  requires confirmation. For such an order the path is: product → cart → checkout
  (contact, fulfillment method, date/slot) → request sent without payment → staff confirm or
  decline → after confirmation the customer pays for that order → paid order. Rules:
  - the storefront MUST show clearly, before the customer sends anything, that the term
    requires the kitchen's confirmation and that payment happens only after it;
  - a request is not a binding order; the order becomes final only once paid, and the
    payment step after confirmation is subject to the same consumer-law requirements as the
    standard checkout (Principle IV);
  - a request takes a place in the daily capacity from the moment it is sent; no staff
    response within the configured time, or no payment within the configured time after
    confirmation, MUST automatically release it and inform the customer;
  - staff confirm or decline only (for an out-of-zone address, confirming includes setting
    the delivery cost); proposing another term is out of scope;
  - which windows are on request, their minimum lead time, the staff response time and the
    payment time (launch values 24 h and 24 h) MUST be editable in the Admin without a deploy.

Rationale: event catering is ordered by date and headcount, not by single items; the UX must
prevent orders that the kitchen cannot fulfil.

### III. La Palette Garden Brand Fidelity

- Visual design (colour palette, typography, imagery style, spacing, tone of voice) MUST be
  derived from https://www.lapalettegarden.pl/, whose source lives in the company-owned repo
  `/Users/maciejrusek/git/la-palette-garden` (theme in `src/app/globals.css`, assets in
  `public/`). The shop UI (`src/catering` in la-palette-garden) MUST consume that site's
  existing design tokens as the single theme source; a copied or parallel token set is
  prohibited, as are hard-coded colours, fonts or spacing values in components.
- UI components MUST be built from a shared component library consuming those tokens so that a
  brand change is a token change, not a component rewrite.
- La Palette Garden is our own company: its logos, photos and brand assets MAY be reused
  directly and SHOULD be taken from the brand repo rather than scraped from the live site.
- Food photography MUST be high quality and served through optimised, responsive images;
  placeholder or stock-looking imagery MUST NOT ship to production.
- https://megustacatering.pl/ is a UX reference only; its logos, photos and copy MUST NOT be
  copied.

Rationale: the store is a sales channel for the La Palette Garden brand and must feel like the
same place; reusing our own assets keeps it consistent while third-party content stays out.

### IV. Food & Consumer-Law Transparency

- Every food product MUST display ingredients and the 14 EU allergens (Regulation (EU)
  No 1169/2011), plus dietary labels (vegetarian, vegan, gluten-free, etc.) where applicable.
- Prices MUST be shown in PLN as gross amounts (VAT included); delivery costs MUST be
  disclosed before the order is placed (for an on-request delivery, before payment).
- The store MUST comply with Polish consumer law and GDPR (RODO): terms of service, privacy
  policy, cookie consent, explicit order-with-payment-obligation button, and clear
  cancellation rules for perishable, date-bound goods.
- Customer personal data MUST be collected only as needed for fulfilment and stored only in
  Medusa or explicitly approved processors.
- Marketing consent MAY be collected at registration only as a separate, unticked checkbox,
  with the date of consent stored; it MUST NOT be a condition of creating an account.
- An account is deleted on the customer's e-mail request, by staff in the Admin, within one
  month. Orders are kept (accounting duty); the account and its personal data are removed.
- The privacy policy and terms MUST cover customer accounts before accounts are enabled in
  production; a placeholder is allowed outside production.

Rationale: selling food online carries legal disclosure obligations; allergen errors are a
health risk, not just a bug.

### V. Mobile-First Performance & Accessibility

- These rules bind the storefront in la-palette-garden (`lapalettegarden.pl/catering`).
- The storefront MUST be designed mobile-first and be fully usable from 360 px width upward.
- Production pages MUST meet Core Web Vitals "good" thresholds (LCP ≤ 2.5 s, INP ≤ 200 ms,
  CLS ≤ 0.1) on a mid-range mobile device profile.
- The storefront MUST meet WCAG 2.2 level AA (contrast, keyboard navigation, focus states,
  labelled form fields, alt text for product images).
- Product and category pages MUST be server-rendered with SEO metadata and structured data
  (schema.org Product/Offer).
- The primary language is Polish; all customer-facing text MUST be externalised to allow
  future translations.

Rationale: most catering orders are browsed on phones; slow or inaccessible pages lose orders.

### VI. Tested Critical Commerce Paths

- Automated tests MUST cover: price and total calculation, minimum quantity/order value rules,
  lead-time and pickup/delivery-slot validation, delivery zone matching and delivery cost,
  and the full checkout-to-order flow for both pickup and delivery, and — for
  on-request terms — sending a request, staff confirmation, staff decline, expiry of an
  unanswered request and expiry of a confirmed but unpaid order, each including the release of
  capacity — and, for customer accounts, registration and login with e-mail and password, that
  a customer can read only their own orders, requests and data, and that a cart started as a
  guest is attached to the customer on login.
- Custom Medusa modules and workflows MUST have integration tests using Medusa's testing
  tooling; the checkout-to-order flow MUST have an end-to-end test through the Store API
  (HTTP integration tests) against a seeded database, including rejection of orders that
  break the order rules of Principle VIII. Browser-level end-to-end tests of the storefront
  belong to la-palette-garden.
- A change touching a critical path MUST NOT be merged with failing or skipped tests.
- Integration and end-to-end tests MAY run locally against the dev database instead of in CI
  (see Development Workflow); they MUST be run and pass before merging any change that
  touches a critical path, and the result MUST be noted in the change description.

Rationale: a broken checkout or wrong delivery date directly costs money and customer trust.

### VII. Simplicity First

- This is a very small shop developed and operated by one person. Every spec and plan MUST
  choose the simplest solution that meets the requirements.
- Every additional service, tool, dependency or infrastructure layer (queues, caches,
  containers, extra environments, extra CI jobs, abstractions) MUST be justified in the
  plan's Complexity Tracking with the simpler alternative that was rejected.
- Features MUST NOT be built for hypothetical future scale; capacity is added when a
  measured need appears (e.g. Redis at production launch).

Rationale: one developer's time is the scarcest resource; every moving part must pay for
itself.

### VIII. Backend as Source of Truth & Store API Contracts

- The backend is the single source of truth for order rules: minimum order value, lead time,
  blocked dates, daily capacity limits, catering quantities (minimum quantity, quantity
  steps), delivery zones and delivery costs. The backend MUST reject an order that violates
  any of them regardless of what the storefront sent or validated.
- The backend is also the single source of truth for the state of on-request terms
  (requested → confirmed → paid, or declined / expired): it MUST decide which windows require
  confirmation, accept a request only for such a window, hold its capacity, enforce the
  response and payment deadlines, and refuse payment for a request that was not confirmed or
  whose payment time has passed.
- The backend is the single source of truth for which orders and requests belong to a
  customer account; the Store API MUST NOT return another customer's orders, requests or
  personal data, whatever identifiers the storefront sends.
- The storefront MAY validate the same rules for UX, but MUST NOT be the only place a rule is
  enforced, and MUST NOT hard-code rule values the backend can provide.
- Every feature that adds or changes Store API behaviour (routes, request/response shapes,
  error codes, cart/order metadata) MUST describe it in its `specs/<feature>/contracts/`
  documents. These contracts are the only API documentation for la-palette-garden, which does
  not use Spec Kit, and MUST be written so they can be implemented without reading backend
  code.
- Breaking Store API changes MUST be flagged as breaking in the contract and coordinated with a
  matching change in la-palette-garden before deployment.

Rationale: the storefront lives in another repository with its own release cycle; only the
backend can guarantee the kitchen never receives an order it cannot fulfil, and only written
contracts keep two repositories in sync.

## Technology Stack & Constraints

- **Backend**: Medusa (latest stable v2), Node.js LTS, TypeScript in strict mode, PostgreSQL.
  Redis (event bus, workflow engine, locking, cache) is REQUIRED only in production; local
  development and staging use Medusa's built-in in-memory modules.
- **Repository scope**: this repository is the Medusa backend only (Store API + Admin). It
  MUST NOT contain a customer-facing storefront.
- **Store API client**: the storefront is built in the la-palette-garden repository (company
  website, Next.js) under `lapalettegarden.pl/catering`, in a dedicated `src/catering`
  module. It MUST call the Store API with `@medusajs/js-sdk` only on the server (Server
  Components / Server Actions), authenticated with a publishable API key and, for a
  logged-in customer, the customer's auth token. The token MUST be kept only server-side, in
  an httpOnly cookie scoped to `/catering`; catalog pages MUST stay static (login state is read
  client-side after mount, like the cart counter).
- **Customer authentication**: Medusa's Auth module with the built-in e-mail/password
  (`emailpass`) and Google providers. A third-party identity service (Auth0, Clerk, etc.) is
  out of scope under Principle VII. The Google OAuth client is created in the company's Google
  Workspace. Protection against brute-force login and sign-up abuse is a rate-limit rule in
  the Vercel Firewall on the login and registration pages, not custom code.
- **Client SDK version alignment**: the `@medusajs/js-sdk` and `@medusajs/types` versions in
  la-palette-garden MUST match the Medusa version pinned in this repository; a Medusa upgrade
  here requires a coordinated upgrade in la-palette-garden.
- **Infrastructure & Hosting**: the backend, PostgreSQL and (in production) Redis are hosted on
  Railway; the production backend is served at `api.lapalettegarden.pl`. PostgreSQL is hosted
  on Railway in every environment, including local development. Dev and staging MUST use
  separate databases, and local development MUST never connect to the staging (or
  production) database. Docker MUST NOT be required on the developer's machine. The frontend
  (la-palette-garden, `lapalettegarden.pl`) is hosted on Vercel on a plan that permits
  commercial use (the Hobby plan does not).
- **Admin**: Medusa Admin, extended with widgets/routes for catering operations (pickup/delivery
  calendar, capacity, minimum order value, invoice data, allergen data) rather than a separate
  admin app.
- **Fulfillment**: in-person pickup at the venue through Medusa's native pickup fulfillment
  set, and city delivery through a separate shipping fulfillment set whose price comes from
  delivery zones defined as lists of full Polish postal codes (XX-XXX), kept in the catering
  module and editable in the Admin (Medusa `zip` geo zones also require an exact city match,
  which fails for villages sharing a postal code — specs/007-delivery-zones research R-01).
  Delivery MUST NOT change the pickup setup. Distance-based pricing (geocoding, map APIs) is out of scope
  unless justified under Principle VII.
- **Payments**: the primary payment provider is Przelewy24 (BLIK, fast bank transfers, cards),
  integrated as a Medusa payment provider module with webhook-based payment confirmation.
  Another Polish payment intermediary MAY be added or substituted only through the same
  payment provider interface, without changes to checkout business logic.
- **Currency/Region**: a Poland region with PLN and Polish VAT rates configured in Medusa.
- **Secrets**: credentials MUST come from environment variables; secrets MUST NOT be committed.
- New runtime dependencies MUST be justified in the feature plan; prefer Medusa-ecosystem or
  well-maintained packages.
- **Latest major versions (ALWAYS)**: every framework, library and tool (Medusa, Next.js,
  React, TypeScript, Node.js LTS, Tailwind, test tooling, etc.) MUST be used in its latest
  stable major version. This applies both when a dependency is first added and on an ongoing
  basis:
  - Each feature plan MUST verify current latest majors against the registry, not rely on
    memory, older repos or examples.
  - When a new stable major is released, an upgrade MUST be planned as a dedicated change and
    completed before new feature work builds on the outdated major.
  - Staying on an older major is allowed only when the latest major is incompatible with Medusa
    or another required dependency; the blocker MUST be documented in the plan's Complexity
    Tracking and revisited at the next upgrade review.
  - Pre-release versions (alpha, beta, RC, canary) MUST NOT be used in production.
  - Exact versions remain pinned via the lockfile for reproducible builds.
- **Knowledge sources**: technical decisions about Medusa MUST be based on the public
  documentation at docs.medusajs.com and the npm registry. Paid Medusa services (e.g. the
  documentation MCP server) are not used.

## Development Workflow & Quality Gates

- Every feature follows the Spec Kit flow: specify → (clarify) → plan → tasks → implement.
  Each plan MUST include a Constitution Check against the principles above.
- CI MUST stay minimal and MUST NOT require a database or any external service: it runs
  linting, type checking (`tsc --noEmit`), unit tests and production builds, and all of them
  MUST pass before merge.
- Integration tests (Medusa test utilities) and end-to-end tests run locally against the dev
  database and MUST pass before merging changes that touch critical paths (Principle VI).
- UI changes MUST be checked against the design tokens and the reference UX flow; the
  self-review verifies there are no hard-coded brand values.
- A feature changing the Store API MUST include its contract in `specs/<feature>/contracts/`
  (Principle VIII) before implementation starts.
- A Medusa upgrade MUST be accompanied by a coordinated upgrade of `@medusajs/js-sdk` and
  `@medusajs/types` in la-palette-garden.
- Database schema changes MUST ship as Medusa migrations and be reversible or accompanied by a
  documented rollback plan.
- Changes are merged via pull request after a self-review by the developer using a
  constitution compliance checklist (Principles I–VIII, stack and workflow rules). An
  automated code review MAY be used in addition; it does not replace the self-review.

## Governance

- This constitution supersedes other project practices and conventions. Where a spec, plan or
  task conflicts with it, the constitution wins until it is amended.
- Amendments are made via `/speckit-constitution`, recorded in a pull request with a rationale,
  and MUST update the version below.
- Versioning follows semantic versioning: MAJOR for removing or redefining a principle, MINOR
  for adding a principle/section or materially expanding guidance, PATCH for clarifications
  and wording.
- Every plan's Constitution Check and every self-review MUST verify compliance; any deviation
  MUST be listed in the plan's Complexity Tracking with justification and a simpler
  alternative that was rejected.
- Principles II–V and VIII also bind la-palette-garden's shop module; that repository's
  AGENTS.md MUST reference this constitution rather than restate it.
- Compliance is reviewed at each Medusa upgrade and at least once per quarter.

**Version**: 2.5.0 | **Ratified**: 2026-09-28 | **Last Amended**: 2026-11-23
