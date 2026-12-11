import "server-only"

/**
 * ===========================================================================
 *  STRIPE SAYS, THE MEMBERSHIP ROW FOLLOWS, ONCE
 * ===========================================================================
 * Every path that learns something about a membership comes through here:
 * the webhook (customer.subscription.*, invoice.*), the checkout's own
 * confirmation after the buyer pays, Manage (cancel, resume) and the
 * scheduled job. So there is one way a row changes.
 *
 * STRIPE IS ASKED, NOT BELIEVED. An event carries the subscription as it was
 * when the event was made, and Stripe does not promise to deliver events in
 * order: "created" can land after "updated" and would put a paid member
 * back to incomplete. So every sync retrieves the subscription as it is now
 * and writes that. Running it twice, or for an old event, writes the same
 * row. A Stripe that cannot be reached throws, and the webhook answers 500
 * so Stripe delivers it again.
 *
 * WHAT A CHANGE CAUSES is read from the row before and after
 * (lib/memberships/state.ts transitions), and each effect is once by its own
 * key: the member's emails by notify's event keys, the products a
 * membership includes by the library rows that name the membership, a
 * payment by its Stripe invoice id.
 */
import type Stripe from "stripe"
import { stripe } from "@/lib/stripe"
import { emit } from "@/lib/notify/outbox"
import { raiseSaleEvents } from "@/lib/orders/sale-events"
import { paymentFacts, recordCustomer, recordSale } from "@/lib/checkout/fulfil-payment"
import { beginFollowups, resumeFollowups, sent, type Followups } from "@/lib/checkout/followups"
import { fieldsFromSubscription, graceEndsAt, grantsAccess, isMembershipSubscription, transitions, type Transition } from "./state"
import { MEMBERSHIP_COLUMNS, receiptTokenFor, siteUrl, type Db, type MembershipRow } from "./server"
import { communityAccessAfterMembership } from "@/lib/communities/server/payment-hooks"
import { verifiedAccountForEmail } from "@/lib/orders/attach-guest-orders"
import { communityCancellationAfterMembership } from "@/lib/communities/server/membership-lifecycle"
import { defaultDuplicateDeps, originalOf, otherMemberships, settleDuplicate, type DuplicateDeps } from "./duplicates"

export async function retrieveSubscription(id: string): Promise<Stripe.Subscription> {
  return stripe.subscriptions.retrieve(id, { expand: ["default_payment_method", "pending_setup_intent"] })
}

async function rowFor(admin: Db, subscriptionId: string): Promise<MembershipRow | null> {
  const { data } = await admin.from("memberships").select(MEMBERSHIP_COLUMNS).eq("stripe_subscription_id", subscriptionId).maybeSingle()
  return (data as MembershipRow | null) ?? null
}

export interface SyncResult {
  row: MembershipRow | null
  transitions: Transition[]
  /** This subscription was a second membership of something the buyer already had: cancelled and refunded (./duplicates). The original's id. */
  duplicateOf?: string
}

/**
 * The membership row for a subscription, as Stripe has it now. Makes the row
 * when the checkout did not get to (a buyer who closed the tab), from what
 * the checkout put on the subscription's metadata.
 */
export async function syncSubscription(admin: Db, subscriptionId: string, opts: { now?: number; subscription?: Stripe.Subscription; duplicateDeps?: DuplicateDeps } = {}): Promise<SyncResult> {
  const now = opts.now ?? Date.now()
  const sub = opts.subscription ?? (await retrieveSubscription(subscriptionId))
  if (!isMembershipSubscription(sub)) return { row: null, transitions: [] }
  const before = await rowFor(admin, sub.id)
  const fields = fieldsFromSubscription(sub as never, before, now)
  const stamp = { ...fields, synced_at: new Date(now).toISOString(), updated_at: new Date(now).toISOString() }

  let row: MembershipRow | null = null
  if (before) {
    const { data, error } = await admin.from("memberships").update(stamp).eq("id", before.id).select(MEMBERSHIP_COLUMNS).single()
    if (error) throw new Error(`membership update: ${error.code ?? ""} ${error.message ?? ""}`)
    row = data as MembershipRow
  } else {
    const m = sub.metadata || {}
    const insert = {
      ...stamp,
      stripe_subscription_id: sub.id,
      product_id: m.product_id || null,
      creator_id: m.creator_id || null,
      buyer_id: m.buyer_id || null,
      buyer_email: (m.buyer_email || "").toLowerCase() || `unknown+${sub.id}@storelib.invalid`,
      buyer_name: m.buyer_name || null,
      title: m.title || null,
      email_updates: m.email_opt_out === "true" ? false : true,
    }
    const { data, error } = await admin.from("memberships").insert(insert).select(MEMBERSHIP_COLUMNS).single()
    if (error) {
      /* Made a moment ago by the other path: theirs is the row, and this is an update of it. */
      if (error.code === "23505") return syncSubscription(admin, subscriptionId, { now, subscription: sub, duplicateDeps: opts.duplicateDeps })
      throw new Error(`membership insert: ${error.code ?? ""} ${error.message ?? ""}`)
    }
    row = data as MembershipRow
  }

  /*
    A SUBSCRIPTION MADE WITH STRIPE'S TEST KEYS (round 51): marked, so the money figures leave it out
    (lib/communities/membership-money payingAt). Only a test one is written, its own write, so a live sync costs
    nothing more and a database without part 363 loses only the mark.
  */
  if ((sub as { livemode?: unknown }).livemode === false) {
    try {
      await admin.from("memberships").update({ livemode: false }).eq("id", row.id)
    } catch {
      /* part 363 not run: the row is counted as before */
    }
  }

  const changed = transitions(before, row, now)

  /*
    A SECOND MEMBERSHIP OF THE SAME THING (./duplicates). A guest is no longer
    looked up by email before paying, so the second one is settled here, when
    it gets access: cancelled, refunded, the buyer emailed, and none of a new
    member's effects. One already settled stays settled. A read that fails
    lets the membership through, as before this check existed.
  */
  const settled = sub.metadata?.duplicate_of
  if (settled) {
    if (!grantsAccess(row, now)) return { row, transitions: [], duplicateOf: settled }
    const { data: original } = await admin.from("memberships").select(MEMBERSHIP_COLUMNS).eq("id", settled).maybeSingle()
    if (original) return { row: await settleDuplicate(admin, sub, row, original as MembershipRow, opts.duplicateDeps ?? defaultDuplicateDeps(), now), transitions: [], duplicateOf: settled }
  } else if (changed.includes("access_on")) {
    try {
      const original = originalOf(row, await otherMemberships(admin, row), now)
      if (original) return { row: await settleDuplicate(admin, sub, row, original, opts.duplicateDeps ?? defaultDuplicateDeps(), now), transitions: [], duplicateOf: original.id }
    } catch (e) {
      console.error(`[memberships] duplicate check failed for ${row.id}:`, e instanceof Error ? e.message : e)
    }
  }

  await applyEffects(admin, before, row, changed, { withdrawalWaiver: sub.metadata?.withdrawal_waiver === "accepted" })
  return { row, transitions: changed }
}

