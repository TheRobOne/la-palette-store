import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { listCustomerOrders } from "../../../../../lib/customer-orders"
import type { StoreAccountListQueryType } from "../../../../validators/catering-customers"

/** `GET /store/catering/me/orders` — the logged-in customer's orders (spec 008 store-api §6). */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { limit, offset } = req.validatedQuery as unknown as StoreAccountListQueryType
  res.json(await listCustomerOrders(req.scope, req.auth_context.actor_id, { limit, offset }))
}
