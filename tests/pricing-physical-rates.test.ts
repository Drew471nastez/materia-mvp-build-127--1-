/**
 * Changed on purpose (wave 19): Grow is $19.90 and every plan has ONE Storelib fee (Free 3%, Grow 1.5%,
 * Pro 0%) on every kind of sale, so the physical rates below are history. Sections 1 to 5 hold the
 * wave-19 rule; section 6 (the old Grow price move script) is unchanged.
 *
 * Before wave 19: GROW WAS $19 (round 73; it was $14), AND PHYSICAL PRODUCTS HAD THEIR OWN CARD RATES.
 *
 *   plan   digital        physical       under $4.00 (no fixed part)
 *   Free   5% + $0.25     3% + $0.25     digital 11.25%, physical 9.25% (PAID_MICRO_RATE)
 *   Grow   3% + $0.25     1.5% + $0.25   digital 9.25%, physical 7.75% (SCALE_MICRO_RATE)
 *   Pro    1.5% + $0.25   1.5% + $0.25   7.75% on both
 *
 * This file holds: the engine for each plan and kind at $3, $10 and $100 in
 * USD and EUR; a basket with both kinds; a database fee version without the
 * physical rates falling back to the code's; the plan card lines and the
 * comparison; the $19 price and every Grow Stripe price read as `growth`;
 * and scripts/migrate-grow-price.mjs in a dry run (and a real one) against a
 * stubbed Stripe client.
 */
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { readFileSync } from "node:fs"
import { codeDefaultFeeConfig, CODE_FEE_RULE_VERSION } from "@/lib/payments/fees/defaults"
import { FREE_PHYSICAL_MICRO_RATE, FREE_PHYSICAL_STANDARD_RATE, PAID_MICRO_RATE, PAID_PHYSICAL_MICRO_RATE, PAID_PHYSICAL_STANDARD_RATE, SCALE_MICRO_RATE, SCALE_PHYSICAL_MICRO_RATE, SCALE_PHYSICAL_STANDARD_RATE } from "@/lib/payments/fees/config"
import { calculateStorelibFeeWithConfig } from "@/lib/payments/fees/engine"
import { validateFeeConfig } from "@/lib/payments/fees/validate"
import { clearActiveFeeConfigCache, loadActiveFeeConfig } from "@/lib/payments/fees/active"
import type { StorelibFeeConfig, StorelibProductKind, StorelibSellerPlan } from "@/lib/payments/fees/types"
import { cardRateLabel, computeApplicationFee, getFeeDescription, getFeePreview, lowestRateKind, physicalPartCents, productKindOf, sameRateForBothKinds, smallOrderThresholdLabel } from "@/lib/billing/fee-calculator"
import { MAX_PLAN_LINES, planLineText, publicPlanLines } from "@/components/marketing/pricing-lines"
import { OFFERED_PLANS, PRO_PRICE_CENTS, formatPlanPrice, planComparison, planQuestions, withCodePrice, withSubscribedPrice } from "@/lib/billing/plans"
import { LEGACY_GROWTH_PRICE_ID, growthPriceId, growthPriceIds, legacyGrowthPriceIds, planFromPriceId } from "@/lib/billing/stripe-prices"
import { priceChargesShownGrow, growPriceMatchesShown, clearGrowPriceCheck } from "@/lib/billing/grow-price-guard"
import { paidPlanFromPrice, paidPlanFromSubscription } from "@/lib/billing/subscription-state"
import { PLANS, saleBreakdown } from "@/lib/marketing/facts"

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

const cfg = codeDefaultFeeConfig()
const fee = (gross: number, currency: string, plan: StorelibSellerPlan, productKind: StorelibProductKind, config: StorelibFeeConfig = cfg) =>
  calculateStorelibFeeWithConfig({ grossMinor: gross, currency, sellerPlan: plan, productKind }, config).totalStorelibFeeMinor

