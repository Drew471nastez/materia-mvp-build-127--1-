/**
 * ===========================================================================
 *  ROUND 79: THE CHECKOUT AFTER ROUND 78, FIXED AND AUDITED
 * ===========================================================================
 * The owner, after round 78 made every checkout look like Shopify's:
 *
 *   1. the tab says "Checkout - <who is paid>" (the store, the creator, the
 *      community), never "Checkout - Storelib"; the receipt and the order
 *      page the same way, with their own word
 *   2. on a computer the order stays in view while the form scrolls, its grey
 *      panel still the full height; a phone keeps its bar
 *   3. the chosen shipping method looked broken (a doubled line at the left,
 *      square corners at the left, round at the right): every choice is its
 *      own card with one even 1px border and an 8px corner all round
 *   4. nothing round 78 changed may break a checkout: what it took away is
 *      put back (the order open on a phone where it holds the tip and the
 *      code, a membership's price per month in the bar as [data-total])
 *
 * This suite reads the sources and runs the tab's rule;
 * scripts/check-checkout-r79.mjs measures every flow in Chromium at 390 and
 * 1440 (sticky top, each border and corner, the code, tip, tax, terms, a
 * declined card, shipping and pickup).
 */
import { readFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { checkoutTabTitle } from "@/lib/checkout/share-meta"

let failed = 0
function check(name: string, ok: boolean, detail: unknown = "") {
  if (ok) console.log(`  ok    ${name}`)
  else {
    failed++
    console.log(`  FAIL  ${name}${detail ? `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`)
  }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
/* Code only: comments say what was, and must not count. */
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\{\s*\}/g, "{}")

const page = code("app/(storelib)/checkout/page.tsx")
const sitePage = code("app/(storelib)/checkout/site/page.tsx")
const physicalPage = code("app/(storelib)/checkout/physical/page.tsx")
const orderPage = code("app/(storelib)/checkout/physical/order/[token]/page.tsx")
const receiptPage = code("app/(storelib)/receipt/[token]/page.tsx")
const cartPage = code("app/(storelib)/checkout/cart/page.tsx")
const cartReceipt = code("app/(storelib)/receipt/cart/[sessionId]/page.tsx")
const frame = code("components/checkout/parts/frame.tsx")
const ui = code("components/checkout/parts/ui.tsx")
const pay = code("app/(storelib)/checkout/parts/stripe-pay.tsx")
const client = code("app/(storelib)/checkout/checkout-client.tsx")
const site = code("app/(storelib)/checkout/site/site-checkout.tsx")
const physical = code("app/(storelib)/checkout/physical/physical-checkout.tsx")
const membership = code("app/(storelib)/checkout/membership-checkout.tsx")
const compact = code("components/community/public/compact-pay.tsx")
const summary = code("app/(storelib)/checkout/parts/order-summary.tsx")

console.log("\n1. The tab names who is paid")
check("Checkout - <name>", checkoutTabTitle("Bread Studio") === "Checkout - Bread Studio")
check("a name is cleaned to one line", checkoutTabTitle("  Bread \n Studio ") === "Checkout - Bread Studio")
check("no name: Checkout alone, never Storelib", checkoutTabTitle(null) === "Checkout" && checkoutTabTitle("") === "Checkout" && checkoutTabTitle("Storelib") === "Checkout" && checkoutTabTitle("Checkout") === "Checkout")
check("the receipt and the order page with their own word", checkoutTabTitle("Luca Dragoste", "Your receipt") === "Your receipt - Luca Dragoste" && checkoutTabTitle(null, "Your order") === "Your order")
check("no em dash in the tab", !/—/.test(checkoutTabTitle("A")))
check("Storelib's checkout: the tab is the payee, the share card keeps the product", /title: \{ absolute: tab \}/.test(page) && /const tab = checkoutTabTitle\(payee\)/.test(page) && /openGraph: \{ type: "website", url: canonical, siteName, title,/.test(page))
check("  the store's name through the read the page already makes (cached)", /const readStoreName = cache\(/.test(page) && /storeId \? readStoreName\(storeId\)/.test(page) && /await readStoreName\(product\.creator_id\)/.test(page))
check("  a community's tier names the community; a membership its creator", /readCommunityName\(communityId\)/.test(page) && /product\.type === "membership" \? creatorName/.test(page))
check("  no product: Checkout, not Storelib", /title: \{ absolute: checkoutTabTitle\(null\) \}/.test(page) && !/absolute: "Storelib"/.test(page))
check("a website's checkout: the store's name, from the reads the layout and page share", /export async function generateMetadata/.test(sitePage) && /siteOfThisHost\(/.test(sitePage) && /checkoutBrandOf\(site\.creatorId\)/.test(sitePage) && /absolute: checkoutTabTitle\(brand\?\.name\)/.test(sitePage) && !/export const metadata/.test(sitePage))
check("a shipped order's checkout: the shop, through the page's own cached read", /absolute: checkoutTabTitle\(brand\?\.name\)/.test(physicalPage) && /checkoutBrandOf\(shop\),/.test(physicalPage) && !/checkoutBrand\(db, shop\)/.test(physicalPage))
check("the order page: Your order - <shop>, order and shop read once", /const readOrder = cache\(/.test(orderPage) && /const order = await readOrder\(token\)/.test(orderPage) && /checkoutBrandOf\(order\.creatorId\),/.test(orderPage) && /checkoutTabTitle\(brand\?\.name, "Your order"\)/.test(orderPage))
check("the receipt: Your receipt - <seller>, the receipt read once", /const readReceipt = cache\(/.test(receiptPage) && /const loaded = await readReceipt\(token\)/.test(receiptPage) && /const orderPage = await readOrderPage\(token\)/.test(receiptPage) && /checkoutTabTitle\(seller, "Your receipt"\)/.test(receiptPage))
check("the old forwarding addresses never add | Storelib", /title: \{ absolute: "Checkout" \}/.test(cartPage) && /title: \{ absolute: "Your order" \}/.test(cartReceipt))
check("checkout responses keep their robots and are never made public", /robots: \{ index: false, follow: false \}/.test(sitePage) && /robots: \{ index: false, follow: false \}/.test(physicalPage) && /referrer: "no-referrer"/.test(receiptPage))

console.log("\n2. The order stays in view on a computer")
check("the content of the order is sticky from 1024px", /data-summary-body=""/.test(frame) && /lg:sticky lg:top-\[env\(safe-area-inset-top,0px\)\]/.test(frame))
check("  its fold's clip is a phone's only (overflow-hidden would stop the sticky)", /min-h-0 overflow-hidden lg:overflow-visible/.test(frame))
check("  the grey panel and the column under it run the full height", /lg:flex lg:flex-col lg:border-b-0 lg:border-l/.test(frame) && /lg:flex-1 lg:grid-rows-\[1fr\]/.test(frame))
check("  an order taller than the screen scrolls inside itself", /lg:max-h-\[calc\(100dvh-env\(safe-area-inset-top,0px\)\)\] lg:overflow-y-auto/.test(frame))
check("a phone keeps the Show order summary bar", /data-summary-toggle=""/.test(frame) && /lg:hidden/.test(frame) && /aria-expanded=\{shown\}/.test(frame) && /aria-controls="checkout-order"/.test(frame))

console.log("\n3. Every choice is a clean card")
check("one card: 1px border, 8px corner, accent and tint when chosen, no ring", /OPTION_CARD = "rounded-\[10px\] border /.test(ui) /* Changed on purpose (round 80): the fields' 10px corner. */ && /OPTION_ON = "border-\[var\(--ck-accent,#2563eb\)\] bg-\[color-mix/.test(ui) && /export function optionCard/.test(ui) && !/shadow/.test(ui.match(/OPTION_(CARD|ON|OFF) = "[^"]*"/g)?.join(" ") ?? "shadow"))
for (const [name, src] of [["a website's checkout", site], ["a shipped order's checkout", physical]] as const) {
  check(`${name}: shipping methods and pickup points are cards`, /data-shipping-methods=""/.test(src) && (src.match(/data-option-card=""/g) ?? []).length >= 3 && /optionCard\(/.test(src))
  check(`${name}: no inset ring, no clipped box around the choices`, !/shadow-\[inset_0_0_0_1px_var\(--ck-accent/.test(src) && !/overflow-hidden rounded-\[8px\] border border-\[#d9d9d9\]/.test(src))
}
check("Ship or Pick up, Monthly or Yearly, card or cash: one border, no ring", [site, physical, membership, pay].every((s) => !/(?<!focus:|focus-within:)shadow-\[0_0_0_1px_var\(--ck-accent/.test(s)) && /optionCard\(on,/.test(membership) && /optionCard\(\s*byCash === value/.test(pay))
check("Stripe's chosen tile: one border in the accent, no second ring", /"\.Tab--selected, \.Tab--selected:hover, \.Tab--selected:focus": \{ border: `1px solid \$\{accent\}`, backgroundColor: tint\(accent\), boxShadow: "none"/.test(pay))
check("the community's compact form: the chosen way to pay has one border", !/on \? "border-\[var\(--ck-accent,#2563eb\)\] shadow-/.test(compact))

console.log("\n4. What round 78 took away, back")
check("the order is open on a phone as the page arrives where it holds the tip and the code", /<CheckoutSplit summary=\{details\(""\)\} total=\{money\(total\)\} defaultOpen>/.test(client) && /summaryLabel=\{ct\("Pay \{shop\}", \{ shop: brand\.name \}\)\} defaultOpen>/.test(site))
check("  a shipped order's checkout folds it, as before round 78", /<CheckoutSplit summary=\{quote \? summary :/.test(physical) && !/<CheckoutSplit[^>]*defaultOpen/.test(physical))
check("a membership's bar says the price and what it is per, as [data-total] (scripts/check-memberships)", /total=\{`\$\{moneyExact\(priceCents\)\}\/\$\{interval === "year" \? "year" : "month"\}`\}/.test(membership) && /data-due-today=""/.test(membership))
check("the marks tests and scripts read are all still drawn", /data-summary=""/.test(frame) && /data-total=""/.test(frame) && /data-checkout-split=""/.test(frame) && /data-pay=""/.test(ui) && /data-checkout-email=""/.test(pay) && /data-promo-state=\{state\}/.test(summary) && /data-line-item=""/.test(summary) && /data-pay=""/.test(physical))
check("terms still gate Pay, the news box only where asked", /id="checkout-agree"/.test(client) && /Tick the box to agree to the Terms and Conditions\./.test(client) && /checkoutConfig\.marketingOptIn \?/.test(client) && /config\.marketingOptIn \?/.test(physical))
check("a 3D Secure return is still finished from the address", /searchParams\.get\("payment_intent"\)/.test(client) && /searchParams\.get\("redirect_status"\)/.test(client))
check("Bought this before? Email me my link is still offered", /<AccessLink/.test(client) && /<AccessLink/.test(site))
check("the checkout is never cached for strangers (no revalidate or static export added)", ![page, sitePage, physicalPage].some((s) => /export const revalidate|force-static/.test(s)))

console.log("\nThe probe")
check("scripts/check-checkout-r79.mjs and its fixtures exist", existsSync(join(process.cwd(), "scripts/check-checkout-r79.mjs")) && existsSync(join(process.cwd(), "scripts/render-checkout-r79.tsx")))
const copy = [frame, ui, read("lib/checkout/share-meta.ts")].join("\n")
check("no AI words, no em dash in the new words", !/\b(unlock|elevate|seamless|effortless|supercharge|powerful)\b/i.test(copy) && !/"[^"\n]*—[^"\n]*"/.test(frame + ui))

if (failed) {
  console.log(`\n${failed} failed`)
  process.exit(1)
}
console.log("\nall passed")
