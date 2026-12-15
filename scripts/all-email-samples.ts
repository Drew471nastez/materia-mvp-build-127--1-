/**
 * Every email Storelib sends, written to files for scripts/check-all-emails.mjs
 * to open in Chromium. Drawn by the code that sends each one:
 *
 *   gallery    every entry of /admin/emails (lib/admin/email-gallery.ts): the
 *              sign in codes, every notification type, every store email to
 *              a buyer or a member, the website sign in code
 *   long       every notification type again with long names, a long
 *              unbroken product title and a long address, the values that
 *              push a layout sideways on a phone
 *   branded    every customer notification sent in a community's or a
 *              creator's name, in euros
 *   other      the emails sent outside the engine and the gallery: the free
 *              download, a new review, the refund to the seller, the
 *              buyer's message to the seller, a reply from the contact form,
 *              bookings, a team invite, a handoff, the supplier's order, the
 *              review request in a store's name, a campaign and an automation
 *
 * Each is written as <name>.html, <name>.txt and <name>.json (subject, the
 * From display name and Reply-To when the sender sets them, and the section).
 * A builder that throws is written as <name>.error.
 *
 *   OUT_DIR=<dir> node <bundle of this file>
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { emailGallery, renderGalleryEmail } from "@/lib/admin/email-gallery"
import { DATA_KEYS, renderEmail } from "@/lib/notify/templates"
import { NOTIFICATION_TYPES, type NotificationType } from "@/lib/notify/types"
import { audienceOf } from "@/lib/notify/templates"
import { leadMagnetEmail, reviewNoticeEmail, sellerRefundEmail } from "@/lib/emails/notices"
import { sellerMessageEmail } from "@/lib/receipts/contact"
import { replyEmail } from "@/lib/site-contact/reply"
import { visitorBookingMail, ownerChangeMail } from "@/lib/bookings/emails"
import { teamInviteEmail } from "@/lib/team/invite-email"
import { handoffInviteEmail, handoffAcceptedEmail } from "@/lib/handoff/email"
import { supplierOrderEmail, orderLinkEmail } from "@/lib/physical/email-templates"
import { reviewRequestEmail } from "@/lib/reviews/request-email"
import { messageFor, type Frame } from "@/lib/email-campaigns/queue"
import { newBlock, renderBlocks, type Block } from "@/lib/email-campaigns/blocks"
import { themeOf, type Brand } from "@/lib/email-campaigns/brand"
import { automationEmail } from "@/lib/email-automation"
import { lowStockEmail, sellerCommerceEmail, type SellerCommerceKind } from "@/lib/notify/seller-commerce"

process.env.EMAIL_LINK_SECRET = process.env.EMAIL_LINK_SECRET || "sample-signing-key-for-the-probe"
process.env.AUTOMATION_LINK_SECRET = process.env.AUTOMATION_LINK_SECRET || "sample-automation-key-for-the-probe"

const out = process.env.OUT_DIR || join(process.cwd(), ".all-emails-probe", "out")
mkdirSync(out, { recursive: true })

type Mail = { subject: string; html: string; text: string; fromName?: string | null; replyTo?: string | null }
const index: { name: string; section: string }[] = []

function write(name: string, section: string, build: () => Mail | null) {
  const file = name.replace(/[^a-z0-9-]+/gi, "-").toLowerCase()
  try {
    const m = build()
    if (!m) throw new Error("the builder gave nothing back")
    writeFileSync(join(out, `${file}.html`), m.html)
    writeFileSync(join(out, `${file}.txt`), m.text ?? "")
    writeFileSync(join(out, `${file}.json`), JSON.stringify({ subject: m.subject, fromName: m.fromName ?? null, replyTo: m.replyTo ?? null, section }))
  } catch (e) {
    writeFileSync(join(out, `${file}.error`), String((e as Error)?.stack || e))
  }
  index.push({ name: file, section })
}

/* ── Every gallery entry ─────────────────────────────────────────────── */
for (const g of emailGallery()) write(`g-${g.id}`, `gallery:${g.section}`, () => renderGalleryEmail(g.id))

