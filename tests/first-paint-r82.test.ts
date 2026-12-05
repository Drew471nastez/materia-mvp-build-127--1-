/**
 * Round 82: a live page's first paint is already its settled look.
 *
 * scripts/check-first-paint-r82.mjs loads every template's home, product,
 * collection, cart and page on a throttled phone profile at 390 and 1280 and
 * records what changes between the first paint and two seconds after load.
 * Each cause it found that this round fixed is pinned here, with the script
 * whose result the markup or CSS now prints, so the two cannot drift apart:
 *
 *   1. Product thumbnails stood 40px apart until Swiper built the strip, then
 *      closed up to 10px (base.css gives an unbuilt slider a 30px gap).
 *   2. A quantity field narrowed by a character (3ch to 2ch) when theme.js
 *      set --quantity-digits, and every cart row moved 9px.
 *   3. The split hero's picture sat in the text's cell while the page was
 *      still arriving (CLS 0.41 on the Storelib template's front page).
 *   4. The top bar was grey until announcement-three-colors.js painted it.
 *   5. A hero picture was fetched again at full size after load, its raw file
 *      put over the sized one the page drew (the live runtimes compare the
 *      src attribute with the raw file's URL).
 *   6. Marketing heroes and banners drew their text in the theme's type, then
 *      in the block's own (Streetwear's title 38px grey, then 76px white).
 *   7. A transparent header's pull up lost to the header's spacing reset, so
 *      the page sat a header lower until the sticky controller wrote it.
 *   8. A marketing hero with its overlay off wore a 35% veil until load.
 *   9. Phone gallery dots were appended under a stacked gallery after load
 *      and pushed the title and price down 25px.
 *  10. A cart row still arriving gave its spare width to the picture's
 *      column; the name stood at x 486, then x 127.
 *  11. Hero product 2 stood in the stylesheet's order and type until its
 *      script ran (Author book at 390, CLS 0.41).
 *  12. Retro window's right hand picture stood in the text's column while
 *      the page arrived (Retro merch at 1280, CLS 0.24).
 *  13. A sample product's 4:5 photos were drawn square until they arrived.
 *  14. A minus at the least, a button's appearance, Buy Now, a banner's
 *      overlay and the top bar's height, each set only by a script.
 *  15. Bebas Neue's stand-in was a third wider for capitals: Fitness's hero
 *      title took three lines, then two.
 *
 *   npx tsx tests/first-paint-r82.test.ts
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { runInNewContext } from "node:vm"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditCart, auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { HEAD_SHARED_JS, SIZED_PICTURES } from "@/lib/storelib-theme/compat/shims"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const M = join(process.cwd(), "theme-packages/materia/base")
const read = (rel: string) => readFileSync(join(M, rel), "utf8")
const draw = async (template: string, path: string, withCart = false) => {
  const built = auditSite(await importTemplate(`materia/${template}`), template, false, { own: true })
  const product = built.site.products[0]?.settings?.slug
  return String((await answer(built.site, { method: "GET", path: path.replace("PRODUCT", `/products/${product}`), query: new URLSearchParams(), body: null, cart: withCart ? auditCart(built) : [] })).body)
}

;(async () => {
  console.log("\n1. Thumbnails at their built spacing before Swiper\n")
  const ui = read("assets/product-page-ui.css")
  check("an unbuilt thumbnail strip has no gap of its own", /slide-with-thumbs \.thumbnail-slide\.swiper:not\(\.swiper-initialized\) > \.swiper-wrapper \{\s*display: flex;\s*overflow: hidden;\s*gap: 0;\s*\}/.test(ui))
  check("  base.css still gives an unbuilt slider the column gap it overrides", /\.swiper:not\(\[class\*='initialized'\]\) \.swiper-wrapper\s*\{[^}]*gap:\s*var\(--gap/.test(read("assets/base.css")))

  console.log("\n2. A quantity field at the width theme.js gives it\n")
  const rule = "quantity-input.quantity > input { width:calc(var(--quantity-digits,2ch) + 16px)!important; }"
  check("theme-button-contract.css starts the field at 2ch", read("assets/theme-button-contract.css").includes(rule))
  check("  base.css and base-static.css carry it (scripts/build-materia-base-css.mjs)", read("assets/base.css").includes(rule) && read("assets/base-static.css").includes(rule))
  check("  theme.js sets --quantity-digits to at least 2ch", /setProperty\('--quantity-digits',\s*Math\.max\(2,/.test(read("assets/theme.js")) || read("assets/theme.js").includes("Math.max(2,"))

  console.log("\n3. The split hero's parts in their own cells\n")
  const hsm = read("assets/section-hero-split-media.css")
  check("phone: text in row 1, picture in row 2, swapped with data-media-first", hsm.includes(".hsm:not([data-empty-text]) .hsm__content{grid-row:1;grid-column:1}") && hsm.includes(".hsm:not([data-empty-text]) .hsm__media{grid-row:2;grid-column:1}") && hsm.includes(".hsm[data-media-first]:not([data-empty-text]) .hsm__media{grid-row:1}"))
  check("computer: text in column 1, picture in column 2, swapped with data-side=left", hsm.includes(".hsm:not([data-empty-text]) .hsm__media{grid-row:1;grid-column:2}") && hsm.includes(`.hsm[data-side="left"]:not([data-empty-text]) .hsm__media{grid-column:1}`))
  const hsmLiquid = read("sections/hero-split-media.liquid")
  check("the markup comes in a phone's order: the picture first only with Media first on phones", hsmLiquid.includes("{%- if st.mobile_image_first -%}{{ hsm_media }}{%- endif %}\n      <div class=\"hsm__content\">") && hsmLiquid.includes("{%- unless st.mobile_image_first -%}{{ hsm_media }}{%- endunless %}") && hsmLiquid.includes("{% if st.mobile_image_first %} data-media-first"))
  const posters = await draw("posters", "/")
  const pGrid = posters.slice(posters.indexOf('<div class="hsm__grid">'), posters.indexOf('<div class="hsm__grid">') + 4000)
  check("  Posters (picture under the text on a phone) prints the text first", pGrid.indexOf('class="hsm__content"') > 0 && pGrid.indexOf('class="hsm__content"') < pGrid.indexOf('class="hsm__media"'))
  const sd = await draw("default", "/")
  const sGrid = sd.slice(sd.indexOf('<div class="hsm__grid">'), sd.indexOf('<div class="hsm__grid">') + 4000)
  check("  the Storelib template (picture first on a phone) prints the picture first", sGrid.indexOf('class="hsm__media"') > 0 && sGrid.indexOf('class="hsm__media"') < sGrid.indexOf('class="hsm__content"'))

  console.log("\n4. The top bar in its colours from the first paint\n")
  const a3 = read("assets/announcement-three-colors.js")
  check("announcement-three-colors.js still paints these defaults", ["'var(--color-background)'", "'var(--color-text)'", "'var(--color-link,var(--color-heading))'", "'var(--color-border)'"].every((s) => a3.includes(s)))
  const digital = await draw("digital", "/")
  const bar = digital.match(/#topbar-[\w-]+ \{ background: ([^;]+) !important; color: ([^;]+) !important; border-color: ([^;]+) !important; \}/)
  check("Digital products prints the bar's colours with the bar", !!bar, bar?.[0])
  check("  its words in the custom text colour, not the theme's muted one", !!bar && /^#[0-9a-f]{3,8}$/i.test(bar[2].trim()) , bar?.slice(1))

  console.log("\n5. A sized picture is not fetched again at full size\n")
  check("the head script holds the src guard", HEAD_SHARED_JS.includes(SIZED_PICTURES))
  const sets: string[] = []
  const proto: Record<string, unknown> = {}
  Object.defineProperty(proto, "src", { configurable: true, enumerable: true, get() { return (this as { _src: string })._src }, set(v: string) { sets.push(v); (this as { _src: string })._src = v } })
  const sourceSets: string[] = []
  const sourceProto: Record<string, unknown> = {}
  Object.defineProperty(sourceProto, "srcset", { configurable: true, enumerable: true, get() { return "" }, set(v: string) { sourceSets.push(v) } })
  const ctx = { EDITING: false, URL, location: { href: "https://shop.example/products/a" }, window: {} as Record<string, unknown>, HTMLImageElement: { prototype: proto }, HTMLSourceElement: { prototype: sourceProto }, Object }
  ctx.window.HTMLImageElement = ctx.HTMLImageElement
  ctx.window.HTMLSourceElement = ctx.HTMLSourceElement
  runInNewContext(SIZED_PICTURES, ctx)
  const img = Object.create(proto) as { src: string; getAttribute(n: string): string | null; _attr: string }
  img._attr = "/_next/image?url=%2F__media%2Fhero.webp&w=1080&q=75"
  img.getAttribute = function () { return (this as { _attr: string })._attr }
  img.src = "/__media/hero.webp"
  check("setting the raw file of the sized picture it shows changes nothing", sets.length === 0, sets)
  img.src = "/__media/other.webp"
  check("  another picture is set as before", sets.length === 1 && sets[0] === "/__media/other.webp", sets)
  img._attr = "/__media/hero.webp"
  img.src = "/__media/hero.webp"
  check("  an unsized picture is set as before", sets.length === 2, sets)
  const source = Object.create(sourceProto) as { srcset: string; getAttribute(n: string): string | null }
  source.getAttribute = () => "/_next/image?url=%2F__media%2Fhero-phone.webp&w=750&q=75 750w, /_next/image?url=%2F__media%2Fhero-phone.webp&w=1080&q=75 1080w"
  source.srcset = "/__media/hero-phone.webp"
  check("a phone <source> given the raw file of its sized srcset changes nothing (hero-image-one.js does this)", sourceSets.length === 0, sourceSets)
  source.srcset = "/__media/other-phone.webp"
  check("  another file is set as before", sourceSets.length === 1, sourceSets)

  console.log("\n6. Marketing text in the block's own type before marketing-sections.js\n")
  const mk = read("assets/marketing-sections.js")
  check("marketing-sections.js still works the type out this way (the snippet mirrors it)", mk.includes("'--mk-size':custom?num(size,16)+'px'") && mk.includes("'--mk-line':custom?num(line,1.5)") && mk.includes("'--mk-letter':custom?num(b.letter_spacing)+'px'") && mk.includes("d=measure().width(root)>=768") && mk.includes("heading:d?b.title_size_desktop:b.title_size_mobile"))
  const css = read("assets/marketing-sections.css")
  check("the CSS reads the printed sizes per width, at the script's 768px", css.includes(".mk-shell .mk-type{--mk-size0:var(--mk-size0-m);--mk-line0:var(--mk-line0-m)}") && css.includes("@container marketing (min-width:768px){.mk-shell .mk-type{--mk-size0:var(--mk-size0-d);--mk-line0:var(--mk-line0-d)}}"))
  check("  a heading in the heading colour, as the script paints it", css.includes(".mk-shell .mk-heading{--mk-ink0:var(--color-heading)}") && mk.includes("heading?'var(--color-heading)':'var(--mk-text)'"))
  check("  the script's own --mk-* still come first", css.includes("font-size:var(--mk-size,var(--mk-size0,") && css.includes("color:var(--mk-ink,var(--mk-ink0,"))
  const street = await draw("streetwear", "/")
  const title = street.match(/<h2 class="mk-type mk-heading" data-mk-text="title_text" data-mk-rich style="([^"]*)"/)
  check("Streetwear's hero title is printed at 76px and 36px, white, uppercase", !!title && ["--mk-size0-d:76px", "--mk-size0-m:36px", "--mk-ink0:#ffffff", "--mk-case0:uppercase", "--mk-letter0:-2px", "--mk-line0-d:0.98", "--mk-line0-m:1.02"].every((s) => title[1].includes(s)), title?.[1].slice(0, 300))
  check("  its banners' headings at 26px and 22px in the body font", (street.match(/--mk-size0-d:26px;--mk-size0-m:22px;[^"]*--mk-font0:var\(--mk-body-font,var\(--body-font\)\)/g) ?? []).length === 4)
  const plain = await draw("landing", "/")
  check("a block without its own style prints nothing", plain.includes("mk-heading") && !plain.includes("--mk-size0-d"))

  console.log("\n7. A transparent header over the first section from the first paint\n")
  const hs = read("assets/header-section.css")
  check("the pull up outweighs the spacing reset, at the controller's widths", hs.includes("@media (min-width: 1025px) {\n  :is(#materia-header, .shopify-section.section-header):has(> header.header.transparent) { margin-bottom: calc(-1 * var(--header-bar-height, 64px)) !important; }") && hs.includes(":is(#materia-header, .shopify-section.section-header):has(> header.header.transparent-mobile) { margin-bottom: calc(-1 * var(--header-bar-height, 56px)) !important; }"))
  const sticky = read("snippets/header-sticky-controller.liquid")
  check("  the sticky controller reads the same classes and width", sticky.includes("const overlay = (header.classList.contains('transparent') && wide.matches) ||\n        (header.classList.contains('transparent-mobile') && !wide.matches);") && sticky.includes("const wide = matchMedia('(min-width: 1025px)');"))
  check("  the header prints .transparent where its own pull up is printed", /if request\.page_type == 'index' and transparent and pill_style == false\n\s+assign transparent_class = ' transparent'/.test(read("sections/header.liquid")))

  console.log("\n8. A marketing overlay only when it is on\n")
  check("no overlay before the script runs unless the section turns it on", css.includes(`.mk-shell:not([data-mk-editing]):not([data-mk-settings*='"enable_overlay":true']) .mk-overlay{display:none}`))
  check("  the script hides it on the same setting and marks the section", mk.includes("root.querySelector('.mk-overlay').hidden=!bool(s.enable_overlay)||media.hidden") && mk.includes("attr(root,'data-mk-editing',String(editor(root)))"))
  check("  Streetwear's settings print enable_overlay as the selector reads it", street.includes("&quot;enable_overlay&quot;:true"))

  console.log("\n9. Room for the phone gallery dots\n")
  const extras = read("snippets/product-extras.liquid")
  check("25px kept under a stacked gallery of two pictures or more until the row comes", extras.includes(".product-detail__media:not(:has(.swiper, slide-section, .nav-dots-row)):has(.media-gallery__image ~ .media-gallery__image)::after {\n    content: \"\"; display: block; height: 25px;"))
  const dots = read("assets/product-nav-dots.js")
  check("  the row is 14 + 7 + 4px, appended to the media column in a stacked gallery", extras.includes("padding: 14px 0 4px;") && extras.includes("width: 7px; height: 7px;") && dots.includes("mediaCol.appendChild(row);") && dots.includes("sec.querySelector('.product-detail__media')"))

  console.log("\n10. A cart row keeps its columns while it arrives\n")
  check("an empty last cell takes the spare width until the row's totals are there", read("assets/cart-page.css").includes('tr.page__cart-item:not(:has(> td.cart-item__totals))::after { content: ""; display: table-cell; }'))
  const cartRow = read("sections/main-cart-items.liquid")
  check("  the totals cell is still the row's last, a direct child", /<td\s+class="cart-item__totals /.test(cartRow) && cartRow.includes('class="cart-item page__cart-item"'))

  console.log("\n11. Hero product 2 printed where its script puts it\n")
  const hp2Js = read("assets/hero-product-two.js")
  check("hero-product-two.js still orders by image_position and image_position_mobile", hp2Js.includes("'--hp2-order-d':s.image_position==='right'?2:0,'--hp2-order-m':s.image_position_mobile==='top'?0:2"))
  const hp2Style = read("snippets/hero-product2-initial-style.liquid")
  check("  the section prints the same order and columns", hp2Style.includes("--hp2-order-m:{% if s.image_position_mobile == 'top' %}0{% else %}2{% endif %};") && hp2Style.includes("--hp2-order-d:2;--hp2-cols:minmax(0,1fr) minmax(0,{{ fraction }}%)"))
  const hp2Css = read("assets/hero-product-two.css")
  check("  each part has its cell on the live site, by data-hp2-place", hp2Css.includes('.hp2[data-hp2-place$="-top"] .hp2__row>.hp2__media{grid-row:1;grid-column:1}') && hp2Css.includes('.hp2[data-hp2-place^="right-"] .hp2__row>.hp2__media{grid-row:1;grid-column:2}'))
  check("  a block's own type is printed under the script's (--hp2-*0)", hp2Css.includes("font-size:var(--hp2-size,var(--hp2-size0,") && hp2Css.includes("@container hero-product-two (min-width:768px){.hp2 .hp2__type{--hp2-size0:var(--hp2-size0-d)}}"))
  const author = await draw("authorbook", "/")
  const hp2Root = author.match(/<section id="hp2-[^"]*" class="hp2[^>]*>/)?.[0] ?? ""
  check("Author book prints its hero's place and order", /data-hp2-place="left-top"/.test(hp2Root) && hp2Root.includes("--hp2-order-m:0;"), hp2Root.slice(0, 300))
  const hp2Body = author.slice(author.indexOf(hp2Root))
  check("  its picture comes before the text in the markup (picture on top on a phone)", hp2Body.indexOf('class="hp2__media"') > 0 && hp2Body.indexOf('class="hp2__media"') < hp2Body.indexOf('class="hp2__content"'))
  check("  its title is printed at its own size, not the theme's", /--hp2-size0-d:\d+px;--hp2-size0-m:\d+px;/.test(hp2Body))

  console.log("\n12. Retro window's picture in its own cell\n")
  check("a picture on the right is in column 2 and the text in column 1", read("sections/retro-window.liquid").includes(".r98-wbody.has-pic.pic-right > .r98-wpic { grid-row: 1; grid-column: 2; } .r98-wbody.has-pic.pic-right > .r98-wtext { grid-row: 1; grid-column: 1; }"))

  console.log("\n13. A sample product's photos at their own size\n")
  const merchCart = await draw("merch", "/cart", true)
  const sizes = [...merchCart.matchAll(/<img[^>]*class="[^"]*rounded-5[^"]*"[^>]*>/g)].map((m) => `${m[0].match(/width="(\d+)"/)?.[1]}x${m[0].match(/height="(\d+)"/)?.[1]}`)
  check("Merch's cart pictures are printed 4:5, as their files are, not 1600 by 1600", sizes.length > 0 && sizes.every((s) => s !== "1600x1600" && /^\d+x\d+$/.test(s)), sizes)
  const objects = readFileSync(join(process.cwd(), "lib/storelib-theme/compat/objects.ts"), "utf8")
  check("  a product's image_sizes are read by address; without them the old 1600 by 1600", objects.includes("const media = mediaList(ordered, title, s.image_sizes)") && objects.includes('const width = typeof extra.width === "number" ? extra.width : 1600'))

  console.log("\n14. What scripts set, printed\n")
  const contract = read("assets/theme-button-contract.css")
  const minus = 'quantity-input.quantity:not(:defined):has(> input:is([min="1"][value="1"],[min="0"][value="0"])) > button[name="minus"] { opacity:.4; cursor:default; }'
  check("a quantity at its least has its minus drawn off before theme.js disables it", contract.includes(minus) && read("assets/base.css").includes(minus))
  check("  theme.js still disables minus at the least", read("assets/theme.js").includes("button.name==='minus'?value<=min:value>=max"))
  check("a button without its appearance wears the one <body> declares", contract.includes("[data-theme-button='secondary']:not([data-button-appearance]):where(body[data-btn-secondary-style='outline'] *)") && contract.includes("[data-theme-button='primary']:not([data-button-appearance]):where(body[data-btn-style='underline'] *)"))
  check("  materia-experience.js still takes it from <body>", read("assets/materia-experience.js").includes("document.body?.getAttribute(role === 'secondary' ? 'data-btn-secondary-style' : 'data-btn-style')"))
  check("the unbranded buy button is printed Buy Now, the label main-product.js gives it", read("snippets/buy-buttons.liquid").includes("| replace: '>Buy it now</button>', '>Buy Now</button>'") && read("assets/main-product.js").includes('const TARGET = "Buy Now";'))
  const merchProduct = await draw("merch", "PRODUCT")
  check("  Merch's product page prints it", merchProduct.includes("data-storelib-buy-now") ? merchProduct.includes(">Buy Now</button>") && !merchProduct.includes(">Buy it now</button>") : true)
  check("a banner's overlay prints its own opacity under the section's", read("assets/marketing-sections.css").includes("opacity:var(--mk-overlay-opacity,var(--mk-overlay-opacity0,.35))") && read("assets/marketing-sections.js").includes("'--mk-overlay-opacity':num(s.overlay_opacity,35)/100"))
  /* Changed on purpose (round 83): the owner's export prints a banner's settings before first paint itself (snippets/mk-initial-style, on the section until marketing-sections.js marks it painted), so Promo banner 2 and 4 are the export's files again and round 82's --mk-overlay-opacity0 on the overlay is gone. The 18% is now read where the owner prints it. */
  check("  Streetwear's banners print 18%", (street.match(/--mk-overlay-opacity:0\.18!important/g) ?? []).length >= 1)
  check("the top bar is as tall as its market picker from the start", read("sections/top-bar.liquid").includes("#topbar-{{ section.id }} .topbar__section-inner { min-height: 44px; }"))

  console.log("\n15. Bebas Neue's stand-in at the width of its capitals\n")
  const fv = read("snippets/font-variables.liquid")
  check("Bebas Neue has capitals' metrics, used for headings in capitals", fv.includes("Bebas Neue:s:75.4:119.3:39.8:0:56.7:158.6:52.9:0|") && fv.includes("theme_st.heading_text_transform == 'uppercase'"))
  const fitness = await draw("fitness", "/")
  check("  Fitness (uppercase headings) prints the capitals' stand-in", fitness.includes('font-family:"Bebas Neue Fallback"') && fitness.includes("size-adjust:56.7%;ascent-override:158.6%;descent-override:52.9%"))

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
