import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { getCustomerOrder } from "../../../../../../lib/customer-orders"

/**
 * `GET /store/catering/me/orders/:id` (spec 008 store-api §7). Another
 * customer's order answers 404, exactly like a missing one.
 */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const order = await getCustomerOrder(req.scope, req.auth_context.actor_id, req.params.id)
  if (!order) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Order not found")
  }
  res.json({ order })
}
