/**
 * Round 76: a live page that reloads, moves or redraws itself on landing.
 *
 * The owner: "sometimes when I land on a page, it reloads, or bugs, or
 * refreshes automatically, badly. Fully fix it." Round 74 took two causes
 * away (a cart count never received, Back after Add to cart). This pins the
 * whole inventory: every way a live page can load itself again or go
 * somewhere by itself, in Storelib's code and in the Materia theme it
 * serves, each with what sets it off and why it may stay.
 *
 *   INVENTORY   every self navigation in the files a live page runs, by
 *               file and count; a new one fails here until it is listed
 *   RELEASE     the release watch reloads only when a page asked for now
 *               would be another, only once a change, never once the
 *               visitor has pressed, typed, touched or wheeled
 *   CART CHECK  a refill that failed is no reason to reload
 *   CART COUNT  a visitor with a cart sees their count from the first paint
 *   GUARDS      each reload that stays happens once and cannot loop
 *
 * Browser half (Chromium, the live render of the merch template, before and
 * after numbers in the round's report): scripts/check-self-reload-r76.mjs
 */
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import vm from "node:vm"
import { HELD_PAGE_MS, liveReleaseScript, SAME_AGAIN_MS } from "../lib/website-builder/live-release-script"
import { BACK_FORWARD } from "../lib/storelib-theme/compat/shims"
import { personalFillTag } from "../lib/storelib-theme/compat/personal-fill"
import { oneMomentDelay, ONE_MOMENT_TRIES } from "../lib/net/one-moment"
import { shouldReloadForStaleCode } from "../lib/client-errors"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const ROOT = process.cwd()
const src = (p: string) => readFileSync(join(ROOT, p), "utf8")
const tick = () => new Promise((r) => setTimeout(r, 0))

