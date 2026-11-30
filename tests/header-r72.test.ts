/**
 * ===========================================================================
 *  ROUND 72: THE OWNER'S HEADER EXPORT MERGED, AND A HEADER OF NORMAL HEIGHT
 * ===========================================================================
 *   npx tsx tests/header-r72.test.ts
 *
 * 1. The owner's Materia export changed the header files on their side too
 *    (an organised schema, a Header design selector, a menu bar, text beside
 *    the logo, icon sets, an account panel, "When links don't fit", blog and
 *    HTML mega menus, a new sticky engine). Each is in, beside every Storelib
 *    header feature of rounds 69 to 71, and the export's setting ids that
 *    name the same thing as ours are read as fallbacks.
 * 2. The owner, about round 71: "now the headers are too fat for no reason.
 *    Fully fix it." The bar is Header height again for every template's
 *    saved settings; the logo fits in it (Header height less 8px above and
 *    below), its box is the drawn logo (never sliding sideways), and only a
 *    Logo height taller than that room makes the bar taller. Installed
 *    themes get the same through the compat head fix.
 *
 * Browser half, every template, before and after:
 * scripts/check-header-height-r72.ts.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { execFileSync } from "node:child_process"
import { importTemplate, serve } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { editorSchemaOf } from "../scripts/theme-templates/sections"
import { answer } from "@/lib/storelib-theme/compat/site"
import { withHeaderLogoFix } from "@/lib/storelib-theme/compat/header-logo-fix"
import { conditionHolds } from "@/lib/storelib-theme/storelib/template"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const M = "theme-packages/materia/base/"
const code = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const header = code(M + "sections/header.liquid")
const css = code(M + "assets/header-layout.css")
type Field = { type: string; id?: string; content?: string; label?: string; info?: string; default?: unknown; visible_if?: string; min?: number; max?: number; step?: number; options?: { value: string; label: string }[] }
type Schema = { settings: Field[]; blocks: { type: string; name?: string; settings: Field[] }[] }
const schemaOf = (t: string) => JSON.parse(t.slice(t.indexOf("{% schema %}") + 12, t.indexOf("{% endschema %}"))) as Schema
const schema = schemaOf(header)
const ids = schema.settings.filter((f) => f.id).map((f) => f.id!)
const field = (id: string) => schema.settings.find((f) => f.id === id)

console.log("\nThe export's header schema, merged with ours\n")
{
  check("no id twice", new Set(ids).size === ids.length)
  /* Every id the header had before this round (r72-base) is still in the schema: a saved value is never dropped. */
  let before: string[] = []
  try { before = schemaOf(execFileSync("git", ["show", "r72-base:" + M + "sections/header.liquid"]).toString()).settings.filter((f) => f.id).map((f) => f.id!) } catch { /* no git history here */ }
  const lost = before.filter((id) => !ids.includes(id))
  check(`all ${before.length} ids of r72-base kept`, before.length > 0 && lost.length === 0, lost)
  /* The export's new settings, each in (the few that name what one of ours already does are read, not repeated). */
  const added = ["logo_text_beside", "logo_beside_size", "logo_beside_size_mobile", "logo_beside_weight", "logo_beside_gap", "logo_beside_align", "menu_overflow", "menu_more_label", "search_narrow", "icon_style", "account_opens", "account_panel_title", "account_panel_button", "account_panel_shop_style"]
  check("the export's new settings are in", added.every((id) => ids.includes(id)), added.filter((id) => !ids.includes(id)))
  const read: Record<string, string> = { header_logo: "logo_image", header_logo_mobile: "logo_image_mobile", header_logo_transparent: "logo_image_transparent", header_design: "logo_position", menu_bar_align: "menu_alignment", menu_bar_custom_scheme: "menu_bar_own_scheme", menu_bar_color_scheme: "menu_color_scheme" }
  check("the export's ids for things ours already does: not shown twice, read by the header", Object.keys(read).every((id) => !ids.includes(id) && header.includes(`section_st.${id}`)), Object.keys(read).filter((id) => ids.includes(id) || !header.includes(`section_st.${id}`)))
  const blocks = schema.blocks.map((b) => b.type)
  check("blocks: the export's blog and HTML mega menus beside round 70's five, Collections only kept for saved blocks", ["menu_blog", "menu_html", "mega_banner", "mega_products", "mega_collections", "mega_blog", "mega_html", "menu_collections_only", "pill_glass", "header_button"].every((t) => blocks.includes(t)), blocks)
  const mc = schema.blocks.find((b) => b.type === "menu_collection")!.settings.map((f) => f.id)
  check("Mega menu + collections: the export's Collections list, card columns, ratio and titles", ["collection_list", "card_columns", "image_ratio", "show_titles", "show_links"].every((id) => mc.includes(id)))
  const pill = schema.blocks.find((b) => b.type === "pill_glass")!.settings.map((f) => f.id)
  check("Pill & Glassmorphism: the export's place under the announcement bars", pill.includes("header_pill_place") && pill.includes("header_pill_bars"))
  const copy = JSON.stringify(schema.settings.map((f) => [f.label, f.info, f.content, f.options?.map((o) => o.label)]))
  check("no AI words or em dashes, no Shopify in the copy", !/\b(unlock|elevate|seamless|powerful|effortless|supercharge|transform)/i.test(copy) && !copy.includes("—") && !/Shopify/.test(copy))
  check("the SVG settings stay a textarea that takes an address too (drawn as a sanitised picture)", ["logo_svg", "logo_svg_mobile", "logo_svg_transparent"].every((id) => field(id)?.type === "textarea") && !/One line, paste/.test(copy))
}