/* ── What a change causes ───────────────────────────────────────────────── */

async function applyEffects(admin: Db, before: MembershipRow | null, row: MembershipRow, changed: Transition[], facts: { withdrawalWaiver?: boolean } = {}) {
  const quietly = async (what: string, fn: () => Promise<unknown>) => {
    try {
      await fn()
    } catch (e) {
      console.error(`[memberships] ${what} failed for ${row.id}:`, e instanceof Error ? e.message : e)
    }
  }
  /*
    The library rows follow access as it is now, not only its changes: a
    period that ran out between two syncs is no access at both ends of the
    change, and its rows must still go. Removing rows that are not there
    removes nothing.
  */
  if (changed.includes("access_on")) await quietly("granting included products", () => grantIncluded(admin, row))
  if (!grantsAccess(row)) await quietly("removing included products", () => revokeIncluded(admin, row.id))
  /* The welcome is the durable record of the EU withdrawal waiver when checkout asked for it (a community's checkout, round 13). */
  if (changed.includes("started")) await quietly("welcome", () => notice(admin, row, "membership.started", `membership:${row.id}:started`, facts.withdrawalWaiver ? { withdrawalWaiver: true } : {}))
  /* Round 51: the creator's Membership onboarding automations, once per membership (lib/automations/membership-trigger.ts). */
  if (changed.includes("started")) await quietly("automations", async () => (await import("@/lib/automations/membership-trigger")).membershipStartedAutomations(admin, row))
  if (changed.includes("cancel_scheduled"))
    await quietly("cancel notice", () => notice(admin, row, "membership.canceled", `membership:${row.id}:canceled:${row.current_period_end ?? "now"}`, { endsAt: row.current_period_end }))
  if (changed.includes("ended")) await quietly("ended notice", () => notice(admin, row, "membership.ended", `membership:${row.id}:ended`))
  /*
    THE COMMUNITIES THIS MEMBERSHIP OPENS follow it on every sync, not only
    on a change, for the same reason as the library rows above. Access that
    has just started may bring back a member who had left; a renewal never
    does. Caught twice over (payment-hooks catches everything), so a
    community can never stop a membership from syncing.
  */
  await quietly("community access", () => communityAccessAfterMembership(admin, row, { fresh: changed.includes("access_on") }))
  /* A cancellation of a community's membership is counted for its owner's analytics, from whichever page it was made (never throws). */
  if (changed.includes("cancel_scheduled") || changed.includes("resumed"))
    await quietly("community cancellation", () => communityCancellationAfterMembership(admin, row, changed.includes("resumed") ? "resumed" : "cancelled"))
  void before
}

/**
 * The account a membership's buyer has, by id or by the address they paid
 * with when an account PROVED that address and it is still its current one
 * (lib/orders/attach-guest-orders verifiedAccountForEmail, as guest orders
 * join). Written onto the row when found. Round 90: this read the profile's
 * verified mark alone, with an empty mark counted as verified, so an
 * account made with the buyer's address (or one that proved its own and
 * then took the buyer's) was given the guest's membership, its posts, its
 * included products and its community.
 */
export async function buyerAccountOf(admin: Db, row: Pick<MembershipRow, "id" | "buyer_id" | "buyer_email">): Promise<string | null> {
  if (row.buyer_id) return row.buyer_id
  const accountId = await verifiedAccountForEmail(admin, row.buyer_email)
  if (!accountId) return null
  await admin.from("memberships").update({ buyer_id: accountId }).eq("id", row.id).is("buyer_id", null)
  return accountId
}

/**
 * THE PRODUCTS A MEMBERSHIP INCLUDES, IN THE MEMBER'S LIBRARY. A library row
 * per included product, marked with the membership, so it can be taken away
 * again when the membership ends, and only that one: a product the member
 * also bought on its own is theirs already and is left alone.
 */
