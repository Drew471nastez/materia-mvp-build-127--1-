/**
 * Round 79's checkouts for scripts/check-checkout-r79.mjs, drawn by their real
 * components with fixture data, Next's router and links stood in for:
 *
 *   ?which=product      Storelib's own checkout (checkout-client.tsx): a paid
 *                       download with options, tax by country, the news box
 *   ?which=free         the same checkout for a free product (Get it free)
 *   ?which=membership   a membership (membership-checkout.tsx), monthly and yearly
 *   ?which=site         a website's cart (site/site-checkout.tsx): three lines,
 *                       three shipping methods, two pickup points, in euros
 *   ?which=physical     a shipped order's checkout on storelib.com
 *                       (physical/physical-checkout.tsx), three methods, pickup
 *
 * Stripe's iframes cannot be reached from the sandbox: the probe swaps
 * @stripe/react-stripe-js for plain boxes that say they are ready. Every
 * /api call is answered by the probe (a quote is the fixture again; a code
 * is SAVE10 or refused).
 */
import React from "react"
import { createRoot } from "react-dom/client"
import CheckoutPageClient from "@/app/(storelib)/checkout/checkout-client"
import MembershipCheckout from "@/app/(storelib)/checkout/membership-checkout"
import { SiteCheckout } from "@/app/(storelib)/checkout/site/site-checkout"
import { PhysicalCheckout } from "@/app/(storelib)/checkout/physical/physical-checkout"
import { CheckoutCurrency } from "@/components/checkout/parts/ui"
import { checkoutConfig } from "@/lib/store/checkout-config"
import type { SiteQuote } from "@/lib/checkout/site-quote-server"
import { encodeItems } from "@/lib/physical/cart-link"

const which = new URLSearchParams(location.search).get("which") || "product"
const SHOP = "c0000000-0000-4000-8000-000000000001"

function plain(width: number, height: number, color: string): string {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")!
  ctx.fillStyle = color
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = "rgba(255,255,255,0.3)"
  ctx.fillRect(width * 0.3, height * 0.25, width * 0.4, height * 0.5)
  return canvas.toDataURL("image/png")
}
const picture = plain(240, 240, "#c8b8a6")
const picture2 = plain(240, 240, "#9fb3c8")

const line = (id: string, title: string, variantName: string | null, quantity: number, unitCents: number, image: string | null) => ({
  productId: id,
  variantId: variantName ? `${id.slice(0, -2)}v1` : null,
  title,
  variantName,
  imageUrl: image,
  type: "physical",
  quantity,
  unitCents,
  discountCents: 0,
  requiresShipping: true,
  maxQuantity: 9,
})

const shipped: SiteQuote = {
  kind: "ships",
  creatorId: SHOP,
  lines: [
    line("a0000000-0000-4000-8000-0000000000b2", "Stoneware mug", "Sand", 2, 2400, picture),
    line("a0000000-0000-4000-8000-0000000000b3", "Linen tea towel", "Blue stripe", 1, 1800, picture2),
    line("a0000000-0000-4000-8000-0000000000b4", "Oak serving board", null, 1, 5200, null),
  ],
  dropped: [],
  stockIssues: [],
  requiresShipping: true,
  coupon: null,
  couponError: null,
  delivery: {
    ok: true,
    options: [
      { id: "r1", name: "Standard", priceCents: 490, estimate: "3 to 5 business days" },
      { id: "r2", name: "Express", priceCents: 1290, estimate: "1 to 2 business days" },
      { id: "r3", name: "Economy", priceCents: 0, estimate: "5 to 8 business days" },
    ],
    selectedId: "r1",
    needsCountry: false,
  },
  pickups: [
    { id: "p1", name: "Studio, Strada Lunga 4", address: ["Strada Lunga 4", "Brasov"], instructions: "Ring the bell at the side door.", ready: "Usually ready in 24 hours" },
    { id: "p2", name: "Market stall", address: ["Piata Sfatului", "Brasov"], instructions: null, ready: null },
  ],
  totals: { itemsSubtotalCents: 11800, discountCents: 0, shippingCents: 490, shippingDiscountCents: 0, taxCents: 2050, taxIncluded: true, totalCents: 12290, taxLabel: "VAT 19%" },
  physical: true,
  shipsTo: ["RO", "DE", "FR"],
} as unknown as SiteQuote

