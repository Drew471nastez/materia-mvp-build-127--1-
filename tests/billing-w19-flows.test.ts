/**
 * WAVE 19, BILLING FLOWS: CURRENCY, CHECKOUT, LIFECYCLE, WEBHOOKS.
 *
 * Storelib's own plan billing (Grow and Pro on the platform's Stripe account):
 *
 *   currency     USD / EUR / GBP from the visitor (choice, cookie, country,
 *                language, else USD), validated, never converted
 *                (lib/billing/currency)
 *   checkout     only the plan and the currency are read from the browser;
 *                the price is server config, the customer the store's own,
 *                Adaptive Pricing off, a time-bucketed idempotency key, and a
 *                success page that proves nothing (lib/billing/checkout-session)
 *   lifecycle    Grow -> Pro charged at once and held until paid
 *                (pending_if_incomplete), Pro -> Grow scheduled for the period
 *                end in the subscription's own currency, cancel / resume,
 *                past_due grace, expiry to Free (lib/billing/plan-change,
 *                plan-upgrade, subscription-state)
 *   webhooks     a connected account's events ignored, duplicates and late
 *                events never move a plan backwards, a customer that is not
 *                the creator's is refused (lib/billing/webhook-scope,
 *                subscription-sync)
 *
 * No network: Stripe and the database are in-memory fakes.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  PLAN_CURRENCY_COOKIE,
  currencyForAcceptLanguage,
  currencyForCountry,
  formatPlanAmount,
  parsePlanCurrency,
  planAmountMinor,
  planPricing,
  resolvePlanCurrency,
  signupHref,
  subscribeHref,
} from "@/lib/billing/currency"
import {
  CHECKOUT_SESSION_PLACEHOLDER,
  buildPlanCheckoutParams,
  checkoutReturnState,
  checkoutReturnUrls,
  checkoutSessionBelongsTo,
  isCheckoutSessionId,
  planCheckoutIdentity,
  priceAllowsCurrency,
  readPlanCheckoutBody,
} from "@/lib/billing/checkout-session"
import { downgradeSchedulePhases, planChangeCurrency, planChangeDirection, planMonthlyAmountIn, subscriptionCurrency } from "@/lib/billing/plan-change"
import { UPGRADE_PRORATION, startPlanUpgrade, upgradeLanded } from "@/lib/billing/plan-upgrade"
import {
  ENTITLED_STATUSES,
  alreadyPayingVerdict,
  effectivePlanForStatus,
  inPaymentGrace,
  resolveSubscriptionView,
  type StripeSubLike,
} from "@/lib/billing/subscription-state"
import {
  customerMatchesCreator,
  isMissingColumnError,
  resolveCreatorForSubscription,
  syncFromSubscriptionEvent,
  type SyncDeps,
} from "@/lib/billing/subscription-sync"
import { ignoreForPlanBilling, isPlanCheckoutSession, PLAN_WEBHOOK_DASHBOARD_EVENTS } from "@/lib/billing/webhook-scope"
import { checkPlanPrice, priceHealthLines, type PriceCheck } from "@/lib/billing/price-guard"
import { withSubscribedPrice } from "@/lib/billing/plans"
import { effectivePlanId } from "@/lib/billing/plan-config"
import { calculatePlatformFee } from "@/lib/billing/fee-calculator"
import { codeDefaultFeeConfig } from "@/lib/payments/fees/defaults"
import { safeNext, destinationAfterAuth } from "@/lib/auth/continue"
import { stripeIdempotencyKey } from "@/lib/stripe/resilience"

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
/** Source without comments, for checks on what the code does. */
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")

const CREATOR = "11111111-1111-4111-8111-111111111111"
const OTHER = "22222222-2222-4222-8222-222222222222"
const GROW_PRICE = "price_grow_w19"
const PRO_PRICE = "price_pro_w19"

/** The multi-currency price Stripe would answer for a plan (currency_options expanded). */
function multiPrice(amount: number, over: Record<string, unknown> = {}) {
  return {
    id: "price_x",
    active: true,
    livemode: true,
    currency: "usd",
    unit_amount: amount,
    billing_scheme: "per_unit",
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
    currency_options: { usd: { unit_amount: amount }, eur: { unit_amount: amount }, gbp: { unit_amount: amount } },
    ...over,
  }
}

function sub(over: Partial<StripeSubLike> & { price?: string; currency?: string } = {}): StripeSubLike {
  const { price, ...rest } = over
  return {
    id: "sub_A",
    status: "active",
    customer: "cus_A",
    created: 1_760_000_000,
    cancel_at_period_end: false,
    currency: "eur",
    metadata: { creator_id: CREATOR, plan_id: "growth" },
    items: { data: [{ price: { id: price ?? GROW_PRICE }, current_period_start: 1_760_000_000, current_period_end: 1_762_600_000 }] },
    ...rest,
  }
}

/** An in-memory PostgREST for creators and subscriptions, recording every write. */
function memoryDb(state: { creators: Record<string, unknown>[]; subscriptions: Record<string, unknown>[] }, opts: { missingColumns?: string[] } = {}) {
  const writes: string[] = []
  const db = {
    from(table: "creators" | "subscriptions") {
      const filters: [string, unknown][] = []
      let mode: "read" | "update" | "upsert" = "read"
      let values: Record<string, unknown> = {}
      const rows = () => (state[table] ?? []).filter((r) => filters.every(([k, v]) => r[k] === v))
      const b: Record<string, unknown> = {
        select: () => b,
        eq: (k: string, v: unknown) => {
          filters.push([k, v])
          return b
        },
        in: () => b,
        limit: () => b,
        update: (v: Record<string, unknown>) => {
          mode = "update"
          values = v
          return b
        },
        upsert: (v: Record<string, unknown>) => {
          mode = "upsert"
          values = v
          return b
        },
        maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
        then: (res: (v: unknown) => unknown) => {
          if (mode !== "read") {
            const bad = (opts.missingColumns ?? []).find((c) => c in values)
            if (bad) return Promise.resolve({ data: null, error: { code: "PGRST204", message: `Could not find the '${bad}' column of '${table}' in the schema cache` } }).then(res)
            writes.push(`${table}:${mode}:${JSON.stringify(values)}`)
            const target = mode === "upsert" ? (state[table] ?? []).filter((r) => r.creator_id === values.creator_id) : rows()
            if (target.length) for (const r of target) Object.assign(r, values)
            else if (mode === "upsert") state[table].push({ ...values })
          }
          return Promise.resolve({ data: mode === "read" ? rows() : null, error: null }).then(res)
        },
      }
      return b
    },
  }
  return { db, writes }
}

