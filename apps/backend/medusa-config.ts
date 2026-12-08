import { loadEnv, defineConfig, MedusaError } from '@medusajs/framework/utils'
import { emailOptionsFromEnv } from './src/modules/resend/options'

loadEnv(process.env.NODE_ENV || 'development', process.cwd())

// FR-009 / US1 scenario 4: fail fast with the name of any missing required
// variable instead of a confusing downstream error.
const REQUIRED_ENV_VARS = [
  'APP_ENV',
  'DATABASE_URL',
  'MEDUSA_BACKEND_URL',
  'STORE_CORS',
  'ADMIN_CORS',
  'AUTH_CORS',
  'JWT_SECRET',
  'COOKIE_SECRET',
]

for (const name of REQUIRED_ENV_VARS) {
  if (!process.env[name]) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Missing required environment variable: ${name}`
    )
  }
}

const isProduction = process.env.APP_ENV === 'production'

// Customer accounts (specs/008-customer-accounts research R-04): Google login
// is registered only when all three variables are set, so local dev and CI
// work without a Google client.
const googleAuthProvider =
  process.env.GOOGLE_CLIENT_ID &&
  process.env.GOOGLE_CLIENT_SECRET &&
  process.env.GOOGLE_CALLBACK_URL
    ? [
        {
          resolve: '@medusajs/medusa/auth-google',
          id: 'google',
          options: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            callbackUrl: process.env.GOOGLE_CALLBACK_URL,
          },
        },
      ]
    : []

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    databaseDriverOptions: {
      // Railway Postgres uses a self-signed certificate; only relax
      // verification outside production (research R-02).
      connection: isProduction
        ? undefined
        : { ssl: { rejectUnauthorized: false } },
      pool: {
        // Fail fast with a clear error instead of hanging when the Railway
        // dev database is unreachable (spec: Edge Cases).
        acquireTimeoutMillis: 30_000,
      },
    },
    workerMode:
      (process.env.MEDUSA_WORKER_MODE as 'shared' | 'worker' | 'server') ||
      'shared',
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      cookieSecret: process.env.COOKIE_SECRET,
      // Customer login lasts 30 days (spec 008 FR-005, research R-02). The
      // Admin dashboard uses its session cookie and is not affected.
      jwtExpiresIn: process.env.JWT_EXPIRES_IN || '30d',
      // Admin users log in with e-mail only; customers also with Google.
      authMethodsPerActor: {
        user: ['emailpass'],
        customer: ['emailpass', 'google'],
      },
    },
  },
  admin: {
    disable: process.env.DISABLE_MEDUSA_ADMIN === 'true',
  },
  // Constitution: Redis only in production; local dev and staging use
  // Medusa's built-in in-memory event bus, workflow engine, locking and
  // cache, so no modules are registered for them here.
  modules: [
    {
      resolve: './src/modules/catering',
    },
    {
      // Listing providers replaces Medusa's default, so `emailpass` must stay
      // (admin users and customers); MFA defaults are merged in by Medusa.
      resolve: '@medusajs/medusa/auth',
      options: {
        providers: [
          { resolve: '@medusajs/medusa/auth-emailpass', id: 'emailpass' },
          ...googleAuthProvider,
        ],
      },
    },
    {
      // Pickup uses the default manual provider; city delivery is one
      // calculated option priced from our postal-code zones
      // (specs/007-delivery-zones research R-02). Listing providers here
      // replaces Medusa's default, so `manual` must stay.
      resolve: '@medusajs/medusa/fulfillment',
      options: {
        providers: [
          { resolve: '@medusajs/medusa/fulfillment-manual', id: 'manual' },
          { resolve: './src/modules/catering-delivery', id: 'catering-delivery' },
        ],
      },
    },
    {
      // Transactional e-mails (specs/006-transactional-emails): Resend for the
      // `email` channel; without RESEND_API_KEY e-mails are only logged, and
      // outside production only NOTIFICATION_ALLOWLIST receives them.
      resolve: '@medusajs/medusa/notification',
      options: {
        providers: [
          {
            resolve: './src/modules/resend',
            id: 'resend',
            options: { channels: ['email'], ...emailOptionsFromEnv() },
          },
        ],
      },
    },
  ],
})
