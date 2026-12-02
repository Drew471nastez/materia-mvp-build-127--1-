/**
 * Round 76: a live theme's page change carries less and asks less of the browser.
 *
 * The owner: "it just takes too much in a live website to navigate between
 * pages, needs to be more fast, smooth, clean, optimized." Measured on the
 * merch template (his BESTSHOPS) with scripts/check-live-speed-r75.mjs
 * (TRACE=1, SELECTORS=1; WITHOUT=r76 draws the same pages as before):
 *
 *   SHARED HEAD   Storelib's own head CSS and JS, the same on every page of
 *                 every store (about 105 KB of each page), is sent as cached
 *                 files named by their hash, not inline in every page
 *                 (lib/storelib-theme/compat/shared-head.ts)
 *   BUCKETS       a selector ending in :is()/:where() of several, tried on
 *                 every element at every style pass, is written so the
 *                 browser files it under its arguments' names, the same
 *                 elements matching with the same specificity
 *                 (lib/storelib-theme/compat/selector-buckets.ts)
 *   OWN RULES     the busy buttons' rule ends in one name; the bare
 *                 ::view-transition rule is on <html>
 *
 * Browser half: scripts/check-live-speed-r75.mjs, scripts/check-site-navigation-r74.mjs.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import vm from "node:vm"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { STORELIB_FIX_HEAD, FOCUS_RING_FIX } from "@/lib/storelib-theme/compat/fix-head"
import { SHARED_HEAD_PATH, sharedHeadCache, sharedHeadFile, sharedHeadUrl, withSharedHead } from "@/lib/storelib-theme/compat/shared-head"
import { bucketedSelectors, selectorBucketMark } from "@/lib/storelib-theme/compat/selector-buckets"
import { fixThemeCss } from "@/lib/storelib-theme/compat/css-fixes"
import { BUSY_BUTTON_CSS } from "@/lib/storelib-theme/compat/busy-buttons"
import { HEAD_SHARED_JS, shopifyBootstrap, standardEventsUrl } from "@/lib/storelib-theme/compat/shims"
import { plainAssetVersion } from "@/lib/storelib-theme/compat/asset-version"
import { VIEW_TRANSITION_CSS, liveNavigationEnd, liveNavigationMarkup } from "@/lib/website-builder/live-navigation"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const inlineBytes = (html: string, tag: "style" | "script", only?: RegExp) => [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>([\\s\\S]*?)</${tag}>`, "gi"))].filter((m) => !only || only.test(m[1])).reduce((s, m) => s + m[2].length, 0)

console.log("\nSTORELIB'S HEAD as cached files")
{
  const imported = await importTemplate("materia/merch")
  const built = auditSite(imported, "merch", false, { own: true })
  built.site.extraHead = liveNavigationMarkup()
  built.site.extraBodyEnd = liveNavigationEnd()
  const page = String((await answer(built.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })).body)
  const head = page.slice(0, page.search(/<\/head>/i))
  check("a drawn page holds the fixes run exactly as fix-head.ts writes it, once, in its head", head.includes(STORELIB_FIX_HEAD) && page.split(STORELIB_FIX_HEAD).length === 2)
  check("  the run starts with the focus fix renderDocument puts first", STORELIB_FIX_HEAD.startsWith(FOCUS_RING_FIX))
  const out = withSharedHead(page)
  check("the live page names the fixes and the head script's code as files", out.fixes && out.head, { fixes: out.fixes, head: out.head })
  const fixesCss = sharedHeadUrl("fixes.css")!, fixesJs = sharedHeadUrl("fixes.js")!, headJs = sharedHeadUrl("head.js")!, eventsJs = sharedHeadUrl("events.js")!
  check("  by the hash of their content, on the website's own host", [fixesCss, fixesJs, headJs, eventsJs].every((u) => new RegExp(`^${SHARED_HEAD_PATH}/[a-z]+\\.[0-9a-f]{12}\\.(css|js)$`).test(u)), [fixesCss, fixesJs, headJs])
  const at = out.html.indexOf(`<link rel="stylesheet" href="${fixesCss}" data-sl-shared><script src="${fixesJs}" data-sl-shared></script>`)
  const was = page.indexOf(STORELIB_FIX_HEAD)
  check("  where the run stood: between the same neighbours as before", at > 0 && out.html.slice(at - 300, at) === page.slice(was - 300, was) && out.html.slice(at).indexOf("<style data-storelib-bundle>") >= 0)
  check("  a plain <script src>: it runs before the body is read, as the inline ones did", !/<script src="[^"]+" data-sl-shared (?:defer|async)/.test(out.html))
  check("  nothing of the run left inline", !/<(?:style|script) data-sl-(?:busy-buttons|shop-calm|cover-trim|missing-image|motion-fix|rail-turn)>/.test(out.html))
  check("the head script keeps the page's own values inline and hands them to its file", /<script data-storelib-head>\(function\(\)\{var d=\{[^<]*window\.__slHead=\{S:S,EDITING:EDITING,SID:SID,CART_AT_DRAW:CART_AT_DRAW\}\}\)\(\);<\/script><script src="[^"]+head\.[0-9a-f]{12}\.js" data-sl-shared><\/script>/.test(out.html))
  check("  and none of its code", !out.html.includes(HEAD_SHARED_JS))
  check("the storefront events module by its address, not 10 KB of data: in the import map", !out.html.includes(standardEventsUrl()) && (page.includes(standardEventsUrl()) ? out.html.includes(eventsJs) : true))
  const saved = page.length - out.html.length
  check(`each page about 100 KB lighter (${Math.round(saved / 1024)} KB)`, saved > 95_000, saved)
  /* Not the theme's own section bundle and settings overrides, which Storelib writes but which are the theme's CSS. */
  const own = inlineBytes(out.html, "style", /data-(?:sl|storelib)-(?!bundle|overrides)/) + inlineBytes(out.html, "script", /data-(?:sl|storelib)-/)
  check(`  Storelib's own CSS and JS left inline: the page's values and the navigation's first-paint part (${Math.round(own / 1024)} KB)`, own < 12_000, own)
  check("withSharedHead is idempotent and leaves a page it does not know as it is", withSharedHead(out.html).html === out.html && withSharedHead("<html><head></head><body></body></html>").html === "<html><head></head><body></body></html>")
  const drifted = page.replace("data-sl-busy-buttons>", "data-sl-busy-buttons>/*x*/")
  check("  a run that is not this deploy's, byte for byte, stays inline", !withSharedHead(drifted).fixes)
}

