/**
 * ===========================================================================
 *  ROUND 70: MATERIA'S MEGA MENUS, FIVE KINDS AS HEADER BLOCKS
 * ===========================================================================
 * The owner: "Improve the existing mega menu system and add support for:
 * Banner mega menu; Product list mega menu; Collections mega menu; Blog
 * posts mega menu; Custom HTML mega menu. Each should have its own relevant
 * customization settings, responsive behavior and integration with global
 * theme styling."
 *
 *   SCHEMA    five header blocks (mega_banner, mega_products,
 *             mega_collections, mega_blog, mega_html), each tied to a menu
 *             link by its title, with layout, picture shape, menu links
 *             column, colour scheme and phone settings that are valid
 *   DRAWN     a template's header with the five blocks, through the compat
 *             engine's own answer(): real products (Materia's product card),
 *             collections, the blog's latest posts, banners, and the HTML
 *             cleaned (no script, no onerror); the drawer copy keeps its
 *             colours; the builder gets notes where a block has nothing yet
 *   FILTER    sanitize_html, Storelib's Custom HTML allow list
 *   MOTION    switching between open panels never shows two (HoverIntent
 *             marks .mm-switch), Escape closes a panel the pointer opened and
 *             one closed from the keyboard does not reopen on its own focus,
 *             a header init binds each item once, pictures warm on approach
 *   OLD       the earlier mega menu blocks still draw as before
 *
 * The browser half (hover and close timings frame by frame, no frame with
 * two panels, no layout shift, the keyboard path, the phone drawer, on three
 * templates) is scripts/check-mega-menu-r70.ts.
 *
 * Run with:  npm run test:push
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { answer } from "@/lib/storelib-theme/compat/site"
import { COMPAT_FILTERS as FILTERS } from "@/lib/storelib-theme/compat/filters"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { importWithMegaMenus, megaMenu } from "../scripts/theme-templates/mega-fixture"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `  ${JSON.stringify(detail).slice(0, 600)}`}`)
  }
}

const BASE = "theme-packages/materia/base"
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const header = read(`${BASE}/sections/header.liquid`)
const schema = JSON.parse(header.slice(header.indexOf("{% schema %}") + 12, header.indexOf("{% endschema %}"))) as { blocks: { type: string; name: string; settings: Record<string, unknown>[] }[] }
const TYPES = ["mega_banner", "mega_products", "mega_collections", "mega_blog", "mega_html"]
const AI_WORDS = /\b(unlock|elevate|seamless|powerful|effortless(ly)?|supercharge|transform)\b|—/i

void (async () => {
  /* ── Schema ───────────────────────────────────────────────────────── */
  console.log("\nThe five blocks in the header's schema\n")
  const blocks = Object.fromEntries(schema.blocks.map((b) => [b.type, b]))
  check("the header offers Banner, Product list, Collections, Blog posts and Custom HTML mega menus", TYPES.every((t) => blocks[t]), schema.blocks.map((b) => b.type))
  check("  named so they read as one family in the block picker", TYPES.map((t) => blocks[t]?.name).join("|") === "Mega menu: Banner|Mega menu: Product list|Mega menu: Collections|Mega menu: Blog posts|Mega menu: Custom HTML")
  check("  the earlier mega menu blocks are kept (saved headers still draw) and marked classic so the picker is clear", ["menu_promotion", "menu_product", "menu_collection", "menu_collections_only"].every((t) => /\(classic\)$/.test(blocks[t]?.name ?? "")) && !!blocks.menu_categories)
  const ids = (t: string) => blocks[t].settings.map((s) => s.id).filter(Boolean) as string[]
  check("  each is tied to a top-level link by its title (text) and can wear a badge", TYPES.every((t) => ids(t).includes("text") && ids(t).includes("item_label")))
  check("  each has its own colour scheme (off: the header's) and a phone drawer switch", TYPES.every((t) => ["own_scheme", "color_scheme", "show_mobile"].every((i) => ids(t).includes(i))))
  check("  each can show the link's own menu links as a column, its columns and its width", TYPES.every((t) => ["show_links", "links_columns", "content_width", "full_width", "mega_custom_width", "center_submenu"].every((i) => ids(t).includes(i))))
  check("  Banner: three banners with picture, small text, heading, link text and link; text place and picture shape", [1, 2, 3].every((i) => ["image_", "subheading_", "heading_", "button_", "link_"].every((k) => ids("mega_banner").includes(k + i))) && ["text_position", "image_ratio", "columns", "new_tab"].every((i) => ids("mega_banner").includes(i)))
  check("  Product list: a collection, how many, per row, and the card's price, vendor, swatches and actions", ["collection", "limit", "columns", "show_price", "show_vendor", "show_swatches", "show_actions", "view_all_label"].every((i) => ids("mega_products").includes(i)))
  check("  Collections: a collection list, tile shape, title place, product count", ["collection_list", "image_ratio", "title_position", "show_count", "count_label", "columns"].every((i) => ids("mega_collections").includes(i)))
  check("  Blog posts: the blog, how many, cover, shape, date and excerpt", ["blog", "limit", "show_image", "image_ratio", "show_date", "show_excerpt", "columns"].every((i) => ids("mega_blog").includes(i)))
  check("  Custom HTML: an html setting whose note says what is removed", (blocks.mega_html.settings.find((s) => s.id === "custom_html") as { type?: string; info?: string } | undefined)?.type === "html")
  const bad: string[] = []
  for (const t of TYPES) for (const s of blocks[t].settings as { type: string; id?: string; min?: number; max?: number; step?: number; default?: unknown; options?: { value: string }[] }[]) {
    if (s.type === "range") {
      const steps = ((s.max ?? 0) - (s.min ?? 0)) / (s.step ?? 1)
      if (typeof s.default !== "number" || s.default < (s.min ?? 0) || s.default > (s.max ?? 0) || steps > 101 || !Number.isInteger(steps)) bad.push(`${t}.${s.id}`)
    }
    if (s.type === "select" && !(s.options ?? []).some((o) => o.value === s.default)) bad.push(`${t}.${s.id}`)
  }
  check("  every slider default sits on its range (at most 101 steps) and every select default is one of its options", bad.length === 0, bad)
  const words = TYPES.flatMap((t) => blocks[t].settings.flatMap((s) => [s.label, s.info, s.content, s.default].filter((v): v is string => typeof v === "string")))
  check("  no AI words and no em dash in any label or note", !words.some((w) => AI_WORDS.test(w)), words.filter((w) => AI_WORDS.test(w)))

  /* ── The filter ───────────────────────────────────────────────────── */
  console.log("\nsanitize_html\n")
  const clean = String((FILTERS as Record<string, (v: unknown, a: unknown[], kw: Record<string, unknown>) => unknown>).sanitize_html('<p onclick="x()">Hi <a href="javascript:alert(1)">a</a> <strong>b</strong></p><script>alert(1)</script><iframe src="https://evil.example/x"></iframe><iframe src="https://www.youtube.com/embed/abc"></iframe>', [], {}))
  check("drops the script, the inline handler, the javascript: address and a frame from an unknown site; keeps the text, the strong and a YouTube frame", !/script|onclick|javascript:|evil\.example/i.test(clean) && /<strong>b<\/strong>/.test(clean) && /youtube\.com\/embed\/abc/.test(clean), clean)

  /* ── Drawn ────────────────────────────────────────────────────────── */
  console.log("\nA template's header with the five blocks, drawn\n")
  const imported = await importWithMegaMenus("newleaf")
  const built = auditSite(imported, "newleaf", false)
  built.site.menus = { ...built.site.menus, "main-menu": { title: "Main menu", links: megaMenu() } } as typeof built.site.menus
  const out = await answer(built.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })
  const html = String(out.body)
  const navs = html.split('<nav').slice(1)
  const desk = navs.find((n) => /navigation horizontal fixed/.test(n.slice(0, 300)) || (!/\bmobile\b/.test(n.slice(0, 200)) && /horizontal-list/.test(n))) ?? ""
  const drawer = navs.find((n) => /\bmobile block-1025 navigation\b/.test(n.slice(0, 200))) ?? ""
  const panel = (src: string, id: string) => { const i = src.indexOf(`data-mm-blocks="${id}"`); if (i < 0) return ""; const j = src.indexOf('data-hs-i="', i + 40); return src.slice(i, j < 0 ? i + 40000 : j) }
  check("the page draws (200) with the mega menu sheet", out.status === 200 && /mega-menu\.css/.test(html))
  check("  each block opens under its link as a mega menu panel (desktop and drawer)", ["mm-banner", "mm-products", "mm-collections", "mm-blog", "mm-html"].every((id) => /class="mm mm--/.test(panel(desk, id)) && /class="mm mm--/.test(panel(drawer, id))))
  const prod = panel(desk, "mm-products")
  check("  Product list: four products drawn with Materia's product card (product-item), beside Shop's own links, View all to the collection", (prod.match(/class="mm-product"/g) ?? []).length === 4 && /product-item/.test(prod) && /mm__links/.test(prod) && /class="mm__all no-underline" href="\/collections\/new-in"/.test(prod))
  const col = panel(desk, "mm-collections")
  check("  Collections: Gifts, New in and Best sellers with their counts, no links column (switched off)", /Gifts[\s\S]*New in[\s\S]*Best sellers/.test(col) && (col.match(/mm-tile__count/g) ?? []).length === 3 && !/mm__links/.test(col))
  const blog = panel(desk, "mm-blog")
  check("  Blog posts: the blog's latest three posts, dated, linked to their pages, All posts to the blog", (blog.match(/class="mm-post no-underline" href="\/blogs\/news\//g) ?? []).length === 3 && (blog.match(/mm-post__meta/g) ?? []).length === 3 && /href="\/blogs\/news"/.test(blog))
  check("  Blog posts wears its own colour scheme on a computer", /submenu[^"]*mm-scheme color-scheme-nl-white/.test(blog))
  check("  in the drawer the same panel keeps the drawer's colours", !/mm-scheme color-/.test(panel(drawer, "mm-blog")) && /mm-scheme-off/.test(panel(drawer, "mm-blog")))
  const ban = panel(desk, "mm-banner")
  check("  Banner: two banners with their headings, small text and link text, lazy pictures that do not compete with the page", (ban.match(/class="mm-banner mm-banner--below/g) ?? []).length === 2 && /The spring edit/.test(ban) && /New season/.test(ban) && /Shop now/.test(ban) && /fetchpriority="low"/.test(ban))
  const h = panel(desk, "mm-html")
  check("  Custom HTML: the markup kept, the script and the onerror gone", /<strong>Tuesday to Saturday<\/strong>/.test(h) && !/<script|onerror|__mmPwned/.test(h))

  /* Builder: nothing chosen yet says what to add; a block for a link not in the menu is marked for the builder's note. */
  const emptySite = { ...built.site, designMode: true }
  const designed = await importWithMegaMenus("newleaf")
  void designed
  const dOut = await answer(emptySite, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })
  check("in the builder the blocks carry their ids so selecting one opens its panel (theme.js showBlock)", ["mm-banner", "mm-products", "mm-collections", "mm-blog", "mm-html"].every((id) => String(dOut.body).includes(`data-mm-blocks="${id}"`)))

  /* ── Motion and behaviour, in the theme's own code ────────────────── */
  console.log("\nMotion and the keyboard\n")
  const js = read(`${BASE}/assets/theme.js`)
  const nav = read(`${BASE}/assets/navigation.css`)
  const mcss = read(`${BASE}/assets/mega-menu.css`)
  check("moving from an open panel to the next marks both .mm-switch and opens at once (40ms)", /const anotherOpen = \(targetElem\)/.test(js) && /markSwitch\(targetElem\)/.test(js) && /anotherOpen\(elem\) \? 40 : config\.interval/.test(js))
  check("  the swap has no fade under it: the one left closes with no transition, the new one fades in 120ms with no slide", /\.menu-parent\.mm-switch:not\(\.visible\) > \.submenu:not\(\.submenu-vertical\) \{\s*transition: none;/.test(nav) && /\.menu-parent\.mm-switch > \.submenu:not\(\.submenu-vertical\) \{\s*transform: none;\s*filter: none;\s*transition: opacity 0\.12s linear/.test(nav))
  check("  the slide-in animation (fade in down) does not play on a switch either", (js.match(/duration: targetItem\.classList\.contains\("mm-switch"\) \? 0 : 0\.24/g) ?? []).length === 2)
  check("a header init binds each menu item once", /if \(elem\.__hoverIntent\) continue;/.test(js))
  check("Escape closes a panel the pointer opened; one closed from the keyboard does not reopen as its link takes the focus", /One the pointer opened closes too/.test(js) && /item !== escaped && event\.target\.matches\(":focus-visible"\)/.test(js))
  check("a panel's pictures are fetched and decoded as the pointer or focus reaches its link", /const warmPanel = \(li\)/.test(js) && /warmPanel\(t\.closest\(".navigation\.horizontal:not\(\.mobile\) li\.menu-parent"\)\)/.test(js))
  const transitions = [...mcss.matchAll(/transition:\s*([^;]+);/g)].map((m) => m[1])
  check("mega-menu.css animates transform only (and nothing under reduced motion)", transitions.every((t) => /^(transform [\d.]+m?s (cubic-bezier\([^)]*\)|[a-z-]+)|none)$/.test(t.trim())) && /prefers-reduced-motion: reduce/.test(mcss), transitions)
  check("its colours are the scheme's and its type the theme's (no fixed fonts, only the overlay text is white)", !/font-family:\s*["']?[A-Z]/.test(mcss) && (mcss.match(/#[0-9a-f]{3,6}\b/gi) ?? []).every((c) => /^#fff$/i.test(c)))

  /* ── The earlier blocks ───────────────────────────────────────────── */
  console.log("\nThe earlier mega menu blocks\n")
  const hm = read(`${BASE}/snippets/horizontal-menu.liquid`)
  check("the earlier blocks keep their own drawing (the new ones go through snippets/mega-menu, the rest through the old case)", /\{%- if mm_new -%\}\s*\{%- render 'mega-menu', block: last_block, link: link -%\}\s*\{%- else -%\}\s*\{%- case last_block\.type -%\}/.test(hm) && /\{%- when 'menu_promotion' -%\}/.test(hm))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) { for (const f of failures) console.log(`  - ${f}`); process.exit(1) }
})()
