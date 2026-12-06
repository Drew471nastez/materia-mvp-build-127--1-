/**
 * ===========================================================================
 *  ROUND 71: LOGOS ONLY IN THE HEADER, AND A HEADER THAT GROWS WITH ITS LOGO
 * ===========================================================================
 *   npx tsx tests/header-r71.test.ts
 *
 * The owner: the logo and favicon out of the general theme settings and into
 * the Header, organised like Minimog; and "if I increase the logo size ...
 * it should not move the logo left and right, it should automatically
 * increase the header height ... but that doesn't mean the smaller I make
 * the logo the lower the header height".
 *
 *  - Logos: only the Header shows them. Theme settings keeps the old ids
 *    hidden, read as fallbacks by the header; every template's logo now
 *    lives in its own header group. The favicon stays in Theme settings >
 *    General, where Minimog keeps it (config/settings_schema.json there).
 *  - Header > Search style: the icon or a search bar (Minimog's Search:
 *    Show icon / Show full), a real form.
 *  - The bar's height: max(Header height, the logo's drawn height + 16px),
 *    worked out once in CSS from the logo's shape the section prints. The
 *    same for installed themes by lib/storelib-theme/compat/header-logo-fix.
 *
 * Browser half, with the numbers: scripts/check-header-logo-size-r71.ts.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { headerLogoShapes, withHeaderLogoFix } from "@/lib/storelib-theme/compat/header-logo-fix"
import { visibleFields } from "@/lib/storelib-theme/visible-if"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const M = "theme-packages/materia/base/"
const code = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const header = code(M + "sections/header.liquid")
type Field = { type: string; id?: string; content?: string; label?: string; info?: string; default?: unknown; visible_if?: string; options?: { value: string; label: string }[] }
const schema = JSON.parse(header.slice(header.indexOf("{% schema %}") + 12, header.indexOf("{% endschema %}"))) as { settings: Field[] }
const groupOf = (id: string) => { let g = ""; for (const f of schema.settings) { if (f.type === "header") g = f.content!; if (f.id === id) return g } return null }
const global = JSON.parse(code(M + "config/settings_schema.json")) as { name: string; settings?: Field[] }[]

console.log("\nLogos in the Header only, the favicon where Minimog keeps it\n")
{
  /* Changed on purpose (r72): the export's order (pictures, SVGs, sizes, then the text beside or instead of the logo), with round 72's logo heights. */
  const logoIds = ["logo_image", "logo_image_mobile", "logo_image_transparent", "logo_svg", "logo_svg_mobile", "logo_svg_transparent", "logo_width_desktop", "logo_height", "logo_width_sticky", "logo_width_mobile", "logo_height_mobile", "logo_text"]
  check("the Header's Logo group holds every logo setting, in the export's order (pictures, SVGs, sizes, text)", logoIds.every((id) => groupOf(id) === "Logo") && JSON.stringify(schema.settings.filter((f) => logoIds.includes(f.id ?? "")).map((f) => f.id)) === JSON.stringify(logoIds))
  /* What a store sees in Theme settings, with every old logo value still saved: no logo control at all. */
  const saved = { logo: "shopify://shop_images/a.png", mobile_logo: "shopify://shop_images/b.png", logo_on_transparent: "shopify://shop_images/c.png", desktop_logo_width: 200, mobile_logo_width: 120 }
  const shown = global.flatMap((g) => visibleFields((g.settings ?? []).filter((f) => f.id) as (Field & { id: string })[], saved).map((f) => `${g.name}: ${f.id}`))
  const logoShown = shown.filter((s) => /logo/i.test(s.split(": ")[1]) && !/loading_logo/.test(s))
  check("Theme settings shows no logo setting, even on a store that still holds old logo values", logoShown.length === 0, logoShown)
  const headings = global.flatMap((g) => (g.settings ?? []).filter((f) => f.type === "header").map((f) => f.content))
  check("the 'Logo used by older headers' heading is gone", !headings.includes("Logo used by older headers"))
  const all = global.flatMap((g) => g.settings ?? [])
  check("the old ids stay (hidden), so a saved value is never dropped", ["logo", "mobile_logo", "logo_on_transparent", "desktop_logo_width", "mobile_logo_width"].every((id) => all.find((f) => f.id === id)?.visible_if === "{{ false }}"))
  /* Changed on purpose (r72): the export's own logo ids come between. */
  check("the header still reads them while its own logo is empty", header.includes("assign logo_img_d = section_st.logo_image | default: section_st.header_logo | default: settings.logo | default: settings.mobile_logo") && header.includes("assign logo_img_t = section_st.logo_image_transparent | default: section_st.header_logo_transparent | default: settings.logo_on_transparent"))
  const general = global.find((g) => g.name === "General")!.settings!.map((f) => f.id ?? `#${f.content}`)
  check("favicon: Theme settings > General, first, as in Minimog (one favicon for the site, also Website settings)", general.indexOf("favicon") >= 0 && general.indexOf("favicon") <= 2 && !schema.settings.some((f) => /favicon/.test(f.id ?? "")))
}