/*
  Changed on purpose (wave 19, the owner): physical products no longer have
  their own rates. One Storelib fee per plan on every kind of sale and every
  size of order (Free 3%, Grow 1.5%, Pro 0%), no small-order rate, no fixed
  part; Stripe's processing is recovered apart (lib/payments/fees/processing).
  Each section below now holds the wave-19 rule where it held the physical one.
*/
console.log("\n1. The engine, each plan and kind, at 3, 10 and 100")
{
  check("a new rule, so orders show which rule charged them", CODE_FEE_RULE_VERSION === "2026-12-storelib-w19-pass-through" && cfg.versionKey === CODE_FEE_RULE_VERSION)
  check("physical rates are the plan's one rate: Free 3%, Grow 1.5%, Pro 0%", FREE_PHYSICAL_STANDARD_RATE === 0.03 && PAID_PHYSICAL_STANDARD_RATE === 0.015 && SCALE_PHYSICAL_STANDARD_RATE === 0)
  check("no small-order rate: the micro rates are the standard ones", FREE_PHYSICAL_MICRO_RATE === FREE_PHYSICAL_STANDARD_RATE && PAID_PHYSICAL_MICRO_RATE === PAID_PHYSICAL_STANDARD_RATE && SCALE_PHYSICAL_MICRO_RATE === SCALE_PHYSICAL_STANDARD_RATE && PAID_MICRO_RATE === 0.015 && SCALE_MICRO_RATE === 0)
  const want: [StorelibSellerPlan, number, number, number][] = [["free", 9, 30, 300], ["paid", 5, 15, 150], ["scale", 0, 0, 0]]
  for (const currency of ["USD", "EUR"]) {
    for (const [plan, a, b, c] of want) {
      for (const kind of ["digital", "physical"] as const) {
        const got = [fee(300, currency, plan, kind), fee(1000, currency, plan, kind), fee(10000, currency, plan, kind)]
        check(`${currency} ${plan} ${kind}: ${a}, ${b}, ${c}`, got.join() === [a, b, c].join(), got)
      }
    }
  }
  check("no kind given is digital, as every sale was before", fee(1000, "USD", "free", "digital") === calculateStorelibFeeWithConfig({ grossMinor: 1000, currency: "USD", sellerPlan: "free" }, cfg).totalStorelibFeeMinor)
  for (const plan of ["free", "paid", "scale"] as const) {
    check(`${plan} physical never falls as a price rises ($3.99 and $4.00)`, fee(399, "USD", plan, "physical") <= fee(400, "USD", plan, "physical"), [fee(399, "USD", plan, "physical"), fee(400, "USD", plan, "physical")])
  }
  const r = calculateStorelibFeeWithConfig({ grossMinor: 1000, currency: "USD", sellerPlan: "paid", productKind: "physical" }, cfg)
  check("the result says its kind and the rate it charged", r.productKind === "physical" && r.physicalMinor === 1000 && r.percentageRate === 0.015 && r.feeRuleVersion === CODE_FEE_RULE_VERSION)
  check("the fee-calculator wrappers take the kind", computeApplicationFee({ unitAmount: 1000, sellerPlan: "growth", currency: "USD", productKind: "physical" }) === 15 && getFeePreview(1000, "free", "USD", "physical").storelibFeeCents === 30 && getFeePreview(1000, "free", "USD").storelibFeeCents === 30)
  check("a product row's kind: physical ships, anything else is digital", productKindOf("physical") === "physical" && productKindOf("digital") === "digital" && productKindOf("course") === "digital" && productKindOf(null) === "digital")
}

