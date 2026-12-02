/**
 * Round 77: a live page's first screen is not kept waiting by pictures
 * below it.
 *
 * The owner: live websites must be very fast and smooth between pages, no
 * stutters, no glitches. Round 75's probe found 4 to 14 pictures below the
 * fold on every page of the merch, clothing and default templates loading
 * as if they were on screen. The markup writes them lazy; Materia's
 * "pictures ahead of the scroll" (snippets/speed-optimization.liquid)
 * turned every lazy picture within a screen and a half eager as the page
 * started, carousels whole, so on a phone's connection they came beside the
 * first screen's pictures and a page change's picture hold waited longer.
 * Turned eager, a picture's sizes="auto" stopped counting.
 *
 *   START    the ahead loading starts at the page's load, not at
 *            DOMContentLoaded (a section drawn again in the editor still
 *            starts it for that section)
 *   AUTO     a picture sized "auto" is measured before it turns eager, so
 *            the file asked for is the one drawn
 *   INSTALLED a website keeps the theme files it was installed with, so the
 *            live route makes the same change on the page an installed copy
 *            draws (lib/storelib-theme/compat/ahead-pictures.ts), exactly
 *            the pieces Materia shipped, all of them or none
 *
 * Browser half (Chromium, a phone's connection, each journey before and
 * after on the same server): scripts/check-live-smooth-r77.mjs
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import vm from "node:vm"
import { AHEAD_PICTURES_FIX, withAheadPicturesAtLoad } from "../lib/storelib-theme/compat/ahead-pictures"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

const speed = read("theme-packages/materia/base/snippets/speed-optimization.liquid")
const startAt = speed.indexOf("if (s.images && 'IntersectionObserver' in window) {")
const endAt = speed.indexOf("/* ---------- Defer third-party apps & scripts")
const block = startAt >= 0 && endAt > startAt ? speed.slice(startAt, endAt) : ""

console.log("\nthe source")
check("the ahead loading block is where it was", block.length > 500 && /Pictures ahead of the scroll/.test(speed))
check("START: not started as the page starts (no onReady aheadWatch)", !/onReady\(function \(\) \{ aheadWatch\(document\); \}\)/.test(block))
check("START: started at load", /addEventListener\('load', function \(\) \{ aheadWatch\(document\); \}, \{ once: true \}\)/.test(block))
check("START: a section drawn again in the editor still starts it for that section", /shopify:section:load[\s\S]{0,200}aheadWatch\(e\.target\.parentNode \|\| document\)/.test(block))
check("AUTO: an auto sized picture is measured before it turns eager", /aheadAuto\.test\(img\.getAttribute\('sizes'\)/.test(block) && /pick\[j\]\.sizes = Math\.ceil\(wide\[j\]\) \+ 'px';\s*pick\[j\]\.loading = 'eager';/.test(block))
check("AUTO: every box read before any picture changes (no layout read after a write)", block.indexOf("getBoundingClientRect") < block.indexOf("pick[j].loading = 'eager'"))
check("no em dash in the new words", !/\u2014/.test(block))

/* The block run with a pretend page: what is observed when, and what a picture becomes. */
console.log("\nthe block, run")
type Img = { className: string; attrs: Record<string, string>; sizes: string; loading: string; width: number; getAttribute(n: string): string | null; getBoundingClientRect(): { width: number } }
const img = (sizes: string | null, width: number, className = ""): Img => {
  const attrs: Record<string, string> = { loading: "lazy" }
  if (sizes !== null) attrs.sizes = sizes
  const o: Img = {
    className, attrs, width,
    get sizes() { return attrs.sizes ?? "" }, set sizes(v: string) { attrs.sizes = v },
    get loading() { return attrs.loading }, set loading(v: string) { attrs.loading = v },
    getAttribute: (n: string) => attrs[n] ?? null,
    getBoundingClientRect: () => ({ width }),
  }
  return o
}
const card = img("auto, (min-width: 1200px) calc((1310px - 60px) * 0.25), 50vw", 207.4)
const hidden = img("auto, 50vw", 0)
const plain = img("(min-width: 750px) 50vw, 100vw", 600)
const hover = img("auto, 25vw", 300, "product-image secondary-image")
const pictures = [card, hidden, plain, hover]
const section = { querySelector: () => card, querySelectorAll: () => pictures.filter((p) => p.attrs.loading === "lazy") }
const observed: unknown[] = []
let ioCallback: ((entries: { isIntersecting: boolean; target: unknown }[]) => void) | null = null
const listeners: Record<string, (() => void)[]> = {}
const doc = { readyState: "interactive", querySelectorAll: () => [section], addEventListener: () => {} }
const win = {
  IntersectionObserver: class { constructor(cb: typeof ioCallback) { ioCallback = cb } observe(t: unknown) { observed.push(t) } unobserve() {} },
  WeakSet,
  matchMedia: () => ({ matches: false }),
  navigator: {},
  document: doc,
  addEventListener: (n: string, f: () => void) => { (listeners[n] ||= []).push(f) },
}
vm.runInNewContext(`var s = { images: true }; var onReady = function (fn) { fn(); }; var navigator = window.navigator; var document = window.document; var IntersectionObserver = window.IntersectionObserver; var addEventListener = window.addEventListener; var matchMedia = window.matchMedia;\n${block}`, { window: win, WeakSet, Math })
check("nothing is watched as the page starts", observed.length === 0, observed.length)
for (const f of listeners.load || []) f()
check("at load, the section with lazy pictures is watched", observed.length === 1 && observed[0] === section, observed.length)
ioCallback?.([{ isIntersecting: true, target: section }])
check("near the window: the auto sized card asks for the width it is drawn", card.attrs.sizes === "208px" && card.attrs.loading === "eager", card.attrs)
check("  a picture with no box yet keeps its sizes (the rest of the list, as the browser reads it)", hidden.attrs.sizes === "auto, 50vw" && hidden.attrs.loading === "eager", hidden.attrs)
check("  a picture with the theme's own sizes keeps them", plain.attrs.sizes === "(min-width: 750px) 50vw, 100vw" && plain.attrs.loading === "eager", plain.attrs)
check("  a hover picture on a phone stays lazy and as it was", hover.attrs.loading === "lazy" && hover.attrs.sizes === "auto, 25vw", hover.attrs)

