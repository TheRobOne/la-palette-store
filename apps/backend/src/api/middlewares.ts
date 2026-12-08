import {
  authenticate,
  configureStoreSearch,
  defineMiddlewares,
  validateAndTransformBody,
  validateAndTransformQuery,
} from '@medusajs/framework/http'
import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from '@medusajs/framework/http'
import {
  AdminBlockDateBody,
  AdminRequestsQuery,
  AdminRescheduleBody,
  AdminScheduleBody,
  BlockedDatesQuery,
  DateRangeQuery,
  MethodQuery,
  StoreSendRequestBody,
  StoreSlotsQuery,
} from './validators/catering-scheduling'
import {
  AdminConfirmRequestBody,
  AdminDeliveryZoneBody,
  AdminDeliveryZoneMatchQuery,
  StoreDeliveryQuoteQuery,
} from './validators/catering-delivery'
import { AdminNotificationsQuery } from './validators/notifications'
import { AdminPromotionMinOrderValueBody } from './validators/catering-promotions'
import { MedusaError } from '@medusajs/framework/utils'
import { invoiceAddressError, passwordError } from '../lib/customer-account-checks'
import { CONSENT_GUARD_MESSAGE, hasConsentKeys } from '../lib/marketing-consent'
import { StoreAccountListQuery, StoreMarketingConsentBody } from './validators/catering-customers'

// Clarification: staging (and any non-`ALLOW_INDEXING=true` environment) is
// public but must not be indexed by search engines — including /app (Admin).
function noIndexHeader(
  _req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
) {
  if (process.env.ALLOW_INDEXING !== 'true') {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  }
  next()
}