console.log("\nEvery template's logo lives in its header\n")
{
  const ROOT = "theme-packages/materia/templates"
  const strip = (s: string) => s.replace(/^\s*\/\*[\s\S]*?\*\/\s*/, "")
  const left: string[] = []
  let moved = 0
  for (const t of readdirSync(ROOT)) {
    const sd = join(ROOT, t, "config/settings_data.json")
    if (!existsSync(sd)) continue
    const cur = (JSON.parse(code(sd)) as { current: Record<string, unknown> }).current
    for (const k of ["logo", "mobile_logo", "logo_on_transparent", "desktop_logo_width", "mobile_logo_width"]) if (k in cur) left.push(`${t}.${k}`)
    const hg = join(ROOT, t, "sections/header-group.json")
    if (!existsSync(hg)) continue
    const h = JSON.parse(strip(code(hg))) as { sections: Record<string, { type: string; settings?: Record<string, unknown> }> }
    if (Object.values(h.sections).some((s) => s.type === "header" && typeof s.settings?.logo_image === "string")) moved++
  }
  check("no template keeps a logo in Theme settings", left.length === 0, left)
  /* Changed on purpose (templates round 31): four new templates (takeone, plainwork, vslhigh, linkbio) carry theirs there too. */
  check("27 templates carry their logo in the Header's Desktop logo", moved === 27, moved)
  const rail = JSON.parse(strip(code(join(ROOT, "rail/sections/header-group.json")))) as { sections: { header: { settings: Record<string, unknown> } } }
  check("Kurb Club Redline's logo, at the widths it had", rail.sections.header.settings.logo_image === "shopify://shop_images/rail-logo.webp" && rail.sections.header.settings.logo_width_desktop === 170 && rail.sections.header.settings.logo_width_mobile === 112)
}

console.log("\nHeader > Search style\n")
{
  const f = schema.settings.find((x) => x.id === "search_style")
  /* Changed on purpose (r72): Header icons is the export's Header actions. */
  check("Search style: Icon or Search bar, in Header actions right after Search, only while Search is on", !!f && groupOf("search_style") === "Header actions" && schema.settings[schema.settings.findIndex((x) => x.id === "show_search") + 1]?.id === "search_style" && JSON.stringify(f.options!.map((o) => o.value)) === '["icon","bar"]' && f.default === "icon" && f.visible_if === "{{ section.settings.show_search }}")
  const copy = JSON.stringify(schema.settings.map((x) => [x.label, x.info, x.content, x.options?.map((o) => o.label)]))
  check("no AI words or em dashes in the header's copy", !/\b(unlock|elevate|seamless|powerful|effortless|supercharge|transform)/i.test(copy) && !copy.includes("—"))
}

