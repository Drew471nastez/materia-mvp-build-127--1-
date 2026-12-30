/**
 * ===========================================================================
 *  THE COMMERCE JOURNEY HARNESS
 * ===========================================================================
 * One Storelib, in a process: the real route handlers and server modules,
 * over an in-memory PostgREST (./postgrest.ts, with the SQL's defaults, keys
 * and the commerce functions ported in ./rpcs.ts), a GoTrue that knows the
 * journey's people, a Mailgun mailbox, and a Stripe world (./stripe-fake.ts)
 * whose webhooks are signed and delivered to the real webhook route.
 *
 *   const j = await Journey.start()
 *   const seller = await j.signUp("maker@example.com")
 *   await j.call("POST /api/onboarding/finalize", { as: seller, body: { role: "creator", creatorSlug: "maker" } })
 *
 * `call` takes "METHOD /path" with the path's own ids, finds the route file
 * by its folders ([id], [token]), and hands the handler a Request with the
 * person's session cookie, as Next would. The answer comes back parsed.
 *
 * Import ./env first (before anything that reads process.env on load).
 */
import { randomBytes, randomUUID } from "node:crypto"
import type Stripe from "stripe"
import { MemoryDb } from "./postgrest"
import { installRpcs } from "./rpcs"
import { Net, SUPABASE_HOST, type AuthUser } from "./net"
import { StripeWorld } from "./stripe-fake"
import { Providers } from "./providers"

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
type RouteModule = Record<string, Handler | unknown>

