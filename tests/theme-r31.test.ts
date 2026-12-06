/**
 * Materia, every template (round 31). The audit swept every template's
 * sample website in Chromium (1296 pages at 1440 and 390) and fixed the most
 * serious things it found at the root. Each check guards one of them:
 *
 *   H1        a page that opens with a form, a list of questions or a
 *             picture band had no main heading (100 of the pages): the
 *             layout gives it the page's title, read but not seen. A hero
 *             under a page heading is a second level heading.
 *   SEARCH    "Trending search" on /search named things a shop may not
 *             sell, and each led to no results: left as shipped, the links
 *             are the shop's own first products.
 *   QUICK     the quick view promised "Fast shipping" on a course or a file:
 *             a product that is not shipped promises no shipping or returns.
 *   SHIFT     Recently viewed appeared after the first paint and pushed the
 *             page (0.2 to 0.3 on /search): its place is held before it.
 *   LEGIBLE   white words on a pale picture (page heading, blog side link),
 *             the cart's country picker on a dark scheme, the small lines of
 *             pricing cards and tables.
 *   PAGE      a policy or a plain page keeps a reading width, room above
 *             the footer and inner headings smaller than its title.
 *   CONTENT   every shop has its own blog posts, signed by its own person;
 *             no bare placeholder reviews; the author book's product page
 *             keeps its side padding on a phone.
 *
 * Measured in Chromium on every template by scripts/check-theme-r31.ts.
 *
 *   npx tsx tests/theme-r31.test.ts
 */
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

