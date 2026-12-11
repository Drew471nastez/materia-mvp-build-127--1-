import "server-only"

/**
 * ===========================================================================
 *  STORELIB REVIEWS: THE REVIEW REQUEST EMAILS
 * ===========================================================================
 * Run from the hourly email run (app/api/cron/process-scheduled-emails),
 * beside the automations and the checkout reminder. For every store with
 * the app on and its request email on:
 *
 *   1. PLAN    each order line it sold since the app was turned on, once,
 *              as a review_requests row, the moment it is due
 *              (request-schedule.ts: days after a digital purchase, days
 *              after a parcel shipped or was delivered)
 *   2. SEND    the email, after the rules are checked again on fresh rows
 *              (requestBlock): still theirs, not reviewed, not unsubscribed,
 *              not the store's own. A "no" marks the row skipped with why.
 *   3. REMIND  once, `reminderDays` after, while still unreviewed
 *
 * The row is the lock: it is made with the order's unique key, so two runs
 * cannot both plan one order, and it moves scheduled → sent → reminded with
 * a conditional update, so two runs cannot both send one email.
 *
 * The email is the store's own (./request-email.ts, round K5): the layout
 * every buyer email shares, with the store's logo, accent and the words it
 * chose under Requests, in the language the order was placed in. Sent as the
 * store ("<Store> via Storelib", replies to its support address) with the
 * link to the review page on the address the buyer bought on: the website's
 * own host for a website order, Storelib otherwise. Its unsubscribe link
 * turns review emails off for the address, the same "review_requests" scope
 * the engine's emails use. Should anything about the store's look fail to
 * read, the notification engine's plain ask (lib/notify/templates reviewAsk)
 * goes instead, so an ask is never lost to a logo.
 *
 * The reply says how many and never quotes an address.
 */
import { createAdminClient } from "@/lib/supabase/admin"
import { renderEmail } from "@/lib/notify/templates"
import { emailProvider } from "@/lib/notify/providers/mailgun"
import { reviewUnsubscribeUrl } from "@/lib/notify/unsubscribe"
import { baseUrl as storelibBase } from "@/lib/notify/urls"
import { siteOrigin } from "@/lib/website-builder/site-seo-data"
import { soldOnStorelib } from "./request-rules"
import { readReviewsApp, type ReviewsAppSettings } from "./app-settings"
import { reminderDueAt, requestBlock, requestDueAt, type RequestFacts, type Shipment } from "./request-schedule"
import { signRequest } from "./request-token"
import { sweepReviewUploads } from "./photos-server"
import { sendReviewDigests } from "./digest-server"
import { REQUEST_EMAIL_IDS, reviewRequestEmail } from "./request-email"
import { inEmailLanguage } from "@/lib/emails/words"
import { buyerEmailLanguage } from "@/lib/emails/words-server"
import { buyerChannel } from "@/lib/emails/buyer-channel"
import { loadCustomerEmailCopy, replyAddress } from "@/lib/emails/customer-copy-server"
import { storeIdentity } from "@/lib/store/identity-server"
import { orderStoreUrl } from "@/lib/physical/store-link"
import { loadBrand } from "@/lib/email-campaigns/brand-server"
import { cleanOrigin } from "@/lib/orders/order-source"
import { mediaUrl } from "@/lib/storage/media-url"
import { rotate, startingPoint } from "@/lib/observability/run-rotation"

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any

const ORDER_COLUMNS = "id, creator_id, product_id, buyer_id, buyer_email, buyer_first_name, status, amount_cents, refund_amount_cents, created_at, requires_shipping, checkout_id, source, source_detail"
const LOOKBACK_DAYS = 120
const STORE_PAGE = 1000
const STORE_PAGES = 50
const ORDERS_PER_STORE = 400
const ORDER_PAGES = 5
const MAX_ATTEMPTS = 3

export interface SweepResult {
  stores: number
  planned: number
  sent: number
  reminded: number
  skipped: number
  failed: number
  /** Unclaimed photo uploads and unconfirmed website reviews swept (photos-server). */
  swept?: { uploads: number; drafts: number }
  /** Stores sent a digest of their new website reviews (digest-server). */
  digests?: number
}

const lower = (s: unknown) => (typeof s === "string" ? s.trim().toLowerCase() : "")

