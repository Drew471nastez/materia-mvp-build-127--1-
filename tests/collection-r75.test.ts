/**
 * Round 75: a Materia collection page's columns, list, filters, and the
 * header's dropdowns over it.
 *
 * The owner, on his live BESTSHOPS (the merch template): the column buttons
 * were "not working or flashing or glitching or stuttering", the grid went
 * white after a press, and the header's country list opened under the
 * collection's Type / Vendor / Tags buttons.
 *
 *   LIST        the list button asked for ?view=list and the grid came back:
 *               Materia reads its query from content_for_header's
 *               "pageurl", which Storelib never wrote
 *   COLUMNS     the columns move the cards by hand (FLIP), never inside a
 *               View Transition (pictures drawn blank at their new size;
 *               the page change's !important rules cut the glide), theme
 *               file and the asset route's fix for stores' copies
 *   LIST PICS   the list's pictures are asked for before it is shown (a lazy
 *               picture 10,000px off screen never loads)
 *   STACKING    the filter row is one stacking context, so its z-index 30
 *               never rises over the sticky header's 11; and every Materia
 *               section of <main> with no fixed parts keeps its layers in it
 *
 * Browser half (Chromium, frame by frame and point by point, numbers in the
 * round's report): scripts/check-collection-r75.mjs (BEFORE=1, INSTALLED=1,
 * CANVAS=1, CPU=4 LATENCY=300).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pageUrlOf, shopifyBootstrap } from "../lib/storelib-theme/compat/shims"
import { fixThemeJs, themeJsFixMark } from "../lib/storelib-theme/compat/js-fixes"
import { COLLECTION_FIX_HEAD, COLLECTION_STACK_CSS } from "../lib/storelib-theme/compat/collection-fix"
import { answer } from "../lib/storelib-theme/compat/site"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const ROOT = process.cwd()
const src = (p: string) => readFileSync(join(ROOT, p), "utf8")

/* What Materia's Liquid does with content_for_header (sections/main-collection-product.liquid). */
function themeQuery(header: string, host: string): string {
  const url = header.split('"pageurl":"').pop()!.split('"')[0].split(host).pop()!.replace(/\\\//g, "/").replace(/%20/g, " ").replace(/\\u0026/g, "&")
  return url.split("?").pop()!
}

async function main() {
  console.log("\nLIST: the page's address where Shopify writes it")
  {
    const url = pageUrlOf("shop.example.com", "/collections/all", { view: "list", sort_by: "price-ascending", section_id: "main-collection-product" })
    check("host, path and query, without the section rendering keys", url === "shop.example.com/collections/all?view=list&sort_by=price-ascending", url)
    check("no host, no address (the theme would split by an empty host)", pageUrlOf(undefined, "/collections/all", { view: "list" }) === undefined)
    check("a quote never reaches it (the theme cuts at the first one)", !/"/.test(pageUrlOf("h", '/a"b', { q: 'say "hi"' }) ?? '"'))
    const header = shopifyBootstrap({ shopName: "S", host: "shop.example.com", currency: "USD", designMode: false, pageUrl: url })
    check('written as Shopify writes it: "pageurl":"host\\/path?a\\u0026b"', header.includes('"pageurl":"shop.example.com\\/collections\\/all?view=list\\u0026sort_by=price-ascending"'))
    check("  and read back by the theme's own Liquid: view=list", themeQuery(header, "shop.example.com") === "view=list&sort_by=price-ascending", themeQuery(header, "shop.example.com"))
    check("a page without an address is written as before", !shopifyBootstrap({ shopName: "S", host: "h", currency: "USD", designMode: false }).includes("pageurl"))
    const theme = src("lib/storelib-theme/compat/theme.ts")
    check("every theme page is drawn with its address", /content_for_header: shopifyBootstrap\(\{[^\n]{0,400}pageUrl: pageUrlOf\(page\.host, page\.path, page\.query\)/.test(theme))

    const imported = await importTemplate("materia/merch")
    const built = auditSite(imported, "merch", false, { own: true })
    const ask = async (query: string) => String((await answer(built.site, { method: "GET", path: "/collections/all", query: new URLSearchParams(query), body: null, cart: [] })).body)
    const grid = await ask("section_id=main-collection-product")
    const list = await ask("view=list&section_id=main-collection-product")
    const cls = (html: string) => (html.match(/id="product-grid"[^>]*class="([^"]*)"|class="([^"]*)"[^>]*id="product-grid"/) ?? []).slice(1).join("")
    check("the collection's section drawn for ?view=list is the list", /\bproduct-type-list\b/.test(cls(list)) && !/\bfacets-grid\b/.test(cls(list)), cls(list))
    check("  and without it, the grid", /\bfacets-grid\b/.test(cls(grid)), cls(grid))
    const page = await ask("")
    const head = page.slice(0, page.search(/<\/head>/i))
    check("a live collection page carries the stacking fix, once, in its head", (head.match(/data-sl-collection-stack/g) ?? []).length === 1)
  }

  console.log("\nCOLUMNS and LIST PICS: the theme file, and a store's own copy")
  {
    const pkg = src("theme-packages/materia/base/assets/collection.js")
    check("the theme's columns move by hand: a View Transition only for grid <-> list", pkg.includes("if (whole && typeof document.startViewTransition === 'function') {") && !pkg.includes("      if (typeof document.startViewTransition === 'function') {"))
    check("the list's pictures are asked for on the stage", pkg.includes("stage.querySelectorAll('img').forEach((img) => { img.loading = 'eager';"))
    /* A store's copy as Materia shipped it (the owner's newest export says the same). */
    const shipped = pkg
      .replace("if (whole && typeof document.startViewTransition === 'function') {", "if (typeof document.startViewTransition === 'function') {")
      .replace(
        "          // Asked for now: a lazy picture this far off screen is never loaded, and the wait below waited for nothing.\n          stage.querySelectorAll('img').forEach((img) => { img.loading = 'eager'; if (img.dataset.src && !img.getAttribute('src')) img.src = img.dataset.src; });",
        "          stage.querySelectorAll('img[data-src]').forEach((img) => { if (!img.getAttribute('src')) img.src = img.dataset.src; });",
      )
    check("  (the shipped copy is rebuilt from the theme file)", shipped !== pkg && shipped.includes("stage.querySelectorAll('img[data-src]')"))
    const served = fixThemeJs("collection.js", shipped)
    check("a store's collection.js is served with both", served.includes("if (whole && typeof document.startViewTransition === 'function') {") && served.includes("img.loading = 'eager'"))
    check("  and fetched anew (its address changes)", themeJsFixMark(shipped) !== "" && themeJsFixMark("console.log(1)") === "")
    check("  the theme's own copy is served as it is", fixThemeJs("collection.js", pkg) === pkg)
    check("  another theme's collection.js is untouched", fixThemeJs("collection.js", "animateLayout(){}") === "animateLayout(){}")
    const css = src("theme-packages/materia/base/assets/collection-page.css")
    check("grid <-> list keeps its cross-fade rules", /html\.facets-vt::view-transition-group\(\*\)/.test(css))
  }

  console.log("\nSTACKING: the filter row and the page's sections under the header")
  {
    const css = src("theme-packages/materia/base/assets/collection-page.css")
    check("the theme: the filters are one stacking context", /facets-root \{ display: block; isolation: isolate; \}/.test(css))
    check("the filter row still lifts itself over the cards beside it", /\.facets-panel--horizontal[^{]*\{[^}]*z-index:\s*30/.test(css) || css.includes("z-index: 30"))
    check("the head fix: the same for a store's own copy", COLLECTION_STACK_CSS.includes("facets-root{isolation:isolate}"))
    check("  and each Materia section of <main> without fixed parts keeps its layers", COLLECTION_STACK_CSS.includes("main>.shopify-section.s-tt:not(.has-overlay):not(.has-popup):not([data-no-contain]):not(.main-product-section){isolation:isolate}"))
    check("  never a number raised over the header, never a fixed part held under it", !/z-index/.test(COLLECTION_STACK_CSS) && !/position/.test(COLLECTION_STACK_CSS))
    check("  written as one style element", COLLECTION_FIX_HEAD === `<style data-sl-collection-stack>${COLLECTION_STACK_CSS}</style>`)
    const theme = src("lib/storelib-theme/compat/theme.ts")
    check("  beside round 74's head fix", theme.indexOf("COLLECTION_FIX_HEAD}</head>") > theme.indexOf("NAVIGATION_FIX_HEAD}</head>"))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => { console.error(e); process.exit(1) })
