/**
 * ===========================================================================
 *  WAVE 19, THE SURFACES: every place a plan, a price or a fee is shown
 * ===========================================================================
 *   source     the pricing components read lib/billing/plan-config
 *              publicPlans(), never a typed price.
 *   currency   lib/billing/display-currency: EU -> EUR, GB -> GBP, else USD;
 *              a valid pick wins; the amounts are the plan table's (no FX).
 *   links      every paid CTA on a public page goes to the upgrade page with
 *              plan=grow|pro and the currency (through /signup when signed
 *              out); checkout is told the currency.
 *   copy       no yearly billing or toggle, no $0.25, no small-order/micro
 *              rate, no "Verified badge", no priority support, no unlimited
 *              AI, no old plan prices ($19 / $29 / $99 without .90), and the
 *              fee is always "Storelib fee" with payment processing (Stripe)
 *              said apart.
 *   seo        the JSON-LD offers are 0.00 / 19.90 / 99.90.
 *
 * Run: node scripts/run-push-tests.mjs (or the single-suite runner).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { PlanCards, planCardPrice, type PlanCardAction } from "@/components/billing/plan-cards"
import { publicPlanLines, planLineText } from "@/components/marketing/pricing-lines"
import { publicPlans, PLAN_CONFIG } from "@/lib/billing/plan-config"
import { formatDisplayPrice, pricesInEveryCurrency } from "@/lib/billing/display-currency"
import { currencyForCountry, parsePlanCurrency, resolvePlanCurrency, signupHref, subscribeHref } from "@/lib/billing/currency"
import { planComparison, planHighlights, planQuestions, type OfferedPlanId } from "@/lib/billing/plans"
import { storelibPlanOffers, STORELIB_PRICE_RANGE } from "@/lib/seo/structured-data"
import { planFacts } from "@/lib/developers/llms"
import { HELP_ARTICLES } from "@/lib/help/articles"
import { faqTopics } from "@/lib/marketing/faq-page"
import { paidPlansSentence, feeRows } from "@/lib/legal/figures"
import { commerceSale } from "@/components/marketing/home/commerce-kit"
import { storelibCost } from "@/lib/alternatives/calculator"
import { processingRecoveryMinor } from "@/lib/payments/fees/processing"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`)
  }
}
const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), "utf8")
const UPGRADE_PATH = "/app/settings/billing/upgrade"

/* The public and copy surfaces this track owns. Billing's own pages (Billing, the upgrade page, the cancel dialog) are the billing track's. */
const SURFACES = [
  "app/(storelib)/(marketing)/pricing/page.tsx",
  "app/(storelib)/(marketing)/pricing/pricing-client.tsx",
  "app/(storelib)/(marketing)/pricing/compare-plans.tsx",
  "app/(storelib)/(marketing)/pricing/pricing-bento.tsx",
  "app/(storelib)/(marketing)/features/page.tsx",
  "app/(storelib)/(marketing)/blog/_components/static-posts.ts",
  "components/marketing/pricing-section.tsx",
  "components/marketing/pricing-lines.ts",
  "components/marketing/faq-section.tsx",
  "components/marketing/home/commerce-kit.tsx",
  "components/marketing/home/earnings-calculator.tsx",
  "components/billing/plan-cards.tsx",
  "components/billing/card-rates-tip.tsx",
  "components/billing/plan-currency.tsx",
  "components/alternatives/alternative-page.tsx",
  "components/alternatives/fee-calculator.tsx",
  "components/app/creator-onboarding-modal.tsx",
  "lib/billing/plans.ts",
  "lib/marketing/facts.ts",
  "lib/marketing/faq-page.ts",
  "lib/marketing/use-cases.ts",
  "lib/legal/figures.ts",
  "lib/help/articles.ts",
  "lib/developers/llms.ts",
  "lib/seo/structured-data.ts",
  "lib/home/announcements.ts",
  "lib/alternatives/storelib.ts",
  "lib/alternatives/calculator.ts",
]

