import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { customerEmailLinks } from "../lib/emails/data"
import { sendEmail } from "../lib/emails/send"

type PasswordResetEvent = {
  entity_id: string
  actor_type: string
  token: string
}

/** The token's `jti` (single-use id) — the idempotency key without the secret itself. */
export function resetTokenId(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString())
    return typeof payload?.jti === "string" ? payload.jti : null
  } catch {
    return null
  }
}

/**
 * Password reset link for customers (spec 008 FR-007, research R-03). Medusa
 * emits the event only for an existing e-mail/password identity. The token is
 * a credential: it goes into the e-mail only, never into a log line.
 */
export default async function emailPasswordResetHandler({
  event,
  container,
}: SubscriberArgs<PasswordResetEvent>) {
  const { entity_id: email, actor_type, token } = event.data
  if (actor_type !== "customer") {
    return
  }
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const [customer] = await container
      .resolve(Modules.CUSTOMER)
      .listCustomers({ email, has_account: true }, { take: 1 })
    const jti = resetTokenId(token)
    if (!jti) {
      logger.error("Password reset e-mail skipped: token without an id")
      return
    }
    await sendEmail(container, {
      template: "password-reset",
      to: email,
      data: { email, reset_url: customerEmailLinks().resetPassword(token, email) },
      resource: { type: "customer", id: customer?.id ?? email },
      trigger: "auth.password_reset",
      key: `password-reset:${jti}`,
    })
  } catch (error) {
    logger.error(`Password reset e-mail skipped: ${(error as Error).message}`)
  }
}

export const config: SubscriberConfig = {
  event: "auth.password_reset",
}