console.log("\nTHE FILES")
{
  for (const name of ["fixes.css", "fixes.js", "head.js", "events.js"] as const) {
    const url = sharedHeadUrl(name)!
    const f = sharedHeadFile(url.split("/").pop()!)
    check(`${name}: today's hash answers today's file, kept a year, immutable`, !!f && f.current && sharedHeadCache(true) === "public, max-age=31536000, immutable")
    if (name.endsWith(".js") && f) {
      let ok = true
      try { new vm.Script(f.body) } catch (e) { ok = name === "events.js"; if (!ok) console.log(e) }
      check(`  ${name} is a script that compiles`, ok)
    }
  }
  const old = sharedHeadFile("fixes.000000000000.css")
  check("an old hash (a page drawn before a deploy) is answered with today's file for a minute", !!old && !old.current && sharedHeadCache(false) === "public, max-age=60")
  check("any other name is not found", sharedHeadFile("../x.css") === null && sharedHeadFile("other.0123456789ab.css") === null && sharedHeadFile("fixes.css") === null)
  const fixes = sharedHeadFile(sharedHeadUrl("fixes.js")!.split("/").pop()!)!.body
  check("each fix script runs on its own: one that throws does not stop the next", (fixes.match(/^try\{/gm) ?? []).length === (STORELIB_FIX_HEAD.match(/<script\b/g) ?? []).length)
  const route = read("app/api/site-theme/shared/[file]/route.ts")
  check("the route sends the same cache to the browser and Vercel's CDN, and nothing personal", /"Cache-Control": cache, "Vercel-CDN-Cache-Control": cache/.test(route) && !/cookies|headers\(\)|createAdminClient|auth/.test(route))
  const live = read("app/api/site-theme/site/[username]/[[...path]]/route.ts")
  check("the live route uses it for a page opened as a document, after everything else it adds", /html = withTouchPrefetch\(html, \{ prerender: ownScriptsOnly \}\)\s*\n\s*\/\*[^\n]*\*\/\s*\n\s*html = withSharedHead\(html\)\.html/.test(live))
  const site = read("scripts/theme-templates/site.ts")
  check("the probes' server answers the files as the live route does", /sharedHeadFile\(name\)/.test(site))
}

console.log("\nTHE HEAD SCRIPT, split, does what it did")
{
  const html = shopifyBootstrap({ host: "shop.example", currency: "EUR", designMode: false, storeId: "", cartCount: 2 } as never)
  const split = withSharedHead(`<html><head>${html}</head><body></body></html>`).html
  const inline = split.match(/<script data-storelib-head>([\s\S]*?)<\/script>/)![1]
  const file = sharedHeadFile(sharedHeadUrl("head.js")!.split("/").pop()!)!.body
  /* A window with just enough for the code to run: what it sets on window.Shopify, whole and split, must be the same. */
  const run = (codes: string[]) => {
    const noop = () => {}
    const doc = { querySelector: () => null, addEventListener: noop, createElement: () => ({ setAttribute: noop }), head: { appendChild: noop }, documentElement: { appendChild: noop }, cookie: "", querySelectorAll: () => [], readyState: "complete", prerendering: false }
    const win: Record<string, unknown> = { document: doc, addEventListener: noop, location: { protocol: "https:", origin: "https://shop.example" }, navigator: {}, HTMLScriptElement: { supports: () => false }, setTimeout: noop, fetch: () => Promise.resolve(), MutationObserver: function () { return { observe: noop } }, requestAnimationFrame: noop, Intl, Date, JSON, Math, RegExp, Number, String, Object, Array, Promise, CustomEvent: function () {}, FormData: function () {}, URLSearchParams, localStorage: { getItem: () => null, setItem: noop }, Storage: Object.assign(function () {}, { prototype: { getItem: () => null, setItem: noop, removeItem: noop } }) }
    win.window = win
    const ctx = vm.createContext(win)
    for (const c of codes) vm.runInContext(c, ctx)
    const S = win.Shopify as Record<string, unknown>
    return { keys: Object.keys(S).sort().join(","), shop: S.shop, currency: JSON.stringify(S.currency), money: typeof S.formatMoney === "function" ? (S.formatMoney as (c: number) => string)(123456) : null, leftover: "__slHead" in win && win.__slHead !== undefined }
  }
  const whole = run([html.replace(/^<script data-storelib-head>/, "").replace(/<\/script>$/, "")])
  const parts = run([inline, file])
  check("the same window.Shopify, whole or split", JSON.stringify(whole) === JSON.stringify(parts), { whole, parts })
  check("  with the page's own values (shop, currency) and the shared helpers", parts.shop === "shop.example" && /EUR/.test(String(parts.currency)) && parts.money === "$1,234.56", parts)
  check("  and nothing left on window for the hand-over", !parts.leftover)
}

console.log("\nSELECTORS the browser tries only where they can match")
{
  const cases: [string, string][] = [
    ["body :is(.btn-primary, .btn-outline){color:red}", "body :where(.btn-primary):is(.btn-primary, .btn-outline),body :where(.btn-outline):is(.btn-primary, .btn-outline){color:red}"],
    [":where(h1, h2, .h3){margin:0}", ":where(h1):where(h1, h2, .h3),:where(h2):where(h1, h2, .h3),:where(.h3):where(h1, h2, .h3){margin:0}"],
    ["@media (min-width:10px){.x > :is(img, svg)::before{a:b}}", "@media (min-width:10px){.x > :where(img):is(img, svg)::before,.x > :where(svg):is(img, svg)::before{a:b}}"],
    [".m :is(.a,.b):not(.c, .d){a:b}", ".m :where(.a):is(.a,.b):not(.c, .d),.m :where(.b):is(.a,.b):not(.c, .d){a:b}"],
  ]
  for (const [from, to] of cases) check(`written out: ${from}`, bucketedSelectors(from) === to, bucketedSelectors(from))
  const left = [
    ".a:is(.b,.c){x:y}", /* already filed under .a */
    ".p :is(.a, :first-child){x:y}", /* an argument with no name: no gain */
    ".x *{a:b}",
    ".m :not(:is(.a,.b)){a:b}",
    "@keyframes k{from{a:b}to{a:c}}",
    "@supports selector(:is(a,b)){.q{a:b}}",
    ".md\\:x :is(.a,.b){a:b}",
    ".r :is(.a , .b) :hover{x:y}",
    ".n{&:is(.a,.b){x:y}}",
    `.q{background:url("a:is(.b,.c){")}`,
    `.q :is(${Array.from({ length: 13 }, (_, i) => `.a${i}`).join(",")}){a:b}`,
  ]
  for (const css of left) check(`left as it is: ${css.slice(0, 70)}`, bucketedSelectors(css) === css, bucketedSelectors(css))
  check("a comment and a declaration around a rule are kept", bucketedSelectors("/* c */ .q :is(.a,.b) , .z{a:b;background:url(data:image/png;base64,abc{})}.y{c:d}") === "/* c */ .q :where(.a):is(.a,.b),.q :where(.b):is(.a,.b), .z{a:b;background:url(data:image/png;base64,abc{})}.y{c:d}")
  check("every theme stylesheet goes through it (fixThemeCss)", fixThemeCss("body :is(.a, .b){c:d}") === "body :where(.a):is(.a, .b),body :where(.b):is(.a, .b){c:d}")
  check("a served stylesheet it changes is at a new address once", plainAssetVersion("a :is(.b,.c){d:e}") !== plainAssetVersion("a :is(.b,.c){d:e} ") && selectorBucketMark("a :is(.b,.c){}") !== "" && selectorBucketMark("a{}") === "")

  /* Storelib's own: the busy buttons' selectors each end in one name. */
  const sels: string[] = []
  BUSY_BUTTON_CSS.replace(/([^{}]+)\{[^{}]*\}/g, (_m, s: string) => { let d = 0, cur = ""; for (const ch of s) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && !d) { sels.push(cur); cur = "" } else cur += ch } sels.push(cur); return "" })
  check(`the busy buttons' ${sels.length} selectors each end in svg, img, i or .icon`, sels.length > 400 && sels.every((s) => / (?:svg|img|i|\.icon):not\(/.test(s)), sels.find((s) => !/ (?:svg|img|i|\.icon):not\(/.test(s)))
  check("  and still never hide the spinner or what is in it", sels.every((s) => s.includes(':not(:is([class*="spin" i],')))
  check("the bare ::view-transition rule is on <html>", VIEW_TRANSITION_CSS.includes("html::view-transition{pointer-events:none}") && !/(^|[}{,])::view-transition\{/.test(VIEW_TRANSITION_CSS))
}

console.log(`\n${passed} passed, ${failed} failed\n`)
if (failed) process.exit(1)
