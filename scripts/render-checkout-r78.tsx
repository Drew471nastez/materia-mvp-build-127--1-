/**
 * Round 78's checkouts for scripts/check-checkout-r78.mjs, drawn by their real
 * components with fixture data, Next's router and links stood in for:
 *
 *   ?which=product      Storelib's own checkout (checkout-client.tsx), a paid download
 *   ?which=membership   a membership (membership-checkout.tsx), monthly and yearly
 *
 * Stripe's iframes cannot be reached from the sandbox, so the probe swaps
 * @stripe/react-stripe-js for a stand-in (.checkout-r78-probe/stripe.jsx)
 * that draws a plain box where each Stripe element goes and says it is ready.
 * What is measured is Storelib's own markup around them.
 */
import React from "react"
import { createRoot } from "react-dom/client"
import CheckoutPageClient from "@/app/(storelib)/checkout/checkout-client"
import MembershipCheckout from "@/app/(storelib)/checkout/membership-checkout"
import { checkoutConfig } from "@/lib/store/checkout-config"

const which = new URLSearchParams(location.search).get("which") || "product"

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

const root = createRoot(document.getElementById("app")!)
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
} else {
  root.render(
    <CheckoutPageClient
      product={{
        id: "2bfe1ed7-0769-4ff0-a4a4-efb90f13e897",
        title: "Linen overshirt pattern",
        slug: "linen-overshirt-pattern",
        description: null,
        price_cents: 2900,
        thumbnail_url: picture,
        type: "digital",
      }}
      creator={{ id: "c1", name: "Luca Dragoste", avatar_url: null, username: "lucadragoste" }}
      userEmail={null}
      isLoggedIn={false}
      checkoutConfig={checkoutConfig({ marketingOptIn: true })}
    />,
  )
}
