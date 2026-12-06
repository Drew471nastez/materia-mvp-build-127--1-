import { moneyCaller } from "@/lib/team/money"
import { NextResponse } from "next/server"
import { stripe } from "@/lib/stripe"
import { createAdminClient } from "@/lib/supabase/admin"
import { readSubscriptionRow } from "@/lib/billing/subscription-reader"
import { checkoutReturnState, checkoutSessionBelongsTo, isCheckoutSessionId, type CheckoutSessionLike } from "@/lib/billing/checkout-session"
import { syncCreatorPlanById } from "@/lib/billing/subscription-sync-server"
import { planDisplayName } from "@/lib/billing/plans"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/billing/checkout/status?session_id=cs_...
 *
 * The page a creator lands on after Stripe Checkout asks here what happened.
 * The address they came back on proves nothing: the session is retrieved with
 * the server key, must be this store's plan checkout (its metadata and its
 * customer are the store's own, lib/billing/checkout-session
 * checkoutSessionBelongsTo), and the plan is then synced from what Stripe
 * says now (lib/billing/subscription-sync), the same write the webhook
 * makes, so the plan is on even when the webhook is late. Answers:
 *
 *   active      paid, the plan is on
 *   processing  the first payment is still being confirmed: the page shows a
 *               short "processing" state and the creator can check again
 *   open        Checkout was left without paying
 *   expired     the Checkout page expired; nothing was charged
 *   failed      the payment failed; nothing changed
 */
export async function GET(request: Request) {
  try {
    /* The owner, or a team member who may see the store's billing (round 42, lib/team/money): the store's own plan and Stripe customer, never the member's. */
    const who = await moneyCaller("billing", "view")
    if (!who.ok) return who.response

    const sessionId = new URL(request.url).searchParams.get("session_id")
    if (!isCheckoutSessionId(sessionId)) {
      return NextResponse.json({ error: "Missing session_id" }, { status: 400 })
    }

    const db = createAdminClient()
    const { data: creator, error } = await db.from("creators").select("id, stripe_customer_id").eq("id", who.creatorId).maybeSingle()
    if (error) throw new Error(`creators read failed: ${error.message}`)
    if (!creator) return NextResponse.json({ error: "Creator not found" }, { status: 404 })
    const row = await readSubscriptionRow(db, creator.id)

    const session = (await stripe.checkout.sessions.retrieve(sessionId, { expand: ["subscription"] })) as unknown as CheckoutSessionLike
    /* Not this store's checkout: answered as if there were none, so nothing about another store's session is told. */
    if (!checkoutSessionBelongsTo(session, { id: creator.id, customerIds: [creator.stripe_customer_id, row?.stripe_customer_id] })) {
      return NextResponse.json({ error: "Checkout not found" }, { status: 404 })
    }

    const sub = session.subscription && typeof session.subscription === "object" ? session.subscription : null
    let state = checkoutReturnState(session, sub?.status ?? null)
    let planId: string | null = null
    if (session.status === "complete") {
      /* Server side reconciliation: the plan Stripe says, written as the webhook would. A failure leaves it to the webhook. */
      const customer = typeof session.customer === "string" ? session.customer : session.customer?.id ?? null
      const synced = await syncCreatorPlanById(creator.id, { db, extraCustomers: [customer] }).catch((e: unknown) => {
        console.warn("[billing/checkout/status] plan not synced yet:", e instanceof Error ? e.message : e)
        return null
      })
      if (synced?.outcome === "paid" && (synced.status === "active" || synced.status === "trialing")) {
        planId = synced.planId
        state = "active"
      } else if (state === "active") {
        /* Stripe says active but the plan could not be written yet: processing for the page; the webhook writes it. */
        state = "processing"
      }
    }

    return NextResponse.json(
      {
        state,
        status: session.status ?? null,
        payment_status: session.payment_status ?? null,
        planId,
        planName: planId ? planDisplayName(planId) : null,
        currency: typeof session.currency === "string" ? session.currency.toLowerCase() : null,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    )
  } catch (error: unknown) {
    console.error("Error in GET /api/billing/checkout/status:", error instanceof Error ? error.message : error)
    return NextResponse.json({ error: "We couldn't check your checkout just now. Try again in a moment." }, { status: 503 })
  }
}