/* Every route the journey drives, by its folder path. Literal imports, so the compiler takes each one along. */
const ROUTES: Record<string, () => Promise<RouteModule>> = {
  "/api/onboarding/finalize": () => import("@/app/api/onboarding/finalize/route"),
  /* Round 90: an account code's tries, sent at once (tests/account-codes-r90.test.ts). */
  "/api/auth/verify-email-change": () => import("@/app/api/auth/verify-email-change/route"),
  "/api/auth/delete-account": () => import("@/app/api/auth/delete-account/route"),
  "/api/auth/confirm-email": () => import("@/app/api/auth/confirm-email/route"),
  "/api/security/confirm-device": () => import("@/app/api/security/confirm-device/route"),
  /* Round 51: Contacts, the store's people (tests/contacts-r51.test.ts). */
  "/api/contacts": () => import("@/app/api/contacts/route"),
  "/api/contacts/export": () => import("@/app/api/contacts/export/route"),
  "/api/contacts/import": () => import("@/app/api/contacts/import/route"),
  "/api/contacts/bulk": () => import("@/app/api/contacts/bulk/route"),
  "/api/contacts/[key]": () => import("@/app/api/contacts/[key]/route"),
  "/app/contacts/open": () => import("@/app/(storelib)/app/contacts/open/route"),
  "/api/store/settings": () => import("@/app/api/store/settings/route"),
  /* Round 50: the creator page's own edits (the story, tests/story-r50.test.ts). */
  "/api/creator-profile": () => import("@/app/api/creator-profile/route"),
  "/api/store/currency": () => import("@/app/api/store/currency/route"),
  "/api/store/taxes": () => import("@/app/api/store/taxes/route"),
  "/api/store/taxes/regions": () => import("@/app/api/store/taxes/regions/route"),
  "/api/store/taxes/regions/[id]": () => import("@/app/api/store/taxes/regions/[id]/route"),
  "/api/store/channels": () => import("@/app/api/store/channels/route"),
  "/api/store/channels/product": () => import("@/app/api/store/channels/product/route"),
  /* Round AK: the product editor's Collections card, changes only (tests/product-channels-ak2.test.ts). */
  "/api/collections/product": () => import("@/app/api/collections/product/route"),
  "/api/stripe/connect/start": () => import("@/app/api/stripe/connect/start/route"),
  "/api/stripe/connect/status": () => import("@/app/api/stripe/connect/status/route"),
  "/api/stripe/webhook": () => import("@/app/api/stripe/webhook/route"),
  "/api/stripe/webhook/connect": () => import("@/app/api/stripe/webhook/connect/route"),
  "/api/stripe/refund": () => import("@/app/api/stripe/refund/route"),
  "/api/stripe/seller-balance": () => import("@/app/api/stripe/seller-balance/route"),
  "/api/physical/settings": () => import("@/app/api/physical/settings/route"),
  "/api/physical/onboarding": () => import("@/app/api/physical/onboarding/route"),
  "/api/physical/locations": () => import("@/app/api/physical/locations/route"),
  "/api/physical/locations/[id]": () => import("@/app/api/physical/locations/[id]/route"),
  "/api/physical/packages": () => import("@/app/api/physical/packages/route"),
  "/api/physical/shipping/profiles": () => import("@/app/api/physical/shipping/profiles/route"),
  "/api/physical/shipping/zones": () => import("@/app/api/physical/shipping/zones/route"),
  "/api/physical/shipping/rates": () => import("@/app/api/physical/shipping/rates/route"),
  /* Round 57 (e1): a zone's places and a rate edited or removed in Settings > Shipping (tests/commerce-e2e-r57.test.ts). */
  "/api/physical/shipping/zones/[id]": () => import("@/app/api/physical/shipping/zones/[id]/route"),
  "/api/physical/shipping/rates/[id]": () => import("@/app/api/physical/shipping/rates/[id]/route"),
  "/api/physical/shipping/quick-setup": () => import("@/app/api/physical/shipping/quick-setup/route"),
  "/api/physical/tax-rates": () => import("@/app/api/physical/tax-rates/route"),
  "/api/physical/products/[id]": () => import("@/app/api/physical/products/[id]/route"),
  "/api/physical/inventory": () => import("@/app/api/physical/inventory/route"),
  "/api/physical/storefront/product": () => import("@/app/api/physical/storefront/product/route"),
  "/api/physical/storefront/shop": () => import("@/app/api/physical/storefront/shop/route"),
  "/api/physical/checkout": () => import("@/app/api/physical/checkout/route"),
  "/api/physical/checkout/quote": () => import("@/app/api/physical/checkout/quote/route"),
  "/api/physical/checkout/complete": () => import("@/app/api/physical/checkout/complete/route"),
  "/api/physical/orders": () => import("@/app/api/physical/orders/route"),
  "/api/physical/orders/bulk": () => import("@/app/api/physical/orders/bulk/route"),
  "/api/physical/orders/[id]": () => import("@/app/api/physical/orders/[id]/route"),
  "/api/physical/order-status/[token]/cancel": () => import("@/app/api/physical/order-status/[token]/cancel/route"),
  "/api/physical/order-status/[token]/return": () => import("@/app/api/physical/order-status/[token]/return/route"),
  "/api/physical/analytics": () => import("@/app/api/physical/analytics/route"),
  "/api/cron/physical": () => import("@/app/api/cron/physical/route"),
  "/api/cron/process-scheduled-emails": () => import("@/app/api/cron/process-scheduled-emails/route"),
  "/api/cron/notify": () => import("@/app/api/cron/notify/route"),
  /* Round 91: a sale, refund or dispute held for an exchange rate is posted by these two daily jobs (tests/ledger-awaiting-rate-r91.test.ts). */
  "/api/cron/release-holds": () => import("@/app/api/cron/release-holds/route"),
  "/api/cron/fx-rates": () => import("@/app/api/cron/fx-rates/route"),
  "/api/cron/translation-jobs": () => import("@/app/api/cron/translation-jobs/route"),
  "/api/cron/translations": () => import("@/app/api/cron/translations/route"),
  "/api/coupons": () => import("@/app/api/coupons/route"),
  /* Before [id], which would take "validate" as an id (the first pattern that fits wins). Round 10. */
  "/api/coupons/validate": () => import("@/app/api/coupons/validate/route"),
  "/api/coupons/[id]": () => import("@/app/api/coupons/[id]/route"),
  "/api/store/offers": () => import("@/app/api/store/offers/route"),
  /* Round 58 (f5): every kind of offer from the modal to the charge (tests/offers-r58.test.ts). */
  "/api/store/offers/try": () => import("@/app/api/store/offers/try/route"),
  "/api/offers": () => import("@/app/api/offers/route"),
  "/api/offers/cart": () => import("@/app/api/offers/cart/route"),
  "/api/cart/prices": () => import("@/app/api/cart/prices/route"),
  /* Round 81: a website's header search and a lesson's place (tests/buyer-small-r81.test.ts). */
  "/api/website-builder/search": () => import("@/app/api/website-builder/search/route"),
  "/api/courses/progress": () => import("@/app/api/courses/progress/route"),
  "/api/tracking/webhooks/[provider]/[token]": () => import("@/app/api/tracking/webhooks/[provider]/[token]/route"),
  "/api/order-help": () => import("@/app/api/order-help/route"),
  "/api/order-help/[id]": () => import("@/app/api/order-help/[id]/route"),
  "/api/store/cases": () => import("@/app/api/store/cases/route"),
  "/api/store/cases/[id]": () => import("@/app/api/store/cases/[id]/route"),
  "/api/store/integrations/marketing": () => import("@/app/api/store/integrations/marketing/route"),
  "/api/physical/integrations": () => import("@/app/api/physical/integrations/route"),
  "/api/physical/integrations/[provider]": () => import("@/app/api/physical/integrations/[provider]/route"),
  "/api/physical/integrations/[provider]/links": () => import("@/app/api/physical/integrations/[provider]/links/route"),
  /* Round 51: a partner says it shipped, from the supplier email's page or a 3PL's own system (tests/fulfilment-modes-r51.test.ts). */
  "/api/physical/partner-tracking": () => import("@/app/api/physical/partner-tracking/route"),
  "/api/physical/orders/[id]/label": () => import("@/app/api/physical/orders/[id]/label/route"),
  /* Round 57: a download bought beside things that ship, opened by its receipt link (tests/fulfilment-e2e-r57.test.ts). */
  "/api/download/[assetId]": () => import("@/app/api/download/[assetId]/route"),
  "/api/integrations/shipstation/[token]": () => import("@/app/api/integrations/shipstation/[token]/route"),
  "/api/integrations/webhooks/[provider]/[token]": () => import("@/app/api/integrations/webhooks/[provider]/[token]/route"),
  "/api/physical/coupons/[id]": () => import("@/app/api/physical/coupons/[id]/route"),
  "/api/payments/[action]": () => import("@/app/api/payments/[action]/route"),
  "/api/checkout/site": () => import("@/app/api/checkout/site/route"),
  /* Round AX: a built site's cart a code makes free, pressed again (tests/free-basket-retry-ax.test.ts). */
  "/api/checkout/cart": () => import("@/app/api/checkout/cart/route"),
  /* Round 85: Stripe's return for a paid basket, when the basket cannot be written yet (tests/money-path-r85.test.ts). */
  "/api/checkout/cart/complete": () => import("@/app/api/checkout/cart/complete/route"),
  "/api/checkout/stripe-session": () => import("@/app/api/checkout/stripe-session/route"),
  /* A Storelib form or booking page, on a website too (tests/journey-site-form.test.ts). */
  "/api/forms/[id]/public": () => import("@/app/api/forms/[id]/public/route"),
  "/api/forms/[id]/slots": () => import("@/app/api/forms/[id]/slots/route"),
  "/api/forms/[id]/submit": () => import("@/app/api/forms/[id]/submit/route"),
  /* Round 10: the OnePage's instant checkout pays through these, with its product facts read first (tests/e2e-onepage-instant). */
  "/api/checkout/confirm-payment": () => import("@/app/api/checkout/confirm-payment/route"),
  /* Reliability (commerce): the app's card confirm and a membership's, under a Stripe that fails mid confirm (tests/rel-commerce.test.ts). */
  "/api/checkout/confirm-with-pm": () => import("@/app/api/checkout/confirm-with-pm/route"),
  "/api/memberships/confirm": () => import("@/app/api/memberships/confirm/route"),
  "/api/checkout/process": () => import("@/app/api/checkout/process/route"),
  /* Round AW: a OnePage's free product, claimed again after an answer that never came (tests/double-actions-aw.test.ts). */
  "/api/checkout/quick-free": () => import("@/app/api/checkout/quick-free/route"),
  "/api/onepage/product": () => import("@/app/api/onepage/product/route"),
  "/api/stripe/revenue-chart": () => import("@/app/api/stripe/revenue-chart/route"),
  "/api/stripe/payouts": () => import("@/app/api/stripe/payouts/route"),
  /* Reliability (commerce, wave 2): the bank Stripe could not list is "unknown", not "none" (tests/rel-commerce2.test.ts). */
  "/api/stripe/payout-method": () => import("@/app/api/stripe/payout-method/route"),
  /* Reliability (commerce): the draft earnings summary past 1,000 orders a year (tests/rel-commerce.test.ts). */
  "/api/stripe/tax-summary": () => import("@/app/api/stripe/tax-summary/route"),
  /* Round 88: a plan change after a cancel (tests/billing-tax-r88.test.ts). */
  "/api/billing/subscription/change": () => import("@/app/api/billing/subscription/change/route"),
  "/api/settings/payments": () => import("@/app/api/settings/payments/route"),
  "/api/store/markets": () => import("@/app/api/store/markets/route"),
  "/api/store/translations": () => import("@/app/api/store/translations/route"),
  "/api/store/translations/draft": () => import("@/app/api/store/translations/draft/route"),
  "/api/store/translations/jobs": () => import("@/app/api/store/translations/jobs/route"),
  /* The OnePage's email signup and contact form (tests/e2e-onepage-signup.test.ts). */
  "/api/onepage/leads": () => import("@/app/api/onepage/leads/route"),
  /* The lead magnet's download form (the OnePage production audit, C1). */
  "/api/onepage/email-capture": () => import("@/app/api/onepage/email-capture/route"),
  /* The OnePage editor's Save and Publish (tests/e2e-onepage-blocks-r11.test.ts: a group through save, reload and publish). */
  "/api/onepage": () => import("@/app/api/onepage/route"),
  "/api/onepage/publish": () => import("@/app/api/onepage/publish/route"),
  /* A product deleted while the OnePage editor is open, the OnePage's own integrations as Settings › Integrations reads them, and an address's live check (tests/onepage-editor-fixes-2.test.ts). */
  "/api/products/delete": () => import("@/app/api/products/delete/route"),
  "/api/onepage/integrations": () => import("@/app/api/onepage/integrations/route"),
  "/api/store/integrations/installed": () => import("@/app/api/store/integrations/installed/route"),
  "/api/website-builder/contact": () => import("@/app/api/website-builder/contact/route"),
  /* Round 13: a buyer's photo for a personalization field, kept as a cart upload, and opened by the browser that sent it (tests/e2e-personalization.test.ts). */
  "/api/cart/uploads/[ref]/[name]": () => import("@/app/api/cart/uploads/[ref]/[name]/route"),
  "/api/cart/uploads": () => import("@/app/api/cart/uploads/route"),
  /* Round L (L1): Start with AI, from Create to the job row and back from the editor (tests/ai-start-l1.test.ts). */
  "/api/website-builder/themes/create": () => import("@/app/api/website-builder/themes/create/route"),
  "/api/website-builder/themes/[installId]/ai-start": () => import("@/app/api/website-builder/themes/[installId]/ai-start/route"),
  /* Round L (L7): the agent job end to end (tests/ai-builder-journey.test.ts, tests/ai-builder-benchmarks.test.ts): progress, the runner's turns, cancel, continue, the canvas's errors, the cron, Edit with AI, the editor's save, its files and publish. */
  "/api/website-builder/ai-jobs/[jobId]": () => import("@/app/api/website-builder/ai-jobs/[jobId]/route"),
  "/api/website-builder/ai-jobs/[jobId]/run": () => import("@/app/api/website-builder/ai-jobs/[jobId]/run/route"),
  "/api/website-builder/ai-jobs/[jobId]/cancel": () => import("@/app/api/website-builder/ai-jobs/[jobId]/cancel/route"),
  "/api/website-builder/ai-jobs/[jobId]/continue": () => import("@/app/api/website-builder/ai-jobs/[jobId]/continue/route"),
  "/api/website-builder/ai-jobs/[jobId]/preview-errors": () => import("@/app/api/website-builder/ai-jobs/[jobId]/preview-errors/route"),
  "/api/website-builder/ai-jobs/[jobId]/undo": () => import("@/app/api/website-builder/ai-jobs/[jobId]/undo/route"),
  "/api/website-builder/themes/[installId]/redesign": () => import("@/app/api/website-builder/themes/[installId]/redesign/route"),
  "/api/cron/ai-jobs": () => import("@/app/api/cron/ai-jobs/route"),
  "/api/website-builder/themes/[installId]/ai-edit": () => import("@/app/api/website-builder/themes/[installId]/ai-edit/route"),
  "/api/website-builder/themes/[installId]/sections": () => import("@/app/api/website-builder/themes/[installId]/sections/route"),
  "/api/website-builder/themes/[installId]/files": () => import("@/app/api/website-builder/themes/[installId]/files/route"),
  /* Round O (O2): Theme settings saves, which keep the site's DESIGN.md in step. */
  "/api/website-builder/themes/[installId]/settings": () => import("@/app/api/website-builder/themes/[installId]/settings/route"),
  "/api/website-builder/themes/[installId]/publish": () => import("@/app/api/website-builder/themes/[installId]/publish/route"),
  "/api/website-builder/themes/[installId]/backups": () => import("@/app/api/website-builder/themes/[installId]/backups/route"),
  "/api/website-builder/themes/[installId]/backups/[backupId]": () => import("@/app/api/website-builder/themes/[installId]/backups/[backupId]/route"),
  "/api/website-builder/themes/[installId]/backups/[backupId]/restore": () => import("@/app/api/website-builder/themes/[installId]/backups/[backupId]/restore/route"),
  /* Round 57 (e1): a Materia website as the proxy hands it on (its pages, its cart, its scripts' calls), and the theme's files (tests/commerce-e2e-r57.test.ts). Catch-all segments match the rest of the path. */
  "/api/site-theme/site/[username]/[[...path]]": () => import("@/app/api/site-theme/site/[username]/[[...path]]/route"),
  "/api/site-theme/assets/[installId]/[version]/[...name]": () => import("@/app/api/site-theme/assets/[installId]/[version]/[...name]/route"),
}

