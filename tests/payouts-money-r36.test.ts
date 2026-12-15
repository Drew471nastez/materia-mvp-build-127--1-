/**
 * Payouts and money, round 36. What a creator outside the dollar saw wrong, and the round 35 follow ups:
 *
 *   1  Stripe counts ISK and UGX in hundredths (5 kr is 500) and Storelib read them as whole, so a payout of
 *      5 kr showed as 500 kr; HUF and TWD are counted in hundredths but paid out whole. One count, Stripe's
 *      (lib/payments/money), and amounts written with the decimals a person expects ("12 500 Ft", "5 kr")
 *   2  the wallet converted a Stripe amount as if Intl counted it: a 1,045 Ft payout moved 104,500 forints'
 *      worth of dollars (lib/payments/ledger-currency ledgerAmountsAt)
 *   3  Cash out in forints asked Stripe for a payout with a fraction, which Stripe refuses
 *   4  payout emails kept their own list of currencies: dinars ten times too much, UGX a hundred
 *   5  the payouts list and its CSV stopped at the latest 100 payouts (lib/payments/payout-pages)
 *   6  reading the payout method changed the Stripe account for a team member who may only see payouts
 *   7  a bank in a new currency said the currency took when Stripe had refused it
 *
 * Stripe is never called: the one Stripe method used is replaced by a stub.
 *
 * Run with:  npm run test:push
 */
process.env.STRIPE_SECRET_KEY ||= "sk_test_r36_stub"
import { readCode } from "./_source"
import { decimalsOf, formatStripeMinor, intlToStripeMinor, payableMinor, plainStripeMinor, shownDecimalsOf, stripeToIntlMinor, toMajor } from "@/lib/payments/money"
import { formatMoney } from "@/lib/notify/templates/catalog"
import { ledgerAmountsAt, ledgerAmountText } from "@/lib/payments/ledger-currency"
import { allPayoutPages, mergePayoutPages, payoutCursor, payoutRowOf, PAYOUT_PAGES_MAX } from "@/lib/payments/payout-pages"
import { moneyAbilities } from "@/lib/team/money"
import { stripe } from "@/lib/stripe"
import { settleCurrencyIn } from "@/lib/payments/stripe/own-form"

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
const plainSpaces = (s: string) => s.replace(/[  ]/g, " ")

