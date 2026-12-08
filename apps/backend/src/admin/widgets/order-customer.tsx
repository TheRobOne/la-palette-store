import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Badge, Container, Heading, Text } from "@medusajs/ui"
import { useEffect, useState } from "react"
import { adminFetch } from "../lib/catering-api"

type OrderCustomer = { customer?: { id: string; has_account: boolean } | null }

/**
 * Order details sidebar: placed from a customer account or as a guest
 * (specs/008-customer-accounts contracts/admin-api.md).
 */
const OrderCustomerWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const [customer, setCustomer] = useState<OrderCustomer["customer"] | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    adminFetch<{ order: OrderCustomer }>(
      `/admin/orders/${order.id}?fields=id,customer.id,customer.has_account`
    )
      .then(({ order }) => setCustomer(order.customer ?? null))
      .catch((e) => setError(String(e)))
  }, [order.id])

  const fromAccount = !!customer?.has_account

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Klient</Heading>
        {customer !== undefined && (
          <Badge size="2xsmall" color={fromAccount ? "green" : "grey"}>
            {fromAccount ? "Konto" : "Gość"}
          </Badge>
        )}
      </div>
      <div className="px-6 py-4">
        {error ? (
          <Text size="small" className="text-ui-fg-error">
            Nie udało się wczytać klienta: {error}
          </Text>
        ) : customer === undefined ? (
          <Text size="small">Wczytywanie…</Text>
        ) : fromAccount ? (
          <Text size="small">
            Zamówienie z konta —{" "}
            <a href={`/app/customers/${customer!.id}`} className="text-ui-fg-interactive">
              zobacz klienta
            </a>
          </Text>
        ) : (
          <Text size="small" className="text-ui-fg-subtle">
            Zamówienie jako gość
          </Text>
        )}
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
})

export default OrderCustomerWidget