/**
 * The stores with the app and its request email on, every one of them, a
 * thousand a read (round 91). It read at most 300, in the table's own order,
 * so the 301st store to turn Reviews on never had a buyer asked.
 */
async function storesAsking(db: Db): Promise<{ creatorId: string; settings: ReviewsAppSettings }[]> {
  const rows: { creator_id: string; reviews: unknown }[] = []
  for (let page = 0; page < STORE_PAGES; page++) {
    const { data, error } = await db.from("store_settings").select("creator_id, reviews").eq("reviews->>enabled", "true").order("creator_id", { ascending: true }).range(page * STORE_PAGE, page * STORE_PAGE + STORE_PAGE - 1)
    if (error) break
    const got = (data ?? []) as { creator_id: string; reviews: unknown }[]
    rows.push(...got)
    if (got.length < STORE_PAGE) break
  }
  return rows.map((r) => ({ creatorId: r.creator_id, settings: readReviewsApp(r.reviews) })).filter((s) => s.settings.enabled && s.settings.request.enabled)
}

/** When each checkout's parcel shipped and was delivered. */
async function shipmentsFor(db: Db, checkoutIds: string[]): Promise<Map<string, Shipment>> {
  const out = new Map<string, Shipment>()
  if (checkoutIds.length === 0) return out
  const [{ data: checkouts }, { data: fulfillments }] = await Promise.all([
    db.from("commerce_checkouts").select("id, delivered_at").in("id", checkoutIds),
    db.from("fulfillments").select("checkout_id, shipped_at, delivered_at, status").in("checkout_id", checkoutIds),
  ])
  for (const c of (checkouts ?? []) as { id: string; delivered_at?: string | null }[]) out.set(c.id, { deliveredAt: c.delivered_at ?? null })
  for (const f of (fulfillments ?? []) as { checkout_id: string; shipped_at?: string | null; delivered_at?: string | null; status?: string | null }[]) {
    if (f.status === "cancelled" || f.status === "failed") continue
    const now = out.get(f.checkout_id) ?? {}
    const earliest = (a?: string | null, b?: string | null) => (a && b ? (a < b ? a : b) : a || b || null)
    out.set(f.checkout_id, { shippedAt: earliest(now.shippedAt, f.shipped_at), deliveredAt: now.deliveredAt || f.delivered_at || null })
  }
  return out
}

interface RequestRow {
  id: string
  creator_id: string
  order_id: string
  product_id: string | null
  email: string
  first_name: string | null
  origin: string | null
  status: string
  due_at: string
  sent_at: string | null
  reminded_at?: string | null
  last_sent_at?: string | null
  attempts: number
}

/** The facts the rule reads, fresh. */
async function factsFor(db: Db, row: RequestRow): Promise<RequestFacts & { product: { id: string; title: string | null; thumbnail_url: string | null } | null; storeName: string | null }> {
  const { data: order } = await db.from("orders").select(ORDER_COLUMNS).eq("id", row.order_id).maybeSingle()
  const o = order as Record<string, any> | null
  const productId = row.product_id ?? o?.product_id ?? null
  const [{ data: product }, { data: creator }, reviewed, suppressed] = await Promise.all([
    productId ? db.from("products").select("id, title, thumbnail_url, status").eq("id", productId).maybeSingle() : Promise.resolve({ data: null }),
    db.from("creators").select("id, user_id, support_email, display_name, slug").eq("id", row.creator_id).maybeSingle(),
    (async () => {
      const byOrder = await db.from("reviews").select("id").eq("order_id", row.order_id).limit(1)
      if ((byOrder.data ?? []).length) return true
      if (o?.buyer_id && productId) {
        const byBuyer = await db.from("reviews").select("id").eq("buyer_id", o.buyer_id).eq("product_id", productId).limit(1)
        if ((byBuyer.data ?? []).length) return true
      }
      if (productId) {
        const byAddress = await db.from("review_authors").select("review_id").eq("creator_id", row.creator_id).eq("email", lower(row.email)).eq("product_id", productId).limit(1)
        if ((byAddress.data ?? []).length) return true
        const same = await db.from("orders").select("id").eq("buyer_email", lower(row.email)).eq("product_id", productId)
        const ids = ((same.data ?? []) as { id: string }[]).map((r) => r.id).filter((id) => id !== row.order_id)
        if (ids.length) {
          const other = await db.from("reviews").select("id").in("order_id", ids).limit(1)
          if ((other.data ?? []).length) return true
        }
      }
      return false
    })(),
    (async () => {
      const { data } = await db.from("email_suppressions").select("scope").eq("email", lower(row.email)).is("lifted_at", null)
      return ((data ?? []) as { scope: string }[]).map((r) => r.scope)
    })(),
  ])
  const p = product as { id: string; title: string | null; thumbnail_url: string | null; status?: string | null } | null
  const c = creator as { user_id?: string | null; support_email?: string | null; display_name?: string | null; slug?: string | null } | null
  let storeName: string | null = null
  try {
    const { data: s } = await db.from("store_settings").select("store_name").eq("creator_id", row.creator_id).maybeSingle()
    storeName = (s as { store_name?: string | null } | null)?.store_name ?? null
  } catch {
    storeName = null
  }
  return {
    order: o,
    productExists: !!p && p.status !== "deleted",
    reviewed,
    sellerUserId: c?.user_id ?? null,
    sellerSupportEmail: c?.support_email ?? null,
    suppressed,
    product: p ? { id: p.id, title: p.title, thumbnail_url: p.thumbnail_url } : null,
    storeName: storeName || c?.display_name || c?.slug || null,
  }
}

