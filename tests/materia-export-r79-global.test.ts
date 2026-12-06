/**
 * Round 79, worker e1: the owner's new Materia export, its layout, config,
 * locales, snippets and shared assets, in theme-packages/materia/base.
 *
 * Each changed file was merged three ways (base: the previous export,
 * /home/user/materia-new2; theirs: the new one, /home/user/materia-new3;
 * ours: Storelib's copy), so this pins both halves:
 *
 *  1. The owner's change is here: every line the new export added to a file
 *     of this lane, and every new file of this lane, except the few listed
 *     with a reason (KEPT_OURS, REWORDED).
 *  2. Storelib's adaptations survived the merge: the contact script's block
 *     scope, the header designs, the hero's round 26 rules, the vertical
 *     benefits block, the platform's name out of prose, the product card's
 *     Free, the pib-one branch in the blocks and in the new pib-b snippets.
 *  3. The files the owner removed that Storelib sections still render are
 *     kept.
 *  4. The engine draws merch, clothing and default (home, a product, a
 *     collection, the cart) live and in the canvas without a Liquid error.
 *
 * The exports are read only when they are on the machine (they are not in
 * the repository); the pins on our own files hold everywhere.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { runInNewContext, createContext } from "node:vm"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { buildPibOne, inlineBranch, pibBranches, snippetBranch } from "../scripts/build-materia-pib-one.mjs"
import { answer } from "@/lib/storelib-theme/compat/site"
import { Ctx, renderString } from "@/lib/storelib-theme/compat/runtime"
import { compatFilter } from "@/lib/storelib-theme/compat/filters"
import { productObject } from "@/lib/storelib-theme/compat/objects"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const M = join(process.cwd(), "theme-packages/materia/base")
const BEFORE = "/home/user/materia-new2"
const EXPORT = "/home/user/materia-new3"
const ours = (p: string) => readFileSync(join(M, p), "utf8")
const theirs = (p: string) => readFileSync(join(EXPORT, p), "utf8")
const before = (p: string) => readFileSync(join(BEFORE, p), "utf8")
const haveExport = existsSync(join(EXPORT, "layout/theme.liquid")) && existsSync(join(BEFORE, "layout/theme.liquid"))

/** This lane: layout, config, locales, snippets, and the assets more than one section (or a snippet, or the layout) loads. */
const LANE_ASSETS = [
  "base.css", "cart-drawer.css", "cart-page.css", "cart.js", "compare.js", "contact.js", "global.js", "header-layout.css",
  "header-menu-fit.js", "header-section.css", "hero-product-three.css", "live-countdown.js", "main-product.js", "materia-blocks.js",
  "materia-sections.css", "navigation.css", "pib-pro.css", "pib-pro.js", "product-offers.css", "product-offers.js",
  "product-page-ui.css", "product-page-ui.js", "review-card.css", "scroll-ribbons.js", "theme.css", "theme.js", "variant-selector-pro.css",
  "compact-select.css", "delivery-timeline.js", "hero-extras.css", "hero-extras.js", "placeholders.css", "pricing-cards.js",
  "product-extra-blocks.css", "store-logo.js",
]
/* Changed on purpose (round 83): the owner's next export (tests/materia-export-r83-global.test.ts, its fixture) took out or rewrote some of the lines this one added. A line that export removed is not looked for here. */
const r83 = JSON.parse(readFileSync(join(process.cwd(), "tests/fixtures/materia-export-r83-global.json"), "utf8")) as { removed: Record<string, string[]> }
const takenOutSince = (f: string, line: string) => (r83.removed[f] ?? []).includes(line)
const inLane = (p: string) => /^(layout|config|locales|snippets)\//.test(p) || (p.startsWith("assets/") && LANE_ASSETS.includes(p.slice(7)))

