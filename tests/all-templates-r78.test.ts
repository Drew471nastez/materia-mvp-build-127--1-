/**
 * Round 78: every template of a live website, browsed the way a visitor
 * browses it.
 *
 * scripts/check-all-templates-r78.mjs draws each of the 37 templates of
 * lib/themes/template-preview-versions.json the way the live route answers
 * an installed copy and, in Chromium at 390 and 1440, opens home, follows
 * the header to a collection, a product, adds it to the cart, opens and
 * closes the drawer, goes Back and Forward and searches. Two problems were
 * found in the shared runtime, each fixed once for every template:
 *
 *   SORT     /collections/all?sort_by="><img src=x onerror=...> wrote a
 *            working tag on the page: Shopify's collection.sort_by and
 *            search.sort_by are always one of the store's sort options, and
 *            here they were the address's own text, which Materia's filter
 *            panel prints in an href. Now only a known sort, else none.
 *   ANCHOR   a header link to a place on the page ("/#shopify-section-
 *            pricing", "/#buy") was worked out on the 600px stand-in heights
 *            of the sections not yet laid out (content-visibility), so it
 *            left the place 3583px below the window on Digital Renaissance,
 *            and a jump into a section never seen shifted the screen by 1.0.
 *            Now a press on such a link, a change of the #, and a page
 *            opened with a # lay every section out first.
 *   SKIPPED  a page change Chromium skipped (a tap during it, a navigation
 *            aborted) rejected the transition's `ready`, which the live head
 *            script only listened to on a press: "AbortError: Transition was
 *            skipped" as an uncaught error (Art books, 1440). Listened to as
 *            the page is revealed now.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { knownSort } from "../lib/storelib-theme/compat/site"
import { LAID_OUT_CSS, NAVIGATION_FIX_HEAD, SL_LAID_OUT, installAnchorLanding } from "../lib/storelib-theme/compat/navigation-fix"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

console.log("\nSORT: the sort a page says it is in")
const PAYLOAD = `"'><img src=x onerror=alert(1)>`
check("a sort the store has is kept", knownSort("price-ascending") === "price-ascending" && knownSort("created-descending") === "created-descending" && knownSort("manual") === "manual")
check("anything else is no sort", knownSort(PAYLOAD) === "" && knownSort("price-ascending\"") === "" && knownSort(null) === "" && knownSort("") === "")
check("relevance only where search allows it", knownSort("relevance") === "" && knownSort("relevance", "relevance") === "relevance")
const site = read("lib/storelib-theme/compat/site.ts")
check("the collection and the search pass only a known sort to the theme", (site.match(/sortBy: knownSort\(req\.query\.get\("sort_by"\)/g) ?? []).length === 2 && !/sortBy: req\.query\.get\("sort_by"\)/.test(site))

console.log("\nANCHOR: a link to a place on the page lands there")
check("the fix rides in every installed theme's head", /data-sl-anchor-landing/.test(NAVIGATION_FIX_HEAD) && NAVIGATION_FIX_HEAD.includes(LAID_OUT_CSS))
check("laid out means every section of <main> drawn at its own height", LAID_OUT_CSS === `html.${SL_LAID_OUT} main>.shopify-section{content-visibility:visible!important;contain-intrinsic-size:none!important}`)
check("the theme's stand-in heights are what it overrides", /content-visibility: auto; contain-intrinsic-size: auto 600px/.test(read("theme-packages/materia/base/snippets/head-guards.liquid")))
const theme = read("lib/storelib-theme/compat/theme.ts")
check("renderDocument writes the navigation head on every page", /NAVIGATION_FIX_HEAD\}<\/head>/.test(theme))

/* The script run with a pretend window. */
type Listener = (e: unknown) => void
function pretend(href: string, ids: string[]) {
  const classes = new Set<string>()
  const listeners: Record<string, Listener[]> = {}
  const url = new URL(href)
  const doc = {
    documentElement: { classList: { add: (c: string) => classes.add(c) } },
    getElementById: (id: string) => (ids.includes(id) ? {} : null),
    getElementsByName: () => [],
  }
  const w = {
    document: doc,
    location: { href: url.href, hash: url.hash, origin: url.origin, pathname: url.pathname, search: url.search },
    addEventListener: (t: string, f: Listener) => { (listeners[t] ||= []).push(f) },
  }
  installAnchorLanding(w as unknown as Window & typeof globalThis)
  const link = (to: string) => ({ closest: () => ({ href: new URL(to, url).href }) })
  const fire = (t: string, e: object) => (listeners[t] ?? []).forEach((f) => f({ type: t, ...e }))
  return { laid: () => classes.has(SL_LAID_OUT), fire, link, listeners }
}
{
  const p = pretend("https://shop.example/", ["shopify-section-pricing"])
  check("a page opened without a # keeps the saving", !p.laid())
  p.fire("pointerdown", { target: p.link("/products/x#reviews") })
  check("  a press on a link to another page changes nothing", !p.laid())
  p.fire("pointerdown", { target: p.link("/#nowhere") })
  check("  nor one to a place the page does not have", !p.laid())
  p.fire("pointerdown", { target: p.link("/#shopify-section-pricing") })
  check("  a press on a link to a place on this page lays every section out", p.laid())
  check("  heard as the press starts, before Materia's section links take the click on the window", (p.listeners.pointerdown ?? []).length === 1 && (p.listeners.keydown ?? []).length === 1)
}
{
  const p = pretend("https://shop.example/", ["buy"])
  p.fire("keydown", { key: "Tab", target: p.link("/#buy") })
  check("a key other than Enter changes nothing", !p.laid())
  p.fire("keydown", { key: "Enter", target: p.link("#buy") })
  check("Enter on a focused link to a place lays the sections out", p.laid())
}
check("a page opened with a # is laid out from the start", pretend("https://shop.example/#buy", []).laid())