console.log("\nThe export's header features, drawn the Storelib way\n")
{
  check("Header design (export): its four values become four of the six layouts", /case section_st\.header_design\s+when 'left_one'\s+assign hs_design = 'left'\s+when 'center_one'\s+assign hs_design = 'center'\s+when 'left_two'\s+assign hs_design = 'two_rows'\s+when 'center_two'\s+assign hs_design = 'center_below'/.test(header))
  check("one two row engine: the export's second copy (data-two-line, hs-menubar-bg) is not drawn", !header.includes("data-two-line") && !header.includes("hs-menubar-bg") && !header.includes("hs_two_line"))
  check("the export's sticky width (a width that eases) is not drawn: the sticky logo shrinks by transform only", !header.includes("transition: width .3s ease"))
  check("one More engine: the export's script only for Shrink and Wrap (data-menu-overflow), More measured before the first paint", /\{%- if section_st\.menu_overflow == 'shrink' or section_st\.menu_overflow == 'wrap' %\}[\s\S]{0,200}data-menu-overflow=/.test(header) && code(M + "snippets/horizontal-menu.liquid").includes("section_st.menu_overflow != 'shrink' and section_st.menu_overflow != 'wrap'"))
  check("Header icons: the export's icon set draws the three lines; Two lines and the word stay", code(M + "snippets/toggle-menu.liquid").includes("{% render 'header-icon', name: 'menu', style: section.settings.icon_style, size: 22 %}") && code(M + "snippets/toggle-menu.liquid").includes("'lines_short'"))
  const logo = code(M + "snippets/logo.liquid")
  check("logo snippet: SVG code still goes through logo-svg (a sanitised picture), never printed inline", logo.includes("render 'logo-svg'") && !/\{\{\s*svg_main\s*\}\}/.test(logo))
  check("logo snippet: the export's names (logo, svg, text) are read when the round 70 ones are not given", logo.includes("if logo != blank or logo_mobile != blank or logo_transparent != blank or svg != blank"))
  const sticky = code(M + "snippets/header-sticky-controller.liquid")
  check("sticky: round 69's engine, writing the names the export's pages read", sticky.includes("setVar(html, '--header-stack-top', px);") && sticky.includes("setVar(html, '--header-offset',") && sticky.includes("s.settleUntil = now + 500"))
  check("sticky css: what is pinned under the header moves up while it is out (the export's rule)", code(M + "assets/header-sticky.css").includes("html[data-header-hidden] :is(.facets-toolbar"))
}

