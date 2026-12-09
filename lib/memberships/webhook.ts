import "server-only"

/**
 * ===========================================================================
 *  THE STRIPE EVENTS THAT ARE ABOUT A MEMBERSHIP
 * ===========================================================================
 * Called first by app/api/stripe/webhook for the subscription and invoice
 * events, before the creator's own Storelib plan is looked at. Answers
 * null for anything that is not a membership's, and the webhook carries on
 * as it always did; a membership's event is answered here and goes no
 * further, so a member's subscription can never be read as a creator
 * changing plan.
 *
 *   customer.subscription.created / updated / deleted / paused / resumed
 *                        the row brought up to date from Stripe (./sync.ts)
 *   invoice.paid, invoice.payment_succeeded
 *                        the payment kept, an order and the creator's sale
 *                        made once, the member's renewal receipt
 *   invoice.payment_failed
 *                        past due from now, a banner in the library, and the
 *                        member told once per attempt
 *   invoice.created      a renewal's fee set to the exact cents the one time
 *                        checkout would take, while the invoice is a draft,
 *                        and paid to the account the creator has now (r35)
 *
 * IDEMPOTENT THREE WAYS. The webhook skips an event it already finished
 * (stripe_webhook_events, part 64). A sync writes Stripe's current state, so
 * a repeat writes the same row. And every effect has its own key (an
 * invoice id, a notify event key, a library row per membership).
 *
 * A failure that Stripe retrying can fix (Stripe or the database not
 * answering) is a 500. Anything else is logged and answered 200, so one bad
 * row does not have Stripe retrying for three days.
 */
import { NextResponse } from "next/server"
import type Stripe from "stripe"
import { isMembershipSubscription } from "./state"
import { isMembershipInvoice, recordFailedInvoice, recordPaidInvoice, subscriptionIdOf, syncSubscription } from "./sync"
import { membershipFee } from "./billing"
import { renewalFeeBaseCents } from "./webhook-fee"
import { stripe } from "@/lib/stripe"
import type { Db } from "./server"

const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "customer.subscription.pending_update_applied",
])
const INVOICE_EVENTS = new Set(["invoice.paid", "invoice.payment_succeeded", "invoice.payment_failed", "invoice.created"])

export function isMembershipEventType(type: string): boolean {
  return SUBSCRIPTION_EVENTS.has(type) || INVOICE_EVENTS.has(type)
}

export async function handleMembershipEvent(admin: Db, event: Stripe.Event): Promise<Response | null> {
  if (SUBSCRIPTION_EVENTS.has(event.type)) {
    const sub = event.data.object as Stripe.Subscription
    if (!isMembershipSubscription(sub)) return null
    try {
      const { row, transitions } = await syncSubscription(admin, sub.id)
      console.log(`[memberships] ${event.type} ${sub.id}: ${row?.status ?? "no row"}${transitions.length ? ` (${transitions.join(", ")})` : ""}`)
      return NextResponse.json({ received: true, membership: row?.id ?? null })
    } catch (e) {
      console.error(`[memberships] ${event.type} ${sub.id} not synced:`, e instanceof Error ? e.message : e)
      return NextResponse.json({ error: "Membership not synced" }, { status: 500 })
    }
  }

  if (INVOICE_EVENTS.has(event.type)) {
    const invoice = event.data.object as Stripe.Invoice
    if (!subscriptionIdOf(invoice)) return null
    let ours = false
    try {
      ours = await isMembershipInvoice(admin, invoice)
    } catch {
      ours = invoice.parent?.subscription_details?.metadata?.kind === "membership"
    }
    if (!ours) return null
    try {
      if (event.type === "invoice.created") {
        await renewalToCurrentAccount(invoice)
        await exactRenewalFee(admin, invoice)
      } else if (event.type === "invoice.payment_failed") {
        await recordFailedInvoice(admin, invoice)
      } else {
        const { orderId } = await recordPaidInvoice(admin, invoice)
        /* Past due ends with the payment: the row follows Stripe now, not at the next subscription event. */
        const subId = subscriptionIdOf(invoice)
        if (subId) await syncSubscription(admin, subId)
        console.log(`[memberships] ${event.type} ${invoice.id}: order ${orderId ?? "none"}`)
      }
      return NextResponse.json({ received: true })
    } catch (e) {
      console.error(`[memberships] ${event.type} ${invoice.id} not recorded:`, e instanceof Error ? e.message : e)
      return NextResponse.json({ error: "Membership invoice not recorded" }, { status: 500 })
    }
  }
  return null
}

