/**
 * Round 83, worker e1: the owner's next Materia export, its assets, layout,
 * config, locales, snippets and sections/main-cart-items.liquid, in
 * theme-packages/materia/base. The cart drawer is the headline.
 *
 * Each changed file was merged three ways (base: round 79's export; theirs:
 * the new one; ours: Storelib's copy). The exports are not in the repository,
 * so what the new one changed is recorded in
 * tests/fixtures/materia-export-r83-global.json: each changed or new file's
 * hash as exported, and the lines it added and took out. This pins:
 *
 *  1. The owner's change is here: a file is the export's by its hash, or
 *     carries every line the export added, except the few listed with a
 *     reason (KEPT_OURS, REWORDED, LEFT_OUT, GENERATED).
 *  2. Storelib's adaptations survived the merge.
 *  3. What is new in the export draws in Storelib: typed amounts, a product
 *     with no selling plans, a variant with no quantity rule.
 *  4. The engine draws merch, clothing and default (home, a product, a
 *     collection, the cart) live and in the canvas without a Liquid error,
 *     with the new scripts linked and the drawer's tools row out of its
 *     scroll area.
 *
 * The drawer itself is driven in a browser by scripts/check-cart-drawer-r83.mjs.
 * With MATERIA_R83_EXPORT and MATERIA_R83_PREV set to the unpacked exports,
 * the fixture is checked against them too.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { createHash } from "node:crypto"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditCart, auditSite } from "../scripts/theme-templates/fixtures"
import { buildPibOne } from "../scripts/build-materia-pib-one.mjs"
import { answer } from "@/lib/storelib-theme/compat/site"
import { Ctx, renderString } from "@/lib/storelib-theme/compat/runtime"
import { compatFilter } from "@/lib/storelib-theme/compat/filters"
import { parseCompat } from "@/lib/storelib-theme/compat/parser"
import { productObject } from "@/lib/storelib-theme/compat/objects"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const M = join(process.cwd(), "theme-packages/materia/base")
const ours = (p: string) => readFileSync(join(M, p), "utf8")
const sha = (t: string | Buffer) => createHash("sha256").update(t).digest("hex")
const fixture = JSON.parse(readFileSync(join(process.cwd(), "tests/fixtures/materia-export-r83-global.json"), "utf8")) as {
  files: Record<string, string>; new: string[]; deleted: string[]; added: Record<string, string[]>; removed: Record<string, string[]>
}

/** Files of the export that are not held to it line by line, and why. */
const LEFT_OUT: Record<string, string> = {
  "config/settings_data.json": "the export only switches its unused enable_demo_images on; Storelib's values keep show_demo_pictures (round 61)",
  "sections/header-group.json": "the owner's own store's header; each Storelib template has its own",
}
const GENERATED: Record<string, string> = {
  "assets/base.css": "the bundle scripts/build-materia-base-css.mjs builds from the source stylesheets (comments out); the sources carry the change",
  "snippets/pib-one.liquid": "built from snippets/product-info-blocks.liquid by scripts/build-materia-pib-one.mjs",
}
/** Lines the owner added that are here as Storelib had them, and why. */
const KEPT_OURS: { file: string; line: string; why: string }[] = [
  ...[
    "{%- comment %}Scroll travel needed before the bar slides: a few pixels down hide it, a",
    "clear move up brings it back. Trackpad and momentum jitter (small back-and-forth",
    "moves) no longer make it bob in and out.{% endcomment %}",
    "const HIDE_DELTA = 8, SHOW_DELTA = 18;",
    "if (s.reveal || s.travel <= -SHOW_DELTA) s.hidden = false;",
    "else if (!s.hidden && s.travel >= HIDE_DELTA && y > s.pass && !held()) s.hidden = true;",
  ].map((line) => ({ file: "snippets/header-sticky-controller.liquid", line, why: "Storelib's controller (rounds 70 to 82) decides from the turn of the scroll; it takes the export's travel, 8px down and 18px up, in its own lines" })),
  ...[
    "{%- comment %}Rubber-band overscroll (iPhone, Mac trackpads) reports a position past the",
    "top or the bottom of the page and then springs back: read as a scroll up, the bar",
    "popped in at the end of every page. Clamp to the real range.{% endcomment %}",
    "const maxY = Math.max(0, document.documentElement.scrollHeight - innerHeight);",
    "const y = measured ? Math.min(Math.max(0, scrollY), maxY) : 0;",
  ].map((line) => ({ file: "snippets/header-sticky-controller.liquid", line, why: "Storelib's controller already clamps the scroll to the page (maxScroll), without reading the page's height on every scroll" })),
  { file: "snippets/speed-optimization.liquid", line: "<script>(function(){try{if(!('PageRevealEvent' in window)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;var r=document.referrer;if(!r||new URL(r).origin!==location.origin)return;var l=document.createElement('link');l.rel='expect';l.href='#mt-page-ready';l.setAttribute('blocking','render');document.head.appendChild(l)}catch(e){}})();</script>", why: "the platform's own render blocker already holds the arriving page, with a time limit and off in an app's web view and on a slow phone (lib/website-builder/live-navigation.ts); a second one without a limit would undo that" },
  { file: "snippets/media-gallery.liquid", line: "style=\"{%- if desktop_layout == 'grid_1_column' or mg_single -%}--col-number: 1.2;--col-desktop: 1;--col-tablet: 1;--col-gap: 10px;{%- else -%}--col-number: 1.2;--col-tablet: 2;--col-desktop: 2;--col-gap: 10px;{%- endif -%}\"", why: "the same line with the export's mg_single and Storelib's slides per view (mg_per_view)" },
]
/** Lines the owner added that are here reworded. */
const REWORDED: { file: string; line: string; now: string; why: string }[] = [
  { file: "assets/account-form-guard.js", line: "button shows it is busy. Without this a double tap on a slow connection sent two sign-ins (Shopify", now: "button shows it is busy. Without this a double tap on a slow connection sent two sign-ins (the platform", why: "no platform name in prose" },
  { file: "snippets/image-srcset.liquid", line: "Prints srcset and sizes attributes for a Shopify image, so phones download a small file and", now: "Prints srcset and sizes attributes for a platform image, so phones download a small file and", why: "no platform name in prose" },
]
/** Long one-line files where Storelib's own text sits in the line the owner changed: the owner's piece is looked for instead. */
const PIECES: Record<string, string[]> = {
  "snippets/marketing-block.liquid": ["<div class=\"mk-referral\" data-stars=\"{{ b.referral_stars_position | default: 'above' }}\">", "{% unless b.show_arrow == true %} hidden{% endunless %}"],
}