console.log("\nA header of normal height (header-layout.css)\n")
{
  check("the logo's room: its Logo height, else Header height less 8px above and below", css.includes("--hs-logo-cap: var(--hs-logo-height, calc(var(--header-height-desktop) - 16px));"))
  check("its box is the logo drawn in that room: the width slider, 36vw or the room times its shape, the least", css.includes("--hs-logo-draw-w: min(var(--hs-logo-width, 120px), 36vw, calc(var(--hs-logo-cap) * var(--hs-logo-ratio, 1000)));"))
  check("the bar grows only with --hs-logo-grow (a Logo height), never for a width or for padding", css.includes("* var(--hs-logo-grow, 0));") && !/--hs-logo-need: calc\(min\(var\(--hs-logo-width/.test(css))
  const lh = field("logo_height")!, lhm = field("logo_height_mobile")!
  check("Logo height sliders: 0 by default (the saved headers keep their look), desktop and mobile", lh.type === "range" && lh.default === 0 && lh.min === 0 && lhm.default === 0 && (lh.max! - lh.min!) / lh.step! <= 101 && (lhm.max! - lhm.min!) / lhm.step! <= 101)
  const vis = (id: string, s: Record<string, unknown>) => conditionHolds(field(id)!.visible_if!, { section: { settings: s } })
  check("the width slider shows while no Logo height is set", vis("logo_width_desktop", { logo_height: 0 }) && !vis("logo_width_desktop", { logo_height: 80 }) && vis("logo_width_mobile", { logo_height_mobile: 0 }) && !vis("logo_width_mobile", { logo_height_mobile: 60 }))
  const live = code(M + "assets/live-header.js")
  check("the builder drags Logo height at once", live.includes("case 'logo_height':") && live.includes("prop(S, '--hs-logo-grow', h > 0 ? '1' : '')"))
}

console.log("\nThe installed themes' fix stops growing the bar\n")
{
  const page = (extra: string) => `<html><head></head><body><div id="shopify-section-hdr" class="shopify-section section-header"><style>#shopify-section-hdr { --header-height-desktop: 64px; --header-height-mobile: 56px;${extra} }</style><header class="header relative section" data-section-id="hdr" data-sticky="always"><header-inner class="logo-position"><div class="header__logo text-center text-left-1025 inline-flex align-center"><a><img class="header__normal-logo" width="300" height="100"></a></div><div class="header__menu"></div></header-inner></header></div></body></html>`
  const old = withHeaderLogoFix(page(""))
  check("files from before round 71: no height touched, only the logo's box", !old.includes("--hs-row1-h") && !old.includes("--hs-logo-need") && old.includes("calc((var(--header-height-desktop) - 16px) * 2.9851)"))
  const r71 = withHeaderLogoFix(page(" --hs-logo-box-height: var(--hs-row1-h, 64px);"))
  check("round 71's files: --hs-logo-need 0 on desktop and phones, so the bar is Header height", (r71.match(/--hs-logo-need: 0px !important;/g) ?? []).length === 2)
  const now = withHeaderLogoFix(page(" --hs-logo-max-height: var(--hs-logo-cap, 48px);"))
  check("round 72's files: left as they are", now === page(" --hs-logo-max-height: var(--hs-logo-cap, 48px);"))
}

void (async () => {
console.log("\nDrawn by the compat engine (Creator Landing)\n")
const imported = await importTemplate("materia/creator")
const saved = new WeakMap<object, Record<string, unknown>>()
function built(patch: Record<string, unknown>) {
  const b = auditSite(imported, "creator", false, { own: true })
  for (const p of Object.values(b.site.pages as unknown as Record<string, { type: string; settings: Record<string, unknown> }[]>)) for (const s of p) if (s.type === "theme-header") {
    if (!saved.has(s)) saved.set(s, { ...s.settings })
    s.settings = { ...saved.get(s)!, ...patch }
  }
  return b
}
const draw = async (patch: Record<string, unknown>) => String((await answer(built(patch).site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })).body)
{
  /* Round 72: the merged header has 126 settings and 12 group headings; the builder used to keep the first 120 entries (LIMITS.settingsPerSchema), which cut off Header actions, Country & language and Advanced spacing. */
  const panel = editorSchemaOf(imported, "theme-header").schema?.fields.map((f) => f.id) ?? []
  check("the builder's Header panel holds every setting, the last group included", ["reveal", "icon_spacing_mobile", "show_language", "section_margin_bottom_mobile"].every((id) => panel.includes(id)) && panel.length >= ids.length, { panel: panel.length, ids: ids.length })
  const plain = await draw({})
  check("saved settings: no Logo height printed, the width slider's own width", !plain.includes("--hs-logo-height:") && !plain.includes("--hs-logo-grow:") && /--hs-logo-width: \d+px;/.test(plain) && plain.includes("--hs-logo-cap"))
  const tall = await draw({ logo_height: 90, logo_height_mobile: 60 })
  check("Logo height 90 / 60: printed with grow, the width left to the shape", tall.includes("--hs-logo-height: 90px;") && tall.includes("--hs-logo-grow: 1;") && tall.includes("--hs-logo-height-mobile: 60px;") && tall.includes("--hs-logo-grow-mobile: 1;") && tall.includes("--hs-logo-width: 9999px;"))
  const beside = await draw({ logo_text_beside: true, logo_text: "Studio" })
  check("Show text next to the logo: the text beside the picture", /class="header__logo-beside header-color heading-style"[^>]*>Studio<\/span>/.test(beside))
  const design = await draw({ header_design: "center_two", logo_position: "left" })
  check("the export's Header design saved as center_two draws Logo centered, navigation underneath", design.includes('data-design="center_below"'))
  const wrap = await draw({ menu_overflow: "wrap" })
  check("When links don't fit > Second row: the export's script takes the header, no More drawn", wrap.includes('data-menu-overflow="wrap"') && !/<li[^>]*\sdata-hs-more\b/.test(wrap))
  check("More (the default): no data-menu-overflow, the export's script stands aside", !plain.includes("data-menu-overflow"))
}

console.log("\nIn Chromium: the bar's height and the logo's box\n")
{
  const puppeteer = (await import("puppeteer-core")).default
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox"] })
  const SVG3 = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><rect width="300" height="100" fill="#1d3557"/></svg>'
  const measure = async (patch: Record<string, unknown>, width: number) => {
    const { base, server } = await serve(built(patch), join("scripts", "theme-templates", "products", "creator"))
    const page = await browser.newPage()
    try {
      await page.setViewport({ width, height: 900, isMobile: width < 700, hasTouch: width < 700 })
      await page.goto(base + "/", { waitUntil: "load", timeout: 60000 }).catch(() => {})
      await new Promise((r) => setTimeout(r, 300))
      return await page.evaluate(() => {
        const h = document.querySelector("header.header")!.getBoundingClientRect()
        const img = [...document.querySelectorAll("header-inner > .header__logo img")].find((el) => (el as HTMLElement).getBoundingClientRect().width > 0) as HTMLImageElement
        const b = img.getBoundingClientRect()
        return { h: Math.round(h.height * 10) / 10, w: Math.round(b.width * 10) / 10, lh: Math.round(b.height * 10) / 10, x: Math.round(b.left * 10) / 10, top: b.top - h.top, bottom: h.bottom - b.bottom }
      })
    } finally { await page.close(); server.close() }
  }
  try {
    for (const width of [390, 1440]) {
      const mobile = width < 1025
      const wKey = mobile ? "logo_width_mobile" : "logo_width_desktop"
      const hKey = mobile ? "logo_height_mobile" : "logo_height"
      const common = { logo_svg: SVG3, logo_svg_mobile: "", logo_image: "", header_height: 64, header_height_mobile: 56, logo_position: "left", logo_position_mobile: "left" }
      const H = mobile ? 56 : 64
      const rows = []
      for (const lw of mobile ? [60, 120, 160, 230] : [60, 120, 240, 396]) rows.push({ lw, ...(await measure({ ...common, [wKey]: lw }, width)) })
      check(`${width}: a 3:1 logo from width ${rows[0].lw} to ${rows[rows.length - 1].lw}: the header stays ${H}px`, rows.every((r) => r.h === H), rows.map((r) => r.h))
      check(`${width}: the logo grows with the slider until it fills Header height less 16px, then stops (never squeezed out of shape)`, rows.every((r) => Math.abs(r.w / r.lh - 3) < 0.05 && r.lh <= H - 16 + 0.5) && rows[rows.length - 1].lh >= H - 16 - 0.5, rows)
      check(`${width}: its left edge never moves (no sideways slide)`, rows.every((r) => Math.abs(r.x - rows[0].x) <= 1), rows.map((r) => r.x))
      const tall = await measure({ ...common, [wKey]: 120, [hKey]: 100 }, width)
      const room = mobile ? width * 0.42 : width * 0.36
      const want = Math.min(100, room / 3)
      check(`${width}: Logo height 100: the logo ${Math.round(want)}px tall, the bar its height plus 16px`, Math.abs(tall.lh - want) <= 1 && Math.abs(tall.h - Math.max(H, want + 16)) <= 1, tall)
      const fits = await measure({ ...common, [wKey]: 120, [hKey]: H - 16 }, width)
      check(`${width}: Logo height ${H - 16} (the room): the bar stays ${H}px`, fits.h === H && Math.abs(fits.lh - (H - 16)) <= 1, fits)
    }
  } finally { await browser.close() }
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
})()