console.log("\nThe bar's height, worked out once (round 72: Header height, the logo fitted in it)\n")
{
  const css = code(M + "assets/header-layout.css")
  /* Changed on purpose (r72): the owner, "the headers are too fat for no reason". The bar no longer grows with the logo's width; only a Logo height taller than the room (Header height less 16px) makes it taller. tests/header-r72.test.ts has the rest. */
  check("desktop: the logo's room, its drawn width, and the bar that only grows for a Logo height", css.includes("--hs-logo-cap: var(--hs-logo-height, calc(var(--header-height-desktop) - 16px));") && css.includes("--hs-logo-draw-w: min(var(--hs-logo-width, 120px), 36vw, calc(var(--hs-logo-cap) * var(--hs-logo-ratio, 1000)));") && css.includes("--hs-logo-need: calc((var(--hs-logo-draw-w) / var(--hs-logo-ratio, 1000) + 16px) * var(--hs-logo-grow, 0));") && css.includes("--hs-row1-h: max(var(--header-height-desktop), var(--hs-logo-need));") && css.includes("--header-bar-height: var(--hs-row1-h);"))
  check("phones and tablets: the phone width (at most 42vw), the phone height and its own Logo height", css.includes("--hs-logo-cap: var(--hs-logo-height-mobile, calc(var(--header-height-mobile) - 16px));") && css.includes("--hs-logo-draw-w: min(var(--hs-logo-width-mobile, 100px), 42vw, calc(var(--hs-logo-cap) * var(--hs-logo-ratio, 1000)));") && css.includes("* var(--hs-logo-grow-mobile, 0));") && css.includes("--hs-row1-h: max(var(--header-height-mobile), var(--hs-logo-need));"))
  check("two row designs: the first row, the logo's room and the line under it read the same number", css.includes("--header-bar-height: calc(var(--hs-row1-h) + var(--hs-row2-h, 48px));") && css.includes("grid-template-rows: var(--hs-row1-h) var(--hs-row2-h, 48px) !important;") && css.includes("max-height: calc(var(--hs-row1-h) - 8px) !important;") && css.includes("top: var(--hs-row1-h);"))
  /* Changed on purpose (r72): the room (--hs-logo-cap) reads Header height too. */
  check("Header height is read only where the room and the bar are worked out", (css.match(/var\(--header-height-(desktop|mobile)\)/g) ?? []).length === 4)
  check("the logo's box is the logo drawn in its room", css.includes("width: var(--hs-logo-draw-w, min(var(--hs-logo-width), 36vw));") && css.includes("width: var(--hs-logo-draw-w, min(var(--hs-logo-width-mobile), 42vw));"))
  check("the logo's room is the cap, the box follows the bar", header.includes("--hs-logo-max-height: var(--hs-logo-cap, {{ section_st.header_height | default: 64 | minus: 16 }}px);") && header.includes("--hs-logo-box-height: var(--hs-row1-h, {{ logo_box_h_mobile }}px);"))
  check("the pill slides out of view by the bar's real height", (header.match(/translate3d\(0, calc\(-1 \* var\(--header-bar-height, /g) ?? []).length === 2 && !/translate3d\(0, calc\(-\{\{ section\.settings\.header_height/.test(header))
  const live = code(M + "assets/live-header.js")
  check("dragging Header height in the builder sets the height only, never a fixed logo room", live.includes("case 'header_height': prop(S, '--header-height-desktop'") && !live.includes("prop(S, '--hs-logo-max-height'"))
}

void (async () => {
console.log("\nDrawn by the compat engine (Creator Landing, the starter)\n")
const imported = await importTemplate("materia/creator")
const saved = new WeakMap<object, Record<string, unknown>>()
async function draw(patch: Record<string, unknown>, path = "/") {
  const b = auditSite(imported, "creator", false, { own: true })
  for (const p of Object.values(b.site.pages as unknown as Record<string, { type: string; settings: Record<string, unknown> }[]>)) for (const s of p) if (s.type === "theme-header") {
    if (!saved.has(s)) saved.set(s, { ...s.settings })
    s.settings = { ...saved.get(s)!, ...patch }
  }
  const out = await answer(b.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })
  return String(out.body)
}
const ratios = (h: string) => [...h.matchAll(/--hs-logo-ratio: ([\d.]+);/g)].map((m) => Number(m[1]))
{
  const plain = await draw({})
  check("the template's own logo (575 x 120): its shape printed for desktop and phones", JSON.stringify(ratios(plain)) === JSON.stringify([4.792, 4.792]), ratios(plain))
  const svg = await draw({ logo_svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><rect width="300" height="100"/></svg>', logo_svg_mobile: "<svg viewBox='0 0 50 50'><circle r='20' cx='25' cy='25'/></svg>" })
  check("an SVG's shape from its viewBox: 3 on desktop, the square phone SVG 1 on phones", JSON.stringify(ratios(svg)) === "[3,1]", ratios(svg))
  const clear = await draw({ transparent_header: true, transparent_on_mobile: true, logo_svg_transparent: '<svg viewBox="0 0 100 100"></svg>' })
  check("a transparent home page header: the taller transparent logo counts on both", JSON.stringify(ratios(clear)) === "[1,1]", ratios(clear))
  const inner = await draw({ transparent_header: true, logo_svg_transparent: '<svg viewBox="0 0 100 100"></svg>' }, "/collections/all")
  check("...but not on a page where the header is never transparent", JSON.stringify(ratios(inner)) === JSON.stringify([4.792, 4.792]), ratios(inner))
  const address = await draw({ logo_svg: "https://cdn.example.com/logo.svg", logo_image: "" })
  check("an SVG given by address (shape unknown): nothing printed, the bar keeps Header height", !/--hs-logo-ratio: [\d.]+;\s*\}/.test(address.slice(0, address.indexOf("@media (max-width: 1024.98px)", address.indexOf("--hs-logo-width:")))), ratios(address))
  /* Changed on purpose (r72): round 72's files say so with --hs-logo-cap. */
  check("the new files say so (--hs-logo-cap): the installed themes' fix stands aside", plain.includes("--hs-logo-cap") && !plain.includes("data-sl-header-logo"))
  const bar = await draw({ show_search: true, search_style: "bar" })
  const form = /<form class="hs-search-bar" action="([^"]*)" method="get" role="search">[\s\S]*?<input class="hs-search-bar__input" type="search" name="q"[^>]*>/.exec(bar)
  check("Search bar: a real form to the search page, the icon kept for phones", !!form && /\/search/.test(form[1]) && /<div class="header_search [^"]*"\s*data-bar>/.test(bar) && bar.includes("top-search-toggle"), form?.[0]?.slice(0, 200))
  const css = code(M + "assets/header-layout.css")
  check("the field only on desktop, the icon under split navigation (no room beside the logo), narrower beside a centred logo", css.includes(':is(#materia-header, .shopify-section.section-header) .hs-search-bar { display: none; }') && css.includes('> header.header:not([data-design="center_split"]) .header_search[data-bar] .hs-search-bar {') && css.includes('.header_search[data-bar] .hs-search-bar { width: clamp(120px, 11vw, 180px); }'))
  check("the field is drawn as the bar inside the theme's fields layer (its !important input rules outrank any outside it)", /@layer materia-fields \{\s*:is\(#materia-header, \.shopify-section\.section-header\) \.hs-search-bar__input \{/.test(css))
  const icon = await draw({ show_search: true, search_style: "icon" })
  check("Search style Icon: no form", !icon.includes("hs-search-bar\"") && !icon.includes('class="hs-search-bar"'))
}

console.log("\nThe installed themes' fix (lib/storelib-theme/compat/header-logo-fix)\n")
{
  /* The header markup the r71-base files draw: Header height in px, the logo's pictures with their sizes, the pill's slide in px. */
  const old = (cls: string, logos: string) => `<html><head></head><body><div id="shopify-section-hdr" class="shopify-section section-header"><style>#shopify-section-hdr { --header-height-desktop: 72px; --header-height-mobile: 60px; }</style><style>#shopify-section-hdr.shopify-section-header-hidden { top: 0; transform: translate3d(0, calc(-108px - var(--sl-header-offset, 0px)), 0) !important; } @media (max-width: 1024.98px) { #shopify-section-hdr.shopify-section-header-hidden { transform: translate3d(0, calc(-92px - var(--sl-header-offset, 0px)), 0) !important; } }</style><header class="${cls}" data-section-id="hdr" data-sticky="always"><header-inner class="logo-position"><div class="header__logo text-center text-left-1025 inline-flex align-center"><a>${logos}</a></div><div class="header__menu"></div></header-inner></header></div></body></html>`
  const two = '<img class="header__normal-logo header__normal-logo--desktop-only" width="170" height="37"><img class="header__mobile-logo header__svg-logo" width="112" height="112">'
  const shapes = headerLogoShapes(old("header relative section", two))
  check("the logo shapes read from the pictures' sizes, at the tallest a rounded height can be: desktop 170/37.5, phones 112/112.5", !!shapes && Math.abs(shapes.desktop! - 170 / 37.5) < 1e-9 && Math.abs(shapes.mobile! - 112 / 112.5) < 1e-9, shapes)
  /* Changed on purpose (r72): the fix no longer grows the bar; it fits the logo's box to the logo drawn in Header height less 16px. */
  const fixed = withHeaderLogoFix(old("header relative section", two))
  const style = /<style data-sl-header-logo>([\s\S]*?)<\/style><\/head>/.exec(fixed)?.[1] ?? ""
  check("files from before round 71: one style in the head, the logo's box only (the bar is already Header height)", style.startsWith("html body #shopify-section-hdr .header__logo{width: min(var(--hs-logo-width, 120px), 36vw, calc((var(--header-height-desktop) - 16px) * 4.5333)) !important;") && style.includes("@media (max-width: 1024.98px){html body #shopify-section-hdr .header__logo{width: min(var(--hs-logo-width-mobile, 100px), 42vw, calc((var(--header-height-mobile) - 16px) * 0.9956)) !important;") && !style.includes("--hs-row1-h") && !style.includes("--hs-logo-need"), style.slice(0, 300))
  check("a bar keeps its slide as it was", fixed.includes("calc(-108px - var(--sl-header-offset, 0px))"))
  const pill = withHeaderLogoFix(old("header relative section is-pill pill-glass", two))
  check("the pill keeps its slide as it was (its bar is Header height again)", pill.includes("calc(-108px - var(--sl-header-offset, 0px))") && pill.includes("calc(-92px - var(--sl-header-offset, 0px))"))
  const r71 = withHeaderLogoFix(old("header relative section", two).replace("--header-height-mobile: 60px;", "--header-height-mobile: 60px; --hs-logo-box-height: var(--hs-row1-h, 72px);"))
  check("round 71's files: the bar's growth is undone on desktop and phones", /\{--hs-logo-need: 0px !important;\}/.test(r71) && r71.includes("@media (max-width: 1024.98px){html body #shopify-section-hdr{--hs-logo-need: 0px !important;}"))
  const clear = headerLogoShapes(old("header relative section transparent", two + '<img class="header__transparent-logo" width="100" height="50">'))
  check("a transparent header's logo counts on desktop, and on phones only when it is transparent there", Math.abs(clear!.desktop! - 100 / 50.5) < 1e-9 && Math.abs(clear!.mobile! - 112 / 112.5) < 1e-9, clear)
  check("logo text only (no picture): the page is left as it is", withHeaderLogoFix(old("header", '<span class="header__logo-text">Ines</span>')) === old("header", '<span class="header__logo-text">Ines</span>'))
  const page = "<html><head></head><body><p>No header</p></body></html>"
  check("a page without a Materia header is left as it is", withHeaderLogoFix(page) === page)
  const now = await draw({})
  check("the new files drawn through renderDocument: no second copy of the rules", !now.includes("data-sl-header-logo"))
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
})()
