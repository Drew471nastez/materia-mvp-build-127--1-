/**
 * Round 85: what visitors see on live sites, every template.
 *
 * scripts/check-all-templates-r85.mjs crawls every template of
 * lib/themes/template-preview-versions.json as the live route draws it, at
 * 390 and 1280: home, a collection, a product of each kind, the cart, search
 * results, a post, the 404 and the login, and presses what a visitor presses.
 * Each cause it found that this round fixed is pinned here.
 *
 *   1. DOWNLOAD +   A download's line in the cart drawer and on the cart page
 *                   showed a + that did nothing: the cart holds a digital
 *                   product to one copy (compat/site.ts oneCopy, round 57),
 *                   but its variant said no most (quantity_rule.max null), so
 *                   the theme's quantity-input never turned the + off. A
 *                   press posted /cart/change and the line stayed at 1
 *                   (Link in bio, Cohort course and every template selling a
 *                   download, both widths). The variant of a digital product
 *                   now says max 1, the line's input carries max="1", and
 *                   theme.js's QuantityInput turns + off at it.
 *
 *   2. PICTURE BOX  `image | image_url: width: 2000 | image_tag` wrote the
 *                   picture's width and no height: image_url kept only the
 *                   width for the tag after it. With a width alone and the
 *                   theme's `height: auto`, the browser cannot hold the box,
 *                   so it stood empty and grew when the file came (Poster
 *                   shop's wave bands 560x420 drawn 36x36 before, Sample
 *                   packs' bundle covers, any theme writing pictures the way
 *                   Dawn and Horizon do). The height is kept beside the width
 *                   now, and a width or height the theme names alone takes
 *                   the other from the picture's own shape, as Shopify's
 *                   image_tag does (a 48 wide thumbnail of a 1600x1200 photo
 *                   was width 48 and height 1200).
 *
 *   3. HERO TYPE    Hero product 3's text blocks took their own size, line
 *                   height, weight, spacing and width only from
 *                   hero-product-three.js, a second after the page was drawn:
 *                   Course landing's title stood at the theme's 39.6px and
 *                   grew to its own 68px at 1.3s, and the hero grew from 305
 *                   to 529px under the visitor (layout shift 0.026 to 0.068
 *                   at 1280). snippets/hp3-block-type.liquid writes the same
 *                   values in the page, for the phone and from 900px, the
 *                   width the script switches at.
 *
 *   npx tsx tests/live-templates-r85.test.ts
 */
import { readFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer, type CartEntry } from "@/lib/storelib-theme/compat/site"
import { compatFilter } from "@/lib/storelib-theme/compat/filters"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}

async function main() {
  console.log("\n1. DOWNLOAD +: a download's quantity stops at one, as the cart does")
  const built = auditSite(await importTemplate("materia/linkbio"), "linkbio", false, { own: true })
  const products = built.site.products
  const digital = products.find((p) => p.settings.kind === "digital" && !(p.settings.variants as unknown[] | undefined)?.length)
  const physical = products.find((p) => p.settings.kind === "physical")
  check("the sample shop sells a download and a physical product", !!digital && !!physical, products.map((p) => p.settings.kind))
  if (!digital || !physical) return
  const pv = (physical.settings.variants as { id: string }[] | undefined)?.[0]?.id ?? null
  const physicalKey = pv ? `${physical.id}:${pv}` : physical.id
  const cart: CartEntry[] = [{ k: digital.id, p: digital.id, v: null, q: 1 }, { k: physicalKey, p: physical.id, v: pv, q: 1 }]
  const page = String((await answer(built.site, { method: "GET", path: "/cart", query: new URLSearchParams(), body: null, cart })).body)
  const inputOf = (id: string) => page.match(new RegExp(`<input[^>]*class="quantity-input[^"]*"[^>]*id="${id}"[^>]*>`))?.[0] ?? ""
  check("the download's quantity says max 1 on the cart page", /\smax="1"/.test(inputOf(digital.id)), inputOf(digital.id).slice(0, 300))
  check("a physical product's quantity has no such stop", !!inputOf(physicalKey) && !/\smax=/.test(inputOf(physicalKey)), inputOf(physicalKey).slice(0, 300))
  /* The drawer is the same snippet, drawn through the section the drawer asks for. */
  const drawer = await answer(built.site, { method: "GET", path: "/cart", query: new URLSearchParams("sections=minicart-form"), body: null, cart })
  const drawn = String(drawer.body)
  check("the drawer's line for the download says max 1 too", new RegExp(`id=\\\\?"${digital.id}\\\\?"[^>]*max=\\\\?"1`).test(drawn) || /max=\\?"1\\?"/.test(drawn), drawn.slice(0, 200))
  /* The product page's own quantity, and the variant JSON a theme's script reads. */
  const pp = String((await answer(built.site, { method: "GET", path: `/products/${digital.settings.slug}.js`, query: new URLSearchParams(), body: null, cart: [] })).body)
  let json: { variants?: { quantity_rule?: { max?: number | null } }[] } = {}
  try { json = JSON.parse(pp) } catch {}
  check("the download's variant says quantity_rule.max 1", json.variants?.[0]?.quantity_rule?.max === 1, json.variants?.[0]?.quantity_rule ?? pp.slice(0, 200))
  const ph = String((await answer(built.site, { method: "GET", path: `/products/${physical.settings.slug}.js`, query: new URLSearchParams(), body: null, cart: [] })).body)
  let pj: { variants?: { quantity_rule?: { max?: number | null } }[] } = {}
  try { pj = JSON.parse(ph) } catch {}
  check("a physical product's variant has no most", pj.variants?.[0]?.quantity_rule?.max == null, pj.variants?.[0]?.quantity_rule ?? ph.slice(0, 200))
}