export async function grantIncluded(admin: Db, row: Pick<MembershipRow, "id" | "product_id" | "creator_id" | "buyer_id" | "buyer_email">): Promise<number> {
  if (!row.product_id) return 0
  const { data: plan } = await admin.from("membership_plans").select("included_product_ids, creator_id").eq("product_id", row.product_id).maybeSingle()
  const ids: string[] = Array.isArray(plan?.included_product_ids) ? plan.included_product_ids : []
  if (ids.length === 0) return 0
  const buyerId = await buyerAccountOf(admin, row)
  if (!buyerId) return 0
  const { data: owned } = await admin.from("entitlements").select("product_id").eq("buyer_id", buyerId).in("product_id", ids)
  const have = new Set(((owned as { product_id: string }[] | null) ?? []).map((e) => e.product_id))
  const missing = ids.filter((id) => !have.has(id))
  if (missing.length === 0) return 0
  const { error } = await admin.from("entitlements").insert(
    missing.map((productId) => ({ buyer_id: buyerId, creator_id: plan?.creator_id ?? row.creator_id, product_id: productId, membership_id: row.id, community_access: false })),
  )
  if (error && error.code !== "23505") throw new Error(`${error.code ?? ""} ${error.message ?? ""}`)
  return missing.length
}

export async function revokeIncluded(admin: Db, membershipId: string, productIds?: string[]): Promise<void> {
  let q = admin.from("entitlements").delete().eq("membership_id", membershipId)
  if (productIds && productIds.length > 0) q = q.in("product_id", productIds)
  const { error } = await q
  if (error) throw new Error(`${error.code ?? ""} ${error.message ?? ""}`)
}

/* ── Telling the member ─────────────────────────────────────────────────── */

type MembershipEvent = "membership.started" | "membership.renewed" | "membership.renewal_upcoming" | "membership.payment_failed" | "membership.canceled" | "membership.ended" | "membership.plan_changed"

async function creatorNameOf(admin: Db, creatorId: string | null): Promise<string | null> {
  if (!creatorId) return null
  const { data: creator } = await admin.from("creators").select("user_id, slug").eq("id", creatorId).maybeSingle()
  if (!creator?.user_id) return creator?.slug ?? null
  const { data: profile } = await admin.from("profiles").select("display_name, username").eq("id", creator.user_id).maybeSingle()
  return (profile?.display_name || profile?.username || creator.slug || null) as string | null
}

/** The editor's id for each membership event (lib/emails/customer-custom.ts DEFAULT_COPY). */
const STORE_EMAIL_ID: Record<MembershipEvent, string> = {
  "membership.started": "membership_started",
  "membership.renewed": "membership_renewed",
  "membership.renewal_upcoming": "membership_renewal_reminder",
  "membership.payment_failed": "membership_payment_failed",
  "membership.canceled": "membership_canceled",
  "membership.ended": "membership_ended",
  "membership.plan_changed": "membership_plan_changed",
}

/**
 * WHO A MEMBERSHIP'S EMAIL IS FROM, AND IN WHOSE WORDS. A community's paid
 * plan (its product names the community) is the community's: its name,
 * picture, reply address and domain, and the community's own words for this
 * email (Emails › Customer emails › Communities). A membership sold on its
 * own is the creator's, as a download's receipt bought on Storelib is: the
 * store's name, the creator's one picture, their support address, and the
 * store's own words (Emails › Customer emails › Digital products). Anything
 * that cannot be read leaves Storelib's words and Storelib's name: the
 * email always goes.
 */
export async function membershipVoice(admin: Db, row: MembershipRow, name: MembershipEvent): Promise<Record<string, unknown>> {
  let communityId: string | null = null
  if (row.product_id) {
    try {
      const { data, error } = await admin.from("products").select("community_id").eq("id", row.product_id).maybeSingle()
      communityId = !error && typeof data?.community_id === "string" ? data.community_id : null
    } catch {
      communityId = null
    }
  }
  if (communityId) {
    const { data: c } = await admin.from("communities").select("id, name, slug, creator_id, logo_url").eq("id", communityId).maybeSingle()
    if (c?.id && c.name) {
      const t = await import("@/lib/communities/server/email-templates")
      const facts = await t.communityEmailFacts(admin, c)
      const kind = t.MEMBERSHIP_WORD_KIND[name]
      const words = kind ? t.wordsPayload(await t.emailWordsFor(admin, c.id, kind)) : {}
      return { communityId: c.id, communityName: facts.name, communitySlug: facts.slug, ...(facts.creatorName ? { creatorName: facts.creatorName } : {}), ...t.communityBrand(facts), ...words }
    }
  }
  if (!row.creator_id) return {}
  const [{ resolveCreatorIdentity }, { loadBrand }, { senderPicture }, { loadCustomerEmailCopy }, { buyerEmailLanguage }] = await Promise.all([
    import("@/lib/email"),
    import("@/lib/email-campaigns/brand-server"),
    import("@/lib/email-campaigns/sender"),
    import("@/lib/emails/customer-copy-server"),
    import("@/lib/emails/words-server"),
  ])
  const [identity, look, saved, language] = await Promise.all([
    resolveCreatorIdentity(admin, row.creator_id).catch(() => null),
    loadBrand(admin, row.creator_id).catch(() => null),
    loadCustomerEmailCopy(admin, row.creator_id).catch(() => ({}) as Record<string, undefined>),
    buyerEmailLanguage(row.creator_id, "storelib", null).catch(() => null),
  ])
  const shop = (identity?.fromName || look?.creatorName || "").trim()
  const picture = senderPicture({ photoUrl: look?.avatarUrl, logoUrl: look?.logoUrl })
  /* The store's words are written in its website's language; a membership's email is English, so they go on it only when that is English too (lib/emails/buyer-channel.ts ownWordsApply). */
  const { pickCopy } = await import("@/lib/emails/customer-custom")
  const copy = pickCopy((saved as Record<string, import("@/lib/emails/customer-custom").EmailCopy | undefined>)[STORE_EMAIL_ID[name]], language)
  return {
    ...(shop && shop !== "Storelib" ? { storeName: shop, brandName: shop, brandKind: "creator", brandPicture: picture?.kind === "photo" ? "avatar" : "mark" } : {}),
    ...(picture?.url ? { brandLogoUrl: picture.url } : {}),
    ...(identity?.replyTo && !/@storelib\.com$/i.test(identity.replyTo) ? { brandReplyTo: identity.replyTo } : {}),
    ...(copy ? { tplMode: "body", ...(copy.subject ? { tplSubject: copy.subject } : {}), ...(copy.heading ? { tplHeading: copy.heading } : {}), ...(typeof copy.body === "string" ? (copy.body.trim() ? { tplIntro: copy.body } : { tplDropIntro: true }) : {}), ...(copy.button ? { tplButton: copy.button } : {}), ...(copy.preheader ? { tplPreheader: copy.preheader } : {}), ...(copy.footer ? { tplFooter: copy.footer } : {}) } : {}),
  }
}

