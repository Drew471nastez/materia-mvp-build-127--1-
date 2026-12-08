/**
 * ===========================================================================
 *  A STORELIB PLAN CHECKOUT: WHAT IS SENT TO STRIPE, AND WHAT COMES BACK
 * ===========================================================================
 * The pure half of app/api/billing/subscription/create (starting Checkout)
 * and app/api/billing/checkout/status (the page a creator returns to). The
 * routes do the reading and the calls; every decision is here, so the suite
 * (tests/billing-w19-flows.test.ts) drives it without Stripe.
 *
 * WHAT THE BROWSER MAY SAY: the plan (grow / growth / pro), the currency
 * (usd / eur / gbp) and, optionally, where to come back to (a Storelib path,
 * lib/billing/return-url). Nothing else is read from the request: never a
 * price id, an amount, a customer or a subscription. The price is the plan's
 * from server config (lib/billing/stripe-prices checkoutPriceIdFor), the
 * customer is the creator's own (lib/billing/stripe-customer).
 *
 * WHAT IS SENT: a subscription-mode Checkout Session on the creator's
 * customer, for that one price, in the chosen currency (the price's
 * currency_options, checked by lib/billing/price-guard), with Adaptive
 * Pricing off so Stripe never shows a converted amount. The idempotency key
 * is the creator, the plan, the currency and a ten minute slot: a double tap
 * or a retried request opens the same Checkout.
 *
 * WHAT COMES BACK: the success page carries Stripe's session id, never a
 * plan. The status route retrieves the session with the server key, checks
 * it is this creator's (metadata and customer), and syncs the plan from what
 * Stripe says (lib/billing/subscription-sync). A URL alone grants nothing.
 */
import { PLAN_CURRENCIES, isPlanCurrency, toStoredPlanId, yearlyOn, type BillingInterval, type PaidStoredPlanId, type PlanCurrency } from "./plan-config"
import { parsePlanCurrency } from "./currency"
import { billingPlatformOrigin, trustedReturnUrl } from "./return-url"
import type { PriceCheck } from "./price-guard"

/** How long a double tap reuses the same Checkout (Stripe keeps a key 24 hours; the slot moves every 10 minutes). */
export const PLAN_CHECKOUT_WINDOW_MS = 10 * 60_000

/** Stripe fills this in on the success URL. */
export const CHECKOUT_SESSION_PLACEHOLDER = "{CHECKOUT_SESSION_ID}"

/** Where a finished checkout lands: the Billing tab, which asks the status route. */
export const CHECKOUT_SUCCESS_PATH = "/app/settings?tab=billing&checkout=success"
/** Where a checkout backed out of lands: the plans page, nothing changed. */
export const CHECKOUT_CANCEL_PATH = "/app/settings/billing/upgrade?checkout=canceled"

/** Metadata `kind` on every plan checkout and subscription this code makes. */
export const PLAN_CHECKOUT_KIND = "storelib_plan"

export type PlanCheckoutBody =
  | { ok: true; planId: PaidStoredPlanId; currency: PlanCurrency | null; interval: BillingInterval; successUrl: unknown; cancelUrl: unknown }
  | { ok: false; error: string; code: "invalid_plan" | "unsupported_currency" | "unsupported_interval" }

/**
 * What a checkout request asks for. Only `planId` (or `plan`), `currency`,
 * `interval` ("month", the default, or "year" while yearly is sold:
 * plan-config yearlyOn), `successUrl` and `cancelUrl` are read; a `priceId`, `price`, `amount`,
 * `customer`, `customerId` or `subscriptionId` in the body is ignored.
 * A currency that is present but not one of the three is refused (400),
 * rather than quietly sold in another.
 */
export function readPlanCheckoutBody(raw: unknown): PlanCheckoutBody {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {}
  const planId = toStoredPlanId(body.planId ?? body.plan)
  if (!planId || planId === "free") return { ok: false, error: "Invalid plan selected", code: "invalid_plan" }
  let currency: PlanCurrency | null = null
  if (body.currency !== undefined && body.currency !== null && body.currency !== "") {
    currency = parsePlanCurrency(body.currency)
    if (!currency) return { ok: false, error: "Plans are sold in USD, EUR or GBP. Choose one of those.", code: "unsupported_currency" }
  }
  let interval: BillingInterval = "month"
  if (body.interval !== undefined && body.interval !== null && body.interval !== "" && body.interval !== "month") {
    if (body.interval !== "year" || !yearlyOn()) return { ok: false, error: "This plan is billed monthly. Nothing was charged.", code: "unsupported_interval" }
    interval = "year"
  }
  return { ok: true, planId, currency, interval, successUrl: body.successUrl, cancelUrl: body.cancelUrl }
}

/** Whether the price check allows a checkout in `currency`: the price is right, and right in that currency. */
export function priceAllowsCurrency(check: PriceCheck | null | undefined, currency: string): boolean {
  if (!check?.ok || !isPlanCurrency(currency)) return false
  return !check.problems.some((p) => !p.currency || p.currency === currency)
}

function withQuery(url: string, extra: string): string {
  const [beforeHash, hash] = url.split("#", 2)
  const joined = `${beforeHash}${beforeHash.includes("?") ? "&" : "?"}${extra}`
  return hash ? `${joined}#${hash}` : joined
}

