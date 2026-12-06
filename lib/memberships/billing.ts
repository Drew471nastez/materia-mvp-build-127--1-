import "server-only"

/**
 * ===========================================================================
 *  A MEMBERSHIP IN STRIPE: PRICES, THE FEE, THE BUYER, THE SUBSCRIPTION
 * ===========================================================================
 * The subscription equivalent of the one time checkout
 * (app/api/checkout/stripe-session), made the same way that one is:
 *
 *   ON THE PLATFORM, PAID TO THE CREATOR. A one time payment is a
 *   destination charge: the PaymentIntent is Storelib's, with
 *   transfer_data.destination the creator's Connect account and an
 *   application fee. A subscription here is the same shape through Stripe
 *   Billing: the customer, the product, the price and the subscription live
 *   on Storelib's account, every invoice's payment is transferred to the
 *   creator (`transfer_data.destination`), and Storelib keeps its fee
 *   (`application_fee_percent`). So a creator needs nothing more than the
 *   Connect account they already sell with, the buyer's card is saved once
 *   on Storelib, and the webhook that already receives Storelib's events
 *   receives these.
 *
 *   THE SAME FEE. lib/billing/fee-calculator decides it for the price (the
 *   creator's plan's Storelib fee plus Stripe's processing recovered, wave
 *   19), and that is sent as a percent of the price, which is the only form a subscription takes
 *   (lib/memberships/state.ts feePercentFor). Each renewal is then set to the
 *   exact figure while its invoice is still a draft (./webhook.ts).
 *
 *   PRICES ARE MADE WHEN THEY ARE NEEDED. A Stripe product per membership
 *   and a price per amount and interval, made at the first checkout for
 *   them and kept on the plan row. A creator who changes the price gets a
 *   new Stripe price for new members; existing members keep what they
 *   joined at, as on Patreon and Gumroad.
 *
 * When Stripe refuses (Billing not available on the platform account, a
 * restricted account), the checkout says so plainly and the reason is
 * written to the admin's Health view (lib/observability/report).
 */
import type Stripe from "stripe"
import { stripe } from "@/lib/stripe"
import { stripeIdempotencyKey } from "@/lib/stripe/resilience"
import { isStripeNotFound } from "@/lib/billing/subscription-state"
import { PLAN_CURRENCY } from "@/lib/money/product-currency"
import { calculatePlatformFeeForCheckout } from "@/lib/billing/platform-fee-server"
import { feePercentFor, type BillingInterval } from "./state"
import type { Db, PlanRow } from "./server"

/** The Stripe price for this plan's amount and interval: the kept one while the amount is unchanged, else a new one. */
export async function ensurePrice(admin: Db, plan: PlanRow, product: { id: string; title: string | null }, interval: BillingInterval): Promise<{ priceId: string; amountCents: number }> {
  const amount = interval === "year" ? plan.yearly_price_cents : plan.monthly_price_cents
  if (!amount) throw new Error(`no ${interval} price`)
  const keptId = interval === "year" ? plan.stripe_yearly_price_id : plan.stripe_monthly_price_id
  const keptAmount = interval === "year" ? plan.stripe_yearly_price_cents : plan.stripe_monthly_price_cents
  if (keptId && keptAmount === amount) return { priceId: keptId, amountCents: amount }

  let stripeProductId = plan.stripe_product_id || null
  if (!stripeProductId) {
    const made = await stripe.products.create(
      {
        name: (product.title || "Membership").slice(0, 250),
        metadata: { kind: "membership", product_id: product.id, creator_id: plan.creator_id },
      },
      { idempotencyKey: `membership-product:${product.id}` },
    )
    stripeProductId = made.id
  }
  const price = await stripe.prices.create(
    {
      product: stripeProductId,
      /* The plan's own currency (dollars, lib/money/product-currency): never re-read from the store. */
      currency: (plan.currency || PLAN_CURRENCY).toLowerCase(),
      unit_amount: amount,
      recurring: { interval },
      metadata: { kind: "membership", product_id: product.id },
    },
    { idempotencyKey: `membership-price:${product.id}:${interval}:${amount}` },
  )
  const kept =
    interval === "year"
      ? { stripe_product_id: stripeProductId, stripe_yearly_price_id: price.id, stripe_yearly_price_cents: amount }
      : { stripe_product_id: stripeProductId, stripe_monthly_price_id: price.id, stripe_monthly_price_cents: amount }
  await admin.from("membership_plans").update(kept).eq("product_id", product.id)
  return { priceId: price.id, amountCents: amount }
}