/** One event for the member (lib/notify/workflows/memberships.ts). Never throws. Answers whether it was recorded (null: nobody to tell). */
export async function notice(admin: Db, row: MembershipRow, name: MembershipEvent, key: string, extra: Record<string, unknown> = {}): Promise<{ ok: boolean } | null> {
  if (!row.buyer_email || row.buyer_email.endsWith("@storelib.invalid")) return null
  const creatorName = await creatorNameOf(admin, row.creator_id).catch(() => null)
  /* Whose name, picture and words the email carries; Storelib's when none can be read. */
  const voice = await membershipVoice(admin, row, name).catch(() => ({}) as Record<string, unknown>)
  /* The store's own words for a renewal say "renewed": a first payment's receipt keeps Storelib's, which say first payment (round 80). */
  if (extra.firstPayment === true) for (const k of Object.keys(voice)) if (k.startsWith("tpl")) delete voice[k]
  return emit({
    name,
    key,
    userId: null,
    creatorId: row.creator_id,
    entityType: "membership",
    entityId: row.id,
    payload: {
      buyerEmail: row.buyer_email,
      membershipId: row.id,
      membershipTitle: row.title,
      creatorName,
      amountCents: row.amount_cents,
      currency: row.currency,
      interval: row.billing_interval,
      periodEnd: row.current_period_end,
      trialEnd: row.status === "trialing" ? row.trial_end : null,
      cardLast4: row.card_last4,
      graceEndsAt: graceEndsAt(row),
      ...(row.buyer_name ? { buyerName: row.buyer_name } : {}),
      ...voice,
      ...extra,
    },
  })
}

/* ── Payments ───────────────────────────────────────────────────────────── */

/** The subscription an invoice belongs to, in the API version this SDK pins and the ones before it. */
export function subscriptionIdOf(invoice: Stripe.Invoice): string | null {
  const parent = invoice.parent?.subscription_details?.subscription
  if (typeof parent === "string") return parent
  if (parent && typeof parent === "object") return parent.id
  const legacy = (invoice as unknown as { subscription?: string | { id: string } | null }).subscription
  return typeof legacy === "string" ? legacy : legacy?.id ?? null
}

/** Whether an invoice is a membership's: from the subscription's metadata the invoice carries, else from the table. */
export async function isMembershipInvoice(admin: Db, invoice: Stripe.Invoice): Promise<boolean> {
  if (invoice.parent?.subscription_details?.metadata?.kind === "membership") return true
  const subId = subscriptionIdOf(invoice)
  if (!subId) return false
  const { data } = await admin.from("memberships").select("id").eq("stripe_subscription_id", subId).maybeSingle()
  return Boolean(data?.id)
}

function invoicePeriod(invoice: Stripe.Invoice): { start: string | null; end: string | null } {
  const line = invoice.lines?.data?.[0]
  const s = line?.period?.start ?? null
  const e = line?.period?.end ?? null
  return { start: s ? new Date(s * 1000).toISOString() : null, end: e ? new Date(e * 1000).toISOString() : null }
}

async function paymentIntentOf(invoice: Stripe.Invoice): Promise<Stripe.PaymentIntent | null> {
  const payments = await stripe.invoicePayments.list({ invoice: invoice.id, limit: 10 })
  const paid = payments.data.find((p) => p.status === "paid" && p.payment?.type === "payment_intent") ?? payments.data.find((p) => p.payment?.type === "payment_intent")
  const pi = paid?.payment?.payment_intent
  const id = typeof pi === "string" ? pi : pi?.id
  if (!id) return null
  return stripe.paymentIntents.retrieve(id, { expand: ["latest_charge", "latest_charge.transfer"] })
}

/**
 * A PAID INVOICE: THE MEMBER'S RECEIPT AND THE CREATOR'S SALE, ONCE. The
 * invoice is kept by its Stripe id (membership_invoices), and a payment of
 * more than nothing becomes an order like any other sale, so it is in the
 * creator's Orders, Analytics, balance and sale email, and the buyer's
 * receipts. The order's receipt token is made from the invoice id
 * (./server receiptTokenFor) and orders hold it unique, so two deliveries at
 * once make one order.
 */