import { CODE_TEMPLATES, CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared"
import { auditCart, auditSite } from "../scripts/theme-templates/fixtures"
import { SAMPLE_SHOPS } from "../scripts/theme-templates/shops"
import { importTemplate, serve } from "../scripts/theme-templates/site"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}`); if (detail !== undefined) console.log(`        ${JSON.stringify(detail).slice(0, 500)}`) }
}

const ROOT = process.cwd()
const BASE = join(ROOT, "theme-packages", "materia", "base")
const TEMPLATES = join(ROOT, "theme-packages", "materia", "templates")
const base = (rel: string) => readFileSync(join(BASE, rel), "utf8")
const json = (file: string) => JSON.parse(readFileSync(file, "utf8").replace(/^\s*\/\*[\s\S]*?\*\//, ""))
/** The four templates another lane of round 31 is still building: their content is theirs to finish. */
const NEW_IN_R31 = new Set(["plainwork", "takeone", "vslhigh", "linkbio"])
const folders = readdirSync(TEMPLATES, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
const settled = folders.filter((f) => !NEW_IN_R31.has(f))
const SHARED_POSTS = ["How we pack every order", "Three questions we get every week", "What changed this season"]

async function main() {
  console.log("\n1. Every page has one main heading\n")
  {
    const layout = base("layout/theme.liquid")
    check("the layout gives a page without an h1 its title, out of sight", /\{%- unless content_for_layout contains '<h1' -%\}\s*<h1 class="visually-hidden" data-page-title>\{\{ page_title \| escape \}\}<\/h1>\s*\{%- endunless -%\}\s*\{\{ content_for_layout \}\}/.test(layout))
    const logo = base("snippets/logo.liquid")
    check("the logo is not a second h1 on the home page", !/<h1|<\/h1>/.test(logo) && logo.includes('class="logo-img no-underline inline-flex align-center h1 my-0"'))
    const hero = base("snippets/hero-image-one-block.liquid")
    check("a hero under another section is a second level heading", (hero.match(/request\.page_type == 'index' or section\.index > 1 -%\}h2\{%- else -%\}h1/g) ?? []).length === 2 && !/request\.page_type == 'index' -%\}h2/.test(hero))
  }

  console.log("\n2. Trending searches find something\n")
  {
    const search = base("sections/main-search.liquid")
    check("the shipped line becomes the shop's own first products", search.includes("if section_st.popular_searches == 'New arrivals, Best sellers, Gift card'") && search.includes("for ms_p in collections.all.products limit: 8") && search.includes("assign ms_popular = ms_popular_own | split: ','"))
    check("a line the creator typed is used as typed", search.indexOf("assign ms_popular = section_st.popular_searches | split: ','") < search.indexOf("if section_st.popular_searches == 'New arrivals"))
  }

  console.log("\n3. The quick view promises what the product gives\n")
  {
    const qv = base("sections/product-quickview.liquid")
    check("delivery and returns lines are left off a product that is not shipped", /if qv_b_icon == 'truck' or qv_b_icon == 'return'\s+unless product\.selected_or_first_available_variant\.requires_shipping\s+assign qv_b_text = blank\s+endunless\s+endif/.test(qv))
  }

  console.log("\n4. Recently viewed holds its place\n")
  {
    const rv = base("sections/recently-viewed.liquid")
    const at = rv.indexOf("{%- if rv_state == 'wait' -%}\n{%- comment -%}\n  Storelib (round 31)")
    check("an inline script right after the row reads the visitor's list before the first paint", at > 0 && rv.slice(at).includes("document.currentScript.previousElementSibling") && rv.slice(at).includes("materia__recently-viewed-products") && rv.slice(at).includes("root.hidden = false"))
    check("  it draws the same empty cards the deferred script draws", rv.slice(at).includes("li.className = 'r7rv__item r7rv__ghost'") && base("assets/r7-products-runtime.js").includes("li.className = 'r7rv__item r7rv__ghost'"))
    check("  it reads the same list, by the same key and the same id rule", base("assets/r7-products-runtime.js").includes("const KEY = 'materia__recently-viewed-products'") && rv.slice(at).includes("/^[A-Za-z0-9_-]{1,64}$/"))
    check("  off a product page with no related row above, the row is not held back", rv.slice(at).includes("if (!current && !document.querySelector('product-recommendations,[data-section-type=\"related-products\"],.sec__related-product,[data-section-type*=\"recommendation\"]')) document.documentElement.classList.remove('sl-rows-hold');") && readFileSync(join(ROOT, "lib/storelib-theme/compat/shop-rows.ts"), "utf8").includes('root.classList.add("sl-rows-hold")'))
  }

  console.log("\n5. Words read on their ground\n")
  {
    const guard = base("assets/layout-guard.css")
    for (const file of ["assets/base.css", "assets/base-static.css"]) {
      const css = base(file)
      check(`${file}: white words on a page heading's picture darken it to 54% or more`, css.includes(".sec__page-heading.ph-on-image--light .overlay-bg::after { opacity: max(var(--overlay-opacity, 0%), 54%) !important; }"))
      check(`${file}: the blog's side picture link shades its words`, /\.mb-promo \.mb-promo__body \{ padding-top: 72px !important; background: linear-gradient\(to top, rgba\(0, 0, 0, \.58\) 0/.test(css))
      check(`${file}: a picker in a grey panel takes the scheme's ground`, css.includes(".grey-bg .mcp .mcp-trigger { background: var(--color-background, #ffffff);"))
      check(`${file}: pricing cards' and tables' small lines at 86% or more of the text colour`, css.includes(".pcards.pcards :is(.pcard__note, .pcard__compare, .pcards__eyebrow, .pcards__foot, .pcard__desc, .pcard__features li[data-off]) { color: rgba(var(--color-text-rgb), .86); }") && css.includes(".ptab.ptab :is(.ptab__note, .ptab__label-note) { color: rgba(var(--color-text-rgb), .88); }"))
    }
    check("the rules live in a source of the bundle", guard.includes("Round 31."))
    check("the cart page's pickers take the ground of the fields beside them", /\.template-cart \.main-cart \.cart-info cart-estimate \.mcp \.mcp-trigger \{\s*background: var\(--color-background, #ffffff\); color: var\(--color-text, #111111\);/.test(base("assets/cart-page.css")))
    check("small print in a template's own sections: Hookline's footer line, Pixel Post's and Lowres Club's struck prices", base("sections/vsl-footer.liquid").includes("color: rgba(255,255,255,.62); }") && !base("sections/xpshop-shop.liquid").includes("#8a94a6") && !base("sections/retro-shop.liquid").includes("s { color: #808080"))
  }

  console.log("\n6. A policy or a plain page reads as a page\n")
  {
    const css = base("assets/base.css")
    check("inner headings step down from the title", css.includes(".page-default .rte h2 { font-size: 26px;") && css.includes(".page-default .rte h3 { font-size: 20px;"))
    const lacking: string[] = []
    for (const folder of settled) {
      const file = join(TEMPLATES, folder, "templates", "page.json")
      const page = json(existsSync(file) ? file : join(BASE, "templates", "page.json"))
      const main = Object.values(page.sections as Record<string, { type: string; settings?: Record<string, unknown> }>).find((s) => s.type === "page-default")
      const s = main?.settings ?? {}
      if (!main || !(Number(s.text_width) > 0 && Number(s.text_width) <= 800) || !(Number(s.padding_top) >= 24) || !(Number(s.padding_bottom) >= 28)) lacking.push(folder)
    }
    check(`${settled.length} templates: the plain page has a reading width and room above and below`, lacking.length === 0, lacking)
  }

  console.log("\n7. Each shop's own content\n")
  {
    const existing = CODE_TEMPLATES.filter((t) => !NEW_IN_R31.has(t.template))
    const shared = existing.filter((t) => { const posts = SAMPLE_SHOPS[t.template]?.posts ?? []; return posts.length < 3 || posts.some((p) => SHARED_POSTS.includes(p.title)) }).map((t) => t.template)
    check(`${existing.length} templates: three posts of the shop's own (no packing notes on a shop of files)`, shared.length === 0, shared)
    const noPicture = existing.flatMap((t) => (SAMPLE_SHOPS[t.template]?.posts ?? []).filter((p) => !existsSync(join(ROOT, "scripts", "theme-templates", "products", t.template, p.image)) && !existsSync(join(TEMPLATES, t.template, "assets", p.image))).map((p) => `${t.template}/${p.image}`))
    check("  every post's picture is a file of its template", noPicture.length === 0, noPicture.slice(0, 6))
    const people = ["authorbook", "challenge", "course2", "courselanding", "digistudio", "lutshop", "notionsite", "renaissance", "vslfunnel", "workspace", "coach", "coachpro", "creator", "creatorpro", "trainer", "vsl"]
    check("a shop about one person signs its posts with that person", people.every((t) => (SAMPLE_SHOPS[t]?.author ?? "").trim().split(" ").length >= 2), people.filter((t) => !SAMPLE_SHOPS[t]?.author))
    const fixtures = readFileSync(join(ROOT, "scripts", "theme-templates", "fixtures.ts"), "utf8")
    check("  the sample blog takes the shop's author", fixtures.includes("SAMPLE_SHOPS[template]?.author") && fixtures.includes('name: writer ?? "Sam Rivera"'))
    const bare: string[] = []
    for (const folder of settled) for (const f of readdirSync(join(TEMPLATES, folder, "templates")).filter((f) => f.endsWith(".json"))) {
      if (/Write what this customer said about your product|"Client name"/.test(readFileSync(join(TEMPLATES, folder, "templates", f), "utf8"))) bare.push(`${folder}/${f}`)
    }
    check("no review card is a bare placeholder", bare.length === 0, bare)
    const tight: string[] = []
    for (const folder of settled) {
      const file = join(TEMPLATES, folder, "templates", "product.json")
      if (!existsSync(file)) continue
      for (const [id, s] of Object.entries(json(file).sections as Record<string, { type: string; settings?: Record<string, unknown> }>)) {
        const st = s.settings ?? {}
        if (/^main-product/.test(s.type) && st.enable_custom_padding === true && (Number(st.padding_left_mobile ?? 0) < 12 || Number(st.padding_right_mobile ?? 0) < 12)) tight.push(`${folder}/${id}`)
      }
    }
    check("a product page with its own padding keeps 12px or more at the sides on a phone", tight.length === 0, tight)
  }

  console.log("\n8. Drawn: a shop of files, from the files as they are\n")
  {
    const template = "course2"
    const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${template}`)
    const built = auditSite(imported, template, false, { own: true })
    const { base: at, server } = await serve(built, join("scripts", "theme-templates", "products", template), { cart: auditCart(built) })
    try {
      const text = async (path: string) => (await fetch(at + path)).text()
      const h1 = async (path: string) => ((await text(path)).match(/<h1[\s>]/g) ?? []).length
      const counts: Record<string, number> = {}
      for (const path of ["/", "/pages/contact", "/pages/faqs", "/pages/about", "/blogs/news", "/cart", "/search", "/collections/all", `/products/${built.site.products[0].settings.slug}`]) counts[path] = await h1(path)
      check("every page has exactly one h1", Object.values(counts).every((n) => n === 1), counts)
      const search = await text("/search")
      const chips = [...search.matchAll(/class="ms-chip" href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"))
      const empty: string[] = []
      for (const href of chips) if (!/class="[^"]*product-item/.test(await text(href))) empty.push(href)
      check(`${chips.length} trending links, each finds a product`, chips.length >= 1 && chips.length <= 4 && empty.length === 0, { chips, empty })
      check("  none is the shipped line", !/Best\+sellers|Gift\+card|New\+arrivals/.test(chips.join(" ")))
      const digital = built.site.products.find((p) => SAMPLE_SHOPS[template].products.find((s) => s.title === p.settings.title)?.kind === "digital")!
      const quick = await text(`/products/${digital.settings.slug}?section_id=product-quickview`)
      const promised = [...quick.matchAll(/<li class="qv__benefit">[\s\S]*?<span>([^<]*)<\/span>/g)].map((m) => m[1])
      check("the quick view of a course promises no shipping or returns, and keeps the rest", promised.length >= 1 && !promised.some((b) => /shipping|returns/i.test(b)), promised)
      const blog = await text("/blogs/news")
      check("the blog is signed by the shop's person", blog.includes(SAMPLE_SHOPS[template].author!) && !blog.includes("Sam Rivera"))
    } finally {
      server.close()
    }
  }
  {
    /* A shop of things that are shipped keeps its delivery line. */
    const template = "merch"
    const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${template}`)
    const built = auditSite(imported, template, false, { own: true })
    const { base: at, server } = await serve(built, join("scripts", "theme-templates", "products", template), { cart: auditCart(built) })
    try {
      const quick = await (await fetch(`${at}/products/${built.site.products[0].settings.slug}?section_id=product-quickview`)).text()
      const promised = [...quick.matchAll(/<li class="qv__benefit">[\s\S]*?<span>([^<]*)<\/span>/g)].map((m) => m[1])
      check("the quick view of a shipped product keeps its shipping line", promised.some((b) => /shipping/i.test(b)), promised)
      const search = await (await fetch(`${at}/search`)).text()
      check("a search page with a Recently viewed row carries its first paint script", !search.includes('data-r7k-root="recently-viewed" data-r7k-section') || search.includes("document.currentScript.previousElementSibling"))
    } finally {
      server.close()
    }
  }

  check("the Chromium measurement exists", existsSync(join(ROOT, "scripts", "check-theme-r31.ts")))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}
main()
