/**
 * ===========================================================================
 *  THE PLANS, IN ONE PLACE (wave 19)
 * ===========================================================================
 * Every plan fact Storelib sells or enforces is written here once: the ids,
 * the names, the monthly prices per currency, the Storelib platform fee,
 * website / page / storage / AI limits and the feature switches. The older
 * tables read from it and keep their exports:
 *
 *   lib/billing/plans.ts          cards, comparison, questions (display)
 *   lib/billing/stripe-prices.ts  which Stripe price is which plan
 *   lib/billing/price-guard.ts    the Stripe prices charge what is shown
 *   lib/sites/plan.ts             website limits and switches
 *   lib/storage/plans.ts          storage quotas (+ the grandfather rule)
 *   lib/payments/fees/*           the platform fee per sale
 *
 * PURE AND CLIENT SAFE: no imports, no database. The one environment read is
 * which prices a deploy sells (pricesOn, yearlyOn below), written into the
 * code at build by next.config.mjs. The Stripe price ids (environment) live
 * in lib/billing/stripe-prices.ts.
 *
 * IDS. People read "Free", "Grow", "Pro". The public id of Grow is `grow`;
 * the STORED id (creators.subscription_plan_id, subscriptions.plan_id,
 * Stripe metadata plan_id, fee audit rows) is and stays `growth`, so every
 * existing row, subscription and webhook keeps working. toStoredPlanId and
 * toPublicPlanId convert both ways; anything that writes a row or Stripe
 * metadata writes the STORED id.
 */

export type PublicPlanId = "free" | "grow" | "pro"
export type StoredPlanId = "free" | "growth" | "pro"
export type PaidStoredPlanId = Exclude<StoredPlanId, "free">

/** The currencies a plan is sold in (the Stripe prices' currency_options). Lowercase, as Stripe writes them. */
export const PLAN_CURRENCIES = ["usd", "eur", "gbp"] as const
export type PlanCurrency = (typeof PLAN_CURRENCIES)[number]
/** No region match, no choice: US dollars. */
export const DEFAULT_PLAN_CURRENCY: PlanCurrency = "usd"

export function isPlanCurrency(v: unknown): v is PlanCurrency {
  return typeof v === "string" && (PLAN_CURRENCIES as readonly string[]).includes(v.toLowerCase())
}

/**
 * GROW 19 AND PRO 99, AND YEARLY AT TEN MONTHS (the owner, 2026-12). They were
 * 19.90 and 99.90. A card may only say what Stripe charges, so the new prices
 * are on in a deploy that names the new Stripe prices (STRIPE_GROW_MONTHLY_PRICE_ID
 * and STRIPE_PRO_MONTHLY_PRICE_ID, and for yearly STRIPE_GROW_YEARLY_PRICE_ID and
 * STRIPE_PRO_YEARLY_PRICE_ID): next.config.mjs reads them at build and writes
 * these two switches into the server and browser code. Off, everything is as
 * it was: 19.90 and 99.90, monthly only. Read as functions, not constants, so a
 * test can turn them on.
 */
export function pricesOn(): boolean {
  return process.env.STORELIB_PRICES_2026_12 === "1"
}

/** Yearly billing is sold: the new prices are on and both yearly Stripe prices are named. */
export function yearlyOn(): boolean {
  return pricesOn() && process.env.STORELIB_YEARLY_PRICES === "1"
}

/** How often a plan is billed. Yearly only while yearlyOn(). */
export type BillingInterval = "month" | "year"

export function isBillingInterval(v: unknown): v is BillingInterval {
  return v === "month" || v === "year"
}

const everywhere = (minor: number): Record<PlanCurrency, number> => ({ usd: minor, eur: minor, gbp: minor })

/** The interval every plan is billed at unless yearly is chosen (yearlyOn). */
export const PLAN_INTERVAL = "month" as const

/**
 * WHEN WAVE 19's NEW LIMITS START. A paid subscription that already existed
 * before this moment keeps the storage it was sold (see grandfatheredStorage
 * below and lib/storage/plans.ts storageQuotaFor). The snapshot of who that
 * is is taken by run-now part 478 from the data that exists today.
 */
export const W19_CUTOVER_AT = "2026-12-07T00:00:00.000Z"

/**
 * PAGES ARE UNLIMITED ON EVERY PLAN. This ceiling is not a plan limit and is
 * never advertised: it only stops a script (or a runaway agent) from writing
 * tens of thousands of pages into one site. Kept apart from the plan table
 * on purpose.
 */
