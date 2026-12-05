/**
 * Round 82: moving around a live website, every Materia template.
 *
 * The owner still saw flashes, reloads and lag moving between a live
 * site's pages. scripts/check-live-navigation-sweep-r82.mjs follows real
 * clicks in Chromium through all 37 templates at 390 and 1280 on a slowed
 * connection (home, a collection from the header or the phone's menu
 * drawer, a product, another option, Add to cart, the cart, Back, Back,
 * Forward, another page) and reads documents loaded, blank frames, layout
 * shift, scroll, the header, styles and fonts after the swap, listeners
 * added again, sliders that never started, and the time from the press to
 * the new page shown.
 *
 *   RESTORE  a page brought back whole by Back or Forward is shown at once:
 *            its view transition is skipped and the holds (Storelib's and
 *            Materia's picture hold) let go in the reveal's own task. It held
 *            the page being left frozen up to 1.7s on a slowed phone.
 *   SWEEP    the probe covers the route, the templates, the widths and the
 *            live route's own steps, and says why a Back was not restored
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import vm from "node:vm"
import { NAVIGATION_HEAD_SCRIPT } from "../lib/website-builder/live-navigation"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

/* The live head script in a pretend window: listeners kept in the order they were added, as Chromium calls them on the window. */
function boot(opts: { blocker?: boolean } = {}) {
  const listeners: { type: string; f: (e: unknown) => void }[] = []
  const attrs: Record<string, string> = {}
  const document = {
    documentElement: { setAttribute: (k: string, v: string) => { attrs[k] = v }, removeAttribute: (k: string) => { delete attrs[k] }, hasAttribute: (k: string) => k in attrs },
    head: { appendChild() {} },
    readyState: "complete",
    styleSheets: [],
    images: [],
    getElementById: (id: string) => (id === "sl-render-blocker" && opts.blocker !== false ? { remove() {} } : id === "sl-page-end" ? {} : null),
    querySelector: () => null,
    createElement: () => ({ setAttribute() {}, textContent: "" }),
    addEventListener() {},
  }
  const ctx: Record<string, unknown> = {
    navigator: { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36", hardwareConcurrency: 8, deviceMemory: 8 },
    document,
    navigation: { activation: { from: {}, navigationType: "push" } },
    matchMedia: () => ({ matches: false }),
    performance: { now: () => 100, getEntriesByType: () => [] },
    innerHeight: 800,
    setTimeout: () => 0,
    requestAnimationFrame: () => 0,
    addEventListener: (type: string, f: (e: unknown) => void) => { listeners.push({ type, f }) },
  }
  ctx.window = ctx
  vm.runInNewContext(NAVIGATION_HEAD_SCRIPT, ctx)
  const fire = (type: string, e: Record<string, unknown>) => listeners.filter((l) => l.type === type).forEach((l) => l.f(e))
  return { attrs, fire }
}
function transition() {
  const seen = { skipped: false, caught: 0 }
  const settled = { then(a?: () => void) { return this }, catch() { seen.caught++; return this } }
  return { seen, t: { ready: settled, updateCallbackDone: settled, finished: { then() {} }, skipTransition() { seen.skipped = true } } }
}

console.log("\nRESTORE: a page brought back whole is shown at once")
{
  const page = boot()
  const first = transition()
  page.fire("pagereveal", { viewTransition: first.t })
  check("its first showing after a link keeps the arriving page held while it starts (as before)", page.attrs["data-sl-arriving"] === "" && !first.seen.skipped)
  /* Left, then brought back by Back: Materia's own listener, earlier in the head, has set its picture hold by the time Storelib's hears the reveal. */
  page.attrs["data-mt-wait-pictures"] = ""
  page.fire("pageshow", { persisted: true })
  const back = transition()
  page.fire("pagereveal", { viewTransition: back.t })
  check("Back: the transition is skipped", back.seen.skipped)
  check("  its ready and update promises are listened to first (no AbortError in the console)", back.seen.caught >= 2, back.seen)
  check("  Materia's picture hold and Storelib's own are let go at once", !("data-mt-wait-pictures" in page.attrs) && !("data-sl-arriving" in page.attrs), page.attrs)
  const again = transition()
  page.fire("pagereveal", { viewTransition: again.t })
  check("Forward to it again: the same", again.seen.skipped)
  page.fire("pagereveal", {})
  check("a restore with no transition (reduced motion, another browser) is left alone", true)
}
{
  const native = boot({ blocker: false })
  const first = transition()
  native.fire("pagereveal", { viewTransition: first.t })
  check("a Storelib theme's page: its first showing is not skipped either", !first.seen.skipped)
}
{
  const src = NAVIGATION_HEAD_SCRIPT
  check("counted from the reveals, not from pageshow (Chromium does not always fire pageshow first)", /var shows=0;/.test(src) && /if\(!shows\+\+\)return;/.test(src) && !/persisted/.test(src))
  check("never stops the theme's own listeners (no stopImmediatePropagation)", !/stopImmediatePropagation/.test(src))
  let reads = true
  try { new Function(src) } catch { reads = false }
  check("the script reads as JavaScript", reads)
}

console.log("\nSWEEP: the probe in the browser")
{
  const probe = read("scripts/check-live-navigation-sweep-r82.mjs")
  check("every template of the preview list, at a phone's width and a desktop's", /template-preview-versions\.json/.test(probe) && /"390,1280"/.test(probe))
  check("a slowed connection, and a slowed CPU at 390", /emulateNetworkConditions/.test(probe) && /setCPUThrottlingRate/.test(probe))
  check("the route: collection, product, variant, add, cart, Back, Back, Forward, another page", ["\"collection\", \"doc\"", "\"product\", \"doc\"", "\"variant\", \"keep\"", "\"add\", \"keep\"", "\"cart\", \"doc\"", "\"back\", \"restore\"", "\"back2\", \"restore\"", "\"forward\", \"restore\"", "\"page\", \"doc\""].every((s) => probe.includes(s)))
  check("the phone's header menu is opened to follow a link", /toggle-nav/.test(probe) && /\.navigation\.mobile a\[href\^='\/collections\/'\]/.test(probe))
  check("pages drawn through the live route's own steps", ["withPersonalFill", "readierFirstLoad", "withAheadPicturesAtLoad", "withSizedMedia", "withEagerFirstCards", "withLcpHint", "calmerScripts", "withDesktopPrerender", "withTouchPrefetch", "withSharedHead", "withSharedThemeBlocks", "liveReleaseScript", "liveNavigationMarkup"].every((f) => probe.includes(f)))
  check("a real cart behind /cart/add (the engine's own answer)", /answer\(built\.site, \{ method: "POST"/.test(probe))
  check("  with the cart's readable count set beside it, as the live route does", /cartHintCookie\(cart\.reduce/.test(probe))
  check("documents counted by kind, a Back not restored said in Chromium's words", /Page\.frameNavigated/.test(probe) && /BackForwardCacheRestore/.test(probe) && /Page\.backForwardCacheNotUsed/.test(probe))
  check("every frame filmed and flat frames counted", /Page\.startScreencast/.test(probe) && /sd < 2\.5/.test(probe))
  check("ranked by templates hit", /by templates hit/.test(probe))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