/** The platform fee for one payment of this amount, as the one time checkout computes it, and as the percent Stripe takes. */
export async function membershipFee(
  admin: Db,
  creatorId: string,
  amountCents: number,
  currency: string | undefined = PLAN_CURRENCY,
  /** The whole invoice charge when tax is added on top of `amountCents` (wave 19: Stripe's processing is recovered on it). */
  chargeCents?: number,
): Promise<{ cents: number; percent: number; planId: string; storelibFeeCents: number; processingRecoveryCents: number }> {
  /*
    WAVE 19. `cents` is the whole application fee: the creator's CURRENT
    plan's Storelib fee + the processing recovery (fixed part included). A
    subscription can only carry a percent (`application_fee_percent`), so the
    percent is that total over the price: the plan rate + the processing
    percent + the fixed part spread over this price. Each renewal is then set
    to the exact amount while its invoice is a draft (./webhook.ts
    exactRenewalFee), from the plan the creator is on THAT day, so a plan
    change applies from the next renewal and never to a payment already made.
  */
  const fee = await calculatePlatformFeeForCheckout(amountCents, creatorId, admin, currency || PLAN_CURRENCY, "digital", chargeCents != null ? { chargeCents } : {})
  return {
    cents: fee.platformFeeCents,
    percent: feePercentFor(chargeCents ?? amountCents, fee.platformFeeCents),
    planId: fee.planId,
    storelibFeeCents: fee.storelibFeeCents,
    processingRecoveryCents: fee.processingRecoveryCents,
  }
}

/**
 * WHOSE CUSTOMER MAY BE USED AGAIN: only one a membership of the SIGNED IN
 * caller's own made (its buyer_id is theirs). It was looked up by the email
 * typed into the form alone, so anybody could start a checkout with another
 * person's address and have the subscription made on that person's Stripe
 * customer; the card portal of the row then opened that customer's billing
 * history and saved card. A guest, and an address that is not the caller's
 * own row, always gets a customer of its own.
 */