console.log("\n1. Banned words on every surface")
{
  const rules: [string, RegExp][] = [
    /* Changed on purpose (the owner, 2026-12): the Monthly / Yearly switch is back, at ten months, on only while yearly is sold (tests/plan-prices-r33). What stays banned is a yearly offer in words no switch decides. */
    ["a yearly offer in words", /[Mm]onthly\/yearly toggle|"Pay yearly"|Storelib[^.\n]{0,40}billed yearly|\/yr\b|[Ss]ave \d+%[^.\n]{0,20}year/],
    ["a fixed $0.25", /\$0\.25|0,25 \$|\$0,25/],
    ["a small-order or micro rate", /small[- ]order rate|small order line|orders under \$4|\$4\.00|\bmicro rate/i],
    ["a Verified badge", /Verified badge|verified badge/],
    ["priority support", /priority support|Priority email support|Dedicated support/i],
    ["unlimited AI", /unlimited AI|Unlimited AI|AI edits: unlimited/i],
    ["white-label or API access as a plan feature", /white[- ]label|API access/i],
    ["an old plan price ($19 / $29 / $99 without .90) as a Grow or Pro price", /(Grow|Pro)[^.\n]{0,24}\$(19|29|99)(?![.\d])|\$(19|29|99)(?![.\d])\s*(\/\s*mo|a month|\/month|per month)/],
  ]
  for (const file of SURFACES) {
    /* Comments explain history ("it was $29"); the rule is about what a person reads, so comments are left out. */
    const text = read(file).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1")
    const hits = rules.filter(([, re]) => re.test(text)).map(([name]) => name)
    check(`${file}: none`, hits.length === 0, hits)
  }
}

console.log("\n2. The pricing components read the one plan table")
{
  check("the plan cards read publicPlans()", /publicPlans\(\)/.test(read("components/billing/plan-cards.tsx")) && /planCardPrice\(plan\.id, currency, perYear \? "year" : "month"\)/.test(read("components/billing/plan-cards.tsx")))
  check("the compare table reads them through planCardPrice", /planCardPrice\(p\.id, currency\)/.test(read("app/(storelib)/(marketing)/pricing/compare-plans.tsx")))
  /* Changed on purpose (the owner, 2026-12): no line under "Choose a plan" on /pricing?source=upgrade either, so no price is typed there at all. */
  check("/pricing has no upgrade line to price", /hideSubtitle=\{isUpgradeMode\}/.test(read("app/(storelib)/(marketing)/pricing/pricing-client.tsx")) && !/subtitleOverride=/.test(read("app/(storelib)/(marketing)/pricing/pricing-client.tsx")))
  check("the JSON-LD and llms.txt read publicPlans()", /publicPlans\(\)/.test(read("lib/seo/structured-data.ts")) && /publicPlans\(\)/.test(read("lib/developers/llms.ts")))
  const actions: Record<OfferedPlanId, PlanCardAction> = { free: { label: "Start free", href: "/signup" }, growth: { label: "Get Grow", href: "/x" }, pro: { label: "Get Pro", href: "/y" } }
  for (const [cur, grow, pro] of [["usd", "$19.90", "$99.90"], ["eur", "€19.90", "€99.90"], ["gbp", "£19.90", "£99.90"]] as const) {
    const html = renderToStaticMarkup(createElement(PlanCards, { actions, currency: cur }))
    check(`the cards in ${cur.toUpperCase()}: ${grow} and ${pro}`, html.includes(grow) && html.includes(pro) && planCardPrice("growth", cur) === grow && planCardPrice("pro", cur) === pro)
  }
  const usd = renderToStaticMarkup(createElement(PlanCards, { actions }))
  check("no currency given: US dollars (the server's markup)", usd.includes("$19.90") && usd.includes("$99.90") && usd.includes("$0"))
  check("Grow is the highlighted card", /data-plan-card="growth" data-plan-featured=""/.test(usd))
  check("no Monthly / Yearly pill", !/data-interval-thumb|Yearly/.test(usd))
}