/* What the probe's server answers for a quote: the fixture, with the method asked for chosen. */
;(window as unknown as { __quote: unknown }).__quote = shipped

const root = createRoot(document.getElementById("app")!)
const product = {
  id: "2bfe1ed7-0769-4ff0-a4a4-efb90f13e897",
  title: "Linen overshirt pattern",
  slug: "linen-overshirt-pattern",
  description: null,
  price_cents: 2900,
  thumbnail_url: picture,
  type: "digital",
}
const creator = { id: "c1", name: "Luca Dragoste", avatar_url: null, username: "lucadragoste" }
const variants = [
  { id: "v1", name: "PDF, A4 and US letter", description: null, priceCents: 2900 },
  { id: "v2", name: "PDF and projector file", description: null, priceCents: 3900 },
]

if (which === "membership") {
  root.render(
    <MembershipCheckout
      product={{ id: "11111111-1111-4111-8111-111111111111", title: "Studio membership", thumbnail_url: picture } as never}
      creator={{ id: "c1", name: "Luca Dragoste", avatar_url: null, username: "lucadragoste" } as never}
      plan={{ monthlyPriceCents: 900, yearlyPriceCents: 9000, trialDays: 0, currency: "usd", benefits: ["Every new lesson", "The members chat"] } as never}
      userEmail={null}
      isLoggedIn={false}
    />,
  )
} else if (which === "site") {
  root.render(
    <CheckoutCurrency currency="EUR">
      <SiteCheckout
        shopId={SHOP}
        brand={{ name: "Bread Studio", imageUrl: null, kind: null }}
        shopUrl="https://bread.studio/"
        backTo="https://bread.studio/cart"
        items={shipped.lines.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity }))}
        wholeCart={false}
        couponCode={null}
        initialQuote={shipped}
        initialError={null}
        config={checkoutConfig({ nameFields: "first_and_last", phone: "optional", marketingOptIn: true })}
        buyer={null}
        lockedEmail={null}
        needsSignIn={false}
        initialCountry="RO"
        lang="en"
      />
    </CheckoutCurrency>,
  )
} else if (which === "physical") {
  /* The cart travels in the link (?items=), as the shop's Check out sends it. */
  const items = shipped.lines.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity }))
  history.replaceState(null, "", `${location.pathname}${location.search}&items=${encodeItems(items)}`)
  root.render(
    <CheckoutCurrency currency="EUR">
      <PhysicalCheckout
        shopId={SHOP}
        shopName="Bread Studio"
        brand={{ name: "Bread Studio", imageUrl: null, kind: null }}
        shopUrl="https://bread.studio/"
        config={checkoutConfig({ marketingOptIn: true })}
        buyer={{ signedIn: true, confirmed: true }}
        initialCountry="RO"
        initialQuote={{ items: shipped.lines.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity })), country: "RO", quote: shipped }}
      />
    </CheckoutCurrency>,
  )
} else {
  const free = which === "free"
  root.render(
    <CheckoutCurrency currency="EUR">
      <CheckoutPageClient
        product={{ ...product, price_cents: free ? 0 : 2900 }}
        creator={creator}
        userEmail={null}
        isLoggedIn={false}
        checkoutConfig={checkoutConfig({ marketingOptIn: true })}
        selectedVariant={free ? null : { id: "v1", name: variants[0].name, description: null, priceCents: 2900 }}
        allVariants={free ? [] : variants}
        checkoutTax={
          free
            ? null
            : { included: false, regions: [{ id: "t1", country: "RO", rateBps: 1900, name: "VAT" }, { id: "t2", country: "DE", rateBps: 1900, name: "VAT" }], overrides: [], country: "RO" }
        }
      />
    </CheckoutCurrency>,
  )
}
