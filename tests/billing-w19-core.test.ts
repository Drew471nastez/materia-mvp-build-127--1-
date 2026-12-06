/**
 * WAVE 19, CORE: ONE PLAN TABLE AND THE "PASS STRIPE THROUGH" FEE.
 *
 * lib/billing/plan-config.ts is the one place plans are written; the older
 * tables read from it. The fee is one Storelib rate per plan (Free 3%, Grow
 * 1.5%, Pro 0%) plus Stripe's processing recovered separately
 * (lib/payments/fees/processing.ts), both inside the application fee, never
 * more than the charge. No real Stripe call anywhere: prices are mocked.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  DEFAULT_PLAN_CURRENCY,
  PAGES_PER_SITE_ABUSE_CEILING,
  PLAN_CONFIG,
  PLAN_CURRENCIES,
  effectivePlanId,
  normalizePlanId,
  planConfig,
  publicPlans,
  toPublicPlanId,
  toStoredPlanId,
} from "@/lib/billing/plan-config"
import { codeDefaultFeeConfig, CODE_FEE_RULE_VERSION, PREVIOUS_FEE_RULE_VERSION } from "@/lib/payments/fees/defaults"
import { calculateStorelibFeeWithConfig } from "@/lib/payments/fees/engine"
import { PLATFORM_SETTLEMENT_CURRENCIES, PROCESSING_RECOVERY_RULES, processingRateFor, processingRecoveryMinor } from "@/lib/payments/fees/processing"
import { authoritativeFeeConfig } from "@/lib/payments/fees/active"
import { cardRateLabel, computeApplicationFee, feeSplitMetadata, getFeeDescription, getFeePreview, parseFeeSplit, processingDescription } from "@/lib/billing/fee-calculator"
import { ledgerFeeRatio, returnStorelibFeeForRefund, storelibFeeRefundForRefund, storelibFeeReturnedFor } from "@/lib/payments/fee-refund"
import { feePercentFor } from "@/lib/memberships/state"
import { getPlanLimits, storageGrandfathered, storageQuotaFor, PLAN_LIMITS } from "@/lib/storage/plans"
import { siteLimits, sitePageGate } from "@/lib/sites/plan"
import { checkPlanPrice, clearPlanPriceChecks, planPriceCheck, planPriceMatchesShown, type PlanPriceFacts } from "@/lib/billing/price-guard"
import { priceChargesShownGrow } from "@/lib/billing/grow-price-guard"
import { DEFAULT_PRO_PRICE_ID, LEGACY_GROWTH_PRICE_ID, checkoutPriceIdFor, growthPriceId, planFromPriceId, proPriceId } from "@/lib/billing/stripe-prices"
import { PRO_PRICE_CENTS, SCALE_PRICE_CENTS, formatPlanPrice, planRow } from "@/lib/billing/plans"
import { paidPlanFromSubscription } from "@/lib/billing/subscription-state"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `  (${JSON.stringify(detail)})`}`)
  }
}
const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), "utf8")
const GB = 1024 ** 3

async function main() {
  console.log("\nThe plan table")
  check("three plans, stored ids free / growth / pro", Object.keys(PLAN_CONFIG).join(",") === "free,growth,pro")
  check("public ids free / grow / pro", publicPlans().map((p) => p.id).join(",") === "free,grow,pro")
  check("grow and growth are both Grow, both ways", toStoredPlanId("grow") === "growth" && toStoredPlanId("growth") === "growth" && toPublicPlanId("growth") === "grow" && toPublicPlanId("grow") === "grow")
  check("case and spaces ignored; professional is Pro", toStoredPlanId(" GROW ") === "growth" && toStoredPlanId("Professional") === "pro")
  check("unknown is null, normalised to Free", toStoredPlanId("scale") === null && normalizePlanId("scale") === "free" && normalizePlanId(null) === "free")
  check("names", planConfig("grow").name === "Grow" && planConfig("pro").name === "Pro" && planConfig("free").name === "Free")
  check("prices: Grow 1990 in USD, EUR and GBP", PLAN_CURRENCIES.every((c) => PLAN_CONFIG.growth.monthlyPriceMinor[c] === 1990))
  check("prices: Pro 9990 in USD, EUR and GBP", PLAN_CURRENCIES.every((c) => PLAN_CONFIG.pro.monthlyPriceMinor[c] === 9990))
  check("Free is 0 everywhere", PLAN_CURRENCIES.every((c) => PLAN_CONFIG.free.monthlyPriceMinor[c] === 0))
  check("USD is the fallback currency", DEFAULT_PLAN_CURRENCY === "usd")
  check("platform fee 3% / 1.5% / 0%", PLAN_CONFIG.free.platformFeeRate === 0.03 && PLAN_CONFIG.growth.platformFeeRate === 0.015 && PLAN_CONFIG.pro.platformFeeRate === 0)
  check("websites 2 / 5 / 10", PLAN_CONFIG.free.maxSites === 2 && PLAN_CONFIG.growth.maxSites === 5 && PLAN_CONFIG.pro.maxSites === 10)
  check("pages unlimited on every plan", Object.values(PLAN_CONFIG).every((p) => p.maxPagesPerSite === null))
  check("the abuse ceiling is apart from the plan", PAGES_PER_SITE_ABUSE_CEILING >= 100 && siteLimits("free").maxPages === PAGES_PER_SITE_ABUSE_CEILING)
  check("a page refusal never names a plan limit", sitePageGate("free", PAGES_PER_SITE_ABUSE_CEILING)?.includes("plan") === false)
  check("storage 5 / 10 / 25 GB for new subscribers", PLAN_CONFIG.free.storageBytes === 5 * GB && PLAN_CONFIG.growth.storageBytes === 10 * GB && PLAN_CONFIG.pro.storageBytes === 25 * GB)
  check("grandfathered storage Grow 25 GB, Pro 100 GB", PLAN_CONFIG.growth.grandfatheredStorageBytes === 25 * GB && PLAN_CONFIG.pro.grandfatheredStorageBytes === 100 * GB && PLAN_CONFIG.free.grandfatheredStorageBytes === null)
  check("AI never unlimited, climbing", Object.values(PLAN_CONFIG).every((p) => Number.isFinite(p.aiEditsPerMonth) && p.aiEditsPerMonth > 0) && PLAN_CONFIG.free.aiEditsPerMonth < PLAN_CONFIG.growth.aiEditsPerMonth && PLAN_CONFIG.growth.aiEditsPerMonth < PLAN_CONFIG.pro.aiEditsPerMonth)
  check("paying plans keep today's AI edits (Grow 500, Pro 1000)", PLAN_CONFIG.growth.aiEditsPerMonth >= 500 && PLAN_CONFIG.pro.aiEditsPerMonth >= 1000)
  check("custom domain and branding removal on Grow and Pro only", !PLAN_CONFIG.free.customDomain && PLAN_CONFIG.growth.customDomain && PLAN_CONFIG.pro.customDomain && !PLAN_CONFIG.free.removeBranding && PLAN_CONFIG.growth.removeBranding)
  check("paid badge on Grow and Pro only", !PLAN_CONFIG.free.paidBadge && PLAN_CONFIG.growth.paidBadge && PLAN_CONFIG.pro.paidBadge)
  check("no priority support is claimed", Object.values(PLAN_CONFIG).every((p) => p.prioritySupport === false))
  check("site limits read the table", siteLimits("growth").maxSites === 5 && siteLimits("grow").maxSites === 5 && siteLimits("pro").aiEditsPerMonth === PLAN_CONFIG.pro.aiEditsPerMonth)
  /* Changed on purpose (wave 19): past_due is the grace while Stripe retries a renewal (billing track, lib/billing/subscription-state): the plan stays; canceled, unpaid and incomplete are Free. */
  check("a paid plan entitles while active, trialing or past_due (the grace)", effectivePlanId("grow", "active") === "growth" && effectivePlanId("pro", "past_due") === "pro" && effectivePlanId("pro", "canceled") === "free" && effectivePlanId("pro", "unpaid") === "free" && effectivePlanId("pro", "incomplete") === "free")
  check("plans.ts prices are the table's", PRO_PRICE_CENTS === 1990 && SCALE_PRICE_CENTS === 9990)
  check("prices read $19.90, EUR 99.90, GBP 19.90", formatPlanPrice(1990) === "$19.90" && formatPlanPrice(9990, "eur") === "€99.90" && formatPlanPrice(1990, "gbp") === "£19.90")
  check("the API plan row says no fixed fee and no invented support", planRow("growth").fee_fixed_cents === 0 && planRow("growth").price_cents === 1990 && !planRow("pro").features.join(" ").match(/API access|White-label|Priority|Dedicated support/))
  check("no yearly constant is left in plans.ts", !/YEARLY|yearly price/.test(read("lib/billing/plans.ts").replace(/no yearly billing|yearly constants|yearly billing/gi, "")))

  console.log("\nThe Storelib fee, by plan")
  const cfg = codeDefaultFeeConfig()
  const fee = (gross: number, plan: "free" | "paid" | "scale", currency = "USD", extra: { chargeMinor?: number; productKind?: "digital" | "physical" } = {}) =>
    calculateStorelibFeeWithConfig({ grossMinor: gross, currency, sellerPlan: plan, ...extra }, cfg)
  check("the code version is wave 19's", CODE_FEE_RULE_VERSION === "2026-12-storelib-w19-pass-through" && cfg.passThroughProcessing === true)
  check("Free $10 -> 30c Storelib fee", fee(1000, "free").platformFeeMinor === 30)
  check("Grow $10 -> 15c Storelib fee", fee(1000, "paid").platformFeeMinor === 15)
  check("Pro $10 -> 0c Storelib fee", fee(1000, "scale").platformFeeMinor === 0)
  check("no fixed part anywhere", cfg.currencies.every((c) => c.fixedFeeMinor === 0) && fee(1000, "free").fixedFeeMinor === 0)
  check("no small-order rate: $1 on Free is 3%", fee(100, "free").platformFeeMinor === 3 && fee(100, "free").pricingTier === "standard")
  check("physical pays the same rate", fee(1000, "paid", "USD", { productKind: "physical" }).platformFeeMinor === 15)
  check("rounding half up: Grow on $1.00 is 1.5c -> 2c", fee(100, "paid").platformFeeMinor === 2)
  check("rounding: Grow on 33c is 0.495c -> 0c", fee(33, "paid").platformFeeMinor === 0)
  check("computeApplicationFee is Storelib's fee alone", computeApplicationFee({ unitAmount: 1000, sellerPlan: "growth", currency: "USD" }) === 15)
  check("labels say Storelib fee X%, never $0.25", cardRateLabel("free") === "3%" && getFeeDescription("growth") === "Storelib fee 1.5% per sale" && !getFeeDescription("pro").includes("$"))

  console.log("\nProcessing recovery per currency")
  check("RON settles without conversion: 1.9% + 1.00 lei", processingRateFor("RON").percent === 0.019 && processingRateFor("RON").fixedMinor === 100 && PLATFORM_SETTLEMENT_CURRENCIES.includes("RON"))
  check("USD: 3.25% + 2% conversion + 23c", processingRateFor("USD").percent === 0.0525 && processingRateFor("USD").fixedMinor === 23)
  check("EUR: 3.9% + 20c", processingRateFor("EUR").percent === 0.039 && processingRateFor("EUR").fixedMinor === 20)
  check("GBP: 4.5% + 18p", processingRateFor("GBP").percent === 0.045 && processingRateFor("GBP").fixedMinor === 18)
  check("every charge currency has a rule", cfg.currencies.every((c) => !!PROCESSING_RECOVERY_RULES[c.currency]))
  check("USD $10 -> 53c + 23c = 76c", processingRecoveryMinor(1000, "USD") === 76)
  check("RON 100 lei -> 190 + 100 = 290 bani", processingRecoveryMinor(10000, "RON") === 290)
  check("JPY (zero decimal) 1000 yen -> 53 + 35 = 88 yen", processingRecoveryMinor(1000, "JPY") === 88)
  check("rounds up, never under: USD $9.99 -> 52.4 -> 53 + 23", processingRecoveryMinor(999, "USD") === 76)
  check("an exact product is not bumped: RON 1000 bani x 1.9% = 19", processingRecoveryMinor(1000, "RON") === 119)
  check("zero charge recovers nothing", processingRecoveryMinor(0, "USD") === 0)
  let threw = false
  try { processingRateFor("XYZ") } catch { threw = true }
  check("an unknown currency is refused", threw)
  check("the preview line names Stripe and is separate", processingDescription("USD") === "Payment processing (Stripe): 5.25% + $0.23")

  console.log("\nThe application fee")
  const g = fee(1000, "paid")
  check("Grow $10 USD: 15 + 76 = 91c application fee", g.applicationFeeMinor === 91 && g.processingRecoveryMinor === 76 && g.platformFeeMinor === 15)
  check("seller keeps the rest", g.creatorProceedsMinor === 909)
  check("Pro still pays processing", fee(1000, "scale").applicationFeeMinor === 76)
  check("integers only", Number.isInteger(g.applicationFeeMinor) && Number.isInteger(g.platformFeeMinor) && Number.isInteger(g.processingRecoveryMinor))
  const zero = fee(0, "free")
  check("a zero order pays nothing", zero.applicationFeeMinor === 0 && zero.platformFeeMinor === 0 && zero.processingRecoveryMinor === 0)
  const tiny = fee(20, "free")
  check("clamp: never more than the charge (20c USD)", tiny.applicationFeeMinor === 20 && tiny.creatorProceedsMinor === 0 && tiny.platformFeeMinor >= 0)
  const negative = fee(-500, "free")
  check("never negative", negative.applicationFeeMinor === 0 && negative.creatorProceedsMinor === 0)
  const taxed = fee(1000, "free", "USD", { chargeMinor: 1200 })
  check("tax on top: Storelib's fee on the basis, processing on the charge", taxed.platformFeeMinor === 30 && taxed.processingRecoveryMinor === Math.ceil(1200 * 0.0525 - 1e-9) + 23 && taxed.chargeMinor === 1200)
  const discounted = fee(800, "free")
  check("a discount lowers the basis: $10 less $2 -> 24c Storelib fee", discounted.platformFeeMinor === 24)
  const preview = getFeePreview(1000, "growth", "USD")
  check("FeeCalculation: platformFeeCents is the whole application fee, parts apart", preview.platformFeeCents === 91 && preview.applicationFeeCents === 91 && preview.storelibFeeCents === 15 && preview.processingRecoveryCents === 76 && preview.feeFixedCents === 0 && preview.feeRate === 0.015)

  console.log("\nThe fee version")
  check("an older active row is ignored: the code's rules apply", authoritativeFeeConfig({ version_key: PREVIOUS_FEE_RULE_VERSION, config: { ...cfg, versionKey: PREVIOUS_FEE_RULE_VERSION, freeStandardRate: 0.05 } }).source === "code")
  const dbNew = authoritativeFeeConfig({ version_key: CODE_FEE_RULE_VERSION, config: { ...cfg, freeStandardRate: 0.5 } })
  check("the new row is used, but its rates stay the code's", dbNew.source === "database" && dbNew.config.freeStandardRate === 0.03)
  check("an old version still works out as before (simulator)", calculateStorelibFeeWithConfig({ grossMinor: 1000, currency: "USD", sellerPlan: "free" }, { ...cfg, passThroughProcessing: false, freeStandardRate: 0.05, freeMicroRate: 0.1125, currencies: cfg.currencies.map((c) => ({ ...c, fixedFeeMinor: c.currency === "USD" ? 25 : 0 })) }).applicationFeeMinor === 75)
  const sql = read("supabase/sql/run-now/478_w19_plans_fees.sql")
  check("part 478 writes and activates the version", sql.includes("'2026-12-storelib-w19-pass-through', 'active'") && sql.includes("SET status = 'retired' WHERE status = 'active'"))
  check("part 478 adds the order fee columns, nullable", /ADD COLUMN IF NOT EXISTS storelib_fee_cents integer;/.test(sql) && /processing_recovery_cents integer;/.test(sql))
  check("part 478 snapshot is taken once and server only", sql.includes("IF EXISTS (SELECT 1 FROM public.storage_grandfather)") && sql.includes("REVOKE ALL ON public.storage_grandfather FROM PUBLIC, anon, authenticated"))
  check("part 478 stored plan rows say 1990 / 9990, no fixed fee", sql.includes("price_cents = 1990, fee_percent = 0.0150, fee_fixed_cents = 0") && sql.includes("price_cents = 9990, fee_percent = 0.0000, fee_fixed_cents = 0"))
  check("every line of part 478 is one statement", sql.trim().split("\n").every((l) => /;$|\*\/$/.test(l.trim())))
  check("part 478 is listed in the README", read("supabase/sql/run-now/README.md").includes("`478_w19_plans_fees.sql`"))

  console.log("\nThe split on the payment")
  const meta = feeSplitMetadata(preview)
  check("one key, w19:storelib:processing:rate", meta === "w19:15:76:0.015")
  check("parsed back", JSON.stringify(parseFeeSplit(meta)) === JSON.stringify({ storelibFeeCents: 15, processingRecoveryCents: 76, feeRate: 0.015 }))
  check("a payment from before wave 19 has none", parseFeeSplit(undefined) === null && parseFeeSplit("15:76") === null)
  check("checkouts send it in place of the fixed fee key", ["app/api/checkout/stripe-session/route.ts", "app/api/checkout/cart/route.ts", "app/api/checkout/site/route.ts"].every((f) => read(f).includes("fee_split: feeSplitMetadata(fee)") && !read(f).includes("fee_fixed_cents: String(")))

  console.log("\nRefunds")
  check("full refund gives back all of Storelib's fee", storelibFeeReturnedFor(30, 1000, 1000) === 30)
  check("half refund gives back half (rounded down)", storelibFeeReturnedFor(15, 1000, 500) === 7)
  const parts = [300, 300, 400].reduce<{ before: number; total: number }>((acc, r) => ({ before: acc.before + r, total: acc.total + storelibFeeRefundForRefund({ storelibFeeCents: 15, chargeCents: 1000, refundedBeforeCents: acc.before, refundCents: r }) }), { before: 0, total: 0 })
  check("partial refunds adding up to the whole give back exactly the fee", parts.total === 15)
  check("over-refund never returns more than the fee", storelibFeeRefundForRefund({ storelibFeeCents: 15, chargeCents: 1000, refundedBeforeCents: 900, refundCents: 500 }) === 2)
  check("processing is kept: the ledger keeps only Storelib's share off the seller", Math.abs(ledgerFeeRatio("w19:15:76:0.015") - 15 / 91) < 1e-9 && ledgerFeeRatio(undefined) === 1)
  const calls: string[] = []
  const fakeStripe = {
    applicationFees: {
      listRefunds: async () => ({ data: calls.length ? [{ amount: 7, metadata: { storelib_refund_id: "re_1" } }] : [] }),
      createRefund: async (id: string, params: { amount: number }, opts?: { idempotencyKey?: string }) => { calls.push(`${id}:${params.amount}:${opts?.idempotencyKey}`); return { id: "fr_1", amount: params.amount } },
    },
  }
  const charge = { id: "ch_1", amount: 1000, application_fee: "fee_1", metadata: { fee_split: "w19:15:76:0.015" } }
  const first = await returnStorelibFeeForRefund(fakeStripe, charge, { id: "re_1", amount: 500 }, 0)
  const again = await returnStorelibFeeForRefund(fakeStripe, charge, { id: "re_1", amount: 500 }, 0)
  check("a refund returns Storelib's share once, keyed by the refund", first === 7 && again === 7 && calls.length === 1 && calls[0] === "fee_1:7:storelib-fee-share:re_1")
  check("an old sale (no split) is untouched", (await returnStorelibFeeForRefund(fakeStripe, { ...charge, metadata: {} }, { id: "re_2", amount: 500 }, 0)) === 0 && calls.length === 1)

  console.log("\nMemberships")
  const m = getFeePreview(1000, "growth", "USD")
  check("the subscription percent is the whole fee over the price (rate + processing, fixed spread)", feePercentFor(1000, m.platformFeeCents) === 9.1)
  check("renewals take the creator's plan on the day (the exact renewal fee reads the current plan)", read("lib/memberships/webhook.ts").includes("membershipFee(admin, creatorId, renewalFeeBaseCents(invoice)"))

  console.log("\nStorage grandfather")
  const gf = { planId: "growth", stripeSubscriptionId: "sub_1" }
  check("same plan, same subscription, active: 25 GB", storageQuotaFor({ planId: "growth", status: "active", stripeSubscriptionId: "sub_1", grandfather: gf }) === 25 * GB)
  check("a new subscriber (not in the snapshot): 10 GB", storageQuotaFor({ planId: "growth", status: "active", stripeSubscriptionId: "sub_2", grandfather: null }) === 10 * GB)
  check("resubscribed (new subscription id): 10 GB", storageQuotaFor({ planId: "growth", status: "active", stripeSubscriptionId: "sub_9", grandfather: gf }) === 10 * GB)
  check("moved to Pro: Pro's new 25 GB, not 100", storageQuotaFor({ planId: "pro", status: "active", stripeSubscriptionId: "sub_1", grandfather: gf }) === 25 * GB)
  check("cancelled: Free 5 GB", storageQuotaFor({ planId: "free", status: "active", stripeSubscriptionId: null, grandfather: gf }) === 5 * GB && !storageGrandfathered({ planId: "growth", status: "canceled", stripeSubscriptionId: "sub_1", grandfather: gf }))
  check("snapshot unknown (part 478 not run): the old bigger quota is kept", getPlanLimits("pro").storageQuotaBytes === 100 * GB && getPlanLimits("growth").storageQuotaBytes === 25 * GB)
  check("Free is 5 GB for everyone", getPlanLimits("free").storageQuotaBytes === 5 * GB && PLAN_LIMITS.free.storageQuotaBytes === 5 * GB)
  check("the display table is the new quotas", PLAN_LIMITS.growth.storageQuotaBytes === 10 * GB && PLAN_LIMITS.pro.storageQuotaBytes === 25 * GB)

  console.log("\nPrice guard (mocked Stripe)")
  const good = (amount: number, extra: Partial<PlanPriceFacts> = {}): PlanPriceFacts => ({
    id: "price_x",
    active: true,
    livemode: true,
    currency: "usd",
    unit_amount: amount,
    billing_scheme: "per_unit",
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
    currency_options: { usd: { unit_amount: amount }, eur: { unit_amount: amount }, gbp: { unit_amount: amount } },
    ...extra,
  })
  check("match: Grow at 1990 in all three", checkPlanPrice("grow", good(1990)).ok && priceChargesShownGrow(good(1990)))
  check("match: Pro at 9990", checkPlanPrice("pro", good(9990)).ok)
  check("wrong amount refused (the old $19)", !checkPlanPrice("growth", good(1900)).ok && checkPlanPrice("growth", good(1900)).problems.some((p) => p.problem === "wrong_amount"))
  check("a wrong EUR option refused", !checkPlanPrice("growth", good(1990, { currency_options: { usd: { unit_amount: 1990 }, eur: { unit_amount: 1890 }, gbp: { unit_amount: 1990 } } })).ok)
  check("missing GBP refused", checkPlanPrice("growth", good(1990, { currency_options: { usd: { unit_amount: 1990 }, eur: { unit_amount: 1990 } } })).problems.some((p) => p.problem === "missing_currency" && p.currency === "gbp"))
  check("yearly refused", checkPlanPrice("pro", good(9990, { recurring: { interval: "year", interval_count: 1 } })).problems.some((p) => p.problem === "not_monthly"))
  check("every three months refused", !checkPlanPrice("pro", good(9990, { recurring: { interval: "month", interval_count: 3 } })).ok)
  check("inactive refused", checkPlanPrice("pro", good(9990, { active: false })).problems.some((p) => p.problem === "inactive"))
  check("test mode refused when live is required", !checkPlanPrice("pro", good(9990, { livemode: false }), { requireLivemode: true }).ok && checkPlanPrice("pro", good(9990, { livemode: false })).ok)
  check("Free has no price to check", !checkPlanPrice("free", good(0)).ok)
  clearPlanPriceChecks()
  let reads = 0
  const stripeMock = { prices: { retrieve: async (_id: string, params?: { expand?: string[] }) => { reads++; if (!params?.expand?.includes("currency_options")) throw new Error("must expand"); return good(1990) } } }
  const a1 = await planPriceMatchesShown(stripeMock, "growth", "price_new")
  const a2 = await planPriceMatchesShown(stripeMock, "growth", "price_new")
  check("cached: one Stripe read for two checks, currency_options expanded", a1 && a2 && reads === 1)
  clearPlanPriceChecks()
  const failing = { prices: { retrieve: async () => { throw new Error("down") } } }
  check("a failed read refuses (nothing charged on a guess)", !(await planPriceMatchesShown(failing, "pro", "price_p")))
  check("a mismatch is reported with its problems", (await planPriceCheck({ prices: { retrieve: async () => good(9900) } }, "pro", "price_old")).problems.some((p) => p.problem === "wrong_amount"))
  const routes = read("app/api/billing/subscription/create/route.ts") + read("app/api/billing/subscription/change/route.ts")
  check("both plan routes guard every paid plan, not only Grow", (routes.match(/planPriceMatchesShown\(stripe, /g) ?? []).length === 2 && !routes.includes('=== "growth" && !(await'))

  console.log("\nStripe price ids")
  const env = { STRIPE_GROW_PRICE_ID: "price_grow_new", STRIPE_PRO_PRICE_ID: "price_pro_new", PRICE_GROWTH_MONTHLY: "price_grow_19", PRICE_PRO_MONTHLY: "price_pro_99", PRICE_GROWTH_MONTHLY_LEGACY: "price_grow_14,price_grow_29b" }
  check("the new names are read first", growthPriceId(env) === "price_grow_new" && proPriceId(env) === "price_pro_new")
  check("the old names are the fallback", growthPriceId({ PRICE_GROWTH_MONTHLY: "price_grow_19" }) === "price_grow_19" && proPriceId({ PRICE_PRO_MONTHLY: "price_pro_99" }) === "price_pro_99")
  check("then the known ids", growthPriceId({}) === LEGACY_GROWTH_PRICE_ID && proPriceId({}) === DEFAULT_PRO_PRICE_ID)
  check("checkout price for either Grow spelling, none for Free", checkoutPriceIdFor("grow", env) === "price_grow_new" && checkoutPriceIdFor("growth", env) === "price_grow_new" && checkoutPriceIdFor("free", env) === null)
  check("every legacy Grow price is still Grow", ["price_grow_new", "price_grow_19", "price_grow_14", "price_grow_29b", LEGACY_GROWTH_PRICE_ID].every((id) => planFromPriceId(id, env) === "growth"))
  check("every legacy Pro price is still Pro", ["price_pro_new", "price_pro_99", DEFAULT_PRO_PRICE_ID].every((id) => planFromPriceId(id, env) === "pro"))
  check("an unknown price is no plan", planFromPriceId("price_other", env) === null)
  check("Stripe metadata plan_id grow reads as growth", paidPlanFromSubscription({ id: "sub", status: "active", customer: "cus", metadata: { plan_id: "grow" }, items: { data: [{ price: { id: "price_unknown" } }] } }) === "growth")

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
