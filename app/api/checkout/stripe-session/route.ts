import { PRICING_METADATA_KEY, encodePricing } from "@/lib/money/order-pricing"
import { feeSplitMetadata } from "@/lib/billing/fee-calculator"
import { sellerStatementName } from "@/lib/payments/statement-name-server"
import { personName } from "@/lib/profile/display-name"
import { rowsOwn } from "@/lib/checkout/owned"
import { detectedCountry, loadCheckoutConfig } from "@/lib/store/settings-server"
import { loadTaxForCheckout } from "@/lib/tax/server"
import { checkoutTaxFor, digitalTax } from "@/lib/tax/rules"
import { countryCode } from "@/lib/checkout/countries"
import { NextResponse, after } from "next/server"
import type Stripe from "stripe"
import { recordCheckoutStart } from "@/lib/automations/abandoned"
import { contactSourceOfOrder } from "@/lib/contacts/contact-source"
import { recordCheckoutContactAndWelcome } from "@/lib/contacts/checkout-welcome"
import { stripe } from "@/lib/stripe"
import { getValidatedPlatformStatementDescriptor, statementParams } from "@/lib/payments/platform-descriptor"
import { sellerSettles } from "@/lib/payments/stripe/config"
import { createAdminClient } from "@/lib/supabase/admin"
import { nanoid } from "nanoid"
import { cookies } from "next/headers"
import { generateReceiptToken } from "@/lib/security"
import { collectOrderDeviceInfo } from "@/lib/device-info"
import { UnsupportedFeeCurrencyError, productKindOf } from "@/lib/billing/fee-calculator"
import { calculatePlatformFeeForCheckout } from "@/lib/billing/platform-fee-server"
import { ORIGIN_METADATA_KEY, SOURCE_METADATA_KEY, channelOf, encodeOrigin, orderSourceFromRequest, originOf } from "@/lib/orders/order-source"
import { rateLimit, addressSubject, emailSubject, LIMITS } from "@/lib/api/rate-limit"
import { priceOrder } from "@/lib/checkout/pricing"
import { minimumChargeMinor } from "@/lib/store/selling-currency"
import { formatStoreMoney } from "@/lib/store/currency"
import { businessToMetadata, checkBusiness } from "@/lib/checkout/business"
import { METADATA_TOO_LARGE_MESSAGE, fitStripeMetadata } from "@/lib/checkout/stripe-metadata"
import { holdCouponUse, holderForEmail, needsHold, releaseCouponHold } from "@/lib/checkout/coupon-holds"
import { methodsFrom } from "@/lib/checkout/payment-methods"
import { SALE_HOLDER_KEY, holdSale, limitOf, releaseSale, saleHolderForEmail } from "@/lib/checkout/sales-limit"
import { soldOutMessage } from "@/lib/products/sales-limit"
import { attributionForCheckout, attributionToMetadata, recordCheckoutStartAttribution, recordContactAttribution } from "@/lib/attribution/server"
import { randomUUID } from "node:crypto"
import { checkoutReadyForCreator } from "@/lib/payments/service"
import { accountGoneFromPlatform, releaseConnectedAccount } from "@/lib/payments/stripe/connect"
import { BUYER_UNAVAILABLE } from "@/lib/payments/stripe/readiness"
import { timed } from "@/lib/perf/server-timing"
import { stripeIdempotencyKey, stripeIdentityKey } from "@/lib/stripe/resilience"
import { applyAttemptTokens, attemptIdFrom, isIdempotencyMismatch, openCheckoutAttempt, orderHash, pruneExpiredAttempts, recordAttemptIntent, renewCheckoutAttempt, type AttemptScope, type AttemptTokens, type CheckoutAttempt } from "@/lib/checkout/checkout-attempts"
import { trustedRequestOrigin } from "@/lib/billing/return-url"
import { prepareBookingCheckout } from "@/lib/forms/booking-payment"
import { authUnavailableResponse, routeUser } from "@/lib/auth/route-user"

