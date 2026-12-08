import { toAccountOrderDetail, toAccountOrderListItem, type OrderLike } from "../customer-orders"

const order: OrderLike = {
  id: "order_1",
  display_id: "1042",
  created_at: new Date("2026-12-01T10:15:00.000Z"),
  status: "pending",
  email: "anna@example.com",
  item_total: 380,
  metadata: { catering_term: { method: "pickup", date: "2026-12-12", start: "10:00", end: "11:00" } },
  shipping_address: { address_1: "ul. Przykładowa 5/2", postal_code: "31-870", city: "Kraków", phone: "+48500" },
}

const pickupBooking = {
  id: "bkg_1",
  cart_id: "cart_1",
  order_id: "order_1",
  status: "active",
  fulfillment_method: "pickup",
  date: "2026-12-14",
  start_time: "12:00",
  end_time: "13:00",
  rescheduled_at: new Date(),
  requires_confirmation: false,
}

const deliveryBooking = {
  ...pickupBooking,
  fulfillment_method: "delivery",
  rescheduled_at: null,
  requires_confirmation: true,
  delivery_postal_code: "31-870",
  delivery_zone_id: "zone_1",
  delivery_zone_name: "Strefa 1",
  delivery_cost: 30,
}

const email = {
  items: [{ title: "Boks", variant_title: "M", quantity: 2, total: 410 }],
  discount: { codes: ["WESELE30"], items_amount: 30, shipping_amount: 0 },
  total: 380,
  contact: { name: "Anna Nowak", email: "anna@example.com", phone: "+48500" },
  invoice: { company: "Firma", nip: "1234563218", address: "ul. Długa 1, 00-001 Warszawa" },
  notes: "Bez cebuli",
}

describe("account orders (unit, spec 008)", () => {
  it("lists the current term from the booking and marks a reschedule", () => {
    const item = toAccountOrderListItem(order, pickupBooking)
    expect(item).toEqual({
      id: "order_1",
      display_id: 1042,
      created_at: "2026-12-01T10:15:00.000Z",
      status: "pending",
      canceled: false,
      term: { date: "2026-12-14", start: "12:00", end: "13:00", rescheduled: true },
      fulfillment: { method: "pickup", address: null },
      total: 380,
    })
  })

  it("falls back to the order's term without a booking and flags canceled orders", () => {
    const item = toAccountOrderListItem({ ...order, status: "canceled" }, null)
    expect(item.term).toEqual({ date: "2026-12-12", start: "10:00", end: "11:00", rescheduled: false })
    expect(item.canceled).toBe(true)
  })

  it("shows the delivery address of a delivery order", () => {
    const item = toAccountOrderListItem(order, deliveryBooking)
    expect(item.fulfillment).toEqual({ method: "delivery", address: "ul. Przykładowa 5/2, 31-870 Kraków" })
  })

  it("builds the detail from the e-mail data and links the request", () => {
    const detail = toAccountOrderDetail(order, deliveryBooking, email)
    expect(detail).toMatchObject({
      email: "anna@example.com",
      items: email.items,
      discount: email.discount,
      total: 380,
      contact: email.contact,
      invoice: email.invoice,
      notes: "Bez cebuli",
      request_cart_id: "cart_1",
      fulfillment: {
        method: "delivery",
        phone: "+48500",
        zone_name: "Strefa 1",
        out_of_zone: false,
        delivery_cost: 30,
      },
    })
    expect(toAccountOrderDetail(order, pickupBooking, email).request_cart_id).toBeNull()
  })
})
