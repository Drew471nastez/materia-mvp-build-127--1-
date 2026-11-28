/**
 * ===========================================================================
 *  ROUND 71: THE LIVE STOREFRONT'S SPEED AND PAGE CHANGES
 * ===========================================================================
 *   npx tsx tests/speed-r71.test.ts
 *
 * The owner: Minimog's structure, speed and smooth page transitions. The
 * browser half, with the numbers per template and width:
 * scripts/check-speed-r71.ts. Here, without a browser:
 *
 *   1. A font library stylesheet is linked only for a family the page names
 *      (lib/storelib-theme/compat/font-use.ts): Materia's unused Font
 *      library pickers no longer link Open Sans and Poppins, two render
 *      blocking stylesheets on every live page; the builder keeps them all.
 *   2. theme-navigation.js no longer fetches a dozen pages at once while
 *      the page loads; in a browser without speculation rules it fetches on
 *      intent only, six a page, never the cart, checkout or account. An
 *      installed Materia gets the same through the asset route
 *      (js-fixes.ts), at a new address.
 *   3. A browser without page to page view transitions dims and lifts the
 *      page content: live only, never with Page change None, never under
 *      reduced motion, only opacity, the click never held.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { execFileSync } from "node:child_process"
import { runInNewContext } from "node:vm"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { hasLiquidAsset, withUsedFontLinks } from "@/lib/storelib-theme/compat/font-use"
import { fixThemeJs, themeJsFixMark } from "@/lib/storelib-theme/compat/js-fixes"
import { plainAssetVersion } from "@/lib/storelib-theme/compat/asset-version"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const M = "theme-packages/materia/base/"
const code = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const shipped = (p: string) => execFileSync("git", ["show", `r71-base:${p}`], { encoding: "utf8", maxBuffer: 64 << 20 })
const fontLinks = (html: string) => [...html.matchAll(/<link\b[^>]*data-storelib-font[^>]*>/g)].map((m) => decodeURIComponent((/family=([^:&]+)/.exec(m[0])?.[1] ?? "").replace(/\+/g, " ")))

/* ------------------------------------------------------------------ 1 */
console.log("\n1. A font library stylesheet only for a family the page names\n")
{
  const link = (f: string) => `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${f.replace(/ /g, "+")}:ital,wght@0,400;0,700&amp;display=swap" data-storelib-font>`
  const page = `<head>${link("Open Sans")}${link("Playfair Display")}${link("DM Sans")}<style>h1{font-family:"playfair display",serif}</style></head><body><p style="font-family: 'DM Sans'">x</p></body>`
  const out = withUsedFontLinks(page)
  check("a family no rule, variable or style names is left out", out.dropped.join() === "Open Sans" && !out.html.includes("Open+Sans"), out.dropped)
  check("a family named in a rule (any case) or a style attribute keeps its link", out.html.includes("Playfair+Display") && out.html.includes("DM+Sans"))
  check("a page with no font links comes back as it was", withUsedFontLinks("<p>x</p>").html === "<p>x</p>")
  check("a link whose family cannot be read is kept", withUsedFontLinks('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?x=1" data-storelib-font>').dropped.length === 0)
  check("a theme with a Liquid asset (theme.css.liquid) is one whose page cannot say which fonts its rules use", hasLiquidAsset({ "assets/theme.css.liquid": "" }) && !hasLiquidAsset({ "assets/theme.css": "", "sections/a.liquid": "" }))
}

