/**
 * Every email Storelib sends, round 92. The owner: "make sure all the emails
 * are operational", "no shifted layouts, on any platform and any sender",
 * "make sure the notifications are sent".
 *
 *   markup      every email in /admin/emails (sign in codes, every
 *               notification type, every store email to a buyer or member)
 *               and every notification again with long values: tables and
 *               inline styles, no flex or grid Outlook drops, a language, a
 *               colour scheme, a column of 600px at most, pictures with alt
 *               and a size, absolute links, a plain text part, nothing that
 *               reads "undefined"
 *   money       an amount is written in the currency it was paid in, never
 *               dollars by default, and not at all with no currency
 *   senders     a creator's notice is Storelib's; a member's email is the
 *               community's or the creator's by name with their Reply-To;
 *               a review request is the seller's
 *   the gallery its community and membership previews were "from Sam Rivera"
 *               with a logo at https://storelib.com, a broken picture
 *   links       the seller's refund email's View payouts went to
 *               /dashboard/payouts, which is no page
 *   sent        the seller's new review email was a promise left running
 *               after the route answered, which Vercel freezes; it now goes
 *               in after()
 *   triggered   every notification type is planned by a workflow, or is
 *               named here with where it is sent instead
 *
 * The same emails are opened in Chromium and measured at 375 and 600 by
 * scripts/check-all-emails.mjs.
 *
 * Run with:  npm run test:push
 */
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { readCode } from "./_source"
import { emailGallery, renderGalleryEmail } from "../lib/admin/email-gallery"
import { DATA_KEYS, renderEmail, audienceOf } from "../lib/notify/templates"
import { NOTIFICATION_TYPES, type NotificationType } from "../lib/notify/types"
import { sellerRefundEmail } from "../lib/emails/notices"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 400)}`}`)
  }
}
const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), "utf8")

/* ── What every email's markup must be ─────────────────────────────────── */