/** The store's look for its buyer emails: logo, accent, website, and its own words for the ask. */
interface StoreLook {
  logoUrl: string | null
  accent: string | null
  websiteUrl: string | null
  copy: Awaited<ReturnType<typeof loadCustomerEmailCopy>>
}

async function storeLook(db: Db, creatorId: string): Promise<StoreLook | null> {
  try {
    const [identity, brand, copy, website] = await Promise.all([storeIdentity(db, creatorId).catch(() => null), loadBrand(db, creatorId).catch(() => null), loadCustomerEmailCopy(db, creatorId), orderStoreUrl({ creator_id: creatorId }, { db })])
    /* The logo links the store's live website (lib/physical/store-link.ts), never its creator page; no website, no link. */
    return { logoUrl: identity?.logoUrl ?? brand?.logoUrl ?? null, accent: brand?.accent ?? null, websiteUrl: website || null, copy }
  } catch {
    return null
  }
}

/** The email as the store's own, in the order's language. Null when the store's look could not be read (the engine's plain ask goes instead). */
async function storeAsk(db: Db, row: RequestRow, facts: Awaited<ReturnType<typeof factsFor>>, settings: ReviewsAppSettings, reminder: boolean, page: string, unsubscribe: string | null) {
  const look = await storeLook(db, row.creator_id)
  if (!look) return null
  /* By where it was bought (lib/emails/buyer-channel.ts): the website's language for a website order, English for one on Storelib. */
  const origin = cleanOrigin(facts.order?.source_detail)
  const order = facts.order as { source?: unknown; requires_shipping?: unknown } | null | undefined
  const channel = buyerChannel({ family: order?.requires_shipping ? "physical" : "digital", source: order?.source, surface: origin?.surface, lang: origin?.lang })
  const language = await buyerEmailLanguage(row.creator_id, channel, origin?.lang).catch(() => ({ lang: "en", words: {}, own: true }))
  const id = reminder ? REQUEST_EMAIL_IDS.reminder : REQUEST_EMAIL_IDS.request
  return inEmailLanguage(language.lang, language.words, () =>
    reviewRequestEmail({
      reminder,
      shopName: facts.storeName ?? "",
      logoUrl: look.logoUrl,
      accent: look.accent,
      websiteUrl: look.websiteUrl,
      productTitle: facts.product?.title ?? "",
      productImage: mediaUrl(facts.product?.thumbnail_url ?? null) ?? null,
      firstName: row.first_name,
      pageUrl: page,
      unsubscribeUrl: unsubscribe,
      reminderOn: settings.request.reminder,
      /* The store's words are in its website's language: a buyer who bought in another gets the standard words in theirs. */
      copy: language.own ? look.copy[id] ?? null : null,
    }),
  )
}

