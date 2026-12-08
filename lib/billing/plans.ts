/**
 * The plans Storelib sells, and how every screen names them.
 *
 * Three plans are offered: Free, Grow and Pro, at 19 and 99 a month in USD,
 * EUR and GBP once the new Stripe prices are named (19.90 and 99.90 before),
 * and yearly at ten months while it is sold (the owner, 2026-12; every number
 * is lib/billing/plan-config.ts). Grow is the internal plan id `growth` (public
 * id `grow`) and Pro is the internal plan id `pro`. The ids stay as they are
 * everywhere money moves (checkout, webhooks, fees, limits, Stripe metadata);
 * only the names a person reads changed (pricing round 5: the Grow plan was
 * called Pro and the $99 plan Scale).
 *
 * The feature lists are written FROM the entitlement tables rather than beside
 * them, so a card cannot promise something the plan does not get:
 *   plans    lib/billing/plan-config.ts (the one table)
 *   fees     lib/billing/fee-calculator.ts
 *   sites    lib/sites/plan.ts
 *   storage  lib/storage/plans.ts
 *
 * Pure and client safe: every import here is a table, not a database client.
 */
import { cardRateLabel, standardRateFor } from "./fee-calculator"
import { PLAN_CONFIG, isPlanCurrency, planMonthlyPriceMinor, planPeriodPriceMinor, toStoredPlanId, type PlanCurrency } from "./plan-config"
import { siteLimits, type SitePlan } from "@/lib/sites/plan"
import { PLAN_LIMITS, formatBytes } from "@/lib/storage/plans"
import { tt } from "@/lib/i18n/text"
import { appLocale } from "@/lib/i18n/format"

export type PlanId = "free" | "growth" | "pro"
export type OfferedPlanId = "free" | "growth" | "pro"
export type { PublicPlanId, StoredPlanId, PlanCurrency } from "./plan-config"

/** The plan id a Grow checkout sends (the $19 plan). Never "pro": that is the $99 plan, sold as Pro. */
export const PRO_CHECKOUT_PLAN_ID = "growth" as const

/** The plan id a Pro checkout sends: the $99 plan and its Stripe price. */
export const SCALE_CHECKOUT_PLAN_ID = "pro" as const

export const OFFERED_PLAN_IDS: readonly OfferedPlanId[] = ["free", PRO_CHECKOUT_PLAN_ID, SCALE_CHECKOUT_PLAN_ID]

/**
 * What Grow (`growth`) costs a month, in US cents: $19.90 (wave 19; it was
 * $29, $14, then $19). The same amount in euro and pound cents is
 * PLAN_CONFIG.growth.monthlyPriceMinor. The Stripe price is
 * STRIPE_GROW_PRICE_ID (lib/billing/stripe-prices.ts), and a checkout is
 * refused while it charges anything else (lib/billing/price-guard.ts).
 */
export const PRO_PRICE_CENTS = PLAN_CONFIG.growth.monthlyPriceMinor.usd

/** What Pro (`pro`) costs a month, in US cents: $99.90 (wave 19). */
export const SCALE_PRICE_CENTS = PLAN_CONFIG.pro.monthlyPriceMinor.usd

/** A plan's monthly price in a plan currency, minor units (0 for Free). */
export function planPriceMinor(id: string, currency: PlanCurrency = "usd"): number {
  const stored = toStoredPlanId(id) ?? "free"
  return PLAN_CONFIG[stored].monthlyPriceMinor[currency]
}

/* Yearly billing is back (the owner, 2026-12) at ten months' price, sold only
   while lib/billing/plan-config yearlyOn: planPeriodPriceMinor reads it. */

const DISPLAY_NAMES: Record<PlanId, string> = {
  free: "Free",
  /* i18n-ignore-next-line: a plan's name, never translated, like Free and Pro. */
  growth: "Grow",
  pro: "Pro",
}

/** The name a person reads for any plan id, including ones no longer sold. */
export function planDisplayName(id: string | null | undefined): string {
  const key = (id ?? "free").toLowerCase().trim()
  if (key === "professional") return DISPLAY_NAMES.pro
  return DISPLAY_NAMES[key as PlanId] ?? DISPLAY_NAMES.free
}

