/**
 * ===========================================================================
 *  WHICH STRIPE PRICE IS WHICH PLAN
 * ===========================================================================
 * One place for the plan prices in Stripe, read by checkout
 * (app/api/billing/subscription/create), a plan change
 * (app/api/billing/subscription/change) and everything that reads a
 * subscription back (lib/billing/subscription-state paidPlanFromPrice, so the
 * webhook's sync and the Billing tab).
 *
 * GROW WENT FROM $29 TO $14, THEN TO $19 (the owner, round 73). A Stripe
 * price's amount cannot be edited, so Grow has a price per amount on the same
 * Stripe product:
 *
 *   PRICE_GROWTH_MONTHLY          the $19 price every new Grow checkout uses
 *   PRICE_GROWTH_MONTHLY_LEGACY   the older Grow prices, comma separated: the
 *                                 $14 one (what PRICE_GROWTH_MONTHLY named
 *                                 before round 73) and any $29 one. Their
 *                                 subscribers keep paying what they signed
 *                                 up at; nobody is moved to $19
 *
 * All are read as `growth`, and so is the $29 price this code always knew
 * (LEGACY_GROWTH_PRICE_ID), so a subscriber on any of them is Grow throughout.
 * A subscription on a Grow price missing from that list still stays Grow: the
 * checkout wrote plan_id "growth" on it, and a paying subscription on a price
 * this code does not know keeps the stored paid plan (lib/billing/subscription-state).
 *
 * NEVER A PRICE THE PAGE DID NOT SHOW. Every screen says PRO_PRICE_CENTS
 * (lib/billing/plans). Until PRICE_GROWTH_MONTHLY names a $19 price, the
 * price it names (the $14 one, or the $29 fallback below) does not match
 * the card. lib/billing/grow-price-guard asks Stripe what the price
 * charges, and a Grow checkout or upgrade is refused (nothing charged) while
 * it is anything but PRO_PRICE_CENTS a month in US dollars.
 *
 * Pure but for the plan table's price switches (lib/billing/plan-config, no
 * imports of its own), so the subscription readers stay light.
 */
import { pricesOn, yearlyOn, type BillingInterval } from "./plan-config"
/** The $29 Grow price, live since the plans were made. Kept as `growth` for every subscriber still on it. */
export const LEGACY_GROWTH_PRICE_ID = "price_1SzBWaBYevnBVyznNCTOXDoS"
/** The $99 Pro price (plan id `pro`). */
export const DEFAULT_PRO_PRICE_ID = "price_1SzBXSBYevnBVyznYjXfOOXX"

function envList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v.startsWith("price_"))
}

/*
  WAVE 19: THE NEW MULTI-CURRENCY PRICES. Grow $19.90 / €19.90 / £19.90 and
  Pro $99.90 / €99.90 / £99.90 a month (lib/billing/plan-config), one Stripe
  price per plan with currency_options for USD, EUR and GBP, named in Vercel
  as STRIPE_GROW_PRICE_ID and STRIPE_PRO_PRICE_ID. Those are read first; the
  old names (PRICE_GROWTH_MONTHLY, PRICE_PRO_MONTHLY) are the fallback, and
  every price a subscriber may still be on keeps resolving to its plan:
    Grow  STRIPE_GROW_PRICE_ID, PRICE_GROWTH_MONTHLY, PRICE_GROWTH_MONTHLY_LEGACY, LEGACY_GROWTH_PRICE_ID
    Pro   STRIPE_PRO_PRICE_ID, PRICE_PRO_MONTHLY, PRICE_PRO_MONTHLY_LEGACY, DEFAULT_PRO_PRICE_ID
  Existing subscribers stay on the price they signed up at (Stripe keeps
  billing it); a checkout or a plan change only ever uses the current one,
  and only while lib/billing/price-guard says it charges what is shown.
*/

type Env = Record<string, string | undefined>