/** The email, rendered and sent. True when the provider took it. */
async function sendAsk(db: Db, row: RequestRow, facts: Awaited<ReturnType<typeof factsFor>>, settings: ReviewsAppSettings, reminder: boolean): Promise<"sent" | "retry" | "failed"> {
  const token = signRequest(row.id)
  if (!token) return "failed"
  const base = row.origin || storelibBase()
  const unsubscribe = reviewUnsubscribeUrl(row.order_id)
  /* The footer link on the host the email links to: /api passes through on a website's own host. */
  const unsubscribeHere = unsubscribe ? `${base}${new URL(unsubscribe).pathname}${new URL(unsubscribe).search}` : null
  const own = await storeAsk(db, row, facts, settings, reminder, `${base}/review/${token}`, unsubscribeHere).catch(() => null)
  const rendered = own
    ? { subject: own.subject, html: own.html, text: own.text, fromName: facts.storeName || null, replyTo: replyAddress(facts.sellerSupportEmail) }
    : renderEmail(
        reminder ? "REVIEW_REMINDER" : "REVIEW_REQUEST",
        {
          productTitle: facts.product?.title ?? "",
          productId: facts.product?.id ?? "",
          productImage: facts.product?.thumbnail_url ?? "",
          creatorName: facts.storeName ?? "",
          creatorSupportEmail: facts.sellerSupportEmail ?? "",
          orderId: row.order_id,
          reviewToken: token,
          reminderOn: settings.request.reminder,
        },
        { baseUrl: base, recipientName: row.first_name, unsubscribeUrl: unsubscribeHere, preferencesUrl: null, when: null },
      )
  const headers: Record<string, string> = { "X-Storelib-Notification": reminder ? "REVIEW_REMINDER" : "REVIEW_REQUEST" }
  if (unsubscribeHere) {
    headers["List-Unsubscribe"] = `<${unsubscribeHere}>`
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click"
  }
  const result = await emailProvider().send({
    to: row.email,
    subject: rendered.subject.replace(/[\r\n]+/g, " ").slice(0, 200),
    html: rendered.html,
    text: rendered.text,
    fromName: rendered.fromName ? `${String(rendered.fromName).replace(/["<>\\\r\n]/g, "").slice(0, 60)} via Storelib` : undefined,
    replyTo: rendered.replyTo ?? undefined,
    headers,
    tags: ["storelib-reviews", reminder ? "REVIEW_REMINDER" : "REVIEW_REQUEST"],
    /* The provider's webhook hands this back with delivered, opened and clicked (app/api/webhooks/mailgun), for the Requests tab. */
    variables: { review_request_id: row.id },
    messageId: `<review.${row.id}.${reminder ? 2 : 1}@storelib.com>`,
  })
  if (result.status === "sent" || result.status === "unknown") return "sent"
  return result.status === "retry" ? "retry" : "failed"
}

async function step(db: Db, row: RequestRow, settings: ReviewsAppSettings, reminder: boolean, now: number, out: SweepResult): Promise<void> {
  const facts = await factsFor(db, row)
  const due = reminder ? reminderDueAt(row.sent_at, settings.request) ?? now : Date.parse(row.due_at)
  const block = requestBlock(facts, settings, due, now)
  const from = reminder ? "sent" : "scheduled"
  if (block) {
    const next = block === "reviewed" ? "reviewed" : "skipped"
    await db.from("review_requests").update({ status: next, skip_reason: block, updated_at: new Date(now).toISOString() }).eq("id", row.id).eq("status", from)
    out.skipped++
    return
  }
  /* Claimed before it is sent: a run beside this one finds it moved and leaves it. */
  const to = reminder ? "reminded" : "sent"
  const stamp = new Date(now).toISOString()
  const claim = await db
    .from("review_requests")
    .update({ status: to, ...(reminder ? { reminded_at: stamp } : { sent_at: stamp }), attempts: (row.attempts ?? 0) + 1, updated_at: stamp })
    .eq("id", row.id)
    .eq("status", from)
    .select("id")
  if (!(claim.data ?? []).length) return
  const sent = await sendAsk(db, row, facts, settings, reminder).catch(() => "retry" as const)
  if (sent === "sent") {
    if (reminder) out.reminded++
    else out.sent++
    return
  }
  /* Not sent: back where it was to try again next hour, or failed for good after a few. */
  const giveUp = sent === "failed" || (row.attempts ?? 0) + 1 >= MAX_ATTEMPTS
  await db
    .from("review_requests")
    .update({ status: giveUp ? (reminder ? "reminded" : "failed") : from, ...(reminder ? { reminded_at: null } : { sent_at: null }), ...(giveUp ? { skip_reason: reminder ? "reminder_failed" : "send_failed" } : {}), updated_at: stamp })
    .eq("id", row.id)
  out.failed++
}