export const PAGES_PER_SITE_ABUSE_CEILING = 500

const GB = 1024 * 1024 * 1024

export interface PlanConfig {
  /** The id stored in rows and Stripe metadata. */
  id: StoredPlanId
  /** The id the spec, URLs and new code may use. */
  publicId: PublicPlanId
  /** The name a person reads; never translated. */
  name: string
  /** What the plan costs a month, in minor units, per currency. Free is 0 everywhere. */
  monthlyPriceMinor: Record<PlanCurrency, number>
  /** What the plan costs paid once a year (ten months), in minor units, per currency. Sold only while yearlyOn(). */
  yearlyPriceMinor: Record<PlanCurrency, number>
  /** Storelib's own fee on each sale, as a fraction (0.03 = 3%). Stripe's processing is separate (lib/payments/fees/processing.ts). */
  platformFeeRate: number
  /** Websites (sites of kind 'site') a creator may have. */
  maxSites: number
  /** Pages per website: null means unlimited (PAGES_PER_SITE_ABUSE_CEILING still applies). */
  maxPagesPerSite: number | null
  /** Storage for a subscriber who started on or after W19_CUTOVER_AT (and for Free). */
  storageBytes: number
  /** Storage a subscriber on this plan since before W19_CUTOVER_AT keeps while they stay on it. Null: none. */
  grandfatheredStorageBytes: number | null
  /**
   * AI website edits a calendar month (one site_agent_runs row each; runs on
   * the creator's own AI key do not count). Never unlimited.
   */
  aiEditsPerMonth: number
  /**
   * A SAFETY CAP, NOT A FEATURE (wave 19 entitlements): the most Storelib's
   * own AI may cost for this creator in a calendar month, in US dollars, from
   * the cost recorded per run (site_agent_runs.cost_usd, the AI usage ledger).
   * Reached, Storelib AI stops for the month even with edits left; runs on the
   * creator's own AI key never count. Never advertised (lib/ai-usage/quota.ts).
   * Wave 20, changed on purpose: Free $35, Grow $75, Pro $200 (wave 19 had
   * $1, $8 and $40, chosen without data, and they stopped Start with AI).
   * One Start with AI build is about $12 to $15 of model calls
   * (lib/ai-builder/agent/model-routing.ts estimateSiteUsd: plan on
   * claude-opus-5-5 at medium, the build and its repairs on claude-opus-5-5
   * at high, $14.46), and one Ask AI edit about $0.30 to $0.50 (a logged run:
   * 167k input tokens, two thirds read from cache, 2.3k out, on Opus). Each
   * cap lets the plan build every website it keeps once, with room for edits:
   * Free 2 sites ($29) + about 15 edits; Grow 5 sites ($72) or one build and
   * about 150 edits; Pro 10 sites ($145) + about 100 edits. A single build
   * is at most 43% of any cap. Never unlimited: it is still a ceiling.
   */
  aiMonthlyCostCapUsd: number
  /** May connect and manage a custom domain. */
  customDomain: boolean
  /** May turn off Storelib branding on websites and the creator page (optional, the creator's choice). */
  removeBranding: boolean
  /** Shows the paid membership badge. A plan badge, NOT identity verification. */
  paidBadge: boolean
  /** Premium (paid) templates. */
  premiumTemplates: boolean
  /** Custom code in the site head. */
  customCode: boolean
  /** Shopify Storefront integration. */
  shopify: boolean
  /**
   * Priority support. False everywhere: no support queue or SLA exists that
   * would make it true, so it is never advertised (the owner's rule: only if
   * operationally supported).
   */
  prioritySupport: false
}