function pictureBox() {
  console.log("\n2. PICTURE BOX: image_tag holds the picture's shape")
  const url = compatFilter("image_url")!, tag = compatFilter("image_tag")!
  const attr = (t: string, n: string) => new RegExp(`\\s${n}="([^"]*)"`).exec(t)?.[1] ?? null
  const photo = { src: "https://storelib.com/media/p/band.webp", width: 1600, height: 1200, alt: "" }
  const chained = (kw: Record<string, unknown>, ask = 2000) => { const ctx = { registers: {} } as never; return String(tag(url(photo, [], { width: ask }, ctx), [], kw, ctx)) }
  const direct = (kw: Record<string, unknown>) => String(tag(photo, [], kw, { registers: {} } as never))
  const band = chained({ widths: "600, 900, 1200", sizes: "50vw", loading: "lazy" })
  check("image_url then image_tag writes the picture's width and height", attr(band, "width") === "1600" && attr(band, "height") === "1200", band)
  const thumb = chained({ width: 48 }, 160)
  check("  a width the theme names takes its height from the picture's shape", attr(thumb, "width") === "48" && attr(thumb, "height") === "36", thumb)
  const tall = direct({ height: 300 })
  check("  a height alone takes its width the same way", attr(tall, "height") === "300" && attr(tall, "width") === "400", tall)
  const both = direct({ width: 64, height: 64 })
  check("  both named: both kept as the theme wrote them", attr(both, "width") === "64" && attr(both, "height") === "64", both)
  const plain = direct({})
  check("  the picture itself: its own size", attr(plain, "width") === "1600" && attr(plain, "height") === "1200", plain)
  const none = chained({ width: null }, 800)
  check("  width: nil leaves the width out", attr(none, "width") === null, none)
  const unknown = String(tag("https://storelib.com/media/p/other.webp", [], {}, { registers: {} } as never))
  check("  an address with no picture known: no size made up", attr(unknown, "width") === null && attr(unknown, "height") === null, unknown)
}

async function heroType() {
  console.log("\n3. HERO TYPE: Hero product 3's own type is in the page before its script")
  const built = auditSite(await importTemplate("materia/courselanding"), "courselanding", false, { own: true })
  const page = String((await answer(built.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })).body)
  const style = /<style data-hp3-type>([\s\S]*?)<\/style>/.exec(page)?.[1] ?? ""
  const rule = (css: string, block: string) => new RegExp(`\\[data-hp3-block="${block}"\\]\\{([^}]*)\\}`).exec(css)?.[1] ?? ""
  const phone = rule(style.split("@media")[0], "heading_1")
  const wide = rule(style.split("@media")[1] ?? "", "heading_1")
  check("the title's phone type: 42px, line 1.05, weight 500, -1px, at most 560 wide", /--hp3-size:42px/.test(phone) && /--hp3-line:1\.05/.test(phone) && /--hp3-weight:500/.test(phone) && /--hp3-letter:-1px/.test(phone) && /max-width:560px/.test(phone), phone || style.slice(0, 300))
  check("  from 900px: 68px, line 1.02", /min-width: ?900px/.test(style) && /--hp3-size:68px/.test(wide) && /--hp3-line:1\.02/.test(wide), wide)
  const sub = rule(style.split("@media")[1] ?? "", "subheading_1")
  check("  the subheading's own 18px from 900px, at most 500 wide", /--hp3-size:18px/.test(sub) && /max-width:500px/.test(rule(style, "subheading_1")), sub)
  const course = auditSite(await importTemplate("materia/landing"), "landing", false, { own: true })
  const other = String((await answer(course.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })).body)
  const otherStyle = /<style data-hp3-type>([\s\S]*?)<\/style>/.exec(other)?.[1] ?? ""
  check("  a hero whose blocks keep the theme's type gets only their widths", !/--hp3-size/.test(otherStyle) && /max-width:620px/.test(otherStyle), otherStyle.slice(0, 300))
}