/*
  Every self navigation a live page can make: a reload, a replace, an
  assign, a script setting the address, history.go, a meta refresh, a form a
  script submits, the router's refresh or replace. `landing`: it can fire
  with no press, as the page is shown or restored. Those carry a `guard`,
  read in the file: what keeps each one to once.
*/
const SELF_NAVIGATION = /location\.reload\(|location\.replace\(|location\.assign\(|location\.href\s*=(?!=)|window\.location\s*=(?!=)|(?<![-.\w"'])location\s*=(?!=)|history\.go\(|http-equiv=["']?refresh|\.submit\(\)|requestSubmit\(|router\.refresh\(|router\.replace\(/g

type Entry = { n: number; trigger: string; landing?: true; guard?: RegExp }
const INVENTORY: Record<string, Entry> = {
  /* Storelib, on every live page. */
  "lib/website-builder/live-release-script.ts": { n: 2, landing: true, trigger: "what is live changed since the page was drawn (Back, a tab shown again, a held copy); and a Storelib theme's page routed by an answer from before a theme switch (FRESH_REDIRECT_SCRIPT)", guard: /if\(!s&&!acted&&once\(\)\)location\.reload\(\)[\s\S]*searchParams\.has\(\$\{JSON\.stringify\(SITE_FRESH_PARAM\)\}\)\)return/ },
  "lib/storelib-theme/compat/shims.ts": { n: 3, landing: true, trigger: "the checkout button's form; Back or a prerendered page shown with another cart count, on a page drawn for the visitor alone (no part to ask again for)", guard: /typeof S\.storelibRefill==="function"\)S\.storelibRefill\(\);else location\.reload\(\)/ },
  "lib/net/one-moment.ts": { n: 1, landing: true, trigger: "the 503 page while the database is away: a meta refresh", guard: /ONE_MOMENT_TRIES/ },
  "lib/ui/stale-code.ts": { n: 2, landing: true, trigger: "a Storelib theme's page whose chunk is gone after a deploy; the Reload button of the bar", guard: /shouldReloadForStaleCode\(input\.error, input\.store, newDeploy, input\.now\)/ },
  "lib/ui/new-deploy.ts": { n: 2, trigger: "a press forward to another page once a newer deploy is live (a whole page load instead of the router's)" },
  "lib/ui/app-navigation.ts": { n: 2, trigger: "a link press the router cannot take (and a comment on router.refresh)" },
  "lib/ui/pull-refresh-cap.ts": { n: 1, trigger: "the phone app's pull to refresh, a gesture" },
  "lib/storelib-theme/compat/canvas-bridge.ts": { n: 2, trigger: "the editor's canvas only (never a live page)" },
  "lib/storelib-theme/compat/offers-app-block.ts": { n: 1, trigger: "Add to cart in an offer block opens the cart" },
  "lib/storelib-theme/compat/shopify-global-assets.ts": { n: 1, trigger: "Shopify.postLink, called by a theme's press" },
  "lib/website-builder/opening-tab.ts": { n: 1, trigger: "a tab the owner opened from the editor" },
  "app/(site)/w/[username]/discount/[code]/keep.tsx": { n: 1, landing: true, trigger: "a discount link keeps its code and goes on to the page it names: what the link is for", guard: /window\.location\.replace\(to\)/ },
  "components/website-builder/site-links.tsx": { n: 1, trigger: "a link pressed after a Publish opens as a whole page" },
  "components/website-builder/theme/language-switch.tsx": { n: 2, trigger: "the visitor picks a language or a currency (a page in it, once)" },
  "components/website-builder/sections/site-chrome-hooks.tsx": { n: 2, trigger: "search submitted, checkout pressed" },
  "components/website-builder/sections/renderers/HeaderSection.tsx": { n: 3, trigger: "the cart button and menu links" },
  "components/website-builder/sections/renderers/ProductSection.tsx": { n: 2, trigger: "Buy now" },
  "components/website-builder/sections/renderers/product/product-blocks.tsx": { n: 1, trigger: "Share by email" },
  "components/website-builder/sections/StorelibSection.tsx": { n: 1, trigger: "a section's form, sent by its press" },
  "components/website-builder/sections/section-sandbox.tsx": { n: 1, trigger: "a sandboxed section's link, pressed" },
  "components/website-builder/cart-page-body.tsx": { n: 2, trigger: "Checkout pressed" },
  "components/website-builder/site-cart.tsx": { n: 1, trigger: "View cart pressed" },
  "components/website-builder/compat/compat-canvas.tsx": { n: 1, trigger: "the editor's canvas only" },
  "components/website-builder/canvas-problem.tsx": { n: 1, trigger: "the editor's Retry button" },
  "components/website-builder/project-settings.tsx": { n: 1, trigger: "the editor's settings" },
  "components/website-builder/ask-voice.ts": { n: 1, trigger: "the editor's voice settings" },
  "components/website-builder/website-settings/blog/post-editor.tsx": { n: 1, trigger: "the editor's blog post preview" },
  /* The Materia theme a store is installed from (stores keep their own copies; Storelib's head and js-fixes mend them). */
  /* Changed on purpose (round 82): the cart page restored with another cart puts its cart section in place; it loads itself again only when that section cannot be had. */
  "theme-packages/materia/base/assets/utils.js": { n: 2, landing: true, trigger: "the cart page restored by Back with another cart, when its cart section cannot be asked for (its lines come from the server); Shopify.postLink", guard: /try \{ done = await cartPage\(\); \} catch \(_\) \{\}\n\s*if \(!done\) \{ location\.reload\(\); return; \}[\s\S]*const stale = pageCount == null \|\| Number\(cart\.item_count\) !== pageCount/ },
  "theme-packages/materia/base/sections/main-search.liquid": { n: 1, landing: true, trigger: "a search page drawn with several kinds when the theme shows one: once, with the kind in the address", guard: /if\(u\.searchParams\.get\("type"\)!=="' \| append: ms_fixed_type \| append: '"\)/ },
  "theme-packages/materia/base/snippets/head-meta.liquid": { n: 1, landing: true, trigger: "an old /pages/wishlist link on a store without that page goes to the wishlist", guard: /if \(path === old \|\| path === '\/pages\/wishlist'\) location\.replace/ },
  "theme-packages/materia/base/assets/age-verifier.js": { n: 1, trigger: "No pressed on the age check, when the store sends under age visitors elsewhere" },
  "theme-packages/materia/base/assets/cart-components.js": { n: 1, trigger: "a free shipping reward added" },
  "theme-packages/materia/base/assets/cart-drawer-safety.js": { n: 1, trigger: "a cart line removed when the drawer is broken" },
  "theme-packages/materia/base/assets/collection.js": { n: 2, trigger: "a filter applied (its form, and a whole page when its section could not be fetched)" },
  "theme-packages/materia/base/assets/discount-links.js": { n: 1, trigger: "a discount link pressed" },
  "theme-packages/materia/base/assets/live-r7-media.js": { n: 1, trigger: "a media tile pressed" },
  "theme-packages/materia/base/assets/r7-media-runtime.js": { n: 1, trigger: "a media tile pressed" },
  "theme-packages/materia/base/assets/main-product.js": { n: 4, trigger: "Buy now, Add to cart with the cart page as the cart" },
  "theme-packages/materia/base/assets/materia-blocks.js": { n: 1, trigger: "Add to cart with the cart page as the cart" },
  "theme-packages/materia/base/assets/materia-forms.js": { n: 1, trigger: "a form sent by its press (a comment names form.submit)" },
  "theme-packages/materia/base/assets/mt-blog.js": { n: 2, trigger: "Load more pressed" },
  "theme-packages/materia/base/assets/pib-rating-badge.js": { n: 1, trigger: "a rating badge pressed" },
  "theme-packages/materia/base/assets/product-offers.js": { n: 4, trigger: "an offer's Add to cart or Buy now" },
  "theme-packages/materia/base/assets/search-bar.js": { n: 1, trigger: "a search suggestion chosen" },
  "theme-packages/materia/base/assets/section-boutique-rail.js": { n: 2, trigger: "Add to cart, a product pressed" },
  "theme-packages/materia/base/assets/spin-wheel-popup-run.js": { n: 2, trigger: "the wheel's form sent after the spin the visitor started" },
  "theme-packages/materia/base/assets/theme.js": { n: 6, trigger: "the language or currency picked (its form), a cart line removed, the wishlist and compare opened, Add to cart with the cart page as the cart" },
  "theme-packages/materia/base/assets/try-the-look.js": { n: 1, trigger: "Add to cart" },
  "theme-packages/materia/base/sections/boutique-rail.liquid": { n: 2, trigger: "Add to cart, a product pressed" },
  "theme-packages/materia/base/sections/try-the-look.liquid": { n: 1, trigger: "Add to cart" },
  "theme-packages/materia/base/snippets/bundle-deal-render.liquid": { n: 1, trigger: "Add to cart" },
  "theme-packages/materia/base/snippets/lod-rating-badge.liquid": { n: 1, trigger: "a rating badge pressed" },
  "theme-packages/materia/base/snippets/section-link-capture.liquid": { n: 2, trigger: "a form sent again once its section's link is held (the visitor's submit)" },
  /* Round 78: Materia's own blocks as cached files (a copy of the theme's text, the same triggers). */
  "lib/storelib-theme/compat/theme-blocks-list.ts": { n: 2, trigger: "section-link-capture's block as a file: a form sent again once its section's link is held (the visitor's submit)" },
}
const SCANNED = ["lib/storelib-theme", "lib/website-builder", "lib/net", "lib/ui", "components/website-builder", "app/(site)", "theme-packages/materia/base"]

function walk(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((f) => {
    const p = `${dir}/${f}`
    if (statSync(join(ROOT, p)).isDirectory()) return f === "editor" ? [] : walk(p)
    return /\.(ts|tsx|js|mjs|liquid)$/.test(f) && !/\.test\./.test(f) ? [p] : []
  })
}

/** Runs the release watch in a window of its own. `page`: the marker a page asked for now carries. */
function watch(script: string, o: { live: string; page: string; navType?: string }) {
  const win: Record<string, ((e: unknown) => void)[]> = {}
  const doc: Record<string, ((e: unknown) => void)[]> = {}
  const out = { reloads: 0, asked: [] as string[], fire: (t: string, e: unknown = {}) => (win[t] ?? []).forEach((f) => f(e)), doc: (t: string) => (doc[t] ?? []).forEach((f) => f({})), hidden: false }
  const storage = new Map<string, string>()
  const window = { addEventListener: (t: string, f: (e: unknown) => void) => { (win[t] ??= []).push(f) } } as Record<string, unknown>
  const ctx = {
    window,
    document: { get visibilityState() { return out.hidden ? "hidden" : "visible" }, prerendering: false, readyState: "complete", addEventListener: (t: string, f: (e: unknown) => void) => { (doc[t] ??= []).push(f) } },
    performance: { getEntriesByType: () => [{ type: o.navType ?? "navigate", deliveryType: "" }] },
    location: { href: "https://maya.storelib.com/products/a", reload: () => { out.reloads++ } },
    sessionStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, v) } },
    fetch: async (url: string) => {
      out.asked.push(String(url))
      if (String(url).startsWith("/api/")) return { ok: true, json: async () => ({ marker: o.live }) }
      /* As a Storelib theme's page streams it too: the watch inside React's payload, its quotes escaped. */
      return { ok: true, text: async () => `<html>…self.__next_f.push([1,"<script data-storelib-release>(function(){try{\\nvar mine=\\"${o.page}\\",url=…"])</html>` }
    },
    requestIdleCallback: (f: () => void) => setTimeout(f, 0),
    setTimeout, Date, Promise, JSON, URL,
  }
  vm.runInNewContext(script, ctx)
  return out
}

