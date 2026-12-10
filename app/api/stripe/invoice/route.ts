import { NextResponse } from "next/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { stripe } from "@/lib/stripe"
import { moneyCaller } from "@/lib/team/money"

export async function GET(request: Request) {
  try {
    const adminSupabase = createAdminClient()

    /*
      WHOSE SALE (round 87): the store's, through lib/team/money moneyCaller, as
      the rest of Payouts reads it. This read the signed in account's own creator
      row, so a team member with Payouts got 403 for every invoice of the store.
    */
    const caller = await moneyCaller("payouts", "view", { read: true })
    if (!caller.ok) return caller.response

    const { searchParams } = new URL(request.url)
    const orderId = searchParams.get("orderId")

    if (!orderId) {
      return NextResponse.json({ error: "Order ID is required" }, { status: 400 })
    }

    const { data: creator } = await adminSupabase
      .from("creators")
      .select("id, stripe_account_id")
      .eq("id", caller.creatorId)
      .single()

    if (!creator) return NextResponse.json({ error: "Creator not found" }, { status: 404 })

    const { data: order } = await adminSupabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .single()

    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 })

    // Verify order belongs to creator's product
    const { data: product } = await adminSupabase
      .from("products")
      .select("id, creator_id, title")
      .eq("id", order.product_id)
      .single()

    if (!product || product.creator_id !== creator.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
    }

    if (!order.stripe_payment_intent_id) {
      return NextResponse.json({ error: "No payment intent for this order" }, { status: 400 })
    }

    // Retrieve the payment intent to get the charge, then find the receipt URL
    const pi = await stripe.paymentIntents.retrieve(order.stripe_payment_intent_id, {
      expand: ["latest_charge"],
    })

    const charge = pi.latest_charge as any
    if (charge?.receipt_url) {
      return NextResponse.redirect(charge.receipt_url)
    }

    return NextResponse.json({
      error: "No receipt available for this payment",
    }, { status: 404 })
  } catch (error: any) {
    console.error("[Stripe Invoice Error]", error)
    return NextResponse.json(
      { error: "The invoice could not be read. Try again in a moment." },
      { status: 500 }
    )
  }
}