/** Plan what is due for one store. */
async function planStore(db: Db, creatorId: string, settings: ReviewsAppSettings, now: number, out: SweepResult): Promise<void> {
  const since = new Date(Math.max(now - LOOKBACK_DAYS * 86_400_000, settings.enabledAt ? Date.parse(settings.enabledAt) : 0)).toISOString()
  /*
    ONLY ORDERS THAT CAN BE DUE, A PAGE AT A TIME (round 91). The newest 400
    were read and only then were the due ones kept; a request is due days
    after the sale, so a store with 400 orders inside that wait read only
    orders not due yet, every hour, and asked nobody. Nothing is due before
    the shorter of the two waits (a parcel's starts when it ships, later
    still), so younger orders are left out of the read, and further pages
    are read while they still bring orders with no request.
  */
  const waitMs = Math.min(settings.request.digitalDays, settings.request.physicalDays) * 86_400_000
  const until = new Date(now - waitMs).toISOString()
  const fresh: Record<string, any>[] = []
  for (let page = 0; page < ORDER_PAGES; page++) {
    const { data, error } = await db.from("orders").select(ORDER_COLUMNS).eq("creator_id", creatorId).gte("created_at", since).lte("created_at", until).order("created_at", { ascending: false }).order("id", { ascending: true }).range(page * ORDERS_PER_STORE, page * ORDERS_PER_STORE + ORDERS_PER_STORE - 1)
    if (error) break
    const got = (data ?? []) as Record<string, any>[]
    const orders = got.filter((o) => o.product_id && typeof o.buyer_email === "string" && o.buyer_email.includes("@"))
    let unasked: Record<string, any>[] = []
    if (orders.length > 0) {
      const { data: had, error: hadError } = await db.from("review_requests").select("order_id").in("order_id", orders.map((o) => o.id))
      if (hadError) break
      const known = new Set(((had ?? []) as { order_id: string }[]).map((r) => r.order_id))
      unasked = orders.filter((o) => !known.has(o.id))
    }
    fresh.push(...unasked)
    /* A page of orders that all have their request: older ones were planned by earlier runs. */
    if (got.length < ORDERS_PER_STORE || unasked.length === 0) break
  }
  if (fresh.length === 0) return
  const ships = await shipmentsFor(db, [...new Set(fresh.filter((o) => o.requires_shipping && o.checkout_id).map((o) => String(o.checkout_id)))])
  let origin: string | null | undefined
  for (const o of fresh) {
    const due = requestDueAt(o, o.checkout_id ? ships.get(String(o.checkout_id)) ?? null : null, settings.request)
    if (due === null || due > now) continue
    /* A website's order is asked on the website's own address. */
    let at: string | null = null
    if (soldOnStorelib(o) === "website") {
      if (origin === undefined) origin = await originOf(db, creatorId)
      at = origin
    }
    const row = {
      creator_id: creatorId,
      order_id: o.id,
      product_id: o.product_id,
      email: lower(o.buyer_email),
      first_name: typeof o.buyer_first_name === "string" ? o.buyer_first_name.trim().slice(0, 80) || null : null,
      origin: at,
      status: "scheduled",
      due_at: new Date(due).toISOString(),
    }
    const { data: made } = await db.from("review_requests").upsert(row, { onConflict: "order_id", ignoreDuplicates: true }).select("*")
    const planned = ((made ?? []) as RequestRow[])[0]
    if (!planned) continue
    out.planned++
    await step(db, planned, settings, false, now, out)
  }
}

async function originOf(db: Db, creatorId: string): Promise<string | null> {
  try {
    const { data } = await db.from("creators").select("slug").eq("id", creatorId).maybeSingle()
    const name = (data as { slug?: string | null } | null)?.slug
    if (!name) return null
    const o = await siteOrigin(creatorId, name)
    return /^https:\/\/[a-z0-9.-]+$/.test(o) ? o : null
  } catch {
    return null
  }
}