function cardCover() {
  console.log("\nCARD COVER: a link stretched over its card moves with the card, never with its title")
  const anim = readFileSync("theme-packages/materia/base/assets/animation.js", "utf8")
  check("animation.js parses", (() => { try { new Function(anim); return true } catch { return false } })())
  const pick = /function pickParts[\s\S]*?\n}\n/.exec(anim)?.[0] ?? ""
  check("  a part is checked for a link cover placed against something outside it (::after and ::before)", /function overlayCard\(el\)/.test(anim) && /\['::after', '::before'\]/.test(anim) && /a\.offsetParent/.test(anim))
  check("  pickParts takes the card in place of the part, dropping what of the card it already picked", /const card = overlayCard\(el\)/.test(pick) && /card\.contains\(picked\[k\]\)/.test(pick) && /el = card/.test(pick))
  check("  a cover held by the section itself or above it leaves the part still", /card === section \|\| !section\.contains\(card\)/.test(pick))
  const row = readFileSync("theme-packages/materia/base/sections/soundpacks-pack-row.liquid", "utf8")
  check("  the case measured: the pack row's title link covers its card, and the card is positioned", /\.spr__title a::after \{ content: ""; position: absolute; inset: 0;/.test(row) && /\.spr__card \{ position: relative;/.test(row))
}

function prerenderedView() {
  console.log("\nRECENTLY VIEWED: a product page readied ahead (prerender) is listed only when shown")
  const rt = readFileSync("theme-packages/materia/base/assets/r7-products-runtime.js", "utf8")
  const mp = readFileSync("theme-packages/materia/base/assets/main-product.js", "utf8")
  check("both files parse", (() => { try { new Function(rt); new Function(mp); return true } catch { return false } })())
  const init = /function init\(root\)[\s\S]*?\n  }\n/.exec(rt)?.[0] ?? ""
  check("  the row's runtime records and loads at once only when the page is not prerendering, else on prerenderingchange", /const go = \(\) => \{ record\(root\.dataset\.rvCurrent, root\.dataset\.rvHandle\); load\(root, st\); \}/.test(init) && /if \(document\.prerendering\) document\.addEventListener\('prerenderingchange', go, \{once: true, signal: st\.ac\.signal\}\); else go\(\);/.test(init), init.slice(0, 600))
  check("  no other record in init runs while prerendering", (init.match(/record\(/g) || []).length === 1)
  const rv = /const RV_KEY = "materia__recently-viewed-products";[\s\S]*?\n\}\);/.exec(mp)?.[0] ?? ""
  check("  the product page's own entry waits the same way", /const seen = \(\) => \{/.test(rv) && /if \(document\.prerendering\) document\.addEventListener\("prerenderingchange", seen, \{ once: true \}\);\s*else seen\(\);/.test(rv) && rv.lastIndexOf("addProductEntry(productJson, storedProducts);") > rv.indexOf("const seen"), rv.slice(-400))
}

function record() {
  console.log("\nRECORD: the owner's files Storelib changed in round 85, listed")
  const audit = JSON.parse(readFileSync("tests/fixtures/materia-export-r79-audit.json", "utf8")) as { storelib?: Record<string, { round: string; why: string; sha256: string }> }
  const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex")
  for (const f of ["sections/hero-product3.liquid", "snippets/hero-product-three-block.liquid", "snippets/hp3-block-type.liquid", "assets/animation.js", "assets/r7-products-runtime.js", "assets/main-product.js"]) {
    const e = audit.storelib?.[f]
    check(`${f}: listed as a Storelib change of round 85, with why, and the file is the one listed`, !!e && e.round === "r85" && e.why.length > 20 && e.sha256 === sha(readFileSync("theme-packages/materia/base/" + f, "utf8")), e)
  }
}

main().then(() => pictureBox()).then(() => heroType()).then(() => cardCover()).then(() => prerenderedView()).then(() => record()).then(() => {
  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}, (e) => { console.error(e); process.exit(1) })
