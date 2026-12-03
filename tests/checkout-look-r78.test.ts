/**
 * ===========================================================================
 *  ROUND 78: EVERY CHECKOUT A LITTLE MORE LIKE SHOPIFY'S
 * ===========================================================================
 * The owner: make every checkout across Storelib feel "a little bit" more like
 * Shopify's checkout, clean and smooth. One shared set of parts:
 *
 *   components/checkout/parts/frame.tsx   the page: form on white at the left
 *                                         (520px), order on a #f5f5f5 panel
 *                                         at the right, full height behind a
 *                                         hairline; Show order summary on a
 *                                         phone; the bar (hairline, bag)
 *   components/checkout/parts/ui.tsx      56px fields with the label inside,
 *                                         #d9d9d9, 8px; 20px headings; Pay
 *                                         64px in the accent (blue by default)
 *   parts/stripe-pay.tsx                  Stripe's fields through the
 *                                         Appearance API to match; tiles for
 *                                         the ways to pay; Express checkout
 *                                         heading, row, OR
 *   parts/order-summary.tsx               64px picture with a quantity badge,
 *                                         the code field with Apply inside,
 *                                         Total with the currency code
 *
 * Nothing about money moved: the same server calls, in the same order. This
 * suite reads the sources; scripts/check-checkout-r78.mjs measures the pages
 * in Chromium at 390 and 1440.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"

let failed = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`  ok    ${name}`)
  else {
    failed++
    console.log(`  FAIL  ${name}${detail ? `\n        ${detail}` : ""}`)
  }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

const frame = read("components/checkout/parts/frame.tsx")
const ui = read("components/checkout/parts/ui.tsx")
const css = read("app/globals.css")
const pay = read("app/(storelib)/checkout/parts/stripe-pay.tsx")
const summary = read("app/(storelib)/checkout/parts/order-summary.tsx")
const bar = read("app/(storelib)/checkout/parts/shop-bar.tsx")
const client = read("app/(storelib)/checkout/checkout-client.tsx")
const site = read("app/(storelib)/checkout/site/site-checkout.tsx")
const physical = read("app/(storelib)/checkout/physical/physical-checkout.tsx")
const membership = read("app/(storelib)/checkout/membership-checkout.tsx")
const skeleton = read("app/(storelib)/checkout/checkout-skeleton.tsx")
const compact = read("components/community/public/compact-pay.tsx")
const instant = read("components/checkout/instant-checkout.tsx")

console.log("\nOne page shape for every checkout")
check("the order is the right column on a computer and first on a phone", /lg:col-start-2 lg:row-start-1/.test(frame) && /lg:col-start-1 lg:row-start-1/.test(frame))
check("the order's panel is #f5f5f5 behind a hairline", /bg-\[#f5f5f5\]/.test(frame) && /lg:border-l/.test(frame))
check("the form is at most 520px, against the middle", /max-w-\[520px\] lg:ml-auto lg:mr-0/.test(frame))
check("a phone folds the order into Show order summary with the total", /Show order summary/.test(frame) && /Hide order summary/.test(frame) && /data-total=""/.test(frame))
check("a computer has it open in the server's HTML (no shift on waking)", /lg:grid-rows-\[1fr\] lg:opacity-100/.test(frame))
for (const [name, src] of [["Storelib's checkout", client], ["a website's checkout", site], ["a shipped order's checkout", physical], ["a membership", membership]] as const) {
  check(`${name} draws the shared page`, /<CheckoutSplit\b/.test(src) && /<CheckoutAccent>/.test(src))
  check(`${name} has no shadowed white half left`, !/shadow-\[-8px_0_24px_-14px/.test(src))
}
check("the loading frame is the same shape", /bg-\[#f5f5f5\]/.test(skeleton) && /lg:col-start-2/.test(skeleton) && !/shadow-\[-8px_0_24px/.test(skeleton))

console.log("\nThe bar")
check("a hairline and no shadow", /border-b border-\[#dedede\]/.test(frame) && !/shadow/.test(frame.match(/BAR_CLASS = "[^"]*"/)?.[0] ?? "shadow"))
check("the bag at the right, Continue shopping by name", /ShoppingBag/.test(frame) && /aria-label=\{name\}/.test(frame) && /Continue shopping/.test(frame))
check("the shop bar and Storelib's own bar both use it", /<BagLink/.test(bar) && /<BagLink/.test(client) && /BAR_INNER/.test(membership))

console.log("\nFields, headings, Pay")
/* Changed on purpose (round 80): Shopify's field, 48px, #dedede, a 10px corner, 14px with an #707070 placeholder (tests/checkout-inputs-r80). */
check("fields are 48px, #dedede, a 10px corner, a ring in the accent", /ck-input block h-12/.test(ui) && /border-\[#dedede\]/.test(ui) && /rounded-\[10px\]/.test(ui) && /focus:shadow-\[0_0_0_1px_var\(--ck-accent,#2563eb\)\]/.test(ui))
check("the label sits inside the box and floats up on focus or a value", /\.ck-field > \.ck-input ~ \.ck-label/.test(css) && /\.ck-input:placeholder-shown:not\(:focus\) ~ \.ck-label/.test(css) && !/:has\([^)]*:focus/.test(css)) /* Changed on purpose (round 78): read by a sibling rule, the label after the box, not :has() on the focus (editor-engine-w4b). */
check("the scaled label is narrowed first, so it never widens the page", /max-width: calc\(\(100% - 24px\) \/ 1\.1667\)/.test(css)) /* Changed on purpose (round 80): 12px in from each side of the 48px box, 13 before. */
check("headings are 20px", /text-\[20px\] font-semibold/.test(ui))
check("Pay is 64px with an 8px corner in the accent", /h-16 w-full[^"]*rounded-\[8px\] bg-\[var\(--ck-accent,#2563eb\)\]/.test(ui))
check("the accent is blue unless a checkout is given the store's colour", /CHECKOUT_BLUE = "#2563eb"/.test(ui) && /export function CheckoutAccent/.test(ui))

console.log("\nStripe's fields")
check("drawn through the Appearance API with the checkout's values", /labels: "floating"/.test(pay) && /FIELD_BORDER/.test(pay) && /borderRadius: FIELD_RADIUS/.test(pay) /* Changed on purpose (round 80): the fields' own 10px corner, ui FIELD_RADIUS. */ && /colorPrimary: accent/.test(pay))
check("the ways to pay as tiles, the chosen one on the accent", /type: "tabs"/.test(pay) && /\.Tab--selected/.test(pay))
check("Express checkout heading over the wallet row, then OR", /data-express-heading/.test(pay) && /buttonHeight: 55/.test(pay) && /<OrDivider \/>/.test(pay))
check("the secure line under Payment", /All transactions are secure and encrypted\./.test(pay))
check("no new payment provider in the express row", /paypal: "never"/.test(pay) && /klarna: "never"/.test(pay) && /amazonPay: "never"/.test(pay))

console.log("\nThe order")
check("a 64px picture with the quantity badge on its corner", /h-16 w-16/.test(summary) && /data-qty-badge/.test(summary) && /data-qty-badge/.test(site) && /data-qty-badge/.test(physical))
check("the code field is always open, Apply inside it, greyed until typed", /data-promo-apply/.test(summary) && /disabled=\{!code\.trim\(\) \|\| busy\}/.test(summary) && !/data-promo="add"/.test(summary))
check("Total with the currency code before the amount", /data-total-currency/.test(summary) && /ct\("Total"\)/.test(summary))
check("a screen reader still hears the quantity", /ct\("Qty \{quantity\}", \{ quantity: 1 \}\)/.test(summary))

console.log("\nThe smaller checkouts match")
/* Changed on purpose (round 80): the card box is the fields' 48px with a 10px corner. */
check("the compact card form (community, instant): 48px card box, 64px Pay in the accent", /relative flex h-12 items-center rounded-\[10px\]/.test(compact) && /h-16 w-full[^"]*bg-\[var\(--ck-accent,#2563eb\)\]/.test(compact))
check("the instant checkout's fields are the checkout's", /const field = "ck-input h-12 w-full rounded-\[10px\] border border-\[#dedede\]/.test(instant)) /* Changed on purpose (round 80): Shopify's field, as ui inputClass. */

console.log("\nNothing about money moved")
check("the intent is still created through createIntent, then confirmed", /createIntent\(contact, methods\)/.test(pay) && /stripe\.confirmPayment\(/.test(pay) && /elements\.submit\(\)/.test(pay))
check("the marketing box only where the store asks for it", /checkoutConfig\.marketingOptIn \?/.test(client) && /config\.marketingOptIn \?/.test(physical))
const copy = [frame, ui, pay, summary].join("\n")
check("no em dashes in the new words", !/"[^"\n]*—[^"\n]*"/.test(frame) && !/All transactions[^\n]*—/.test(pay))
check("no AI words", !/\b(unlock|elevate|seamless|effortless|supercharge)/i.test(copy))

if (failed) {
  console.log(`\n${failed} failed`)
  process.exit(1)
}
console.log("\nall passed")