console.log("\n2. A basket with both kinds")
{
  check("Free, $50 physical + $10 digital: 3% of 6000 = 180c", computeApplicationFee({ unitAmount: 6000, sellerPlan: "free", currency: "USD", productKind: { physicalCents: 5000 } }) === 180)
  check("Grow, the same basket: 1.5% of 6000 = 90c", computeApplicationFee({ unitAmount: 6000, sellerPlan: "growth", currency: "USD", productKind: { physicalCents: 5000 } }) === 90)
  const mixed = calculateStorelibFeeWithConfig({ grossMinor: 6000, currency: "USD", sellerPlan: "free", physicalMinor: 5000 }, cfg)
  check("  said as mixed, at the one rate", mixed.productKind === "mixed" && mixed.physicalMinor === 5000 && Math.abs(mixed.percentageRate - 0.03) < 1e-12)
  check("a basket of one kind is worked out exactly as a single sale", computeApplicationFee({ unitAmount: 6000, sellerPlan: "free", currency: "USD", productKind: { physicalCents: 6000 } }) === fee(6000, "USD", "free", "physical"))
  check("a small basket pays the same rate: $3 on Free = 9c", computeApplicationFee({ unitAmount: 300, sellerPlan: "free", currency: "USD", productKind: { physicalCents: 200 } }) === 9)
  const lines = [
    { type: "physical", unitCents: 2500, quantity: 2, discountCents: 0 },
    { type: "digital", unitCents: 1200, quantity: 1, discountCents: 200 },
  ]
  check("physicalPartCents: the total less the downloads after their discount", physicalPartCents(lines, 6600) === 5600)
  check("  the Storelib fee on that order: 3% of 6600 = 198c", computeApplicationFee({ unitAmount: 6600, sellerPlan: "free", currency: "USD", productKind: { physicalCents: physicalPartCents(lines, 6600) } }) === 198)
  check("  never more than the total, never below zero", physicalPartCents(lines, 500) === 0 && physicalPartCents([{ type: "physical", unitCents: 100, quantity: 1, discountCents: 0 }], 100) === 100)
  check("the physical checkout passes its physical part", /calculatePlatformFeeForCheckout\(totals\.totalCents, priced\.creatorId, db, chargeCurrency, \{ physicalCents: physicalPartCents\(q\.lines, totals\.totalCents\) \}\)/.test(read("lib/physical/checkout-server.ts")))
  const server = read("lib/billing/platform-fee-server.ts")
  check("every checkout must say its kind: the split is a required argument (and the charge an option)", /currency: string \| undefined,\s*split: FeeKindSplit,/.test(server) && /opts: \{ chargeCents\?: number \} = \{\}/.test(server))
  for (const [file, kind] of [
    ["app/api/checkout/cart/route.ts", '"digital"'],
    ["app/api/checkout/site/route.ts", '"digital"'],
    ["app/api/checkout/stripe-session/route.ts", "productKindOf(product.type)"],
    ["lib/memberships/billing.ts", '"digital"'],
    ["app/api/onepage/tip/route.ts", '"digital"'],
    ["lib/communities/server/library-checkout-deps.ts", '"digital"'],
    ["app/api/community/[communityId]/events/[eventId]/checkout/route.ts", '"digital"'],
    ["app/api/community/[communityId]/learn/[programId]/checkout/route.ts", '"digital"'],
  ] as const) {
    check(`  ${file} says ${kind}`, new RegExp(`calculatePlatformFeeForCheckout\\([^)]*, ${kind.replace(/[().]/g, "\\$&")}(\\)|, )`).test(read(file)))
  }
}

