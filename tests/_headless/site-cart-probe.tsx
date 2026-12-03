/**
 * The probe page for tests/site-cart-extras-r81.test.ts: the real cart
 * provider (components/website-builder/site-cart.tsx) mounted the way a live
 * page mounts it (and, asked, the /cart page's body inside it), with what it
 * holds put on window so the test can read it and press it. Nothing here
 * stands in for the code under test.
 */
import { useEffect } from "react"
import { createRoot } from "react-dom/client"
import { SiteCartProvider, useSiteCart } from "@/components/website-builder/site-cart"
import { CartPageBody } from "@/components/website-builder/cart-page-body"

/* `__PAGE__ = "cart"`: the shop's /cart page body inside the provider, as app/(site)/w/[username]/cart draws it. */
type ProbeWindow = Window & { __SHOP__: string; __PAGE__?: string; __cart?: ReturnType<typeof useSiteCart> }
const w = window as unknown as ProbeWindow
const PALETTE = { bg: "#ffffff", text: "#1a1a2e", heading: "#1a1a2e", border: "#e5e7eb", buttonBg: "#1a1a2e", buttonText: "#ffffff" }

function Expose() {
  const cart = useSiteCart()
  useEffect(() => {
    w.__cart = cart
  }, [cart])
  return <p data-count={cart.count} data-ready={cart.ready ? "1" : "0"}>{cart.count}</p>
}

createRoot(document.getElementById("app")!).render(
  <SiteCartProvider shopId={w.__SHOP__} currency="USD">
    <Expose />
    {w.__PAGE__ === "cart" ? <CartPageBody palette={PALETTE} radius={10} /> : null}
  </SiteCartProvider>,
)