console.log("\nSKIPPED: a page change cut short says nothing in the console")
{
  /* The live head script run with a pretend window, then a transition Chromium skips (a tap during it, a navigation aborted): its `ready` rejects. */
  const nav = read("lib/website-builder/live-navigation.ts")
  const reveal = nav.slice(nav.indexOf('addEventListener("pagereveal"'), nav.indexOf("var go=function()"))
  check("the arriving page's transition has its `ready` listened to at once, not only when the visitor presses", /^addEventListener\("pagereveal",function\(e\)\{var t=e\.viewTransition;if\(!t\)return;\ntry\{\[t\.ready,t\.updateCallbackDone\]\.forEach\(function\(p\)\{if\(p&&p\.catch\)p\.catch\(function\(\)\{\}\)\}\)\}catch\(x\)\{\}/.test(reveal)) /* Changed on purpose (round 78): updateCallbackDone too ("InvalidStateError: Page already revealed" on digital-studio). */
}

console.log("\nthe browser half")
const probe = read("scripts/check-all-templates-r78.mjs")
check("the sweep covers every template of the preview list, at a phone's width and a desktop's", /template-preview-versions\.json/.test(probe) && /"390,1440"/.test(probe))
check("it draws pages through the live route's own steps", ["withPersonalFill", "readierFirstLoad", "withAheadPicturesAtLoad", "withSizedMedia", "withLcpHint", "calmerScripts", "withTouchPrefetch", "withSharedHead", "liveReleaseScript"].every((f) => probe.includes(f)))
check("it records errors, failed requests, reloads, shifts, long tasks, overflow, drawn over, flashes, 404 links and markup written from the address", ["pageerror", "requestfailed", "selfReload", "layout-shift", "longtask", "scrollWidth", "elementFromPoint", "fouc", "brokenLinks", "reflected"].every((f) => probe.includes(f)))
check("it measures where a header link to a place on the page lands", /the header link to #\$\{id\} landed/.test(probe))

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