/* Columns production has that no SQL file created were added by run-now part 165; none are taken on trust any more. */
const DASHBOARD_COLUMNS: string[] = []

export interface Answer<T = any> {
  status: number
  json: T
  headers: Headers
  location: string | null
  /** How long the handler took to answer, before any after() work (which `call` runs next, as Next would). */
  ms: number
}

export interface Person extends AuthUser {
  cookies: Map<string, string>
}

export class Journey {
  db = new MemoryDb()
  net = new Net(this.db)
  world = new StripeWorld()
  /** AfterShip, Shippo, ShipStation, Gelato, CJ, Klaviyo, Omnisend: stubs of their public APIs. */
  providers = new Providers(this.net)
  stripe!: Stripe
  /** Every route answer that was a 5xx, for the end of the suite. */
  serverErrors: { route: string; status: number; body: unknown }[] = []
  /** Work scheduled with after() that threw. */
  afterErrors: { route: string; error: string }[] = []

  static async start(): Promise<Journey> {
    const j = new Journey()
    installRpcs(j.db)
    /*
      Made in the Supabase dashboard before the repository kept SQL: the live
      database has them (onboarding has written them since the first day), no
      file here creates them.
    */
    for (const c of DASHBOARD_COLUMNS) j.db.extraColumns.add(c)
    j.net.install()
    const { stripe } = await import("@/lib/stripe")
    j.stripe = stripe
    /* The proxy makes the client on first use; installing on its resources patches that one client. */
    j.world.install(stripe)
    /* Physical commerce switched on in /admin. */
    j.db.rows("platform_settings").push({ key: "physical_commerce_enabled", value: true, updated_at: new Date().toISOString() })
    return j
  }