/** Reminders due for one store. */
async function remindStore(db: Db, creatorId: string, settings: ReviewsAppSettings, now: number, out: SweepResult): Promise<void> {
  if (!settings.request.reminder) return
  const cutoff = new Date(now - settings.request.reminderDays * 86_400_000).toISOString()
  const { data } = await db.from("review_requests").select("*").eq("creator_id", creatorId).eq("status", "sent").lte("sent_at", cutoff).limit(200)
  for (const row of (data ?? []) as RequestRow[]) await step(db, row, settings, true, now, out)
}

/** Requests planned but not sent (a run that stopped, a send to try again). */
async function retryStore(db: Db, creatorId: string, settings: ReviewsAppSettings, now: number, out: SweepResult): Promise<void> {
  const { data } = await db.from("review_requests").select("*").eq("creator_id", creatorId).eq("status", "scheduled").lte("due_at", new Date(now).toISOString()).limit(100)
  for (const row of (data ?? []) as RequestRow[]) await step(db, row, settings, false, now, out)
}

export async function sweepReviewRequests(opts: { now?: number; budgetMs?: number; db?: Db } = {}): Promise<SweepResult> {
  const db = opts.db ?? createAdminClient()
  const now = opts.now ?? Date.now()
  const started = Date.now()
  const budget = opts.budgetMs ?? 40_000
  const out: SweepResult = { stores: 0, planned: 0, sent: 0, reminded: 0, skipped: 0, failed: 0 }
  /*
    EACH RUN STARTS SOMEWHERE ELSE IN THE LIST (round 91). The stores were
    walked from the top until the time ran out, so the same ones at the top
    were served every hour and the rest never. Now each hour starts at its
    own point (startingPoint) and goes round, so every store is reached
    within a few runs however many there are.
  */
  const stores = rotate(await storesAsking(db), startingPoint(now))
  for (const s of stores) {
    if (Date.now() - started > budget) break
    out.stores++
    try {
      await retryStore(db, s.creatorId, s.settings, now, out)
      await planStore(db, s.creatorId, s.settings, now, out)
      await remindStore(db, s.creatorId, s.settings, now, out)
    } catch (e) {
      console.warn("[reviews] request run stopped for a store:", e instanceof Error ? e.message.slice(0, 120) : "unknown")
    }
  }
  out.swept = await sweepReviewUploads(db, now)
  out.digests = await sendReviewDigests(db, now)
  return out
}

/** A form cannot have one order's link sent more often than this. */
export const ASK_AGAIN_MS = 7 * 86_400_000

/** Why an ask now did not go (lib/reviews/manage SKIP_WORDS says each in the store's words). */
export type AskNowResult = { sent: true } | { sent: false; reason: string }

/**
 * A buyer who typed their address into the website's review form: their own
 * link, now, whatever the schedule says (the form proved nothing, the inbox
 * does). Run after the form has answered (the answer is the same whoever
 * typed what). The request row is made when there is none. Not when the
 * store has its request emails off, not for a request that is done
 * (reviewed, skipped, failed), and not when a link for that order went out
 * in the last seven days, however often the form is sent. The rules still
 * apply (unsubscribed, the store's own order); the schedule and the "too
 * late" rule do not. True when an email went.
 */
export async function askNow(db: Db, creatorId: string, orderId: string, settings: ReviewsAppSettings, nowMs = Date.now()): Promise<boolean> {
  return (await askNowWithReason(db, creatorId, orderId, settings, nowMs)).sent
}

/**
 * The same ask, with why it did not go. `manual` is the store pressing Send
 * under Requests: it may send while the automatic emails are off (the app
 * must be on), the row is marked as sent by hand, and every cap stays: one
 * link an order a week, never to a reviewed, refunded, unsubscribed or own
 * order, and a request that is finished (reviewed, skipped, failed) is not
 * opened again.
 */
