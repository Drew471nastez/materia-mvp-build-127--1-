#!/usr/bin/env node
/**
 * Every API route and what it checks (round 85).
 *
 *   node scripts/audit-api-access-r85.mjs            the table, flagged rows first
 *   node scripts/audit-api-access-r85.mjs --flagged  only the rows to read by hand
 *   node scripts/audit-api-access-r85.mjs --json     the same, as JSON
 *   node scripts/audit-api-access-r85.mjs --since 2026-12-01   only routes changed since
 *
 * For each exported handler (GET, POST, PUT, PATCH, DELETE) of every
 * app/api/** /route.ts it reads the handler's own text, plus the module's
 * helpers it calls, and records:
 *
 *   gate     how the caller is identified: user (a session), admin (staff),
 *            secret (cron or bearer secret), signature (a webhook), key (an
 *            agent or API key), token (a link token in the request), or none
 *   bodyFirst  the body is read before the gate runs
 *   admin    the service role client is used
 *   scoped   a query is scoped by an owner column (creator_id, user_id, ...)
 *            or through an ownership helper
 *   limit    a rate limit is applied
 *   checks   the body is validated (zod, typeof, a closed list, a length cap)
 *
 * A row is flagged when a gate is missing on a handler that writes, when the
 * body is read before the gate, or when the service role client is used
 * behind a user gate with no visible owner scope. The flags are where a
 * person reads the route; the verdicts of that reading for round 85 are in
 * REVIEWED below, so a re-run shows what is new.
 */
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { execSync } from "node:child_process"

const ROOT = process.cwd()
const API = join(ROOT, "app/api")

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (name === "route.ts" || name === "route.tsx") out.push(p)
  }
  return out
}

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]