async function main() {
  console.log("\n1  ONE COUNT, STRIPE'S, AND THE DECIMALS A PERSON EXPECTS")
  check("ISK and UGX are counted in hundredths, as Stripe sends them", decimalsOf("ISK") === 2 && decimalsOf("ugx") === 2)
  check("  yen, won, the CFA franc and the ariary have none", ["JPY", "KRW", "XOF", "MGA"].every((c) => decimalsOf(c) === 0))
  check("  dinars three, dollars, forints and the leone two", decimalsOf("KWD") === 3 && ["USD", "HUF", "TWD", "SLE"].every((c) => decimalsOf(c) === 2))
  check("  500 from Stripe in ISK is 5 kr", toMajor(500, "ISK") === "5.00" && plainStripeMinor(500, "ISK") === "5")
  check("  written whole when whole", shownDecimalsOf(500, "ISK") === 0 && shownDecimalsOf(1250000, "HUF") === 0 && shownDecimalsOf(80000, "TWD") === 0)
  check("  a forint balance with a fraction keeps it", shownDecimalsOf(104545, "HUF") === 2 && plainStripeMinor(104545, "HUF") === "1045.45")
  check("  dollars keep their cents, even when whole", shownDecimalsOf(1000, "USD") === 2 && plainStripeMinor(1000, "USD") === "10.00")
  const isk = plainSpaces(formatStripeMinor(500, "ISK", "is"))
  check("  5 kr in Icelandic, never 500", /^5\s?kr/.test(isk) && !/500/.test(isk), isk)
  const huf = plainSpaces(formatStripeMinor(1250000, "HUF", "hu"))
  check("  12 500 Ft in Hungarian, no fillér", huf === "12 500 Ft", huf)
  check("  $12.34, 12,34 € in German, 1.250 dinars, ¥1,200", formatStripeMinor(1234, "usd", "en") === "$12.34" && plainSpaces(formatStripeMinor(1234, "EUR", "de")) === "12,34 €" && formatStripeMinor(1250, "KWD", "en").includes("1.250") && formatStripeMinor(1200, "JPY", "en") === "¥1,200")
  check("  lei as Orders writes them, in Romanian and in English", plainSpaces(formatStripeMinor(2500, "RON", "ro")) === "25,00 lei" && plainSpaces(formatStripeMinor(2500, "RON", "en")) === "25.00 lei")
  check("  every dashboard language writes a payout", ["en", "de", "es", "fr", "ro", "it", "pt", "nl", "pl"].every((l) => /12/.test(formatStripeMinor(1234, "EUR", l))))
  check("  a negative balance stays negative", /-|−/.test(formatStripeMinor(-1234, "USD", "en")))

  console.log("\n2  THE WALLET CONVERTS WHAT STRIPE MEANT")
  check("Stripe's forints in Intl's count and back", stripeToIntlMinor(104500, "HUF") === 1045 && intlToStripeMinor(1045, "HUF") === 104500)
  check("  ISK and UGX the same way", stripeToIntlMinor(500, "ISK") === 5 && stripeToIntlMinor(500, "UGX") === 5)
  check("  dollars, euros, yen and dinars unchanged", stripeToIntlMinor(1234, "USD") === 1234 && stripeToIntlMinor(1200, "JPY") === 1200 && stripeToIntlMinor(1250, "KWD") === 1250 && intlToStripeMinor(1234, "EUR") === 1234)
  const fx = { asOf: "2026-12-14", rates: { EUR: 1, USD: 1.05, HUF: 400, ISK: 150, RON: 5 } }
  const now = Date.parse("2026-12-15T10:00:00Z")
  const huf2usd = ledgerAmountsAt([104500], "huf", "usd", fx, now)
  check("  a 1,045 Ft payout is $2.74 in the wallet (it was $274.31)", huf2usd?.[0] === 274, huf2usd)
  const isk2usd = ledgerAmountsAt([150000], "isk", "usd", fx, now)
  check("  1,500 kr is $10.50", isk2usd?.[0] === 1050, isk2usd)
  check("  100 lei is $21.00, as before", ledgerAmountsAt([10000], "ron", "usd", fx, now)?.[0] === 2100)
  check("  no rate: null, nothing guessed", ledgerAmountsAt([100], "xyz", "usd", fx, now) === null && ledgerAmountsAt([100], "huf", "usd", null, now) === null)
  const line = plainSpaces(ledgerAmountText(274, { amounts: [274], currency: "usd", converted: true }, { amount: 104500, currency: "huf" }))
  check("  the ledger line says where it came from, in Stripe's count", line === "$2.74 (from HUF 1,045)" || line === "$2.74 (from 1,045 Ft)", line)

  console.log("\n3  CASH OUT IN FORINTS PAYS WHOLE FORINTS")
  check("payableMinor: 10.45 Ft pays 10 Ft", payableMinor(1045, "HUF") === 1000 && payableMinor(80045, "twd") === 80000)
  check("  ISK and UGX whole, dollars and yen all of it", payableMinor(500, "ISK") === 500 && payableMinor(1045, "USD") === 1045 && payableMinor(1201, "JPY") === 1201)
  check("  under one forint or nothing pays nothing", payableMinor(45, "HUF") === 0 && payableMinor(0, "USD") === 0 && payableMinor(-5, "USD") === 0)
  const cashout = readCode("app/api/stripe/cashout/route.ts")
  check("  the payout asks for the payable amount", /const payoutAmountNative = payableMinor\(selectedEntry\.amount, payoutCurrency\)/.test(cashout))
  check("  a balance with less than a unit is passed over", /payableMinor\(b\.amount, b\.currency\) > 0/.test(cashout))

  console.log("\n4  PAYOUT EMAILS USE THE SAME COUNT")
  check("1250 fils is 1.250 dinars (it said 12.50)", formatMoney(1250, "kwd").includes("1.250"))
  check("  500 ISK is 5 kr, 500 UGX is 5 shillings", /\b5\b/.test(formatMoney(500, "isk")) && !/500/.test(formatMoney(500, "isk")) && !/500/.test(formatMoney(500, "UGX")))
  check("  dollars and lei as before", formatMoney(1234, "usd") === "$12.34" && plainSpaces(formatMoney(2500, "RON")) === "25.00 lei" && formatMoney(1200, "JPY") === "¥1,200")
  check("  no currency, no amount", formatMoney(100, null) === "" && formatMoney("x", "usd") === "")

  console.log("\n5  EVERY PAYOUT, NOT ONLY THE LATEST 100")
  check("a payout id is a cursor; anything else is not", payoutCursor("po_1AbCdEfGh") === "po_1AbCdEfGh" && payoutCursor("po_1; drop") === null && payoutCursor("ch_123456") === null && payoutCursor(null) === null)
  const row = payoutRowOf({ id: "po_1", amount: 500, currency: "isk", status: "paid", arrival_date: 1, created: 2, destination: { last4: "4242", bank_name: "Arion" } })
  check("  a row names the bank by its last digits", row.destination === "Arion ••••4242" && row.amount === 500 && row.currency === "isk")
  check("  a bank id alone names nothing", payoutRowOf({ id: "po_2", destination: "ba_1" }).destination === null)
  const p = (n: number) => ({ id: `po_${n}`, created: n })
  const fresh = [p(105), p(104), p(103)]
  const kept = [p(104), p(103), p(102), p(101)]
  const merged = mergePayoutPages(fresh, true, kept, false)
  check("  a refresh keeps the older pages already read", merged.rows.map((r) => r.id).join() === "po_105,po_104,po_103,po_102,po_101" && merged.hasMore === false)
  check("  a fresh page that does not reach them drops them rather than leave a gap", mergePayoutPages([p(300), p(299)], true, kept, false).rows.length === 2)
  check("  everything on one page: the fresh page alone", mergePayoutPages([p(2), p(1)], false, kept, true).rows.length === 2)
  let asked: Array<string | null> = []
  const pages: Record<string, { payouts: Array<{ id: string }>; hasMore: boolean }> = {
    first: { payouts: [{ id: "po_a" }, { id: "po_b" }], hasMore: true },
    po_b: { payouts: [{ id: "po_c" }], hasMore: true },
    po_c: { payouts: [{ id: "po_d" }], hasMore: false },
  }
  const all = await allPayoutPages(async (after) => {
    asked.push(after)
    return pages[after ?? "first"]
  })
  check("  the file reads page after page", all.complete && all.payouts.map((x) => x.id).join() === "po_a,po_b,po_c,po_d" && asked.join() === ",po_b,po_c")
  asked = []
  const broken = await allPayoutPages(async (after) => {
    asked.push(after)
    if (after) throw new Error("down")
    return pages.first
  })
  check("  a later page that fails keeps what was read, marked partial", !broken.complete && broken.payouts.length === 2)
  let calls = 0
  const endless = await allPayoutPages(async () => ({ payouts: [{ id: `po_${++calls}` }], hasMore: true }))
  check("  never an endless loop", calls === PAYOUT_PAGES_MAX && !endless.complete)
  const route = readCode("app/api/stripe/payouts/route.ts")
  check("  the route says when Stripe has more", /payoutsHasMore = \(payoutsResult as \{ has_more\?: boolean \}\)\.has_more === true/.test(route) && /return \{ payouts, payoutsHasMore,/.test(route))
  check("  ?after= reads the next page, with view permission only", /starting_after: after/.test(route) && /payoutCursor\(params\.get\("after"\)\)/.test(route) && /moneyCaller\("payouts", "view"\)/.test(route))
  const client = readCode("app/(storelib)/app/payouts/payouts-client.tsx")
  check("  the CSV reads every page", /await allPayoutPages\(payoutPage\)/.test(client))
  check("  the list fetches more as it is paged and keeps them on refresh", /mergePayoutPages<StripePayout>/.test(client) && /void loadMorePayouts\(\)/.test(client) && /morePage \? "\+" : ""/.test(client))

  console.log("\n6  READING THE PAYOUT METHOD ONLY READS, FOR SOMEONE WHO MAY ONLY SEE")
  check("the owner may change payouts", moneyAbilities(null).payoutsManage === true)
  check("  a member with Payouts only may not", moneyAbilities(["payouts"]).payoutsManage === false)
  check("  a member with Change payouts may", moneyAbilities(["payouts", "payouts_manage"]).payoutsManage === true)
  const method = readCode("app/api/stripe/payout-method/route.ts")
  check("  the schedule is put back only when the caller may change payouts", /const mayChange = moneyAbilities\(who\.acting \? who\.acting\.permissions : null\)\.payoutsManage/.test(method) && /schedule\?\.interval !== "manual" && mayChange/.test(method))

  console.log("\n7  A CURRENCY STRIPE REFUSED IS NOT SHOWN AS TAKEN")
  const accounts = stripe.accounts as unknown as { update: (...a: unknown[]) => Promise<unknown> }
  const real = accounts.update
  try {
    let n = 0
    accounts.update = async () => {
      n++
      if (n === 1) throw new Error("rate limited")
      return {}
    }
    check("a passing refusal is asked again and takes", (await settleCurrencyIn("acct_1", "eur", async () => {})) === true && n === 2)
    n = 0
    accounts.update = async () => {
      n++
      throw new Error("refused")
    }
    check("  refused twice: false, after two asks only", (await settleCurrencyIn("acct_1", "eur", async () => {})) === false && n === 2)
  } finally {
    accounts.update = real
  }
  const own = readCode("lib/payments/stripe/own-form.ts")
  check("  addBank tells the creator, and no longer only logs it", /const moved = await settleCurrencyIn\(account\.id, currency\)/.test(own) && /sales still settle in \$\{local\.toUpperCase\(\)\}/.test(own) && !/default_currency: currency \}\)\.catch/.test(own))

  console.log("\n8  THE PAGES USE THE ONE WRITER")
  check("Payouts writes amounts with formatStripeMinor", /return formatStripeMinor\(minor, currency \|\| "usd", appLocale\(\)\)/.test(client))
  check("  its CSVs with plainStripeMinor", (client.match(/plainStripeMinor\(/g) ?? []).length >= 2)
  check("  the chart axis keeps the currency's mark past 1,000", /notation: "compact"/.test(client) && !/toFixed\(1\)\.replace/.test(client))
  check("  the payments panel too", /formatStripeMinor\(minor, currency, appLocale\(\)\)/.test(readCode("components/app/settings/payments-hub-shared.ts")))
  check("  and the webhook's ledger lines", /plainStripeMinor\(minor, currency\)/.test(readCode("app/api/stripe/webhook/route.ts")))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
