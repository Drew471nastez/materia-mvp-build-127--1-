/**
 * The owner, 2026-12: "the .90 should not display, only 19 and 99", and the
 * Monthly / Yearly switch back, yearly at two months free. Stripe charges
 * 19.90 and 99.90 today and a card may only say what Stripe charges, so the
 * new prices are on in a deploy that names the new Stripe prices
 * (next.config.mjs writes STORELIB_PRICES_2026_12 and STORELIB_YEARLY_PRICES
 * at build from them; lib/billing/plan-config pricesOn and yearlyOn read
 * them). Off, nothing changes: 19.90 and 99.90, the same Stripe prices,
 * monthly only.
 */
import { readFileSync } from "node:fs"
import { PLAN_CONFIG, planPeriodPriceMinor, pricesOn, publicPlans, yearlyOn } from "../lib/billing/plan-config"
import { checkoutPriceIdFor, planFromPriceId, PLAN_PRICE_LOOKUP_KEYS, yearlyPriceIdFor } from "../lib/billing/stripe-prices"
import { clearPlanPriceCache, planPriceIdFor } from "../lib/billing/plan-price-ensure"
import { checkPlanPrice } from "../lib/billing/price-guard"
import { planCheckoutIdentity, readPlanCheckoutBody } from "../lib/billing/checkout-session"
import { formatPlanPrice, withSubscribedPrice } from "../lib/billing/plans"
import { resolvePlanCurrency, subscribeHref } from "../lib/billing/currency"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail)}`}`)
  }
}

const ENV = {
  STRIPE_GROW_PRICE_ID: "price_grow1990",
  STRIPE_PRO_PRICE_ID: "price_pro9990",
  STRIPE_GROW_MONTHLY_PRICE_ID: "price_grow19",
  STRIPE_PRO_MONTHLY_PRICE_ID: "price_pro99",
  STRIPE_GROW_YEARLY_PRICE_ID: "price_grow190y",
  STRIPE_PRO_YEARLY_PRICE_ID: "price_pro990y",
}
const flags = (prices: boolean, yearly: boolean) => {
  process.env.STORELIB_PRICES_2026_12 = prices ? "1" : ""
  process.env.STORELIB_YEARLY_PRICES = yearly ? "1" : ""
}
const price = (amount: number, interval: "month" | "year") => ({
  active: true,
  currency: "usd",
  unit_amount: amount,
  billing_scheme: "per_unit",
  recurring: { interval, interval_count: 1, usage_type: "licensed" },
  currency_options: { usd: { unit_amount: amount }, eur: { unit_amount: amount }, gbp: { unit_amount: amount } },
})

console.log("\nBEFORE THE NEW STRIPE PRICES ARE NAMED: AS TODAY")
flags(false, false)
check("switches off", !pricesOn() && !yearlyOn())
check("Grow 19.90 and Pro 99.90", PLAN_CONFIG.growth.monthlyPriceMinor.eur === 1990 && PLAN_CONFIG.pro.monthlyPriceMinor.gbp === 9990)
check("checkout keeps the 19.90 price even with the new one in the environment", checkoutPriceIdFor("growth", ENV) === "price_grow1990" && checkoutPriceIdFor("pro", ENV) === "price_pro9990")
check("no yearly price", checkoutPriceIdFor("growth", ENV, "year") === null && yearlyPriceIdFor("pro", ENV) === null)
const yearlyAsked = readPlanCheckoutBody({ planId: "grow", interval: "year" })
check("a yearly checkout is refused, nothing started", !yearlyAsked.ok && (yearlyAsked as { code?: string }).code === "unsupported_interval", yearlyAsked)
const monthlyAsked = readPlanCheckoutBody({ planId: "grow" })
check("a plain checkout is monthly", monthlyAsked.ok && (monthlyAsked as { interval?: string }).interval === "month")
check("the guard still wants 19.90", checkPlanPrice("growth", price(1990, "month")).ok && !checkPlanPrice("growth", price(1900, "month")).ok)

