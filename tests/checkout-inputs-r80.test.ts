/**
 * ===========================================================================
 *  ROUND 80: EVERY CHECKOUT'S FIELDS AS SHOPIFY'S
 * ===========================================================================
 * The owner's screenshots of Shopify's checkout: 48px fields, a 10px corner,
 * a #dedede hairline, 14px text with an #707070 placeholder, 11px in; the
 * label floating inside; a question mark with a dark bubble on Email, the
 * security code and Shipping. This suite reads the sources;
 * scripts/check-checkout-inputs-r80.mjs measures them in Chromium at 390 and
 * 1280.
 */
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

let failed = 0
function check(name: string, ok: boolean) {
  if (ok) console.log(`  ok    ${name}`)
  else {
    failed++
    console.log(`  FAIL  ${name}`)
  }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const ui = read("components/checkout/parts/ui.tsx")
const tip = read("components/checkout/parts/info-tip.tsx")
const css = read("app/globals.css")
const pay = read("app/(storelib)/checkout/parts/stripe-pay.tsx")
const site = read("app/(storelib)/checkout/site/site-checkout.tsx")
const physical = read("app/(storelib)/checkout/physical/physical-checkout.tsx")
const client = read("app/(storelib)/checkout/checkout-client.tsx")
const membership = read("app/(storelib)/checkout/membership-checkout.tsx")
const card = read("app/(storelib)/checkout/parts/native-card.tsx")
const phone = read("app/(storelib)/checkout/parts/phone-input.tsx")
const compact = read("components/community/public/compact-pay.tsx")

console.log("\nThe field")
check("48px, a 10px corner, #dedede, 11px in, 14px, an #707070 placeholder", /"ck-input block h-12 w-full min-w-0 rounded-\[10px\] border border-\[#dedede\] bg-white px-\[11px\] text-\[14px\][^"]*placeholder:text-\[#707070\]/.test(ui))
check("the focus is the accent's border and a 1px ring", /focus:border-\[var\(--ck-accent,#2563eb\)\] focus:shadow-\[0_0_0_1px_var\(--ck-accent,#2563eb\)\]/.test(ui))
check("the label floats by its sibling rule, never :has() on the focus", /\.ck-field > \.ck-input ~ \.ck-label \{[^}]*top: 6px/.test(css) && /\.ck-field > \.ck-input:placeholder-shown:not\(:focus\) ~ \.ck-label/.test(css) && !/:has\([^)]*:focus/.test(css))
check("an empty select's label sits in the middle too", /\.ck-field > select\.ck-input\[data-empty\] ~ \.ck-label/.test(css) && /data-empty=\{value \? undefined : ""\}/.test(site) && /className="ck-chevron"/.test(site))
check("16px on iOS alone, Shopify's 14px on every other phone", /@supports \(-webkit-touch-callout: none\) \{\s*\.ck-input \{ font-size: 16px; \}/.test(css) && /input\.ck-input:not\(\.theme-checkbox\):not\(\.theme-checkbox-purple\),[\s\S]{0,80}font-size: 14px !important/.test(css))
check("the checkbox: 18px, a 4px corner, filled in the accent", /h-\[18px\] w-\[18px\] cursor-pointer appearance-none rounded-\[4px\]/.test(ui) && /rounded-\[4px\] bg-\[var\(--ck-accent,#2563eb\)\]/.test(ui))
check("the shipped order's checkout uses the same field and checkbox", /const INPUT = inputClass/.test(physical) && /<CheckRow id="physical-news"/.test(physical))
check("the phone field matches", /flex h-12 w-full items-stretch overflow-hidden rounded-\[10px\] border/.test(phone) && /border-\[#dedede\] focus-within:border-\[var\(--ck-accent/.test(phone))
check("the community card box matches", /relative flex h-12 items-center rounded-\[10px\] border bg-white px-\[11px\]/.test(compact))

console.log("\nStripe's fields")
check("the same border, corner and placeholder, 14px (16px on iOS)", /colorTextPlaceholder: FIELD_PLACEHOLDER/.test(pay) && /borderRadius: FIELD_RADIUS/.test(pay) && /zoomsSmallFields\(\) \? "16px" : "14px"/.test(pay) && /"\.Input": \{ border: `1px solid \$\{FIELD_BORDER\}`/.test(pay))
check("tiles on the same corner", /"\.Tab": \{ border: `1px solid \$\{FIELD_BORDER\}`, borderRadius: FIELD_RADIUS/.test(pay))

console.log("\nThe question mark")
check("a button named, described by the sentence", /type="button"/.test(tip) && /aria-label=\{label \?\? ct\("More information"\)\}/.test(tip) && /aria-describedby=\{tipId\}/.test(tip) && /<span id=\{tipId\} role="tooltip" hidden>/.test(tip))
check("hover, focus and tap open it; Escape closes it", /onPointerEnter/.test(tip) && /onFocus=\{\(\) => setOpen\(true\)\}/.test(tip) && /e\.key === "Escape"/.test(tip) && /press\.current\.wasOpen/.test(tip))
check("drawn into <body> at a fixed place, inside the screen, under the mark when there is no room above", /createPortal\(/.test(tip) && /document\.body/.test(tip) && /fixed z-\[1000\]/.test(tip) && /const below = r\.top - GAP - h < EDGE/.test(tip) && /vw - EDGE - w/.test(tip))
check("#1a1a1a, white 13px, centred, 8px corner, 10px by 14px, at most 230px", /rounded-\[8px\] bg-\[#1a1a1a\] px-3\.5 py-2\.5 text-center text-\[13px\]/.test(tip) && /max-w-\[min\(230px,calc\(100vw-16px\)\)\]/.test(tip))
check("on Email in every checkout", /tip="Your receipt and order updates go here\."/.test(client) && /tip=\{ct\("Your receipt and order updates go here\."\)\}/.test(site) && /<InfoTip text=\{ct\("Your receipt and order updates go here\."\)\} className="ck-tip" \/>/.test(pay) && /tip="Your receipt and membership updates go here\."/.test(membership) && /<InfoTip text="Your receipt and shipping updates go here\."/.test(physical))
check("on the security code", /label="Security code" tip="The 3 digits on the back of your card\. American Express cards have 4 digits on the front\."/.test(card))
check("on Shipping in the order", /ct\("The cost depends on your address and the delivery method you choose\."\)/.test(site) && /"The cost depends on your address and the delivery method you choose\."/.test(physical))
check("no cart reminder promised: only buyers who tick the box get one", !/reminder/i.test([client, site, pay, membership, physical].join("\n").match(/updates go here[^"]*"/g)?.join(" ") ?? ""))
check("the measuring script exists", existsSync(join(process.cwd(), "scripts/check-checkout-inputs-r80.mjs")) && existsSync(join(process.cwd(), "scripts/render-checkout-inputs-r80.tsx")))
check("no AI words, no em dashes in the new words", !/\b(unlock|elevate|seamless|effortless|supercharge|powerful)/i.test(tip) && !/—/.test(tip))

if (failed) {
  console.log(`\n${failed} failed`)
  process.exit(1)
}
console.log("\nall passed")