export async function recordPaidInvoice(admin: Db, invoice: Stripe.Invoice, opts: { baseUrl?: string; saleDeps?: MembershipSaleDeps } = {}): Promise<{ orderId: string | null }> {
  const subId = subscriptionIdOf(invoice)
  if (!subId) return { orderId: null }
  let row = await rowFor(admin, subId)
  if (!row) row = (await syncSubscription(admin, subId)).row
  if (!row) return { orderId: null }

  const period = invoicePeriod(invoice)
  const paidAt = invoice.status_transitions?.paid_at ? new Date(invoice.status_transitions.paid_at * 1000).toISOString() : new Date().toISOString()
  await admin.from("membership_invoices").upsert(
    {
      stripe_invoice_id: invoice.id,
      membership_id: row.id,
      amount_cents: invoice.amount_paid ?? 0,
      currency: invoice.currency,
      status: "paid",
      billing_reason: invoice.billing_reason ?? null,
      period_start: period.start,
      period_end: period.end,
      paid_at: paidAt,
      hosted_invoice_url: invoice.hosted_invoice_url ?? null,
    },
    { onConflict: "stripe_invoice_id" },
  )
  /*
    This membership's invoices in one read (the one read this always made, now by membership rather than by invoice):
    this invoice's own row, and whether an earlier one was paid. A membership is one subscription, a dozen rows a year.
  */
  const { data: invoiceRows } = await admin.from("membership_invoices").select("stripe_invoice_id, order_id, status, amount_cents").eq("membership_id", row.id)
  const known = (Array.isArray(invoiceRows) ? invoiceRows : []) as { stripe_invoice_id: string; order_id: string | null; status: string | null; amount_cents: number | null }[]
  const kept = known.find((r) => r.stripe_invoice_id === invoice.id) ?? null
  const total = invoice.amount_paid ?? 0
  /* Written before: its sale on the seller's balance, if the delivery that wrote it could not put it there (round 80, saleOnLedger). */
  if (kept?.order_id) {
    if (total > 0 && row.creator_id) await saleOnLedger(admin, invoice, { creatorId: row.creator_id, orderId: kept.order_id as string, total })
    /* And whatever the delivery that wrote it did not live to send (round 81, resumeMembershipSale). */
    await resumeMembershipSale(admin, { invoiceId: invoice.id, orderId: kept.order_id as string, invoice, row, baseUrl: opts.baseUrl, deps: opts.saleDeps })
    return { orderId: kept.order_id as string }
  }
  if (total <= 0 || !row.product_id || !row.creator_id) return { orderId: null }
  /* A second membership already settled as a duplicate (./duplicates): refunded, so not a sale. */
  if (row.status === "expired") {
    const s = await stripe.subscriptions.retrieve(subId).catch(() => null)
    if (s?.metadata?.duplicate_of) return { orderId: null }
  }

  const pi = await paymentIntentOf(invoice)
  const facts = pi ? paymentFacts(pi) : null
  const feeCents = facts?.applicationFeeCents ?? 0
  const receiptToken = receiptTokenFor(invoice.id)
  const [first, ...rest] = (row.buyer_name || "").trim().split(/\s+/)
  const orderRow = {
    buyer_id: row.buyer_id,
    buyer_first_name: first || null,
    buyer_last_name: rest.join(" ") || null,
    buyer_email: row.buyer_email,
    product_id: row.product_id,
    amount_cents: total,
    tip_cents: 0,
    fee_cents: feeCents,
    application_fee_cents: feeCents,
    transfer_id: facts?.transferId ?? null,
    currency: invoice.currency,
    provider: "stripe",
    status: "completed",
    stripe_payment_intent_id: pi?.id ?? null,
    receipt_token: receiptToken,
    allowed_fingerprints: [],
    buyer_email_attempt_count: 0,
    seller_email_attempt_count: 0,
    payment_method: facts?.paymentMethod ?? "card",
    card_brand: facts?.cardBrand ?? row.card_brand,
    card_last4: facts?.cardLast4 ?? row.card_last4,
    agreed_to_terms: true,
    agreed_at: paidAt,
  }
  let orderId: string | null = null
  const { data: made, error } = await admin.from("orders").insert(orderRow).select("id").single()
  let created = false
  if (made?.id) {
    orderId = made.id
    created = true
  } else {
    const { data: raced } = await admin.from("orders").select("id").eq("receipt_token", receiptToken).maybeSingle()
    if (!raced?.id) throw new Error(`membership order: ${error?.code ?? ""} ${error?.message ?? ""}`)
    orderId = raced.id
  }
  /*
    WHAT THE SALE SENDS IS JOURNALLED BEFORE ANYTHING ELSE (round 81). The seller's sale email, the push and the
    member's receipt ran after the order was written, by this delivery only: one that died in between (a timeout, a
    deploy) left an order whose redeliveries found it and returned, and nothing was ever sent. Now they are steps in
    lib/checkout/followups.ts under the kind "membership" and the invoice id, begun the moment the order exists, so a
    redelivery that finds the order, or the ten minute sweep, sends what is missing, and a step that ran is never run
    again.
  */
  const f = created && orderId ? await beginFollowups(admin, orderId, { kind: "membership", ref: invoice.id, log: "memberships" }) : null
  await admin.from("membership_invoices").update({ order_id: orderId }).eq("stripe_invoice_id", invoice.id)
  if (!f || !orderId) {
    /* Another delivery wrote this order (invoice.paid and invoice.payment_succeeded come together), or one that died before its link above: the sale on the balance either way (round 80), and what that one did not send (round 81). */
    if (orderId) {
      await saleOnLedger(admin, invoice, { creatorId: row.creator_id, orderId, total })
      await resumeMembershipSale(admin, { invoiceId: invoice.id, orderId, invoice, row, baseUrl: opts.baseUrl, deps: opts.saleDeps })
    }
    return { orderId }
  }

  const creatorId = row.creator_id
  /*
    THE FIRST PURCHASE IS THE FIRST PAID INVOICE, WHATEVER STRIPE CALLS IT (round 80). It was read from billing_reason
    alone: a plan change (subscription_update) counted as a new purchase (a sale counted, order.created, a review ask),
    and the first payment after a free trial (subscription_cycle) counted as a renewal: no sale counted, and the member
    was told their membership "renewed" when they had just paid for the first time.
  */
  const firstPayment = isFirstPaidInvoice(invoice.id, known)
  /* In the invoice's currency, turned into the wallet's (lib/payments/ledger-currency): without it a 100 lei or ¥1000 renewal was added to the balance as $100 or $10, and its refund (charged currency, converted) came off at a different figure. */
  /*
    THE SALE ON THE SELLER'S BALANCE IS NOT A STEP THAT MAY QUIETLY FAIL (round 80). It was caught and logged like the
    emails, the webhook answered 200, and every later delivery found the order and stopped: a renewal whose ledger
    write met a database hiccup was never on the seller's balance, so Payouts paid them that much less for good, and a
    later refund of it still came off. Now a failure here fails the event once the other steps have run, Stripe sends it
    again, and the delivery that finds the order puts the sale on (saleOnLedger, keyed per order, so once).
  */
  let ledgerError: unknown = null
  try {
    await recordSale(admin, { creatorId, orderId, total, fee: feeCents, destinationPaymentId: facts?.destinationPaymentId ?? null, currency: invoice.currency })
  } catch (e) {
    ledgerError = e
    console.error(`[memberships] ledger failed for order ${orderId}:`, e instanceof Error ? e.message : e)
  }
  await membershipSaleFollowUps(
    admin,
    f,
    row,
    {
      orderId,
      invoiceId: invoice.id,
      invoice,
      billingReason: invoice.billing_reason ?? null,
      firstPayment,
      total,
      feeCents,
      currency: invoice.currency ?? null,
      cardLast4: facts?.cardLast4 ?? row.card_last4 ?? null,
      first: first || "",
      last: rest.join(" "),
    },
    { baseUrl: opts.baseUrl, deps: opts.saleDeps },
  )
  await f.finish()
  if (ledgerError) throw new Error(`membership sale not on the ledger for order ${orderId}: ${ledgerError instanceof Error ? ledgerError.message : String(ledgerError)}`)
  return { orderId }
}