/**
 * A RENEWAL PAYS THE ACCOUNT THE CREATOR HAS NOW (r35). A subscription names
 * the Stripe account its money goes to once, when the member joins. A creator
 * who later disconnected and connected another account kept every renewal
 * going to the old one, which Cash out (it pays the account on the creator's
 * row) could no longer reach. While a renewal is a draft, if the creator's
 * current account is ready to take payments and is not the one the invoice
 * names, the invoice and the subscription are pointed at it. Nothing changes
 * for a creator whose account is the same (almost everyone), nor while the
 * new account is not ready, nor when Stripe or the database does not answer:
 * the renewal then pays where it always did, and the webhook never fails.
 */
async function renewalToCurrentAccount(invoice: Stripe.Invoice): Promise<void> {
  if (invoice.status !== "draft" || invoice.billing_reason !== "subscription_cycle") return
  const creatorId = invoice.parent?.subscription_details?.metadata?.creator_id
  const subId = subscriptionIdOf(invoice)
  if (!creatorId || !subId) return
  let namedId: string | null = null
  try {
    const [{ readCreatorStripe }, { stripeRowReady }, { creatorIsBanned }] = await Promise.all([
      import("@/lib/payments/stripe/connect"),
      import("@/lib/payments/stripe/facts"),
      import("@/lib/seo/bans"),
    ])
    const row = await readCreatorStripe(creatorId)
    const current = row?.stripe_account_id
    if (!current || !current.startsWith("acct_")) return
    /* The account the subscription pays: on the subscription (the invoice copies it from there). */
    const sub = await stripe.subscriptions.retrieve(subId)
    const named = sub.transfer_data?.destination
    namedId = typeof named === "string" ? named : named?.id ?? null
    if (!namedId || namedId === current) return
    if (!stripeRowReady(row) || (await creatorIsBanned(creatorId).catch(() => true))) return
    await stripe.invoices.update(invoice.id, { transfer_data: { destination: current } })
    await stripe.subscriptions.update(subId, { transfer_data: { destination: current } }).catch((e) => {
      console.warn(`[memberships] ${subId} still names ${namedId}; its renewals are moved one by one:`, e instanceof Error ? e.message : e)
    })
    console.log(`[memberships] renewal ${invoice.id} paid to the creator's current account (was ${namedId})`)
  } catch (e) {
    console.warn(`[memberships] renewal ${invoice.id} left on ${namedId ?? "its account"}:`, e instanceof Error ? e.message : e)
  }
}

/**
 * A RENEWAL'S FEE IN EXACT CENTS. The subscription carries the fee as a
 * percent (./billing.ts), which Stripe rounds; a renewal's invoice waits as
 * a draft for about an hour, and in that hour its fee is set to exactly what
 * the one time checkout would take for that amount under the creator's plan
 * today (so a creator who upgraded pays the new rate from their next
 * renewal). Stripe refusing it leaves the percent, which is within a cent
 * or two; it never fails the webhook.
 */
async function exactRenewalFee(admin: Db, invoice: Stripe.Invoice): Promise<void> {
  if (invoice.status !== "draft" || invoice.billing_reason !== "subscription_cycle" || !(invoice.amount_due > 0)) return
  const creatorId = invoice.parent?.subscription_details?.metadata?.creator_id
  if (!creatorId) return
  try {
    /*
      In the invoice's own currency (the plan's, dollars): the fee rule for that currency, never another's.
      On the price, not on a tax Stripe adds on top (./webhook-fee.ts): it was amount_due, tax and all (r57).
    */
    const fee = await membershipFee(admin, creatorId, renewalFeeBaseCents(invoice), (invoice.currency || "").toUpperCase() || undefined, invoice.amount_due)
    await stripe.invoices.update(invoice.id, { application_fee_amount: fee.cents })
  } catch (e) {
    console.warn(`[memberships] renewal fee left as a percent on ${invoice.id}:`, e instanceof Error ? e.message : e)
  }
}