async function main() {
  console.log("\nINVENTORY: every way a live page navigates itself, listed")
  const found: Record<string, number> = {}
  for (const f of SCANNED.flatMap(walk)) {
    const n = (src(f).match(SELF_NAVIGATION) ?? []).length
    if (n) found[f] = n
  }
  const unlisted = Object.keys(found).filter((f) => !INVENTORY[f])
  check("no self navigation in a file the inventory does not list (list it, with what sets it off)", unlisted.length === 0, unlisted.map((f) => `${f}: ${found[f]}`))
  const moved = Object.entries(INVENTORY).filter(([f, e]) => (found[f] ?? 0) !== e.n)
  check("each file holds as many as listed (one more is a new path to look at)", moved.length === 0, moved.map(([f, e]) => `${f}: listed ${e.n}, found ${found[f] ?? 0}`))
  for (const [f, e] of Object.entries(INVENTORY).filter(([, e]) => e.landing)) check(`can fire on landing, and is kept to once: ${f}`, !!e.guard && e.guard.test(src(f)), e.trigger)

  console.log("\nRELEASE: the watch reloads only for a page that would be another, once, never under the visitor")
  const OLD = "aaaaaaaaaaaaaaaa", NEW = "bbbbbbbbbbbbbbbb"
  const held = liveReleaseScript("maya", OLD, Date.now() - HELD_PAGE_MS - 5000)
  let w = watch(held, { live: NEW, page: OLD })
  await tick(); await tick(); await tick()
  check("a held copy, what is live changed, the copy handed out is still the old one: no reload", w.reloads === 0 && w.asked.length === 2 && w.asked[1] === "https://maya.storelib.com/products/a", w)
  w = watch(held, { live: NEW, page: NEW })
  await tick(); await tick(); await tick()
  check("the same, and a page asked for now is the new one: loaded again, once", w.reloads === 1)
  w.fire("pageshow", { persisted: true }); await tick(); await tick(); await tick()
  check("  and never a second time for the same change", w.reloads === 1)
  w = watch(liveReleaseScript("maya", OLD), { live: NEW, page: NEW })
  w.fire("wheel")
  w.hidden = true; w.doc("visibilitychange")
  const realNow = Date.now
  Date.now = () => realNow() + 10_000
  try {
    w.hidden = false; w.doc("visibilitychange")
    await tick(); await tick(); await tick()
  } finally { Date.now = realNow }
  check("a tab shown again that the visitor had scrolled: not reloaded from under them", w.reloads === 0)
  w.fire("pageshow", { persisted: true }); await tick(); await tick(); await tick()
  check("  Back restores it later: a page shown afresh, loaded again", w.reloads === 1)
  w = watch(liveReleaseScript("maya", OLD), { live: OLD, page: OLD, navType: "back_forward" })
  await tick(); await tick()
  check("nothing changed: the page is not asked for at all", w.reloads === 0 && w.asked.length === 1)
  w = watch(liveReleaseScript("maya", OLD), { live: NEW, page: OLD, navType: "back_forward" })
  await tick(); await tick(); await tick()
  w.fire("popstate"); await tick(); await tick(); await tick()
  check(`a copy found unchanged is not asked for again within ${SAME_AGAIN_MS / 1000}s`, w.asked.filter((u) => !u.startsWith("/api/")).length === 1, w.asked)

  console.log("\nCART CHECK: Back or a prerendered page with another cart")
  check("a refill that failed is no reason to reload", !/storelibRefill\(\)\.then\(function\(ok\)\{if\(!ok\)location\.reload\(\)/.test(BACK_FORWARD) && /S\.storelibRefill\(\);else location\.reload\(\)/.test(BACK_FORWARD))
  check("a count never received is no reason either (round 74)", /if\(typeof S\.storelibCartAtDraw!=="number"&&S\.storelibFillFailed\)return/.test(BACK_FORWARD))

  console.log("\nCART COUNT: from the first paint for a visitor with a cart")
  const fill = personalFillTag({ sections: ["header"], layout: false })
  check("the hint's count is put into a 0 the theme drew, as the page is read", /if\(cart\)try\{hn\(\+cart\[1\]\)\}catch\(e\)\{\}go\(\)/.test(fill) && /querySelectorAll\("\.cart-count"\)/.test(fill) && /M=new MutationObserver\(r\)/.test(fill))
  check("  and the answer settles it: a wrong hint is put right, the watching stops", /st\(d\.count\|0\);document\.dispatchEvent\(new CustomEvent\("storelib:personal"/.test(fill) && /function st\(n\)\{M&&M\.disconnect\(\)/.test(fill) && /if\(!again\)\{M&&M\.disconnect\(\);S\.storelibFillFailed=1/.test(fill))
  check("  a stranger's page (no hint) is left as drawn", /if\(!cart&&!signed&&!owned\)return;/.test(fill))
  check("  the fill stays small (site-speed-r53 budget)", fill.length < 4500, fill.length)
  /* The hint run against a tiny document: "0" and "(0)" become the count; other text is left. */
  const hintFn = /var H=\[\],M;(function hn\(n\)\{[\s\S]*?\}function st\(n\)\{[\s\S]*?\}\)\})/.exec(fill)?.[1]
  const run = (els: Record<string, unknown>[], then: string) => vm.runInNewContext(`var H=[],M;${hintFn};${then}`, { document: { querySelectorAll: () => els }, MutationObserver: class { observe() {} disconnect() {} }, String, Number })
  const els = [{ t: "0" }, { t: " (0) " }, { t: "5" }, { t: "0", kid: true }].map((e) => ({ textContent: e.t, children: e.kid ? [{}] : [] } as Record<string, unknown>))
  if (hintFn) run(els, "hn(3)")
  check("  ran: '0' and '(0)' read 3, a 5 and an element with children are left", els.map((e) => String(e.textContent)).join("|") === "3| (3) |5|0", els.map((e) => e.textContent))
  const wrong = [{ textContent: "(0)", children: [] }] as Record<string, unknown>[]
  if (hintFn) run(wrong, "hn(2);st(0)")
  check("  and a hint the answer contradicts goes back to what it says", String(wrong[0].textContent) === "(0)", wrong.map((e) => e.textContent))

  console.log("\nGUARDS: what stays reloads once")
  check("the 503 page tries a few times and stops", oneMomentDelay(0) === 5 && oneMomentDelay(ONE_MOMENT_TRIES) === null)
  const store = new Map<string, string>()
  const reloadStore = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } }
  const chunk = Object.assign(new Error("Loading chunk 123 failed."), { name: "ChunkLoadError" })
  const first = shouldReloadForStaleCode(chunk, reloadStore, true)
  const second = shouldReloadForStaleCode(chunk, reloadStore, true)
  check("a chunk gone after a deploy reloads once, then not again", first === true && second === false, { first, second })

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

void main()
