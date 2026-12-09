/**
 * Round 35, the owner: "ensure payouts are actually working for everyone and
 * there are no major issues with the payouts". What an audit of the money path
 * found on the server, each fixed so a creator the bug did not touch sees
 * nothing change:
 *
 *   a membership renewal kept paying the Stripe account the member joined
 *     under, after the creator connected a new one (lib/memberships/webhook)
 *   an unknown platform country read as "same country", opening accounts
 *     Stripe then refused sales on (lib/payments/stripe/connect)
 *   the Connect payout webhook posted a payout's own currency units into the
 *     wallet as if they were the wallet's (lib/stripe/connect-payout-webhook)
 *   a sort code typed as 12-34-56 refused (lib/payments/stripe/own-form-rules)
 *   a transfers-only account that sells shown as restricted, its balance left
 *     out (lib/payments/stripe/facts, overview)
 *
 * The plan-change fee is in tests/communities-plans-af.test.ts.
 */
import { readCode } from "./_source"
import { bankFormat, cleanRouting } from "../lib/payments/stripe/own-form-rules"
import { paymentUxStateOf, stripeStageOf, type StripeCreatorSnapshot } from "../lib/payments/stripe/facts"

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

console.log("\nBANK CODES AS BANKS PRINT THEM")
{
  const cases: [string, string, string][] = [
    ["GB", "12-34-56", "123456"],
    ["CA", "11000-000", "11000000"],
    ["SG", "1100-000", "1100000"],
    ["HK", "004-123", "004123"],
    ["JP", "0001-001", "0001001"],
    ["AU", "062 000", "062000"],
    ["US", "110000000", "110000000"],
    ["IN", "hdfc0001234", "HDFC0001234"],
  ]
  for (const [country, typed, sent] of cases) {
    const f = bankFormat(country)
    const out = cleanRouting(typed, f.routingPattern)
    check(`${country} "${typed}" is sent as ${sent} and passes the check`, out === sent && new RegExp(f.routingPattern!).test(out), out)
  }
  const br = bankFormat("BR")
  check("Brazil keeps the dash its bank-branch code is written with", cleanRouting("110-0000", br.routingPattern) === "110-0000" && new RegExp(br.routingPattern!).test("110-0000"))
  check("a wrong code is still refused", !new RegExp(bankFormat("GB").routingPattern!).test(cleanRouting("12-34-5", bankFormat("GB").routingPattern)))
  const server = readCode("lib/payments/stripe/own-form.ts")
  const client = readCode("components/app/settings/payments-setup-flow.tsx")
  check("the server sends the cleaned code", /cleanRouting\(typeof r\.routingNumber === "string" \? r\.routingNumber : "", format\.routingPattern\)/.test(server))
  check("the form checks it the same way, everywhere it checks", (client.match(/cleanRouting\(routing, bank\.routingPattern\)/g) ?? []).length === 3 && !/routing\.replace\(\/\\s\/g, ""\)\.toUpperCase\(\)/.test(client))
}

console.log("\nA TRANSFERS-ONLY ACCOUNT THAT SELLS IS ACTIVE")
{
  const base: StripeCreatorSnapshot = {
    accountId: "acct_1",
    chargesEnabled: true,
    payoutsEnabled: true,
    detailsSubmitted: true,
    disabledReason: null,
    currentlyDue: [],
    pastDue: [],
    pendingVerification: [],
    hasExternalAccount: true,
    accountKind: "individual",
    transfersStatus: "active",
  }
  const transfersOnly = { ...base, chargesEnabled: false }
  check("a card-payments account that sells: active, as before", paymentUxStateOf(base) === "PAYMENTS_ACTIVE")
  check("a transfers-only account that sells: active (it was PAYMENTS_RESTRICTED)", paymentUxStateOf(transfersOnly) === "PAYMENTS_ACTIVE" && stripeStageOf(transfersOnly) === "active")
  check("transfers not active yet: still restricted", paymentUxStateOf({ ...transfersOnly, transfersStatus: "pending" }) === "PAYMENTS_RESTRICTED")
  check("anything disabled: still restricted", paymentUxStateOf({ ...transfersOnly, disabledReason: "requirements.past_due" }) === "PAYMENTS_RESTRICTED")
  check("past due: still action required", paymentUxStateOf({ ...transfersOnly, pastDue: ["individual.id_number"] }) === "ACTION_REQUIRED")
  check("payouts off: not active", paymentUxStateOf({ ...transfersOnly, payoutsEnabled: false }) !== "PAYMENTS_ACTIVE")
  check("the last sync said no: not active", paymentUxStateOf({ ...transfersOnly, canAcceptPayments: false }) !== "PAYMENTS_ACTIVE")
  const overview = readCode("lib/payments/stripe/overview.ts")
  check("its balance and payouts are read like any other account's", /snapshot\.chargesEnabled \|\| stripeCheckoutReady\(snapshot\)/.test(overview))
}