/** $19 rather than $19.00, and $19.90 only if a price really has cents. In euro or pounds with `currency`. */
export function formatPlanPrice(cents: number, currency: PlanCurrency = "usd"): string {
  const amount = cents / 100
  const text = cents % 100 === 0 ? amount.toFixed(0) : amount.toFixed(2)
  return `${currency === "eur" ? "€" : currency === "gbp" ? "£" : "$"}${text}`
}

/**
 * A stored plan row (subscription_plans) with the price the code charges.
 * The table's `growth` row was written at $29 and may still say so on a
 * database run-now part 476 has not reached; the price a person reads is
 * always the one checkout charges (PRO_PRICE_CENTS, SCALE_PRICE_CENTS).
 */
export function withCodePrice<T extends { id?: string; price_cents?: number } | null | undefined>(plan: T): T {
  if (!plan || !plan.id) return plan
  if (plan.id === PRO_CHECKOUT_PLAN_ID) return { ...plan, price_cents: PRO_PRICE_CENTS }
  if (plan.id === SCALE_CHECKOUT_PLAN_ID) return { ...plan, price_cents: SCALE_PRICE_CENTS }
  return plan
}

/**
 * THE PRICE A SUBSCRIBER REALLY PAYS (round 73). Grow went from $14 to $19
 * for new subscriptions only: nobody already on Grow is moved, so Stripe
 * keeps billing them the price they signed up at. Their Current plan card
 * says that price, read from the subscription's own Stripe price, rather
 * than the $19 on sale. Only a monthly price on the same plan, billed in
 * USD, EUR or GBP, is taken (wave 19: the row then also carries `currency`);
 * anything else (no price on the subscription, another currency or interval,
 * a different plan) leaves the row as it was.
 */
export function withSubscribedPrice<T extends { id?: string; price_cents?: number } | null | undefined>(
  plan: T,
  subscribed: {
    planId: string | null | undefined
    /** The subscription's own currency (Stripe's `subscription.currency`): what it is really billed in. Defaults to the price's. */
    currency?: string | null
    price?: {
      unit_amount?: number | null
      currency?: string | null
      recurring?: { interval?: string | null; interval_count?: number | null } | null
      currency_options?: Record<string, { unit_amount?: number | null } | null | undefined> | null
    } | null
  } | null | undefined,
): T {
  if (!plan || !plan.id || !subscribed || subscribed.planId !== plan.id) return plan
  const price = subscribed.price
  if (!price) return plan
  /* Monthly, or (the owner, 2026-12) yearly: a yearly subscriber's card says the year's price and "/year". */
  const interval = price.recurring?.interval
  if ((interval !== "month" && interval !== "year") || (price.recurring?.interval_count ?? 1) !== 1) return plan
  /*
    WAVE 19: IN THE SUBSCRIPTION'S OWN CURRENCY. A multi-currency price bills a euro or pound subscription from
    its currency option, while the price's unit_amount is its default (dollar) figure. The amount is the
    option's when Stripe sent it, else the plan table's for that currency (the figure lib/billing/price-guard
    holds every current price to). A legacy one-currency price ($14, $19) is its own unit_amount, as before.
  */
  const base = String(price.currency ?? "").toLowerCase()
  const cur = String(subscribed.currency ?? base).toLowerCase()
  if (!isPlanCurrency(cur)) return plan
  let amount: number | null | undefined
  if (cur === base) amount = price.unit_amount
  else amount = price.currency_options?.[cur]?.unit_amount ?? (interval === "year" ? planPeriodPriceMinor(plan.id, cur, "year") : planMonthlyPriceMinor(plan.id, cur))
  if (typeof amount !== "number" || amount <= 0) return plan
  const withCurrency = (interval === "year" ? { ...plan, currency: cur, interval: "year" } : { ...plan, currency: cur }) as T
  return amount === plan.price_cents ? withCurrency : { ...withCurrency, price_cents: amount }
}

