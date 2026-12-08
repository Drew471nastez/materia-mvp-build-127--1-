/**
 * ===========================================================================
 *  NEVER A PLAN PRICE THE PAGE DID NOT SHOW (wave 19)
 * ===========================================================================
 * Before a Grow or Pro checkout, or a change to one of them, Stripe is asked
 * what the plan's current price (lib/billing/stripe-prices checkoutPriceIdFor)
 * charges, and the move is refused, with nothing charged, unless the price is
 * exactly what every screen shows (lib/billing/plan-config):
 *
 *   - active
 *   - in live mode when the secret key is live (a test key may use test prices)
 *   - recurring once a month (interval "month", interval_count 1), or once a
 *     year for a yearly checkout (the owner, 2026-12: yearly at ten months,
 *     only while plan-config yearlyOn)
 *   - a currency option for each of USD, EUR and GBP, each at exactly the
 *     configured amount (1990 / 9990 minor units), including the price's own
 *     default currency
 *   - flat per unit (no tiers, no custom amount)
 *
 * The answer is cached per price for 10 minutes (one Stripe read, not one per
 * click); a failed read is not cached and answers "no": nothing is charged
 * on a guess. The read expands `currency_options`, which Stripe only returns
 * when asked.
 */
import { PLAN_CURRENCIES, planConfig, toStoredPlanId, type BillingInterval } from "@/lib/billing/plan-config"
import { checkoutPriceIdFor } from "@/lib/billing/stripe-prices"

/** What a Stripe price says, as far as this check needs it. */
export interface PlanPriceFacts {
  id?: string
  active?: boolean
  livemode?: boolean
  currency: string
  unit_amount: number | null
  billing_scheme?: string | null
  custom_unit_amount?: unknown
  recurring?: { interval?: string | null; interval_count?: number | null; usage_type?: string | null } | null
  currency_options?: Record<string, { unit_amount?: number | null; custom_unit_amount?: unknown; tiers?: unknown } | null | undefined> | null
}

export type PriceProblem =
  | "missing"
  | "inactive"
  | "not_livemode"
  | "not_monthly"
  | "not_per_unit"
  | "wrong_amount"
  | "missing_currency"
  | "unknown_plan"

export interface PriceCheck {
  ok: boolean
  problems: { problem: PriceProblem; currency?: string; expected?: number; found?: number | null }[]
}

/** Whether a Stripe price charges exactly what the plan's cards show, in every plan currency. Pure. */
export function checkPlanPrice(planId: string, price: PlanPriceFacts | null | undefined, opts: { requireLivemode?: boolean; interval?: BillingInterval } = {}): PriceCheck {
  const problems: PriceCheck["problems"] = []
  const stored = toStoredPlanId(planId)
  if (!stored || stored === "free") return { ok: false, problems: [{ problem: "unknown_plan" }] }
  if (!price) return { ok: false, problems: [{ problem: "missing" }] }
  const interval: BillingInterval = opts.interval === "year" ? "year" : "month"
  const expected = interval === "year" ? planConfig(stored).yearlyPriceMinor : planConfig(stored).monthlyPriceMinor

  if (price.active === false) problems.push({ problem: "inactive" })
  if (opts.requireLivemode && price.livemode !== true) problems.push({ problem: "not_livemode" })
  if (price.recurring?.interval !== interval || (price.recurring?.interval_count ?? 1) !== 1 || (price.recurring?.usage_type && price.recurring.usage_type !== "licensed")) {
    problems.push({ problem: "not_monthly" })
  }
  if ((price.billing_scheme && price.billing_scheme !== "per_unit") || price.custom_unit_amount) problems.push({ problem: "not_per_unit" })

  const base = String(price.currency || "").toLowerCase()
  for (const currency of PLAN_CURRENCIES) {
    const want = expected[currency]
    const found = base === currency ? price.unit_amount : price.currency_options?.[currency]?.unit_amount ?? undefined
    if (found === undefined) {
      problems.push({ problem: "missing_currency", currency, expected: want })
      continue
    }
    if (found !== want) problems.push({ problem: "wrong_amount", currency, expected: want, found })
    const option = price.currency_options?.[currency]
    if (option && (option.custom_unit_amount || option.tiers)) problems.push({ problem: "not_per_unit", currency })
  }
  return { ok: problems.length === 0, problems }
}

type StripeLike = { prices: { retrieve(id: string, params?: { expand?: string[] }): Promise<PlanPriceFacts> } }

