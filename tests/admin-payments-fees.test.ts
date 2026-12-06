import { calculateStorelibFeeWithConfig } from "@/lib/payments/fees/engine"
import { codeDefaultFeeConfig } from "@/lib/payments/fees/defaults"
import { simulatePayment } from "@/lib/payments/fees/simulate"
import { readFileSync } from "node:fs"

let passed = 0
let failed = 0
function check(name: string, ok: boolean) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}`)
  }
}

const cfg = codeDefaultFeeConfig()

const freeStd = calculateStorelibFeeWithConfig({ grossMinor: 1000, currency: "USD", sellerPlan: "free" }, cfg)
/* Changed on purpose (wave 19): one Storelib fee per plan (Free 3%, Grow 1.5%), no small-order tier, no fixed fee. */
check("free 3% on $10", freeStd.totalStorelibFeeMinor === 30)

const freeMicro = calculateStorelibFeeWithConfig({ grossMinor: 100, currency: "USD", sellerPlan: "free" }, cfg)
check("free 3% on $1", freeMicro.totalStorelibFeeMinor === 3)

const proStd = calculateStorelibFeeWithConfig({ grossMinor: 1000, currency: "USD", sellerPlan: "paid" }, cfg)
check("grow 1.5% on $10", proStd.totalStorelibFeeMinor === 15)

const proMicro = calculateStorelibFeeWithConfig({ grossMinor: 399, currency: "USD", sellerPlan: "paid" }, cfg)
check("grow under $4: same rate, no small-order tier", proMicro.pricingTier === "standard" && proMicro.totalStorelibFeeMinor === 6)

const atThreshold = calculateStorelibFeeWithConfig({ grossMinor: 400, currency: "USD", sellerPlan: "free" }, cfg)
check("at $4 threshold standard", atThreshold.pricingTier === "standard")

const below = calculateStorelibFeeWithConfig({ grossMinor: 399, currency: "USD", sellerPlan: "free" }, cfg)
check("one cent below the old threshold: still standard", below.pricingTier === "standard")

const jpy = calculateStorelibFeeWithConfig({ grossMinor: 500, currency: "JPY", sellerPlan: "free" }, cfg)
check("JPY zero-decimal works", jpy.grossMinor === 500)

let unsupported = false
try {
  calculateStorelibFeeWithConfig({ grossMinor: 100, currency: "XYZ", sellerPlan: "free" }, cfg)
} catch {
  unsupported = true
}
check("unsupported currency throws", unsupported)

const sim = simulatePayment({ sellerPlan: "free", grossMinor: 399, currency: "USD", kind: "one_time", refund: "none", config: cfg })
check("simulation flagged only", sim.simulationOnly === true)
check("simulation no stripe fee", sim.stripeProcessingFeeMinor === null)

const simSrc = readFileSync("app/api/admin/payments/simulate/route.ts", "utf8")
check("simulator route does not import stripe client", !/from \"@\/lib\/stripe\"/.test(simSrc) && !/new Stripe/.test(simSrc))

const routes = [
  "app/api/admin/payments/overview/route.ts",
  "app/api/admin/payments/simulate/route.ts",
  "app/api/admin/payments/fees/route.ts",
]
for (const f of routes) {
  const src = readFileSync(f, "utf8")
  check(`${f} requires admin`, /await requireAdmin\(\)/.test(src))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
