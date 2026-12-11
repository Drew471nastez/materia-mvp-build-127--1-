/**
 * ===========================================================================
 *  ROUND 89: WHAT BUYERS AND VISITORS SEE WITH LONG DATA, PINNED
 * ===========================================================================
 * Each finding was measured in headless Chromium first (the scripts named
 * below), failing on the code before the fix and passing after. These pins
 * keep the cause from coming back; the scripts hold the geometry.
 *
 * 1. A website's cart checkout and a shipped order's checkout wider than a
 *    phone. The checkout's grid had no column on a phone, so its one column
 *    was as wide as the widest thing that would not wrap: a long shipping
 *    method name, a pickup address or a big total in the order bar. With
 *    a German shop's data the page was 560px wide at 320, 375 and 390, and
 *    Pay ran from 20 to 540 (scripts/check-buyer-visual-r89.mjs, 76 checks
 *    failed); a big total alone made it 331 at 320. Now the phone's column
 *    is minmax(0, 1fr), and a shipping method, pickup point or membership
 *    benefit with a word longer than the line breaks inside its card
 *    (0 failed, round 79's checkout checks still all pass).
 *
 * 2. "Discover communities" wider than a small phone. On the live
 *    /community/ at 320 the page scrolled sideways by 6px and the "D" of
 *    "Discover" was cut at the left edge (scripts/check-live-visual-r89.mjs).
 *    The real hero in Inter (scripts/check-explore-hero-fit-r89.mjs): the
 *    row was 332px for 288 of room at 320 (308 at 340, 328 at 360), and on
 *    /explore the roll's widest noun made it 346px, past the room at every
 *    width under 390 (7 checks failed). The heading now shrinks only where
 *    the sentence would not fit, and from 390 up keeps 28px and 34px
 *    (all checks pass).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 400)}` : ""}`) }
}

const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), "utf8")

function checkoutWidth() {
  out("\n1. the checkout fits a phone")
  const frame = read("components/checkout/parts/frame.tsx")
  check("CheckoutSplit's phone column is minmax(0, 1fr)", /data-checkout-split=""[^\n]*grid-cols-\[minmax\(0,1fr\)\] lg:grid-cols-2/.test(frame))
  const site = read("app/(storelib)/checkout/site/site-checkout.tsx")
  const physical = read("app/(storelib)/checkout/physical/physical-checkout.tsx")
  const wrapsIn = (src: string, field: string) => new RegExp(`min-w-0 flex-1 \\[overflow-wrap:anywhere\\]">\\s*<span className="block text-\\[14px\\] font-medium text-\\[#1a1a2e\\]">\\{${field}\\.name\\}`).test(src)
  check("a website's checkout: a pickup point's name and address wrap", wrapsIn(site, "p"))
  check("a website's checkout: a shipping method's name wraps", wrapsIn(site, "o"))
  check("a shipped order's checkout: a pickup point's name and address wrap", wrapsIn(physical, "p"))
  check("a shipped order's checkout: a shipping method's name wraps", wrapsIn(physical, "o"))
  const membership = read("app/(storelib)/checkout/membership-checkout.tsx")
  check("a membership's benefit wraps", membership.includes('<span className="min-w-0 [overflow-wrap:anywhere]">{b}</span>'))
}

function heroFits() {
  out("\n2. the Explore and community heading fits a small phone")
  const hero = read("components/explore/explore-hero.tsx")
  check("communities: at most 28px, smaller where the phone is narrower", hero.includes('"text-[length:min(28px,calc((100vw_-_76px)/10.5))] leading-[1.12] sm:text-[52px] sm:leading-[1.1]"'))
  check("products: at most 34px, smaller where the phone is narrower", hero.includes('"text-[length:min(34px,calc((100vw_-_76px)/9))] leading-[1.15] sm:text-[52px] sm:leading-[1.1]"'))
  check("phones from 640 up keep 52px", (hero.match(/sm:text-\[52px\]/g) ?? []).length >= 2)
}

function main() {
  checkoutWidth()
  heroFits()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

main()
