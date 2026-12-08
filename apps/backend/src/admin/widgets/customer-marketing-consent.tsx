import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminCustomer, DetailWidgetProps } from "@medusajs/framework/types"
import { Badge, Container, Heading, Text } from "@medusajs/ui"
import { readMarketingConsent } from "../../lib/marketing-consent"

const pad = (n: number) => String(n).padStart(2, "0")

/** "12.12.2026" and "12.12.2026 10:15" in the browser's (Polish) local time. */
const formatDate = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`
const formatDateTime = (d: Date) => `${formatDate(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`

/**
 * Customer page: marketing consent from registration or the account page
 * (specs/008-customer-accounts contracts/admin-api.md), read-only, plus how
 * to delete an account on the customer's request.
 */
const CustomerMarketingConsentWidget = ({ data: customer }: DetailWidgetProps<AdminCustomer>) => {
  const { given, at } = readMarketingConsent(customer.metadata)
  const date = at ? new Date(at) : null
  const label = given
    ? `tak${date ? ` (od ${formatDateTime(date)})` : ""}`
    : date
      ? `nie (wycofana ${formatDate(date)})`
      : "nie"

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">Zgoda marketingowa</Heading>
        <Badge size="2xsmall" color={given ? "green" : "grey"}>
          {given ? "Tak" : "Nie"}
        </Badge>
      </div>
      <div className="flex flex-col gap-y-2 px-6 py-4">
        <Text size="small">Zgoda marketingowa: {label}</Text>
        <Text size="small" className="text-ui-fg-subtle">
          Usunięcie konta na prośbę klienta: menu ⋯ → Usuń. Zamówienia zostają.
        </Text>
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "customer.details.after",
})

export default CustomerMarketingConsentWidget
