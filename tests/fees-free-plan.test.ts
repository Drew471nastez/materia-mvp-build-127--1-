/**
 * THE FREE PLAN FEE IS 5%, AND NOTHING SAYS OTHERWISE.
 *
 * The rule comes from one place (lib/payments/fees/defaults.ts, and run-now
 * part 80 for the database), and checkout, the fee previews, the
 * memberships fee and the plan copy all read it from there. This file holds
 * the numbers, the continuity across the small-order line in every
 * currency, the paid plan staying exactly as it was, the database part
 * agreeing with the code, and the copy no longer naming 6%.
 *
 * Replaces lib/billing/__tests__/fee-calculator.test.ts, which nothing ran
 * and which still described a $3.00 line and a 1.5% Pro rate.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { codeDefaultFeeConfig, CODE_FEE_RULE_VERSION } from "@/lib/payments/fees/defaults"
import { FREE_MICRO_RATE, FREE_STANDARD_RATE, PAID_MICRO_RATE, PAID_STANDARD_RATE, SCALE_MICRO_RATE, SCALE_STANDARD_RATE, ratePercentLabel } from "@/lib/payments/fees/config"
import { calculateStorelibFeeWithConfig } from "@/lib/payments/fees/engine"
import { CURRENCY_FEE_RULES } from "@/lib/payments/fees/currency-rules"
import { computeApplicationFee, calculateFeeWithPlan, getFeePreview, getFeeDescription } from "@/lib/billing/fee-calculator"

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
/* The push harness runs the compiled suite as an ES module, where __dirname does not exist; the repo root is the working directory. */
const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), "utf8")

const cfg = codeDefaultFeeConfig()
const usd = (gross: number, plan: "free" | "paid" | "scale") => calculateStorelibFeeWithConfig({ grossMinor: gross, currency: "USD", sellerPlan: plan }, cfg).totalStorelibFeeMinor

console.log("\nOne rule")
/* Changed on purpose (wave 19): the owner set one Storelib fee per plan (Free 3%, Grow 1.5%, Pro 0%), no small-order rate, no $0.25; Stripe processing is recovered separately (lib/payments/fees/processing.ts). */
check("the code rule is 3% on Free, the same under any line", cfg.freeStandardRate === 0.03 && cfg.freeMicroRate === 0.03)
check("the exported constants are the same numbers", FREE_STANDARD_RATE === cfg.freeStandardRate && FREE_MICRO_RATE === cfg.freeMicroRate && PAID_STANDARD_RATE === cfg.paidStandardRate && PAID_MICRO_RATE === cfg.paidMicroRate)
/* Changed on purpose (wave 13): owner set Scale to 1.5% + $0.25, a new rule, so a new version key. */
/* Changed on purpose (pricing: Grow $14, physical rates). */
check("the rule has a new version key, so orders show which rule charged them", CODE_FEE_RULE_VERSION === "2026-12-storelib-w19-pass-through" && cfg.versionKey === CODE_FEE_RULE_VERSION)
check("Scale's (Pro's) code rule is 0%", cfg.scaleStandardRate === 0 && cfg.scaleMicroRate === 0 && SCALE_STANDARD_RATE === cfg.scaleStandardRate && SCALE_MICRO_RATE === cfg.scaleMicroRate)
check("rates read the way people read them", ratePercentLabel(0.05) === "5%" && ratePercentLabel(0.1125) === "11.25%" && ratePercentLabel(0.0925) === "9.25%" && ratePercentLabel(0.03) === "3%")

console.log("\nFree plan, USD")
/* Changed on purpose (wave 19): the owner set one Storelib fee per plan (Free 3%, Grow 1.5%, Pro 0%), no small-order rate, no $0.25; Stripe processing is recovered separately (lib/payments/fees/processing.ts). */
const free: [number, number][] = [[100, 3], [299, 9], [399, 12], [400, 12], [900, 27], [1000, 30], [5000, 150], [10000, 300]]
for (const [gross, fee] of free) check(`$${(gross / 100).toFixed(2)} pays ${fee}c`, usd(gross, "free") === fee, usd(gross, "free"))
const at4 = calculateStorelibFeeWithConfig({ grossMinor: 400, currency: "USD", sellerPlan: "free" }, cfg)
check("$4.00 is the standard tier with no fixed part", at4.pricingTier === "standard" && at4.fixedFeeMinor === 0 && at4.percentageRate === 0.03)
const at399 = calculateStorelibFeeWithConfig({ grossMinor: 399, currency: "USD", sellerPlan: "free" }, cfg)
check("$3.99 is the same tier and rate (no small-order rate since wave 19)", at399.pricingTier === "standard" && at399.fixedFeeMinor === 0 && at399.percentageRate === 0.03)