/* How a caller is identified. Order matters only for the label. */
const GATES = [
  ["admin", /\b(requireAdmin|requireStaff|isPlatformAdmin|adminSession|requireAdminSession|isAdmin)\s*\(/],
  ["secret", /\b(requireBearerSecret|matchesSecret|CRON_SECRET|INTERNAL_[A-Z_]*SECRET|REVALIDATE_SECRET|verifyCron\w*)\b/],
  ["signature", /\b(constructEvent\w*|verifyWebhook\w*|verifySignature\w*|timingSafeEqual|createHmac|svix|verifyHmac\w*)\b/],
  ["key", /\b(authenticateAgent|agentFromRequest|resolveToken|hashToken|apiKeyFrom\w*|verifyApiKey|bearerToken\w*)\b/],
  ["user", /\b(resolveSite|routeUser|readUserForRoute|readerForRequest|fullReaderForRequest|strictUserForRequest|requestUserId|currentUserForRequest|fullUserForRequest|readCurrentUser|auth\.getUser|getUser\(|physicalCaller|shopCaller|requireCreator|sessionUserId|signedOutOrRetry|userFor\w*|requireUser\w*|requireSeller\w*|sellerFor\w*|creatorCaller|teamCaller\w*|callerFor\w*|requireTeam\w*|requireMember\w*|withCreator\w*|requireOwner\w*)\b/],
  ["token", /\b(verify\w*Token|readClaim|guestAccess\w*|receiptToken\w*|verifyReceipt\w*|verifyLink\w*|verifyUnsubscribe\w*|verifyOrderLink\w*|downloadAccess\w*|checkGuest\w*|signedLink\w*|verifyAccess\w*|accessLink\w*|siteAccount\w*|siteSession\w*|readSiteSession\w*|buyerSession\w*)\b/],
]
const BODY = /\b(request|req|r)\.(json|formData|text|arrayBuffer)\(\)|\breadBody\(|\breadJson\(|\bparseBody\(/
const ADMIN = /\bcreateAdminClient\(|\bsupabaseAdmin\b|\bserviceClient\(/
const SCOPE = /\.eq\(\s*["'`](creator_id|user_id|owner_id|seller_id|buyer_id|profile_id|author_id|member_id|created_by|business_id|customer_user_id|account_id)["'`]|\.match\(\{\s*(creator_id|user_id|owner_id)|\bowns\w*\(|\bassertOwn\w*\(|\brequireOwn\w*\(|\bownerOf\w*\(|\bcanEdit\w*\(|\bcanManage\w*\(|\bhasAccess\w*\(|\bcheckAccess\w*\(|install\w*For(User|Creator|Owner)\w*\(|\bcaller\.(creatorId|creator\.id|userId)|creator_id:\s*(caller|ctx|creator)|\bscopeTo\w*\(/
const LIMIT = /\brateLimit\(|\buploadRateLimit\(|\breserve\w*Usage\(|\bconsume\w*Credit\w*\(|\bLIMITS\.|\bthrottle\w*\(/
const CHECKS = /\bz\.(object|string|enum)|\.safeParse\(|\.parse\(|typeof [\w.?]+ (===|!==) ["']|\bisUuid\(|\bUUID\.test\(|\.length >|\bincludes\(|\bMAX_\w+/
const WRITES = /\.(insert|update|upsert|delete)\(|\.rpc\(|\.from\(["'`][\w-]+["'`]\)\.(upload|remove|move|copy)|\bsendEmail\w*\(|\bsend\w*Mail\w*\(|stripe\.\w+\.(create|update|del)/

/* Verdicts from reading each flagged route by hand, round 85. "fine: why" or "fixed: commit". */
const REVIEWED = {
  "GET /api/account/preferences": "fine: reads profiles and the newsletter row by the session's own id and email",
  "PATCH /api/account/preferences": "fine: writes profiles by the session's own id, the newsletter by its own email",
  "POST /api/account/welcome": "fine: updates profiles .eq(id, user.id), rate limited per user",
  "POST /api/activity": "fine: ingestBatch writes for the session's own user id, parsed and throttled",
  "GET /api/ai/usage": "fine: websiteCaller names the store, usage read by its creatorId",
  "GET /api/app/orders/[id]/activity": "fine: ownedOrderLines(creatorId, id) before any read of the order's events",
  "PATCH /api/app/reviews/[id]": "fine: sellersReview proves the review is on the caller's store before the write",
  "DELETE /api/app/reviews/[id]": "fine: sellersReview proves the review is on the caller's store before the delete",
  "POST /api/auth/confirm-email": "fine: a 6 digit code mailed to the account, wrong tries counted per account, limited per address",
  "POST /api/auth/signup-attribution": "fine: the row is built from the session's own user, insert ignores duplicates",
  "POST /api/auth/verify-email": "fine: mails only the account's own address, limited per address and per recipient",
  "POST /api/billing/checkout/setup": "fine: moneyCaller(billing, manage), creator read by its creatorId",
  "GET /api/billing/checkout/status": "fine: moneyCaller(billing, view), checkoutSessionBelongsTo the caller's customer",
  "POST /api/billing/customer-portal": "fine: moneyCaller(billing, manage), portal for the caller's own customer",
  "DELETE /api/billing/payment-method": "fine: moneyCaller(billing, manage), Stripe calls on the caller's own customer",
  "POST /api/billing/subscription/create": "fine: moneyCaller(billing, manage), checkout for the caller's own creator row",
  "GET /api/billing/subscription": "fine: moneyCaller(billing, view), creator read by its creatorId",
  "GET /api/bookings/[id]/slots": "fine: readOwnedBooking(user.id, id) through the user's client first",
  "GET /api/community-roles/options": "fine: a signed out visitor sees only server names for products named; signed in, only owned products (hasAccess)",
  "GET /api/community-roles/telegram/join": "fine: hasAccess(viewer, product) before an invite link, limited per user",
  "GET /api/courses/attachments/[id]": "fine: lessonContext gives creator or owner access before a signed link",
  "GET /api/courses/lessons/[id]/captions": "fine: lessonContext access and a path inside the lesson's own folder",
  "GET /api/courses/lessons/[id]/play": "fine: lessonContext access before a signed video link, limited",
  "POST /api/email/upload-image": "fine: requireTeamPermission(marketing), creator by its creatorId, upload limited",
  "GET /api/entitlements": "fine: areaStore(user, website) names the store, plan read by its creatorId",
  "GET /api/explore/interests": "fine: the session's own user id and email",
  "GET /api/google-calendar": "fine: readConnection by the session's own user id",
  "GET /api/home/progress": "fine: readProgressFacts by the session's own user id",
  "POST /api/live": "fine: a public visitor beacon by design: bot and other site refused, throttled per session, a paid order only with its receipt token",
  "POST /api/memberships/[id]/manage": "fine: viewerMembership checks belongsTo(viewer) before any change",
  "POST /api/memberships/[id]/portal": "fine: viewerMembership checks belongsTo(viewer) before a portal",
  "GET /api/memberships/[id]/posts": "fine: viewerMembership checks belongsTo(viewer), feed by grantsAccess",
  "POST /api/memberships/[id]/read": "fine: viewerMembership and canReadMembership, posts limited to the product",
  "GET /api/memberships/files/[postId]/[assetId]": "fine: canReadMembership, asset must be on the post's product, gateDownload",
  "GET /api/notifications/preferences": "fine: by the session's own user id",
  "PUT /api/notifications/preferences": "fine: by the session's own user id, parsed changes only",
  "GET /api/onepage/activity": "fine: onePageActor and page.owner_id === pageOwnerId before the admin reads",
  "GET /api/onepage/stats": "fine: onePageActor and page.owner_id === pageOwnerId before the admin reads",
  "POST /api/physical/checkout/quote": "fine: priceCheckout reads published products of one shop; the admin client reads only that shop's COD fee and cards, limited",
  "GET /api/physical/storefront/shop": "fine: public shop policy only (returns window, free shipping), mine=1 through physicalCaller",
  "GET /api/products/delete": "fine: caller() names the store, previewDelete scoped by its creatorId",
  "POST /api/products/delete": "fine: caller() names the store, deleteOwnProduct scoped by its creatorId",
  "GET /api/products/files/[assetId]/download": "fine: ownerDownload checks the asset is the user's own product's, limited",
  "GET /api/profile/activity": "fine: activityFor honours show_activity and leaves out reviews on another person's profile",
  "GET /api/profile/contributions": "fine: communities the viewer shares with the person, each through sharedPostsPage's member check",
  "PATCH /api/profile/cover": "fine: own profile row, the picture must be in the user's own folder (ownCoverUrl)",
  "PATCH /api/profile/privacy": "fine: own profile row, limited",
  "GET /api/profile/shared-posts": "fine: requireMember(view), only spaces the viewer can see",
  "GET /api/profile/username": "fine: availability only, limited per user",
  "POST /api/push/register": "fixed 009a9c0f4: the database's error text was answered as detail and shown on the phone; ownership is fine (user_id from the session)",
  "PUT /api/reviews/[id]/reply": "fine: sellersReview before the write",
  "DELETE /api/reviews/[id]/reply": "fine: sellersReview before the write",
  "POST /api/reviews/[id]/report": "fine: sellersReview before the report and hide",
  "GET /api/settings/payouts": "fine: moneyCaller(payouts, view)",
  "POST /api/settings/payouts": "fine: moneyCaller(payouts, manage), update by the caller's creator id",
  "POST /api/storage/generate-bundle": "fine: product's creator must be the user's or their team store's, variant on that product",
  "PATCH /api/storage/upload-file": "fine: the asset's product creator must equal the caller's creator",
  "DELETE /api/storage/upload-file": "fine: the asset's product creator must equal the caller's creator",
  "POST /api/storage/upload-video": "fine: path under the user's own id, folder and bucket from closed lists, quota and limit",
  "PUT /api/storage/upload-video": "fine: path under the user's own id, folder and bucket from closed lists, quota and limit",
  "GET /api/stripe/payout-method": "fine: moneyCaller(payouts, view), the caller's own Stripe account",
  "GET /api/team/home": "fine: the session's own seller access and member rows",
  "POST /api/team/leave": "fine: leaveStore(user.id, store) removes only the caller's own membership",
  "GET /api/team": "fine: teamScope, storesOf and actingStore by the session's own user id",
  "POST /api/team/upload-url": "fine: teamUploadPathOk: the acting store's own folder, a bucket the permissions allow, no traversal, no upsert",
  "POST /api/v2/upload/cancel": "fine: asset .eq(uploaded_by, user.id) for the read and the delete",
  "POST /api/v2/upload/prepare": "fine: product.creator_id must equal the caller's creator, reuse only of the user's own pending asset",
  "POST /api/v2/upload/scan": "fine: asset read with .eq(product.creator_id, creator.id)",
  "POST /api/v2/upload/server-upload": "fine: product.creator_id must equal the caller's creator, reuse only of the user's own pending asset",
  "POST /api/website-builder/cart-offers": "fine: websiteCaller names the store, prices read for it",
  "POST /api/website-builder/files": "fine: websiteCaller, path under the store's own creator id",
  "POST /api/website-builder/images/regenerate": "fine: websiteCaller, readImageOrigin scoped by creatorId, AI image limit",
  "GET /api/website-builder/menus": "fine: storeMenusFor(who.creatorId)",
  "PUT /api/website-builder/menus": "fine: writeStoreMenus(who.creatorId), limited",
  "GET /api/website-builder/performance": "fine: websiteCaller(read), read by its creatorId",
  "GET /api/website-builder/site-password": "fine: readSiteAccess(who.creatorId)",
  "POST /api/website-builder/site-password": "fine: saveSiteAccess(who.creatorId), limited",
  "POST /api/website-builder/themes/[installId]/backups/[backupId]/restore": "fine: restoreBackup reads the install through the user's client (websiteInstallCaller), backup by install",
  "GET /api/website-builder/themes/[installId]/backups/[backupId]": "fine: websiteInstallCaller, backup .eq(install_id)",
  "POST /api/website-builder/themes/[installId]/blog/copy-image": "fine: websiteInstallCaller; the fetch refuses private addresses, https only, redirects capped, image checked",
  "PUT /api/website-builder/themes/[installId]/focus": "fine: websiteInstallCaller before the upsert by install",
  "DELETE /api/website-builder/themes/[installId]/github": "fine: the install is the caller's (own) before the delete",
  "GET /api/website-builder/themes/[installId]/performance": "fine: websiteInstallCaller, limited",
  "GET /api/website-builder/themes/[installId]/releases": "fine: websiteInstallCaller, limited",
  "GET /api/website-builder/themes/[installId]/sync-status": "fine: the install is the caller's (own) before the read",
  "GET /api/app/products/[id]/live": "fine: redirects to a published product's public address, nothing private answered",
  "POST /api/auth/account-origin": "fine: tells the sign in form which methods an email has, by design, limited per address",
  "POST /api/auth/unconfirmed-account": "fine: answers only after the right password for an unconfirmed account, limited per address and email",
  "POST /api/auth/validate-reset-token": "fine: an unused, unexpired reset token, limited",
  "GET /api/automations/t/o": "fine: an open pixel by its token",
  "POST /api/cart/prices": "fine: published products of the named shop, a variant only on its own product",
  "POST /api/cart/uploads": "fine: a buyer's photo upload for a published product's store, limited in uploadResponse",
  "POST /api/coupons/validate": "fine: prices a cart from published products, limited",
  "GET /api/domains/resolve": "fine: public host to store mapping for active domains only",
  "GET /api/forms/[id]/public": "fine: a published form, a booking price only for a product of the form's owner",
  "GET /api/forms/[id]/slots": "fine: a published form's free slots, limited",
  "GET /api/health": "fine: a ping and cron freshness, no rows answered",
  "POST /api/memberships/confirm": "fine: needs the subscription's own client secret (matched against Stripe), limited",
  "GET /api/memberships/tax-quote": "fine: a published membership's tax, limited",
  "GET /api/offers/bundles": "fine: productOffers answers published offers only",
  "POST /api/offers/cart": "fine: published products of the named shop, limited",
  "GET /api/offers/quantity-breaks": "fine: productOffers answers published offers only",
  "GET /api/offers": "fine: productOffers answers published offers only",
  "POST /api/onepage/blocks-live": "fine: public fills only, products publicOnly and of the named seller, limited",
  "GET /api/onepage/download/[token]": "fine: serveTokenDownload by an unguessable token",
  "GET /api/onepage/download": "fine: serveTokenDownload by an unguessable token",
  "GET /api/onepage/poll": "fine: the live page's published poll, the visitor's own vote",
  "POST /api/onepage/poll": "fine: one vote per visitor key on a published poll, limited",
  "GET /api/onepage/seller-avatar": "fine: a public avatar",
  "GET /api/physical/storefront/product": "fine: a published physical product",
  "GET /api/products/prices": "fine: published products only, limited",
  "GET /api/receipt/[token]/assets": "fine: the receipt's own token",
  "GET /api/reviews/breakdown": "fine: public star counts",
  "GET /api/reviews/stats": "fine: public review count and average",
  "POST /api/site-account/addresses": "fine: same origin form, the site visitor's own signed session (visitorOfRequest), limited",
  "POST /api/site-account/delete": "fine: same origin form, the site visitor's own signed session, limited",
  "POST /api/site-account/profile": "fine: same origin form, the site visitor's own signed session, limited",
  "GET /api/site-account/wishlist": "fine: the site visitor's own signed session",
  "POST /api/site-account/wishlist": "fine: the site visitor's own signed session, limited",
  "GET /api/store-builder/published": "fine: the published config only, private fields removed (withoutPrivateConfig)",
  "POST /api/store/ga-seen": "fine: records that a GA id was seen, bounded input, limited",
  "GET /api/v1/analytics": "fine: an API key (storeOfApiToken), limited per key",
  "GET /api/website-builder/search": "fine: published products and live pages of one store, limited",
  "DELETE /api/admin/blog/auth": "fine: only clears the admin cookie",
  "POST /api/auth/complete-reset-password": "fine: an unused, unexpired token claimed once, limited",
  "POST /api/auth/exchange-reset-code": "fine: an unused, unexpired code claimed once, limited",
  "POST /api/auth/request-password-reset": "fine: always the same answer, per user hourly cap, limited",
  "POST /api/auth/signup-guard": "fine: counts signups per hashed address by design",
  "POST /api/blog/track": "fine: a view counter for a post id, bots skipped, limited",
  "POST /api/checkout/site/track": "fine: same origin form on the shop's site; the order is mailed only to the buyer's own address, limited",
  "POST /api/client-errors": "fine: an error report, nothing stored for a store",
  "GET /api/email/track": "fine: an open pixel by its tracking token",
  "POST /api/email/unsubscribe": "fine: the subscriber's own unsubscribe token",
  "POST /api/help/contact": "fine: a support message, validated, honeypot, limited",
  "POST /api/newsletter": "fine: Storelib's own newsletter sign up, validated, limited",
  "POST /api/onepage/tip": "fine: starts a public tip checkout, limited",
  "POST /api/perf/beacon": "fine: performance rows behind a daily cap in perf_ingest",
  "POST /api/public/vitals": "fine: web vitals for the host's own site, bots skipped, limited per address and per site each minute",
  "POST /api/security/verify-email": "fine: limited per address before the order is read (d13064027)",
  "GET /api/sites/[siteId]/run": "fine: resolveSite reads the site through the user's own client (RLS) first, so the admin call is on the caller's own site",
  "DELETE /api/sites/[siteId]/run": "fine: resolveSite reads the site through the user's own client (RLS) first, so the admin call is on the caller's own site",
  "POST /api/track/ai-visit": "fine: a platform counter, limited",
  "POST /api/account/app-open": "fine: small JSON read before the session costs nothing; written only after it, by the session's own id",
  "PUT /api/account/appearance": "fine: small JSON validated before the session; written only after it, by the session's own id",
  "POST /api/account/avatar": "fine: ownPhoto checks the photo is the caller's own before the profile is written by their id",
  "POST /api/account/profile-changed": "fine: small JSON read before the session costs nothing; the write is the session's own profile",
  "POST /api/account/time-zone": "fine: validTimeZone checks the zone; written by the session's own id",
  "POST /api/admin/blog/auth": "fine: the login itself; rate limited per address before the body is read",
  "PATCH /api/admin/blog/authors/[id]": "fine: admin gated before any write",
  "POST /api/admin/blog/authors": "fine: admin gated before any write",
  "PATCH /api/admin/blog/seo-settings": "fine: admin gated before any write",
  "POST /api/admin/blog/snippets": "fine: admin gated before any write",
  "POST /api/admin/payment-domains": "fine: admin gated before any write or Stripe call",
  "POST /api/admin/physical-diagnostics": "fine: admin gated before any read",
  "POST /api/admin/sales-trigger": "fine: admin gated before any work",
  "PATCH /api/ai-memory/[id]": "fine: memoryCaller checks the install belongs to the caller's creator before the write",
  "POST /api/ai-memory": "fine: memoryCaller checks the install belongs to the caller's creator before the insert",
  "POST /api/app/community/[id]/chat": "fine: requireCreatorCommunity before any write",
  "POST /api/app/community/[id]/emails/test": "fine: requireCreatorCommunity, closed email kind, rate limited",
  "POST /api/app/community/[id]/join-requests": "fine: requireCreatorCommunity; closed action list",
  "PATCH /api/app/community/[id]/members/[userId]": "fine: requireCreatorCommunity and manageLimit before the write",
  "POST /api/app/community/[id]/moderation": "fine: requireCreatorCommunity; closed action list",
  "PATCH /api/app/community/[id]": "fine: requireCreatorCommunity before the write",
  "POST /api/app/orders/seen": "fine: shopCaller first; ids must be UUIDs and the update is scoped by creator",
  "POST /api/auth/hooks/before-user-created": "fine: the signature over the raw body is the gate; nothing is written before it",
  "POST /api/billing/subscription/cancel": "fine: moneyCaller first; acts on the caller's own subscription",
  "POST /api/billing/subscription/change": "fine: moneyCaller first; plan restricted to growth or pro",
  "POST /api/bookings/external/hook/[provider]/[hook]": "fine: rate limit and size cap before the body; connectionByHook is the gate",
  "POST /api/checkout/access-link": "fine: validated and rate limited; the link is mailed to the buyer's own address only",
  "POST /api/community/[communityId]/moderation/act": "fine: requireMember before any write",
  "POST /api/community/[communityId]/moderation/members": "fine: requireMember before any write",
  "POST /api/contacts/[key]": "fine: requireContacts first; fields cleaned before the write",
  "POST /api/contacts": "fine: requireContacts first; fields cleaned before the insert",
  "POST /api/domains/cleanup": "fine: the secret is in the body and matchesSecret is the gate; nothing runs before it",
  "POST /api/forms/[id]/upload": "fine: content length checked and rate limited before formData; the form token gates the write",
  "POST /api/github/webhook": "fine: size cap, then the signature over the raw body, before any work",
  "POST /api/handoff/[id]": "fine: user and rate limit before the body",
  "POST /api/handoff/claim": "fine: small form, same origin check, then the signed in user",
  "POST /api/handoff": "fine: user and rate limit before the body",
  "POST /api/memberships/checkout": "fine: public checkout; the body is validated before any write",
  "POST /api/memberships/unsubscribe": "fine: rate limited; the token names the membership",
  "POST /api/onboarding/finalize": "fine: claimStoreHandle validates the handle; bearer fallback goes through auth.getUser",
  "POST /api/onepage/access": "fine: public; validated and rate limited",
  "POST /api/onepage/email-capture": "fine: public; validated and rate limited",
  "POST /api/onepage/lead-magnet": "fine: public; validated and rate limited",
  "POST /api/onepage/leads": "fine: public; validated and rate limited",
  "POST /api/onepage/rsvp": "fine: public; validated and rate limited",
  "POST /api/onepage/track": "fine: public beacon; validated, UUID checks",
  "POST /api/payments/[action]": "fixed e8188c7c6: the identity document upload is read only after paymentsCreator answers",
  "POST /api/payouts-sheet": "fine: the signed link in the body is the gate",
  "POST /api/physical/checkout": "fine: public checkout, rate limited; abandon keyed by clientKey",
  "POST /api/physical/locations": "fine: readLocation cleans the body before the write",
  "POST /api/physical/order-status/[token]/cancel": "fine: token shape checked by regex and rate limited before the order is read",
  "POST /api/physical/order-status/[token]/return": "fine: token shape checked by regex and rate limited before the order is read",
  "POST /api/physical/shipping/profiles": "fine: name cut to 80 characters before the write",
  "PATCH /api/profile/username": "fine: user and rate limit before the body",
  "POST /api/purchases/claim": "fine: token or UUID checked; a signed in user is required",
  "POST /api/purchases/verify": "fine: receipt tokens checked and length capped before any read",
  "POST /api/push/web": "fine: validSubscription checks the subscription before it is stored",
  "POST /api/receipt/remember": "fine: receipt token checked and rate limited",
  "POST /api/revalidate": "fine: the product is looked up by slug and the caller's creator id before any cache is cleared",
  "PATCH /api/reviews/[id]": "fine: checkReviewInput and ownReview before the update",
  "POST /api/reviews/confirm": "fine: rate limited; the signed token names the review",
  "POST /api/reviews/photo": "fine: rate limited; the draft token names the review",
  "POST /api/reviews/site": "fine: rate limited; the token names the review",
  "POST /api/security/confirm-device": "fine: the code is the gate, rate limited",
  "POST /api/site-account/verify": "fine: same origin form, rate limited",
  "POST /api/site-password": "fine: same origin form, rate limited",
  "POST /api/sites/[siteId]/restore": "fine: restoreVersion reads the version through the user's own client (RLS), so a stranger finds nothing to restore",
  "POST /api/store-builder/apply-theme-globally": "fine: preset from a closed list; writes only the caller's own page configs by creator id",
  "PUT /api/store-builder": "fine: writes scoped by creator id; a productId that is not theirs only clears that product's cache tag, no read or write",
  "POST /api/subscribe": "fine: public sign up; email validated and rate limited per address and email",
  "POST /api/subscribers": "fine: public sign up; email validated and rate limited; creator must exist",
  "POST /api/team/join": "fine: same origin form; decline and accept each rate limited; accept needs the signed in user",
  "POST /api/team/join/switch": "fine: same origin form; reads the invite only to pick the sign in page, signs out the caller's own session",
  "POST /api/track-event": "fine: body capped by readBody; closed event list; collectFrom checks the creator and product",
  "POST /api/webhooks/marketing/[provider]": "fine: rate limited and size capped before the body; token and signature checked by receiveMarketingWebhook",
  "POST /api/website-builder/contact": "fine: handleContact validates; rate limited per visitor and per inbox before any mail",
  "POST /api/website-builder/subscribe": "fine: email validated, honeypot, rate limited, creator must exist and not be banned",
  "POST /api/website-builder/supabase/projects": "fine: ownInstall checks the install before the token or the project is used",
  "POST /api/wishlist": "fixed cd071af5d: guest saves rate limited per address and the product id must be a uuid",
}

/*
 * A gate that lives in a library: an imported function whose own body (or
 * a function it imports, two levels down) identifies the caller. Learned
 * from the code, so a new helper is seen without editing this list.
 */
const libCache = new Map()
function resolveImport(fromFile, spec) {
  let base
  if (spec.startsWith("@/")) base = join(ROOT, spec.slice(2))
  else if (spec.startsWith(".")) base = join(fromFile, "..", spec)
  else return null
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    try {
      if (statSync(base + ext).isFile()) return base + ext
    } catch {}
  }
  return null
}
function importsOf(file, src) {
  const out = []
  for (const m of src.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    const target = resolveImport(file, m[2])
    if (!target) continue
    for (const part of m[1].split(",")) {
      const [orig, local] = part.trim().replace(/^type\s+/, "").split(/\s+as\s+/)
      if (orig) out.push({ local: (local || orig).trim(), name: orig.trim(), file: target })
    }
  }
  return out
}
function exportedBody(src, name) {
  const re = new RegExp(`(export\\s+)?(async\\s+)?function\\s+${name}\\b|(export\\s+)?const\\s+${name}\\s*=`)
  const m = re.exec(src)
  if (!m) return null
  const rest = src.slice(m.index)
  const end = /\n(export\s|\}\n\n)/.exec(rest.slice(1))
  return end ? rest.slice(0, end.index + 3) : rest
}
function libGate(file, name, depth = 0) {
  const key = `${file}#${name}`
  if (libCache.has(key)) return libCache.get(key)
  libCache.set(key, null)
  let src
  try { src = readFileSync(file, "utf8") } catch { return null }
  const body = exportedBody(src, name)
  let found = null
  if (body) {
    for (const [label, re] of GATES) if (re.test(body)) { found = label; break }
    if (!found && depth < 3) {
      for (const local of new Set([...body.matchAll(/\b([a-zA-Z_]\w*)\s*\(/g)].map((x) => x[1]))) {
        if (local === name || !new RegExp(`function\\s+${local}\\b|const\\s+${local}\\s*=`).test(src)) continue
        found = libGate(file, local, depth + 1)
        if (found) break
      }
    }
    if (!found && depth < 3) {
      for (const imp of importsOf(file, src)) {
        if (new RegExp(`\\b${imp.local}\\s*\\(`).test(body)) {
          found = libGate(imp.file, imp.name, depth + 1)
          if (found) break
        }
      }
    }
  }
  libCache.set(key, found)
  return found
}

function handlerText(src, method) {
  const re = new RegExp(`export\\s+(async\\s+)?function\\s+${method}\\b|export\\s+const\\s+${method}\\s*=`)
  const m = re.exec(src)
  if (!m) {
    const alias = new RegExp(`export\\s*\\{[^}]*\\b(\\w+)\\s+as\\s+${method}\\b`).exec(src)
    if (alias) return handlerText(src.replace(new RegExp(`function\\s+${alias[1]}\\b`), `export function ${method}`), method)
    if (new RegExp(`export\\s*\\{[^}]*\\b${method}\\b`).test(src)) return { text: src, start: 0 }
    return null
  }
  /* To the next top level export, or the end. */
  const rest = src.slice(m.index + m[0].length)
  const next = /\nexport\s/.exec(rest)
  return { text: m[0] + (next ? rest.slice(0, next.index) : rest), start: m.index }
}

/* The module's own helpers a handler calls, one level deep, so `const caller = await gate()` counts. */
function withLocalHelpers(src, text) {
  let out = text
  const called = new Set([...text.matchAll(/\b([a-zA-Z_]\w*)\s*\(/g)].map((m) => m[1]))
  for (const name of called) {
    const def = new RegExp(`(^|\\n)(async\\s+)?function\\s+${name}\\b[\\s\\S]*?\\n\\}`).exec(src) || new RegExp(`(^|\\n)const\\s+${name}\\s*=\\s*(async\\s*)?\\([\\s\\S]*?\\n\\}`).exec(src)
    if (def && !text.includes(def[0])) out += "\n" + def[0]
  }
  return out
}

function firstIndex(text, re) {
  const m = re.exec(text)
  return m ? m.index : -1
}

function audit(file) {
  const src = readFileSync(file, "utf8")
  /* Imported gates, as extra patterns for this file. */
  const libGates = []
  for (const imp of importsOf(file, src)) {
    const label = libGate(imp.file, imp.name)
    if (label) libGates.push([label, new RegExp(`\\b${imp.local}\\s*(<[^()]*>)?\\s*\\(`)])
  }
  const ALL = [...GATES, ...libGates]
  const rel = relative(ROOT, file)
  const rows = []
  for (const method of METHODS) {
    const h = handlerText(src, method)
    if (!h) continue
    const own = h.text
    const text = withLocalHelpers(src, own)
    const gates = [...new Set(ALL.filter(([, re]) => re.test(text)).map(([n]) => n))]
    let gateAt = Infinity
    for (const [, re] of ALL) {
      const i = firstIndex(own, re)
      if (i >= 0 && i < gateAt) gateAt = i
    }
    /* A local helper that holds the gate, called before the body is read. */
    for (const m of own.matchAll(/\b([a-zA-Z_]\w*)\s*\(/g)) {
      const def = new RegExp(`(^|\\n)(async\\s+)?function\\s+${m[1]}\\b[\\s\\S]*?\\n\\}`).exec(src)
      if (def && ALL.some(([, re]) => re.test(def[0])) && m.index < gateAt) gateAt = m.index
    }
    const bodyAt = firstIndex(own, BODY)
    const row = {
      route: rel.replace(/^app\//, "/").replace(/\/route\.tsx?$/, ""),
      method,
      gate: gates.join("+") || "none",
      bodyFirst: bodyAt >= 0 && gates.length > 0 && bodyAt < gateAt,
      admin: ADMIN.test(text),
      scoped: SCOPE.test(text),
      limit: LIMIT.test(text),
      checks: CHECKS.test(text),
      writes: WRITES.test(text),
      reads: bodyAt >= 0,
    }
    const flags = []
    if (row.gate === "none" && row.writes) flags.push("writes with no gate")
    if (row.gate === "none" && row.admin && !row.writes) flags.push("service role read with no gate")
    if (row.bodyFirst) flags.push("body before gate")
    if (row.gate === "user" && row.admin && !row.scoped) flags.push("service role behind a user gate, no owner scope seen")
    if (row.reads && !row.checks && row.writes) flags.push("body not validated")
    row.flags = flags
    const key = `${method} ${row.route}`
    row.review = REVIEWED[key] ?? null
    rows.push(row)
  }
  return rows
}

const args = process.argv.slice(2)
let files = walk(API).sort()
const sinceAt = args.indexOf("--since")
if (sinceAt >= 0) {
  const since = args[sinceAt + 1]
  const changed = new Set(execSync(`git log --since=${since} --name-only --format= -- app/api`, { encoding: "utf8" }).split("\n").filter(Boolean).map((p) => join(ROOT, p)))
  files = files.filter((f) => changed.has(f))
}
const rows = files.flatMap(audit)
const flagged = rows.filter((r) => r.flags.length)

if (args.includes("--json")) {
  console.log(JSON.stringify(args.includes("--flagged") ? flagged : rows, null, 2))
} else {
  const show = args.includes("--flagged") ? flagged : [...flagged, ...rows.filter((r) => !r.flags.length)]
  const yn = (b) => (b ? "y" : ".")
  console.log("method  gate              body1st admin scoped limit checks  route  [flags] {review}")
  for (const r of show) {
    console.log(`${r.method.padEnd(7)} ${r.gate.padEnd(17)} ${yn(r.bodyFirst).padEnd(7)} ${yn(r.admin).padEnd(5)} ${yn(r.scoped).padEnd(6)} ${yn(r.limit).padEnd(5)} ${yn(r.checks).padEnd(6)}  ${r.route}${r.flags.length ? `  [${r.flags.join("; ")}]` : ""}${r.review ? `  {${r.review}}` : ""}`)
  }
  const by = (f) => flagged.filter((r) => r.flags.includes(f)).length
  console.log(`\n${files.length} route files, ${rows.length} handlers, ${flagged.length} flagged`)
  for (const f of ["writes with no gate", "service role read with no gate", "body before gate", "service role behind a user gate, no owner scope seen", "body not validated"]) console.log(`  ${f}: ${by(f)}`)
  console.log(`  flagged and not yet reviewed: ${flagged.filter((r) => !r.review).length}`)
}
