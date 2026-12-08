import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { CATERING_MODULE } from "../modules/catering"
import type CateringModuleService from "../modules/catering/service"
import { parseTerm } from "../modules/catering/scheduling/term"
import { loadOrderEmailData } from "./emails/data"
import type { OrderEmailData } from "./emails/types"
import { type AddressLike, bookingFulfillment, toStoreRequest } from "./request-dto"

/**
 * The account page's orders and requests (specs/008-customer-accounts
 * contracts/store-api.md §6–§8). The customer id always comes from the
 * token; an order of anyone else reads as "not found".
 */

type BookingLike = Parameters<typeof bookingFulfillment>[0] & {
  requires_confirmation?: boolean | null
  rescheduled_at?: Date | string | null
}

export type OrderLike = {
  id: string
  display_id: number | string
  created_at: Date | string
  status: string
  email?: string | null
  item_total?: unknown
  metadata?: Record<string, unknown> | null
  shipping_address?: AddressLike
}

const ORDER_FIELDS = [
  "id",
  "display_id",
  "created_at",
  "status",
  "email",
  "item_total",
  "metadata",
  "shipping_address.address_1",
  "shipping_address.postal_code",
  "shipping_address.city",
  "shipping_address.phone",
]

/** The current term: the booking's (after a staff reschedule), else the order's metadata. */
function term(order: OrderLike, booking: BookingLike | null) {
  if (booking) {
    return {
      date: booking.date,
      start: booking.start_time,
      end: booking.end_time,
      rescheduled: !!booking.rescheduled_at,
    }
  }
  const t = parseTerm(order.metadata)
  return t ? { date: t.date, start: t.start, end: t.end, rescheduled: false } : null
}

function fulfillment(order: OrderLike, booking: BookingLike | null) {
  if (booking) {
    return bookingFulfillment(booking, order.shipping_address)
  }
  const method = parseTerm(order.metadata)?.method ?? "pickup"
  return bookingFulfillment(
    { fulfillment_method: method } as BookingLike,
    order.shipping_address
  )
}

const iso = (value: Date | string) => new Date(value).toISOString()

/** One row of `GET /store/catering/me/orders` (§6). */
export function toAccountOrderListItem(order: OrderLike, booking: BookingLike | null) {
  const { method, address } = fulfillment(order, booking)
  return {
    id: order.id,
    display_id: Number(order.display_id),
    created_at: iso(order.created_at),
    status: order.status,
    canceled: order.status === "canceled",
    term: term(order, booking),
    fulfillment: { method, address },
    total: Number(order.item_total ?? 0),
  }
}

/**
 * `GET /store/catering/me/orders/:id` (§7): items, discount, total, contact,
 * invoice and notes are the order e-mail's data, so the account page shows
 * the same values as the confirmation.
 */
export function toAccountOrderDetail(
  order: OrderLike,
  booking: BookingLike | null,
  email: Pick<OrderEmailData, "items" | "discount" | "total" | "contact" | "invoice" | "notes">
) {
  return {
    id: order.id,
    display_id: Number(order.display_id),
    created_at: iso(order.created_at),
    status: order.status,
    canceled: order.status === "canceled",
    email: order.email ?? null,
    term: term(order, booking),
    fulfillment: fulfillment(order, booking),
    items: email.items,
    discount: email.discount ?? null,
    total: email.total,
    contact: email.contact,
    invoice: email.invoice,
    notes: email.notes,
    request_cart_id: booking?.requires_confirmation ? booking.cart_id : null,
  }
}

export type Paging = { limit: number; offset: number }

/** Prefers the active booking of each order, like findOrderBooking. */
async function bookingsByOrder(container: MedusaContainer, orderIds: string[]) {
  const map = new Map<string, BookingLike>()
  if (!orderIds.length) {
    return map
  }
  const catering: CateringModuleService = container.resolve(CATERING_MODULE)
  const bookings = await catering.listBookings({ order_id: orderIds })
  for (const b of bookings) {
    const current = map.get(b.order_id!)
    if (!current || (current.status !== "active" && b.status === "active")) {
      map.set(b.order_id!, b as unknown as BookingLike)
    }
  }
  return map
}

export async function listCustomerOrders(
  container: MedusaContainer,
  customerId: string,
  { limit, offset }: Paging
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data, metadata } = await query.graph({
    entity: "order",
    fields: ORDER_FIELDS,
    filters: { customer_id: customerId },
    pagination: { skip: offset, take: limit, order: { created_at: "DESC" } },
  })
  const orders = data as unknown as OrderLike[]
  const bookings = await bookingsByOrder(
    container,
    orders.map((o) => o.id)
  )
  return {
    orders: orders.map((o) => toAccountOrderListItem(o, bookings.get(o.id) ?? null)),
    count: metadata?.count ?? orders.length,
    limit,
    offset,
  }
}

/** null when the order does not exist or belongs to someone else. */
export async function getCustomerOrder(
  container: MedusaContainer,
  customerId: string,
  orderId: string
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    fields: ORDER_FIELDS,
    filters: { id: orderId, customer_id: customerId },
  })
  const order = data[0] as unknown as OrderLike | undefined
  if (!order) {
    return null
  }
  const booking = (await bookingsByOrder(container, [order.id])).get(order.id) ?? null
  const email = await loadOrderEmailData(container, order.id)
  return toAccountOrderDetail(order, booking, email)
}

/** Requests (on-request terms) whose cart belongs to the customer (§8). */
export async function listCustomerRequests(
  container: MedusaContainer,
  customerId: string,
  { limit, offset }: Paging
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: carts } = await query.graph({
    entity: "cart",
    fields: ["id"],
    filters: { customer_id: customerId },
  })
  const cartIds = (carts as { id: string }[]).map((c) => c.id)
  if (!cartIds.length) {
    return { requests: [], count: 0, limit, offset }
  }
  const catering: CateringModuleService = container.resolve(CATERING_MODULE)
  const [bookings, count] = await catering.listAndCountBookings(
    { cart_id: cartIds, requires_confirmation: true },
    { order: { created_at: "DESC" }, skip: offset, take: limit }
  )
  return { requests: bookings.map((b) => toStoreRequest(b)), count, limit, offset }
}
