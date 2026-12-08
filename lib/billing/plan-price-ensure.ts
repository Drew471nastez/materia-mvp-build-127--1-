/**
 * ===========================================================================
 *  GROW 19, PRO 99, AND THE YEARLY 190 / 990, WITHOUT A DASHBOARD STEP
 * ===========================================================================
 * The owner, 2026-12: "do not show .90, only 19 and 99", and the Monthly /
 * Yearly switch back. A card may only say what Stripe charges, and a Stripe
 * price's amount can never be edited, so these are new prices:
 *
 *   Grow  19 a month, 190 a year      Pro  99 a month, 990 a year
 *
 * each in USD with EUR and GBP options at the same figure, on the product
 * the plan has always sold on (the product of its 19.90 / 99.90 price).
 *
 * WHERE THE ID COMES FROM, in order:
 *   1. named in Vercel (STRIPE_GROW_MONTHLY_PRICE_ID and the other three):
 *      that one, as before;
 *   2. otherwise Stripe is asked for the price with the plan's lookup key
 *      (lib/billing/stripe-prices PLAN_PRICE_LOOKUP_KEYS);
 *   3. and only if there is none, it is created, once. Stripe keeps a lookup
 *      key unique, so two servers creating at the same moment cannot make
 *      two: the second is refused and reads the first one back.
 *
 * Creating a price charges nobody and changes no subscription: everyone
 * already paying 19.90 or 99.90 keeps that price (Stripe keeps billing it,
 * and lib/billing/stripe-prices still reads it as their plan). The price
 * guard (lib/billing/price-guard) still reads whatever id comes out of here
 * and refuses a checkout unless it charges exactly what the card shows.
 *
 * Off (plan-config pricesOn false: STORELIB_PRICES_OFF=1 at build), nothing
 * here runs and the 19.90 / 99.90 prices are used as before.
 */
import { planPeriodPriceMinor, pricesOn, toStoredPlanId, yearlyOn, type BillingInterval } from "./plan-config"
import { basePlanPriceId, checkoutPriceIdFor, namedPlanPriceId, PLAN_PRICE_LOOKUP_KEYS } from "./stripe-prices"

type Env = Record<string, string | undefined>

interface PriceLike {
  id: string
  product?: string | { id?: string } | null
  tax_behavior?: string | null
}

/** The part of the Stripe client this uses (a fake in tests). */
export interface PlanPriceStripe {
  prices: {
    list(params: { lookup_keys: string[]; active?: boolean; limit?: number }): Promise<{ data: PriceLike[] }>
    retrieve(id: string): Promise<PriceLike>
    create(params: Record<string, unknown>, options?: { idempotencyKey?: string }): Promise<PriceLike>
  }
}

const found = new Map<string, Promise<string | null>>()

/** Forget what was found (tests). */
export function clearPlanPriceCache() {
  found.clear()
}

async function byLookupKey(stripe: PlanPriceStripe, key: string): Promise<string | null> {
  const list = await stripe.prices.list({ lookup_keys: [key], active: true, limit: 1 })
  return list.data[0]?.id ?? null
}

async function findOrCreate(stripe: PlanPriceStripe, plan: "growth" | "pro", interval: BillingInterval, env: Env): Promise<string | null> {
  const key = PLAN_PRICE_LOOKUP_KEYS[plan][interval]
  const existing = await byLookupKey(stripe, key)
  if (existing) return existing

  const usd = planPeriodPriceMinor(plan, "usd", interval)
  const eur = planPeriodPriceMinor(plan, "eur", interval)
  const gbp = planPeriodPriceMinor(plan, "gbp", interval)
  if (!usd || !eur || !gbp) return null

  /* The plan's own product, read from the price it has always sold at. */
  const base = await stripe.prices.retrieve(basePlanPriceId(plan, env))
  const product = typeof base.product === "string" ? base.product : base.product?.id
  if (!product) return null
  /* Taxed the way the plan already is. */
  const tax = base.tax_behavior === "inclusive" || base.tax_behavior === "exclusive" ? { tax_behavior: base.tax_behavior } : {}

  const params = {
    product,
    currency: "usd",
    unit_amount: usd,
    recurring: { interval, interval_count: 1, usage_type: "licensed" },
    billing_scheme: "per_unit",
    currency_options: { eur: { unit_amount: eur, ...tax }, gbp: { unit_amount: gbp, ...tax } },
    ...tax,
    lookup_key: key,
    nickname: `${plan === "growth" ? "Grow" : "Pro"} ${interval === "year" ? "yearly" : "monthly"}`,
    metadata: { plan_id: plan, interval, made_by: "storelib checkout" },
  }
  try {
    const created = await stripe.prices.create(params, { idempotencyKey: `storelib-plan-price-${key}` })
    return created.id
  } catch (error) {
    /* Another server made it a moment ago (the lookup key is taken), or Stripe failed: read it back once. */
    const again = await byLookupKey(stripe, key).catch(() => null)
    if (again) return again
    throw error
  }
}

/**
 * The Stripe price a new checkout or a plan change uses for a plan and
 * interval. Null for Free, anything unknown, yearly while it is not sold, or
 * when Stripe could not be asked (nothing is started then).
 */
export async function planPriceIdFor(stripe: PlanPriceStripe, planId: string | null | undefined, interval: BillingInterval = "month", env: Env = process.env): Promise<string | null> {
  if (!pricesOn()) return checkoutPriceIdFor(planId, env, interval)
  if (interval === "year" && !yearlyOn()) return null
  const stored = toStoredPlanId(planId)
  if (stored !== "growth" && stored !== "pro") return null
  const named = namedPlanPriceId(stored, interval, env)
  if (named) return named

  const key = `${stored}:${interval}`
  let pending = found.get(key)
  if (!pending) {
    pending = findOrCreate(stripe, stored, interval, env)
    found.set(key, pending)
    /* Only an answer is kept; a failure is asked again next time. */
    pending.then((id) => { if (!id) found.delete(key) }, () => found.delete(key))
  }
  try {
    return await pending
  } catch (error) {
    console.error("[plan prices] could not find or make the price", { plan: stored, interval, error: error instanceof Error ? error.message : String(error) })
    return null
  }
}