/*
  An installed website keeps the theme files it was installed with: the live
  route makes the same change on the page an installed copy draws.
*/
console.log("\nan installed copy, on the live route")
const [loadPiece, startPiece] = AHEAD_PICTURES_FIX
const SECTION_LOAD = "    document.addEventListener('shopify:section:load'"
const script = speed.slice(speed.indexOf('<script id="speed-optimization-js">'), speed.indexOf("</script>", speed.indexOf('<script id="speed-optimization-js">')) + 9)
check("the theme's script holds the new pieces once each", script.split(loadPiece.now).length === 2 && script.split(SECTION_LOAD).length === 2, { load: script.split(loadPiece.now).length - 1 })
const shipped = script.replace(loadPiece.now, loadPiece.was).replace(SECTION_LOAD, startPiece.was + SECTION_LOAD)
const page = (s: string) => `<!doctype html><html><head></head><body><main id="MainContent"></main>${s}</body></html>`
const fixed = withAheadPicturesAtLoad(page(shipped))
check("a page drawn by a copy shipped before round 77 is given exactly the theme's new script", fixed.fixed && fixed.html === page(script))
const current = withAheadPicturesAtLoad(page(script))
check("  a page already drawn with the new script is sent as it was", !current.fixed && current.html === page(script))
const twice = page(shipped.replace(startPiece.was, startPiece.was + startPiece.was))
check("  a piece found twice (a merchant's edit) leaves the page as it was", withAheadPicturesAtLoad(twice).html === twice)
const half = page(shipped.replace(startPiece.was, ""))
check("  only some of the pieces: the page as it was (all of them or none)", withAheadPicturesAtLoad(half).html === half)
const other = page(`<script>${loadPiece.was}${startPiece.was}</script>`)
check("  the same words outside Materia's script are left alone", withAheadPicturesAtLoad(other).html === other)

const route = read("app/api/site-theme/site/[username]/[[...path]]/route.ts")
const asDocument = route.slice(route.indexOf("if (openedAsDocument(req.headers)) {"), route.indexOf("html = withSharedHead(html).html"))
check("the live route makes it on a page opened as a page, before the pictures are sized and the first one hinted", /html = withAheadPicturesAtLoad\(html\)\.html/.test(asDocument) && asDocument.indexOf("withAheadPicturesAtLoad(html)") < asDocument.indexOf("withSizedMedia(html)") && asDocument.indexOf("withAheadPicturesAtLoad(html)") < asDocument.indexOf("withLcpHint(html)"))

console.log("\nthe browser half")
const probe = read("scripts/check-live-smooth-r77.mjs")
check("the probe draws every page as an installed copy and sends NOW through the route's fix", /html = asShipped\(html\)/.test(probe) && /withAheadPicturesAtLoad\(h\)/.test(probe) && /if \(!fixed\.fixed\) throw/.test(probe))

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