/** Copies a plan row with the name people should read. */
export function withPlanLabel<T extends { id?: string; name?: string } | null | undefined>(plan: T): T {
  if (!plan || !plan.id) return plan
  return { ...plan, name: planDisplayName(plan.id) }
}

/** The plan's Storelib fee as a highlight: one rate on every sale since wave 19 ("Storelib fee 1.5% per sale"). */
function feeLine(id: PlanId): string {
  return tt("Storelib fee {rate} per sale", { rate: cardRateLabel(id) })
}

/**
 * What a plan includes, in the order it matters to a seller. Written for all
 * three ids so a legacy subscriber's billing screen is described as truthfully
 * as the plans on sale.
 */
export function planHighlights(id: PlanId): string[] {
  const sites = siteLimits(id as SitePlan)
  const storage = PLAN_LIMITS[id]
  const lines = [feeLine(id)]

  if (sites.customDomain) lines.push(tt("Your own domain"))
  if (sites.removeBranding) lines.push(tt("Hide Storelib branding"))
  /* Wave 19: the paid plan badge (plan-config paidBadge). A plan badge, never identity verification. */
  if (PLAN_CONFIG[id].paidBadge) lines.push(tt("Paid member badge"))
  if (id === "free") lines.push(tt("Unlimited products, courses, memberships and services"))

  lines.push(tt("{maxSites} websites, unlimited pages", { maxSites: sites.maxSites }))
  lines.push(tt("{size} of file storage", { size: formatBytes(storage.storageQuotaBytes) }))
  lines.push(tt("{aiEditsPerMonth} AI edits a month", { aiEditsPerMonth: sites.aiEditsPerMonth }))
  return lines
}

/* ─── What each card says ─────────────────────────────────────────────── */

/**
 * The lines on the cards, each one written from the table that decides it
 * where there is one, so a card cannot promise what the plan does not get.
 * The rest name things every plan has, and tests/pricing-plans.test.ts ties
 * each of those to the code that provides it.
 */
const websitesLine = (id: PlanId) => tt("{maxSites} websites, unlimited pages", { maxSites: siteLimits(id as SitePlan).maxSites })
const storageLine = (id: PlanId) => tt("{storageQuotaBytes} of file storage", { storageQuotaBytes: formatBytes(PLAN_LIMITS[id].storageQuotaBytes) })
const aiEditsLine = (id: PlanId) => tt("{aiEditsPerMonth} AI edits a month", { aiEditsPerMonth: siteLimits(id as SitePlan).aiEditsPerMonth })

/** What Free includes, in the order a seller weighs it. */
function freeFeatures(): string[] {
  return [
    feeLine("free"),
    tt("Unlimited products, courses, memberships and services"),
    tt("A creator page and {maxSites} websites", { maxSites: siteLimits("free").maxSites }),
    tt("Payouts to your bank through Stripe"),
    tt("Email your buyers and subscribers"),
    tt("Sales and visitor analytics"),
    storageLine("free"),
  ]
}

/** What Free does not have that Grow does, shown crossed out so the cards compare. */
function freeExcluded(): string[] {
  const free = siteLimits("free")
  const lines: string[] = []
  if (!free.customDomain && siteLimits(PRO_CHECKOUT_PLAN_ID).customDomain) lines.push(tt("Your own domain"))
  return lines
}

/** What Grow (id `growth`) adds, after everything Free has. */
function proFeatures(): string[] {
  const pro = siteLimits(PRO_CHECKOUT_PLAN_ID)
  const lines = [tt("Everything in Free"), feeLine(PRO_CHECKOUT_PLAN_ID)]
  if (pro.customDomain) lines.push(tt("Your own domain"))
  if (pro.removeBranding) lines.push(tt("Hide Storelib branding"))
  lines.push(websitesLine(PRO_CHECKOUT_PLAN_ID), storageLine(PRO_CHECKOUT_PLAN_ID), aiEditsLine(PRO_CHECKOUT_PLAN_ID))
  if (PLAN_CONFIG.growth.paidBadge) lines.push(tt("Paid member badge"))
  return lines
}

