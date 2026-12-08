import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { ICustomerModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { linkGoogleCustomerWorkflow } from "../../../../../workflows/link-google-customer"

/**
 * `POST /store/catering/customers/google` — after a Google login whose token
 * has no customer yet: link to the account with that e-mail or create one
 * (spec 008 store-api §2). The storefront then refreshes the token.
 */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { result } = await linkGoogleCustomerWorkflow(req.scope).run({
    input: { auth_identity_id: req.auth_context.auth_identity_id },
  })
  const customers: ICustomerModuleService = req.scope.resolve(Modules.CUSTOMER)
  const customer = await customers.retrieveCustomer(result.customer_id)
  res.json({ customer, created: result.created })
}
