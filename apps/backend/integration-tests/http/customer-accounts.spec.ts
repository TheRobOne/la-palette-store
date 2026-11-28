import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework/types"
import seed from "../../src/scripts/seed"
import { addDays, warsawToday } from "../../src/modules/catering/scheduling/time"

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
  },
})

jest.setTimeout(300 * 1000)
