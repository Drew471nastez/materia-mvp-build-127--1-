import type Stripe from "stripe"
import { moneyCaller } from "@/lib/team/money"
import { recordTeamAction } from "@/lib/team/areas"
import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { stripe, getOrCreateStripeCustomer } from "@/lib/stripe"
import { logStripeRefusal, stripeRefusal } from "@/lib/stripe/refusal"
import { stripeIdempotencyKey } from "@/lib/stripe/resilience"
import { readSubscriptionRow, subscriptionReader } from "@/lib/billing/subscription-reader"
import { alreadyPayingVerdict } from "@/lib/billing/subscription-state"
import { billingPlatformOrigin } from "@/lib/billing/return-url"
import { planPriceIdFor } from "@/lib/billing/plan-price-ensure"
import { PLAN_PRICE_NOT_READY, planPriceCheck, planPriceMatchesShown } from "@/lib/billing/price-guard"
import { buildPlanCheckoutParams, checkoutReturnUrls, PLAN_CHECKOUT_WINDOW_MS, PLAN_CURRENCY_LIST, planCheckoutIdentity, priceAllowsCurrency, readPlanCheckoutBody } from "@/lib/billing/checkout-session"
import { requestPlanCurrency } from "@/lib/billing/currency-server"

/* The plan's price for the interval asked: monthly, or yearly only while it is sold. Grow 19 and Pro 99 are found or made in Stripe (lib/billing/plan-price-ensure). */
function getStripePriceId(planId: string, interval: "month" | "year"): Promise<string | null> {
  return planPriceIdFor(stripe as never, planId, interval)
}

