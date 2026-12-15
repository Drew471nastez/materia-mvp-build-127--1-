/**
 * Payouts, round 35. Five things a creator saw wrong on Payouts and in the
 * payout emails:
 *
 *   1  "Your last payout failed" stayed up after a later payout was paid:
 *      it read any failed payout in the list, not the latest one
 *   2  arrival days showed a day early west of UTC: Stripe's arrival_date is
 *      midnight UTC on that day and was read in the creator's own zone
 *   3  a Stripe outage drew a confident 0 with "Nothing ready yet"
 *   4  payout emails never had the bank's last digits or the failure reason:
 *      the payload said last4 and failureCode, the templates read bankLast4
 *      and reason
 *   5  Cash out could pay a currency other than the one the button showed:
 *      it started from the store setting, the page from Stripe's default
 *
 * Run with:  npm run test:push
 */
import { transformSync } from "esbuild"
import { readCode } from "./_source"
import { payableMinor } from "../lib/payments/money"
import { CATALOG, Data } from "../lib/notify/templates/catalog"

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

/** One top level function of a file, compiled to plain JS and returned as a value. */
function fnFrom(src: string, name: string): any {
  const start = src.indexOf(`function ${name}`)
  if (start < 0) return null
  /* The body's brace: the first one after the parameters (a return type here has no braces). */
  const i = src.indexOf("{", src.indexOf(")", start))
  let depth = 0
  let end = i
  for (; end < src.length; end++) {
    if (src[end] === "{") depth++
    else if (src[end] === "}" && --depth === 0) break
  }
  const js = transformSync(src.slice(start, end + 1), { loader: "ts" }).code
  /* Round 36: payoutEntry asks lib/payments/money what a currency can pay out; it is handed in. */
  return new Function("payableMinor", `${js}\nreturn ${name}`)(payableMinor)
}

const client = readCode("app/(storelib)/app/payouts/payouts-client.tsx")
const page = readCode("app/(storelib)/app/payouts/page.tsx")
const cashout = readCode("app/api/stripe/cashout/route.ts")
const hook = readCode("app/api/stripe/webhook/route.ts")
const payoutsRoute = readCode("app/api/stripe/payouts/route.ts")