/*
  AI EDITS, AND WHY THESE NUMBERS (wave 19). One edit is one website agent
  run (lib/sites/agent/run.ts monthlyQuotaError counts site_agent_runs). A run
  costs from about a cent (the cheap model on a small edit) to a few tens of
  cents (a multi-file job on the larger models; lib/sites/agent/models.ts,
  cost_usd per run). At ~$0.15 a heavy run:
    Free  100   worst case ~$15 a month for a free account (it was 200, ~$30;
                halved on purpose, Free is unpaid; still a dozen full builds
                and their iterations, so a first site can be finished).
                FLAGGED for the owner.
    Grow  500   kept as today (not lowered for paying customers). Fully used on
                heavy runs it could cost more than $19.90: FLAGGED for the owner
    Pro   1000  kept as today (same flag against $99.90)
  Runs on the creator's own AI key never count. Never "unlimited".
*/
export const PLAN_CONFIG: Readonly<Record<StoredPlanId, Readonly<PlanConfig>>> = {
  free: {
    id: "free",
    publicId: "free",
    name: "Free",
    monthlyPriceMinor: { usd: 0, eur: 0, gbp: 0 },
    yearlyPriceMinor: { usd: 0, eur: 0, gbp: 0 },
    platformFeeRate: 0.03,
    maxSites: 2,
    maxPagesPerSite: null,
    storageBytes: 5 * GB,
    grandfatheredStorageBytes: null,
    aiEditsPerMonth: 100,
    aiMonthlyCostCapUsd: 35,
    customDomain: false,
    removeBranding: false,
    paidBadge: false,
    premiumTemplates: false,
    customCode: false,
    shopify: false,
    prioritySupport: false,
  },
  growth: {
    id: "growth",
    publicId: "grow",
    /* i18n-ignore-next-line: a plan's name, never translated. */
    name: "Grow",
    /* 19 once the new Stripe prices are named (pricesOn), 19.90 until then. */
    get monthlyPriceMinor() {
      return everywhere(pricesOn() ? 1900 : 1990)
    },
    yearlyPriceMinor: everywhere(19000),
    platformFeeRate: 0.015,
    maxSites: 5,
    maxPagesPerSite: null,
    storageBytes: 10 * GB,
    grandfatheredStorageBytes: 25 * GB,
    aiEditsPerMonth: 500,
    aiMonthlyCostCapUsd: 75,
    customDomain: true,
    removeBranding: true,
    paidBadge: true,
    premiumTemplates: true,
    customCode: false,
    shopify: false,
    prioritySupport: false,
  },
  pro: {
    id: "pro",
    publicId: "pro",
    name: "Pro",
    /* 99 once the new Stripe prices are named (pricesOn), 99.90 until then. */
    get monthlyPriceMinor() {
      return everywhere(pricesOn() ? 9900 : 9990)
    },
    yearlyPriceMinor: everywhere(99000),
    platformFeeRate: 0,
    maxSites: 10,
    maxPagesPerSite: null,
    storageBytes: 25 * GB,
    grandfatheredStorageBytes: 100 * GB,
    aiEditsPerMonth: 1000,
    aiMonthlyCostCapUsd: 200,
    customDomain: true,
    removeBranding: true,
    paidBadge: true,
    premiumTemplates: true,
    customCode: true,
    shopify: true,
    prioritySupport: false,
  },
}

export const STORED_PLAN_IDS: readonly StoredPlanId[] = ["free", "growth", "pro"]
export const PUBLIC_PLAN_IDS: readonly PublicPlanId[] = ["free", "grow", "pro"]
export const PAID_PLAN_IDS: readonly PaidStoredPlanId[] = ["growth", "pro"]

/**
 * The stored id for any spelling: "grow" and "growth" are Grow, "pro" and the
 * pre-rename "professional" are Pro, "free" is Free. Case and spaces are
 * ignored. Null for anything else (callers decide; see normalizePlanId).
 */
export function toStoredPlanId(id: unknown): StoredPlanId | null {
  if (typeof id !== "string") return null
  const v = id.toLowerCase().trim()
  if (v === "free") return "free"
  if (v === "grow" || v === "growth") return "growth"
  if (v === "pro" || v === "professional") return "pro"
  return null
}

/** The public id for any spelling ("growth" reads "grow"). Null for anything unknown. */
export function toPublicPlanId(id: unknown): PublicPlanId | null {
  const stored = toStoredPlanId(id)
  return stored ? PLAN_CONFIG[stored].publicId : null
}

/** The stored id, unknown and empty read as Free (the reading every entitlement table has always used). */
export function normalizePlanId(id: unknown): StoredPlanId {
  return toStoredPlanId(id) ?? "free"
}

/** The plan's config for any spelling; unknown is Free. */
export function planConfig(id: unknown): Readonly<PlanConfig> {
  return PLAN_CONFIG[normalizePlanId(id)]
}

export function isPaidStoredPlan(id: unknown): id is PaidStoredPlanId {
  const s = toStoredPlanId(id)
  return s === "growth" || s === "pro"
}

/** The monthly price in a currency, minor units; null for a currency the plan is not sold in. */
export function planMonthlyPriceMinor(id: unknown, currency: string): number | null {
  const c = currency.toLowerCase()
  if (!isPlanCurrency(c)) return null
  return planConfig(id).monthlyPriceMinor[c]
}