/* ------------------------------------------------------------------ 2 */
console.log("\n2. Materia's live pages: only the fonts they use, the builder as before\n")
void (async () => {
  for (const t of ["clothing", "rail", "creator", "digital"]) {
    const imported = await importTemplate(`materia/${t}`)
    const b = auditSite(imported, t, false, { own: true })
    const live = String((await answer(b.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })).body)
    const linked = fontLinks(live)
    const rest = live.replace(/<link\b[^>]*data-storelib-font[^>]*>/g, "").toLowerCase()
    check(`${t}: every font library link left names a family the page uses (${linked.join(", ") || "none"})`, linked.every((f) => rest.includes(f.toLowerCase())), linked)
    check(`${t}: the theme's own font stylesheet (data-materia-fonts) or its own font files are still there`, /data-materia-fonts|InstrumentSans-/.test(live))
    if (t === "clothing") check("clothing: Open Sans and Poppins (the unused Font library pickers) are no longer linked", !linked.includes("Open Sans") && !linked.includes("Poppins"), linked)
    if (t === "clothing") {
      /* Font source set to Font library: the picker's font is what the page draws in, and it stays linked. */
      const picked = auditSite(imported, t, false, { own: true })
      Object.assign(picked.theme.settingsValues as Record<string, unknown>, { font_type_body: "shopify", font_body_system: "poppins_n4", font_body_google_family: "none", typography_preset: "none" })
      const withPicker = String((await answer(picked.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })).body)
      check("clothing with Font source Font library: Poppins, the picked font, is still linked and used", fontLinks(withPicker).includes("Poppins") && /--body-font:[^;]*Poppins/i.test(withPicker), { links: fontLinks(withPicker), body: /--body-font:[^;]*/.exec(withPicker)?.[0] })
    }
    check(`${t}: the page change style and its fallback are on the live page`, live.includes('id="speed-page-landing"') && live.includes('id="speed-page-fallback"'))
    check(`${t}: theme-navigation.js is loaded on the live page`, /theme-navigation[^"']*\.js/.test(live))
  }

  /* ---------------------------------------------------------------- 3 */
  console.log("\n3. theme-navigation.js fetches on intent only\n")
  const nav = code(M + "assets/theme-navigation.js")
  check("no list of pages fetched at once (no immediate speculation rules, no idle crawl of links)", !/eagerness:\s*'immediate'/.test(nav) && !/requestIdleCallback/.test(nav) && !/speculationrules'/.test(nav.replace(/supports\('speculationrules'\)/g, "")))
  check("where the browser has speculation rules, the theme leaves it to Storelib's", /if \(speculation\) return;/.test(nav))
  check("save data and 2G fetch nothing; a slow connection two pages at most, else six", /saveData \|\| \/2g\/\.test\(net\)\) return;/.test(nav) && /const cap = limited \? 2 : 6;/.test(nav))
  const skip = new RegExp(/const skip = \/(.*)\/i;/.exec(nav)![1].replace(/\\\//g, "/"), "i")
  check("never the cart, checkout, account, search or the API", ["/cart", "/checkout", "/account/login", "/search", "/api/x", "/cart/add"].every((p) => skip.test(p)) && !skip.test("/products/a") && !skip.test("/collections/all"))
  check("intent: a mouse resting on a link, keyboard focus, the touch that starts a tap", /'pointerover'/.test(nav) && /'focusin'/.test(nav) && /'touchstart'/.test(nav))

  /* A browser without speculation rules: the script run, a link hovered, focused and touched. */
  const run = (src: string, speculation: boolean) => {
    const added: { rel: string; href: string }[] = []
    const listeners: Record<string, ((e: unknown) => void)[]> = {}
    let idleCalls = 0
    const anchor = (href: string) => ({ href, target: "", relList: { contains: () => false }, hasAttribute: () => false, closest: function () { return this } })
    const doc = {
      readyState: "complete",
      head: { appendChild: (n: { rel: string; href: string }) => added.push({ rel: n.rel, href: n.href }) },
      createElement: () => ({} as { rel: string; href: string }),
      addEventListener: (n: string, f: (e: unknown) => void) => { (listeners[n] ??= []).push(f) },
      querySelectorAll: () => [],
    }
    const win: Record<string, unknown> = {
      document: doc, location: { href: "https://shop.test/", origin: "https://shop.test", pathname: "/" }, navigator: { onLine: true },
      HTMLScriptElement: { supports: () => speculation }, requestIdleCallback: () => { idleCalls++ }, performance: { getEntriesByType: () => [] },
      setTimeout: (f: () => void) => { f(); return 0 }, clearTimeout: () => {}, URL, Set, Map,
    }
    win.window = win
    runInNewContext(src, win)
    const fire = (n: string, href: string, extra: Record<string, unknown> = {}) => (listeners[n] ?? []).forEach((f) => f({ target: anchor(href), ...extra }))
    for (let i = 0; i < 9; i++) fire("pointerover", `https://shop.test/products/p${i}`, { pointerType: "mouse" })
    fire("focusin", "https://shop.test/cart")
    fire("touchstart", "https://shop.test/checkout")
    fire("pointerover", "https://shop.test/account", { pointerType: "mouse" })
    return { added: added.filter((a) => a.rel === "prefetch"), idleCalls }
  }
  const plain = run(nav, false)
  check("without speculation rules: six hovered product pages fetched, then no more; the cart, checkout and account never", plain.added.length === 6 && plain.added.every((a) => /\/products\//.test(a.href)), plain.added)
  const spec = run(nav, true)
  check("with speculation rules: nothing added by the theme, nothing waits for idle", spec.added.length === 0 && spec.idleCalls === 0, spec)

  /* ---------------------------------------------------------------- 4 */
  console.log("\n4. An installed Materia: the same, from the asset route\n")
  const old = shipped(M + "assets/theme-navigation.js")
  const mended = fixThemeJs("theme-navigation.js", old)
  check("the shipped script's start is no longer called (one exact piece, once)", mended !== old && !mended.includes("if (document.readyState !== 'loading') ready();") && mended.length < old.length + 200)
  check("the mended script still parses", (() => { try { new Function(mended); return true } catch { return false } })())
  const before = run(old, true)
  const after = run(mended, true)
  check("shipped, it waited for idle to fetch pages ahead; mended, it does not", before.idleCalls === 1 && after.idleCalls === 0, { before: before.idleCalls, after: after.idleCalls })
  check("the mended script is served at a new address (browsers keep the old one for a year)", themeJsFixMark(old) !== "" && themeJsFixMark(nav) === "" && plainAssetVersion(old).startsWith("h-"))
  check("the new base file is served as it is", fixThemeJs("theme-navigation.js", nav) === nav)

  /* ---------------------------------------------------------------- 5 */
  console.log("\n5. Page changes in a browser without view transitions\n")
  const speed = code(M + "snippets/speed-optimization.liquid")
  const block = speed.slice(speed.indexOf("{%- if perf_nav and in_editor == false -%}"), speed.indexOf('<script id="speed-optimization-js">'))
  const fb = block.slice(block.indexOf('<style id="speed-page-fallback">'))
  check("the fallback is inside the live only block (never in the editor)", block.includes('id="speed-page-fallback"'))
  check("not with Page change None", /\{%- if pt_style != 'none' -%\}[\s\S]*speed-page-fallback/.test(block))
  check("only where the browser has no page to page view transitions, and not under reduced motion", fb.includes("'onpagereveal' in window") && fb.includes("prefers-reduced-motion: reduce") && fb.includes("@media (prefers-reduced-motion: no-preference)"))
  const css = fb.slice(0, fb.indexOf("</style>"))
  check("only opacity moves, the content never fully hidden (no blank frame)", !/transform|visibility|display/.test(css) && /opacity: \.6/.test(css) && !/opacity:\s*0[;\s]/.test(css))
  check("the click is never held: nothing is prevented, navigation is the browser's own", !/preventDefault\(|location\.assign|location\.replace|location\.href\s*=/.test(fb))
  check("a click a drawer or quick view takes over does not dim the page", fb.includes("if (e.defaultPrevented ||") && /addEventListener\('click'/.test(fb) && !/document\.addEventListener\('click'/.test(fb))
  check("a page brought back from history comes back to full", fb.includes("addEventListener('pageshow', back)"))
  check("the dim is short: half the Page change time, 160ms at most", /assign pt_dim = pt_ms \| divided_by: 2/.test(block) && /pt_dim > 160/.test(block))
  const tags = code(M + "snippets/scripts-tag.liquid")
  check("theme-navigation.js is never loaded in the editor", /settings\.perf_nav != false and request\.design_mode != true[\s\S]{0,120}theme-navigation\.js/.test(tags))

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
