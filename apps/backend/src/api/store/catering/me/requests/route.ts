import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listCustomerRequests } from "../../../../../lib/customer-orders"
import type { StoreAccountListQueryType } from "../../../../validators/catering-customers"

/** `GET /store/catering/me/requests` — the customer's on-request terms (spec 008 store-api §8). */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { limit, offset } = req.validatedQuery as unknown as StoreAccountListQueryType
  res.json(await listCustomerRequests(req.scope, req.auth_context.actor_id, { limit, offset }))
}