export async function POST(request: Request) {
  try {
    /*
      ONLY THE PLAN, THE CURRENCY AND A RETURN PAGE ARE READ (lib/billing/checkout-session readPlanCheckoutBody).
      A price id, an amount, a customer or a subscription in the body is ignored: the price is the plan's from
      server config, the customer is the store's own.
    */
    const asked = readPlanCheckoutBody(await request.json().catch(() => null))
    if (!asked.ok) {
      return NextResponse.json({ error: asked.error, code: asked.code }, { status: 400 })
    }
    /* Either spelling of Grow ("grow" or the stored "growth", lib/billing/plan-config); what is written to Stripe and rows is the stored id. */
    const planId = asked.planId
    const interval = asked.interval

    // Get current user
    /* The owner, or a team member who may change the store's billing (round 42, lib/team/money): the store's own plan and Stripe customer, never the member's. */
    const who = await moneyCaller("billing", "manage")
    if (!who.ok) return who.response

    /* The currency it is sold in: the one asked for (usd, eur or gbp only), else the visitor's remembered choice, country or language, else USD (lib/billing/currency). */
    const { currency } = await requestPlanCurrency(asked.currency)

    // Get creator record
    const { data: creator, error: creatorError } = await createAdminClient()
      .from("creators")
      .select("id, stripe_customer_id, subscription_plan_id, slug, username")
      .eq("id", who.creatorId)
      .single()

    if (creatorError || !creator) {
      return NextResponse.json({ error: "Creator not found" }, { status: 404 })
    }

    /*
      NEVER A SECOND SUBSCRIPTION. A creator already paying changes plan
      (/api/billing/subscription/change); a checkout here would bill them
      twice. The upgrade screens only offer this to someone not paying, but a
      screen drawn while Stripe was down, a second tab or a double tap can
      still send it. Stripe is asked fresh; when it cannot be asked and the
      stored row says they pay, nothing is started.
    */
    const storedRow = await readSubscriptionRow(createAdminClient(), creator.id)
    const customers = [creator.stripe_customer_id, storedRow?.stripe_customer_id]
    const hasCustomer = customers.some((c) => typeof c === "string" && c.startsWith("cus_"))
    const verdict = alreadyPayingVerdict(storedRow, hasCustomer ? await subscriptionReader.read(customers, { fresh: true }) : null)
    if (verdict === "paying") {
      return NextResponse.json({ error: "You already have a paid plan. Change it from Billing.", code: "already_subscribed" }, { status: 409 })
    }
    if (verdict === "unknown") {
      return NextResponse.json({ error: "We couldn't check your current plan with Stripe. Nothing was charged. Try again in a minute.", code: "billing_unavailable" }, { status: 503 })
    }

    const stripePriceId = await getStripePriceId(planId, interval)
    if (!stripePriceId) {
      return NextResponse.json(
        { error: "This plan can't be bought right now. Nothing was charged. Try again in a minute.", code: "price_not_ready" },
        { status: 503 }
      )
    }

    /* Grow and Pro are sold at the price every card shows, in USD, EUR and GBP (lib/billing/price-guard, wave 19): while the Stripe price charges anything else, nothing is started. */
    if (!(await planPriceMatchesShown(stripe, planId, stripePriceId, interval))) {
      return NextResponse.json({ error: PLAN_PRICE_NOT_READY, code: "price_not_ready" }, { status: 503 })
    }
    /* And in this currency: the price must carry it as a currency option at the shown amount (the same cached read, no second Stripe call). */
    if (!priceAllowsCurrency(await planPriceCheck(stripe, planId, stripePriceId, interval), currency)) {
      return NextResponse.json({ error: `This plan can't be bought in ${currency.toUpperCase()} right now. Choose one of ${PLAN_CURRENCY_LIST}. Nothing was charged.`, code: "unsupported_currency" }, { status: 409 })
    }

    // Validate or create Stripe customer (handles test→live key migration)
    const stripeCustomerId = await getOrCreateStripeCustomer({
      creatorId: creator.id,
      existingCustomerId: creator.stripe_customer_id,
      email: who.ownerEmail ?? undefined,
      userId: who.ownerUserId,
      username: creator.username || creator.slug,
    })

    /* Where Stripe sends them after paying or backing out: a page the request names only when it is on Storelib (lib/billing/return-url), never an open redirect. The success page gets Stripe's session id and asks the server what happened; it never grants a plan itself. */
    const { successUrl, cancelUrl } = checkoutReturnUrls(asked.successUrl, asked.cancelUrl, billingPlatformOrigin())

    /* One price, from server config, in one currency, Adaptive Pricing off (lib/billing/checkout-session). */
    const sessionParams = buildPlanCheckoutParams({
      creatorId: creator.id,
      customerId: stripeCustomerId,
      planId,
      priceId: stripePriceId,
      currency,
      interval,
      successUrl,
      cancelUrl,
    }) as Stripe.Checkout.SessionCreateParams
    /* A double tap, or a retry of a request whose answer was lost, opens the same Checkout rather than a second one (10 minutes): the creator, the plan and the currency. */
    const checkoutSession = await stripe.checkout.sessions.create(sessionParams, {
      idempotencyKey: stripeIdempotencyKey("plan-checkout", planCheckoutIdentity(creator.id, planId, currency, interval), sessionParams, { windowMs: PLAN_CHECKOUT_WINDOW_MS }),
    })

    /*
      ONE OPEN PLAN CHECKOUT AT A TIME. Another plan's or another currency's Checkout left open in a second tab
      could still be paid and start a second subscription. Every other open plan checkout of this store's customer
      is expired now, so only the one just opened can be paid. Best effort: a failure here leaves them to expire.
    */
    try {
      const open = await stripe.checkout.sessions.list({ customer: stripeCustomerId, status: "open", limit: 20 })
      for (const other of open.data) {
        if (other.id !== checkoutSession.id && other.mode === "subscription" && other.metadata?.creator_id === creator.id) {
          await stripe.checkout.sessions.expire(other.id).catch(() => null)
        }
      }
    } catch (error) {
      console.warn("[billing/subscription/create] other open checkouts not expired:", (error as Error)?.message)
    }

    /* A team member's change to the owner's plan is on the record with their name (lib/team/areas). */
    await recordTeamAction(who, who.userId, "billing_manage", "billing_plan_changed", {})
    return NextResponse.json({
      checkoutUrl: checkoutSession.url,
      sessionId: checkoutSession.id,
      currency,
    })
  } catch (error: any) {
    const refusal = stripeRefusal(error)
    if (refusal) {
      logStripeRefusal("billing/subscription/create", refusal)
      return NextResponse.json({ error: refusal.error, code: refusal.code }, { status: refusal.status })
    }
    console.error("Error in POST /api/billing/subscription/create:", error)
    return NextResponse.json(
      { error: "Checkout could not be started. Nothing was charged. Try again." },
      { status: 500 }
    )
  }
}