console.log("\n1  THE FAILED PAYOUT NOTICE READS THE LATEST PAYOUT")
check("hasFailed is the first payout's status (Stripe lists newest first)", /hasFailed: payouts\[0\]\?\.status === "failed"/.test(client))
check("  no longer any failed payout in the list", !/hasFailed: payouts\.some/.test(client))
check("  the same payout the server's status reads", /lastPayoutFailed: \(payoutsResult\.data\[0\]/.test(payoutsRoute))
check("  the list is drawn in Stripe's order, never re-sorted", !/payoutRows[^\n]*\.sort\(/.test(client))
{
  const latestFailed = (payouts: Array<{ status: string }>) => payouts[0]?.status === "failed"
  check("  paid after a failure: no notice", !latestFailed([{ status: "paid" }, { status: "failed" }]))
  check("  failed last: the notice", latestFailed([{ status: "failed" }, { status: "paid" }]))
  check("  no payouts: no notice", !latestFailed([]))
}

console.log("\n2  ARRIVAL DAYS IN UTC")
check("a helper formats the arrival day in UTC", /function fmtArrival\(ts: number\)[\s\S]{0,300}timeZone: "UTC"/.test(client))
check("  Due and Arrived use it", (client.match(/fmtArrival\(p\.arrival_date\)/g) ?? []).length === 2)
check("  created times stay in the creator's zone", /fmtUnix\(p\.created\)/.test(client) && !/fmtUnix\(p\.arrival_date\)/.test(client))
check("  the CSV's arrival column is UTC too", /new Date\(p\.arrival_date \* 1000\)\.toLocaleDateString\(appLocale\(\), zoned\(\{ timeZone: "UTC" \}\)\)/.test(client))
{
  /* Oct 12 at midnight UTC, as Stripe sends it. */
  const ts = Date.UTC(2026, 9, 12) / 1000
  const inUtc = new Date(ts * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
  const inLA = new Date(ts * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" })
  check("  midnight UTC Oct 12 reads Oct 12 in UTC", inUtc === "Oct 12", inUtc)
  check("  and would have read Oct 11 in Los Angeles (the bug)", inLA === "Oct 11", inLA)
}

console.log("\n3  A BALANCE STRIPE DID NOT GIVE IS NOT A 0")
check("the server still says whether Stripe was read", /stripeRead: !!stripeRead\?\.ok/.test(page))
check("balanceKnown starts from the server's read", /useState\(!!initialData\.stripeRead\);\s*[\s\S]{0,200}const \[balanceKnown, setBalanceKnown\] = useState\(!!initialData\.stripeRead\)/.test(client))
check("  becomes known once a refresh has Stripe's balance", /if \(!missing\.balance\) setBalanceKnown\(true\)/.test(client))
check("  a failed refresh never marks it known", !/catch \{[\s\S]{0,300}setBalanceKnown/.test(client))
check("  passed to the balance card", /balanceKnown=\{balanceKnown\}/.test(client))
check("  unknown only once the read has finished", /const unknown = balanceReady && !balanceKnown/.test(client))
check("  Available says it couldn't load instead of a 0", /value=\{unknown \? "Couldn't load" : isNegative/.test(client) && /foot=\{unknown \? "Trying again shortly" : isNegative/.test(client))
check("  Arriving soon too", /value=\{unknown \? "Couldn't load" : fmt\(pending, currency\)\}/.test(client))
check("  the line under the figures says so", /: unknown\s*\? "Could not load\. Try again in a moment\."/.test(client))
check("  a read balance draws exactly as before", /isNegative \? `-\$\{fmt\(Math\.abs\(effectiveBalance\), currency\)\}` : fmt\(effectiveBalance, currency\)/.test(client) && /canCashOut \? "Ready to cash out" : "Nothing ready yet"/.test(client))

console.log("\n4  PAYOUT EMAILS GET THE BANK DIGITS AND THE REASON")
check("the webhook sends bankLast4", /bankLast4: bank\?\.last4 \|\| null,/.test(hook))
check("  and reason, Stripe's code", /reason: \(payout as any\)\.failure_code \|\| null,/.test(hook))
check("  the old keys are kept", /last4: bank\?\.last4 \|\| null,/.test(hook) && /failureCode: /.test(hook) && /failureMessage: /.test(hook))
check("  Stripe's own message is never the reason", !/reason: \(payout as any\)\.failure_message/.test(hook))
check("cash out sends bankLast4", /bankLast4: bank\?\.last4 \|\| null,/.test(cashout) && /last4: bank\?\.last4 \|\| null,/.test(cashout))
{
  const failedMsg = CATALOG.PAYOUT_FAILED(new Data({ payoutId: "po_1", amountCents: 12345, currency: "usd", reason: "account_closed", bankLast4: "6789" }), {} as never)
  const facts = Object.fromEntries((failedMsg as any).facts ?? [])
  check("  the failed email says why in words", facts.Reason === "The bank account is closed", facts)
  check("  and names the bank", facts["Bank account"] === "Ending in 6789", facts)
  const sent = CATALOG.PAYOUT_SENT(new Data({ payoutId: "po_1", amountCents: 12345, currency: "usd", arrivalDate: "2026-10-12", bankLast4: "6789" }), {} as never)
  const sentFacts = Object.fromEntries((sent as any).facts ?? [])
  check("  the sent email names the bank", sentFacts["Bank account"] === "Ending in 6789", sentFacts)
}

console.log("\n5  CASH OUT PAYS THE CURRENCY THE PAGE SHOWS")
check("Stripe's default currency for the account is read", /stripe\.accounts\s*\.retrieve\(stripeAccountId\)/.test(cashout))
check("  a failed read falls back to the store setting, never fails the cash out", /\.then\(\(a\) => [^\n]*, \(\) => null\)/.test(cashout))
check("  Stripe's first, then the store setting", /\[await stripeDefaultCurrency, creator\.default_currency\]/.test(cashout))
check("  the payout uses it", /const selectedEntry = payoutEntry\(stripeBalance\.available, await currencyOrder\(\)\)/.test(cashout))
check("  the ledger sync uses the same choice", /const availableEntry = payoutEntry\(checkBalance\.available, await currencyOrder\(\)\)/.test(cashout))
check("  the page picks with Stripe's default too", /pickBalance\(balance, account\.default_currency\)/.test(page))
{
  const payoutEntry = fnFrom(cashout, "payoutEntry")
  check("payoutEntry compiles", typeof payoutEntry === "function")
  if (typeof payoutEntry === "function") {
    const bal = [{ currency: "usd", amount: 500 }, { currency: "eur", amount: 9000 }]
    check("  Stripe's EUR before the store's USD", payoutEntry(bal, ["eur", "usd"])?.currency === "eur")
    check("  Stripe not read: the store's USD, as before", payoutEntry(bal, [null, "usd"])?.currency === "usd")
    check("  neither set: the first with money, as before", payoutEntry(bal, [null, null])?.currency === "usd")
    check("  a preferred currency with nothing in it is passed over", payoutEntry([{ currency: "eur", amount: 0 }, { currency: "usd", amount: 10 }], ["eur", "usd"])?.currency === "usd")
    check("  upper case settings still match", payoutEntry(bal, ["EUR"])?.currency === "eur")
    check("  nothing available: null", payoutEntry([{ currency: "usd", amount: 0 }], ["usd"]) === null)
  }
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