/* ── A sale's follow-ups, run once even after a crash (round 81) ────────── */

/** What a membership sale's follow-ups need. Every field is on the order, the membership or its invoice rows, so the sweep reads them again without the event. */
interface MembershipSale {
  orderId: string
  invoiceId: string
  /** The event's invoice when there is one; the sweep reads it from Stripe only while the tax step is still to do. */
  invoice: Stripe.Invoice | null
  billingReason: string | null
  firstPayment: boolean
  total: number
  feeCents: number
  currency: string | null
  cardLast4: string | null
  first: string
  last: string
}

/** The senders, replaceable in tests. The journal decides whether each is asked; none is asked twice for a step it recorded. */
export interface MembershipSaleDeps {
  sellerEmail(
    admin: Db,
    p: { orderId: string; creatorId: string; productTitle: string; buyerFirstName: string; buyerLastName: string; buyerEmail: string; amountCents: number; feeCents: number; baseUrl: string; variantName: string },
  ): Promise<{ success: boolean; error?: string }>
  saleEvents(admin: Db, n: Parameters<typeof raiseSaleEvents>[1]): Promise<void>
  push(admin: Db, creatorId: string, p: { orderId: string; productId: string; productTitle: string; amountCents: number; lineCount: number; currency: string | null }): Promise<unknown>
  receipt(admin: Db, row: MembershipRow, key: string, extra: Record<string, unknown>): Promise<{ ok: boolean } | null>
}

const defaultSaleDeps: MembershipSaleDeps = {
  async sellerEmail(admin, p) {
    const { resolveSellerEmail, sendSellerNotificationEmail } = await import("@/lib/email")
    const sellerEmail = await resolveSellerEmail(admin, p.creatorId)
    return sendSellerNotificationEmail(admin, { ...p, sellerEmail })
  },
  saleEvents: (admin, n) => raiseSaleEvents(admin, n),
  async push(admin, creatorId, p) {
    const { pushPurchase } = await import("@/lib/orders/sale-events")
    return pushPurchase(admin, creatorId, p)
  },
  receipt: (admin, row, key, extra) => notice(admin, row, "membership.renewed", key, extra),
}

/**
 * Everything a paid membership invoice's order is followed by, each a journal step (lib/checkout/followups.ts).
 * Idempotent ones (the tax on the order, the bell's keyed events, the member's keyed receipt) run until done. The
 * ones that must never run twice (the customer's totals, the sales count, the seller's email, the push) are claimed
 * first and never run again once claimed. An email the service refused fails its step (sent), so a retry sends it.
 */