;(async () => {
  console.log("\n1. The owner's changes in this lane are here\n")
  {
    const all = Object.keys(fixture.files)
    check("the fixture holds the export's changed and new files of this lane", all.length === 93 && fixture.new.length === 8 && fixture.deleted.length === 0, { files: all.length, new: fixture.new.length })
    const same: string[] = []
    for (const f of all) {
      if (LEFT_OUT[f]) { check(`${f}: left as it is here (${LEFT_OUT[f]})`, f === "sections/header-group.json" ? !existsSync(join(M, f)) : existsSync(join(M, f))); continue }
      if (!existsSync(join(M, f))) { check(`${f}: here`, false); continue }
      if (sha(readFileSync(join(M, f))) === fixture.files[f]) { same.push(f); continue }
      if (GENERATED[f]) continue
      const reworded = REWORDED.filter((r) => r.file === f)
      if (fixture.new.includes(f)) {
        let text = ours(f)
        for (const r of reworded) text = text.replace(r.now, () => r.line)
        check(`${f}: new, here as exported (reworded where noted)`, reworded.length > 0 && sha(text) === fixture.files[f])
        continue
      }
      const here = new Set(ours(f).split("\n").map((l) => l.trim()))
      const lacking = (fixture.added[f] ?? []).filter((l) => !here.has(l) && !KEPT_OURS.some((k) => k.file === f && k.line === l) && !reworded.some((r) => r.line === l))
      if (PIECES[f]) check(`${f}: the owner's pieces are in Storelib's lines`, PIECES[f].every((p) => ours(f).includes(p)) && lacking.length <= PIECES[f].length, lacking.map((l) => l.slice(0, 120)))
      else check(`${f}: every line the owner added is here`, lacking.length === 0, lacking.slice(0, 3))
    }
    check(`${same.length} files are the export as it is`, same.length >= 45, same.length)
    check("the 6 other new files are the export's", fixture.new.filter((f) => same.includes(f)).length === 6, fixture.new.filter((f) => !same.includes(f)))
    for (const k of KEPT_OURS) check(`kept ours, ${k.file}: ${k.why}`.slice(0, 220), (fixture.added[k.file] ?? []).includes(k.line) && !ours(k.file).split("\n").some((l) => l.trim() === k.line))
    for (const r of REWORDED) check(`reworded, ${r.file}: ${r.why}`, !ours(r.file).includes(r.line) && ours(r.file).includes(r.now))
    for (const [f, why] of Object.entries(GENERATED)) check(`${f}: ${why}`, existsSync(join(M, f)))
    check("  pib-one is generated from our product-info-blocks", ours("snippets/pib-one.liquid") === buildPibOne(ours("snippets/product-info-blocks.liquid")))
    /* base.css: the rules the export added, from their sources (the bundle drops comments). */
    const base = ours("assets/base.css")
    check("  base.css and base-static.css carry the export's new rules", [":where(.bls-image-js img.bls-loaded-image)", "html.mt-held, html.mt-held body", "transform: scaleX(0.8)", "form [type=\"submit\"][aria-busy=\"true\"]"].every((r) => base.includes(r) && ours("assets/base-static.css").includes(r)))
    /* Lines the owner took out are out here too. */
    const gone: [string, string][] = [
      ["snippets/head-guards.liquid", "::view-transition-group(root) { animation-duration: .32s; }"],
      ["snippets/head-guards.liquid", "@keyframes mtPageOut { to { opacity: 0; } }"],
      ["snippets/speed-optimization.liquid", "@keyframes mt-page-out { to { opacity: 0; } }"],
      ["assets/cart-components.js", "document.querySelector(\".add-giftwrap\").classList.remove(\"loading\");"],
      ["sections/main-cart-items.liquid", "assign product_id = item.product.selected_or_first_available_variant.id"],
      ["snippets/minicart.liquid", "assign shipping_rate = theme_st.free_shipping_minimum | times: 1 | default: 0"],
      ["snippets/cart-drawer-addons.liquid", "assign eta_bar_min = settings.free_shipping_minimum | times: 100 | default: 0"],
      ["assets/theme.css", "transition: width 1s linear, opacity 0.35s linear 0.35s;"],
    ]
    for (const [f, line] of gone) check(`${f}: a line the owner took out is out`, (fixture.removed[f] ?? []).includes(line) && !ours(f).split("\n").some((l) => l.trim() === line), line)
  }

  const EXPORT = process.env.MATERIA_R83_EXPORT ?? ""
  const PREV = process.env.MATERIA_R83_PREV ?? ""
  if (EXPORT && PREV && existsSync(join(EXPORT, "layout/theme.liquid")) && existsSync(join(PREV, "layout/theme.liquid"))) {
    console.log("\n1b. The fixture is the export\n")
    const walk = (root: string, rel = ""): string[] => readdirSync(join(root, rel), { withFileTypes: true }).flatMap((d) => { const p = rel ? `${rel}/${d.name}` : d.name; return d.isDirectory() ? walk(root, p) : [p] })
    const inLane = (p: string) => /^(assets|layout|config|locales|snippets)\//.test(p) || p === "sections/main-cart-items.liquid" || p === "sections/header-group.json"
    const changed = walk(EXPORT).filter((p) => inLane(p) && !(existsSync(join(PREV, p)) && readFileSync(join(PREV, p)).equals(readFileSync(join(EXPORT, p)))))
    check("every file the export changed or added in this lane is in the fixture, by its hash", changed.length === Object.keys(fixture.files).length && changed.every((p) => fixture.files[p] === sha(readFileSync(join(EXPORT, p)))), changed.filter((p) => fixture.files[p] !== sha(readFileSync(join(EXPORT, p)))).slice(0, 5))
  } else console.log("\n  (MATERIA_R83_EXPORT and MATERIA_R83_PREV are not set: the fixture is not compared with the exports)")

  console.log("\n2. Storelib's adaptations survived the merge\n")
  {
    const sticky = ours("snippets/header-sticky-controller.liquid")
    check("sticky header: Storelib's controller, with the export's travel (8px down hides, 18px up shows)", sticky.includes("window.StorelibStickyStack") && sticky.includes("else if (dir > 0 && y - s.turnY > 8) s.hidden = true;") && sticky.includes("else if (dir < 0 && s.turnY - y > 18) s.hidden = false;") && sticky.includes("if (settling) { s.dir = 0; s.turnY = y; if (!away || y <= 0) s.hidden = false; }"))
    check("  it clamps the scroll to the page without reading its height on every scroll", sticky.includes("const y = measured ? Math.min(Math.max(0, scrollY), maxScroll) : 0;"))
    const speed = ours("snippets/speed-optimization.liquid")
    check("page change: the export's new style, Storelib's picture hold and its fallback for browsers without page transitions", speed.includes("html:root::view-transition-image-pair(root) { isolation: auto; }") && speed.includes("html[data-mt-wait-pictures]::view-transition-group(*)") && speed.includes("id=\"speed-page-fallback\"") && speed.includes("new IntersectionObserver"))
    check("  one render blocker only, the platform's; the export's mark stays at the end of <main>", !speed.includes("l.rel='expect'") && ours("layout/theme.liquid").includes("{{ content_for_layout }}\n      <span id=\"mt-page-ready\" hidden></span>\n    </main>"))
    check("  head-guards no longer switches page transitions on by itself", !/@view-transition/.test(ours("snippets/head-guards.liquid")))
    const price = ours("snippets/price.liquid")
    check("price.liquid: round 79's lowest price and round 63's Free, with the export's compare-at of the variant priced", price.includes("if target == product and product.price_min != blank") && price.includes("if price == 0 and product.pay_what_you_want != true") && price.includes("assign compare_at_price = pr_ref.compare_at_price") && price.includes("data-label-sale="))
    const mk = ours("snippets/marketing-block.liquid")
    check("marketing-block: round 82's first paint type (mk0) on every text, beside the export's mk-initial-style", (mk.match(/\{\{ mk0 \}\}/g) ?? []).length >= 8 && existsSync(join(M, "snippets/mk-initial-style.liquid")) && existsSync(join(M, "snippets/mk-color.liquid")))
    const gallery = ours("snippets/media-gallery.liquid")
    check("media-gallery: the export's one picture rule (mg_single) with Storelib's slides per view", gallery.includes("{%- if images.size <= 1 -%}{%- assign mg_single = true -%}{%- endif -%}") && gallery.includes("{%- if desktop_layout == 'grid_1_column' or mg_single -%}--col-number: {{ mg_per_view }};") && !gallery.includes("images.size > 1 and desktop_layout == 'thumbnail_left'"))
    const bar = ours("assets/mobile-navigation-bar.css")
    check("mobile navigation bar: Storelib's bubble fill (--cb-fill) with the export's number colour", bar.includes("--cb-fill: var(--count-bubble-bg, var(--mnb-active));") && bar.includes("color: var(--count-bubble-color, var(--mnb-bg, #ffffff));"))
    const hp2 = ours("assets/hero-product-two.js")
    check("hero-product-two.js: Storelib's book cover with the export's srcset reset", hp2.includes("data-hp2-book") && hp2.includes("if(image.getAttribute('src')!==photo){image.removeAttribute('srcset');image.src=photo;}"))
    check("theme.css: the loading bar is the export's (transform, fixed to the top); Storelib's own copy of that fix is gone", /body\.loading::after \{[^}]*position: fixed;[^}]*z-index: 1001;[^}]*transform: scaleX\(0\);/.test(ours("assets/theme.css")) && !/body\.loading::after \{[^}]*z-index: 13;/.test(ours("assets/theme.css")))
    const data = ours("config/settings_data.json")
    check("settings_data.json keeps show_demo_pictures and has no enable_demo_images", /"show_demo_pictures":\s*true/.test(data) && !data.includes("enable_demo_images"))
    check("the cart's shipping form still posts to the website's cart", ours("snippets/cart-addons.liquid").includes("<form novalidate action=\"{{ routes.cart_url }}\" method=\"get\">"))
    const components = ours("assets/cart-components.js")
    check("gift wrap: one request per tap, a refused add says why, through the cart's own addresses", components.includes("if (target.classList.contains(\"loading\") || target.getAttribute(\"aria-busy\") === \"true\") return;") && components.includes("fetch(`${routes?.cart_add_url}`, config)") && components.includes("window.materiaCartFailure(response.status, parsedState)") && ours("assets/cart.js").includes("window.materiaCartFailure = window.materiaCartFailure || function (status, data) {"))
    check("cart-drawer.js and cart-components.js: the platform's name stays out of the comments", !/\bShopify(?![.?_]|'s own rates\b)\b(?= [a-z])/.test(ours("assets/cart-drawer.js").replace(/window\.Shopify|Shopify\.\w+|Shopify\?\./g, "")) && components.includes("(the platform's own rates)"))
    const body = ours("snippets/minicart-form-body.liquid")
    check("the drawer's tools row is rendered after the scroll area closes, before the footer", /\n  <\/div>\n  \{%- comment -%\}\n    The tools row[\s\S]{0,260}\{%- render 'cart-addons', part: 'row' -%\}\n  \{%- endif -%\}\n  \{% if drawer_parts %\}\n    <div class="cart-footer/.test(body))
    check("typed amounts are read through typed-amount in every cart snippet and the cart page", ["snippets/minicart.liquid", "snippets/minicart-form-body.liquid", "snippets/cart-addons.liquid", "snippets/cart-drawer-addons.liquid", "snippets/free-shipping-bar.liquid", "sections/main-cart-items.liquid"].every((f) => ours(f).includes("render 'typed-amount', value:")))
    check("head-scripts loads scroll-hold.js and account-form-guard.js after global.js", /global\.js' \| asset_url \}\}" defer="defer"><\/script>\n\s*<script src="\{\{ 'scroll-hold\.js' \| asset_url \}\}" defer="defer"><\/script>\n\s*<script src="\{\{ 'account-form-guard\.js' \| asset_url \}\}" defer="defer"><\/script>/.test(ours("snippets/head-scripts.liquid")))
    check("no new file of this lane names the platform in prose", fixture.new.every((f) => !/Shopify(?!\.|_| &&|\?\.)/.test(ours(f).replace(/window\.Shopify|typeof Shopify/g, ""))), fixture.new.filter((f) => /Shopify(?!\.|_| &&|\?\.)/.test(ours(f).replace(/window\.Shopify|typeof Shopify/g, ""))))
  }

  console.log("\n3. What is new in the export draws in Storelib\n")
  {
    const env = { snippet: (n: string) => { try { return parseCompat(ours(`snippets/${n}.liquid`)) } catch { return null } }, filter: compatFilter } as never
    const run = (src: string, scope: Record<string, unknown>) => renderString(src, new Ctx({ settings: {} }, env, { scope, registers: { compat: { moneyFormat: "£{{amount}}", translate: (k: string) => k } } }))
    const cents = (v: unknown) => run("{%- capture a -%}{% render 'typed-amount', value: v %}{%- endcapture -%}{{ a | times: 100 | round }}", { v })
    const typed: [unknown, string][] = [["75", "7500"], ["1,000", "100000"], ["49,90", "4990"], ["1.234,50", "123450"], ["1,234.50", "123450"], ["$150", "15000"], ["150 €", "15000"], [60, "6000"], ["", "0"], ["free", "0"]]
    for (const [v, want] of typed) check(`typed-amount: ${JSON.stringify(v)} is ${Number(want) / 100}`, cents(v) === want, cents(v))
    const product = productObject({ id: "p1", settings: { title: "Tee", slug: "tee", kind: "physical", available: true, price: "£25.00", options: [{ name: "Size", values: ["L", "S"] }], variants: [{ id: "v1", name: "L", option1: "L", price: "£30.00" }, { id: "v2", name: "S", option1: "S", price: "£20.00" }] } })
    const picker = run("{% render 'selling-plan-picker', product: product, variant: product.selected_or_first_available_variant, section_id: 'x' %}|{% render 'selling-plan-picker', product: product, variant: product.selected_or_first_available_variant, section_id: 'x', mirror: true %}", { product })
    check("selling-plan-picker: a product with no selling plans (every Storelib product) draws nothing, no error", picker.trim() === "|", picker.slice(0, 200))
    check("  buy-buttons only renders it for a product with plans", ours("snippets/buy-buttons.liquid").includes("{%- if product.selling_plan_groups.size > 0 -%}"))
    const rule = run("[{% if v.quantity_rule.increment > 1 %}step=\"{{ v.quantity_rule.increment }}\"{% endif %}{% if v.quantity_rule.max != null %}max=\"{{ v.quantity_rule.max }}\"{% endif %}]", { v: (product as unknown as { variants: unknown[] }).variants[0] })
    check("a variant with no quantity rule prints no step and no max on the cart's quantity", rule === "[]", rule)
    check("mk-color: an empty or fully transparent colour gives the fallback", run("{% render 'mk-color', v: '', f: 'var(--x)' %}|{% render 'mk-color', v: '#ff0000', f: 'var(--x)' %}|{% render 'mk-color', v: '#ff000000', f: 'var(--x)' %}", {}) === "var(--x)|#ff0000|var(--x)")
    check("image-srcset: a plain address prints nothing", run("<img{% render 'image-srcset', image: 'https://img.test/a.png', sizes: '100vw' %}>", {}) === "<img>")
  }

  console.log("\n4. Drawn by the engine\n")
  for (const template of ["merch", "clothing", "default"]) {
    const imp = await importTemplate(`materia/${template}`)
    const built = auditSite(imp, template, false)
    const cart = auditCart(built)
    const product = (built.site.products[0] as { settings: { slug: string } }).settings.slug
    for (const [name, path] of [["home", "/"], ["a product", `/products/${product}`], ["a collection", "/collections/all"], ["the cart", "/cart"]] as const) {
      for (const design of [false, true]) {
        built.site.designMode = design
        const out = await answer(built.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart })
        const html = String(out.body)
        const ok = out.status === 200 && !/Liquid error|Template error/.test(html) && /<main id="MainContent"/.test(html) && /<\/html>\s*$/.test(html)
        check(`${template}, ${design ? "in the canvas" : "live"}: ${name} draws whole with a cart, no Liquid error`, ok, { status: out.status, error: html.match(/(?:Liquid|Template) error[^<]{0,160}/)?.[0], length: html.length })
        if (!design && path === "/") {
          check(`${template}, live home: scroll-hold.js and account-form-guard.js are linked, the page's end mark is in <main>`, /scroll-hold\.js/.test(html) && /account-form-guard\.js/.test(html) && /<span id="mt-page-ready" hidden><\/span>\s*<\/main>/.test(html))
          check(`${template}, live home: no second render blocker from the theme`, !/l\.rel='expect'/.test(html))
          const drawer = html.slice(html.indexOf("id=\"minicart_wrapper\""))
          const scrollEnd = drawer.indexOf("class=\"cart-footer")
          check(`${template}, live home: the drawer has its lines, and Checkout posts to the website's cart`, /class="cart-item /.test(drawer) && /<form\s+id="minicart"\s+action="\/cart"/.test(drawer) && /name="checkout"/.test(drawer) && scrollEnd > 0)
        }
      }
    }
    built.site.designMode = false
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