/**
 * POST /api/checkout/stripe-session
 *
 * Makes the PaymentIntent for one product, when the buyer presses Pay (the
 * page draws Stripe's form beforehand, from the amount alone).
 *
 * Body: { productId, variantId?, customPriceCents?, tipCents?, couponCode?,
 *         firstName, lastName, email, emailOptIn?, agreedToTerms,
 *         business?, origin?, attemptId? }
 * Answers { clientSecret, paymentIntentId, amountCents }.
 *
 * The amount is the server's (lib/checkout/pricing.ts): the product or
 * variant from the database, a pay-what-you-want amount at or above its
 * minimum, a whole-cent tip from $0 to $1,000, and a code checked here. The
 * page's own figures are never read. Everything the order will need is put
 * on the PaymentIntent, because the order is made from it
 * (lib/checkout/fulfil-payment.ts), by this buyer's browser or by Stripe's
 * webhook, whichever comes first.
 *
 * `attemptId` is one id per checkout page view (lib/checkout/attempt-id).
 * With run-now part 352, the same order sent again under it (a second press,
 * a retried request) gets the same PaymentIntent back from Stripe rather than
 * a second one (lib/checkout/checkout-attempts). Without the part, or without
 * an id, every request is its own, as before.
 */
async function handlePOST(request: Request) {
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Something was missing. Refresh the page and try again." }, { status: 400 })
  }

  const firstName = clean(body.firstName, 60)
  const lastName = clean(body.lastName, 60)
  const email = clean(body.email, 254).toLowerCase()
  /* A last name is not required: a wallet can bring a single name, and some people have one. */
  if (!firstName) return NextResponse.json({ error: "Enter your name." }, { status: 400 })
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 })
  if (body.agreedToTerms !== true) return NextResponse.json({ error: "Agree to the Terms and Conditions to continue." }, { status: 400 })

  /* A declined card is retried two or three times; a list of stolen cards
     is retried hundreds. This is what makes the second one pointless. */
  const limited = await rateLimit({
    bucket: "payment",
    subjects: [addressSubject(request), emailSubject(email)],
    windows: LIMITS.payment,
    message: "Too many payment attempts just now. Wait a few minutes and try again.",
  })
  if (limited) return limited

  let business: ReturnType<typeof checkBusiness> | null = body.business !== undefined && body.business !== null ? checkBusiness(body.business) : null

  const admin = createAdminClient()
  const who = await routeUser({ fresh: true })
  if (who.kind === "unavailable") return authUnavailableResponse()
  const user = who.kind === "user" ? who.user : null

  const priced = await priceOrder(
    admin,
    {
      productId: body.productId,
      variantId: body.variantId,
      customPriceCents: body.customPriceCents,
      tipCents: body.tipCents,
      couponCode: body.couponCode,
      /* Where the buyer is buying and the rate day the page showed (lib/money/marketplace): read only while the marketplace switch is on. */
      pricing: body.pricing && typeof body.pricing === "object" ? (body.pricing as { context?: unknown; fxAsOf?: unknown }) : null,
    },
    "*, creator:creators(id, user_id, display_name, stripe_account_id, stripe_onboarding_status, charges_enabled, payouts_enabled, statement_descriptor, stripe_account_country)",
  )
  if (priced.ok === false) return NextResponse.json({ error: priced.error, ...(priced.code ? { code: priced.code } : {}) }, { status: priced.status })

  const { product, variant, totals, coupon } = priced
  const creator = product.creator as {
    id: string
    user_id: string
    display_name: string | null
    stripe_account_id: string | null
    stripe_onboarding_status: string | null
    charges_enabled: boolean | null
    payouts_enabled: boolean | null
    statement_descriptor: string | null
    stripe_account_country?: string | null
  } | null
  if (!creator) return NextResponse.json({ error: "This product is not available." }, { status: 404 })
  /* The store's Settings › Checkout: an account first, and a confirmed one (lib/store/checkout-config). The page asks too; this is the rule. */
  const checkoutConfig = await loadCheckoutConfig(admin, creator.id)
  if (checkoutConfig.requireAccount && !user) return NextResponse.json({ error: "Sign in or create an account to check out.", code: "account_required" }, { status: 401 })
  if (checkoutConfig.requireConfirmedEmail && !user?.email_confirmed_at) return NextResponse.json({ error: "Confirm your email address to check out.", code: "email_unconfirmed" }, { status: 403 })
  /* Company details only where the store offers company invoices (Settings › Checkout, businessInvoice): otherwise anything sent is ignored, never refused. */
  if (!checkoutConfig.businessInvoice) business = null
  if (business && business.ok === false) return NextResponse.json({ error: business.error, field: business.field }, { status: 400 })
  /* A product that sells a community tier: signed in, approved first when the community asks, never twice (lib/communities/server/join.ts). */
  if ((product as { community_id?: string | null }).community_id) {
    const { checkoutGate } = await import("@/lib/communities/server/join")
    const gate = await checkoutGate(product as { id: string; community_id?: string | null }, user?.id ?? null, admin)
    if (gate.refusal) return NextResponse.json({ error: gate.refusal.error, code: gate.refusal.code, url: gate.refusal.url }, { status: gate.refusal.status })
  }

  if (totals.totalCents <= 0) {
    return NextResponse.json({ error: "This order is free. Refresh the page to take it without paying." }, { status: 400 })
  }
  /*
    SETTINGS › TAXES, for a store that taxes digital products. The country is
    the one the page showed the tax for (the buyer can change it there),
    checked against the list, else the request's own. The arithmetic is the
    page's (lib/tax/rules digitalTax): the code's discount comes off first, a
    tip is never taxed, and with prices including tax the total does not
    move. Storelib's fee stays on the price, never on the tax.
  */
  const taxCountry = countryCode(body.taxCountry) ?? detectedCountry(request.headers)
  const taxView = checkoutTaxFor(await loadTaxForCheckout(admin, creator.id), product.id, taxCountry)
  const tax = taxView
    ? digitalTax(
        { enabled: true, digital: true, included: taxView.included, regions: taxView.regions.map((r) => ({ ...r, region: null })), overrides: taxView.overrides },
        { taxableCents: totals.baseCents - totals.discountCents, tipCents: totals.tipCents, productId: product.id, country: taxCountry },
      )
    : null
  const chargeCents = tax ? tax.totalCents : totals.totalCents
  /* The product's price is in its own currency (lib/money/product-currency: the store's, or dollars for a community plan), read by priceOrder: charged in exactly it, held to Stripe's smallest charge in it. */
  const storeCurrency = priced.currency
  if (totals.totalCents < minimumChargeMinor(storeCurrency)) {
    return NextResponse.json({ error: `The smallest card payment is ${formatStoreMoney(minimumChargeMinor(storeCurrency), storeCurrency)}. Add a tip or remove the code.` }, { status: 400 })
  }

  /* Storelib Payments (Stripe Connect): checkout only when the creator account can accept charges. */
  const account = creator.stripe_account_id
  if (!account || !account.startsWith("acct_")) {
    return NextResponse.json({ error: BUYER_UNAVAILABLE, code: "seller_unavailable" }, { status: 409 })
  }
  if (!(await checkoutReadyForCreator(creator.id))) {
    return NextResponse.json({ error: BUYER_UNAVAILABLE, code: "seller_unavailable" }, { status: 409 })
  }

  /* Owning this already: this option, or the whole product (lib/checkout/owned, the rule every checkout uses). */
  if (user) {
    const { data } = await admin.from("entitlements").select("product_id, variant_id").eq("buyer_id", user.id).eq("product_id", product.id).limit(50)
    if (rowsOwn((data ?? []) as { product_id: string; variant_id: string | null }[], product.id, variant?.id ?? null)) {
      return NextResponse.json({ error: "You already own this. It is in your library.", code: "already_owned", url: `/account/library/products/${encodeURIComponent(product.id)}` }, { status: 400 })
    }
  }

  /* A code with a use limit takes a place under it before a PaymentIntent
     exists, in one statement in the database, so two buyers pressing Pay on
     the last use cannot both pass (lib/checkout/coupon-holds). The place is
     this buyer's address: a second press after a declined card refreshes it. */
  const holder = needsHold(coupon) ? holderForEmail(email) : null
  if (coupon && holder && !(await holdCouponUse(admin, coupon.id, holder))) {
    return NextResponse.json({ error: "That code has been used up." }, { status: 400 })
  }

  const { data: creatorProfile } = await admin.from("profiles").select("display_name").eq("id", creator.user_id).maybeSingle()

  /* Made here for every request. With an attempt for this order already on file (below), its own are used instead, so the request is the same one again. */
  const freshTokens = (): AttemptTokens => ({ accessToken: nanoid(32), sessionFingerprint: nanoid(32), receiptToken: generateReceiptToken(), agreedAt: new Date().toISOString() })
  const fresh = freshTokens()
  const { accessToken, sessionFingerprint, receiptToken } = fresh
  const { deviceInfo, geoInfo } = collectOrderDeviceInfo(request)

  const mainDomain = process.env.NEXT_PUBLIC_MAIN_DOMAIN || "storelib.com"
  const isLocalhost = mainDomain.includes("localhost")
  const cookieStore = await cookies()
  const setSessionCookie = (fingerprint: string) =>
    cookieStore.set("materia_session", fingerprint, {
      httpOnly: true,
      secure: !isLocalhost,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 365,
      path: "/",
      domain: isLocalhost ? undefined : `.${mainDomain}`,
    })
  let cookieFingerprint = sessionFingerprint
  setSessionCookie(cookieFingerprint)

  const chargeCurrency = storeCurrency.toLowerCase()
  let fee: Awaited<ReturnType<typeof calculatePlatformFeeForCheckout>>
  try {
    /* The product's own kind: priceOrder refuses one that ships, so this is digital, said from the row rather than assumed. */
    /* The fee basis is the price (tax on top left out); Stripe's processing is recovered on the whole charge (wave 19). */
    fee = await calculatePlatformFeeForCheckout(totals.totalCents, creator.id, admin, chargeCurrency, productKindOf(product.type), { chargeCents })
  } catch (e) {
    if (e instanceof UnsupportedFeeCurrencyError) {
      return NextResponse.json({ error: "This currency is not available for checkout yet." }, { status: 400 })
    }
    throw e
  }

  /*
    LIMIT SALES: one copy held under the product's limit before a
    PaymentIntent exists, in one locked step in the database, so two buyers
    paying for the last copy cannot both pass (lib/checkout/sales-limit). The
    holder is this buyer's address, so a second press after a declined card
    refreshes the same copy. Only a product with a limit is asked about.
  */
  const saleHolder = limitOf(product) !== null ? saleHolderForEmail(email) : null
  if (saleHolder && !(await holdSale(admin, product.id, saleHolder))) {
    if (holder) await releaseCouponHold(admin, coupon?.id, holder)
    return NextResponse.json({ error: soldOutMessage(product.title), code: "sold_out" }, { status: 409 })
  }

  /* Where the checkout began: the page's account, every field checked, or
     what its address says. Words and hosts only (lib/orders/order-source). */
  const origin = originOf(body.origin, request)
  const channel = channelOf(origin, orderSourceFromRequest(request))
  /* Where the buyer came from, first and last touch, and the property the
     purchase came through, checked for this creator (lib/attribution).
     Read for nothing but that record: never the price or the product. */
  const attribution = await attributionForCheckout(admin, { creatorId: creator.id, source: channel, origin, sent: body.origin })

  /* Built once. The retry below used to rebuild it by hand and left out the
     email opt-in, and a buyer who said no was then subscribed. */
  const metadata: Record<string, string> = {
    [SOURCE_METADATA_KEY]: channel,
    [ORIGIN_METADATA_KEY]: encodeOrigin(origin),
    product_id: product.id,
    product_slug: String(product.slug || "").slice(0, 200),
    product_title: String(product.title || "").slice(0, 480),
    product_type: String(product.type || ""),
    creator_id: creator.id,
    creator_name: personName({ name: creatorProfile?.display_name || creator.display_name }).slice(0, 200),
    buyer_id: user?.id || "",
    buyer_first_name: firstName,
    buyer_last_name: lastName,
    buyer_email: email,
    base_price_cents: String(totals.baseCents),
    discount_cents: String(totals.discountCents),
    coupon_id: coupon?.id || "",
    coupon_code: coupon?.code || "",
    /* Whose place under the code's limit the order turns into its use. */
    ...(holder ? { coupon_holder: holder } : {}),
    /* Whose copy under the product's limit the order takes (lib/checkout/sales-limit). */
    ...(saleHolder ? { [SALE_HOLDER_KEY]: saleHolder } : {}),
    tip_cents: String(totals.tipCents),
    access_token: user ? "" : accessToken,
    session_fingerprint: sessionFingerprint,
    receipt_token: receiptToken,
    platform_fee_cents: String(fee.platformFeeCents),
    fee_percent: String(fee.feePercent),
    /* Storelib's fee and the processing recovered with it, apart (wave 19; one key, in place of the fixed fee that no longer exists). */
    fee_split: feeSplitMetadata(fee),
    plan_used: fee.planId,
    pricing_tier: fee.pricingTier ?? "standard",
    fee_rule_version: fee.feeRuleVersion ?? "",
    variant_id: variant?.id || "",
    variant_name: String(variant?.name || "").slice(0, 200),
    /* What was paid for the option: a pay-what-you-want option's stored
       price is 0 or its minimum, not the buyer's amount. */
    variant_price_cents: variant ? String(totals.baseCents) : "",
    /* The tax in the amount, for the order's own record (orders.tax_cents) and the receipt. */
    tax_cents: String(tax?.taxCents ?? 0),
    tax_rate_bps: String(tax?.rateBps ?? 0),
    tax_included: tax?.included ? "true" : "false",
    tax_country: tax && tax.taxCents > 0 ? tax.country ?? "" : "",
    /* "VAT 19%": what the receipt, the PDF and the order call it (lib/tax/rules taxLabel). */
    tax_label: tax && tax.taxCents > 0 ? tax.label : "",
    buyer_country: geoInfo.country || "",
    buyer_country_code: geoInfo.countryCode || "",
    buyer_device_type: deviceInfo.deviceType || "",
    buyer_os: deviceInfo.os || "",
    buyer_browser: deviceInfo.browser || "",
    /* Only a box the store shows can be ticked (Settings › Checkout): with it off, a sent yes is not one. */
    email_opt_in: checkoutConfig.marketingOptIn && body.emailOptIn === true ? "true" : "false",
    agreed_to_terms: "true",
    agreed_at: fresh.agreedAt,
    ...(business?.ok ? businessToMetadata(business.value) : {}),
  }
  /*
    A MARKETPLACE DOLLAR PRICE, AND HOW IT WAS MADE (lib/money/order-pricing),
    in ONE key and only while Stripe's 50 keys allow: it is the order's
    record, never what is charged. The store's own prices add nothing here.
  */
  if (priced.pricing.context === "marketplace") metadata[PRICING_METADATA_KEY] = encodePricing(priced.pricing)
  /*
    A BOOKING PAID WITH THIS PRODUCT (lib/forms/booking-payment.ts): the
    signed booking token checked for this product, the booking still held
    and unpaid, the amount and currency about to be charged recorded on it,
    and its id carried to the webhook, which confirms it on payment.
  */
  if (body.booking !== undefined && body.booking !== null && body.booking !== "") {
    const booked = await prepareBookingCheckout(admin, { token: body.booking, productId: product.id, chargeCents, currency: chargeCurrency })
    if (booked.ok === false) {
      if (holder) await releaseCouponHold(admin, coupon?.id, holder)
      if (saleHolder) await releaseSale(admin, product.id, saleHolder)
      return NextResponse.json({ error: (booked as { error: string }).error, code: "booking_unavailable" }, { status: 409 })
    }
    Object.assign(metadata, booked.metadata)
  }
  /* Stripe's 50 keys, checked once for every key above (lib/checkout/stripe-metadata): never charged without its record. */
  const fitted = fitStripeMetadata(metadata)
  if (!fitted.ok) {
    if (holder) await releaseCouponHold(admin, coupon?.id, holder)
    if (saleHolder) await releaseSale(admin, product.id, saleHolder)
    return NextResponse.json({ error: METADATA_TOO_LARGE_MESSAGE, code: "order_too_large" }, { status: 400 })
  }
  for (const key of fitted.dropped) delete metadata[key]
  /* Last, and only while Stripe's 50 keys allow: the payment never waits on it. */
  Object.assign(metadata, attributionToMetadata(attribution, Object.keys(metadata).length))

  const params: Stripe.PaymentIntentCreateParams = {
    amount: chargeCents,
    currency: chargeCurrency,
    /* The methods the page's form loaded with, by name (lib/checkout/payment-methods). */
    payment_method_types: methodsFrom(body.paymentMethods),
    metadata,
    application_fee_amount: fee.platformFeeCents,
    transfer_data: { destination: account },
  }

  /* The seller's name on the buyer's statement: on its own when the sale is
     made on the seller's behalf, after STORELIB* otherwise
     (lib/payments/platform-descriptor statementParams). Only a suffix, never
     a full `statement_descriptor`, which Stripe refuses for cards. */
  try {
    getValidatedPlatformStatementDescriptor()
    Object.assign(params, statementParams({
      account,
      descriptor: (await sellerStatementName(admin, creator.id)) || creator.statement_descriptor || creator.display_name || "",
      chargesEnabled: creator.charges_enabled,
      settles: sellerSettles(creator.stripe_account_country),
    }))
  } catch {
    /* no platform descriptor configured: Stripe's account default is used */
  }

  /*
    ONE ORDER, ONE PAYMENTINTENT (PAY-9, lib/checkout/checkout-attempts). The
    attempt for this page's id and exactly this order (its amount, currency
    and choices) gives back the tokens the first request put on the
    PaymentIntent, and its row id is the idempotency key, so Stripe answers
    the first PaymentIntent. A changed order is a new attempt. No attempt (no
    id sent, no table yet, the database slow): fresh tokens and the short key,
    as before.
  */
  const attemptId = attemptIdFrom(body.attemptId)
  const scopeFor = (kind: string, sent: unknown): AttemptScope | null =>
    attemptId ? { attemptId, kind, creatorId: creator.id, productId: product.id, email, paramsHash: orderHash(kind, sent) } : null
  const att: { current: CheckoutAttempt | null } = { current: null }
  const adopt = (a: CheckoutAttempt | null, t: AttemptTokens) => {
    att.current = a
    const use = a ?? t
    applyAttemptTokens(metadata, use, !!user)
    if (use.sessionFingerprint !== cookieFingerprint) {
      cookieFingerprint = use.sessionFingerprint
      setSessionCookie(cookieFingerprint)
    }
  }
  /* Stripe refused the key, or its PaymentIntent cannot be paid any more: a new attempt with new tokens, never an error for the buyer. */
  const renew = async (scope: AttemptScope) => {
    const t = freshTokens()
    adopt(att.current ? await renewCheckoutAttempt(admin, att.current, scope, t) : null, t)
  }
  const afterAttempt = (madeId: string) => {
    const a = att.current
    if (!a) return
    after(async () => {
      await recordAttemptIntent(admin, a.id, madeId)
      if (Math.random() < 0.05) await pruneExpiredAttempts(admin)
    })
  }

  try {
    /*
      THE APP'S APPLE PAY AND GOOGLE PAY. The Capacitor webview cannot show
      those wallets itself (Stripe's controller frame would navigate the app
      away). A Checkout Session on Stripe's own page can, inside the in-app
      browser. The PaymentIntent it creates carries the same metadata as the
      card path, so the same webhook makes the order.
    */
    if (body.walletSheet === true) {
      /* Stripe's page comes back to Storelib's own origin only (lib/billing/return-url), never a host the request merely claims. */
      const originHost = trustedRequestOrigin(request.url)
      const walletParams: Stripe.Checkout.SessionCreateParams = {
        mode: "payment",
        customer_email: email,
        success_url: `${originHost}/pay/wallet-return?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${originHost}/pay/wallet-return?canceled=1`,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: chargeCurrency,
              unit_amount: chargeCents,
              product_data: { name: String(product.title || "Storelib").slice(0, 120) },
            },
          },
        ],
        payment_intent_data: {
          application_fee_amount: fee.platformFeeCents,
          transfer_data: { destination: account },
          metadata,
          ...(params.statement_descriptor_suffix ? { statement_descriptor_suffix: params.statement_descriptor_suffix } : {}),
          ...(params.on_behalf_of ? { on_behalf_of: params.on_behalf_of } : {}),
        },
      }
      /* The same request twice inside a minute (a double tap, a retried request) is one payment form (lib/stripe/resilience); the same order under the page's attempt, for 24 hours. */
      const walletScope = scopeFor("wallet", walletParams)
      if (walletScope) adopt(await openCheckoutAttempt(admin, walletScope, fresh), fresh)
      const createSession = () =>
        stripe.checkout.sessions.create(walletParams, {
          idempotencyKey: att.current ? stripeIdentityKey("product-wallet", [att.current.id], walletParams) : stripeIdempotencyKey("product-wallet", [creator.id, product.id], walletParams),
        })
      let session: Stripe.Checkout.Session
      try {
        session = await createSession()
      } catch (e) {
        if (!walletScope || !att.current || !isIdempotencyMismatch(e)) throw e
        await renew(walletScope)
        session = await createSession()
      }
      if (walletScope && att.current && session.status === "expired") {
        await renew(walletScope)
        session = await createSession()
      }
      afterAttempt(session.id)
      return NextResponse.json({ url: session.url, sessionId: session.id })
    }

    const intentScope = scopeFor("intent", params)
    if (intentScope) adopt(await openCheckoutAttempt(admin, intentScope, fresh), fresh)
    const intentIdempotencyKey = () =>
      att.current ? stripeIdentityKey("product-intent", [att.current.id], params) : stripeIdempotencyKey("product-intent", [creator.id, product.id], params)
    const createIntent = async (): Promise<Stripe.PaymentIntent> => {
      try {
        return await stripe.paymentIntents.create(params, { idempotencyKey: intentIdempotencyKey() })
      } catch (e) {
        /* Stripe refused the statement's part (a suffix it will not take, or an
           account it will not charge on behalf of): the sale goes through with
           Storelib's own line rather than not at all. */
        const message = String((e as Error)?.message || "").toLowerCase()
        const statementPart = (params.statement_descriptor_suffix && message.includes("statement_descriptor")) || (params.on_behalf_of && message.includes("on_behalf_of"))
        if (!statementPart) throw e
        delete params.statement_descriptor_suffix
        delete params.on_behalf_of
        return await stripe.paymentIntents.create(params, { idempotencyKey: intentIdempotencyKey() })
      }
    }
    let intent: Stripe.PaymentIntent
    try {
      intent = await createIntent()
    } catch (e) {
      if (!intentScope || !att.current || !isIdempotencyMismatch(e)) throw e
      await renew(intentScope)
      intent = await createIntent()
    }
    if (intentScope && att.current && intent.status === "canceled") {
      await renew(intentScope)
      intent = await createIntent()
    }
    afterAttempt(intent.id)
    /* The checkout reached Pay: written down after the answer goes back, so
       the button is not slower for it. The start is what a checkout
       reminder is made from (lib/automations/abandoned), and a ticked box
       is a yes whether or not the payment then goes through
       (lib/contacts/checkout-contact). That yes is joining the list, so it
       starts the creator's welcome here, once; the payment's own record of
       the same tick then finds them subscribed and starts nothing
       (lib/contacts/checkout-welcome). */
    const started = intent.id
    const optedIn = checkoutConfig.marketingOptIn && body.emailOptIn === true
    const source = contactSourceOfOrder(origin, product.id)
    after(async () => {
      /* Settings › Checkout › Abandoned checkouts: off, a start is never written, so no reminder can follow it. */
      if (checkoutConfig.abandonedRecovery) await recordCheckoutStart(admin, {
        creatorId: creator.id,
        productId: product.id,
        variantId: variant?.id ?? null,
        productTitle: String(product.title || ""),
        email,
        firstName,
        paymentIntentId: started,
        optedIn,
        source,
      })
      await recordCheckoutStartAttribution(admin, started, attribution)
      if (optedIn) {
        await recordCheckoutContactAndWelcome(admin, { creatorId: creator.id, email, name: `${firstName} ${lastName}`.trim(), basis: "ticked", bought: false, source })
        await recordContactAttribution(admin, creator.id, email, attribution)
      }
    })
    return NextResponse.json({ clientSecret: intent.client_secret, paymentIntentId: intent.id, amountCents: intent.amount })
  } catch (error) {
    console.error("[stripe-session] PaymentIntent failed:", error instanceof Error ? error.message : error)
    /* Nothing to pay, so no place kept under the code's limit. */
    if (holder) await releaseCouponHold(admin, coupon?.id, holder)
    /* Nor a copy under the product's limit. */
    if (saleHolder) await releaseSale(admin, product.id, saleHolder)
    /*
      A SELLER STILL LINKED TO THE OLD STRIPE PLATFORM. Their row can say
      "ready" from before the move, so the gate above lets the checkout
      through, and Stripe then refuses the destination: the buyer was told to
      try again, which would fail the same way forever, and nothing ever let
      the dead account go. Only when Stripe's refusal is about the destination
      is the account itself asked about, and only when it is gone from this
      platform (accountGoneFromPlatform, the same narrow test the payments page uses, which never reads a platform-wide permission failure as one account gone) is
      it released, which closes the gate for everyone after this buyer and
      shows the creator Reconnect payments. Nothing was charged: this is the
      PaymentIntent being created, not confirmed.
    */
    if (refusedDestination(error)) {
      const gone = await stripe.accounts.retrieve(account).then(() => false, (e: unknown) => accountGoneFromPlatform(e))
      if (gone) {
        await releaseConnectedAccount(creator.id, account, "legacy_platform").catch((e) =>
          console.error("[stripe-session] release", e instanceof Error ? e.message.slice(0, 160) : "unknown"),
        )
        return NextResponse.json({ error: "This seller cannot take payments right now. Nothing was charged." }, { status: 409 })
      }
    }
    return NextResponse.json({ error: "The payment could not be started. Nothing was charged. Try again." }, { status: 500 })
  }
}

/** Stripe refused the transfer destination (the connected account), rather than anything else about the payment. */
function refusedDestination(error: unknown): boolean {
  const e = error as { param?: string; message?: string } | null
  return /destination/i.test(e?.param ?? "") || /destination|connected account/i.test(e?.message ?? "")
}

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, max) : ""
}

/* Timed for /admin/performance, one request in five (lib/perf/server-timing.ts). */
export const POST = timed("checkout", "/api/checkout/stripe-session", handlePOST)