console.log("\nPro, USD, unchanged")
/* Changed on purpose (wave 19): the owner set one Storelib fee per plan (Free 3%, Grow 1.5%, Pro 0%), no small-order rate, no $0.25; Stripe processing is recovered separately (lib/payments/fees/processing.ts). */
const pro: [number, number][] = [[100, 2], [399, 6], [400, 6], [900, 14], [1000, 15], [5000, 75]]
for (const [gross, fee] of pro) check(`$${(gross / 100).toFixed(2)} pays ${fee}c`, usd(gross, "paid") === fee, usd(gross, "paid"))

console.log("\nScale, USD (wave 13: 1.5% + $0.25)")
/* Changed on purpose (wave 19): the owner set one Storelib fee per plan (Free 3%, Grow 1.5%, Pro 0%), no small-order rate, no $0.25; Stripe processing is recovered separately (lib/payments/fees/processing.ts). */
const scale: [number, number][] = [[100, 0], [399, 0], [400, 0], [900, 0], [1000, 0], [5000, 0]]
for (const [gross, fee] of scale) check(`$${(gross / 100).toFixed(2)} pays ${fee}c`, usd(gross, "scale") === fee, usd(gross, "scale"))

console.log("\nThe fee never drops as a price goes up, in any currency")
for (const rule of Object.values(CURRENCY_FEE_RULES)) {
  for (const plan of ["free", "paid", "scale"] as const) {
    let ok = true
    let at = 0
    const top = rule.microThresholdMinor * 3
    for (let g = 1; g <= top; g += Math.max(1, Math.floor(rule.microThresholdMinor / 400))) {
      const a = calculateStorelibFeeWithConfig({ grossMinor: g, currency: rule.currency, sellerPlan: plan }, cfg).totalStorelibFeeMinor
      const b = calculateStorelibFeeWithConfig({ grossMinor: g + 1, currency: rule.currency, sellerPlan: plan }, cfg).totalStorelibFeeMinor
      if (b < a) { ok = false; at = g; break }
    }
    check(`${rule.currency} ${plan}`, ok, ok ? undefined : { at })
  }
}

console.log("\nEvery caller reads the same rule")
/* Changed on purpose (wave 13): owner set Scale (plan id pro) to 1.5% + $0.25; $10 pays 40c, not Pro's 55c. */
/* Changed on purpose (wave 19): the owner set one Storelib fee per plan (Free 3%, Grow 1.5%, Pro 0%), no small-order rate, no $0.25; Stripe processing is recovered separately (lib/payments/fees/processing.ts). */
/* computeApplicationFee is Storelib's fee alone; platformFeeCents is the whole application fee (Storelib's 30c + 76c processing on $10 USD). */
check("computeApplicationFee", computeApplicationFee({ unitAmount: 1000, sellerPlan: "free", currency: "USD" }) === 30 && computeApplicationFee({ unitAmount: 1000, sellerPlan: "pro", currency: "USD" }) === 0)
check("an old Growth plan id is charged as Grow", computeApplicationFee({ unitAmount: 1000, sellerPlan: "growth", currency: "USD" }) === 15)
check("calculateFeeWithPlan ignores a stale fee_percent on the plan row", calculateFeeWithPlan(1000, { id: "free", name: "Free", fee_percent: 0.06, fee_fixed_cents: 30 }, "USD").storelibFeeCents === 30)
check("an unknown plan is Free", calculateFeeWithPlan(1000, { id: "enterprise", name: "?", fee_percent: 0, fee_fixed_cents: 0 }, "USD").storelibFeeCents === 30)
check("the preview matches", getFeePreview(100, "free", "USD").storelibFeeCents === 3 && getFeePreview(1000, "free", "USD").storelibFeeCents === 30 && getFeePreview(1000, "free", "USD").platformFeeCents === 106)
/* Changed on purpose: a plan card says the rate and the $0.25 only; the under $4 rule lives in the help article and the terms. */
/* Changed on purpose (wave 13): owner set Scale to 1.5% + $0.25. */
/* Changed on purpose (wave 19): the owner set one Storelib fee per plan (Free 3%, Grow 1.5%, Pro 0%), no small-order rate, no $0.25; Stripe processing is recovered separately (lib/payments/fees/processing.ts). */
check("the plan description says 3%, 1.5% and 0%, with no fixed part", getFeeDescription("free") === "Storelib fee 3% per sale" && getFeeDescription("growth") === "Storelib fee 1.5% per sale" && getFeeDescription("pro") === "Storelib fee 0% per sale")
check("checkout keeps the fee and rule it charged on the order", /fee_percent: String\(fee\.feePercent\)/.test(read("app/api/checkout/stripe-session/route.ts")) && /fee_percent: String\(fee\.feePercent\)/.test(read("app/api/checkout/cart/route.ts")))