/*
  GROW 19, PRO 99 AND YEARLY (the owner, 2026-12). New prices, under new names, so the 19.90 ones stay readable for
  everyone already on them:
    STRIPE_GROW_MONTHLY_PRICE_ID   Grow, 19 a month, USD with EUR and GBP options at 19
    STRIPE_PRO_MONTHLY_PRICE_ID    Pro, 99 a month, the same
    STRIPE_GROW_YEARLY_PRICE_ID    Grow, 190 a year
    STRIPE_PRO_YEARLY_PRICE_ID     Pro, 990 a year
  A checkout uses them only while the cards show them (plan-config pricesOn and yearlyOn, written at build from these
  same names by next.config.mjs). Every one of them is always read back as its plan, so a subscriber on any is known.
*/
function newMonthly(env: Env, name: "STRIPE_GROW_MONTHLY_PRICE_ID" | "STRIPE_PRO_MONTHLY_PRICE_ID"): string | null {
  return pricesOn() ? envPrice(env[name]) : null
}

function envPrice(value: string | undefined): string | null {
  const v = value?.trim()
  return v && v.startsWith("price_") ? v : null
}

/** The price a new Grow checkout uses: STRIPE_GROW_PRICE_ID, else PRICE_GROWTH_MONTHLY, else the legacy one (refused by the price guard while it is not the shown price). */
export function growthPriceId(env: Env = process.env): string {
  return newMonthly(env, "STRIPE_GROW_MONTHLY_PRICE_ID") || envPrice(env.STRIPE_GROW_PRICE_ID) || envPrice(env.PRICE_GROWTH_MONTHLY) || LEGACY_GROWTH_PRICE_ID
}

/** The price a new Pro checkout uses: STRIPE_PRO_PRICE_ID, else PRICE_PRO_MONTHLY, else the $99 default (refused by the price guard while it is not the shown price). */
export function proPriceId(env: Env = process.env): string {
  return newMonthly(env, "STRIPE_PRO_MONTHLY_PRICE_ID") || envPrice(env.STRIPE_PRO_PRICE_ID) || envPrice(env.PRICE_PRO_MONTHLY) || DEFAULT_PRO_PRICE_ID
}

/** The yearly price a new checkout uses for a plan, or null while yearly is not sold (yearlyOn) or not named. */
export function yearlyPriceIdFor(planId: string | null | undefined, env: Env = process.env): string | null {
  if (!yearlyOn()) return null
  const v = (planId ?? "").toLowerCase().trim()
  if (v === "grow" || v === "growth") return envPrice(env.STRIPE_GROW_YEARLY_PRICE_ID)
  if (v === "pro") return envPrice(env.STRIPE_PRO_YEARLY_PRICE_ID)
  return null
}

/** The price a new checkout uses for a plan (either spelling of Grow) and interval; null for Free, anything unknown, or yearly while it is not sold. */
export function checkoutPriceIdFor(planId: string | null | undefined, env: Env = process.env, interval: BillingInterval = "month"): string | null {
  if (interval === "year") return yearlyPriceIdFor(planId, env)
  const v = (planId ?? "").toLowerCase().trim()
  if (v === "grow" || v === "growth") return growthPriceId(env)
  if (v === "pro") return proPriceId(env)
  return null
}

/** Every price id read as Grow: the current one, the old env names, PRICE_GROWTH_MONTHLY_LEGACY's ($14, $29) and the old $29 one. */
export function growthPriceIds(env: Env = process.env): string[] {
  return [...new Set([growthPriceId(env), envPrice(env.STRIPE_GROW_MONTHLY_PRICE_ID), envPrice(env.STRIPE_GROW_YEARLY_PRICE_ID), envPrice(env.STRIPE_GROW_PRICE_ID), envPrice(env.PRICE_GROWTH_MONTHLY), ...envList(env.PRICE_GROWTH_MONTHLY_LEGACY), LEGACY_GROWTH_PRICE_ID].filter((v): v is string => !!v))]
}

/** Every price id read as Pro: the current one, PRICE_PRO_MONTHLY (the $99 price once STRIPE_PRO_PRICE_ID is set), PRICE_PRO_MONTHLY_LEGACY and the default $99 one. */
export function proPriceIds(env: Env = process.env): string[] {
  return [...new Set([proPriceId(env), envPrice(env.STRIPE_PRO_MONTHLY_PRICE_ID), envPrice(env.STRIPE_PRO_YEARLY_PRICE_ID), envPrice(env.STRIPE_PRO_PRICE_ID), envPrice(env.PRICE_PRO_MONTHLY), ...envList(env.PRICE_PRO_MONTHLY_LEGACY), DEFAULT_PRO_PRICE_ID].filter((v): v is string => !!v))]
}