async function membershipSaleFollowUps(admin: Db, f: Followups, row: MembershipRow, sale: MembershipSale, opts: { baseUrl?: string; deps?: MembershipSaleDeps }): Promise<void> {
  const deps = opts.deps ?? defaultSaleDeps
  const creatorId = row.creator_id
  const productId = row.product_id
  if (!creatorId || !productId) return
  const { orderId, total, feeCents, firstPayment } = sale
  /* The invoice's tax on its order, as the other checkouts keep theirs, for the order page, the receipt and Settings › Taxes (lib/tax/membership.ts). Each its own write, so an older database loses only these. */
  await f.idempotent("tax", async () => {
    const invoice = sale.invoice ?? (await stripe.invoices.retrieve(sale.invoiceId))
    const { membershipOrderTax } = await import("@/lib/tax/membership")
    const tax = await membershipOrderTax(invoice)
    if (!tax) return
    const { error: taxError } = await admin.from("orders").update({ tax_cents: Math.min(tax.taxCents, total), tax_country: tax.country }).eq("id", orderId)
    if (taxError) throw new Error(taxError.message)
    if (tax.included) await admin.from("orders").update({ tax_included: true }).eq("id", orderId)
    await admin.from("orders").update({ tax_label: tax.label.slice(0, 80) }).eq("id", orderId)
  })
  await f.once("customer", () => recordCustomer(admin, { creatorId, email: row.buyer_email, first: sale.first || undefined, last: sale.last || undefined, total }))
  if (firstPayment) {
    await f.once("sales count", async () => {
      await admin.rpc("increment_product_sales", { p_product_id: productId })
      await admin.from("analytics_events").insert({ creator_id: creatorId, product_id: productId, event_type: "purchase" })
    })
  }
  /* The seller's sale email, once per order (email_logs), under their own "Sales by email" setting. */
  await f.once("sale email", async () =>
    sent(
      await deps.sellerEmail(admin, {
        orderId,
        creatorId,
        productTitle: row.title || "Membership",
        buyerFirstName: sale.first,
        buyerLastName: sale.last,
        buyerEmail: row.buyer_email,
        amountCents: total,
        feeCents,
        baseUrl: opts.baseUrl || siteUrl(""),
        variantName: row.billing_interval === "year" ? "Yearly" : "Monthly",
      }),
      "the seller's sale email",
    ),
  )
  /*
    The bell. The first payment is a purchase (order.created, and the one review ask a purchase gets); a renewal is a
    sale line only, so a member is not asked for a review every month. Keyed per order, and its push goes only with a
    fresh order.created, so a second run sends nothing twice.
  */
  await f.idempotent("notify", () =>
    deps.saleEvents(admin, {
      creatorId,
      purchase: firstPayment ? { orderId, amountCents: total, lineCount: 1 } : null,
      lines: [{ orderId, productId, productTitle: row.title, amountCents: total, feeCents }],
      currency: sale.currency,
      buyerEmail: row.buyer_email,
      correlationId: sale.invoiceId,
    }),
  )
  /* The first payment is pushed by raiseSaleEvents as a purchase; a renewal, which is not one, is pushed here. */
  if (!firstPayment) {
    await f.once("push", () => deps.push(admin, creatorId, { orderId, productId, productTitle: row.title || "Membership", amountCents: total, lineCount: 1, currency: sale.currency }))
  }
  if (sale.billingReason === "subscription_cycle") {
    /* After a trial the first cycle is the first payment: its receipt says so (firstPayment), never "renewed". Keyed by the invoice, so a second run records nothing new. */
    await f.idempotent("renewal receipt", async () => {
      const told = await deps.receipt(admin, row, `membership:${row.id}:renewed:${sale.invoiceId}`, { amountCents: total, invoiceId: sale.invoiceId, cardLast4: sale.cardLast4, ...(firstPayment ? { firstPayment: true } : {}) })
      if (told && !told.ok) throw new Error("the member's receipt was not recorded")
    })
  }
}

/**
 * A MEMBERSHIP SALE WHOSE FOLLOW-UPS DID NOT FINISH, FINISHED (round 81). Called by a redelivery that finds the
 * order (with the event's invoice and the membership row) and by the ten minute sweep (lib/checkout/followups-sweep.ts,
 * kind "membership", with only the invoice id and the order). Everything else is read again from the order, the
 * membership and its invoice rows. Does nothing when the journal says there is nothing to do: its table not there
 * yet, an order from before it, every step done, or the first run still inside IN_FLIGHT_MS. ok is false while a
 * step is undone.
 */
