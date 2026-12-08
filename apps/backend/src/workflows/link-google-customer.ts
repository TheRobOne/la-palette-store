import { createCustomerAccountWorkflow, setAuthAppMetadataStep } from "@medusajs/medusa/core-flows"
import type { IAuthModuleService, ICustomerModuleService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { googleLinkAction, googleProfile, type GoogleProfile } from "../lib/google-customer"

export type LinkGoogleCustomerInput = { auth_identity_id: string }

type Decision = {
  action: "link" | "create"
  customer_id: string | null
  profile: GoogleProfile
}

/** Reads the identity and the account with the Google e-mail; refuses non-Google or linked identities. */
const resolveGoogleLinkStep = createStep(
  "resolve-google-link",
  async (input: LinkGoogleCustomerInput, { container }) => {
    const auth: IAuthModuleService = container.resolve(Modules.AUTH)
    const customers: ICustomerModuleService = container.resolve(Modules.CUSTOMER)
    const identity = await auth.retrieveAuthIdentity(input.auth_identity_id, {
      relations: ["provider_identities"],
    })
    const google = identity.provider_identities?.find((p) => p.provider === "google")
    const profile = googleProfile(google)
    const [existing] = profile
      ? await customers.listCustomers({ email: profile.email, has_account: true }, { take: 1 })
      : []
    const action = googleLinkAction({
      providerIdentities: identity.provider_identities,
      appMetadata: identity.app_metadata,
      existingCustomerId: existing?.id,
    })
    if (action === "not_google") {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Not a Google identity")
    }
    if (action === "already_linked") {
      throw new MedusaError(MedusaError.Types.CONFLICT, "This Google identity is already linked")
    }
    return new StepResponse<Decision>({ action, customer_id: existing?.id ?? null, profile: profile! })
  }
)

/**
 * `POST /store/catering/customers/google` (specs/008-customer-accounts
 * contracts/store-api.md §2): attaches a fresh Google identity to the account
 * with the same e-mail, or creates an account from the Google profile (the
 * welcome e-mail follows from `customer.created`). Returns the customer id.
 */
export const linkGoogleCustomerWorkflow = createWorkflow(
  "link-google-customer",
  (input: LinkGoogleCustomerInput) => {
    const decision = resolveGoogleLinkStep(input)

    when("link-google-to-existing-customer", decision, (d) => d.action === "link").then(() => {
      const linkInput = transform({ input, decision }, ({ input, decision }) => ({
        authIdentityId: input.auth_identity_id,
        actorType: "customer",
        value: decision.customer_id!,
      }))
      setAuthAppMetadataStep(linkInput)
    })

    const created = when(
      "create-customer-from-google",
      decision,
      (d) => d.action === "create"
    ).then(() => {
      const accountInput = transform({ input, decision }, ({ input, decision }) => ({
        authIdentityId: input.auth_identity_id,
        customerData: {
          email: decision.profile.email,
          first_name: decision.profile.first_name,
          last_name: decision.profile.last_name,
        },
      }))
      return createCustomerAccountWorkflow.runAsStep({ input: accountInput })
    })

    const result = transform({ decision, created }, ({ decision, created }) => ({
      customer_id: (created?.id ?? decision.customer_id)!,
      created: decision.action === "create",
    }))
    return new WorkflowResponse(result)
  }
)