export async function askNowWithReason(db: Db, creatorId: string, orderId: string, settings: ReviewsAppSettings, nowMs = Date.now(), opts: { manual?: boolean } = {}): Promise<AskNowResult> {
  if (!settings.enabled) return { sent: false, reason: "app_off" }
  if (!opts.manual && !settings.request.enabled) return { sent: false, reason: "app_off" }
  const { data: order } = await db.from("orders").select(ORDER_COLUMNS).eq("id", orderId).maybeSingle()
  const o = order as Record<string, any> | null
  if (!o || o.creator_id !== creatorId || !o.product_id || typeof o.buyer_email !== "string") return { sent: false, reason: "no_order" }
  let at: string | null = null
  if (soldOnStorelib(o) === "website") at = await originOf(db, creatorId)
  const now = nowMs
  await db
    .from("review_requests")
    .upsert(
      { creator_id: creatorId, order_id: orderId, product_id: o.product_id, email: lower(o.buyer_email), first_name: typeof o.buyer_first_name === "string" ? o.buyer_first_name.trim().slice(0, 80) || null : null, origin: at, status: "scheduled", due_at: new Date(now).toISOString() },
      { onConflict: "order_id", ignoreDuplicates: true },
    )
  const { data: row } = await db.from("review_requests").select("*").eq("order_id", orderId).maybeSingle()
  const r = row as RequestRow | null
  if (!r) return { sent: false, reason: "no_order" }
  if (!["scheduled", "sent", "reminded"].includes(r.status)) return { sent: false, reason: r.status === "reviewed" ? "reviewed" : "done" }
  const last = Math.max(...[r.last_sent_at, r.reminded_at, r.sent_at].map((t) => (t ? Date.parse(t) || 0 : 0)))
  if (last > now - ASK_AGAIN_MS) return { sent: false, reason: "asked_recently" }
  const facts = await factsFor(db, r)
  const block = requestBlock(facts, { enabledAt: null }, now, now)
  if (block) return { sent: false, reason: block }
  const sent = await sendAsk(db, r, facts, settings, false).catch(() => "retry" as const)
  if (sent !== "sent") return { sent: false, reason: "send_failed" }
  const stamp = new Date().toISOString()
  const update = { status: r.status === "scheduled" ? "sent" : r.status, sent_at: r.sent_at ?? stamp, last_sent_at: stamp, attempts: (r.attempts ?? 0) + 1, updated_at: stamp }
  const marked = opts.manual ? await db.from("review_requests").update({ ...update, manual: true }).eq("id", r.id) : null
  /* Before part 215 there is no `manual` column: the same update without it. */
  if (!marked || marked.error) await db.from("review_requests").update(update).eq("id", r.id)
  return { sent: true }
}

/* ── The review page's side: a link, back to its request ─────────────── */

export interface RequestContext {
  request: RequestRow & { review_id: string | null }
  order: Record<string, any> | null
  product: { id: string; title: string | null; slug: string | null; thumbnail_url: string | null; creator_id: string; status?: string | null } | null
  creator: { id: string; user_id: string | null; support_email: string | null; display_name: string | null; slug: string | null } | null
  storeName: string
  settings: ReviewsAppSettings
  /** The review this link already led to, when there is one. */
  review: Record<string, any> | null
}

/** Everything the review page and its routes need, from a request id a token named. Null when it is not one. */
export async function requestContext(db: Db, requestId: string): Promise<RequestContext | null> {
  const { data: request } = await db.from("review_requests").select("*").eq("id", requestId).maybeSingle()
  if (!request) return null
  const r = request as RequestContext["request"]
  const [{ data: order }, { data: product }, { data: creator }, { data: store }] = await Promise.all([
    db.from("orders").select("*").eq("id", r.order_id).maybeSingle(),
    r.product_id ? db.from("products").select("id, title, slug, thumbnail_url, creator_id, status").eq("id", r.product_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from("creators").select("id, user_id, support_email, display_name, slug").eq("id", r.creator_id).maybeSingle(),
    db.from("store_settings").select("*").eq("creator_id", r.creator_id).maybeSingle(),
  ])
  const settings = readReviewsApp((store as { reviews?: unknown } | null)?.reviews)
  let review: Record<string, any> | null = null
  if (r.review_id) review = (await db.from("reviews").select("*").eq("id", r.review_id).maybeSingle()).data ?? null
  if (!review) review = (await db.from("reviews").select("*").eq("order_id", r.order_id).limit(1).maybeSingle()).data ?? null
  const c = creator as RequestContext["creator"]
  const storeName = ((store as { store_name?: string | null } | null)?.store_name || c?.display_name || c?.slug || "the store").trim()
  return { request: r, order: (order as Record<string, any> | null) ?? null, product: (product as RequestContext["product"]) ?? null, creator: c ?? null, storeName, settings, review }
}