console.log("\nGROW 19, PRO 99")
flags(true, false)
check("Grow 19 and Pro 99 in every currency", ["usd", "eur", "gbp"].every((c) => PLAN_CONFIG.growth.monthlyPriceMinor[c as "usd"] === 1900 && PLAN_CONFIG.pro.monthlyPriceMinor[c as "usd"] === 9900))
check("the public table says the same", publicPlans().find((p) => p.id === "grow")?.monthlyPriceMinor.usd === 1900)
check("shown without cents", formatPlanPrice(1900, "eur") === "€19" && formatPlanPrice(9900, "gbp") === "£99", [formatPlanPrice(1900, "eur"), formatPlanPrice(9900, "gbp")])
check("checkout uses the new prices", checkoutPriceIdFor("grow", ENV) === "price_grow19" && checkoutPriceIdFor("pro", ENV) === "price_pro99")
check("without them named, the old ones (the guard then refuses: nothing charged at a price not shown)", checkoutPriceIdFor("growth", { STRIPE_GROW_PRICE_ID: "price_grow1990" }) === "price_grow1990")
check("the guard wants 19 now", checkPlanPrice("growth", price(1900, "month")).ok && !checkPlanPrice("growth", price(1990, "month")).ok)
check("everyone already paying 19.90 is still Grow and Pro", planFromPriceId("price_grow1990", ENV) === "growth" && planFromPriceId("price_pro9990", ENV) === "pro")
check("and the new prices are their plans", planFromPriceId("price_grow19", ENV) === "growth" && planFromPriceId("price_pro99", ENV) === "pro")
check("still no yearly until both yearly prices are named", !yearlyOn() && checkoutPriceIdFor("pro", ENV, "year") === null)

console.log("\nYEARLY AT TEN MONTHS")
flags(true, true)
check("on", yearlyOn())
check("Grow 190 and Pro 990 a year", planPeriodPriceMinor("growth", "usd", "year") === 19000 && planPeriodPriceMinor("pro", "eur", "year") === 99000)
check("two months free", planPeriodPriceMinor("growth", "usd", "year") === 10 * 1900 && planPeriodPriceMinor("pro", "usd", "year") === 10 * 9900)
check("yearly checkout uses the yearly prices", checkoutPriceIdFor("growth", ENV, "year") === "price_grow190y" && checkoutPriceIdFor("pro", ENV, "year") === "price_pro990y")
const y = readPlanCheckoutBody({ plan: "pro", interval: "year" })
check("a yearly checkout is read", y.ok && (y as { interval?: string }).interval === "year")
check("nonsense is refused", !readPlanCheckoutBody({ plan: "pro", interval: "week" }).ok)
check("the guard passes a yearly 190", checkPlanPrice("growth", price(19000, "year"), { interval: "year" }).ok)
check("and refuses a monthly price sold as yearly", !checkPlanPrice("growth", price(19000, "month"), { interval: "year" }).ok)
check("and a yearly price sold as monthly", !checkPlanPrice("growth", price(1900, "year")).ok)
check("yearly subscribers are their plans", planFromPriceId("price_grow190y", ENV) === "growth" && planFromPriceId("price_pro990y", ENV) === "pro")
check("a monthly checkout's key is the one it always had", JSON.stringify(planCheckoutIdentity("c1", "growth", "eur")) === JSON.stringify(["c1", "growth", "eur"]))
check("a yearly one is its own", JSON.stringify(planCheckoutIdentity("c1", "growth", "eur", "year")) === JSON.stringify(["c1", "growth", "eur", "year"]))

const row = { id: "growth", price_cents: 1900 }
const sub = withSubscribedPrice(row, { planId: "growth", currency: "eur", price: { unit_amount: 19000, currency: "usd", recurring: { interval: "year", interval_count: 1 }, currency_options: { eur: { unit_amount: 19000 } } } }) as typeof row & { interval?: string; currency?: string }
check("Billing says a yearly subscriber's year", sub.price_cents === 19000 && sub.interval === "year" && sub.currency === "eur", sub)
const subM = withSubscribedPrice(row, { planId: "growth", currency: "usd", price: { unit_amount: 1990, currency: "usd", recurring: { interval: "month", interval_count: 1 } } }) as typeof row & { interval?: string }
check("and a monthly subscriber still on 19.90 their 19.90", subM.price_cents === 1990 && subM.interval === undefined, subM)
check("a link from /pricing keeps yearly", subscribeHref("grow", "eur", "year") === "/app/settings/billing/upgrade?plan=grow&currency=eur&interval=year")
check("and monthly leaves no trace", subscribeHref("grow", "eur", "month") === "/app/settings/billing/upgrade?plan=grow&currency=eur")
flags(false, false)

