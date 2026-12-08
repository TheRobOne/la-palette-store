import type { ICustomerModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { marketingConsentMetadata, readMarketingConsent } from "../lib/marketing-consent"

export type SetMarketingConsentInput = { customer_id: string; given: boolean }

/**
 * Stores the customer's marketing consent with the server time
 * (specs/008-customer-accounts FR-010, data-model.md "Customer"). Other
 * metadata keys stay; compensation restores the previous metadata.
 */
const setMarketingConsentStep = createStep(
  "set-marketing-consent",
  async (input: SetMarketingConsentInput, { container }) => {
    const customers: ICustomerModuleService = container.resolve(Modules.CUSTOMER)
    const customer = await customers.retrieveCustomer(input.customer_id)
    const previous = customer.metadata ?? {}
    const updated = await customers.updateCustomers(input.customer_id, {
      metadata: { ...previous, ...marketingConsentMetadata(input.given) },
    })
    return new StepResponse(readMarketingConsent(updated.metadata), {
      id: input.customer_id,
      metadata: previous,
    })
  },
  async (previous, { container }) => {
    if (!previous) {
      return
    }
    const customers: ICustomerModuleService = container.resolve(Modules.CUSTOMER)
    await customers.updateCustomers(previous.id, { metadata: previous.metadata })
  }
)

export const setMarketingConsentWorkflow = createWorkflow(
  "set-marketing-consent",
  (input: SetMarketingConsentInput) => new WorkflowResponse(setMarketingConsentStep(input))
)