console.log("\nNOT KNOWING THE PLATFORM'S COUNTRY OPENS NOTHING")
{
  const connect = readCode("lib/payments/stripe/connect.ts")
  const at = connect.indexOf("async function createConnectedAccount")
  const body = connect.slice(at, at + 2500)
  const guard = body.indexOf("if (!platform) throw new PaymentsProblem(")
  check("an unknown platform country stops before any account is made", guard > 0 && guard < body.indexOf("payoutRoute(platform") && guard < body.indexOf("createOnce("))
  check("the seller is asked to try again, with the retry code the setup page knows", /if \(!platform\) throw new PaymentsProblem\("Stripe did not answer just now\. Nothing was set up\. Try again in a minute\.", 503, "retry"\)/.test(body))
}

console.log("\nA RENEWAL PAYS THE ACCOUNT THE CREATOR HAS NOW")
{
  const hook = readCode("lib/memberships/webhook.ts")
  const at = hook.indexOf("async function renewalToCurrentAccount")
  const fn = hook.slice(at, hook.indexOf("async function exactRenewalFee"))
  check("invoice.created moves a renewal before its fee is set", /await renewalToCurrentAccount\(invoice\)\s*await exactRenewalFee\(admin, invoice\)/.test(hook))
  check("only a draft renewal (never a paid or first invoice)", /invoice\.status !== "draft" \|\| invoice\.billing_reason !== "subscription_cycle"/.test(fn))
  check("only when the account differs from the one the subscription pays", /if \(!namedId \|\| namedId === current\) return/.test(fn))
  check("only to an account checkout would take payments for, never a banned store's", /if \(!stripeRowReady\(row\) \|\| \(await creatorIsBanned\(creatorId\)\.catch\(\(\) => true\)\)\) return/.test(fn))
  check("the invoice and the subscription both move", /stripe\.invoices\.update\(invoice\.id, \{ transfer_data: \{ destination: current \} \}\)/.test(fn) && /stripe\.subscriptions\.update\(subId, \{ transfer_data: \{ destination: current \} \}\)/.test(fn))
  check("a failure is logged and never fails the webhook", /catch \(e\) \{\s*console\.warn\(`\[memberships\] renewal/.test(fn))
}

console.log("\nTHE CONNECT PAYOUT WEBHOOK POSTS WALLET UNITS")
{
  const c = readCode("lib/stripe/connect-payout-webhook.ts")
  check("a cash out's own amount and currency, else the payout converted to the wallet's currency", /await toLedger\(\[payout\.amount\], payout\.currency\)/.test(c) && /select\("amount_cents, currency"\)/.test(c))
  check("no raw payout.amount fallback into the wallet", !/cashoutEvent\?\.amount_cents \|\| payout\.amount/.test(c))
  check("a payout no rate converts leaves the wallet alone", /throw new PayoutLedgerSkip\(`payout \$\{payout\.id\} is in/.test(c))
  check("the ledger line names the wallet's currency, not dollars always", /currency: walletOf\.currency,/.test(c) && !/currency: "usd",/.test(c))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