export async function customerToReuse(admin: Db, buyer: { userId: string | null }): Promise<string | null> {
  if (!buyer.userId) return null
  const { data } = await admin
    .from("memberships")
    .select("stripe_customer_id")
    .eq("buyer_id", buyer.userId)
    .not("stripe_customer_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
  return (data as { stripe_customer_id: string }[] | null)?.[0]?.stripe_customer_id ?? null
}

/**
 * The buyer as a Stripe customer on the platform: the one an earlier
 * membership of theirs already made (any creator's), else a new one. One
 * customer per address keeps one saved card and one billing history.
 */
export async function buyerCustomer(admin: Db, buyer: { email: string; name: string; userId: string | null }): Promise<string> {
  const known = await customerToReuse(admin, buyer)
  if (known) {
    try {
      const c = await stripe.customers.retrieve(known)
      if (!(c as Stripe.DeletedCustomer).deleted) return known
    } catch (error) {
      /*
        Only a customer Stripe says is not there (made with other keys) is
        replaced. A timeout or an outage says nothing about it, and a new
        customer then would split the buyer's card and history: thrown, so the
        checkout answers that it could not start and the buyer tries again.
      */
      if (!isStripeNotFound(error)) throw error
    }
  }
  const params: Stripe.CustomerCreateParams = {
    email: buyer.email,
    name: buyer.name || undefined,
    metadata: { kind: "membership_buyer", user_id: buyer.userId || "" },
  }
  /* Two taps on Join, or a retried request, make one customer (10 minutes). */
  const made = await stripe.customers.create(params, {
    idempotencyKey: stripeIdempotencyKey("membership-buyer", [buyer.email, known ?? "none"], params, { windowMs: 10 * 60_000 }),
  })
  return made.id
}

export interface CreatedSubscription {
  subscription: Stripe.Subscription
  /** What the page confirms: the first invoice's payment, or, for a trial, the card to save. */
  intent: { type: "payment" | "setup"; clientSecret: string } | null
}

/** The subscription, waiting for the buyer's first payment or card. Its metadata is how the webhook knows it. */
export async function createSubscription(p: {
  customerId: string
  priceId: string
  trialDays: number
  destination: string
  feePercent: number
  metadata: Record<string, string>
  idempotencyKey: string
  paymentMethodId?: string | null
  /** The ways to pay the page's form loaded with (lib/checkout/payment-methods): the first invoice takes exactly those. */
  paymentMethodTypes?: ("card" | "link")[]
  /** Round AG (lib/tax/membership.ts): Stripe Tax works the tax out, or the creator's own rate is charged on every invoice. */
  automaticTax?: boolean
  taxRateIds?: string[]
}): Promise<CreatedSubscription> {
  const params: Stripe.SubscriptionCreateParams = {
    customer: p.customerId,
    items: [{ price: p.priceId }],
    payment_behavior: "default_incomplete",
    payment_settings: { save_default_payment_method: "on_subscription", payment_method_types: p.paymentMethodTypes && p.paymentMethodTypes.length ? p.paymentMethodTypes : ["card"] },
    transfer_data: { destination: p.destination },
    application_fee_percent: p.feePercent,
    metadata: p.metadata,
    expand: ["latest_invoice.confirmation_secret", "pending_setup_intent"],
  }
  if (p.trialDays > 0) {
    params.trial_period_days = p.trialDays
    /* A trial whose card never arrives ends instead of running on unpaid. */
    params.trial_settings = { end_behavior: { missing_payment_method: "cancel" } }
  }
  if (p.paymentMethodId) params.default_payment_method = p.paymentMethodId
  if (p.automaticTax) params.automatic_tax = { enabled: true }
  else if (p.taxRateIds?.length) params.default_tax_rates = p.taxRateIds
  /* `p.idempotencyKey` names who and what; the key Stripe gets adds the exact params and a one minute window
     (lib/stripe/resilience stripeIdempotencyKey), so a repeat of the same request is the same subscription and a
     changed one (another card, another price, another name) is never refused as a reused key. */
  const subscription = await stripe.subscriptions.create(params, { idempotencyKey: stripeIdempotencyKey("membership-subscription", [p.idempotencyKey], params) })
  return { subscription, intent: intentOf(subscription) }
}

export function intentOf(subscription: Stripe.Subscription): CreatedSubscription["intent"] {
  const setup = subscription.pending_setup_intent
  if (setup && typeof setup === "object" && setup.client_secret && setup.status !== "succeeded") {
    return { type: "setup", clientSecret: setup.client_secret }
  }
  const invoice = subscription.latest_invoice
  const secret = invoice && typeof invoice === "object" ? invoice.confirmation_secret?.client_secret : null
  if (secret && invoice && typeof invoice === "object" && invoice.status === "open") return { type: "payment", clientSecret: secret }
  return null
}

/** The PaymentIntent or SetupIntent id inside a client secret ("pi_123_secret_abc"). */
export function intentIdOf(clientSecret: string): string | null {
  const m = /^((?:pi|seti)_[A-Za-z0-9]+)_secret_[A-Za-z0-9]+$/.exec(clientSecret)
  return m ? m[1] : null
}

/**
 * THE CUSTOMER PORTAL, FOR THE CARD. Cancel and resume are Storelib's own
 * buttons (app/api/memberships/[id]/manage), so the portal is only asked to
 * change the card and show past invoices. Its configuration is made once by
 * this code and found again by its metadata, so the owner does not have to
 * save one in the Stripe dashboard first.
 */
let portalConfig: string | null = null
export async function portalConfiguration(): Promise<string> {
  if (portalConfig) return portalConfig
  const list = await stripe.billingPortal.configurations.list({ active: true, limit: 100 })
  const found = list.data.find((c) => c.metadata?.storelib === "memberships")
  if (found) return (portalConfig = found.id)
  const configParams: Stripe.BillingPortal.ConfigurationCreateParams = {
    business_profile: { headline: "Your membership on Storelib" },
    features: {
      payment_method_update: { enabled: true },
      invoice_history: { enabled: true },
      customer_update: { enabled: false },
      subscription_cancel: { enabled: false },
    },
    metadata: { storelib: "memberships" },
  }
  /* Two servers starting at once, or a retry, make one configuration (10 minutes). */
  const made = await stripe.billingPortal.configurations.create(configParams, {
    idempotencyKey: stripeIdempotencyKey("membership-portal-config", [], configParams, { windowMs: 10 * 60_000 }),
  })
  return (portalConfig = made.id)
}

/** Stripe's refusal in one line for the admin's Health view: its code and message, no card or person. */
export function refusalReason(error: unknown): string {
  const e = error as { code?: string; type?: string; message?: string; raw?: { message?: string } }
  return [e?.type, e?.code, e?.raw?.message || e?.message].filter(Boolean).join(": ").slice(0, 400)
}

/**
 * What the buyer reads when Stripe would not start the subscription. A card
 * problem is theirs to fix; anything else is Storelib's, and says so.
 */
export function buyerMessageFor(error: unknown): string {
  const e = error as { type?: string; message?: string; raw?: { message?: string } }
  if (e?.type === "StripeCardError") return e.raw?.message || e.message || "The card was declined. Try another card."
  return "Memberships cannot be paid for right now. This is on our side and nothing was charged."
}
