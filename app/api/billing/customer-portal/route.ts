import { moneyCaller } from "@/lib/team/money"
import { recordTeamAction } from "@/lib/team/areas"
import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { stripe, getOrCreateStripeCustomer } from "@/lib/stripe"
import { billingPlatformOrigin } from "@/lib/billing/return-url"

export async function POST() {
  try {

    // Get current user
    /* The owner, or a team member who may change the store's billing (round 42, lib/team/money): the store's own plan and Stripe customer, never the member's. */
    const who = await moneyCaller("billing", "manage")
    if (!who.ok) return who.response

    // Get creator record
    const { data: creator, error: creatorError } = await createAdminClient()
      .from("creators")
      .select("id, stripe_customer_id, slug, username")
      .eq("id", who.creatorId)
      .single()

    if (creatorError || !creator) {
      return NextResponse.json({ error: "Creator not found" }, { status: 404 })
    }

    // Validate or create Stripe customer (handles test→live key migration)
    const stripeCustomerId = await getOrCreateStripeCustomer({
      creatorId: creator.id,
      existingCustomerId: creator.stripe_customer_id,
      email: who.ownerEmail ?? undefined,
      userId: who.ownerUserId,
      username: creator.username || creator.slug,
    })

    /*
      THE PORTAL IS FOR THIS STORE'S OWN CUSTOMER ONLY (the one stored on the store, lib/billing/stripe-customer),
      never one the request names, and it returns to a fixed Storelib page (lib/billing/return-url
      billingPlatformOrigin), never an address from the request. What the portal allows (card, invoices, cancel
      at period end, no switching to other products) is its configuration in the Stripe Dashboard; this code
      never creates or edits that configuration.
    */
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: `${billingPlatformOrigin()}/app/settings?tab=billing`,
    })

    /* A team member's change to the owner's plan is on the record with their name (lib/team/areas). */
    await recordTeamAction(who, who.userId, "billing_manage", "billing_portal_opened", {})
    return NextResponse.json({
      url: portalSession.url,
    })
  } catch (error: any) {
    console.error("Error in POST /api/billing/customer-portal:", error)
    return NextResponse.json(
      { error: "Billing could not be opened just now. Try again." },
      { status: 500 }
    )
  }
}