/**
 * What Pro (id `pro`) adds, after everything Grow has: no Storelib fee (0%,
 * the fee table's "scale" rate) and the room its tables give it.
 */
function scaleFeatures(): string[] {
  const id = SCALE_CHECKOUT_PLAN_ID
  return [tt("Everything in Grow"), feeLine(id), websitesLine(id), storageLine(id), aiEditsLine(id)]
}

export interface OfferedPlan {
  id: OfferedPlanId
  name: string
  priceCents: number
  price: string
  /** Beside the price where it is written in one line: "/month", or "forever". */
  period: string
  /** The small label at the top of the card. A plain fact about who it is for, never a claim nobody can check. */
  pill: string
  /** The small line under the price. */
  priceNote: string
  /** One line under the price: at most seven words (pricing round 5). */
  summary: string
  /** What the plan includes. Grow starts with "Everything in Free", Pro with "Everything in Grow". */
  features: string[]
  /** What it does not include, drawn greyed with a cross, so both cards have as many lines. */
  excluded: string[]
  /** The small print under the button. */
  note: string
}

export const OFFERED_PLANS: readonly OfferedPlan[] = [
  {
    id: "free",
    name: planDisplayName("free"),
    priceCents: 0,
    price: formatPlanPrice(0),
    period: "forever",
    /* "Start here" read as a place to stay: Free is the basics, and Pro has everything. */
    get pill() { return tt("Basics") },
    get priceNote() { return tt("No monthly fee") },
    get summary() { return tt("Pages, products and courses, free to start.") },
    features: freeFeatures(),
    excluded: freeExcluded(),
    /* Free has no checkout: signing up asks for no card. */
    get note() { return tt("No card needed") },
  },
  {
    id: PRO_CHECKOUT_PLAN_ID,
    name: planDisplayName(PRO_CHECKOUT_PLAN_ID),
    priceCents: PRO_PRICE_CENTS,
    price: formatPlanPrice(PRO_PRICE_CENTS),
    period: "/month",
    get pill() { return tt("Your own brand") },
    get priceNote() { return tt("per month") },
    get summary() { return tt("Your own domain and a lower fee.") },
    features: proFeatures(),
    excluded: [],
    /* A monthly Stripe subscription, cancelled from Billing
       (app/api/billing/subscription/cancel). */
    get note() { return tt("Billed monthly. Cancel anytime.") },
  },
  {
    id: SCALE_CHECKOUT_PLAN_ID,
    name: planDisplayName(SCALE_CHECKOUT_PLAN_ID),
    priceCents: SCALE_PRICE_CENTS,
    price: formatPlanPrice(SCALE_PRICE_CENTS),
    period: "/month",
    get pill() { return tt("Most room") },
    get priceNote() { return tt("per month") },
    get summary() { return tt("No Storelib fee, for a bigger business.") },
    features: scaleFeatures(),
    excluded: [],
    get note() { return tt("Billed monthly. Cancel anytime.") },
  },
]

export function offeredPlan(id: OfferedPlanId): OfferedPlan {
  return OFFERED_PLANS.find((p) => p.id === id) ?? OFFERED_PLANS[0]
}

/*
  No small print under the cards. The line about US dollars and Stripe's
  processing fee left Settings > Plan and the upgrade page first, and every
  public surface in landing round 14 (the owner). Stripe's fee is still said
  where a seller asks about fees: planQuestions() below, "What fees are taken
  from a sale?".
*/

/* ─── Compare plans, and the questions under it ───────────────────────── */

/** A cell: words, or included / not included (drawn as a check or a cross). */
export type ComparisonValue = string | boolean

export interface ComparisonSection {
  title: string
  /** `pro` is the Grow column (id `growth`), `scale` the Pro column (id `pro`). */
  rows: { label: string; free: ComparisonValue; pro: ComparisonValue; scale: ComparisonValue }[]
}