/* ── Every notification type with values that are long ───────────────── */
const LONG_WORD = "Supercalifragilisticexpialidocious-Lightroom-Presets-Collection-Volume-Two"
const LONG: Record<string, unknown> = {
  storeName: "The Very Long Named Ceramics and Woodworking Studio of Northern Portugal",
  creatorName: "Maria Fernanda Rodrigues da Silva Albuquerque",
  communityName: "The International Association of Sourdough Bakers and Fermenters",
  productTitle: LONG_WORD,
  planName: "Inner circle with weekly calls and the whole archive",
  email: "maria.fernanda.rodrigues.da.silva.albuquerque@a-very-long-domain-name.example",
  customerEmail: "maria.fernanda.rodrigues.da.silva.albuquerque@a-very-long-domain-name.example",
  customerName: "Maria Fernanda Rodrigues da Silva Albuquerque",
  amountCents: 123456789,
  currency: "eur",
  orderNumber: "100000042",
  domain: "shop.the-very-long-named-ceramics-and-woodworking-studio.example",
  reason: "account_closed",
  newEmailMasked: "m***@a-very-long-domain-name.example",
  device: "Chrome 131 on macOS Sequoia",
  location: "Vila Nova de Famalicao, Portugal",
  lines: [
    { title: LONG_WORD, variantName: "Extra large, Midnight blue with gold trim", quantity: 12, amountCents: 99999900, imageUrl: null },
    { title: "Mug", variantName: null, quantity: 1, amountCents: 1500, imageUrl: null },
  ],
  subtotalCents: 100001400,
  discountCents: 1000,
  couponCode: "WINTERSALE2026EXTRALONGCODE",
  netCents: 95000000,
  buyerNote: "Please wrap it as a gift. https://example.com/a/very/long/link/that/has/no/spaces/in/it/at/all/and/keeps/going",
}
function longFor(type: NotificationType): Record<string, unknown> {
  const data: Record<string, unknown> = { ...LONG }
  const day = "2026-12-24T10:00:00Z"
  for (const k of DATA_KEYS[type] ?? []) {
    if (data[k] !== undefined || k.startsWith("tpl") || k.startsWith("brand")) continue
    if (/cents$/i.test(k)) data[k] = 123456789
    else if (/(At|Date|By|Until|Of)$/.test(k)) data[k] = day
    else if (/(count|Count|days|Days)$/.test(k)) data[k] = 12
    else if (/Id$/.test(k)) data[k] = "11111111-1111-4111-8111-111111111111"
    else if (/Slug$/.test(k)) data[k] = "sourdough-bakers"
    else if (/Token$/.test(k)) data[k] = "tok_sample_1234567890"
    else if (/^(is|has|paymentsReady|online|needs|started)/.test(k)) data[k] = true
    else if (/(name|Name)$/.test(k)) data[k] = LONG.customerName
    else if (/(message|excerpt|Text|Line|Description|line\d)$/.test(k)) data[k] = `A long line with ${LONG_WORD} in the middle of it, and then more words after it to wrap.`
    else data[k] = LONG_WORD
  }
  return data
}
for (const t of NOTIFICATION_TYPES) {
  write(`long-${t}`, "long", () => renderEmail(t, longFor(t), { baseUrl: "https://storelib.com", recipientName: LONG.customerName as string, unsubscribeUrl: "https://storelib.com/api/notify/unsubscribe?token=sample", preferencesUrl: "https://storelib.com/app/settings?tab=notifications", when: "24 December 2026 at 10:00" }))
}

/* ── Every customer notification in a community's or creator's name ─── */
for (const t of NOTIFICATION_TYPES) {
  if (audienceOf(t) !== "customer") continue
  const community = t.startsWith("COMMUNITY_")
  write(`brand-${t}`, "branded", () =>
    renderEmail(
      t,
      {
        ...longFor(t),
        productTitle: "Lightroom Presets Vol 2",
        currency: "eur",
        amountCents: 4900,
        brandName: community ? "Makers Club" : "Ana Lopez",
        brandKind: community ? "community" : "creator",
        brandPicture: community ? "mark" : "avatar",
        brandLogoUrl: "https://storelib.com/api/email/img?u=brand.png",
        brandReplyTo: "hello@makers.example",
        brandHost: community ? "club.makers.example" : "",
        brandSlug: community ? "makers" : "",
        communitySlug: "makers",
      },
      { baseUrl: "https://storelib.com", recipientName: "Sam Rivera", unsubscribeUrl: "https://storelib.com/api/notify/unsubscribe?token=sample", preferencesUrl: null, when: null },
    ),
  )
}

