import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { customerEmailLinks } from "../lib/emails/data"
import { sendEmail } from "../lib/emails/send"

/**
 * Welcome e-mail after registration, by password or Google (spec 008 FR-004).
 * Guest checkouts emit the same event for their guest customer — skipped.
 */
export default async function emailCustomerWelcomeHandler({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const customerId = event.data.id
  try {
    const customer = await container.resolve(Modules.CUSTOMER).retrieveCustomer(customerId)
    if (!customer.has_account) {
      return
    }
    const { account, shop } = customerEmailLinks()
    await sendEmail(container, {
      template: "customer-welcome",
      to: customer.email,
      data: { first_name: customer.first_name ?? null, links: { account, shop } },
      resource: { type: "customer", id: customerId },
      trigger: "customer.created",
      key: `customer-welcome:${customerId}`,
    })
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`Welcome e-mail for ${customerId} skipped: ${(error as Error).message}`)
  }
}

export const config: SubscriberConfig = {
  event: "customer.created",
}