/**
 * THE TABLE UNDER THE CARDS on the upgrade page. Every row is written from
 * the table that decides it (fees, site limits, storage), the same way the
 * cards are, so the comparison cannot say something the plan does not do.
 * The rows every plan shares are the ones the Free card already lists.
 */
export function planComparison(): ComparisonSection[] {
  const free = siteLimits("free")
  const pro = siteLimits(PRO_CHECKOUT_PLAN_ID)
  const scale = siteLimits(SCALE_CHECKOUT_PLAN_ID)
  const storage = (id: PlanId) => formatBytes(PLAN_LIMITS[id].storageQuotaBytes)
  /* "3%": each plan's one Storelib fee, from the fee rules (lib/billing/fee-calculator cardRateLabel). Stripe's processing is its own row, the same on every plan. */
  const fee = (id: PlanId) => cardRateLabel(id)
  const processing = tt("Charged on each sale")
  const S = SCALE_CHECKOUT_PLAN_ID
  return [
    {
      title: tt("Selling"),
      rows: [
        { label: tt("Storelib fee per sale"), free: fee("free"), pro: fee(PRO_CHECKOUT_PLAN_ID), scale: fee(S) },
        { label: tt("Payment processing (Stripe)"), free: processing, pro: processing, scale: processing },
        { label: tt("Products, courses, memberships and services"), free: tt("Unlimited"), pro: tt("Unlimited"), scale: tt("Unlimited") },
        { label: tt("Payouts to your bank through Stripe"), free: true, pro: true, scale: true },
        { label: tt("Customers and email to them"), free: true, pro: true, scale: true },
        { label: tt("Discount codes"), free: true, pro: true, scale: true },
        { label: tt("Sales and visitor analytics"), free: true, pro: true, scale: true },
      ],
    },
    {
      title: tt("Websites"),
      rows: [
        { label: tt("Websites"), free: String(free.maxSites), pro: String(pro.maxSites), scale: String(scale.maxSites) },
        { label: tt("Pages per website"), free: tt("Unlimited"), pro: tt("Unlimited"), scale: tt("Unlimited") },
        { label: tt("Your own domain"), free: free.customDomain, pro: pro.customDomain, scale: scale.customDomain },
        { label: tt("Hide Storelib branding (optional)"), free: free.removeBranding, pro: pro.removeBranding, scale: scale.removeBranding },
        { label: tt("Premium templates"), free: free.premiumTemplates, pro: pro.premiumTemplates, scale: scale.premiumTemplates },
        { label: tt("AI edits a month"), free: String(free.aiEditsPerMonth), pro: String(pro.aiEditsPerMonth), scale: String(scale.aiEditsPerMonth) },
      ],
    },
    {
      title: tt("Your account"),
      rows: [
        { label: tt("File storage"), free: storage("free"), pro: storage(PRO_CHECKOUT_PLAN_ID), scale: storage(S) },
        { label: tt("Creator page"), free: true, pro: true, scale: true },
        { label: tt("Paid member badge"), free: PLAN_CONFIG.free.paidBadge, pro: PLAN_CONFIG.growth.paidBadge, scale: PLAN_CONFIG.pro.paidBadge },
      ],
    },
  ]
}

/**
 * THE QUESTIONS UNDER THE TABLE. Each answer is what the code does:
 * cancelling is `cancel_at_period_end` (app/api/billing/subscription/cancel),
 * the fee is lib/billing/fee-calculator, and the break even is the fee
 * difference against the price, worked out here rather than typed.
 */