// Customer accounts (specs/008-customer-accounts): checks in front of
// Medusa's native routes; a message means 400, null lets the route run.
function rejectWith(check: (body: unknown) => string | null) {
  return (req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => {
    const message = check(req.body)
    if (message) {
      return next(new MedusaError(MedusaError.Types.INVALID_DATA, message))
    }
    next()
  }
}

function consentKeysError(body: unknown) {
  return hasConsentKeys((body as { metadata?: unknown } | null)?.metadata)
    ? CONSENT_GUARD_MESSAGE
    : null
}

// The product index declares filterable `status` and `sales_channel_ids`, so
// the route narrows it to published products in the key's sales channels.
export default defineMiddlewares({
  routes: [
    {
      method: ['GET', 'POST', 'PUT', 'DELETE'],
      matcher: '*',
      middlewares: [noIndexHeader],
    },
    {
      method: ['GET'],
      matcher: '/store/catering/slots',
      middlewares: [validateAndTransformQuery(StoreSlotsQuery, {})],
    },
    {
      method: ['POST'],
      matcher: '/store/catering/requests',
      middlewares: [validateAndTransformBody(StoreSendRequestBody)],
    },
    {
      method: ['GET'],
      matcher: '/admin/catering/schedule',
      middlewares: [validateAndTransformQuery(MethodQuery, {})],
    },
    {
      method: ['POST'],
      matcher: '/admin/catering/schedule',
      middlewares: [
        validateAndTransformQuery(MethodQuery, {}),
        validateAndTransformBody(AdminScheduleBody),
      ],
    },
    {
      method: ['GET'],
      matcher: '/admin/catering/blocked-dates',
      middlewares: [validateAndTransformQuery(BlockedDatesQuery, {})],
    },
    {
      method: ['POST'],
      matcher: '/admin/catering/blocked-dates',
      middlewares: [validateAndTransformBody(AdminBlockDateBody)],
    },
    {
      method: ['GET'],
      matcher: '/admin/catering/calendar',
      middlewares: [validateAndTransformQuery(DateRangeQuery, {})],
    },
    {
      method: ['GET'],
      matcher: '/admin/catering/notifications',
      middlewares: [validateAndTransformQuery(AdminNotificationsQuery, {})],
    },
    {
      method: ['GET'],
      matcher: '/admin/catering/requests',
      middlewares: [validateAndTransformQuery(AdminRequestsQuery, {})],
    },
    {
      method: ['POST'],
      matcher: '/admin/catering/requests/:id/confirm',
      middlewares: [validateAndTransformBody(AdminConfirmRequestBody)],
    },
    {
      method: ['POST'],
      matcher: '/admin/catering/requests/:id/pickup-term',
      middlewares: [validateAndTransformBody(AdminRescheduleBody)],
    },
    {
      method: ['POST'],
      matcher: '/admin/catering/orders/:id/pickup-term',
      middlewares: [validateAndTransformBody(AdminRescheduleBody)],
    },
    {
      method: ['GET'],
      matcher: '/store/catering/delivery-quote',
      middlewares: [validateAndTransformQuery(StoreDeliveryQuoteQuery, {})],
    },
    {
      method: ['POST'],
      matcher: '/admin/catering/delivery-zones',
      middlewares: [validateAndTransformBody(AdminDeliveryZoneBody)],
    },
    {
      method: ['POST'],
      matcher: '/admin/catering/delivery-zones/:id',
      middlewares: [validateAndTransformBody(AdminDeliveryZoneBody)],
    },
    {
      method: ['GET'],
      matcher: '/admin/catering/delivery-zones/match',
      middlewares: [validateAndTransformQuery(AdminDeliveryZoneMatchQuery, {})],
    },
    {
      method: ['POST'],
      matcher: '/admin/catering/promotions/:id/min-order-value',
      middlewares: [validateAndTransformBody(AdminPromotionMinOrderValueBody)],
    },
    // spec 008 FR-001: minimum password length for customer registration and
    // password change/reset (Medusa itself accepts any length).
    {
      method: ['POST'],
      matcher: '/auth/customer/emailpass/register',
      middlewares: [rejectWith(passwordError)],
    },
    {
      method: ['POST'],
      matcher: '/auth/customer/emailpass/update',
      middlewares: [rejectWith(passwordError)],
    },
    // spec 008 data-model: saved invoice data needs a valid NIP and a company
    {
      method: ['POST'],
      matcher: '/store/customers/me/addresses*',
      middlewares: [rejectWith(invoiceAddressError)],
    },
    // spec 008: the customer's own data — customer only from the token
    {
      method: ['GET', 'POST', 'DELETE'],
      matcher: '/store/catering/me*',
      middlewares: [authenticate('customer', ['bearer', 'session'])],
    },
    {
      method: ['GET', 'POST', 'DELETE'],
      matcher: '/store/catering/customers/me*',
      middlewares: [authenticate('customer', ['bearer', 'session'])],
    },
    {
      method: ['GET'],
      matcher: '/store/catering/me/orders',
      middlewares: [validateAndTransformQuery(StoreAccountListQuery, {})],
    },
    {
      method: ['GET'],
      matcher: '/store/catering/me/requests',
      middlewares: [validateAndTransformQuery(StoreAccountListQuery, {})],
    },
    {
      method: ['POST'],
      matcher: '/store/catering/customers/me/marketing-consent',
      middlewares: [validateAndTransformBody(StoreMarketingConsentBody)],
    },
    // spec 008 research R-06: consent changes only through its own route
    {
      method: ['POST'],
      matcher: '/store/customers',
      middlewares: [rejectWith(consentKeysError)],
    },
    {
      method: ['POST'],
      matcher: '/store/customers/me',
      middlewares: [rejectWith(consentKeysError)],
    },
    {
      method: ['POST'],
      matcher: '/store/catering/customers/google',
      middlewares: [authenticate('customer', ['bearer'], { allowUnregistered: true })],
    },
    {
      method: ['POST'],
      matcher: '/store/search',
      middlewares: [
        configureStoreSearch({
          allowed_indexes: {
            product: true,
          },
        }),
      ],
    },
  ],
})