console.log("\nON AT BUILD, WITH A WAY BACK")
const cfg = readFileSync("next.config.mjs", "utf8")
/* Changed on purpose (the owner, 2026-12, again: "do not show .90"): on in every deploy, checkout finds or makes the Stripe prices itself. */
check("19 / 99 and yearly are on unless STORELIB_PRICES_OFF=1", /PRICES_ON\s*=\s*process\.env\.STORELIB_PRICES_OFF\s*!==\s*"1"/.test(cfg) && /YEARLY_ON\s*=\s*PRICES_ON/.test(cfg))
check("written into the code for server and browser", /STORELIB_PRICES_2026_12:\s*PRICES_ON/.test(cfg) && /STORELIB_YEARLY_PRICES:\s*YEARLY_ON/.test(cfg))

console.log("\nTHE PRICES CHECKOUT FINDS OR MAKES")
{
  const made: Record<string, unknown>[] = []
  const byKey = new Map<string, string>()
  let lists = 0
  const fake = (opts: { failCreate?: boolean; raceKey?: string } = {}) => ({
    prices: {
      list: async ({ lookup_keys }: { lookup_keys: string[] }) => {
        lists++
        const id = byKey.get(lookup_keys[0])
        return { data: id ? [{ id }] : [] }
      },
      retrieve: async (id: string) => ({ id, product: id.includes("pro") ? "prod_pro" : "prod_grow", tax_behavior: "exclusive" }),
      create: async (params: Record<string, unknown>, o?: { idempotencyKey?: string }) => {
        if (opts.raceKey) {
          byKey.set(opts.raceKey, "price_someone_else")
          throw new Error("lookup_key already in use")
        }
        if (opts.failCreate) throw new Error("stripe down")
        made.push({ ...params, idem: o?.idempotencyKey })
        const id = `price_made_${made.length}`
        byKey.set(params.lookup_key as string, id)
        return { id }
      },
    },
  })
  flags(true, true)
  clearPlanPriceCache()
  const env = { STRIPE_GROW_PRICE_ID: "price_grow1990", STRIPE_PRO_PRICE_ID: "price_pro9990" }
  const s1 = fake()
  const g = await planPriceIdFor(s1, "grow", "month", env)
  const p0 = made[0] as Record<string, any>
  check("Grow monthly made once on the Grow product", g === "price_made_1" && p0.product === "prod_grow" && p0.unit_amount === 1900 && p0.currency === "usd", p0)
  check("  with EUR and GBP at 19", p0.currency_options.eur.unit_amount === 1900 && p0.currency_options.gbp.unit_amount === 1900)
  check("  billed every month, per unit, taxed as the plan already is", p0.recurring.interval === "month" && p0.recurring.interval_count === 1 && p0.billing_scheme === "per_unit" && p0.tax_behavior === "exclusive" && p0.currency_options.eur.tax_behavior === "exclusive")
  check("  its lookup key and an idempotency key", p0.lookup_key === PLAN_PRICE_LOOKUP_KEYS.growth.month && p0.idem === `storelib-plan-price-${PLAN_PRICE_LOOKUP_KEYS.growth.month}`)
  const again = await planPriceIdFor(s1, "growth", "month", env)
  check("asked again: the same price, nothing new made, Stripe not asked twice", again === g && made.length === 1 && lists === 1)
  const py = await planPriceIdFor(s1, "pro", "year", env)
  const p1 = made[1] as Record<string, any>
  check("Pro yearly: 990 a year on the Pro product", py === "price_made_2" && p1.unit_amount === 99000 && p1.recurring.interval === "year" && p1.product === "prod_pro" && p1.currency_options.gbp.unit_amount === 99000, p1)
  clearPlanPriceCache()
  check("a new server finds the one already made, by its lookup key", (await planPriceIdFor(fake(), "grow", "month", env)) === "price_made_1" && made.length === 2)
  clearPlanPriceCache()
  check("two servers at once: the second is refused and reads the first one's back", (await planPriceIdFor(fake({ raceKey: PLAN_PRICE_LOOKUP_KEYS.pro.month }), "pro", "month", env)) === "price_someone_else")
  clearPlanPriceCache()
  const quiet = console.error
  console.error = () => {}
  check("Stripe down: no price, so nothing is started", (await planPriceIdFor(fake({ failCreate: true }), "growth", "year", env)) === null)
  console.error = quiet
  check("a price named in Vercel wins, Stripe not asked", (await planPriceIdFor(fake({ failCreate: true }), "pro", "month", { ...env, STRIPE_PRO_MONTHLY_PRICE_ID: "price_named99" })) === "price_named99")
  check("Free and nonsense have none", (await planPriceIdFor(fake(), "free", "month", env)) === null && (await planPriceIdFor(fake(), "gold", "month", env)) === null)
  check("a made price is read back as its plan, by its lookup key", planFromPriceId({ id: "price_made_77", lookup_key: PLAN_PRICE_LOOKUP_KEYS.pro.year }, env) === "pro" && planFromPriceId({ id: "price_x", lookup_key: PLAN_PRICE_LOOKUP_KEYS.growth.month }, env) === "growth")
  check("and an unknown price with no key is still unknown", planFromPriceId({ id: "price_x", lookup_key: null }, env) === null)
  flags(false, false)
  clearPlanPriceCache()
  check("off: the 19.90 price as before, nothing made", (await planPriceIdFor(fake(), "grow", "month", env)) === "price_grow1990" && made.length === 2)
}
const createRoute = readFileSync("app/api/billing/subscription/create/route.ts", "utf8")
const changeRoute = readFileSync("app/api/billing/subscription/change/route.ts", "utf8")
check("checkout and a plan change both use it, after who is asking is known", /planPriceIdFor\(/.test(createRoute) && /planPriceIdFor\(/.test(changeRoute) && createRoute.indexOf("await getStripePriceId(") > createRoute.indexOf("moneyCaller("))
check("and the guard still reads the price it gets", createRoute.indexOf("await getStripePriceId(") < createRoute.indexOf("planPriceMatchesShown("))

console.log("\nTHE CURRENCY IS WHERE THE VISITOR IS")
check("the country decides, not an old remembered pick", resolvePlanCurrency({ cookie: "gbp", country: "DE" }).currency === "eur")
check("a pick decides only when nothing else does", resolvePlanCurrency({ cookie: "gbp" }).currency === "gbp")
check("a checkout's own currency still wins", resolvePlanCurrency({ requested: "usd", country: "DE" }).currency === "usd")
const upgrade = readFileSync("components/app/billing/upgrade-page-client.tsx", "utf8")
check("no USD / EUR / GBP picker on the plans page", !/Prices in/.test(upgrade) && !/PLAN_CURRENCIES/.test(upgrade))
const pricing = readFileSync("app/(storelib)/(marketing)/pricing/pricing-client.tsx", "utf8")
check("nor on /pricing", !/PlanCurrencySwitcher/.test(pricing))

console.log("\nSETTINGS > PLAN")
const billing = readFileSync("components/app/billing/billing-page-client.tsx", "utf8")
check("no Plan usage", !/Plan usage/.test(billing) && !/data-billing-usage/.test(billing))
const upgradePage = readFileSync("components/app/billing/upgrade-page-client.tsx", "utf8")
check("Choose a plan has one short quiet line under it", /subtitleOverride=\{tt\("Start free\. Change or cancel anytime\."\)\}/.test(upgradePage) && /quietSubtitle/.test(upgradePage) && !/^\s*hideSubtitle\s*$/m.test(upgradePage))
check("Plans and pricing on the left", /data-plans-header=""/.test(billing) && /text-left[^"]*">\{tt\("Plans and pricing"\)\}/.test(billing))
check("plans ordered by rank, not by price (a yearly Grow is not above a monthly Pro)", /rank\(id\) < rank\(currentPlan\.id\)/.test(billing))
const tip = readFileSync("components/billing/card-rates-tip.tsx", "utf8")
check("the fee tip says it once", !/crt-note/.test(tip) && !/Charged on each sale/.test(tip))

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