export async function resumeMembershipSale(
  admin: Db,
  s: { invoiceId: string; orderId: string; invoice?: Stripe.Invoice | null; row?: MembershipRow | null; baseUrl?: string; deps?: MembershipSaleDeps; now?: () => number },
): Promise<{ ok: boolean }> {
  const f = await resumeFollowups(admin, s.orderId, { log: "memberships" }, s.now)
  if (!f) return { ok: true }
  const { data: rows } = await admin.from("membership_invoices").select("stripe_invoice_id, membership_id, order_id, billing_reason, paid_at").eq("stripe_invoice_id", s.invoiceId).limit(1)
  const mine = (Array.isArray(rows) ? rows[0] : null) as { membership_id?: string | null; order_id?: string | null; billing_reason?: string | null; paid_at?: string | null } | null
  let row = s.row ?? null
  if (!row && mine?.membership_id) {
    const { data } = await admin.from("memberships").select(MEMBERSHIP_COLUMNS).eq("id", mine.membership_id).maybeSingle()
    row = (data as MembershipRow | null) ?? null
  }
  const { data: order } = await admin.from("orders").select("id, amount_cents, fee_cents, currency, card_last4, buyer_first_name, buyer_last_name").eq("id", s.orderId).maybeSingle()
  /* The invoice's order is this order, or the journal and the rows disagree and nothing is sent on a guess. */
  if (!row || !order?.id || (mine?.order_id && mine.order_id !== s.orderId)) {
    console.error(`[memberships] follow-ups for order ${s.orderId} (invoice ${s.invoiceId}) could not be read again`)
    return { ok: false }
  }
  const { data: all } = await admin.from("membership_invoices").select("stripe_invoice_id, status, amount_cents, paid_at").eq("membership_id", row.id)
  /* Whether it was the first payment as it stood when it was paid: an invoice paid after it does not change that. */
  const paidAt = Date.parse(mine?.paid_at ?? "")
  const before = ((Array.isArray(all) ? all : []) as { stripe_invoice_id: string; status: string | null; amount_cents: number | null; paid_at?: string | null }[]).filter((r) => {
    const at = Date.parse(r.paid_at ?? "")
    return !(Number.isFinite(paidAt) && Number.isFinite(at) && at > paidAt)
  })
  await membershipSaleFollowUps(
    admin,
    f,
    row,
    {
      orderId: s.orderId,
      invoiceId: s.invoiceId,
      invoice: s.invoice ?? null,
      billingReason: s.invoice?.billing_reason ?? mine?.billing_reason ?? null,
      firstPayment: isFirstPaidInvoice(s.invoiceId, before),
      total: Number(order.amount_cents) || 0,
      feeCents: Number(order.fee_cents) || 0,
      currency: (order.currency as string | null) ?? s.invoice?.currency ?? null,
      cardLast4: (order.card_last4 as string | null) ?? row.card_last4 ?? null,
      first: (order.buyer_first_name as string | null) ?? "",
      last: (order.buyer_last_name as string | null) ?? "",
    },
    { baseUrl: s.baseUrl, deps: s.deps },
  )
  await f.finish()
  return { ok: f.failed.length === 0 }
}

/** Whether this invoice is the membership's first paid one: no other invoice of it was paid for more than nothing. */
export function isFirstPaidInvoice(invoiceId: string, rows: { stripe_invoice_id: string; status: string | null; amount_cents: number | null }[]): boolean {
  return !rows.some((r) => r.stripe_invoice_id !== invoiceId && r.status === "paid" && (Number(r.amount_cents) || 0) > 0)
}

/**
 * A membership order's sale on the seller's balance, when it is not there yet: the delivery that wrote the order
 * could not put it on (round 80). Read first, so an event sent again for an order whose sale is on (every invoice
 * comes as invoice.paid and invoice.payment_succeeded) asks Stripe nothing; written under the order's own key
 * (lib/checkout/fulfil-payment recordSale, `sale:<order>`), so two deliveries at once post it once. Throws when it
 * cannot be read or written, and the webhook answers 500 so Stripe tries again.
 */
async function saleOnLedger(admin: Db, invoice: Stripe.Invoice, s: { creatorId: string; orderId: string; total: number }): Promise<void> {
  if (s.total <= 0) return
  const { data, error } = await admin.from("ledger_events").select("id").eq("order_id", s.orderId).eq("event_type", "sale").limit(1)
  if (error) throw new Error(`ledger read for order ${s.orderId}: ${error.message ?? error.code ?? "failed"}`)
  if (Array.isArray(data) && data.length > 0) return
  const pi = await paymentIntentOf(invoice)
  const facts = pi ? paymentFacts(pi) : null
  await recordSale(admin, { creatorId: s.creatorId, orderId: s.orderId, total: s.total, fee: facts?.applicationFeeCents ?? 0, destinationPaymentId: facts?.destinationPaymentId ?? null, currency: invoice.currency })
}

/** A payment that failed: kept, the row brought up to date (past due), and the member told once per attempt. */
export async function recordFailedInvoice(admin: Db, invoice: Stripe.Invoice): Promise<void> {
  const subId = subscriptionIdOf(invoice)
  if (!subId) return
  const { row } = await syncSubscription(admin, subId)
  if (!row) return
  const period = invoicePeriod(invoice)
  const { data: kept } = await admin.from("membership_invoices").select("status").eq("stripe_invoice_id", invoice.id).maybeSingle()
  if (kept?.status !== "paid") {
    await admin.from("membership_invoices").upsert(
      {
        stripe_invoice_id: invoice.id,
        membership_id: row.id,
        amount_cents: invoice.amount_due ?? 0,
        currency: invoice.currency,
        status: "failed",
        billing_reason: invoice.billing_reason ?? null,
        period_start: period.start,
        period_end: period.end,
        hosted_invoice_url: invoice.hosted_invoice_url ?? null,
      },
      { onConflict: "stripe_invoice_id" },
    )
  }
  /* The first payment failing is said on the checkout page, to the person pressing Pay; an email would only repeat it. */
  if (invoice.billing_reason === "subscription_create") return
  await notice(admin, row, "membership.payment_failed", `membership:${row.id}:failed:${invoice.id}:${invoice.attempt_count ?? 1}`, {
    amountCents: invoice.amount_due ?? row.amount_cents,
    invoiceId: `${invoice.id}:${invoice.attempt_count ?? 1}`,
  })
}