const JUNK = /\bundefined\b|\bNaN\b|\[object |\{\{\s*[a-z_]+\s*\}\}/
const visible = (html: string) => html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ")

/** The problems with one email, empty when it is sound. */
function problems(m: { subject: string; html: string; text: string }): string[] {
  const out: string[] = []
  const { html, text } = m
  if (!m.subject || JUNK.test(m.subject)) out.push(`subject: ${m.subject}`)
  if (!/<table\b/i.test(html)) out.push("no tables")
  const inline = [...html.matchAll(/\sstyle="([^"]*)"/gi)].map((x) => x[1])
  const flexy = inline.find((s) => /display\s*:\s*(inline-)?(flex|grid)\b|\bgrid-template|\bflex(-direction|-wrap)?\s*:/i.test(s))
  if (flexy) out.push(`flex or grid: ${flexy.slice(0, 80)}`)
  if (/<script\b|\son[a-z]+\s*=\s*["']|javascript:|<link\b[^>]*stylesheet|@import|fonts\.googleapis/i.test(html)) out.push("script, handler or external style")
  if (!/<html[^>]*\slang="[a-z]{2}/i.test(html)) out.push("no language")
  if (!/color-scheme/i.test(html)) out.push("no colour scheme")
  const widths = inline.flatMap((s) => [...s.matchAll(/(?:^|;)\s*max-width\s*:\s*(\d+)px/gi)].map((x) => Number(x[1])))
  if (!widths.length || Math.max(...widths) > 600) out.push(`column ${widths.length ? Math.max(...widths) : "none"}`)
  if (Buffer.byteLength(html) >= 102 * 1024) out.push(`clipped by Gmail: ${Buffer.byteLength(html)} bytes`)
  const badImg = [...html.matchAll(/<img\b[^>]*>/gi)].map((x) => x[0]).filter((i) => !/\swidth="1"/.test(i)).find((i) => !/\salt="/i.test(i) || !/\ssrc="https:\/\//i.test(i) || !/\s(width|height)="\d+"/i.test(i))
  if (badImg) out.push(`picture: ${badImg.slice(0, 120)}`)
  const badLink = [...html.matchAll(/\shref="([^"]*)"/gi)].map((x) => x[1].replace(/&amp;/g, "&")).find((h) => !/^(https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/|$|\?|#)|mailto:|tel:)/i.test(h) || /undefined|null\b/.test(h))
  if (badLink !== undefined) out.push(`link: ${badLink}`)
  if (text.trim().length <= 40 || /<(p|div|table|td|a|br)\b/i.test(text)) out.push("no plain text part")
  if (JUNK.test(text) || JUNK.test(visible(html))) out.push(`reads: ${(text.match(JUNK) || visible(html).match(JUNK) || [])[0]}`)
  return out
}

console.log("\nEvery email in /admin/emails")
const gallery = emailGallery()
check("the gallery lists every notification type", NOTIFICATION_TYPES.every((t) => gallery.some((g) => g.id === `notify:${t}`)))
check("and the store's emails to buyers and members, and the sign in codes", gallery.filter((g) => g.section === "business").length >= 20 && gallery.some((g) => g.id === "auth:verify"), gallery.length)
const bad: Record<string, string[]> = {}
for (const g of gallery) {
  let m: { subject: string; html: string; text: string } | null = null
  try {
    m = renderGalleryEmail(g.id)
  } catch (e) {
    bad[g.id] = [`threw: ${(e as Error).message}`]
    continue
  }
  if (!m) {
    bad[g.id] = ["drew nothing"]
    continue
  }
  const p = problems(m)
  if (p.length) bad[g.id] = p
}
check(`all ${gallery.length} draw sound email markup`, Object.keys(bad).length === 0, bad)

console.log("\nEvery notification with long names, a long unbroken title and a long address")
const LONG_WORD = "Supercalifragilisticexpialidocious-Lightroom-Presets-Collection-Volume-Two"
const LONG_NAME = "Maria Fernanda Rodrigues da Silva Albuquerque"
function longFor(type: NotificationType, currency = "eur"): Record<string, unknown> {
  const data: Record<string, unknown> = {
    productTitle: LONG_WORD,
    customerName: LONG_NAME,
    customerEmail: "maria.fernanda.rodrigues.da.silva.albuquerque@a-very-long-domain-name.example",
    storeName: "The Very Long Named Ceramics and Woodworking Studio of Northern Portugal",
    amountCents: 123456789,
    currency,
    lines: [{ title: LONG_WORD, variantName: "Extra large", quantity: 12, amountCents: 99999900, imageUrl: null }],
  }
  for (const k of DATA_KEYS[type] ?? []) {
    if (data[k] !== undefined || k.startsWith("tpl") || k.startsWith("brand")) continue
    if (/cents$/i.test(k)) data[k] = 4900
    else if (/(At|Date|By|Until|Of)$/.test(k)) data[k] = "2026-12-24T10:00:00Z"
    else if (/(count|Count|days|Days)$/.test(k)) data[k] = 12
    else if (/Id$/.test(k)) data[k] = "11111111-1111-4111-8111-111111111111"
    else if (/Slug$/.test(k)) data[k] = "bakers"
    else if (/Token$/.test(k)) data[k] = "tok_sample_1234567890"
    else if (/^(is|has|paymentsReady|online|needs|started)/.test(k)) data[k] = true
    else if (/(name|Name)$/.test(k)) data[k] = LONG_NAME
    else data[k] = LONG_WORD
  }
  return data
}
const ctx = { baseUrl: "https://storelib.com", recipientName: LONG_NAME, unsubscribeUrl: "https://storelib.com/api/notify/unsubscribe?token=t", preferencesUrl: "https://storelib.com/app/settings?tab=notifications", when: null }
const badLong: Record<string, string[]> = {}
for (const t of NOTIFICATION_TYPES) {
  const p = problems(renderEmail(t, longFor(t), ctx))
  if (p.length) badLong[t] = p
}
check(`all ${NOTIFICATION_TYPES.length} draw sound email markup`, Object.keys(badLong).length === 0, badLong)

/* ── Money ─────────────────────────────────────────────────────────────── */

console.log("\nAn amount is in the currency it was paid in")
const withMoney = NOTIFICATION_TYPES.filter((t) => (DATA_KEYS[t] ?? []).includes("amountCents") && (DATA_KEYS[t] ?? []).includes("currency"))
check("a dozen and more notifications write an amount", withMoney.length >= 12, withMoney.length)
const dollars = withMoney.filter((t) => {
  const m = renderEmail(t, { ...longFor(t, "eur"), amountCents: 4900 }, ctx)
  return /\$/.test(m.text) || /\$/.test(visible(m.html))
})
check("paid in euros, none writes a dollar sign", dollars.length === 0, dollars)
const euros = withMoney.filter((t) => {
  const m = renderEmail(t, { ...longFor(t, "eur"), amountCents: 4900 }, ctx)
  return /€49\.00|49\.00\s?€/.test(m.text)
})
check("  and the ones that state the amount write €49.00", euros.length >= 8, { stated: euros.length, of: withMoney.length })
const yen = renderEmail("NEW_SALE", { ...longFor("NEW_SALE", "jpy"), amountCents: 2500, lines: [] }, ctx)
check("a yen sale is ¥2,500, never ¥25", /¥2,500/.test(yen.text) && !/¥25(\.|\b)(?!,)/.test(yen.text), yen.text.split("\n").slice(0, 3))
const guessed = withMoney.filter((t) => {
  const d = longFor(t, "")
  delete d.currency
  const m = renderEmail(t, { ...d, amountCents: 4900 }, ctx)
  return /\$\s?49|49\.00/.test(m.text)
})
check("with no currency known, no amount is written as a guess", guessed.length === 0, guessed)

/* ── Who an email is from ──────────────────────────────────────────────── */

console.log("\nWho each email is from")
const creatorTypes = NOTIFICATION_TYPES.filter((t) => audienceOf(t) === "creator")
const notStorelib = creatorTypes.filter((t) => {
  const m = renderEmail(t, { ...longFor(t), brandName: "Makers Club", brandReplyTo: "hello@makers.example" }, ctx)
  return m.fromName !== null || m.replyTo !== null
})
check("a creator's own notice is Storelib's, even with a brand in its data", notStorelib.length === 0, notStorelib)
const member = renderEmail("COMMUNITY_WELCOME", { ...longFor("COMMUNITY_WELCOME"), brandName: "Makers Club", brandKind: "community", brandReplyTo: "hello@makers.example", brandSlug: "makers", communitySlug: "makers" }, { ...ctx, preferencesUrl: null })
check("a member's email is the community's by name, replying to it", member.fromName === "Makers Club" && member.replyTo === "hello@makers.example" && member.fromNameExact === true, { fromName: member.fromName, replyTo: member.replyTo })
check("  and its footer says it was sent by the community through Storelib", /Sent by Makers Club through Storelib/.test(member.html))
const plan = renderEmail("MEMBERSHIP_STARTED", { ...longFor("MEMBERSHIP_STARTED"), brandName: "Ana Lopez", brandKind: "creator", brandReplyTo: "ana@example.com" }, { ...ctx, preferencesUrl: null })
check("a membership's email is the creator's", plan.fromName === "Ana Lopez" && plan.replyTo === "ana@example.com")
const ask = renderEmail("REVIEW_REQUEST", { ...longFor("REVIEW_REQUEST"), creatorName: "Loudlib", creatorSupportEmail: "hello@loudlib.com" }, ctx)
check("a review request is the seller's ask, replying to the seller", ask.fromName === "Loudlib" && ask.replyTo === "hello@loudlib.com", { fromName: ask.fromName, replyTo: ask.replyTo })
const injected = renderEmail("COMMUNITY_WELCOME", { ...longFor("COMMUNITY_WELCOME"), brandName: 'Evil" <x@y.z>\r\nBcc: a@b.c', brandKind: "community" }, ctx)
check("a sender name cannot break the From header", !!injected.fromName && !/["<>\r\n]/.test(injected.fromName), injected.fromName)

/* ── The gallery's own sample ──────────────────────────────────────────── */

console.log("\nThe gallery's member emails")
const welcome = renderGalleryEmail("notify:COMMUNITY_WELCOME")!
check("a community's email is from the community, not a person's name", /Makers Club/.test(welcome.html) && !/alt="Sam Rivera"/.test(welcome.html))
check("  with no picture at Storelib's home page", !/_next\/image\?url=%2F&/.test(welcome.html) && !/src="https:\/\/storelib\.com"/.test(welcome.html))
const started = renderGalleryEmail("notify:MEMBERSHIP_STARTED")!
check("a membership's email is from the creator", /Ana Lopez/.test(started.html) && !/_next\/image\?url=%2F&/.test(started.html))

/* ── Links that open a page ────────────────────────────────────────────── */

console.log("\nThe seller's refund email")
const email = readCode("lib/email.tsx")
check("View payouts opens Payouts in the app", /payoutsUrl:\s*buildUrl\("\/app\/payouts"/.test(email) && !/\/dashboard\/payouts/.test(email))
check("  a page that exists", existsSync(join(root, "app/(storelib)/app/payouts")) && !existsSync(join(root, "app/(storelib)/dashboard/payouts")))
const refund = sellerRefundEmail({ storeName: "Loudlib", productTitle: "Presets", amount: "€29.00", orderDate: "Oct 1, 2026", refundDate: "Oct 2, 2026", reason: "Asked", orderRef: "#1A2B", buyerEmail: "sam@example.com", payoutsUrl: "https://storelib.com/app/payouts" })
check("  and the email carries it, in the button and the plain text", refund.html.includes('href="https://storelib.com/app/payouts"') && refund.text.includes("https://storelib.com/app/payouts"))

/* ── Sent, not dropped ─────────────────────────────────────────────────── */

console.log("\nThe seller's new review email")
const reviews = readCode("app/api/reviews/route.ts")
check("goes in after(), so Vercel does not freeze it with the answer", /const tellByEmail = \(\) =>\s*sendReviewNotificationEmail\(admin,/.test(reviews) && /after\(tellByEmail\)/.test(reviews))
check("  outside a request it is sent in place, awaited", /catch \{\s*await tellByEmail\(\)\s*\}/.test(reviews))
check("  and is never a promise left running", (reviews.match(/sendReviewNotificationEmail\(/g) ?? []).length === 1)
check("  its result is kept on the bell's row, sent or the error", /email_sent_at/.test(reviews) && /email_error: result\.error/.test(reviews))

/* ── Every notification is planned somewhere ───────────────────────────── */

console.log("\nEvery notification type is triggered")
const workflows = readdirSync(join(root, "lib/notify/workflows")).filter((f) => f.endsWith(".ts")).map((f) => read(`lib/notify/workflows/${f}`)).join("\n")
/* Sent outside the workflows, each with where. */
const ELSEWHERE: Record<string, { file: string; why: string }> = {
  VERIFY_EMAIL: { file: "lib/auth/email-code.ts", why: "the sign up code is sent at once by the auth route" },
  DIGITAL_PRODUCT_ACCESS: { file: "lib/emails/customer-list.ts", why: "the receipt carries the download (emailSentElsewhere)" },
  PAYOUT_RESTRICTED: { file: "lib/stripe/connect-webhook.ts", why: "payouts paused by Stripe are told as PAYOUT_ACTION_REQUIRED, reason payouts_paused" },
}
const unplanned = NOTIFICATION_TYPES.filter((t) => !new RegExp(`["'\`]${t}["'\`]`).test(workflows) && !ELSEWHERE[t])
check("each is planned by a workflow, or named with where it goes instead", unplanned.length === 0, unplanned)
for (const [t, e] of Object.entries(ELSEWHERE)) {
  const src = read(e.file)
  const ok = t === "PAYOUT_RESTRICTED" ? /payouts_paused/.test(src) && /payout\.action_required/.test(src) : src.includes(t)
  check(`  ${t}: ${e.why}`, ok)
}
const engine = read("lib/notify/engine.ts")
check("a failed send is tried again by the engine with a limit, not dropped", /max_attempts|maxAttempts/.test(engine) && /rescheduleJob/.test(engine))

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
