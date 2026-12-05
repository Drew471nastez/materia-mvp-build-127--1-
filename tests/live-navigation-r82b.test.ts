/**
 * Round 82, second pass: what the navigation sweep
 * (scripts/check-live-navigation-sweep-r82.mjs) still found between pages,
 * each fixed where it starts.
 *
 *   CART PAGE    the cart page brought back by Back with another cart puts
 *                its cart section in place (assets/utils.js); it loaded
 *                itself again, a second document from the top.
 *   PICTURES     the picture hold of a page change finds the first screen's
 *                pictures with an IntersectionObserver, not by measuring each
 *                one (snippets/speed-optimization.liquid: a forced layout of
 *                the whole page, up to 1.4s on a slowed phone), and a page
 *                brought back whole holds nothing.
 *   HEADER       a page Back or Forward loads again is put back at its scroll
 *                by the browser; that jump no longer hides the sticky bar
 *                (snippets/header-sticky-controller.liquid).
 *   RECORD       the theme files changed are listed as Storelib's changes in
 *                tests/fixtures/materia-export-r79-audit.json.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createHash } from "node:crypto"
import vm from "node:vm"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const M = "theme-packages/materia/base/"
const tick = () => new Promise((r) => setTimeout(r, 0))

/* ------------------------------------------------------------------ */
console.log("\nCART PAGE: brought back with another cart, redrawn in place")
const utils = read(M + "assets/utils.js")
const sync = utils.slice(utils.indexOf("/* The cart a page shows"), utils.indexOf("function getCookie("))