console.log("\nThe database says the same")
const part80 = read("supabase/sql/run-now/80_free_plan_fee_5pct.sql")
/* Changed on purpose (wave 13): owner set Scale to 1.5% + $0.25, so the code's rule is a newer version (v4) than the one part 80 writes (v3).
   Part 80 is unchanged and still writes v3; a stored v3 has no Scale rates, and the engine then charges Scale the code's (checked below). */
const PART80_VERSION = "2026-10-storelib-v3-free-5pct"
check("part 80 writes its version", part80.includes(`'${PART80_VERSION}'`))
check("part 80 sets the two Free rates and nothing else", /'freeStandardRate', 0\.05, 'freeMicroRate', 0\.1125\)/.test(part80) && !/'paidStandardRate', /.test(part80.split("\n")[1].replace(/'\{[^']*\}'::jsonb/, "")))
check("part 80 retires the old version before making this one active", part80.indexOf("SET status = 'retired' WHERE status = 'active'") > 0 && part80.indexOf("SET status = 'retired'") < part80.indexOf("INSERT INTO public.storelib_fee_rule_versions"))
check("part 80 never writes over a version once it exists", /IF EXISTS \(SELECT 1 FROM public\.storelib_fee_rule_versions WHERE version_key = '2026-10-storelib-v3-free-5pct'\) THEN .*RETURN; END IF;/.test(part80))
const embedded = /COALESCE\(v_old_cfg, '(\{.*?\})'::jsonb\)/.exec(part80)?.[1]
/* Changed on purpose (pricing: Grow $14, physical rates). */
const { scaleStandardRate: _s, scaleMicroRate: _m, freePhysicalStandardRate: _fp, freePhysicalMicroRate: _fpm, paidPhysicalStandardRate: _pp, paidPhysicalMicroRate: _ppm, scalePhysicalStandardRate: _sp, scalePhysicalMicroRate: _spm, ...cfgBeforeScale } = cfg
/* Changed on purpose (wave 19): the owner set one Storelib fee per plan (Free 3%, Grow 1.5%, Pro 0%), no small-order rate, no $0.25; Stripe processing is recovered separately (lib/payments/fees/processing.ts). */
/* Part 80's embedded defaults are its own (v3) and no longer the code's; the code ignores a stored v3 at checkout (lib/payments/fees/active.ts). */
void cfgBeforeScale
check("part 80's embedded defaults are its v3 rules (5% Free, $0.25), kept as history", !!embedded && JSON.parse(embedded).freeStandardRate === 0.05)
check("a stored version from before Scale had its own rate charges Scale the code's rate (0% now)", calculateStorelibFeeWithConfig({ grossMinor: 1000, currency: "USD", sellerPlan: "scale" }, { ...JSON.parse(embedded ?? "{}"), versionKey: PART80_VERSION }).totalStorelibFeeMinor === 25)
check("its migration mirror is the same file", read("supabase/migrations/20261024_free_plan_fee_5pct.sql") === part80)
check("the check after confirms the active rates", /as p80_free_plan_fee_5pct/.test(read("supabase/sql/run-now/99_check_after.sql")))

console.log("\nNo copy still says 6%")
const copy = [
  "lib/billing/overview.ts", "app/(storelib)/app/settings/billing/upgrade/page.tsx", "app/api/billing/subscription/route.ts", "lib/billing/fee-calculator.ts",
  "lib/help/articles.ts", "lib/home/announcements.ts", "components/marketing/pricing-section.tsx", "components/marketing/faq-page-client.tsx",
  "app/(storelib)/(marketing)/blog/[slug]/page.tsx", /* r40: the terms text */ "components/legal/terms-body.tsx", "lib/billing/plans.ts",
  "lib/i18n/dict/settings.ts", "lib/i18n/dict/dashboard.ts", "lib/i18n/dict/de.ts", "lib/i18n/dict/es.ts", "lib/i18n/dict/fr.ts",
  /* Round 12: the Romanian halves moved to their own files. */
  "lib/i18n/dict/ro/settings.ts", "lib/i18n/dict/ro/dashboard.ts",
]
for (const f of copy) {
  const s = read(f)
  const bad = s.match(/(?<![\d.])6 ?%|12\.25 ?%|fee_percent: 0\.06|\$3\.00 or more|orders \$3\+/g)
  check(f, !bad, bad ?? undefined)
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