/* ── Emails sent outside the engine and the gallery ──────────────────── */
const shop = { kind: "store" as const, name: "Ana's Studio", pictureUrl: null, picture: "logo" as const }
write("o-lead-magnet", "other", () => leadMagnetEmail({ sellerName: "Ana's Studio", productTitle: "Free colour guide", downloadLink: "https://storelib.com/d/sample-token", supportEmail: "hello@anastudio.com" }))
write("o-review-notice", "other", () => reviewNoticeEmail({ productTitle: "Lightroom Presets Vol 2", reviewerName: "Sam Rivera", rating: 4, content: "Lovely presets, the warm ones are my favourite.", link: "https://storelib.com/app/reviews" }))
write("o-seller-refund", "other", () => sellerRefundEmail({ storeName: "Ana's Studio", productTitle: "Lightroom Presets Vol 2", amount: "€49.00", orderDate: "October 10, 2026", refundDate: "October 12, 2026", reason: "Requested by the customer", orderRef: "#1A2B3C4D", buyerEmail: LONG.customerEmail as string, payoutsUrl: "https://storelib.com/app/payouts" }))
write("o-seller-message", "other", () => sellerMessageEmail({ buyerName: "Sam", buyerEmail: "sam@example.com", orderNumber: "#1042", items: ["Lightroom Presets Vol 2", LONG_WORD], message: "Hi, the download link says it expired. Could you send it again?\n\nThanks, Sam", orderLink: "https://storelib.com/app/orders?order=sample" }))
write("o-contact-reply", "other", () => replyEmail({ sender: shop, text: "Hi Sam,\n\nYes, the mugs are dishwasher safe.\n\nAna", original: { name: "Sam Rivera", subject: "Are the mugs dishwasher safe?", message: "Hello, are the mugs dishwasher safe?", created_at: "2026-10-10T12:00:00Z" } }))
const booking = { id: "b-1", startsAt: "2026-12-20T10:00:00Z", endsAt: "2026-12-20T10:30:00Z", visitorTimezone: "Europe/Lisbon", ownerTimezone: "Europe/Bucharest", location: null, sequence: 0 }
for (const kind of ["confirmed", "requested", "moved", "cancelled"] as const) {
  write(`o-booking-${kind}`, "other", () => visitorBookingMail({ kind, title: "Portrait session", booking, hostName: "Ana Lopez", hostEmail: "ana@example.com", visitorEmail: "sam@example.com", manageUrl: "https://storelib.com/booking/manage/sample" }))
}
write("o-booking-owner-moved", "other", () => ownerChangeMail({ kind: "moved", title: "Portrait session", who: "Sam Rivera", booking, previousStart: "2026-12-19T10:00:00Z", link: "https://storelib.com/app/bookings" }))
write("o-team-invite", "other", () => teamInviteEmail({ storeName: "Ana's Studio", inviterName: "Ana Lopez", email: "sam@example.com", link: "https://storelib.com/team/accept?token=sample", days: 7, permissions: [] }))
write("o-handoff-invite", "other", () => handoffInviteEmail({ businessName: "Ana's Studio", email: "sam@example.com", link: "https://storelib.com/handoff/sample", days: 14 }))
write("o-handoff-accepted", "other", () => handoffAcceptedEmail({ businessName: "Ana's Studio", takenBy: "Sam Rivera", keptFounder: true }))
const lines = [{ title: "Wildflower honey", variantName: "500 g", quantity: 2, cents: 3200, imageUrl: null, sku: "HNY-500" }, { title: LONG_WORD, variantName: null, quantity: 1, cents: 6400, imageUrl: null, sku: null }]
write("o-supplier-order", "other", () => supplierOrderEmail({ shopName: "Ana's Studio", orderNumber: "#1042", locationName: "Main warehouse", lines, address: { name: "Sam Rivera", line1: "Strada Lipscani 12", city: "Bucharest", postalCode: "030031", country: "RO" }, buyerEmail: "sam@example.com", deliveryName: "Standard", note: "Gift wrap please", trackingLink: "https://storelib.com/partner/sample" }))
write("o-order-links", "other", () => orderLinkEmail({ shopName: "Ana's Studio", orders: [{ number: "#1042", date: "October 10, 2026", url: "https://anastudio.com/orders/sample", status: "Shipped" }] }))
write("o-review-request-store", "other", () => reviewRequestEmail({ reminder: false, shopName: "Ana's Studio", productTitle: "Lightroom Presets Vol 2", firstName: "Sam", orderNumber: "#1042", pageUrl: "https://anastudio.com/review/sample", unsubscribeUrl: "https://anastudio.com/api/reviews/unsubscribe?t=sample", reminderOn: true }))