/**
 * The success and cancel addresses: a requested one only when it is on
 * Storelib (lib/billing/return-url), else the Billing tab / the plans page.
 * The success address always carries `session_id={CHECKOUT_SESSION_ID}`
 * (literal braces, which Stripe replaces), so the page can ask the server
 * which session came back. It never carries a plan to trust.
 */
export function checkoutReturnUrls(successRaw: unknown, cancelRaw: unknown, origin: string = billingPlatformOrigin()): { successUrl: string; cancelUrl: string } {
  const strip = (u: string) => {
    /* A requested address never brings its own session id or a "plan was granted" flag along. */
    try {
      const parsed = new URL(u)
      for (const k of ["session_id", "success", "plan_granted"]) parsed.searchParams.delete(k)
      return parsed.toString()
    } catch {
      return null
    }
  }
  const requestedSuccess = trustedReturnUrl(successRaw)
  const success = (requestedSuccess && strip(requestedSuccess)) || `${origin}${CHECKOUT_SUCCESS_PATH}`
  const successWithFlag = /[?&]checkout=/.test(success) ? success : withQuery(success, "checkout=success")
  const cancel = trustedReturnUrl(cancelRaw) ?? `${origin}${CHECKOUT_CANCEL_PATH}`
  return { successUrl: withQuery(successWithFlag, `session_id=${CHECKOUT_SESSION_PLACEHOLDER}`), cancelUrl: cancel }
}

export interface PlanCheckoutInput {
  creatorId: string
  customerId: string
  planId: PaidStoredPlanId
  priceId: string
  currency: PlanCurrency
  /** Month unless a yearly price was chosen; written to metadata so a support read says which. */
  interval?: BillingInterval
  successUrl: string
  cancelUrl: string
}

/** The Checkout Session parameters, exactly. A plain object shaped like Stripe.Checkout.SessionCreateParams. */
export function buildPlanCheckoutParams(input: PlanCheckoutInput) {
  const metadata = { creator_id: input.creatorId, plan_id: input.planId, currency: input.currency, kind: PLAN_CHECKOUT_KIND, ...(input.interval === "year" ? { interval: "year" } : {}) }
  return {
    customer: input.customerId,
    mode: "subscription" as const,
    currency: input.currency,
    /* Never a converted local price: the figure shown is the figure charged (wave 19, the owner). */
    adaptive_pricing: { enabled: false },
    payment_method_types: ["card"],
    allow_promotion_codes: true,
    line_items: [{ price: input.priceId, quantity: 1 }],
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    client_reference_id: input.creatorId,
    metadata,
    subscription_data: { metadata },
  }
}

/** The identity of a checkout for its idempotency key: who, which plan, which currency. The time slot is added by the key itself. */
export function planCheckoutIdentity(creatorId: string, planId: string, currency: string, interval: BillingInterval = "month"): string[] {
  /* A monthly checkout keeps the identity it always had; a yearly one is its own. */
  return interval === "year" ? [creatorId, planId, currency, "year"] : [creatorId, planId, currency]
}

// ---------------------------------------------------------------------------
// Coming back from Checkout
// ---------------------------------------------------------------------------

/** A Checkout Session id as Stripe writes them. Anything else is not looked up. */
export function isCheckoutSessionId(v: unknown): v is string {
  return typeof v === "string" && /^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(v)
}

export interface CheckoutSessionLike {
  id: string
  mode?: string | null
  status?: string | null
  payment_status?: string | null
  customer?: string | { id: string } | null
  metadata?: Record<string, string> | null
  currency?: string | null
  subscription?: string | { id: string; status?: string | null; customer?: string | { id: string } | null } | null
}

/**
 * Whether a session is this creator's plan checkout: subscription mode,
 * written for this creator (metadata.creator_id) and on one of the creator's
 * own Stripe customers. All three, or it is not looked at further.
 */
export function checkoutSessionBelongsTo(session: CheckoutSessionLike | null | undefined, creator: { id: string; customerIds: readonly (string | null | undefined)[] }): boolean {
  if (!session || session.mode !== "subscription") return false
  if (session.metadata?.creator_id !== creator.id) return false
  const customer = typeof session.customer === "string" ? session.customer : session.customer?.id ?? null
  if (!customer) return false
  return creator.customerIds.some((c) => typeof c === "string" && c === customer)
}

export type CheckoutReturnState =
  /** Paid and the subscription is running: the plan is on. */
  | "active"
  /** Checkout finished but the first payment is still being confirmed (bank authentication, a delayed method). */
  | "processing"
  /** Checkout is still open: nothing was paid. */
  | "open"
  /** The Checkout page expired: nothing was paid. */
  | "expired"
  /** The payment failed or the subscription ended before it started. */
  | "failed"

/** What the creator is told on return, from Stripe's session and its subscription. Never from the URL. */
export function checkoutReturnState(session: CheckoutSessionLike, subscriptionStatus: string | null | undefined): CheckoutReturnState {
  if (session.status === "expired") return "expired"
  if (session.status !== "complete") return "open"
  const s = (subscriptionStatus ?? "").toLowerCase()
  if (s === "active" || s === "trialing") return "active"
  if (s === "incomplete_expired" || s === "canceled" || s === "unpaid") return "failed"
  /* incomplete, past_due on the first invoice, or not created yet: the webhook and the next read decide. */
  return "processing"
}

/** The three plan currencies, for a message. */
export const PLAN_CURRENCY_LIST = PLAN_CURRENCIES.map((c) => c.toUpperCase()).join(", ")
