/**
 * ===========================================================================
 *  WHICH STRIPE EVENTS ARE STORELIB'S OWN PLAN BILLING (wave 19)
 * ===========================================================================
 * app/api/stripe/webhook takes the platform's events (signed with
 * STRIPE_WEBHOOK_SECRET) and, for older setups, connected accounts' events
 * (STRIPE_CONNECT_WEBHOOK_SECRET). A creator's Storelib plan is billed on the
 * PLATFORM account, so its events never carry `account`. A subscription or
 * invoice event that does carry one belongs to a seller's own Stripe account
 * and is never read as a Storelib plan: it is answered 200 and left alone.
 *
 * Pure: the webhook and the suite both call it.
 */

/** Event types the plan sync answers. */
export const PLAN_BILLING_EVENT_TYPES = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_succeeded",
  "invoice.payment_failed",
  "invoice.payment_action_required",
] as const

/** The events to enable on the platform webhook endpoint for plan billing (Stripe Dashboard). */
export const PLAN_WEBHOOK_DASHBOARD_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
  "invoice.payment_action_required",
] as const

/** Whether an event of this type is a subscription or invoice event (a plan's, or a seller's on their own account). */
export function isSubscriptionOrInvoiceEvent(type: string): boolean {
  return type.startsWith("customer.subscription.") || type.startsWith("invoice.")
}

/** Whether a connected account's event (it carries `account`) of this type must be ignored by the plan code. */
export function ignoreForPlanBilling(event: { type: string; account?: string | null }): boolean {
  return typeof event.account === "string" && event.account.length > 0 && (isSubscriptionOrInvoiceEvent(event.type) || event.type.startsWith("checkout.session."))
}

/**
 * Whether a Checkout Session is a Storelib plan checkout: subscription mode,
 * a creator and a paid plan in its metadata, and nothing that marks it as a
 * product, a membership or a community sale.
 */
export function isPlanCheckoutSession(session: { mode?: string | null; metadata?: Record<string, string> | null } | null | undefined): boolean {
  if (!session || session.mode !== "subscription") return false
  const m = session.metadata ?? {}
  if (m.product_id || (typeof m.kind === "string" && m.kind !== "storelib_plan")) return false
  const plan = String(m.plan_id ?? "").toLowerCase()
  return /^[0-9a-f-]{36}$/i.test(String(m.creator_id ?? "")) && (plan === "growth" || plan === "grow" || plan === "pro")
}
