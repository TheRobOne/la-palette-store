import { z } from "@medusajs/framework/zod"

/** Paging of the account lists (specs/008-customer-accounts contracts/store-api.md §6, §8). */
export const StoreAccountListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  offset: z.coerce.number().int().min(0).optional().default(0),
})
export type StoreAccountListQueryType = z.infer<typeof StoreAccountListQuery>

/** `POST /store/catering/customers/me/marketing-consent` (§4). */
export const StoreMarketingConsentBody = z.object({ given: z.boolean() })
export type StoreMarketingConsentBodyType = z.infer<typeof StoreMarketingConsentBody>