console.log("\n3. A database fee version from before wave 19")
{
  const { scaleStandardRate: _a, scaleMicroRate: _b, freePhysicalStandardRate: _c, freePhysicalMicroRate: _d, paidPhysicalStandardRate: _e, paidPhysicalMicroRate: _f, scalePhysicalStandardRate: _g, scalePhysicalMicroRate: _h, passThroughProcessing: _p, ...old } = cfg
  const v3: StorelibFeeConfig = { ...old, versionKey: "2026-10-storelib-v3-free-5pct" }
  check("validates: the physical rates are optional", validateFeeConfig(v3).length === 0)
  for (const plan of ["free", "paid", "scale"] as const) {
    for (const gross of [300, 1000, 10000]) {
      check(`${plan} physical at ${gross}c falls back to the code's physical rates`, fee(gross, "USD", plan, "physical", v3) === fee(gross, "USD", plan, "physical"))
    }
  }
  check("digital still reads the stored rates (the simulator)", fee(1000, "USD", "free", "digital", { ...v3, freeStandardRate: 0.04 }) === 40)
  check("the version key charged is the stored one", calculateStorelibFeeWithConfig({ grossMinor: 1000, currency: "USD", sellerPlan: "free", productKind: "physical" }, v3).feeRuleVersion === "2026-10-storelib-v3-free-5pct")
  check("a stored physical rate is used when it is there", fee(1000, "USD", "free", "physical", { ...v3, freePhysicalStandardRate: 0.02 }) === 20)
  const broken = { ...v3, freePhysicalStandardRate: "3" as unknown as number, paidPhysicalStandardRate: 2, scalePhysicalMicroRate: Number.NaN }
  let threw = false
  let got: number[] = []
  try {
    got = [fee(1000, "USD", "free", "physical", broken), fee(1000, "USD", "paid", "physical", broken), fee(300, "USD", "scale", "physical", broken)]
  } catch {
    threw = true
  }
  check("a broken stored physical rate falls back too, and never throws", !threw && got.join() === [30, 15, 0].join(), got)
  check("  and validation names it", validateFeeConfig({ ...v3, paidPhysicalStandardRate: 2 }).some((i) => i.field === "paidPhysicalStandardRate"))
  /* Wave 19: an older active version in the database is ignored at checkout: the code's rules apply (lib/payments/fees/active). */
  const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "1", version_key: "2026-10-storelib-v3-free-5pct", status: "active", effective_at: "", created_at: "", created_by: "", config: old, change_summary: null }, error: null }) }) }) }) }
  clearActiveFeeConfigCache()
  const quiet = console.warn
  console.warn = () => {}
  const loaded = await loadActiveFeeConfig(db)
  console.warn = quiet
  clearActiveFeeConfigCache()
  check("an older stored version is ignored at checkout: the code's rules charge", loaded.source === "code" && loaded.config.versionKey === CODE_FEE_RULE_VERSION && fee(1000, "USD", "paid", "physical", loaded.config) === 15)
  const part = read("supabase/sql/run-now/476_physical_card_rates.sql")
  check("run-now part 476 is kept as it ran (history)", part.includes("'2026-11-storelib-v5-physical-rates'"))
  check("  and its migration copy is the same file", read("supabase/migrations/20271476_physical_card_rates.sql") === part)
  const after = read("supabase/sql/run-now/99_check_after.sql")
  check("  the check after has its column, before the one that stays last", after.indexOf("as p476_physical_card_rates") > 0 && after.indexOf("as p476_physical_card_rates") < after.indexOf("as p465_onepage_drafts_owner_only") && /as p465_onepage_drafts_owner_only;\s*$/.test(after))
  check("run-now part 478 writes and activates the wave 19 version", read("supabase/sql/run-now/478_w19_plans_fees.sql").includes("'2026-12-storelib-w19-pass-through', 'active'"))
}