/** The price for one billing period in a currency, minor units; null for a currency the plan is not sold in. */
export function planPeriodPriceMinor(id: unknown, currency: string, interval: BillingInterval = "month"): number | null {
  const c = currency.toLowerCase()
  if (!isPlanCurrency(c)) return null
  const p = planConfig(id)
  return interval === "year" ? p.yearlyPriceMinor[c] : p.monthlyPriceMinor[c]
}

/**
 * Statuses that grant a paid plan's entitlements. past_due is the GRACE
 * (wave 19): while Stripe retries a failed renewal the plan and its fee rate
 * stay; once Stripe gives up the subscription becomes canceled or unpaid and
 * the plan is Free. incomplete (a first payment not made) never entitles.
 * lib/billing/subscription-state.ts is the one place this is read from
 * (ENTITLED_STATUSES, effectivePlanForStatus).
 */
export const ENTITLING_STATUSES = ["active", "trialing", "past_due"] as const

/** The plan a creator row is entitled to: a paid plan only while its status entitles, else Free. */
export function effectivePlanId(planId: unknown, status: unknown): StoredPlanId {
  const stored = normalizePlanId(planId)
  if (stored === "free") return "free"
  const s = typeof status === "string" && status ? status.toLowerCase() : "active"
  return (ENTITLING_STATUSES as readonly string[]).includes(s) ? stored : "free"
}

/**
 * STATUSES THAT KEEP A PAID PLAN'S FEATURES (wave 19 entitlements). Websites,
 * storage, AI, a custom domain, branding and the paid badge follow the plan
 * while the subscription is active or trialing, and while it is past_due:
 * Stripe is still retrying the card, and taking a store's domain or website
 * away during a retry is the wrong answer to a failed card (the same set as
 * lib/billing/subscription-state ENTITLED_STATUSES). canceled, unpaid,
 * incomplete, incomplete_expired and anything unknown read as Free. An empty
 * status is "active" (a row written before statuses were stored, or an
 * admin's assigned plan).
 *
 * The FEE at checkout reads effectivePlanId above (active / trialing), which
 * the billing code owns; this set is for entitlements only.
 */
export const FEATURE_STATUSES = ENTITLING_STATUSES

/** The plan whose features a creator row gets (FEATURE_STATUSES above). Never trust a plan the browser sends: pass the row. */
export function entitledPlanId(planId: unknown, status: unknown): StoredPlanId {
  const stored = normalizePlanId(planId)
  if (stored === "free") return "free"
  const s = typeof status === "string" && status.trim() ? status.toLowerCase().trim() : "active"
  return (FEATURE_STATUSES as readonly string[]).includes(s) ? stored : "free"
}

/** The upgrade page every "upgrade" in a refusal links to. */
export const UPGRADE_PATH = "/app/settings/billing/upgrade"

/**
 * THE PUBLIC PROJECTION: what a pricing page, an upgrade modal or the billing
 * screen may show. Plain data, no functions, safe to serialise to a client.
 */
export interface PublicPlan {
  id: PublicPlanId
  storedId: StoredPlanId
  name: string
  monthlyPriceMinor: Record<PlanCurrency, number>
  yearlyPriceMinor: Record<PlanCurrency, number>
  platformFeeRate: number
  maxSites: number
  pagesUnlimited: true
  storageBytes: number
  aiEditsPerMonth: number
  customDomain: boolean
  removeBranding: boolean
  paidBadge: boolean
  premiumTemplates: boolean
  customCode: boolean
  shopify: boolean
}

export function publicPlans(): PublicPlan[] {
  return STORED_PLAN_IDS.map((id) => {
    const p = PLAN_CONFIG[id]
    return {
      id: p.publicId,
      storedId: p.id,
      name: p.name,
      monthlyPriceMinor: { ...p.monthlyPriceMinor },
      yearlyPriceMinor: { ...p.yearlyPriceMinor },
      platformFeeRate: p.platformFeeRate,
      maxSites: p.maxSites,
      pagesUnlimited: true as const,
      storageBytes: p.storageBytes,
      aiEditsPerMonth: p.aiEditsPerMonth,
      customDomain: p.customDomain,
      removeBranding: p.removeBranding,
      paidBadge: p.paidBadge,
      premiumTemplates: p.premiumTemplates,
      customCode: p.customCode,
      shopify: p.shopify,
    }
  })
}