/** Lines the owner added that are here as Storelib had them, and why. */
const KEPT_OURS: { file: string; line: string; why: string }[] = [
  { file: "assets/contact.js", line: "var ProductAddons = window.ProductAddons || class ProductAddons extends PopupBase {", why: "round 70's block scope: a top level var beside main-product.js's top level class is a SyntaxError on a product page with a contact section" },
  { file: "assets/live-countdown.js", line: "v('bg', 'var(--color-background)'); v('wrap-bg', 'transparent'); v('box-bg', 'transparent');", why: "stores' saved section and container colours keep applying" },
  { file: "assets/live-countdown.js", line: "for (const k of ['l1', 'l2', 'l3']) v(k, pick(o, s.timer_color, 'var(--color-text)'));", why: "stores' saved label colour (hours_text_color) keeps applying" },
  { file: "assets/live-countdown.js", line: "v('img-bg', 'transparent'); v('img-fit', str(s.section_background_size, 'cover')); v('bright', num(s.background_image_brightness, 100) + '%');", why: "stores' saved image background colour keeps applying" },
]
/** Lines the owner added that are here reworded. */
const REWORDED: { file: string; line: string; now: string; why: string }[] = [
  { file: "snippets/proof-badge.liquid", line: "Social proof badge: one soft pill with a check and a short line (\"Loved by 25,000+ happy customers\").", now: "Social proof badge: one soft pill with a check and a short line (\"Loved by our customers\").", why: "no invented counts in defaults" },
  { file: "snippets/proof-badge.liquid", line: "assign pb_text = s.text | default: 'Loved by 25,000+ happy customers'", now: "assign pb_text = s.text | default: 'Loved by our customers'", why: "no invented counts in defaults" },
  { file: "assets/placeholders.css", line: "and the sections that print Shopify's placeholder drawings themselves) gets a soft pastel", now: "and the sections that print the platform's placeholder drawings themselves) gets a soft pastel", why: "no platform name in prose" },
  { file: "assets/theme.js", line: "// merchant meets: Shopify's date_time (\"2030-11-21T23:59:00+00:00\"),", now: "// merchant meets: the platform's date_time (\"2030-11-21T23:59:00+00:00\"),", why: "no platform name in prose" },
  { file: "snippets/main-product-body.liquid", line: "Shopify fields (product rating and rating count), only when the product has at least one review.", now: "platform fields (product rating and rating count), only when the product has at least one review.", why: "no platform name in prose" },
  { file: "snippets/offer-image-url.liquid", line: "Prints a sized URL for an offer image from any image-like value. A Shopify image or media", now: "Prints a sized URL for an offer image from any image-like value. An image or media", why: "no platform name in prose" },
  { file: "snippets/cart-drawer-addons.liquid", line: "Live: cart-drawer.js asks Shopify for the real rates (the address from the shipping estimate, the", now: "Live: cart-drawer.js asks the platform for the real rates (the address from the shipping estimate, the", why: "no platform name in prose (as before)" },
]
/** Files the owner removed that Storelib's sections still render, with who renders them. */
const KEPT_REMOVED: { file: string; by: string; needle: string }[] = [
  { file: "snippets/hero-product-three-initial-style.liquid", by: "sections/hero-product3.liquid", needle: "hero-product-three-initial-style" },
  { file: "snippets/r7-connect-network.liquid", by: "sections/social-follow-cta.liquid", needle: "r7-connect-network" },
  { file: "assets/r7-connect-runtime.js", by: "sections/social-follow-cta.liquid", needle: "r7-connect-runtime.js" },
]

const walk = (root: string, rel = ""): string[] =>
  readdirSync(join(root, rel), { withFileTypes: true }).flatMap((d) => {
    const p = rel ? `${rel}/${d.name}` : d.name
    return d.isDirectory() ? walk(root, p) : [p]
  })