  /** A person who signed up (Supabase auth), with the profile row the auth trigger makes. */
  async signUp(email: string, opts: { confirmed?: boolean; name?: string } = {}): Promise<Person> {
    const id = randomUUID()
    const token = `jwt.${randomBytes(12).toString("hex")}`
    const user: Person = { id, email, email_confirmed_at: opts.confirmed === false ? null : new Date().toISOString(), user_metadata: { full_name: opts.name ?? null }, app_metadata: { provider: "email" }, token, cookies: new Map() }
    this.net.users.set(id, user)
    this.db.rows("profiles").push({ id, email, full_name: opts.name ?? null, created_at: new Date().toISOString() })
    const session = { access_token: token, refresh_token: `r.${token}`, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 * 24, user: { id, email, aud: "authenticated", role: "authenticated", email_confirmed_at: user.email_confirmed_at, user_metadata: user.user_metadata, app_metadata: user.app_metadata } }
    /* Round 37: the `__Host-` name, as a browser holds it since the old name stopped being read (lib/supabase/host-session LEGACY_SESSION_CUTOFF_MS, 2026-12-29). */
    user.cookies.set(`__Host-sb-${SUPABASE_HOST.split(".")[0]}-auth-token`, `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`)
    return user
  }

  private findRoute(path: string): { load: () => Promise<RouteModule>; params: Record<string, string> } {
    const parts = path.split("/").filter(Boolean)
    for (const [pattern, load] of Object.entries(ROUTES)) {
      const p = pattern.split("/").filter(Boolean)
      /* A catch-all last segment ([...name], or [[...path]] which also takes none): the rest of the path, as an array, as Next hands it. */
      const rest = /^\[{1,2}\.\.\.(\w+)\]{1,2}$/.exec(p[p.length - 1] ?? "")
      if (rest) {
        const fixed = p.slice(0, -1)
        const optional = p[p.length - 1].startsWith("[[")
        if (parts.length < fixed.length + (optional ? 0 : 1)) continue
        const params: Record<string, any> = {}
        if (!fixed.every((seg, i) => (seg.startsWith("[") ? ((params[seg.slice(1, -1)] = decodeURIComponent(parts[i])), true) : seg === parts[i]))) continue
        const tail = parts.slice(fixed.length).map(decodeURIComponent)
        if (tail.length) params[rest[1]] = tail
        return { load, params }
      }
      if (p.length !== parts.length) continue
      const params: Record<string, string> = {}
      if (p.every((seg, i) => (seg.startsWith("[") ? ((params[seg.slice(1, -1)] = decodeURIComponent(parts[i])), true) : seg === parts[i]))) return { load, params }
    }
    throw new Error(`no route for ${path} in the journey's list`)
  }

