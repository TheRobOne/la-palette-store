import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import type { IAuthModuleService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

/**
 * Account deletion by staff (specs/008-customer-accounts FR-024, research
 * R-09): removes every login of the deleted customer (password and Google),
 * so the e-mail can register again. Orders are not touched.
 */
export default async function customerDeletedIdentitiesHandler({
  event,
  container,
}: SubscriberArgs<{ id: string }>) {
  const customerId = event.data.id
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const auth: IAuthModuleService = container.resolve(Modules.AUTH)
    const identities = await auth.listAuthIdentities(
      { app_metadata: { customer_id: customerId } } as Parameters<IAuthModuleService["listAuthIdentities"]>[0],
      { select: ["id"] }
    )
    if (identities.length) {
      await auth.deleteAuthIdentities(identities.map((i) => i.id))
    }
    logger.info(`Customer ${customerId} deleted: removed ${identities.length} login identities`)
  } catch (error) {
    logger.error(`Login cleanup for customer ${customerId} failed: ${(error as Error).message}`)
  }
}

export const config: SubscriberConfig = {
  event: "customer.deleted",
}
