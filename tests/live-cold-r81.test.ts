/**
 * Round 81: what was left of a live Materia page's first visit on a phone.
 *
 * Measured with scripts/check-live-cold-r81.mjs (a throttled phone, cold,
 * the site as the commit before draws it on a server of its own beside the
 * site as it is now, runs alternated, medians) and
 * scripts/check-image-tag-r81.mjs (the file Chromium takes for Materia's own
 * image_tag calls, both engines):
 *
 *   CARDS    a collection's first four cards were lazy, sized "auto", held
 *            at opacity 0.01 behind a skeleton and never preloaded: Materia's
 *            card passed `lazy_load: pi_first_row` on only some of its ways
 *            of drawing a picture, not on the usual one (a card with a hover
 *            picture). The live route now makes them what the card meant
 *            (lib/storelib-theme/compat/first-cards.ts) and the card passes
 *            it on. Largest paint on /collections/all, medians of 3:
 *            merch 3700 to 2512ms, posters 4312 to 2920, default 3728 to
 *            2996, clothing 4940 to 3896.
 *   WIDTHS   image_tag with no widths offered 352 to 2400 whatever width
 *            image_url asked, and no sizes: Materia's phone categories menu
 *            (`image_url: width: 160 | image_tag: width: 48`) took the 1200
 *            file for each 48px circle on a phone, 3840 on a desktop. Now a
 *            picture asked under 800 wide is offered that width, twice and
 *            three times it; a small box the theme gives a width (an icon, a
 *            thumbnail) is its sizes; and the file image_url asked for is a
 *            candidate again. 256 on a phone; none of 39 calls by device
 *            took a file softer than it needs and than before.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { asLiveDocument } from "../scripts/theme-templates/live-pipeline"
import { FIRST_CARDS, withEagerFirstCards } from "@/lib/storelib-theme/compat/first-cards"
import { compatFilter, defaultWidths, IMAGE_TAG_WIDTHS, pictureSet } from "@/lib/storelib-theme/compat/filters"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const headOf = (html: string) => html.slice(0, html.indexOf("</head>"))
const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null

async function main() {
  console.log("\nCARDS: a collection's first cards load with the page")
  {
    const card = (i: number, extra = "") => `<div class="grid__item"><a><img src="/p${i}.jpg" srcset="/p${i}-640.jpg 640w" alt="" width="1600" height="1600" loading="lazy" fetchpriority="auto" decoding="async" sizes="auto, (min-width: 1200px) 280px, calc( (100vw - 30px - 10px * 1 ) * 0.5)" class="product-image first-image bls-loaded-image bls-loading-image${extra}"><img src="/h${i}.jpg" loading="lazy" sizes="auto, 50vw" class="product-image secondary-image hidden bls-loaded-image bls-loading-image"><div class="loading_image skeleton"></div></a></div>`
    const grid = `<div id="shopify-section-products" class="shopify-section"><div id="product-grid" data-id="products" class="facets-grid">${[1, 2, 3, 4, 5, 6].map((i) => card(i)).join("")}</div></div><div id="shopify-section-footer"><img src="/f.jpg" class="product-image first-image" loading="lazy"></div>`
    const r = withEagerFirstCards(`<body>${grid}</body>`)
    const imgs = r.html.match(/<img\b[^>]*>/g) ?? []
    const firsts = imgs.filter((t) => / first-image/.test(t))
    check(`the first ${FIRST_CARDS} card pictures are eager`, r.cards === 4 && firsts.slice(0, 4).every((t) => attr(t, "loading") === "eager"), firsts.map((t) => attr(t, "loading")))
    check("  their sizes without \"auto\": the list after it, as the theme writes an eager card", firsts.slice(0, 4).every((t) => attr(t, "sizes") === "(min-width: 1200px) 280px, calc( (100vw - 30px - 10px * 1 ) * 0.5)"))
    check("  shown when they arrive, not held behind the skeleton", firsts.slice(0, 4).every((t) => !/bls-loading-image/.test(t) && /bls-loaded-image/.test(t)))
    check("  the first one at high priority, the next three as they were", attr(firsts[0], "fetchpriority") === "high" && firsts.slice(1, 4).every((t) => attr(t, "fetchpriority") === "auto"))
    check("  the fifth card on, the hover pictures and the next section as they were", firsts.slice(4, 6).every((t) => attr(t, "loading") === "lazy" && /bls-loading-image/.test(t)) && imgs.filter((t) => /secondary-image/.test(t)).every((t) => attr(t, "loading") === "lazy" && attr(t, "sizes") === "auto, 50vw") && attr(firsts[6], "loading") === "lazy", firsts.map((t) => attr(t, "loading")))
    const eager = `<body><div id="product-grid">${card(1).replace('loading="lazy"', 'loading="eager"')}</div></body>`
    check("a grid whose cards are already eager (the card as it is now) is sent as it came", withEagerFirstCards(eager).html === eager)
    const none = `<body><div class="grid">${card(1)}</div></body>`
    check("a page with no product grid is sent as it came", withEagerFirstCards(none).html === none && withEagerFirstCards(none).cards === 0)
    const wrapped = `<body><div id="product-grid"><motion-element data-motion="zoom-out-sm" data-image class="block product-image first-image bls-loaded-image bls-loading-image motion-image h-full w-full">${card(1).replace(/^<div class="grid__item"><a>/, "")}</motion-element></div></body>`
    check("  the zoom wrapper around a card's picture is let go with it", !/bls-loading-image motion-image/.test(withEagerFirstCards(wrapped).html), withEagerFirstCards(wrapped).html.slice(0, 300))

    const item = read("theme-packages/materia/base/snippets/product-item.liquid")
    check("Materia's card passes the first row on from every way it draws its own picture", (item.match(/class: 'product-image first-image',?[\s\S]{0,400}?%\}/g) ?? []).every((r) => /lazy_load: pi_first_row/.test(r)) && (item.match(/lazy_load: pi_first_row/g) ?? []).length >= 3)
    const route = read("app/api/site-theme/site/[username]/[[...path]]/route.ts")
    check("the live route makes them eager after the uploads are sized and before the first picture is chosen", /withSizedMedia\(html\)\.html\s*\n\s*\/\*[^*]*\*\/\s*\n\s*html = withEagerFirstCards\(html\)\.html\s*\n\s*\/\*[^\n]*\*\/\s*\n\s*html = withLcpHint\(html\)\.html/.test(route))
    check("  and so do the probes' copy of its steps", /withSizedMedia\(h\)\.html\n {2}h = withEagerFirstCards\(h\)\.html\n {2}h = withLcpHint\(h\)\.html/.test(read("scripts/theme-templates/live-pipeline.ts")))

    for (const [t, file] of [["merch", "merch-hoodie-black.webp"], ["clothing", "clothing-wool-overcoat.webp"], ["default", null]] as const) {
      const built = auditSite(await importTemplate(`materia/${t}`), t, false, { own: true })
      const raw = String((await answer(built.site, { method: "GET", path: "/collections/all", query: new URLSearchParams(), body: null, cart: [] })).body)
      const live = asLiveDocument(raw)
      const grid = live.slice(live.indexOf('id="product-grid"'))
      const cards = (grid.match(/<img\b[^>]*class="[^"]*first-image[^"]*"[^>]*>/g) ?? []).slice(0, 6)
      check(`${t} /collections/all: the first four cards eager and shown on arrival, the rest lazy`, cards.length >= 5 && cards.slice(0, 4).every((c) => attr(c, "loading") === "eager" && !/bls-loading-image/.test(c)) && attr(cards[4], "loading") === "lazy", cards.map((c) => attr(c, "loading")))
      const hint = (headOf(live).match(/<link rel="preload" as="image" data-sl-lcp [^>]*>/g) ?? [])[0] ?? ""
      if (file) check("  the first card's picture is the one preloaded, at the size a phone draws it", hint.includes(encodeURIComponent(file)) && /imagesizes="[^"]*calc/.test(hint) && !/imagesizes="auto/.test(hint), hint.slice(0, 240))
    }
  }

  console.log("\nWIDTHS: image_tag offers the width asked")
  {
    check("asked under a third of the list's largest: that width, twice, three times, and the list up to three times", JSON.stringify(defaultWidths(256)) === JSON.stringify([256, 352, 512, 768]) && JSON.stringify(defaultWidths(96)) === JSON.stringify([96, 192, 288]), [defaultWidths(256), defaultWidths(96)])
    check("  asked 800 or more, or no width known: Shopify's whole list, as before", JSON.stringify(defaultWidths(828)) === JSON.stringify([...IMAGE_TAG_WIDTHS]) && JSON.stringify(defaultWidths(0)) === JSON.stringify([352, 832, 1200, 1600, 2400]))
    check("the file image_url asked for is a candidate", pictureSet("/_next/image?url=%2Fa.webp&w=256&q=90", [256, 512]).startsWith("/_next/image?url=%2Fa.webp&w=256&q=90 256w,"))
    check("  a picture the optimizer cannot size still has no srcset", pictureSet("/a.svg", [256]) === "" && pictureSet("data:image/png;base64,AAAA", [360]) === "")
    const url = compatFilter("image_url")!, tag = compatFilter("image_tag")!
    const picture = { src: "https://storelib.com/media/p/photo.jpg", width: 2400, height: 2400, alt: "" }
    const draw = (w: number, kw: Record<string, unknown>) => { const ctx = { registers: {} } as never; return String(tag(url(picture, [], { width: w }, ctx), [], kw, ctx)) }
    const files = (t: string) => [...(attr(t, "srcset") ?? "").matchAll(/ (\d+)w/g)].map((m) => Number(m[1]))
    const menu = draw(160, { loading: "lazy", alt: "", width: 48, height: 48 })
    check("Materia's phone categories menu (160 asked, drawn 48): files 256 to 828, sized 48px", JSON.stringify(files(menu)) === JSON.stringify([256, 384, 640, 828]) && attr(menu, "sizes") === "48px", menu)
    const own = draw(96, { width: 48, sizes: "64px" })
    check("  a theme's own sizes is kept, written once", (own.match(/ sizes=/g) ?? []).length === 1 && attr(own, "sizes") === "64px", own)
    check("  a box over 200 wide, or one as wide as the file, says nothing of how it is drawn", attr(draw(640, { width: 320 }), "sizes") === null && attr(draw(128, { width: 128 }), "sizes") === null)
    const hero = draw(1600, { loading: "eager", alt: "" })
    check("a hero asked at 1600 keeps every file it had, and the 1920 image_url asked for", JSON.stringify(files(hero)) === JSON.stringify([384, 1080, 1200, 1920, 2400]) && attr(hero, "sizes") === null, files(hero))
    const theme = draw(2400, { widths: "800, 1200, 1600, 2400", sizes: "100vw" })
    check("  widths the theme names are its own", JSON.stringify(files(theme)) === JSON.stringify([828, 1200, 1920, 2400]), files(theme))
    const filters = read("lib/storelib-theme/compat/filters.ts")
    check("image_tag takes the width asked from the address image_url wrote", /const asked = fileWidth\(src\)/.test(filters) && /: defaultWidths\(asked\)/.test(filters))
  }

  console.log("\nMEASURE")
  {
    const probe = read("scripts/check-live-cold-r81.mjs")
    check("the browser probe draws the site from two checkouts side by side, alternated, through the live route's steps", /WAS_DIR/.test(probe) && /live-pipeline\.ts/.test(probe) && /brotliCompressSync/.test(probe) && ["fcp", "lcp", "tbt", "blocking"].every((k) => probe.includes(`"${k}"`)))
    check("  and can say which scripts made each long task, and which line forced the style and layout it waited for", /Profiler\.start/.test(probe) && /function blame\(/.test(probe) && /function forced\(/.test(probe) && /UpdateLayoutTree/.test(probe))
    check("the picture probe compares the file taken with the pixels drawn, on a phone and two desktops", /currentSrc/.test(read("scripts/check-image-tag-r81.mjs")) && /softer/.test(read("scripts/check-image-tag-r81.mjs")))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}
void main()
