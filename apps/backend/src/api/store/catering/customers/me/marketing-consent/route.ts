import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { StoreMarketingConsentBodyType } from "../../../../../validators/catering-customers"
import { setMarketingConsentWorkflow } from "../../../../../../workflows/set-marketing-consent"

/**
 * `POST /store/catering/customers/me/marketing-consent { given }` — the only
 * way to change the consent; the date is the server's (spec 008 store-api §4).
 */
export async function POST(
  req: AuthenticatedMedusaRequest<StoreMarketingConsentBodyType>,
  res: MedusaResponse
) {
  const { result } = await setMarketingConsentWorkflow(req.scope).run({
    input: { customer_id: req.auth_context.actor_id, given: req.validatedBody.given },
  })
  res.json({ marketing_consent: result })
}