const CHECK_TTL_MS = 10 * 60_000
const checked = new Map<string, { ok: boolean; at: number; problems: PriceCheck["problems"] }>()

function keyIsLive(env: Record<string, string | undefined> = process.env): boolean {
  const key = env.STRIPE_SECRET_KEY ?? ""
  return key.startsWith("sk_live_") || key.startsWith("rk_live_")
}

/**
 * Asks Stripe (at most every 10 minutes per price) whether the plan's current
 * price charges what is shown, in every plan currency. False on any problem
 * or any failed read.
 */
export async function planPriceMatchesShown(stripe: StripeLike, planId: string, priceId: string | null = checkoutPriceIdFor(planId), interval: BillingInterval = "month"): Promise<boolean> {
  return (await planPriceCheck(stripe, planId, priceId, interval)).ok
}

export async function planPriceCheck(stripe: StripeLike, planId: string, priceId: string | null = checkoutPriceIdFor(planId), interval: BillingInterval = "month"): Promise<PriceCheck> {
  const stored = toStoredPlanId(planId)
  if (!stored || stored === "free" || !priceId) return { ok: false, problems: [{ problem: stored ? "missing" : "unknown_plan" }] }
  const cacheKey = `${stored}:${interval}:${priceId}`
  const now = Date.now()
  const hit = checked.get(cacheKey)
  if (hit && now - hit.at < CHECK_TTL_MS) return { ok: hit.ok, problems: hit.problems }
  try {
    const price = await stripe.prices.retrieve(priceId, { expand: ["currency_options"] })
    const result = checkPlanPrice(stored, price, { requireLivemode: keyIsLive(), interval })
    checked.set(cacheKey, { ok: result.ok, at: now, problems: result.problems })
    if (!result.ok) {
      console.error("[billing] A plan's Stripe price does not charge what the cards show; checkout for it is refused.", {
        plan: stored,
        priceId,
        problems: result.problems,
      })
    }
    return result
  } catch (error) {
    console.error("[billing] Could not read a plan's Stripe price:", { plan: stored, error: (error as Error)?.message })
    return { ok: false, problems: [{ problem: "missing" }] }
  }
}

/** For tests: forget every cached answer. */
export function clearPlanPriceChecks() {
  checked.clear()
}

/** What a refused checkout says. Nothing was charged. */
export const PLAN_PRICE_NOT_READY = "This plan can't be bought for a moment while its price is updated. Nothing was charged. Try again later."

// ---------------------------------------------------------------------------
// The admin's read-only price health (wave 19, /admin/payments/plans)
// ---------------------------------------------------------------------------

export interface PriceHealthCheck {
  name: string
  ok: boolean
  detail?: string
}

/**
 * One line per thing the guard checks, pass or fail, from a PriceCheck: what
 * /admin/payments/plans shows. No secret and no amount Stripe did not send.
 * A price that could not be read at all is one failing line.
 */
export function priceHealthLines(check: PriceCheck, opts: { requireLivemode: boolean }): PriceHealthCheck[] {
  const has = (problem: PriceProblem, currency?: string) => check.problems.find((p) => p.problem === problem && (currency === undefined || p.currency === currency))
  if (has("unknown_plan")) return [{ name: "Plan", ok: false, detail: "Not a paid plan" }]
  if (has("missing") && check.problems.length === 1) return [{ name: "Price readable", ok: false, detail: "No price id configured, or Stripe could not return it" }]
  const lines: PriceHealthCheck[] = [
    { name: "Price readable", ok: true },
    { name: "Active", ok: !has("inactive") },
    { name: "Live mode", ok: !opts.requireLivemode || !has("not_livemode"), detail: opts.requireLivemode ? undefined : "Test key: not required" },
    { name: "Billed every 1 month (or year, for a yearly price), licensed", ok: !has("not_monthly") },
    { name: "Flat per-unit price", ok: !has("not_per_unit") },
  ]
  for (const currency of PLAN_CURRENCIES) {
    const missing = has("missing_currency", currency)
    const wrong = has("wrong_amount", currency)
    lines.push({
      name: `${currency.toUpperCase()} amount`,
      ok: !missing && !wrong,
      detail: missing ? `No ${currency.toUpperCase()} option (expected ${missing.expected})` : wrong ? `Found ${wrong.found}, expected ${wrong.expected}` : undefined,
    })
  }
  return lines
}

/** Whether the configured secret key is a live key (the admin page says which mode it checked in). */
export function stripeKeyIsLive(env: Record<string, string | undefined> = process.env): boolean {
  return keyIsLive(env)
}