async function main() {
  const env = process.env as Record<string, string | undefined>
  env.STRIPE_GROW_PRICE_ID = GROW_PRICE
  env.STRIPE_PRO_PRICE_ID = PRO_PRICE
  env.NEXT_PUBLIC_MAIN_DOMAIN = "storelib.com"

  console.log("\n1. Currency: picked on the server, only USD, EUR or GBP, never converted")
  {
    check("usd / eur / gbp accepted in any case; anything else is null", parsePlanCurrency("EUR") === "eur" && parsePlanCurrency(" gbp ") === "gbp" && parsePlanCurrency("jpy") === null && parsePlanCurrency("€") === null && parsePlanCurrency({}) === null && parsePlanCurrency("euro") === null)
    check("country: GB and Jersey pounds, Germany / Romania / Switzerland euro, US / Japan dollars, unknown none", currencyForCountry("GB") === "gbp" && currencyForCountry("je") === "gbp" && currencyForCountry("DE") === "eur" && currencyForCountry("RO") === "eur" && currencyForCountry("CH") === "eur" && currencyForCountry("US") === "usd" && currencyForCountry("JP") === "usd" && currencyForCountry("XX") === null && currencyForCountry("") === null)
    check("Accept-Language: the region of the preferred entry decides", currencyForAcceptLanguage("en-GB,en;q=0.9") === "gbp" && currencyForAcceptLanguage("fr-FR,fr;q=0.8") === "eur" && currencyForAcceptLanguage("en-US") === "usd" && currencyForAcceptLanguage("de") === "eur" && currencyForAcceptLanguage("en") === null && currencyForAcceptLanguage("fr;q=0.9,en-GB;q=0.8") === "gbp")
    /* Changed on purpose (the owner, 2026-12: "automatic, based on the country"): the country and language come before a pick an old switcher remembered. */
    check("order: request, then country, then language, then cookie, then USD",
      resolvePlanCurrency({ requested: "gbp", cookie: "eur", country: "US" }).currency === "gbp" &&
        resolvePlanCurrency({ requested: "jpy", cookie: "eur", country: "US" }).source === "country" &&
        resolvePlanCurrency({ requested: "jpy", cookie: "eur" }).source === "cookie" &&
        resolvePlanCurrency({ cookie: "nope", country: "FR", acceptLanguage: "en-GB" }).currency === "eur" &&
        resolvePlanCurrency({ acceptLanguage: "en-GB" }).currency === "gbp" &&
        resolvePlanCurrency({}).currency === "usd" && resolvePlanCurrency({}).source === "default")
    const eur = planPricing("eur")
    check("public pricing: the configured figures in each currency, no conversion", eur.plans.map((p) => `${p.id}:${p.amountMinor}:${p.formatted}`).join() === "free:0:€0,grow:1990:€19.90,pro:9990:€99.90" && planPricing("gbp").plans[2].formatted === "£99.90" && planPricing("usd").plans[1].formatted === "$19.90")
    check("public pricing is computed once per currency and kept (no Stripe call per render)", planPricing("eur") === eur && Object.isFrozen(eur))
    check("an unsupported currency falls back to USD for display", planPricing("jpy").currency === "usd" && planAmountMinor("grow", "jpy") === null && planAmountMinor("growth", "gbp") === 1990)
    check("formatting", formatPlanAmount(1990, "gbp") === "£19.90" && formatPlanAmount(2000, "eur") === "€20")
    check("the cookie name is fixed", PLAN_CURRENCY_COOKIE === "storelib_plan_currency")
    const body = readPlanCheckoutBody({ planId: "grow", currency: "jpy" })
    check("a checkout asking for another currency is refused, not sold in USD", !body.ok && (body as { code?: string }).code === "unsupported_currency")
    const ok = readPlanCheckoutBody({ plan: "pro", currency: "GBP" })
    check("a checkout in GBP is read as gbp", ok.ok && ok.planId === "pro" && ok.currency === "gbp")
    const params = buildPlanCheckoutParams({ creatorId: CREATOR, customerId: "cus_A", planId: "growth", priceId: GROW_PRICE, currency: "eur", successUrl: "https://storelib.com/a", cancelUrl: "https://storelib.com/b" })
    check("the Checkout Session is created in that currency, Adaptive Pricing off", params.currency === "eur" && params.adaptive_pricing.enabled === false)
    const route = code("app/api/billing/subscription/create/route.ts")
    check("the create route resolves the currency on the server and checks it against the price's currency options", /requestPlanCurrency\(asked\.currency\)/.test(route) && /priceAllowsCurrency\(await planPriceCheck\(stripe, planId, stripePriceId, interval\), currency\)/.test(route))
    const multi = checkPlanPrice("growth", multiPrice(1990) as never)
    check("priceAllowsCurrency: a good multi-currency price allows all three", priceAllowsCurrency(multi, "usd") && priceAllowsCurrency(multi, "eur") && priceAllowsCurrency(multi, "gbp") && !priceAllowsCurrency(multi, "jpy"))
    const noGbp: PriceCheck = { ok: false, problems: [{ problem: "missing_currency", currency: "gbp", expected: 1990 }] }
    check("  a price missing GBP allows nothing (the guard refuses it as a whole)", !priceAllowsCurrency(noGbp, "usd") && !priceAllowsCurrency(noGbp, "gbp"))
    check("the billing overview shows the subscription's own amount in EUR (withSubscribedPrice no longer USD only)",
      (withSubscribedPrice({ id: "growth", price_cents: 1990 }, { planId: "growth", currency: "eur", price: { unit_amount: 1990, currency: "usd", recurring: { interval: "month", interval_count: 1 } } }) as { currency?: string }).currency === "eur" &&
        withSubscribedPrice({ id: "growth", price_cents: 1990 }, { planId: "growth", currency: "gbp", price: { unit_amount: 1990, currency: "usd", recurring: { interval: "month" }, currency_options: { gbp: { unit_amount: 1890 } } } }).price_cents === 1890 &&
        withSubscribedPrice({ id: "growth", price_cents: 1990 }, { planId: "growth", currency: "jpy", price: { unit_amount: 1990, currency: "usd", recurring: { interval: "month" } } }).price_cents === 1990)
    const api = code("app/api/billing/currency/route.ts")
    check("GET /api/billing/currency answers the visitor's pricing; POST remembers only a valid currency", /requestPlanPricing\(requested\)/.test(api) && /parsePlanCurrency\(body\?\.currency\)/.test(api) && /status: 400/.test(api))
  }

  console.log("\n2. Signed out: login or signup, then back to the plan they chose")
  {
    check("subscribeHref names the plan and currency on the in-app plans page", subscribeHref("grow", "eur") === "/app/settings/billing/upgrade?plan=grow&currency=eur" && subscribeHref("growth") === "/app/settings/billing/upgrade?plan=grow" && subscribeHref("pro", "jpy") === "/app/settings/billing/upgrade?plan=pro")
    check("  never anything but a fixed internal path", subscribeHref("https://evil.example/x", "eur") === "/app/settings/billing/upgrade?currency=eur" && subscribeHref("//evil") === "/app/settings/billing/upgrade")
    check("signupHref carries it as next", signupHref("pro", "gbp") === `/signup?next=${encodeURIComponent("/app/settings/billing/upgrade?plan=pro&currency=gbp")}`)
    check("login's next check (lib/auth/continue safeNext) keeps the plan path and drops a foreign one", safeNext(subscribeHref("grow", "eur"), "storelib.com") === "/app/settings/billing/upgrade?plan=grow&currency=eur" && safeNext("https://evil.example/app", "storelib.com") === null)
    check("  a seller signing in lands on it", destinationAfterAuth({ intent: null, next: subscribeHref("pro") }, { state: "seller" }) === "/app/settings/billing/upgrade?plan=pro")
    const proxy = read("proxy.ts")
    check("  the app's sign in redirect keeps the whole path and query as next", /url\.searchParams\.set\("next", `\$\{request\.nextUrl\.pathname\}\$\{request\.nextUrl\.search\}`\)/.test(proxy))
    const page = code("app/(storelib)/app/settings/billing/upgrade/page.tsx")
    check("the plans page reads ?plan and ?currency through the validators only", /toStoredPlanId\(first\(params\.plan\)\)/.test(page) && /requestPlanCurrency\(first\(params\.currency\)\)/.test(page))
    const client = code("components/app/billing/upgrade-page-client.tsx")
    check("  and offers the intended plan one press away (never started on its own)", /data-upgrade-intended=""/.test(client) && /onClick=\{\(\) => void handleUpgrade\(intendedPlanId\)\}/.test(client) && !/useEffect\([^)]*handleUpgrade\(intendedPlanId/.test(client))
    check("the create route asks who is signed in before anything (401 otherwise)", route_has(code("app/api/billing/subscription/create/route.ts"), 'moneyCaller("billing", "manage")', "stripe.checkout.sessions.create"))
  }

  console.log("\n3. Price, amount, customer and subscription ids from the browser are ignored")
  {
    const body = readPlanCheckoutBody({ planId: "grow", currency: "usd", priceId: "price_attacker", price: "price_attacker", amount: 1, customer: "cus_victim", customerId: "cus_victim", subscriptionId: "sub_victim" })
    check("only the plan, currency and return pages are read", body.ok && JSON.stringify(Object.keys(body).sort()) === JSON.stringify(["cancelUrl", "currency", "interval", "ok", "planId", "successUrl"]))
    const params = buildPlanCheckoutParams({ creatorId: CREATOR, customerId: "cus_A", planId: "growth", priceId: GROW_PRICE, currency: "usd", successUrl: "s", cancelUrl: "c" })
    check("the session's price and customer are the server's", params.line_items.length === 1 && params.line_items[0].price === GROW_PRICE && params.line_items[0].quantity === 1 && params.customer === "cus_A" && !JSON.stringify(params).includes("attacker") && !JSON.stringify(params).includes("victim"))
    check("subscription mode, metadata names the creator and the stored plan id", params.mode === "subscription" && params.metadata.creator_id === CREATOR && params.metadata.plan_id === "growth" && params.subscription_data.metadata.plan_id === "growth")
    check("Free or an unknown plan is refused", !readPlanCheckoutBody({ planId: "free" }).ok && !readPlanCheckoutBody({ planId: "scale" }).ok && !readPlanCheckoutBody(null).ok)
    const route = code("app/api/billing/subscription/create/route.ts")
    check("the route never reads a price, amount, customer or subscription from the body", !/body\.(priceId|price|amount|customer|customerId|subscriptionId)/.test(route) && /* Changed on purpose (the owner, 2026-12): the price is found or made in Stripe, so it is awaited. */ /const stripePriceId = await getStripePriceId\(planId, interval\)/.test(route) && /getOrCreateStripeCustomer\(\{/.test(route))
    const change = code("app/api/billing/subscription/change/route.ts")
    check("a plan change takes only the plan: the subscription is the store's stored one", /const \{ newPlanId: requestedPlanId, previewOnly, finish \} = await request\.json\(\)/.test(change) && /\.eq\("creator_id", creator\.id\)/.test(change))
    const portal = code("app/api/billing/customer-portal/route.ts")
    check("the portal is for the store's own customer and returns to a fixed Storelib page", /customer: stripeCustomerId/.test(portal) && /return_url: `\$\{billingPlatformOrigin\(\)\}\/app\/settings\?tab=billing`/.test(portal) && !/request\.json/.test(portal) && !/billingPortal\.configurations/.test(portal))
  }

  console.log("\n4. A double press or a second tab never makes a second subscription")
  {
    const p = buildPlanCheckoutParams({ creatorId: CREATOR, customerId: "cus_A", planId: "growth", priceId: GROW_PRICE, currency: "eur", successUrl: "s", cancelUrl: "c" })
    const now = 1_765_000_000_000
    const k1 = stripeIdempotencyKey("plan-checkout", planCheckoutIdentity(CREATOR, "growth", "eur"), p, { windowMs: 600_000, now })
    const k2 = stripeIdempotencyKey("plan-checkout", planCheckoutIdentity(CREATOR, "growth", "eur"), { ...p }, { windowMs: 600_000, now: now + 1_000 })
    const kGbp = stripeIdempotencyKey("plan-checkout", planCheckoutIdentity(CREATOR, "growth", "gbp"), { ...p, currency: "gbp" }, { windowMs: 600_000, now })
    check("the same creator, plan and currency within the slot: the same key (Stripe returns the same Checkout)", k1 === k2 && k1.includes(CREATOR) && k1.includes(":growth:eur:"))
    check("  another currency is another key", k1 !== kGbp)
    /* A Stripe that honours the key. */
    let made = 0
    const sessions = new Map<string, { id: string }>()
    const fake = { create: async (_: unknown, o: { idempotencyKey: string }) => sessions.get(o.idempotencyKey) ?? (sessions.set(o.idempotencyKey, { id: `cs_test_${++made}` }), sessions.get(o.idempotencyKey)!) }
    const [a, b] = await Promise.all([fake.create(p, { idempotencyKey: k1 }), fake.create(p, { idempotencyKey: k2 })])
    check("two presses at once: one Checkout", a.id === b.id && made === 1)
    const subs = (s: string[]) => ({ ok: true as const, customers: ["cus_A"], subscriptions: s.map((status) => sub({ status })) })
    check("already paying (active, trialing, past_due) is refused before Checkout; Stripe down with a stored paying row is 'unknown'", alreadyPayingVerdict(null, subs(["active"])) === "paying" && alreadyPayingVerdict(null, subs(["past_due"])) === "paying" && alreadyPayingVerdict({ stripe_subscription_id: "sub_A", status: "active" }, { ok: false, reason: "timeout", message: "x" }) === "unknown" && alreadyPayingVerdict(null, subs(["canceled", "incomplete_expired"])) === "clear")
    const route = code("app/api/billing/subscription/create/route.ts")
    check("the route checks before creating, keys the create, then expires every other open plan Checkout of the customer",
      route.indexOf("alreadyPayingVerdict(") < route.indexOf("stripe.checkout.sessions.create") &&
        /stripeIdempotencyKey\("plan-checkout", planCheckoutIdentity\(creator\.id, planId, currency, interval\), sessionParams, \{ windowMs: PLAN_CHECKOUT_WINDOW_MS \}\)/.test(route) &&
        /stripe\.checkout\.sessions\.list\(\{ customer: stripeCustomerId, status: "open"/.test(route) &&
        /other\.id !== checkoutSession\.id && other\.mode === "subscription" && other\.metadata\?\.creator_id === creator\.id/.test(route) &&
        /stripe\.checkout\.sessions\.expire\(other\.id\)/.test(route))
    check("one subscriptions row per creator (the table's unique creator_id is the upsert's conflict key)", /onConflict: "creator_id"/.test(code("lib/billing/subscription-sync.ts")) && /CONSTRAINT unique_creator_subscription UNIQUE \(creator_id\)/.test(read("supabase/migrations/20260209_subscription_billing_system.sql")))
    /* Two paying subscriptions anyway: the newest active one is the plan, and the duplicate is logged for a refund. */
    const logs: string[] = []
    const state = { creators: [{ id: CREATOR, stripe_customer_id: "cus_A", subscription_plan_id: "free", subscription_status: "active" }], subscriptions: [] as Record<string, unknown>[] }
    const { db } = memoryDb(state)
    await syncFromSubscriptionEvent({ db: db as SyncDeps["db"], listSubscriptions: async () => [sub({ id: "sub_1", created: 1 }), sub({ id: "sub_2", created: 2 })], log: (m) => logs.push(m) }, sub({ id: "sub_2" }))
    check("  if two ever pay, the sync says so (never guesses which to cancel)", logs.some((l) => /more than one paying subscription/.test(l)) && state.creators[0].subscription_plan_id === "growth")
  }

  console.log("\n5. The success page grants nothing; the server reconciles")
  {
    const { successUrl, cancelUrl } = checkoutReturnUrls("https://storelib.com/app/settings?tab=billing&success=1&session_id=cs_test_forged", "https://evil.example/x", "https://storelib.com")
    check("success_url carries Stripe's {CHECKOUT_SESSION_ID}, never a forged id or a success flag", successUrl.endsWith(`session_id=${CHECKOUT_SESSION_PLACEHOLDER}`) && !successUrl.includes("cs_test_forged") && !/[?&]success=/.test(successUrl) && successUrl.includes("checkout=success"))
    check("a foreign cancel address becomes the plans page", cancelUrl === "https://storelib.com/app/settings/billing/upgrade?checkout=canceled")
    const defaults = checkoutReturnUrls(undefined, undefined, "https://storelib.com")
    check("defaults: the Billing tab with the session id, the plans page on cancel", defaults.successUrl === `https://storelib.com/app/settings?tab=billing&checkout=success&session_id=${CHECKOUT_SESSION_PLACEHOLDER}`)
    check("only a real-looking Checkout id is looked up", isCheckoutSessionId("cs_test_a1B2c3D4e5F6") && !isCheckoutSessionId("cs_test_x") && !isCheckoutSessionId("sub_123") && !isCheckoutSessionId("cs_live_abc/../../x"))
    const own = { id: CREATOR, customerIds: ["cus_A", null] }
    const session = { id: "cs_test_aaaaaaaaaaaa", mode: "subscription", status: "complete", customer: "cus_A", metadata: { creator_id: CREATOR, plan_id: "growth" } }
    check("the session must be this store's: its metadata and its customer", checkoutSessionBelongsTo(session, own) && !checkoutSessionBelongsTo({ ...session, customer: "cus_B" }, own) && !checkoutSessionBelongsTo({ ...session, metadata: { creator_id: OTHER } }, own) && !checkoutSessionBelongsTo({ ...session, mode: "payment" }, own) && !checkoutSessionBelongsTo({ ...session, customer: null }, own))
    check("states: complete + active is active; incomplete is processing; open, expired, failed say nothing was granted",
      checkoutReturnState(session, "active") === "active" && checkoutReturnState(session, "incomplete") === "processing" && checkoutReturnState(session, null) === "processing" && checkoutReturnState({ ...session, status: "open" }, null) === "open" && checkoutReturnState({ ...session, status: "expired" }, null) === "expired" && checkoutReturnState(session, "incomplete_expired") === "failed")
    const status = code("app/api/billing/checkout/status/route.ts")
    check("the status route: signed in, the session retrieved with the server key, ownership checked, then the sync writes the plan",
      /moneyCaller\("billing", "view"\)/.test(status) && /stripe\.checkout\.sessions\.retrieve\(sessionId/.test(status) && status.indexOf("checkoutSessionBelongsTo(") < status.indexOf("syncCreatorPlanById(") && /status: 404/.test(status) && !/customer_email/.test(status))
    const tab = code("components/app/billing/billing-page-client.tsx")
    check("the Billing tab no longer says 'You are on Grow now' because of ?success=1", !/You are on Grow now/.test(tab) && /\/api\/billing\/checkout\/status\?session_id=/.test(tab))
    check("  a 'processing' answer is asked once more, then a Check again button: no polling loop", !/setInterval\(/.test(tab) && /state === "processing" && retryOnce/.test(tab))
    const redirectPage = code("app/(storelib)/app/settings/billing/page.tsx")
    check("the old /app/settings/billing address keeps the session id on its way to the tab", /"session_id"/.test(redirectPage) && /redirect\(`\/app\/settings\?\$\{out\.toString\(\)\}`\)/.test(redirectPage))
  }

  console.log("\n6. Webhooks: platform only, duplicates and late events never move a plan back")
  {
    check("a connected account's subscription, invoice or checkout event is ignored", ignoreForPlanBilling({ type: "customer.subscription.updated", account: "acct_1" }) && ignoreForPlanBilling({ type: "invoice.paid", account: "acct_1" }) && ignoreForPlanBilling({ type: "checkout.session.completed", account: "acct_1" }) && !ignoreForPlanBilling({ type: "invoice.paid", account: null }) && !ignoreForPlanBilling({ type: "charge.dispute.created", account: "acct_1" }))
    check("a plan checkout is told from a product, membership or community one", isPlanCheckoutSession({ mode: "subscription", metadata: { creator_id: CREATOR, plan_id: "growth" } }) && isPlanCheckoutSession({ mode: "subscription", metadata: { creator_id: CREATOR, plan_id: "pro", kind: "storelib_plan" } }) && !isPlanCheckoutSession({ mode: "subscription", metadata: { creator_id: CREATOR, plan_id: "growth", kind: "membership" } }) && !isPlanCheckoutSession({ mode: "payment", metadata: { creator_id: CREATOR, plan_id: "growth" } }) && !isPlanCheckoutSession({ mode: "subscription", metadata: { creator_id: CREATOR, plan_id: "growth", product_id: "p" } }))
    check("the Dashboard event list is the ten plan events", PLAN_WEBHOOK_DASHBOARD_EVENTS.length === 10 && PLAN_WEBHOOK_DASHBOARD_EVENTS.includes("invoice.payment_action_required") && PLAN_WEBHOOK_DASHBOARD_EVENTS.includes("checkout.session.async_payment_failed"))
    const hook = code("app/api/stripe/webhook/route.ts")
    check("the webhook ignores a connected account's plan-shaped events before the subscription and invoice handlers", hook.indexOf("if (ignoreForPlanBilling(event)) {") > 0 && hook.lastIndexOf("if (ignoreForPlanBilling(event)) {") < hook.indexOf('event.type === "customer.subscription.created" ||'))
    check("  it verifies the raw body with the platform secret and claims each event id once", /const body = await request\.text\(\)/.test(hook) && /platform: process\.env\.STRIPE_WEBHOOK_SECRET/.test(hook) && /claimStripeEvent\(supabaseAdmin, \{ id: event\.id/.test(hook))
    check("  a paid plan checkout and a paid invoice sync the plan on the creator's own customer", /syncCreatorPlanById\(creatorId, \{ db: supabaseAdmin, extraCustomers: \[customer\], requireCustomer: customer \}\)/.test(hook) && /syncCreatorPlanById\(subscription\.creator_id, \{ db: supabaseAdmin, extraCustomers: \[invoiceCustomer\], requireCustomer: invoiceCustomer \}\)/.test(hook) && /event\.type === "invoice\.payment_action_required"/.test(hook))

    /* Late and repeated events: the sync lists Stripe now and writes that. */
    const state = {
      creators: [{ id: CREATOR, stripe_customer_id: "cus_A", subscription_plan_id: "growth", subscription_status: "active" }],
      subscriptions: [{ creator_id: CREATOR, stripe_subscription_id: "sub_A", stripe_customer_id: "cus_A", plan_id: "growth", status: "active", cancel_at_period_end: false }],
    }
    const { db, writes } = memoryDb(state)
    let now: StripeSubLike[] = [sub({ status: "active", price: PRO_PRICE, metadata: { creator_id: CREATOR, plan_id: "pro" } })]
    const deps: SyncDeps = { db: db as SyncDeps["db"], listSubscriptions: async () => now }
    /* An old "updated" (still Grow) delivered after the upgrade to Pro, twice. */
    const stale = sub({ status: "active", price: GROW_PRICE })
    const r1 = await syncFromSubscriptionEvent(deps, stale)
    const before = writes.filter((w) => w.startsWith("creators")).length
    const r2 = await syncFromSubscriptionEvent(deps, stale)
    check("an older event for Grow after Stripe moved to Pro: Pro is written, from Stripe now", r1?.plan.planId === "pro" && state.creators[0].subscription_plan_id === "pro")
    check("  the same event again writes nothing to creators", r2?.plan.creatorUpdate === null && writes.filter((w) => w.startsWith("creators")).length === before)
    check("  the row records the subscription's currency and price (part 479)", (state.subscriptions[0] as Record<string, unknown>).currency === "eur" && (state.subscriptions[0] as Record<string, unknown>).stripe_price_id === PRO_PRICE)
    /* A late "past_due" from a failed attempt that a retry paid. */
    const late = await syncFromSubscriptionEvent(deps, { id: "sub_A", status: "past_due", customer: "cus_A", metadata: {} })
    check("a late failed-payment event for an attempt that was paid: still active", late?.plan.status === "active" && state.creators[0].subscription_status === "active")
    /* Before part 479 runs: the row is written without the new columns. */
    const s2 = { creators: [{ id: CREATOR, stripe_customer_id: "cus_A", subscription_plan_id: "free", subscription_status: "active" }], subscriptions: [] as Record<string, unknown>[] }
    const m2 = memoryDb(s2, { missingColumns: ["currency"] })
    await syncFromSubscriptionEvent({ db: m2.db as SyncDeps["db"], listSubscriptions: async () => [sub()] }, sub())
    check("before part 479: the row is written without currency and price, the plan still Grow", s2.creators[0].subscription_plan_id === "growth" && s2.subscriptions.length === 1 && !("currency" in s2.subscriptions[0]) && isMissingColumnError({ code: "42703" }) && !isMissingColumnError({ code: "23505", message: "duplicate" }))
    now = []
  }

  console.log("\n7. A customer that is not the creator's is refused")
  {
    const state = {
      creators: [{ id: CREATOR, stripe_customer_id: "cus_A", subscription_plan_id: "free", subscription_status: "active" }],
      subscriptions: [] as Record<string, unknown>[],
    }
    const { db, writes } = memoryDb(state)
    /* A subscription on someone else's customer whose metadata names this creator. */
    const foreign = sub({ id: "sub_X", customer: "cus_B" })
    const found = await resolveCreatorForSubscription(db as SyncDeps["db"], foreign)
    const synced = await syncFromSubscriptionEvent({ db: db as SyncDeps["db"], listSubscriptions: async (c) => (c === "cus_B" ? [foreign] : []) }, foreign)
    check("metadata naming a creator on another customer: not theirs, nothing written", found === null && synced === null && writes.length === 0 && state.creators[0].subscription_plan_id === "free")
    check("customerMatchesCreator: their stored or row customer; with none stored, any; an unknown customer does not decide",
      customerMatchesCreator({ stripe_customer_id: "cus_A", row: null }, "cus_A") && !customerMatchesCreator({ stripe_customer_id: "cus_A", row: null }, "cus_B") && customerMatchesCreator({ stripe_customer_id: "cus_A", row: { stripe_customer_id: "cus_C" } as never }, "cus_C") && customerMatchesCreator({ stripe_customer_id: null, row: null }, "cus_Z") && customerMatchesCreator({ stripe_customer_id: "cus_A", row: null }, null))
    const own = sub({ id: "sub_Y", customer: "cus_A" })
    const ok = await syncFromSubscriptionEvent({ db: db as SyncDeps["db"], listSubscriptions: async (c) => (c === "cus_A" ? [own] : []) }, own)
    check("  on their own customer it syncs", ok?.plan.planId === "growth" && state.creators[0].subscription_plan_id === "growth")
    const server = code("lib/billing/subscription-sync-server.ts")
    check("syncCreatorPlanById refuses a requireCustomer that is not the creator's", /if \(opts\.requireCustomer !== undefined && !customerMatchesCreator\(creator, opts\.requireCustomer\)\)/.test(server))
  }

  console.log("\n8. Grow -> Pro: charged now, held until paid (pending_if_incomplete)")
  {
    const calls: Record<string, unknown>[] = []
    const held = await startPlanUpgrade(
      { update: async (_id, params) => (calls.push(params), { id: "sub_A", status: "active", pending_update: { expires_at: 1 }, items: { data: [{ price: { id: GROW_PRICE } }] }, latest_invoice: { confirmation_secret: { client_secret: "pi_secret_1" } } }) },
      { subscriptionId: "sub_A", itemId: "si_1", priceId: PRO_PRICE },
    )
    check("the upgrade asks Stripe for always_invoice and pending_if_incomplete on the same subscription item", calls[0]?.payment_behavior === "pending_if_incomplete" && calls[0]?.proration_behavior === UPGRADE_PRORATION && UPGRADE_PRORATION === "always_invoice" && JSON.stringify(calls[0]?.items) === JSON.stringify([{ id: "si_1", price: PRO_PRICE }]))
    check("  a payment the bank must confirm: needs_action with the secret, and the subscription is still Grow", held.kind === "needs_action" && !upgradeLanded({ items: { data: [{ price: { id: GROW_PRICE } }] }, pending_update: { expires_at: 1 } }, PRO_PRICE))
    const declined = await startPlanUpgrade({ update: async () => { throw Object.assign(new Error("Your card was declined."), { type: "StripeCardError", code: "card_declined" }) } }, { subscriptionId: "sub_A", itemId: "si_1", priceId: PRO_PRICE })
    check("  a declined card: nothing changed", declined.kind === "declined")
    const paid = await startPlanUpgrade({ update: async () => ({ id: "sub_A", status: "active", items: { data: [{ price: { id: PRO_PRICE } }] } }) }, { subscriptionId: "sub_A", itemId: "si_1", priceId: PRO_PRICE })
    check("  paid at once: landed", paid.kind === "paid")
    check("the plan read from a held upgrade is still Grow (the price, not the pending change)", effectivePlanForStatus("growth", "active") === "growth" && resolveSubscriptionView({ planId: "growth", status: "active", row: null }, { ok: true, customers: ["cus_A"], subscriptions: [sub({ pending_update: { expires_at: 1 } } as never)] }).planId === "growth")
    check("direction", planChangeDirection("growth", "pro") === "upgrade" && planChangeDirection("pro", "growth") === "downgrade" && planChangeDirection("pro", "pro") === "same")
    const upgradeClient = code("components/app/billing/upgrade-page-client.tsx")
    check("the plans page no longer reports success for a held upgrade: it confirms with Stripe.js, then finishes", /if \(result\.needsAction\?\.clientSecret\) \{[\s\S]*?confirmCardPayment\(result\.needsAction\.clientSecret\)[\s\S]*?finish: true/.test(upgradeClient))
  }

  console.log("\n9. Pro -> Grow: scheduled for the period end, in the subscription's currency")
  {
    const phases = downgradeSchedulePhases({ currentPriceId: PRO_PRICE, targetPriceId: GROW_PRICE, phaseStart: 100, phaseEnd: 200, currency: "gbp" })
    check("phase one: Pro until the period ends; phase two: Grow from then; no proration; both in GBP",
      phases.length === 2 && phases[0].items[0].price === PRO_PRICE && phases[0].end_date === 200 && phases[1].items[0].price === GROW_PRICE && phases[1].start_date === 200 && phases.every((p) => p.currency === "gbp" && p.proration_behavior === "none"))
    check("the subscription's currency is its own, else its price's", subscriptionCurrency({ currency: "EUR" }) === "eur" && subscriptionCurrency({ items: { data: [{ price: { currency: "gbp" } }] } }) === "gbp" && subscriptionCurrency(null) === null)
    const good = checkPlanPrice("growth", multiPrice(1990) as never)
    const c1 = planChangeCurrency("eur", good)
    check("a euro subscription moves to the new price in euro", c1.ok && c1.currency === "eur" && planMonthlyAmountIn("growth", "eur") === 1990)
    const c2 = planChangeCurrency("jpy", good)
    const c2e = (c2 as { error?: string }).error ?? ""
    check("  a subscription in another currency is refused cleanly, nothing changed", !c2.ok && (c2 as { code?: string }).code === "currency_not_supported" && /JPY/.test(c2e) && /Nothing was changed/.test(c2e))
    const change = code("app/api/billing/subscription/change/route.ts")
    check("the change route checks the currency before any change and uses it for the schedule and the amounts",
      change.indexOf("planChangeCurrency(") < change.indexOf("startPlanUpgrade(") && change.indexOf("planChangeCurrency(") < change.indexOf("subscriptionSchedules.create(") && /downgradeSchedulePhases\(\{ currentPriceId: subItem\.price\.id, targetPriceId: stripePriceId, phaseStart, phaseEnd, currency \}\)/.test(change) && !/stripe\.prices\.retrieve\(stripePriceId\)\)\.unit_amount/.test(change))
    check("  the pending plan is recorded, Pro kept until then", /pending_plan_id: newPlanId/.test(change) && /end_behavior: "release"/.test(change))
  }

  console.log("\n10. Cancel at period end, and resume")
  {
    const cancel = code("app/api/billing/subscription/cancel/route.ts")
    const resume = code("app/api/billing/subscription/resume/route.ts")
    check("cancel sets cancel_at_period_end on the stored subscription (after releasing a scheduled downgrade)", /cancel_at_period_end: true/.test(cancel) && cancel.indexOf("subscriptionSchedules.release") < cancel.indexOf("cancel_at_period_end: true"))
    check("resume clears it", /cancel_at_period_end: false/.test(resume))
    const ending = resolveSubscriptionView({ planId: "growth", status: "active", row: null }, { ok: true, customers: ["cus_A"], subscriptions: [sub({ cancel_at_period_end: true })] })
    check("cancelled at period end: the plan stays until then", ending.planId === "growth" && ending.subscription?.cancel_at_period_end === true && ending.subscription?.currency === "eur")
  }

  console.log("\n11. past_due is the grace; the end is Free")
  {
    check("one mapping: active, trialing and past_due keep the plan; incomplete, canceled, unpaid, incomplete_expired are Free",
      ["active", "trialing", "past_due"].every((s) => effectivePlanForStatus("pro", s) === "pro") && ["incomplete", "canceled", "unpaid", "incomplete_expired", "paused"].every((s) => effectivePlanForStatus("pro", s) === "free"))
    check("  plan-config's effectivePlanId is the same rule", effectivePlanId("grow", "past_due") === "growth" && effectivePlanId("grow", "unpaid") === "free" && ENTITLED_STATUSES.has("past_due") && !ENTITLED_STATUSES.has("incomplete"))
    check("  inPaymentGrace says when to ask for a new card", inPaymentGrace("past_due") && !inPaymentGrace("active"))
    const stubDb = (row: { subscription_plan_id: string; subscription_status: string }) => {
      const chain: Record<string, unknown> = { select: () => chain, eq: () => chain, single: async () => ({ data: row, error: null }), maybeSingle: async () => ({ data: null, error: null }) }
      return { from: () => chain } as never
    }
    const quiet = console.log
    console.log = () => {}
    const graceFee = await calculatePlatformFee(10_000, CREATOR, stubDb({ subscription_plan_id: "growth", subscription_status: "past_due" }), "usd", codeDefaultFeeConfig())
    const endedFee = await calculatePlatformFee(10_000, CREATOR, stubDb({ subscription_plan_id: "growth", subscription_status: "unpaid" }), "usd", codeDefaultFeeConfig())
    console.log = quiet
    check("the fee during the grace is the plan's (Grow 1.5%), after it Free's 3%", graceFee.storelibFeeCents === 150 && endedFee.storelibFeeCents === 300, { grace: graceFee.storelibFeeCents, ended: endedFee.storelibFeeCents })
    const plans = read("lib/sites/plan-server.ts")
    check("the sites reader uses the same rule", /ENTITLING_STATUSES as readonly string\[\]\)\.includes\(status\)/.test(plans))
  }

  console.log("\n12. Expiry: Stripe says nothing is paying, the plan is Free")
  {
    const state = {
      creators: [{ id: CREATOR, stripe_customer_id: "cus_A", subscription_plan_id: "pro", subscription_status: "past_due" }],
      subscriptions: [{ creator_id: CREATOR, stripe_subscription_id: "sub_A", stripe_customer_id: "cus_A", plan_id: "pro", status: "past_due", cancel_at_period_end: false }],
    }
    const { db } = memoryDb(state)
    const gone = sub({ status: "canceled", price: PRO_PRICE, ended_at: 1_762_600_000 })
    const r = await syncFromSubscriptionEvent({ db: db as SyncDeps["db"], listSubscriptions: async () => [gone] }, gone)
    check("customer.subscription.deleted after the retries: Free, the row kept as canceled", r?.plan.outcome === "free" && state.creators[0].subscription_plan_id === "free" && state.subscriptions[0].status === "canceled")
    const unpaid = { creators: [{ id: CREATOR, stripe_customer_id: "cus_A", subscription_plan_id: "growth", subscription_status: "past_due" }], subscriptions: [] as Record<string, unknown>[] }
    const m = memoryDb(unpaid)
    await syncFromSubscriptionEvent({ db: m.db as SyncDeps["db"], listSubscriptions: async () => [sub({ status: "unpaid" })] }, sub({ status: "unpaid" }))
    check("  unpaid (Stripe gave up, kept open): Free too", unpaid.creators[0].subscription_plan_id === "free")
    const failing = { creators: [{ id: CREATOR, stripe_customer_id: "cus_A", subscription_plan_id: "growth", subscription_status: "active" }], subscriptions: [] as Record<string, unknown>[] }
    const m3 = memoryDb(failing)
    let threw = false
    try {
      await syncFromSubscriptionEvent({ db: m3.db as SyncDeps["db"], listSubscriptions: async () => { throw new Error("timeout") } }, sub())
    } catch {
      threw = true
    }
    check("  Stripe not answering is never Free: it throws (the webhook answers 500, Stripe retries)", threw && failing.creators[0].subscription_plan_id === "growth")
  }

  console.log("\n13. Reconciliation and the admin's price health")
  {
    const overview = code("app/api/billing/overview/route.ts")
    check("the Billing tab reconciles a drifted plan after answering, at most every ten minutes", /if \(overview\.drift\) after\(\(\) => reconcileDriftedCreator\(who\.creatorId\)\)/.test(overview) && /RECONCILE_EVERY_MS = 10 \* 60_000/.test(code("lib/billing/subscription-sync-server.ts")))
    const admin = code("app/api/admin/payments/plan-prices/route.ts")
    check("the admin price health is admin only, read only, and returns no key or secret", /await requireAdmin\(\)/.test(admin) && !/process\.env\.STRIPE_SECRET_KEY/.test(admin) && !/prices\.update|prices\.create/.test(admin))
    const sync = code("app/api/admin/payments/plan-sync/route.ts")
    check("the admin sync is admin only, with a dry run, and audited", /await requireAdmin\(\)/.test(sync) && /dryRun/.test(sync) && /recordAdminAction\(/.test(sync))
    const lines = priceHealthLines(checkPlanPrice("pro", multiPrice(9990, { currency_options: { usd: { unit_amount: 9990 }, eur: { unit_amount: 9900 } } }) as never), { requireLivemode: true })
    check("price health: one line per check, the wrong EUR amount and the missing GBP fail", lines.find((l) => l.name === "EUR amount")?.ok === false && lines.find((l) => l.name === "GBP amount")?.ok === false && lines.find((l) => l.name === "USD amount")?.ok === true && lines.find((l) => l.name === "Active")?.ok === true)
    const unread = priceHealthLines({ ok: false, problems: [{ problem: "missing" }] }, { requireLivemode: true })
    check("  a price that could not be read is one failing line", unread.length === 1 && unread[0].ok === false)
  }

  console.log("\n14. Users never write their own plan, status or fee rows")
  {
    const p63 = read("supabase/sql/run-now/63_private_columns.sql")
    check("creators' plan, status and Stripe columns are kept server side by a trigger (part 63)", /storelib_keep_server_columns\('user_id', 'stripe_account_id', 'stripe_customer_id', 'stripe_subscription_id'[^)]*'subscription_plan_id', 'subscription_status', 'pending_plan_id'/.test(p63))
    check("subscriptions and invoices are server only (part 62)", /ARRAY\['orders','entitlements','refunds','seller_ledger','ledger_events','payouts','subscriptions','invoices'\]/.test(read("supabase/sql/run-now/62_money_rows_server_only.sql")))
    const p480 = read("supabase/sql/run-now/480_w19_billing_rows_server_only.sql")
    check("part 480 closes payment_methods, subscription_plans, fee versions, overrides, the storage list and webhook events", /ARRAY\['payment_methods','subscription_plans','storelib_fee_rule_versions','creator_plan_overrides','storage_grandfather','stripe_webhook_events'\]/.test(p480) && /REVOKE INSERT, UPDATE, DELETE, TRUNCATE/.test(p480))
    const p479 = read("supabase/sql/run-now/479_w19_subscription_currency.sql")
    check("part 479 is additive and safe to run again", /ADD COLUMN IF NOT EXISTS currency text/.test(p479) && /ADD COLUMN IF NOT EXISTS stripe_price_id text/.test(p479) && !/DROP |DELETE FROM|TRUNCATE/i.test(p479))
    check("every line of both parts is one whole statement (the README's rule)", [p479, p480].every((p) => p.trim().split("\n").every((l) => l.startsWith("/*") || l.trim().endsWith(";"))))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

function route_has(src: string, first: string, then: string): boolean {
  return src.indexOf(first) > 0 && src.indexOf(first) < src.indexOf(then)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