;(async () => {
  console.log("\n1. The owner's changes in this lane are here\n")
  if (!haveExport) console.log("  (the exports are not on this machine: skipped)")
  else {
    const all = walk(EXPORT)
    const changed = all.filter((p) => inLane(p) && existsSync(join(BEFORE, p)) && before(p) !== theirs(p))
    const added = all.filter((p) => inLane(p) && !existsSync(join(BEFORE, p)))
    check("the export changed nothing in layout/ and config/ (settings_schema and settings_data stay as they are)", walk(EXPORT, "layout").concat(walk(EXPORT, "config")).every((p) => existsSync(join(BEFORE, p)) && before(p) === theirs(p)))
    check("this lane's changed files are found", changed.length > 60, changed.length)
    for (const f of changed) {
      const was = new Set(before(f).split("\n").map((l) => l.trim()))
      const here = new Set(ours(f).split("\n").map((l) => l.trim()))
      const lacking = theirs(f).split("\n").map((l) => l.trim()).filter((l) => l && !was.has(l) && !here.has(l) && !takenOutSince(f, l)
        && !KEPT_OURS.some((k) => k.file === f && k.line === l) && !REWORDED.some((r) => r.file === f && r.line.trim() === l))
      check(`${f}: every line the owner added is here`, lacking.length === 0, lacking.slice(0, 3))
    }
    const pibB = added.filter((f) => /^snippets\/pib-b-/.test(f))
    check("the export's pib-b snippets are all here", pibB.length >= 70 && pibB.every((f) => existsSync(join(M, f))), pibB.length)
    for (const f of added.filter((f) => !pibB.includes(f))) {
      const reworded = REWORDED.filter((r) => r.file === f)
      let text = theirs(f)
      for (const r of reworded) text = text.replace(r.line, () => r.now)
      check(`${f}: new, here as exported${reworded.length ? " (reworded where noted)" : ""}`, existsSync(join(M, f)) && ours(f) === text)
    }
    for (const k of KEPT_OURS) check(`kept ours, ${k.file}: ${k.why}`, theirs(k.file).includes(k.line) && !ours(k.file).includes(k.line))
    for (const r of REWORDED) check(`reworded, ${r.file}: ${r.why}`, theirs(r.file).includes(r.line) && !ours(r.file).includes(r.line) && ours(r.file).includes(r.now))
    /* Lines the owner took out are out here too (the ones Storelib had not changed). */
    const gone: [string, string][] = [
      ["assets/theme.css", ".product-item__inner.card-shadow,"],
      ["assets/pib-pro.js", "// Open from the tapped circle: the stage starts at the circle's box and grows into place."],
      ["assets/theme.js", "if (entry.intersectionRatio === 1) {"],
      ["assets/scroll-ribbons.js", "while (a.scrollWidth < need && guard < 12) { html += base; a.innerHTML = html; guard++; }"],
      ["assets/materia-sections.css", ".ms-contact__item { display: flex; align-items: center; gap: 10px; min-width: 0; color: inherit; text-decoration: none; }"],
      ["snippets/meta-tags.liquid", "<meta property=\"og:image\" content=\"http:{{ og_image | image_url }}\">"],
    ]
    for (const [f, line] of gone) check(`${f}: a line the owner took out is out`, before(f).includes(line) && !theirs(f).includes(line) && !ours(f).includes(line))
  }

  console.log("\n2. Storelib's adaptations survived the merge\n")
  {
    /* contact.js and main-product.js on one page, in either order. */
    const contact = ours("assets/contact.js")
    const stubs = "class PopupBase {}; var window = this; var customElements = { m: {}, get(n) { return this.m[n] }, define(n, c) { if (this.m[n]) throw new Error('twice ' + n); this.m[n] = c } };"
    const run = (scripts: string[]) => { const ctx = createContext({}); try { for (const s of scripts) runInNewContext(s, ctx); return "ok" } catch (e) { return String(e) } }
    const mainLine = "class ProductAddons extends PopupBase {}; if (!customElements.get('product-addons')) customElements.define('product-addons', ProductAddons);"
    check("contact.js keeps its block scope (round 70)", /^\{\nclass ProductAddons extends PopupBase \{/m.test(contact) && !/^var ProductAddons/m.test(contact))
    check("  main-product.js first, then contact.js: no error", run([stubs, mainLine, contact]) === "ok", run([stubs, mainLine, contact]))
    check("  contact.js first, then main-product.js: no error", run([stubs, contact, mainLine]) === "ok", run([stubs, contact, mainLine]))
    if (haveExport) check("  (the export's own contact.js would throw beside main-product.js)", /SyntaxError/.test(run([stubs, mainLine, theirs("assets/contact.js")])))
    const cart = ours("assets/cart.js")
    check("cart.js and compare.js can run twice (the export's guarded classes and defines)", /^var CartItems = window\.CartItems \|\| class CartItems/m.test(cart) && /if \(!customElements\.get\("cart-items"\)\)/.test(cart) && /^var CompareRemove = window\.CompareRemove/m.test(ours("assets/compare.js")))

    const header = ours("assets/header-layout.css")
    check("header-layout.css: Storelib's header designs (round 70) and search bar (round 71) are still there", header.includes("Header design (round 70)") && header.includes("Header > Search style > Search bar (round 71)"))
    check("  the export's solid bar leaves glass and pill headers alone", header.includes("> header.header:not(.transparent):not(.transparent-mobile):not(.glass-enabled):not(.is-pill) {"))
    check("  the export's categories pictures, header button row and secondary menu in More", header.includes(".categories-list-menu-mobile .cm-pic {") && header.includes("hs-cta--m-in_row") && header.includes("header.header.hs-sec-in-more .hs-secondary"))
    check("header-menu-fit.js moves the secondary menu into More", ours("assets/header-menu-fit.js").includes("hs-sec-in-more"))

    const hp3 = ours("assets/hero-product-three.css")
    const hp3block = ours("snippets/hero-product-three-block.liquid")
    check("hero-product-three.css: round 26's rules and the heading's type from the export", hp3.includes("Round 26: a bullet with no background") && hp3.includes(".hp3 .hp3__heading.hp3__type{font-family:var(--hp3-font"))
    check("  the hero heading is an h2 with no important style attribute", /\{% when 'heading' %\}[^\n]*<h2 class="hp3__heading hp3__type" data-field="heading_text" data-rich>/.test(hp3block) && !/hp3__heading[^\n]*style="font-family/.test(hp3block))

    const pib = ours("snippets/product-info-blocks.liquid")
    check("product-info-blocks keeps vertical_benefits (installed stores use it), with Storelib's transparent colour check", pib.includes("{%- when 'vertical_benefits' -%}") && pib.includes("bs.vb_bg.alpha != 0"))
    check("  and draws the export's benefit_bullets, proof_badge and delivery_timeline", ["{%- when 'benefit_bullets' -%}", "{%- when 'proof_badge' -%}", "{%- when 'delivery_timeline' -%}"].every((w) => pib.includes(w)))
    check("pib-one is generated from our product-info-blocks", ours("snippets/pib-one.liquid") === buildPibOne(pib))
    const branches = pibBranches(ours("snippets/pib-one.liquid"))
    const pibB = readdirSync(join(M, "snippets")).filter((f) => /^pib-b-.+\.liquid$/.test(f))
    const stale = pibB.filter((f) => { const t = ours(`snippets/${f}`); return snippetBranch(t, f.slice(6, -7), branches) !== t })
    check("every pib-b snippet carries our pib-one branch (uuid ids, price floor, description once...)", pibB.length >= 70 && stale.length === 0, stale)
    check("  pib-one has the branches the pib-b snippets and blocks switch on, vertical_benefits kept", branches.has("vertical_benefits") && branches.has("benefit_bullets") && branches.has("proof_badge") && branches.has("delivery_timeline"))
    const blockFiles = readdirSync(join(M, "blocks")).filter((f) => f.endsWith(".liquid"))
    const staleBlocks = blockFiles.filter((f) => { const t = ours(`blocks/${f}`); return inlineBranch(t, f.slice(0, -7), branches) !== t })
    check("every block that inlines a branch inlines pib-one's (round 75 x2)", blockFiles.length > 60 && staleBlocks.length === 0, staleBlocks)

    check("cart-drawer-addons: the export's free shipping row and accent, the platform's name out of the comment", /* Changed on purpose (round 83): the amount is read through typed-amount now. */ ours("snippets/cart-drawer-addons.liquid").includes("assign eta_bar_min = eta_typed | times: 100 | default: 0") && ours("snippets/cart-drawer-addons.liquid").includes("asks the platform for the real rates"))
    const settingsSnippet = ours("snippets/materia-settings.liquid")
    check("materia-settings links placeholders.css and compact-select.css, and both files are here", settingsSnippet.includes("{{ 'placeholders.css' | asset_url | stylesheet_tag }}") && settingsSnippet.includes("{{ 'compact-select.css' | asset_url | stylesheet_tag }}") && existsSync(join(M, "assets/placeholders.css")) && existsSync(join(M, "assets/compact-select.css")))
    check("no new file of this lane names the platform in prose", ["assets/placeholders.css", "assets/compact-select.css", "snippets/store-logo.liquid", "snippets/panel-ink.liquid"].every((f) => !/Shopify(?!_| ?:|\.)/.test(ours(f).replace(/shopify[\w:-]*/g, ""))))

    /* The product card's price: the product's lowest, From when variants differ, Free for a free product. */
    const priceSrc = ours("snippets/price.liquid")
    check("price.liquid keeps round 63's Free", priceSrc.includes("if price == 0 and product.pay_what_you_want != true"))
    const words = JSON.parse(ours("locales/en.default.json").replace(/\/\*[\s\S]*?\*\//g, "")) as Record<string, unknown>
    const lookup = (key: string) => key.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : null), words)
    const env = { snippet: () => null, filter: compatFilter } as never
    const draw = (settings: Record<string, unknown>, scope = "item") => {
      const product = productObject({ id: "p1", settings: { title: "Tee", slug: "tee", kind: "physical", available: true, image: "https://img.test/a.png", ...settings } })
      const ctx = new Ctx({ settings: {} }, env, { scope: { product, scope }, registers: { compat: { moneyFormat: "£{{amount}}", translate: lookup } } })
      return renderString(priceSrc, ctx).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
    }
    const sized = { price: "£25.00", options: [{ name: "Size", values: ["L", "S"] }], variants: [{ id: "v1", name: "L", option1: "L", price: "£30.00" }, { id: "v2", name: "S", option1: "S", price: "£20.00" }] }
    const card = draw(sized)
    check("a card with variants of two prices: From and the lowest", /From £20\.00/.test(card) && !/£30\.00|£25\.00/.test(card), card)
    const page = draw(sized, "detail")
    check("  the product page: the chosen variant's price, no From", /£30\.00/.test(page) && !/From/.test(page), page)
    const one = draw({ price: "£12.00" })
    check("  one price: no From", /£12\.00/.test(one) && !/From/.test(one), one)
    check("  a free product still says Free", /\bFree\b/.test(draw({ price: "£0.00" })), draw({ price: "£0.00" }))

    check("meta tags: og:image over https and og:price:amount as a plain number", ours("snippets/meta-tags.liquid").includes("content=\"https:{{ og_image | image_url }}\"") && ours("snippets/meta-tags.liquid").includes("product.price | divided_by: 100.0"))
    check("the search result count is plural in English", typeof (lookup("general.pagination.result") as Record<string, string>)?.other === "string")
  }

  console.log("\n3. Files the owner removed that Storelib still renders are kept\n")
  for (const k of KEPT_REMOVED) {
    const removed = haveExport ? existsSync(join(BEFORE, k.file)) && !existsSync(join(EXPORT, k.file)) : true
    check(`${k.file}: kept, ${k.by} renders it`, removed && existsSync(join(M, k.file)) && ours(k.by).includes(k.needle))
  }

  console.log("\n4. Drawn by the engine\n")
  for (const template of ["merch", "clothing", "default"]) {
    const imp = await importTemplate(`materia/${template}`)
    const built = auditSite(imp, template, false)
    const product = (built.site.products[0] as unknown as { settings: { slug: string } }).settings.slug
    for (const [name, path] of [["home", "/"], ["a product", `/products/${product}`], ["a collection", "/collections/all"], ["the cart", "/cart"]] as const) {
      for (const design of [false, true]) {
        built.site.designMode = design
        const out = await answer(built.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })
        const html = String(out.body)
        const ok = out.status === 200 && !/Liquid error/.test(html) && /<main id="MainContent"/.test(html) && /<\/html>\s*$/.test(html)
        check(`${template}, ${design ? "in the canvas" : "live"}: ${name} draws whole, no Liquid error`, ok, { status: out.status, error: html.match(/Liquid error[^<]{0,160}/)?.[0], length: html.length })
        if (!design && path === "/") check(`${template}, live home: placeholders.css and compact-select.css are linked`, /placeholders\.css/.test(html) && /compact-select\.css/.test(html))
      }
    }
    built.site.designMode = false
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