  /**
   * "POST /api/physical/checkout", as a person (their session cookie) or
   * anonymous; `headers` adds to the request (a Stripe signature, a cron
   * secret, a visitor's country).
   */
  async call<T = any>(route: string, opts: { as?: Person | null; body?: unknown; raw?: string; headers?: Record<string, string>; host?: string; cookies?: Record<string, string> } = {}): Promise<Answer<T>> {
    /*
      Paying on the website's checkout carries the total the page showed
      (app/(storelib)/checkout/site/site-checkout.tsx: the quote's totals.totalCents in
      its currency), and the route refuses a payment without it. A journey
      that pays without saying one does what the page does: quotes the same
      basket first and sends that. One that sets shownTotal itself (to check
      a refusal) is sent as written.
    */
    const asked = opts.body as Record<string, unknown> | undefined
    if (route === "POST /api/checkout/site" && asked && asked.action === "intent" && !("shownTotal" in asked)) {
      /* Asked as the page asks it: the address's country, region, postcode and city beside the basket. */
      const at = (asked.address ?? {}) as Record<string, unknown>
      const where = { country: at.country, region: at.region, postalCode: at.postalCode, city: at.city }
      const quote = await this.call(route, { ...opts, body: { ...where, ...asked, action: "quote" } })
      const totals = (quote.json as { totals?: { totalCents?: unknown }; currency?: unknown } | null)?.totals
      const currency = (quote.json as { currency?: unknown } | null)?.currency
      if (quote.status === 200 && typeof totals?.totalCents === "number" && typeof currency === "string") opts = { ...opts, body: { ...asked, shownTotal: { cents: totals.totalCents, currency } } }
    }
    const [method, target] = route.split(" ")
    const url = new URL(target, `https://${opts.host ?? "storelib.com"}`)
    const { load, params } = this.findRoute(url.pathname)
    const mod = await load()
    const handler = mod[method] as Handler | undefined
    if (typeof handler !== "function") throw new Error(`${url.pathname} has no ${method}`)
    const jar = new Map<string, string>(opts.as?.cookies ?? [])
    for (const [k, v] of Object.entries(opts.cookies ?? {})) jar.set(k, v)
    const headers = new Headers({ host: url.host, "user-agent": "Mozilla/5.0 (journey)", "x-forwarded-for": "203.0.113.9", "x-vercel-ip-country": "RO", ...(opts.headers ?? {}) })
    if (jar.size) headers.set("cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "))
    /* A FormData body goes as multipart, its boundary set by the Request (round 13: a buyer's photo, /api/cart/uploads). */
    const form = opts.body instanceof FormData ? opts.body : null
    const body = opts.raw ?? form ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body))
    if (body !== undefined && !form && !headers.has("content-type")) headers.set("content-type", "application/json")
    const request = new Request(url, { method, headers, body: method === "GET" || method === "HEAD" ? undefined : body })
    const setCookies: Record<string, string> = {}
    ;(globalThis as any).__PUSH_TEST_NEXT_HEADERS__ = {
      cookies: () => ({
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
        has: (name: string) => jar.has(name),
        set: (name: string | { name: string; value: string }, value?: string) => {
          const n = typeof name === "string" ? name : name.name
          const v = typeof name === "string" ? value ?? "" : name.value
          jar.set(n, v)
          setCookies[n] = v
        },
        delete: (name: string) => jar.delete(name),
      }),
      headers: () => headers,
    }
    const later: (() => unknown)[] = []
    ;(globalThis as any).__PUSH_TEST_AFTER__ = (task: unknown) => {
      if (typeof task === "function") later.push(task as () => unknown)
      else if (task && typeof (task as Promise<unknown>).then === "function") later.push(() => task)
    }
    let res: Response
    let ms = 0
    try {
      const began = Date.now()
      res = await handler(request, { params: Promise.resolve(params) })
      ms = Date.now() - began
      /* next/server's after(): run once the answer is made, as Next runs it. */
      for (const task of later) {
        try {
          await task()
        } catch (e) {
          this.afterErrors.push({ route, error: e instanceof Error ? e.message : String(e) })
        }
      }
    } finally {
      delete (globalThis as any).__PUSH_TEST_NEXT_HEADERS__
      delete (globalThis as any).__PUSH_TEST_AFTER__
    }
    const text = await res.text()
    let json: any = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = text
    }
    if (opts.as) for (const [k, v] of Object.entries(setCookies)) opts.as.cookies.set(k, v)
    if (res.status >= 500) this.serverErrors.push({ route, status: res.status, body: json })
    return { status: res.status, json, headers: res.headers, location: res.headers.get("location"), ms }
  }

  /** A Stripe event, signed and delivered to the webhook route as Stripe sends it. */
  async webhook(type: string, object: Record<string, any>, opts: { connect?: boolean; account?: string; id?: string } = {}): Promise<Answer & { eventId: string }> {
    const secret = opts.connect ? process.env.STRIPE_CONNECT_WEBHOOK_SECRET! : process.env.STRIPE_WEBHOOK_SECRET!
    const signed = this.world.webhook(this.stripe, type, object, { secret, account: opts.account, id: opts.id })
    const answer = await this.call(`POST ${opts.connect ? "/api/stripe/webhook/connect" : "/api/stripe/webhook"}`, { raw: signed.body, headers: signed.headers })
    return { ...answer, eventId: signed.eventId }
  }

  /** The ten minute cron: held stock expired, queued jobs (emails) sent. */
  async cron(): Promise<Answer> {
    const auth = { authorization: `Bearer ${process.env.CRON_SECRET}` }
    const physical = await this.call("GET /api/cron/physical", { headers: auth })
    /* The notification engine's own cron (seller emails, disputes), as production runs it beside the physical one. */
    await this.call("GET /api/cron/notify", { headers: auth })
    return physical
  }

  rows(table: string) {
    return this.db.rows(table)
  }
}