async function cartPageBack(opts: { sectionsOk: boolean }) {
  const seen = { reloads: 0, asked: [] as string[], events: [] as string[], scripts: [] as string[] }
  const listeners: Record<string, ((e: unknown) => void)[]> = {}
  const main = { dataset: { id: "cart-items" }, className: "page-cart is-empty", innerHTML: "<p>empty</p>" }
  const store = new Map<string, string>()
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } }
  const answer = (body: unknown, ok = true) => ({ ok, json: async () => body, clone() { return this } })
  const document = {
    documentElement: { classList: { contains: () => false } },
    currentScript: { getAttribute: () => "0", hasAttribute: () => true },
    readyState: "complete",
    scripts: [{ src: "http://shop.test/cdn/cart.js" }],
    head: { appendChild: (s: { src: string }) => { seen.scripts.push(s.src) } },
    createElement: () => ({ src: "" }),
    getElementById: (id: string) => (id === "main-cart-items" ? main : null),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    dispatchEvent: (e: { type: string }) => { seen.events.push(e.type) },
  }
  const fetch = async (input: string) => {
    const url = String(input)
    seen.asked.push(url)
    if (/\/cart\.js$/.test(url)) return answer({ item_count: 2 })
    if (/\/cart\?sections=/.test(url)) return opts.sectionsOk ? answer({ "cart-items": "<div id=\"shopify-section-cart-items\">two lines</div>" }) : answer(null, false)
    return answer({})
  }
  class DOMParser {
    parseFromString(html: string) {
      return { getElementById: (id: string) => (id === "main-cart-items" && html.includes("two lines") ? { className: "page-cart", innerHTML: "<p>two lines</p>", querySelectorAll: () => [{ getAttribute: () => "/cdn/cart-terms.js" }, { getAttribute: () => "/cdn/cart.js" }] } : null) }
    }
  }
  const ctx: Record<string, unknown> = {
    document, fetch, DOMParser, URL, Request: class {}, Promise, JSON, Number, String, Math, Date, Set, Object,
    CustomEvent: class { type: string; constructor(t: string) { this.type = t } },
    location: { href: "http://shop.test/cart", origin: "http://shop.test", reload: () => { seen.reloads++ } },
    localStorage: storage, sessionStorage: storage,
    performance: { now: () => 50, timeOrigin: Date.now() - 50 },
    setTimeout, clearTimeout, isFinite,
    addEventListener: (type: string, f: (e: unknown) => void) => { (listeners[type] ??= []).push(f) },
  }
  ctx.window = ctx
  vm.runInNewContext(sync, ctx)
  for (const f of listeners.pageshow ?? []) f({ persisted: true, timeStamp: 40 })
  for (let i = 0; i < 20; i++) await tick()
  return { seen, main }
}
;(async () => {
{
  const { seen, main } = await cartPageBack({ sectionsOk: true })
  check("the page does not load itself again", seen.reloads === 0, seen)
  check("  the cart section alone is asked for", seen.asked.some((u) => /\/cart\?sections=cart-items$/.test(u)), seen.asked)
  check("  and put in place: the lines and the section's own class (an empty cart's layout goes)", main.innerHTML === "<p>two lines</p>" && main.className === "page-cart", main)
  check("  a script the new lines need and the page never loaded is loaded once; one it has is not", seen.scripts.length === 1 && seen.scripts[0] === "http://shop.test/cdn/cart-terms.js", seen.scripts)
  check("  the theme hears the cart changed, as after any cart change", seen.events.includes("cart:updated") && seen.events.includes("cart:refresh"), seen.events)
}
{
  const { seen } = await cartPageBack({ sectionsOk: false })
  check("when the section cannot be had, the page is loaded again (the lines must be right)", seen.reloads === 1, seen)
}

/* ------------------------------------------------------------------ */
console.log("\nPICTURES: the page change's picture hold measures nothing itself")
const speed = read(M + "snippets/speed-optimization.liquid")
const at = speed.indexOf("THE NEXT PAGE COMES IN WITH ITS PICTURES")
const hold = speed.slice(speed.indexOf("<script>", at) + 8, speed.indexOf("</script>", at))

function pictureHold() {
  const attrs = new Set<string>()
  const listeners: Record<string, ((e: unknown) => void)[]> = {}
  const seen = { measured: 0, observed: 0, observers: [] as { cb: (entries: unknown[]) => void; targets: unknown[] }[] }
  const img = (complete: boolean, name: string) => ({ name, complete, naturalWidth: complete ? 10 : 0, getBoundingClientRect: () => { seen.measured++; return { width: 10, top: 0, bottom: 10 } }, addEventListener(type: string, f: () => void) { (this as unknown as { on: Record<string, () => void> }).on[type] = f }, on: {} as Record<string, () => void> })
  const images = [img(true, "logo"), img(false, "hero"), img(false, "footer")]
  class IntersectionObserver {
    targets: unknown[] = []
    constructor(public cb: (entries: unknown[]) => void) { seen.observers.push(this) }
    observe(t: unknown) { seen.observed++; this.targets.push(t) }
    disconnect() {}
  }
  const document = {
    documentElement: { setAttribute: (k: string) => attrs.add(k), removeAttribute: (k: string) => attrs.delete(k) },
    images, readyState: "complete", addEventListener() {},
    querySelectorAll: () => images,
  }
  const ctx: Record<string, unknown> = {
    document, IntersectionObserver, innerHeight: 800,
    setTimeout: () => 0, requestAnimationFrame: (f: () => void) => f(),
    addEventListener: (type: string, f: (e: unknown) => void) => { (listeners[type] ??= []).push(f) },
  }
  ctx.window = ctx
  vm.runInNewContext(hold, ctx)
  const transition = () => ({ finished: { then() {} } })
  const reveal = () => (listeners.pagereveal ?? []).forEach((f) => f({ viewTransition: transition() }))
  return { attrs, seen, images, reveal }
}
{
  const page = pictureHold()
  page.reveal()
  check("a link followed: the page being left is held for the first screen's pictures (as before)", page.attrs.has("data-mt-wait-pictures"))
  check("  no picture is measured as the page starts (no forced layout)", page.seen.measured === 0, page.seen)
  check("  only the pictures not yet in are watched, by an IntersectionObserver", page.seen.observed === 2 && page.seen.observers.length === 1, page.seen)
  const [obs] = page.seen.observers
  obs.cb([{ target: page.images[1], isIntersecting: true }, { target: page.images[2], isIntersecting: false }])
  check("  the one in the first screen holds the page until it is in", page.attrs.has("data-mt-wait-pictures"))
  ;(page.images[1] as unknown as { on: Record<string, () => void> }).on.load()
  check("  and its arrival lets the page go", !page.attrs.has("data-mt-wait-pictures"))
  page.reveal()
  check("Back or Forward to it (the same document shown again): nothing is held", !page.attrs.has("data-mt-wait-pictures"))
  check("  and nothing is measured or watched again", page.seen.measured === 0 && page.seen.observers.length === 1, page.seen)
}
{
  const page = pictureHold()
  page.reveal()
  page.seen.observers[0].cb([{ target: page.images[1], isIntersecting: false }, { target: page.images[2], isIntersecting: false }])
  check("no picture of the first screen still coming: the page goes at once", !page.attrs.has("data-mt-wait-pictures"))
}
check("the theme's limits stay: 900ms in all, 450ms for the pictures", /setTimeout\(go, 900\)/.test(hold) && /setTimeout\(go, 450\)/.test(hold))

/* ------------------------------------------------------------------ */
console.log("\nHEADER: the browser putting a page back at its scroll is not the shopper scrolling")
const sticky = read(M + "snippets/header-sticky-controller.liquid")
check("a page loaded by Back or Forward, with the browser restoring its scroll, starts settling", /restoring = performance\.getEntriesByType\('navigation'\)\[0\]\?\.type === 'back_forward' && history\.scrollRestoration !== 'manual'/.test(sticky))
check("  the first touch, wheel or key hands the scroll back to the shopper", /\['pointerdown', 'touchstart', 'wheel', 'keydown'\]\.forEach\(n => addEventListener\(n, \(\) => \{ restoring = false; \}/.test(sticky))
check("  while settling, a scroll never hides the bar", /const settling = restoring \|\| now < \(s\.settleUntil \|\| 0\);/.test(sticky) && /if \(settling\) \{ s\.dir = 0; s\.turnY = y; if \(!away \|\| y <= 0\) s\.hidden = false; \}/.test(sticky))

{
  const probe = read("scripts/check-header-back-r82.mjs")
  check("  measured in Chromium with the back/forward cache off (every Back loads again): shown after Back, hidden on the shopper's scroll", /--disable-features=BackForwardCache/.test(probe) && /afterWheel/.test(probe) && /process\.exit\(1\)/.test(probe))
}

/* ------------------------------------------------------------------ */
console.log("\nRECORD: the owner's files Storelib changed, listed")
{
  const audit = JSON.parse(read("tests/fixtures/materia-export-r79-audit.json")) as { storelib?: Record<string, { round: string; why: string; sha256: string }> }
  const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex")
  for (const f of ["assets/utils.js", "snippets/speed-optimization.liquid", "snippets/header-sticky-controller.liquid"]) {
    const e = audit.storelib?.[f]
    check(`${f}: listed as a Storelib change of round 82, with why, and the file is the one listed`, !!e && e.round === "r82" && e.why.length > 20 && e.sha256 === sha(read(M + f)), e)
  }
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
})()