export function planQuestions(): { q: string; a: string }[] {
  const proPrice = formatPlanPrice(PRO_PRICE_CENTS)
  const freeFee = cardRateLabel("free")
  const proFee = cardRateLabel(PRO_CHECKOUT_PLAN_ID)
  /* What Grow saves on every sale, from the fee rules (one rate per plan since wave 19). */
  const saved = standardRateFor("free") - standardRateFor(PRO_CHECKOUT_PLAN_ID)
  const breakEven = saved > 0 ? Math.ceil(PRO_PRICE_CENTS / 100 / saved / 10) * 10 : 0
  const pro = siteLimits(PRO_CHECKOUT_PLAN_ID)
  const scale = siteLimits(SCALE_CHECKOUT_PLAN_ID)
  return [
    {
      q: tt("How do I decide which plan is best for me?"),
      a: tt("Free opens your store with no monthly fee, so you can start selling today. Grow is for when your store is earning: a lower Storelib fee on every sale ({proFee} instead of {freeFee}), your own domain, the option to hide Storelib branding, a paid member badge and room for {maxSites} websites.", { proFee, freeFee, maxSites: pro.maxSites }),
    },
    {
      q: tt("Who is Pro for?"),
      a: tt("A bigger business: no Storelib fee on sales ({scaleFee}), {maxSites} websites with unlimited pages, {storage} of file storage and {aiEdits} AI edits a month, for {price} a month.", { scaleFee: cardRateLabel(SCALE_CHECKOUT_PLAN_ID), maxSites: scale.maxSites, storage: formatBytes(PLAN_LIMITS[SCALE_CHECKOUT_PLAN_ID].storageQuotaBytes), aiEdits: scale.aiEditsPerMonth, price: formatPlanPrice(SCALE_PRICE_CENTS) }),
    },
    ...(breakEven
      ? [
          {
            q: tt("When does Grow pay for itself?"),
            a: tt("Grow costs {proPrice} a month and its Storelib fee is {value} percentage points lower on every sale. Once you sell about ${value2} a month, the lower fee alone covers the plan, and everything past that is yours.", { proPrice, value: Math.round(saved * 1000) / 10, value2: breakEven.toLocaleString(appLocale()) }),
          },
        ]
      : []),
    {
      q: tt("What fees are taken from a sale?"),
      a: tt("Two things, shown as two lines on every sale. Storelib's fee for your plan: {freeFee} on Free, {proFee} on Grow, {scaleFee} on Pro. And, separately, payment processing (Stripe), charged on each sale: it depends on the card and the currency, not on your plan. There is no fixed fee per order and nothing else.", {
        freeFee: cardRateLabel("free"),
        proFee: cardRateLabel(PRO_CHECKOUT_PLAN_ID),
        scaleFee: cardRateLabel(SCALE_CHECKOUT_PLAN_ID),
      }),
    },
    {
      q: tt("How do I change or cancel my plan?"),
      a: tt("From Billing in Settings, at any time. An upgrade starts straight away. When you cancel, your paid plan stays active until the end of the period you paid for, then your account moves to Free."),
    },
    {
      q: tt("What happens when I move back to Free?"),
      a: tt("Your products, pages, customers and orders stay exactly as they are. The Free fee applies to new sales, and the things only paid plans have, like your own domain and hidden branding, stop at the end of your paid period. Nothing is deleted."),
    },
    {
      q: tt("Do I need a card to start?"),
      a: tt("No. Free asks for no card. You only add one when you upgrade to Grow or Pro."),
    },
  ]
}

/* ─── The plan row every API answers with ─────────────────────────────── */

/**
 * A plan in the shape of a subscription_plans row, written from the one plan
 * table (wave 19). The billing APIs (app/api/billing/subscription,
 * lib/billing/overview) used to each keep their own copy, with a "$0.25" fee
 * and features nothing provides ("Priority email support", "White-label
 * options", "API access"); both read this now. Prices in US cents; the
 * features are planHighlights, so they say only what the plan really gets.
 */
export interface PlanRow {
  id: PlanId
  name: string
  price_cents: number
  billing_period: "month" | null
  fee_percent: number
  fee_fixed_cents: number
  features: string[]
  is_active: boolean
}

export function planRow(id: string): PlanRow {
  const stored = (toStoredPlanId(id) ?? "free") as PlanId
  const c = PLAN_CONFIG[stored]
  return {
    id: stored,
    name: planDisplayName(stored),
    price_cents: c.monthlyPriceMinor.usd,
    billing_period: stored === "free" ? null : "month",
    fee_percent: c.platformFeeRate,
    fee_fixed_cents: 0,
    features: planHighlights(stored),
    is_active: true,
  }
}
