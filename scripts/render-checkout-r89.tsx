/**
 * Round 89's checkouts for scripts/check-buyer-visual-r89.mjs: the same real
 * components as round 79's probe (scripts/render-checkout-r79.tsx), with the
 * data a real shop sends on a bad day: long titles and names with no spaces
 * to break at, many options, big prices and other currencies.
 *
 *   ?which=product | free | membership | site | physical
 *   &cur=EUR|JPY|USD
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

const q = new URLSearchParams(location.search)
const which = q.get("which") || "product"
const cur = q.get("cur") || "EUR"
const SHOP = "c0000000-0000-4000-8000-000000000001"

function plain(width: number, height: number, color: string): string {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext("2d")!
  ctx.fillStyle = color
  ctx.fillRect(0, 0, width, height)
  return canvas.toDataURL("image/png")
}
const wide = plain(800, 300, "#c8b8a6")
const tall = plain(300, 800, "#9fb3c8")

const LONG = "Handgeschöpftes Büttenpapier-Notizbuch mit Fadenheftung, Lederrücken und Lesebändchen in limitierter Sonderauflage"
const WORD = q.get("word") || "Donaudampfschifffahrtsgesellschaftskapitänsmützensammlung"
const SHOPNAME = "Atelier Wunderkammer für Handgemachte Papierwaren und Buchbinderei"
const big = cur === "JPY" ? 1234567800 : 9999999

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
  maxQuantity: 99,
})

const shipped: SiteQuote = {
  kind: "ships",
  creatorId: SHOP,
  lines: [
    line("a0000000-0000-4000-8000-0000000000b2", LONG, "Nachtblau / Extra groß / Mit persönlicher Prägung auf dem Rücken", 12, big, wide),
    line("a0000000-0000-4000-8000-0000000000b3", WORD, WORD, 1, big, tall),
    line("a0000000-0000-4000-8000-0000000000b4", "Oak serving board", null, 99, big, null),
  ],
  dropped: [],
  stockIssues: [],
  requiresShipping: true,
  coupon: null,
  couponError: null,
  delivery: {
    ok: true,
    options: [
      { id: "r1", name: "Versicherter Expressversand mit Sendungsverfolgung und Unterschrift", priceCents: big, estimate: "Zustellung innerhalb von einem bis zwei Werktagen" },
      { id: "r2", name: WORD, priceCents: 1290, estimate: WORD },
      { id: "r3", name: "Economy", priceCents: 0, estimate: "5 to 8 business days" },
    ],
    selectedId: "r1",
    needsCountry: false,
  },
  pickups: [
    { id: "p1", name: SHOPNAME, address: ["Strada Lunga 4", WORD], instructions: "Ring the bell at the side door.", ready: "Usually ready in 24 hours" },
  ],
  totals: { itemsSubtotalCents: big * 112, discountCents: 0, shippingCents: big, shippingDiscountCents: 0, taxCents: big * 21, taxIncluded: true, totalCents: big * 113, taxLabel: "MwSt. 19 % (Deutschland)" },
  physical: true,
  shipsTo: ["RO", "DE", "FR"],
} as unknown as SiteQuote
;(window as unknown as { __quote: unknown }).__quote = shipped

const root = createRoot(document.getElementById("app")!)
const product = { id: "2bfe1ed7-0769-4ff0-a4a4-efb90f13e897", title: LONG, slug: "x", description: null, price_cents: big, thumbnail_url: wide, type: "digital" }
const creator = { id: "c1", name: SHOPNAME, avatar_url: null, username: "wunderkammer" }
const variants = Array.from({ length: 9 }, (_, i) => ({ id: `v${i}`, name: i === 1 ? WORD : `Ausgabe ${i + 1}: PDF, ePub und Druckvorlage in A4, A5 und US Letter`, description: null, priceCents: big + i * 100 }))

if (which === "membership") {
  root.render(
    <MembershipCheckout
      product={{ id: "11111111-1111-4111-8111-111111111111", title: LONG, thumbnail_url: tall } as never}
      creator={creator as never}
      plan={{ monthlyPriceCents: big, yearlyPriceCents: big * 10, trialDays: 14, currency: cur.toLowerCase(), benefits: [LONG, WORD] } as never}
      userEmail={null}
      isLoggedIn={false}
    />,
  )
} else if (which === "site") {
  root.render(
    <CheckoutCurrency currency={cur}>
      <SiteCheckout
        shopId={SHOP}
        brand={{ name: SHOPNAME, imageUrl: null, kind: null }}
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
  const items = shipped.lines.map((l) => ({ productId: l.productId, variantId: l.variantId, quantity: l.quantity }))
  history.replaceState(null, "", `${location.pathname}${location.search}&items=${encodeItems(items)}`)
  root.render(
    <CheckoutCurrency currency={cur}>
      <PhysicalCheckout
        shopId={SHOP}
        shopName={SHOPNAME}
        brand={{ name: SHOPNAME, imageUrl: null, kind: null }}
        shopUrl="https://bread.studio/"
        config={checkoutConfig({ marketingOptIn: true })}
        buyer={{ signedIn: true, confirmed: true }}
        initialCountry="RO"
        initialQuote={{ items, country: "RO", quote: shipped }}
      />
    </CheckoutCurrency>,
  )
} else {
  const free = which === "free"
  root.render(
    <CheckoutCurrency currency={cur}>
      <CheckoutPageClient
        product={{ ...product, price_cents: free ? 0 : big }}
        creator={creator}
        userEmail={null}
        isLoggedIn={false}
        checkoutConfig={checkoutConfig({ marketingOptIn: true })}
        selectedVariant={free ? null : variants[1]}
        allVariants={free ? [] : variants}
        checkoutTax={free ? null : { included: false, regions: [{ id: "t1", country: "RO", rateBps: 1900, name: "Mehrwertsteuer (ermäßigter Satz)" }], overrides: [], country: "RO" }}
      />
    </CheckoutCurrency>,
  )
}