console.log("\n3. The display currency (billing's lib/billing/currency, reused, no second table)")
{
  const dc = read("lib/billing/display-currency.ts")
  check("display-currency keeps no country table and re-exports billing's helpers", !/new Set\(\[/.test(dc) && /from "\.\/currency"/.test(dc))
  check("EU member states read EUR", ["DE", "FR", "RO", "IE", "ES", "NL", "it"].every((c) => currencyForCountry(c) === "eur"))
  check("the UK reads GBP", currencyForCountry("GB") === "gbp" && currencyForCountry("gb") === "gbp")
  check("the US reads USD", currencyForCountry("US") === "usd")
  check("a valid pick wins over the region", resolvePlanCurrency({ requested: "GBP", country: "DE" }).currency === "gbp")
  check("an unsupported pick is ignored", resolvePlanCurrency({ requested: "jpy", country: "GB" }).currency === "gbp" && parsePlanCurrency("ron") === null && resolvePlanCurrency({}).currency === "usd")
  check("amounts as configured, never converted", formatDisplayPrice(1990, "eur") === "€19.90" && formatDisplayPrice(9990, "gbp") === "£99.90" && formatDisplayPrice(0, "usd") === "$0")
  check("prose names all three", pricesInEveryCurrency(PLAN_CONFIG.growth.monthlyPriceMinor) === "$19.90, €19.90 or £19.90")
  const pub = publicPlans()
  check("publicPlans: Free 0, Grow 1990, Pro 9990 in each currency", pub.map((p) => [p.id, p.monthlyPriceMinor.usd, p.monthlyPriceMinor.eur, p.monthlyPriceMinor.gbp].join(":")).join() === "free:0:0:0,grow:1990:1990:1990,pro:9990:9990:9990")
}

console.log("\n4. The page asks billing's endpoint, and remembers a pick there")
{
  const store = read("components/billing/plan-currency.tsx")
  check("GET /api/billing/currency once a visit, POST on a pick (billing's cookie)", /fetch\("\/api\/billing\/currency", \{ credentials/.test(store) && /method: "POST"/.test(store) && /PLAN_CURRENCY_COOKIE/.test(store))
}

console.log("\n5. Every paid CTA goes to the real upgrade route with plan and currency")
{
  check("the upgrade link: the upgrade page, public plan id, currency", subscribeHref("growth", "eur") === `${UPGRADE_PATH}?plan=grow&currency=eur` && subscribeHref("pro", "gbp") === `${UPGRADE_PATH}?plan=pro&currency=gbp` && subscribeHref("grow") === `${UPGRADE_PATH}?plan=grow`)
  check("an unsupported currency is left off", subscribeHref("pro", "jpy") === `${UPGRADE_PATH}?plan=pro`)
  const signed = signupHref("pro", "eur")
  check("signed out: sign up, then the same upgrade link", signed.startsWith("/signup?next=") && decodeURIComponent(signed.slice("/signup?next=".length)) === `${UPGRADE_PATH}?plan=pro&currency=eur`)
  const section = read("components/marketing/pricing-section.tsx")
  check("the pricing section's signed out paid buttons use it", /signupHref\(id, currency, interval\)/.test(section) && !/href: "\/signup" \}/.test(section))
  const client = read("app/(storelib)/(marketing)/pricing/pricing-client.tsx")
  check("/pricing sends the currency to checkout and to the compare table", /planId,\s*currency,/.test(client) && /signupHref\(id, currency, interval\)/.test(client) && /<ComparePlans actions=\{compareActions\} currency=\{currency\}/.test(client))
  /* Changed on purpose (the owner, 2026-12): no USD / EUR / GBP switcher; the currency is the visitor's country's. Monthly / Yearly sits there instead. */
  check("/pricing has Monthly / Yearly by the cards and the table, no currency switcher", /cardsCenter=\{<PlanIntervalSwitch \/>\}/.test(client) && /switcher=\{<PlanIntervalSwitch \/>\}/.test(client) && !/PlanCurrencySwitcher/.test(client))
  check("the onboarding sends the currency it showed", /currency: currentPlanCurrency\(\)/.test(read("components/app/creator-onboarding-modal.tsx")))
  const up = read("components/app/billing/upgrade-page-client.tsx")
  check("the upgrade page's cards and table show its currency, no stopgap price line", /currency=\{currency\}\s*cardsCenter=\{hasActiveSubscription \? undefined : <PlanIntervalSwitch \/>\}\s*cardsAside/.test(up) && /compareActionFor\("pro"\) \}\} currency=\{currency\}/.test(up) && !/Grow \{grow\}, Pro \{pro\} a month/.test(up))
  check("in-app Grow upsells go to plan=grow", ["components/app/home/home-cards.tsx", "components/app/dashboard-client.tsx", "components/app/settings/domains-panel.tsx", "components/website-builder/publish-domain.tsx", "lib/home/announcements.ts"].every((f) => /subscribeHref\("grow"/.test(read(f))))
}

console.log("\n6. The fee is the Storelib fee, with processing apart")
{
  const lines = publicPlanLines()
  const rate = (id: OfferedPlanId) => lines[id].find((l) => l.icon === "rate")!
  check("each card's fee line: Storelib fee 3% / 1.5% / 0%", rate("free").text === "Storelib fee: 3%" && rate("growth").text === "Storelib fee: 1.5%" && rate("pro").text === "Storelib fee: 0%")
  check("read as text, processing is said apart", planLineText(rate("growth")) === "Storelib fee: 1.5%, plus payment processing (Stripe), charged on each sale")
  check("Grow's card has the paid member badge and optional branding", lines.growth.some((l) => l.text === "Paid member badge") && lines.growth.some((l) => l.text === "Hide Storelib branding"))
  const tip = read("components/billing/card-rates-tip.tsx")
  /* Changed on purpose (the owner, 2026-12: "too much text"): two short lines, Stripe's apart, nothing said twice. */
  check("the tip: Storelib fee, then Stripe's card fee apart, no rate promised", /tt\("Stripe"\)/.test(tip) && /tt\("Card fee, separate"\)/.test(tip) && !/tt\("At cost"\)/.test(tip))
  const rows = planComparison().flatMap((s) => s.rows)
  const row = (label: string) => rows.find((r) => r.label === label)
  check("compare: Storelib fee per sale 3% / 1.5% / 0%", JSON.stringify(row("Storelib fee per sale")) === JSON.stringify({ label: "Storelib fee per sale", free: "3%", pro: "1.5%", scale: "0%" }))
  check("compare: payment processing (Stripe) on its own row, charged on each sale", row("Payment processing (Stripe)")?.free === "Charged on each sale")
  check("compare: websites 2 / 5 / 10, unlimited pages, 5 / 10 / 25 GB, 100 / 500 / 1000 AI edits", row("Websites")?.free === "2" && row("Websites")?.pro === "5" && row("Websites")?.scale === "10" && row("Pages per website")?.free === "Unlimited" && row("File storage")?.free === "5 GB" && row("File storage")?.pro === "10 GB" && row("File storage")?.scale === "25 GB" && row("AI edits a month")?.scale === "1000")
  check("compare: paid member badge on Grow and Pro only, never verified", row("Paid member badge")?.free === false && row("Paid member badge")?.pro === true && !rows.some((r) => /verified/i.test(r.label)))
  check("compare: discount codes and customers on every plan", row("Discount codes")?.free === true && row("Customers and email to them")?.free === true)
  check("compare: no custom code, Shopify or priority support row (not enforced or not offered)", !rows.some((r) => /custom code|shopify|priority/i.test(r.label)))
  check("highlights: paid member badge, never Verified", planHighlights("growth").includes("Paid member badge") && !planHighlights("pro").some((l) => /verified/i.test(l)))
  const fees = planQuestions().find((q) => q.q === "What fees are taken from a sale?")!.a
  check("the fees answer: Storelib fee by plan, processing separate, no fixed fee", /Storelib's fee for your plan: 3% on Free, 1\.5% on Grow, 0% on Pro/.test(fees) && /payment processing \(Stripe\), charged on each sale/.test(fees) && /no fixed fee/.test(fees))
}

console.log("\n7. Copy across the site")
{
  const faq = JSON.stringify(faqTopics())
  check("FAQ: no small order line, processing separate, paid member badge, unlimited pages", !/small order|\$4\.00|verified badge/i.test(faq) && /payment processing \(Stripe\) is charged on each sale/.test(faq) && /paid member badge/.test(faq) && /websites with unlimited pages/.test(faq))
  const help = JSON.stringify(HELP_ARTICLES.filter((a) => ["fees", "plans", "currencies-prices-and-payouts"].includes(a.slug)))
  check("help: no $0.25, no $4.00 line, three plans, processing separate", !/\$0\.25|\$4\.00|small order/i.test(help) && /Payment processing \(Stripe\)/.test(help) && /\$99\.90, €99\.90 or £99\.90 a month/.test(help) && /Paid member badge/.test(help))
  check("help: a paid rate holds while a failed renewal is retried (past due)", /past due/.test(help) && !/active or trialing; otherwise the Free rate/.test(help))
  check("legal: the paid plans with every currency, the one rate per plan", paidPlansSentence() === "Grow ($19.90 a month, €19.90 or £19.90) and Pro ($99.90 a month, €99.90 or £99.90)" && feeRows().map((r) => r.digital).join() === "3%,1.5%,0%" && feeRows().every((r) => r.smallDigital === r.digital))
  check("legal: the Terms say monthly only, in three currencies", /no yearly billing/.test(read("components/legal/terms-body.tsx")) && /US dollars, euros or British pounds/.test(read("components/legal/terms-body.tsx")))
  const llms = planFacts()
  check("llms.txt: monthly, three currencies, processing apart", /\$19\.90 a month \(€19\.90 or £19\.90\)/.test(llms) && /\$99\.90 a month/.test(llms) && /Payment processing \(Stripe\) is separate/.test(llms))
  check("blog: the fee post quotes the fee rules, no $0.25", !/\$0\.25|\$4\.00/.test(read("app/(storelib)/(marketing)/blog/_components/static-posts.ts")) && /keepOn50\("free"\)/.test(read("app/(storelib)/(marketing)/blog/_components/static-posts.ts")))
  const opTab = read("components/onepage/tabs/settings-tab.tsx")
  check("OnePage settings: Storelib fee and payment processing (Stripe) as two lines, plan upgrade links", /tt\("Storelib fee per sale"\)/.test(opTab) && /tt\("Payment processing \(Stripe\)"\)/.test(opTab) && /subscribeHref\("pro", planCurrency\)/.test(opTab) && !/Fee per physical sale/.test(opTab))
  check("i18n: settings.upFee* name the Storelib fee and processing in every locale", ["lib/i18n/dict/settings.ts", "lib/i18n/dict/de.ts", "lib/i18n/dict/es.ts", "lib/i18n/dict/fr.ts", "lib/i18n/dict/ro/settings.ts"].every((f) => {
    const s = read(f)
    return !/"settings\.upFee\w+": "[^"]*0[.,]25/.test(s) && /"settings\.upFeeGrowth": "[^"]*1,?\.?5 ?%[^"]*Stripe/.test(s)
  }))
}

console.log("\n8. Calculators follow the fee model")
{
  const tee = commerceSale(3000, "tee")
  check("home: a $30 tee on Free keeps $30 - $12.50 - 3% - processing", tee.feeCents === 90 && tee.processingCents === processingRecoveryMinor(3000, "USD") && tee.profitCents === 3000 - 1250 - 90 - tee.processingCents)
  const grow = storelibCost("growth", { priceCents: 2000, sales: 10 })
  check("alternatives: Grow's month = $19.90 + 1.5% + processing", grow.planCents === 1990 && grow.feeCents === 300 && grow.processingCents === processingRecoveryMinor(2000, "USD") * 10 && !/%/.test(grow.processingLabel))
}

console.log("\n9. Structured data")
{
  const offers = storelibPlanOffers() as { name: string; price: string; priceCurrency: string; priceSpecification?: { billingDuration: string } }[]
  check("Offers: Free 0.00, Grow 19.90, Pro 99.90, USD, monthly", offers.map((o) => `${o.name}:${o.price}`).join() === "Free:0.00,Grow:19.90,Pro:99.90" && offers.every((o) => o.priceCurrency === "USD") && offers.filter((o) => o.priceSpecification).every((o) => o.priceSpecification!.billingDuration === "P1M"))
  check("the price range tops at 99.90", STORELIB_PRICE_RANGE.highCents === 9990)
}

console.log(`\n${passed} passed, ${failed} failed\n`)
if (failed > 0) process.exit(1)