/** The Grow prices a subscriber may still be on that are not the current one. */
export function legacyGrowthPriceIds(env: Env = process.env): string[] {
  const current = growthPriceId(env)
  return growthPriceIds(env).filter((id) => id !== current)
}

/** The Pro prices a subscriber may still be on that are not the current one. */
export function legacyProPriceIds(env: Env = process.env): string[] {
  const current = proPriceId(env)
  return proPriceIds(env).filter((id) => id !== current)
}

/*
  THE 19 / 99 PRICES CHECKOUT MAKES ITSELF (the owner, 2026-12: "only 19 and 99", without a Stripe dashboard step).
  When the four new prices are not named in Vercel, lib/billing/plan-price-ensure finds them in Stripe by these lookup
  keys, or creates them once on the Grow and Pro products. Their ids are not known here, so a price is also read as
  its plan by its lookup key (the webhook's subscription carries it).
*/
export const PLAN_PRICE_LOOKUP_KEYS = {
  growth: { month: "storelib_grow_month_1900", year: "storelib_grow_year_19000" },
  pro: { month: "storelib_pro_month_9900", year: "storelib_pro_year_99000" },
} as const

/** The plan a lookup key is (PLAN_PRICE_LOOKUP_KEYS), or null. */
export function planFromLookupKey(key: string | null | undefined): "growth" | "pro" | null {
  if (!key) return null
  for (const plan of ["growth", "pro"] as const) {
    if (Object.values(PLAN_PRICE_LOOKUP_KEYS[plan]).includes(key as never)) return plan
  }
  return null
}

/** The price a plan's own new price is named as in Vercel (STRIPE_GROW_MONTHLY_PRICE_ID and the rest), or null. Not switched: the caller decides. */
export function namedPlanPriceId(planId: string | null | undefined, interval: BillingInterval, env: Env = process.env): string | null {
  const v = (planId ?? "").toLowerCase().trim()
  const grow = v === "grow" || v === "growth"
  if (!grow && v !== "pro") return null
  if (interval === "year") return envPrice(grow ? env.STRIPE_GROW_YEARLY_PRICE_ID : env.STRIPE_PRO_YEARLY_PRICE_ID)
  return envPrice(grow ? env.STRIPE_GROW_MONTHLY_PRICE_ID : env.STRIPE_PRO_MONTHLY_PRICE_ID)
}

/** The 19.90 / 99.90 price (or the older one) a plan has always sold at: its Stripe product is where a new price goes. */
export function basePlanPriceId(planId: "growth" | "pro", env: Env = process.env): string {
  return planId === "growth"
    ? envPrice(env.STRIPE_GROW_PRICE_ID) || envPrice(env.PRICE_GROWTH_MONTHLY) || LEGACY_GROWTH_PRICE_ID
    : envPrice(env.STRIPE_PRO_PRICE_ID) || envPrice(env.PRICE_PRO_MONTHLY) || DEFAULT_PRO_PRICE_ID
}

type PriceRef = string | { id?: string | null; lookup_key?: string | null } | null | undefined

/** The plan a Stripe price is (its id, or the whole price so its lookup key counts too), or null for a price this code does not know. Never "free". Returns the STORED id ("growth"). */
export function planFromPriceId(price: PriceRef, env: Env = process.env): "growth" | "pro" | null {
  if (!price) return null
  if (typeof price !== "string") {
    return (price.id ? planFromPriceId(price.id, env) : null) ?? planFromLookupKey(price.lookup_key)
  }
  const priceId = price
  if (growthPriceIds(env).includes(priceId)) return "growth"
  if (proPriceIds(env).includes(priceId)) return "pro"
  /* The live account's own ids, whatever the environment says (as before). */
  if (priceId.includes("SzBWa")) return "growth"
  if (priceId.includes("SzBXS")) return "pro"
  return null
}