console.log("\n4. The card lines and the comparison")
{
  const lines = publicPlanLines()
  const rate = (id: "free" | "growth" | "pro") => lines[id].find((l) => l.icon === "rate")!
  check("Free: Storelib fee: 3%", rate("free").text === "Storelib fee: 3%", rate("free"))
  check("Grow: Storelib fee: 1.5%", rate("growth").text === "Storelib fee: 1.5%", rate("growth"))
  check("Pro: Storelib fee: 0%, one rate for both kinds", rate("pro").text === "Storelib fee: 0%" && sameRateForBothKinds("pro") && sameRateForBothKinds("free"))
  check("each line is the plan's one rate", (["free", "growth", "pro"] as const).every((id) => rate(id).text.endsWith(cardRateLabel(id, lowestRateKind(id)))) && lowestRateKind("free") === "digital")
  check("the tip's rates are the same rate for both kinds", JSON.stringify((["free", "growth", "pro"] as const).map((id) => [rate(id).rates?.digital, rate(id).rates?.physical])) === JSON.stringify([["3%", "3%"], ["1.5%", "1.5%"], ["0%", "0%"]]))
  check("no small-order line any more", (["free", "growth", "pro"] as const).every((id) => rate(id).rates?.smallOrderUnder === "") && smallOrderThresholdLabel() === "")
  check("no line has a second part any more", (["free", "growth", "pro"] as const).every((id) => lines[id].every((l) => !("detail" in l))))
  check("no card gains a line: six each, at most MAX_PLAN_LINES", (["free", "growth", "pro"] as const).every((id) => lines[id].length === 6 && lines[id].length <= MAX_PLAN_LINES), (["free", "growth", "pro"] as const).map((id) => lines[id].length))
  check("as one sentence", planLineText(rate("free")).startsWith("Storelib fee: 3%"), planLineText(rate("free")))
  check("written from the fee rules, never typed", cardRateLabel("free", "physical") === "3%" && cardRateLabel("growth", "physical") === "1.5%" && getFeeDescription("growth") === "Storelib fee 1.5% per sale" && getFeeDescription("growth", "physical") === "Storelib fee 1.5% per sale")
  const cards = read("components/billing/plan-cards.tsx")
  const tip = read("components/billing/card-rates-tip.tsx")
  check("the card draws no second row, and the rate and the circle as one unbreakable run", !/data-plan-line-detail/.test(cards) && /<span className="whitespace-nowrap">[\s\S]*?<CardRatesTip rates=\{rates\} \/>/.test(cards))
  check("the circle: a labelled button with aria-expanded, aria-controls and aria-describedby", /aria-label=\{tt\("Fees on each sale"\)\}/.test(tip) && /aria-expanded=/.test(tip) && /aria-controls=/.test(tip) && /aria-describedby=/.test(tip))
  /* Changed on purpose (the owner, 2026-12): "too much text", so the processing row is just "Stripe", card fee, separate. */
  check("the tip names the Storelib fee and Stripe apart", /<p className="crt-title">\{tt\("Fees on each sale"\)\}<\/p>/.test(tip) && tip.indexOf('tt("Storelib fee")') > 0 && tip.indexOf('tt("Storelib fee")') < tip.indexOf('tt("Stripe")'))
  check("the tip: role tooltip, portaled and fixed", /role="tooltip"/.test(tip) && /createPortal\(/.test(tip) && /\.crt-tip\{position:fixed/.test(tip))
  check("opens on hover only where a fine pointer hovers, closes on Escape, outside and scroll", /\(hover: hover\) and \(pointer: fine\)/.test(tip) && /e\.key === "Escape"/.test(tip) && /addEventListener\("pointerdown", onDown, true\)/.test(tip) && /addEventListener\("scroll", onScroll, true\)/.test(tip))
  check("a press on the circle never picks the plan in the onboarding", /closest\("\[data-plan-action\], \[data-plan-info\]"\)/.test(cards) && /e\.stopPropagation\(\)/.test(tip))
  const selling = planComparison()[0].rows
  const storelib = selling.find((r) => r.label === "Storelib fee per sale")
  const processing = selling.find((r) => r.label === "Payment processing (Stripe)")
  check("the comparison lists the Storelib fee per plan and processing on its own row", !!storelib && !!processing && storelib.free === "3%" && storelib.pro === "1.5%" && storelib.scale === "0%", { storelib, processing })
  const fees = planQuestions().find((q) => q.q === "What fees are taken from a sale?")!.a
  check("the fee question names the Storelib fee on every plan and processing apart", /Storelib's fee for your plan: 3% on Free, 1\.5% on Grow, 0% on Pro\. And, separately, payment processing \(Stripe\), charged on each sale/.test(fees) /* Changed on purpose (wave 19): processing said as charged on each sale, never "at cost". */, fees)
  check("facts carry the labels", PLANS.free.physicalFeeLabel === "3%" && PLANS.pro.physicalFeeLabel === "1.5%" && saleBreakdown(1000, "free", "USD", "physical").storelibFeeCents === 30)
}

console.log("\n5. Grow is $19.90, and every Grow price is Grow")
{
  check("PRO_PRICE_CENTS is 1990, written $19.90", PRO_PRICE_CENTS === 1990 && formatPlanPrice(PRO_PRICE_CENTS) === "$19.90")
  check("the cards say $0, $19.90, $99.90", OFFERED_PLANS.map((p) => p.price).join() === "$0,$19.90,$99.90")
  const grow = OFFERED_PLANS.find((p) => p.id === "growth")!
  check("no yearly price: Grow is monthly only", grow.period === "/month" && !/yearly/i.test(grow.note))
  check("a stored plan row still at $29 or $14 is read at $19.90", withCodePrice({ id: "growth", price_cents: 2900 }).price_cents === 1990 && withCodePrice({ id: "growth", price_cents: 1400 }).price_cents === 1990 && withCodePrice({ id: "pro", price_cents: 9900 }).price_cents === 9990)
  const usd = (unit_amount: number) => ({ unit_amount, currency: "usd", recurring: { interval: "month", interval_count: 1 } })
  check("a subscriber who joined Grow at $14 is shown the $14 they pay, not $19.90", withSubscribedPrice({ id: "growth", price_cents: 1990 }, { planId: "growth", price: usd(1400) }).price_cents === 1400)
  check("  and someone on $19.90 is shown $19.90; no price changes nothing", withSubscribedPrice({ id: "growth", price_cents: 1990 }, { planId: "growth", price: usd(1990) }).price_cents === 1990 && withSubscribedPrice({ id: "growth", price_cents: 1990 }, { planId: "growth", price: null }).price_cents === 1990)
  const overview = read("lib/billing/overview.ts")
  /* Changed on purpose (wave 19): the overview also passes the subscription's own currency, so a euro or pound subscriber sees their own amount. */
  check("  the billing overview reads it from the subscription Stripe answered with", /withSubscribedPrice\(currentPlan, \{ planId: view\.planId, price, currency: billedIn \}\)/.test(overview) && /view\.source === "stripe"/.test(overview))

  const env = { STRIPE_GROW_PRICE_ID: "price_NEW1990", PRICE_GROWTH_MONTHLY: "price_OLD19", PRICE_GROWTH_MONTHLY_LEGACY: "price_OLD14, price_OLD29b" }
  check("the new price is the checkout's", growthPriceId(env) === "price_NEW1990")
  check("every Grow price is known", growthPriceIds(env).join() === ["price_NEW1990", "price_OLD19", "price_OLD14", "price_OLD29b", LEGACY_GROWTH_PRICE_ID].join(), growthPriceIds(env))
  check("the old ones are the legacy list", legacyGrowthPriceIds(env).join() === ["price_OLD19", "price_OLD14", "price_OLD29b", LEGACY_GROWTH_PRICE_ID].join())
  check("all read as growth", planFromPriceId("price_NEW1990", env) === "growth" && planFromPriceId("price_OLD19", env) === "growth" && planFromPriceId(LEGACY_GROWTH_PRICE_ID, env) === "growth" && planFromPriceId("price_OLD14", env) === "growth")
  check("Pro is still pro, an unknown price is nobody's", planFromPriceId("price_1SzBXSBYevnBVyznYjXfOOXX", env) === "pro" && planFromPriceId("price_other", env) === null)
  check("with no env the old price is still Grow", growthPriceId({}) === LEGACY_GROWTH_PRICE_ID && planFromPriceId(LEGACY_GROWTH_PRICE_ID, {}) === "growth")
  const saved = { a: process.env.STRIPE_GROW_PRICE_ID, b: process.env.PRICE_GROWTH_MONTHLY_LEGACY }
  process.env.STRIPE_GROW_PRICE_ID = "price_NEW1990"
  delete process.env.PRICE_GROWTH_MONTHLY_LEGACY
  check("the webhook's reading: a subscription on either price is growth", paidPlanFromPrice("price_NEW1990") === "growth" && paidPlanFromPrice(LEGACY_GROWTH_PRICE_ID) === "growth" && paidPlanFromSubscription({ id: "sub_1", status: "active", customer: "cus_1", items: { data: [{ price: { id: "price_NEW1990" } }] } }) === "growth")
  if (saved.a === undefined) delete process.env.STRIPE_GROW_PRICE_ID
  else process.env.STRIPE_GROW_PRICE_ID = saved.a
  if (saved.b !== undefined) process.env.PRICE_GROWTH_MONTHLY_LEGACY = saved.b

  const p1990 = { unit_amount: 1990, currency: "usd", recurring: { interval: "month", interval_count: 1 }, active: true, currency_options: { usd: { unit_amount: 1990 }, eur: { unit_amount: 1990 }, gbp: { unit_amount: 1990 } } }
  check("the guard takes only 19.90 a month in USD, EUR and GBP", priceChargesShownGrow(p1990) && !priceChargesShownGrow({ ...p1990, unit_amount: 1900 }) && !priceChargesShownGrow({ ...p1990, unit_amount: 2900 }) && !priceChargesShownGrow({ ...p1990, recurring: { interval: "year" } }) && !priceChargesShownGrow({ ...p1990, active: false }) && !priceChargesShownGrow({ ...p1990, currency_options: { usd: { unit_amount: 1990 } } }))
  clearGrowPriceCheck()
  const stub = (amount: number) => ({ prices: { retrieve: async () => ({ ...p1990, unit_amount: amount, currency_options: { usd: { unit_amount: amount }, eur: { unit_amount: amount }, gbp: { unit_amount: amount } } }) } })
  const quiet = console.error
  console.error = () => {}
  const old29 = await growPriceMatchesShown(stub(2900), "price_A")
  clearGrowPriceCheck()
  const old19 = await growPriceMatchesShown(stub(1900), "price_D")
  clearGrowPriceCheck()
  const new1990 = await growPriceMatchesShown(stub(1990), "price_B")
  clearGrowPriceCheck()
  const failing = await growPriceMatchesShown({ prices: { retrieve: async () => Promise.reject(new Error("down")) } }, "price_C")
  console.error = quiet
  check("a checkout is refused while the Grow price is $29 or $19, allowed at $19.90, refused when Stripe cannot say", !old29 && !old19 && new1990 && !failing)
  const create = read("app/api/billing/subscription/create/route.ts")
  const change = read("app/api/billing/subscription/change/route.ts")
  check("checkout and the plan change both ask before charging, for every paid plan", /!\(await planPriceMatchesShown\(stripe, planId, stripePriceId, interval\)\)/.test(create) && create.indexOf("planPriceMatchesShown(") < create.indexOf("stripe.checkout.sessions.create") && /!\(await planPriceMatchesShown\(stripe, newPlanId, stripePriceId, interval\)\)/.test(change))
}

console.log("\n6. scripts/migrate-grow-price.mjs")
{
  const { migrateGrowPrice } = (await import(pathToFileURL(join(root, "scripts/migrate-grow-price.mjs")).href)) as {
    migrateGrowPrice: (o: { stripe: unknown; oldPriceIds: string[]; newPriceId: string; dryRun?: boolean; log?: (l: string) => void }) => Promise<{ seen: number; moved: number; wouldMove: number; alreadyMoved: number; skipped: unknown[]; failed: { subscription: string | null }[] }>
  }
  const OLD = LEGACY_GROWTH_PRICE_ID
  const NEW = "price_NEW14"
  type Sub = { id: string; status: string; customer: string; schedule?: string | null; metadata: Record<string, string>; items: { data: { id: string; price: { id: string } }[] } }
  const make = (n: number, status = "active"): Sub => ({ id: `sub_${status}_${n}`, status, customer: `cus_${n}`, metadata: { plan_id: "growth", creator_id: `c${n}` }, items: { data: [{ id: `si_${status}_${n}`, price: { id: OLD } }] } })
  function stubStripe(subs: Sub[], opts: { failOn?: string; newAmount?: number } = {}) {
    const calls = { list: [] as Record<string, unknown>[], update: [] as { id: string; params: Record<string, any>; options: Record<string, unknown> }[] }
    return {
      calls,
      prices: { retrieve: async (id: string) => ({ id, unit_amount: id === NEW ? opts.newAmount ?? 1400 : 2900, currency: "usd", recurring: { interval: "month", interval_count: 1 }, active: true, product: "prod_grow" }) },
      subscriptions: {
        list: async (params: { price: string; status: string; limit: number; starting_after?: string }) => {
          calls.list.push(params)
          const all = subs.filter((s) => s.status === params.status && s.items.data.some((i) => i.price.id === params.price))
          const from = params.starting_after ? all.findIndex((s) => s.id === params.starting_after) + 1 : 0
          const page = all.slice(from, from + 2)
          return { data: page, has_more: from + 2 < all.length }
        },
        update: async (id: string, params: Record<string, any>, options: Record<string, unknown>) => {
          calls.update.push({ id, params, options })
          if (id === opts.failOn) throw new Error("card_declined")
          const sub = subs.find((s) => s.id === id)!
          sub.items.data = sub.items.data.map((i) => (i.id === params.items[0].id ? { ...i, price: { id: params.items[0].price } } : i))
          return sub
        },
      },
    }
  }
  const subs = [make(1), make(2), make(3), make(4, "trialing"), { ...make(5), schedule: "sub_sched_5" }, { ...make(6), items: { data: [{ id: "si_6", price: { id: NEW } }] } }]
  const s1 = stubStripe(subs)
  const logs: string[] = []
  const dry = await migrateGrowPrice({ stripe: s1, oldPriceIds: [OLD], newPriceId: NEW, dryRun: true, log: (l) => logs.push(l) })
  check("dry run: changes nothing", s1.calls.update.length === 0)
  check("  reads every page of active and trialing subscriptions on the old price", s1.calls.list.some((c) => c.status === "active" && c.starting_after) && s1.calls.list.some((c) => c.status === "trialing") && s1.calls.list.every((c) => c.price === OLD && c.limit === 100), s1.calls.list)
  check("  says what it would move, skips a scheduled one, ignores one already moved", dry.wouldMove === 4 && dry.seen === 5 && dry.skipped.length === 1 && dry.failed.length === 0, dry)
  check("  prints each change and a summary", logs.filter((l) => l.startsWith("would move ")).length === 4 && logs.some((l) => /^DRY RUN\. 5 subscription\(s\) found/.test(l)), logs)

  const s2 = stubStripe(subs, { failOn: "sub_active_2" })
  const run = await migrateGrowPrice({ stripe: s2, oldPriceIds: [OLD], newPriceId: NEW, log: () => {} })
  const u = s2.calls.update[0]
  check("a real run moves each item with no proration and the same billing date", u.params.proration_behavior === "none" && u.params.billing_cycle_anchor === "unchanged" && u.params.items[0].price === NEW && u.params.items[0].id === "si_active_1" && u.params.metadata.plan_id === "growth" && typeof u.options.idempotencyKey === "string", u)
  check("  a failure is reported and the rest go on", run.moved === 3 && run.failed.length === 1 && run.failed[0].subscription === "sub_active_2", run)
  const s3 = stubStripe(subs)
  const again = await migrateGrowPrice({ stripe: s3, oldPriceIds: [OLD], newPriceId: NEW, log: () => {} })
  check("run again, it moves only what is left (the one that failed)", again.moved === 1 && s3.calls.update.length === 1 && s3.calls.update[0].id === "sub_active_2", again)
  const s4 = stubStripe([make(9)], { newAmount: 2900 })
  let refused = ""
  try {
    await migrateGrowPrice({ stripe: s4, oldPriceIds: [OLD], newPriceId: NEW, log: () => {} })
  } catch (e) {
    refused = (e as Error).message
  }
  check("a new price that is not $14.00 a month moves nobody", /not \$14\.00 a month/.test(refused) && s4.calls.update.length === 0 && s4.calls.list.length === 0, refused)
  /* Round 73: Grow is $19 for new subscriptions only. The move never raises anyone: pointed at a $19 price it refuses. */
  const s5 = stubStripe([make(10)], { newAmount: 1900 })
  let raised = ""
  try {
    await migrateGrowPrice({ stripe: s5, oldPriceIds: [OLD], newPriceId: NEW, log: () => {} })
  } catch (e) {
    raised = (e as Error).message
  }
  check("pointed at the $19 price, it refuses and moves nobody up", /not \$14\.00 a month/.test(raised) && s5.calls.update.length === 0 && s5.calls.list.length === 0, raised)
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
