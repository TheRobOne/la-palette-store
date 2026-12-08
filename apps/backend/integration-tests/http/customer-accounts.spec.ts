import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, generateJwtToken, Modules } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import seed from "../../src/scripts/seed"
import { addDays, warsawToday } from "../../src/modules/catering/scheduling/time"
import { CATERING_MODULE } from "../../src/modules/catering"
import type CateringModuleService from "../../src/modules/catering/service"
import { loadOrderEmailData } from "../../src/lib/emails/data"

// specs/008-customer-accounts — contracts/store-api.md, contracts/emails.md.
// "test-mini-tarta-cytrynowa" costs 12 zł gross; the store minimum is 100 zł.

type ErrorResponse = { response: { status: number; data: Record<string, unknown> } }
type Notification = { to: string; template: string; resource_id: string; data: Record<string, unknown> }

const PASSWORD = "dobre-haslo-123"

medusaIntegrationTestRunner({
  testSuite: ({ api, getContainer }) => {
    let headers: { "x-publishable-api-key": string }
    let regionId: string
    let variantId: string
    let container: MedusaContainer

    beforeEach(async () => {
      container = getContainer()
      process.env.APP_ENV = "local"
      await seed({ container } as never)
      const query = container.resolve(ContainerRegistrationKeys.QUERY)
      const { data: apiKeys } = await query.graph({
        entity: "api_key",
        fields: ["token"],
        filters: { title: "Storefront" },
      })
      headers = { "x-publishable-api-key": apiKeys[0].token }
      const { data: regions } = await query.graph({
        entity: "region",
        fields: ["id"],
        filters: { name: "Polska" },
      })
      regionId = regions[0].id
      const { data: products } = await query.graph({
        entity: "product",
        fields: ["variants.id"],
        filters: { handle: "test-mini-tarta-cytrynowa" },
      })
      variantId = products[0].variants[0].id
    })

    const fail = (e: ErrorResponse) => e.response

    const authed = (token: string) => ({ headers: { ...headers, authorization: `Bearer ${token}` } })

    const login = async (email: string, password = PASSWORD) => {
      const { data } = await api.post("/auth/customer/emailpass", { email, password })
      return data.token as string
    }

    /** contracts/store-api.md §1 steps 1–3. */
    const registerCustomer = async (
      email: string,
      data: Record<string, unknown> = { first_name: "Anna", last_name: "Nowak" }
    ) => {
      const {
        data: { token: registration },
      } = await api.post("/auth/customer/emailpass/register", { email, password: PASSWORD })
      const {
        data: { customer },
      } = await api.post("/store/customers", { email, ...data }, authed(registration))
      return { customer, token: await login(email) }
    }

    const emails = async (filter: Record<string, unknown>): Promise<Notification[]> =>
      (await container
        .resolve(Modules.NOTIFICATION)
        .listNotifications({ channel: "email", ...filter } as never, { take: 100 })) as never

    /** Subscribers run asynchronously: wait until `count` e-mails match. */
    const waitForEmails = async (filter: Record<string, unknown>, count = 1) => {
      for (let i = 0; i < 50; i++) {
        if ((await emails(filter)).length >= count) {
          await new Promise((r) => setTimeout(r, 300))
          return emails(filter)
        }
        await new Promise((r) => setTimeout(r, 200))
      }
      return emails(filter)
    }

    /** A guest-style cart with items, pickup and a free term (as discount-codes.spec.ts). */
    const prepareCart = async (quantity: number, email = "gosc@example.com", token?: string) => {
      const options = token ? authed(token) : { headers }
      const {
        data: { cart },
      } = await api.post("/store/carts", { region_id: regionId, email }, options)
      await api.post(`/store/carts/${cart.id}/line-items`, { variant_id: variantId, quantity }, options)
      const {
        data: { shipping_options },
      } = await api.get(`/store/shipping-options?cart_id=${cart.id}`, { headers })
      await api.post(
        `/store/carts/${cart.id}/shipping-methods`,
        { option_id: shipping_options.find((o: { type: { code: string } }) => o.type.code === "pickup").id },
        options
      )
      const today = warsawToday(new Date())
      const {
        data: { slots },
      } = await api.get(`/store/catering/slots?from=${today}&to=${addDays(today, 14)}`, { headers })
      const day = slots.days.find((d: { available: boolean }) => d.available)
      const window = day.windows.find((w: { available: boolean }) => w.available)
      await api.post(
        `/store/carts/${cart.id}`,
        { metadata: { catering_term: { method: "pickup", date: day.date, start: window.start, end: window.end } } },
        options
      )
      return cart.id as string
    }

    /** The Store API's order response has no `customer_id`; read it directly. */
    const orderOf = async (orderId: string) => {
      const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "order",
        fields: ["id", "customer_id", "email"],
        filters: { id: orderId },
      })
      return data[0] as { customer_id: string | null; email: string }
    }

    const complete = async (cartId: string) => {
      const {
        data: { payment_collection },
      } = await api.post("/store/payment-collections", { cart_id: cartId }, { headers })
      await api.post(
        `/store/payment-collections/${payment_collection.id}/payment-sessions`,
        { provider_id: "pp_system_default" },
        { headers }
      )
      return api.post(`/store/carts/${cartId}/complete`, {}, { headers }).catch(fail)
    }

    describe("US1 — register, log in, reset the password", () => {
      it("registers, logs in and sends one welcome e-mail; guests get none", async () => {
        const { customer, token } = await registerCustomer("anna@example.com")
        expect(customer).toEqual(expect.objectContaining({ email: "anna@example.com", has_account: true }))

        const me = await api.get("/store/customers/me", authed(token))
        expect(me.data.customer.id).toEqual(customer.id)

        const welcome = await waitForEmails({ template: "customer-welcome" })
        expect(welcome).toHaveLength(1)
        expect(welcome[0]).toEqual(
          expect.objectContaining({ to: "anna@example.com", resource_id: customer.id })
        )
        expect(welcome[0].data).toEqual(expect.objectContaining({ first_name: "Anna" }))

        // a guest checkout creates a guest customer — no welcome e-mail
        const completed = await complete(await prepareCart(10, "gosc@example.com"))
        expect(completed.status).toEqual(200)
        await new Promise((r) => setTimeout(r, 1500))
        expect(await emails({ template: "customer-welcome" })).toHaveLength(1)
      })

      it("refuses a second account for the same e-mail", async () => {
        await registerCustomer("anna@example.com")
        const again = await api
          .post("/auth/customer/emailpass/register", { email: "anna@example.com", password: PASSWORD })
          .catch(fail)
        expect(again.status).toEqual(401)

        const accounts = await container
          .resolve(Modules.CUSTOMER)
          .listCustomers({ email: "anna@example.com", has_account: true })
        expect(accounts).toHaveLength(1)
      })

      it("rejects a password shorter than 8 characters", async () => {
        const short = await api
          .post("/auth/customer/emailpass/register", { email: "krotkie@example.com", password: "1234567" })
          .catch(fail)
        expect(short.status).toEqual(400)
        expect(short.data.message).toMatch(/co najmniej 8/)
      })

      it("gives the same answer for a wrong password and an unknown e-mail", async () => {
        await registerCustomer("anna@example.com")
        const wrong = await api
          .post("/auth/customer/emailpass", { email: "anna@example.com", password: "zle-haslo-123" })
          .catch(fail)
        const unknown = await api
          .post("/auth/customer/emailpass", { email: "nikt@example.com", password: "zle-haslo-123" })
          .catch(fail)
        expect(wrong.status).toEqual(401)
        expect(unknown.status).toEqual(401)
        expect(wrong.data.message).toEqual(unknown.data.message)
      })

      it("resets the password with a single-use link e-mailed only to an existing account", async () => {
        const { customer } = await registerCustomer("anna@example.com")

        const known = await api.post("/auth/customer/emailpass/reset-password", {
          identifier: "anna@example.com",
        })
        const unknown = await api.post("/auth/customer/emailpass/reset-password", {
          identifier: "nikt@example.com",
        })
        expect(known.status).toEqual(201)
        expect(unknown.status).toEqual(201)

        const [reset, ...others] = await waitForEmails({ template: "password-reset" })
        expect(others).toHaveLength(0)
        expect(reset).toEqual(expect.objectContaining({ to: "anna@example.com", resource_id: customer.id }))

        const url = new URL(reset.data.reset_url as string)
        expect(url.pathname).toEqual("/catering/konto/nowe-haslo")
        expect(url.searchParams.get("email")).toEqual("anna@example.com")
        const token = url.searchParams.get("token") as string

        const update = await api.post(
          "/auth/customer/emailpass/update",
          { email: "anna@example.com", password: "nowe-haslo-456" },
          { headers: { authorization: `Bearer ${token}` } }
        )
        expect(update.status).toEqual(200)
        expect(await login("anna@example.com", "nowe-haslo-456")).toEqual(expect.any(String))
        const old = await api
          .post("/auth/customer/emailpass", { email: "anna@example.com", password: PASSWORD })
          .catch(fail)
        expect(old.status).toEqual(401)

        const reused = await api
          .post(
            "/auth/customer/emailpass/update",
            { email: "anna@example.com", password: "trzecie-haslo-789" },
            { headers: { authorization: `Bearer ${token}` } }
          )
          .catch(fail)
        expect(reused.status).toEqual(401)
      })

      it("creates an account next to an earlier guest customer with the same e-mail", async () => {
        const completed = await complete(await prepareCart(10, "anna@example.com"))
        expect(completed.status).toEqual(200)

        const { customer } = await registerCustomer("anna@example.com")
        const all = await container.resolve(Modules.CUSTOMER).listCustomers({ email: "anna@example.com" })
        expect(all.map((c) => c.has_account).sort()).toEqual([false, true])
        const guestOrder = await orderOf(completed.data.order.id)
        expect(guestOrder.customer_id).toEqual(expect.any(String))
        expect(guestOrder.customer_id).not.toEqual(customer.id)
      })
    })

    describe("US2 — a logged-in customer orders", () => {
      it("attaches the guest cart on login and links the order to the account", async () => {
        const { customer, token } = await registerCustomer("anna@example.com")
        const cartId = await prepareCart(10, "gosc@example.com")

        const transferred = await api.post(`/store/carts/${cartId}/customer`, {}, authed(token))
        expect(transferred.data.cart.customer_id).toEqual(customer.id)
        expect(transferred.data.cart.items[0]).toEqual(expect.objectContaining({ quantity: 10 }))

        // another e-mail for this order keeps it on the account
        await api.post(`/store/carts/${cartId}`, { email: "biuro@example.com" }, authed(token))

        const completed = await complete(cartId)
        expect(completed.status).toEqual(200)
        expect(await orderOf(completed.data.order.id)).toEqual(
          expect.objectContaining({ customer_id: customer.id, email: "biuro@example.com" })
        )
      })

      it("applies the same order rules to a customer's cart", async () => {
        const { token } = await registerCustomer("anna@example.com")
        const cartId = await prepareCart(2, "anna@example.com", token)
        const refused = await complete(cartId)
        expect(refused.status).toEqual(400)
        expect(refused.data.message).toMatch(/100/)
      })

      it("saves invoice data and a delivery address; refuses an invalid NIP", async () => {
        const { token } = await registerCustomer("anna@example.com")
        const invoice = {
          company: "Firma Sp. z o.o.",
          address_1: "ul. Długa 1",
          postal_code: "31-147",
          city: "Kraków",
          country_code: "pl",
          is_default_billing: true,
          metadata: { nip: "5260250274" },
        }
        await api.post("/store/customers/me/addresses", invoice, authed(token))
        await api.post(
          "/store/customers/me/addresses",
          {
            first_name: "Anna",
            last_name: "Nowak",
            address_1: "ul. Krótka 2",
            postal_code: "31-870",
            city: "Kraków",
            phone: "+48600100200",
            country_code: "pl",
            is_default_shipping: true,
          },
          authed(token)
        )

        const bad = await api
          .post("/store/customers/me/addresses", { ...invoice, metadata: { nip: "1234567890" } }, authed(token))
          .catch(fail)
        expect(bad.status).toEqual(400)
        expect(bad.data.message).toMatch(/NIP/)

        const me = await api.get("/store/customers/me?fields=*addresses", authed(token))
        const addresses = me.data.customer.addresses
        expect(addresses).toHaveLength(2)
        expect(addresses.find((a: { is_default_billing: boolean }) => a.is_default_billing)).toEqual(
          expect.objectContaining({ company: "Firma Sp. z o.o.", metadata: { nip: "5260250274" } })
        )
        expect(addresses.find((a: { is_default_shipping: boolean }) => a.is_default_shipping)).toEqual(
          expect.objectContaining({ postal_code: "31-870" })
        )
      })
    })

    const adminHeaders = async () => {
      const { data } = await api.post("/auth/user/emailpass", {
        email: "admin@lapalette.local",
        password: "lapalette-local",
      })
      return { headers: { authorization: `Bearer ${data.token}` } }
    }

    /** The order.placed subscriber links the booking asynchronously. */
    const waitForBooking = async (orderId: string) => {
      const catering = container.resolve(CATERING_MODULE) as CateringModuleService
      for (let i = 0; i < 50; i++) {
        const [booking] = await catering.listBookings({ order_id: orderId })
        if (booking) return booking
        await new Promise((r) => setTimeout(r, 200))
      }
      throw new Error(`no booking for ${orderId}`)
    }

    /** A first available window within 3 weeks; on request (Mondays) or standard. */
    const findTerm = async (onRequest: boolean, skipDate?: string) => {
      const today = warsawToday(new Date())
      const {
        data: { slots },
      } = await api.get(`/store/catering/slots?from=${today}&to=${addDays(today, 21)}`, { headers })
      for (const day of slots.days) {
        if (day.date === skipDate) continue
        const w = day.windows.find(
          (x: { available: boolean; requires_confirmation: boolean }) =>
            x.available && x.requires_confirmation === onRequest
        )
        if (w) return { method: "pickup", date: day.date as string, start: w.start as string, end: w.end as string }
      }
      throw new Error("no window found")
    }

    /** Google login without Google: an identity like auth-google creates and the token Medusa signs. */
    const googleToken = async (email: string, sub = `sub-${email}`) => {
      const auth = container.resolve(Modules.AUTH)
      const identity = await auth.createAuthIdentities({
        provider_identities: [
          { provider: "google", entity_id: sub, user_metadata: { email, given_name: "Gosia", family_name: "Google" } },
        ],
      } as never) as unknown as { id: string }
      const { http } = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE).projectConfig
      return generateJwtToken(
        { actor_id: "", actor_type: "customer", auth_identity_id: identity.id, app_metadata: {}, user_metadata: {} },
        { secret: http.jwtSecret, expiresIn: "1h" }
      )
    }

    describe("US3 — my orders and requests", () => {
      it("lists only the customer's own orders and requests with the e-mail data", async () => {
        // a guest order with A's e-mail placed before registering is not linked (FR-021)
        expect((await complete(await prepareCart(10, "anna@example.com"))).status).toEqual(200)

        const a = await registerCustomer("anna@example.com")
        const b = await registerCustomer("bartek@example.com", { first_name: "Bartek", last_name: "B" })

        const cartId = await prepareCart(10, "anna@example.com", a.token)
        await api.post(
          `/store/carts/${cartId}`,
          {
            billing_address: {
              first_name: "Anna",
              last_name: "Nowak",
              company: "Firma Sp. z o.o.",
              address_1: "ul. Długa 1",
              postal_code: "31-147",
              city: "Kraków",
              country_code: "pl",
              phone: "+48600100200",
            },
            metadata: {
              catering_term: (await api.get(`/store/carts/${cartId}`, authed(a.token))).data.cart.metadata
                .catering_term,
              invoice_requested: true,
              invoice_nip: "5260250274",
              order_notes: "Bez cebuli",
            },
          },
          authed(a.token)
        )
        const placed = await complete(cartId)
        expect(placed.status).toEqual(200)
        const orderId = placed.data.order.id
        await waitForBooking(orderId)

        // an on-request term sent while logged in
        const requestCart = await prepareCart(10, "anna@example.com", a.token)
        await api.post(
          `/store/carts/${requestCart}`,
          { metadata: { catering_term: await findTerm(true) } },
          authed(a.token)
        )
        expect((await api.post("/store/catering/requests", { cart_id: requestCart }, { headers })).status).toEqual(200)

        const list = await api.get("/store/catering/me/orders", authed(a.token))
        expect(list.data).toEqual(expect.objectContaining({ count: 1, limit: 20, offset: 0 }))
        expect(list.data.orders).toEqual([
          expect.objectContaining({
            id: orderId,
            canceled: false,
            fulfillment: { method: "pickup", address: null },
            term: expect.objectContaining({ rescheduled: false }),
          }),
        ])

        const detail = await api.get(`/store/catering/me/orders/${orderId}`, authed(a.token))
        const mail = await loadOrderEmailData(container, orderId)
        expect(detail.data.order).toEqual(
          expect.objectContaining({
            items: mail.items,
            discount: mail.discount ?? null,
            total: mail.total,
            contact: mail.contact,
            invoice: mail.invoice,
            notes: "Bez cebuli",
            request_cart_id: null,
          })
        )
        expect(detail.data.order.invoice).toEqual(expect.objectContaining({ nip: "5260250274" }))

        const requests = await api.get("/store/catering/me/requests", authed(a.token))
        expect(requests.data.count).toEqual(1)
        expect(requests.data.requests[0]).toEqual(
          expect.objectContaining({ cart_id: requestCart, status: "requested" })
        )

        // a staff reschedule shows the new term
        const target = await findTerm(false, list.data.orders[0].term.date)
        await api.post(
          `/admin/catering/orders/${orderId}/pickup-term`,
          { date: target.date, start: target.start, end: target.end, confirm: true },
          await adminHeaders()
        )
        const moved = await api.get("/store/catering/me/orders", authed(a.token))
        expect(moved.data.orders[0].term).toEqual({
          date: target.date,
          start: target.start,
          end: target.end,
          rescheduled: true,
        })

        // isolation: B sees nothing of A, a guest order is not found, no token → 401
        expect((await api.get("/store/catering/me/orders", authed(b.token))).data.orders).toEqual([])
        expect((await api.get("/store/catering/me/requests", authed(b.token))).data.requests).toEqual([])
        const foreign = await api.get(`/store/catering/me/orders/${orderId}`, authed(b.token)).catch(fail)
        expect(foreign.status).toEqual(404)
        const anonymous = await api.get("/store/catering/me/orders", { headers }).catch(fail)
        expect(anonymous.status).toEqual(401)
      })

      it("pages the list newest first", async () => {
        const { token } = await registerCustomer("anna@example.com")
        const first = await complete(await prepareCart(10, "anna@example.com", token))
        const second = await complete(await prepareCart(10, "anna@example.com", token))
        expect(first.status).toEqual(200)
        expect(second.status).toEqual(200)

        const page = await api.get("/store/catering/me/orders?limit=1&offset=0", authed(token))
        expect(page.data).toEqual(expect.objectContaining({ count: 2, limit: 1, offset: 0 }))
        expect(page.data.orders.map((o: { id: string }) => o.id)).toEqual([second.data.order.id])
        const next = await api.get("/store/catering/me/orders?limit=1&offset=1", authed(token))
        expect(next.data.orders.map((o: { id: string }) => o.id)).toEqual([first.data.order.id])

        const tooMany = await api.get("/store/catering/me/orders?limit=51", authed(token)).catch(fail)
        expect(tooMany.status).toEqual(400)
      })
    })

    describe("US4 — profile and marketing consent", () => {
      it("stamps consent on the server and keeps it out of the customer routes", async () => {
        const { token } = await registerCustomer("anna@example.com")

        const given = await api.post(
          "/store/catering/customers/me/marketing-consent",
          { given: true },
          authed(token)
        )
        expect(given.data.marketing_consent.given).toBe(true)
        expect(Date.now() - new Date(given.data.marketing_consent.at).getTime()).toBeLessThan(60_000)

        const withdrawn = await api.post(
          "/store/catering/customers/me/marketing-consent",
          { given: false },
          authed(token)
        )
        expect(withdrawn.data.marketing_consent).toEqual({ given: false, at: expect.any(String) })

        const forged = await api
          .post("/store/customers/me", { metadata: { marketing_consent: true } }, authed(token))
          .catch(fail)
        expect(forged.status).toEqual(400)
        expect(forged.data.message).toMatch(/osobnym przełącznikiem/)

        const edited = await api.post(
          "/store/customers/me",
          { first_name: "Anka", phone: "+48600100200", metadata: { ulubione: "tarta" } },
          authed(token)
        )
        expect(edited.data.customer).toEqual(expect.objectContaining({ first_name: "Anka", phone: "+48600100200" }))
        // other metadata keys do not wipe the consent
        expect(edited.data.customer.metadata).toEqual(
          expect.objectContaining({ marketing_consent: false, ulubione: "tarta" })
        )

        const {
          data: { token: registration },
        } = await api.post("/auth/customer/emailpass/register", { email: "nowy@example.com", password: PASSWORD })
        const forgedOnRegister = await api
          .post(
            "/store/customers",
            { email: "nowy@example.com", metadata: { marketing_consent_at: "2020-01-01" } },
            authed(registration)
          )
          .catch(fail)
        expect(forgedOnRegister.status).toEqual(400)

        // password change: check the current one, then update with that token
        const current = await login("anna@example.com")
        await api.post(
          "/auth/customer/emailpass/update",
          { email: "anna@example.com", password: "nowe-haslo-456" },
          { headers: { authorization: `Bearer ${current}` } }
        )
        expect(await login("anna@example.com", "nowe-haslo-456")).toEqual(expect.any(String))
      })
    })

    describe("US5 — Google", () => {
      it("creates an account from Google, links to an existing one and refuses others", async () => {
        const fresh = await googleToken("gosia@example.com")
        const created = await api.post("/store/catering/customers/google", {}, authed(fresh))
        expect(created.data).toEqual(
          expect.objectContaining({
            created: true,
            customer: expect.objectContaining({ email: "gosia@example.com", first_name: "Gosia", has_account: true }),
          })
        )
        expect(await waitForEmails({ template: "customer-welcome", to: "gosia@example.com" })).toHaveLength(1)

        const refreshed = await api.post("/auth/token/refresh", {}, authed(fresh))
        const me = await api.get("/store/customers/me", authed(refreshed.data.token))
        expect(me.data.customer.id).toEqual(created.data.customer.id)

        const again = await api.post("/store/catering/customers/google", {}, authed(fresh)).catch(fail)
        expect(again.status).toEqual(409)

        // the e-mail already has a password account → same customer, password still works
        const anna = await registerCustomer("anna@example.com")
        const linked = await api.post(
          "/store/catering/customers/google",
          {},
          authed(await googleToken("Anna@Example.com"))
        )
        expect(linked.data).toEqual(
          expect.objectContaining({ created: false, customer: expect.objectContaining({ id: anna.customer.id }) })
        )
        expect(await login("anna@example.com")).toEqual(expect.any(String))

        const {
          data: { token: registration },
        } = await api.post("/auth/customer/emailpass/register", { email: "nowy@example.com", password: PASSWORD })
        const notGoogle = await api.post("/store/catering/customers/google", {}, authed(registration)).catch(fail)
        expect(notGoogle.status).toEqual(400)
      })
    })

    describe("US6 — staff delete an account", () => {
      it("removes every login, keeps the orders and frees the e-mail", async () => {
        const { customer, token } = await registerCustomer("anna@example.com")
        await api.post("/store/catering/customers/google", {}, authed(await googleToken("anna@example.com")))
        const placed = await complete(await prepareCart(10, "anna@example.com", token))
        expect(placed.status).toEqual(200)

        const admin = await adminHeaders()
        await api.delete(`/admin/customers/${customer.id}`, admin)

        const auth = container.resolve(Modules.AUTH)
        let identities: unknown[] = []
        for (let i = 0; i < 50; i++) {
          identities = await auth.listAuthIdentities({ app_metadata: { customer_id: customer.id } } as never)
          if (!identities.length) break
          await new Promise((r) => setTimeout(r, 200))
        }
        expect(identities).toHaveLength(0)
        const gone = await api
          .post("/auth/customer/emailpass", { email: "anna@example.com", password: PASSWORD })
          .catch(fail)
        expect(gone.status).toEqual(401)

        const order = await api.get(`/admin/orders/${placed.data.order.id}?fields=email,metadata`, admin)
        expect(order.data.order.email).toEqual("anna@example.com")

        const again = await registerCustomer("anna@example.com")
        expect(again.customer.id).not.toEqual(customer.id)
        expect((await api.get("/store/catering/me/orders", authed(again.token))).data.orders).toEqual([])
      })
    })
  },
})

jest.setTimeout(300 * 1000)