/* The seller's emails about an order that ships (lib/physical/jobs-server.ts sends them). */
for (const kind of ["return_requested", "cancel_requested", "order_cancelled", "delivery_exception", "delivery_unconfirmed", "payment_failed"] as SellerCommerceKind[]) {
  write(`o-seller-${kind}`, "other", () =>
    sellerCommerceEmail(
      kind,
      { orderId: "11111111-1111-4111-8111-111111111111", orderNumber: "#1042", buyerReference: "#85737C57", buyerName: "Sam Rivera", buyerEmail: LONG.customerEmail as string, lines: [{ title: LONG_WORD, variantName: "Sage", quantity: 2, imageUrl: null }, { title: "Mug", quantity: 1 }], reason: "It arrived broken", note: "The handle came off in the box.", totalCents: 9300, refundedCents: 0, currency: "ron", carrier: "DHL", trackingNumber: "JD014600006281734201" },
      { baseUrl: "https://storelib.com", preferencesUrl: "https://storelib.com/app/settings?tab=notifications" },
    ),
  )
}
write("o-seller-low-stock", "other", () => lowStockEmail({ shopName: "Ana's Studio", items: [{ title: LONG_WORD, variantName: "Sage", available: 2, threshold: 5 }, { title: "Mug", variantName: null, available: 0, threshold: 3 }], inventoryUrl: "https://storelib.com/app/inventory?filter=low" }))

const brand: Brand = { name: "Ana Pop Studio", logoUrl: "https://storelib.com/api/email/img?u=logo.png", storeUrl: "https://storelib.com/anapop", accent: "#0f766e", address: "12 Harbour Street, Unit 4, Portland, ME 04101, United States" }
const blocks: Block[] = [
  newBlock("rich", { html: "<h2>The autumn presets are here</h2><p>Hi {{first_name}},</p><p>Twelve new presets for warm evening light.</p>" } as Partial<Block>),
  newBlock("button", { label: "Get the autumn pack", url: "https://storelib.com/anapop/autumn-presets" } as Partial<Block>),
  newBlock("product", { productId: "p1", title: "Autumn preset pack", price: "$19.00", imageUrl: "https://storelib.com/api/email/img?u=p1.png", url: "https://storelib.com/anapop/autumn-presets" } as Partial<Block>),
]
write("o-campaign", "other", () => {
  const frame: Frame = {
    subject: "{{first_name}}, the autumn presets are here",
    previewText: "Twelve presets for warm evening light",
    body: renderBlocks(blocks, themeOf(brand)),
    trackOpens: true,
    sender: { creatorId: "c-1", userId: "u-1", name: brand.name, from: `${brand.name} <noreply@storelib.com>`, replyTo: "hello@anapop.studio", avatarUrl: null, username: "anapop", accountEmail: "ana@example.com", planId: "growth", planStatus: "active", blocked: false, brand },
  } as Frame
  const m = messageFor(frame, "11111111-1111-4111-8111-111111111111", { id: "22222222-2222-4222-8222-222222222222", email: "reader@example.com", name: "Maya Chen", subscriber_id: "s-1", tracking_token: "33333333-3333-4333-8333-333333333333" }, "44444444-4444-4444-8444-444444444444")
  return { subject: m.subject, html: m.html, text: m.text, fromName: m.from, replyTo: m.replyTo }
})
write("o-automation", "other", () => ({
  subject: "Getting started, Maya",
  ...automationEmail({
    subject: "Getting started, Maya",
    previewText: "Two steps and you are editing",
    body: "<p>Hi Maya,</p><p>Thank you for buying the <strong>Autumn preset pack</strong>.</p>",
    fromName: "Ana Pop",
    brand: { name: brand.name, logoUrl: null, accent: "#0f766e", storeUrl: brand.storeUrl, address: brand.address },
    unsubscribeToken: "55555555-5555-4555-8555-555555555555",
    because: "customer",
  } as Parameters<typeof automationEmail>[0]),
}))

writeFileSync(join(out, "index.json"), JSON.stringify(index, null, 1))
console.log(`wrote ${index.length} emails to ${out}`)
