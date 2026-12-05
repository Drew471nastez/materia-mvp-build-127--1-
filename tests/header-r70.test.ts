/**
 * ===========================================================================
 *  ROUND 70: MATERIA'S HEADER, UNIVERSAL ACROSS EVERY TEMPLATE
 * ===========================================================================
 *   npx tsx tests/header-r70.test.ts
 *
 * The owner: a pill shaped header with a little glassmorphism "in all themes
 * universally"; the logo settings moved from the theme settings into the
 * Header (desktop, mobile and transparent pictures, three optional SVGs drawn
 * safely, logo text, desktop, sticky and mobile widths), each shown by
 * device and header state; the Header's settings in his order (General,
 * Logo, Navigation, Header icons, Spacing and appearance, Mobile settings);
 * a header design selector with six layouts; sticky on scroll up as smooth
 * as Minimog's. Existing stores keep their logos.
 *
 * Here the files and the compat engine's own drawing (no browser). Browser
 * halves, with the numbers: scripts/check-header-r70.ts (settings, layouts,
 * sticky, pill, logos) and scripts/check-header-logos-r70.ts (every
 * template's saved logo against the old files).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { logoOf } from "../scripts/check-header-logos-r70"
import { answer } from "@/lib/storelib-theme/compat/site"
import { THEME_MOTION_FIX_HEAD } from "@/lib/storelib-theme/compat/theme-motion-fix"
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
type Field = { type: string; id?: string; content?: string; label?: string; info?: string; default?: unknown; visible_if?: string; options?: { value: string; label: string }[] }
const schema = JSON.parse(header.slice(header.indexOf("{% schema %}") + 12, header.indexOf("{% endschema %}"))) as { settings: Field[]; blocks: { type: string; settings: Field[] }[]; presets: { settings?: Record<string, unknown> }[] }
const ids = schema.settings.filter((f) => f.id).map((f) => f.id!)
const groupOf = (id: string) => { let g = ""; for (const f of schema.settings) { if (f.type === "header") g = f.content!; if (f.id === id) return g } return null }

console.log("\nThe Header's settings, in the owner's order\n")
{
  const heads = schema.settings.filter((f) => f.type === "header").map((f) => f.content)
  /* Changed on purpose (r72): the owner's export organises the Header in twelve groups; every setting of round 70 sits in the one that names it. */
  check("the export's groups: Logo, Colours, Design & layout, Sticky header, Transparent homepage header, Menus, Dropdowns & mega menus, Menu font, Mobile menu, Header actions, Country & language, Advanced spacing", JSON.stringify(heads) === JSON.stringify(["Logo", "Colours", "Design & layout", "Sticky header", "Transparent homepage header", "Menus", "Dropdowns & mega menus", "Menu font", "Mobile menu", "Header actions", "Country & language", "Advanced spacing"]), heads)
  check("no id twice", new Set(ids).size === ids.length)
  /* Every id the header had before round 70 is still there: a saved value is never dropped. */
  const before = ["color_scheme", "logo_width_desktop", "logo_width_mobile", "logo_position", "logo_position_mobile", "logo_gap_mobile", "logo_custom_position", "logo_offset_x", "logo_offset_x_mobile", "separator_line", "section_width", "header_height", "header_height_mobile", "mega_menu", "menu_hover_style", "menu_link_color", "icon_color", "icon_hover_color", "icon_color_menu_button", "menu_hover_color", "menu_link_spacing", "dropdowns_animation", "dropdowns_speed", "dropdowns_smoothness", "uppercase_first", "redirect_to_link", "menu_dropdown_tinted_bg", "dropdown_width", "dropdown_padding", "dropdown_link_spacing", "dropdown_radius", "dropdown_shadow", "mega_column_gap", "mega_column_dividers", "mega_card_radius", "mega_card_label", "mega_card_label_bg", "mega_card_label_color", "enable_custom_fonts", "menu_custom_font", "menu_font_size", "menu_font_weight", "show_search", "show_account_icon", "show_shopping_cart", "show_wishlist_icon", "actions_as_text", "action_text_size", "action_text_weight", "icon_spacing", "icon_spacing_mobile", "show_currency", "show_language", "localization_in_menu_only", "sticky_header_type", "sticky_header_mobile", "transparent_header", "transparent_on_mobile", "disable_white_fill_on_hover", "transparent_text_icon_color", "transparent_text_hover_color", "transparent_hover_fill_color", "transparent_bottom_border", "transparent_bottom_border_color", "menu_tab", "collection_list", "menu_mobile_title_type", "menu_mobile_custom_logo", "menu_mobile_logo_height", "menu_mobile_color", "menu_mobile_background", "menu_mobile_dividers", "menu_mobile_chevrons", "reset_spacing", "section_margin_top_desktop", "section_margin_bottom_desktop", "section_margin_top_mobile", "section_margin_bottom_mobile"]
  const lost = before.filter((id) => !ids.includes(id))
  check(`all ${before.length} ids from before are kept`, lost.length === 0, lost)
  /* Changed on purpose (r72): the groups of the owner's export. */
  const want: Record<string, string[]> = {
    Logo: ["logo_text", "logo_image", "logo_image_mobile", "logo_image_transparent", "logo_svg", "logo_svg_mobile", "logo_svg_transparent", "logo_width_desktop", "logo_height", "logo_width_sticky", "logo_width_mobile", "logo_height_mobile", "logo_text_beside"],
    Colours: ["color_scheme", "menu_color_scheme", "separator_line", "separator_width", "separator_color"],
    "Design & layout": ["logo_position", "header_style", "menu_alignment", "menu_bar_height", "section_width", "header_height", "header_height_mobile", "mobile_layout", "logo_position_mobile"],
    "Sticky header": ["sticky_header_type", "sticky_header_mobile", "sticky_shadow"],
    "Transparent homepage header": ["transparent_header", "transparent_on_mobile"],
    Menus: ["mega_menu", "mobile_menu", "secondary_menu", "menu_overflow", "menu_more_label", "redirect_to_link"],
    "Dropdowns & mega menus": ["dropdown_width", "mega_column_gap"],
    "Menu font": ["enable_custom_fonts", "menu_custom_font"],
    "Mobile menu": ["mobile_menu_from", "menu_icon_style", "menu_mobile_title_type"],
    "Header actions": ["icon_style", "show_search", "search_style", "show_account_icon", "account_opens", "show_wishlist_icon", "show_shopping_cart"],
    "Advanced spacing": ["reset_spacing"],
  }
  for (const [g, list] of Object.entries(want)) {
    const wrong = list.filter((id) => groupOf(id) !== g)
    check(`${g}: ${list.join(", ")}`, wrong.length === 0, wrong.map((id) => `${id} in ${groupOf(id)}`))
  }
  const design = schema.settings.find((f) => f.id === "logo_position")!
  check("Header design: the six layouts, with Left and Center keeping their saved values", design.label === "Header design" && JSON.stringify(design.options!.map((o) => o.value)) === JSON.stringify(["left_inline", "left", "center_split", "center_below", "center", "two_rows"]) && design.default === "left", design.options)
  check("Header design names say what they draw", JSON.stringify(design.options!.map((o) => o.label)) === JSON.stringify(["Logo left, navigation alongside", "Logo left, navigation centered", "Logo centered, split navigation", "Logo centered, navigation underneath", "Logo centered with secondary navigation", "Two rows"]))
  /* Changed on purpose (r70): the owner, "not all the themes and headers should be pill shape, only the template I told you" (Cutroom): a new header comes as the bar too; the pill is an option. */
  check("Header style: bar by default, and a new header comes as the bar too", schema.settings.find((f) => f.id === "header_style")?.default === "bar" && schema.presets.every((p) => p.settings?.header_style !== "pill"))
  const copy = JSON.stringify(schema.settings.map((f) => [f.label, f.info, f.content, f.options?.map((o) => o.label)]))
  check("no AI words or em dashes in the copy", !/\b(unlock|elevate|seamless|powerful|effortless|supercharge|transform)/i.test(copy) && !copy.includes("—"))
  /* The pill block's own switch steps aside under the pill style; its tuning shows for either. */
  const pill = schema.blocks.find((b) => b.type === "pill_glass")!.settings
  const vis = (id: string, section: Record<string, unknown>, block: Record<string, unknown>) => conditionHolds(pill.find((f) => f.id === id)!.visible_if!, { section: { settings: section }, block: { settings: block } })
  check("Pill & Glassmorphism: its pill switch hides under Header style > pill, its size shows", !vis("header_pill_enable", { header_style: "pill" }, {}) && vis("header_radius", { header_style: "pill" }, { header_pill_enable: false }) && vis("header_radius", { header_style: "bar" }, { header_pill_enable: true }) && !vis("header_radius", { header_style: "bar" }, { header_pill_enable: false }))
}

console.log("\nThe logo settings moved, the old ones still read\n")
{
  const global = JSON.parse(code(M + "config/settings_schema.json")) as { settings?: Field[] }[]
  const all = global.flatMap((g) => g.settings ?? [])
  for (const id of ["logo", "mobile_logo", "logo_on_transparent", "desktop_logo_width", "mobile_logo_width"]) {
    const f = all.find((x) => x.id === id)
    /* Changed on purpose (r70 merge): the global settings lane shows an old logo setting only on a store that still holds a value in it, so it can be cleared. */
    check(`Theme settings > ${id}: kept for its saved value, shown only while it holds one`, !!f && (f.visible_if === "{{ false }}" || f.visible_if === `{{ section.settings.${id} }}` || f.visible_if === "{{ section.settings.logo or section.settings.mobile_logo }}"))
  }
  /* Changed on purpose (r72): the export's own logo ids (header_logo, header_logo_mobile, header_logo_transparent) are read too, between the round 70 ones and Theme settings. */
  check("the header reads each new logo over the old one", header.includes("assign logo_img_d = section_st.logo_image | default: section_st.header_logo | default: settings.logo | default: settings.mobile_logo") && header.includes("assign logo_img_t = section_st.logo_image_transparent | default: section_st.header_logo_transparent | default: settings.logo_on_transparent"))
  check("a phone logo left in Theme settings never shows beside a new desktop logo picked in the header", /if logo_img_m == blank and logo_own_d == false\s+assign logo_img_m = settings\.mobile_logo/.test(header))
  const svg = code(M + "snippets/logo-svg.liquid")
  check("SVG logos are drawn as pictures, carried as base64 (nothing can leave the attribute)", svg.includes("assign out = code | base64_encode | prepend: 'data:image/svg+xml;base64,'") && !/\{\{\s*svg\s*\}\}|\{\{\s*code\s*\}\}|\{\{\s*raw\s*\}\}/.test(svg))
  check("script and foreignObject are cut out, event attributes and outside addresses disarmed", svg.includes("'<script'") && svg.includes("'<foreignObject'") && svg.includes("onload,onerror") && svg.includes("replace: 'href=\"http', 'data-x-href=\"http'"))
  check("an address is only an https .svg with no quote, bracket or space", svg.includes("if head == 'https://'") && svg.includes("raw contains '\"' or raw contains '<'"))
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
{
  const plain = await draw({})
  check("the saved header draws as before: logo left, the theme's bar, no pill", /<header-inner class="logo-position grid logo-left /.test(plain) && !/<header\s+class="[^"]*\bis-pill\b/.test(plain) && plain.includes('data-design="left"'))
  for (const d of ["left_inline", "center_split", "center_below", "center", "two_rows"]) {
    const h = await draw({ logo_position: d, secondary_menu: "footer" })
    check(`${d}: drawn with its own class and attribute, no Liquid error`, h.includes(`logo-${d} `) && h.includes(`data-design="${d}"`) && !/Liquid (syntax )?error/i.test(h))
  }
  const split = await draw({ logo_position: "center_split" })
  check("split navigation: the main menu in two lists either side of the logo (2 and 2), no More", (split.match(/class="horizontal-list hs-split--1/g) ?? []).length === 1 && (split.match(/hs-split--2/g) ?? []).length === 1 && split.includes("data-hs-split") && !/<li[^>]*\sdata-hs-more\b/.test(split), { one: (split.match(/class="horizontal-list hs-split--1/g) ?? []).length, two: (split.match(/hs-split--2/g) ?? []).length, more: /<li[^>]*\sdata-hs-more\b/.test(split) })
  const below = await draw({ logo_position: "center_below", secondary_menu: "footer" })
  check("navigation underneath: the secondary menu at the start of the top row, the menu bar below", below.includes("hs-secondary hs-secondary--start") && below.includes("header__menu hs-menu-bar"))
  const rows = await draw({ logo_position: "two_rows", secondary_menu: "footer", menu_bar_own_scheme: true, menu_color_scheme: "scheme-2b5c6c91-201d-4fb1-aba3-e6d562656976", menu_alignment: "right", menu_bar_height: 56 })
  check("two rows: the menu bar in its own colour scheme, its height and alignment", rows.includes("hs-menu-bar color-scheme-2b5c6c91-201d-4fb1-aba3-e6d562656976 gradient") && rows.includes("--hs-row2-h: 56px;--hs-menu-justify: flex-end;"))
  check("secondary links also close the phone menu", rows.includes("hs-secondary-drawer"))
  const mobile = await draw({ mobile_menu: "footer" })
  const drawer = mobile.slice(mobile.indexOf("navigation__menu-content-mobile"))
  const desk = mobile.slice(0, mobile.indexOf("navigation__menu-content-mobile"))
  check("Mobile menu: the drawer lists its own menu (More: Questions), the desktop keeps the main one", /Questions/.test(drawer) && !/>\s*Questions\s*</.test(desk.slice(desk.indexOf("<header"))))
  const pill = await draw({ header_style: "pill" })
  check("pill style: on every page, with its glass layer, on phones too", /\bis-pill pill-glass\b/.test(pill) && pill.includes("header-glass-blur--pill") && /\bis-pill pill-glass\b/.test(await draw({ header_style: "pill" }, "/collections/all")) && pill.includes("data-pill-style"))
  check("the glass: the scheme's background at 78% over an 18px blur, solid without backdrop-filter, a hairline and a soft shadow", pill.includes("color-mix(in srgb, var(--color-background, #fff) 78%, transparent)") && pill.includes("backdrop-filter: blur(18px) saturate(170%)") && pill.includes("@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))") && pill.includes("box-shadow: 0 12px 32px -14px"))
  check("a pill that does not float keeps its room on the page (no section under it)", pill.includes("height: auto !important;") && !pill.includes("data-pill-float"))
  const floating = await draw({ header_style: "pill", transparent_header: true })
  check("over a transparent home page the pill floats, and is never the see-through bar", floating.includes("data-pill-float") && !/class="header [^"]*\btransparent\b/.test(floating))
  const legacy = await draw({}, "/")
  check("the Pill & Glassmorphism block's own pill (Cutroom) is drawn as before: not the pill style", !legacy.includes("data-pill-style"))
  const icons = await draw({ menu_icon_style: "text", mobile_layout: "logo_first", mobile_menu_from: "right" })
  check("Mobile menu as the word, Logo, icons, menu, the drawer from the right", icons.includes('class="nav-toggle__text"') && icons.includes('data-m-layout="logo_first"') && icons.includes('data-mm-from="right"'))
  const lines = await draw({ menu_icon_style: "lines_short" })
  check("two lines", lines.includes('<rect x="1" y="9" width="13" height="2" rx="1"/>'))
  const sep = await draw({ separator_line: "all-page", separator_width: 3, separator_color: "#112233" })
  check("bottom border: its thickness and colour", sep.includes("--hs-sep-w: 3px;") && sep.includes("--hs-sep-c: #112233;") && sep.includes(" data-sep"))
  const sticky = await draw({ logo_sticky_resize: true, logo_width_sticky: 60, logo_width_desktop: 150, sticky_shadow: true })
  check("sticky logo width: a scale of the desktop width (60 / 150), a shadow while stuck", sticky.includes("--hs-logo-sticky-scale: 0.4;") && sticky.includes(" data-logo-sticky") && sticky.includes(" data-sticky-shadow"))

  const RED = '<svg viewBox="0 0 100 30"><rect width="100" height="30" fill="#d11"/></svg>'
  const BAD = '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 30" onload="alert(1)"><script>alert(2)</script><foreignObject><iframe src="https://x.example"></iframe></foreignObject><image href="https://x.example/a.png"/><a href="javascript:alert(3)"><rect width="100" height="30"/></a></svg>'
  const logos = await draw({ logo_text: "Ines", logo_image: "shopify://shop_images/creator-book.webp", logo_svg_mobile: RED, logo_svg_transparent: BAD, transparent_header: true, transparent_on_mobile: true })
  const lo = logoOf(logos)
  check("the desktop picture (desktop only), the mobile SVG, the transparent SVG", /img header__normal-logo header__normal-logo--desktop-only .*creator-book/.test(lo) && /img header__mobile-logo header__svg-logo data:image\/svg\+xml;base64,/.test(lo) && /img header__transparent-logo header__svg-logo data:image\/svg\+xml;base64,/.test(lo), lo)
  const t = /class="header__transparent-logo header__svg-logo"/.test(logos) ? Buffer.from(/src="data:image\/svg\+xml;base64,([^"]+)"\s+class="header__transparent-logo/.exec(logos)?.[1] ?? "", "base64").toString("utf8") : ""
  check("the transparent SVG drawn has no script, foreignObject, event attribute or outside address", !!t && !/<script|<foreignObject|\son[a-z]+=|\shref="(https?:|javascript)/i.test(t) && t.includes('viewBox="0 0 100 30"'), t)
  check("the SVG holds its height before it decodes (from its viewBox)", /width="120"\s+height="36"/.test(logos.slice(logos.indexOf("header__mobile-logo header__svg-logo") - 600)))
  check("an SVG address that is not https .svg is left out", !logoOf(await draw({ logo_svg: "javascript:alert(1).svg" })).includes("svg-logo") && logoOf(await draw({ logo_svg: "https://cdn.example.com/logo.svg" })).includes("https://cdn.example.com/logo.svg"))
  const named = await draw({ logo_text: "Ines Studio" })
  /* Changed on purpose (r75): the owner's export names the logo link by what it shows (WCAG 2.5.3), its picture's alt, with no aria-label of its own. */
  check("logo text names the logo (its alt, which names the link) where a picture shows", logoOf(named).includes("alt=Ines Studio") && !/<a\b[^>]*class="logo-img[^"]*"[^>]*aria-label=/.test(named))
}

console.log("\nRound 69's sticky fixes are kept\n")
{
  const controller = code(M + "snippets/header-sticky-controller.liquid")
  /* Changed on purpose (round 82): the width is read only once the page is measured (scrolled or loaded), so reading it no longer restyles a page still arriving; the settle is the same. */
  check("a change of width settles for 500ms and never hides the bar", /if \(measured && s\.vw !== innerWidth\) \{ if \(s\.vw != null\) s\.settleUntil = now \+ 500; s\.vw = innerWidth; \}/.test(controller))
  check("the pill on phones sticks for the pill style too", controller.includes("{%- if pill_mobile or pgs.header_pill_mobile %}") && header.includes("{% render 'header-sticky-controller', pgs: pgs, pill_mobile: pill_on_mobile %}"))
  check("installed themes keep the phone pill fix in the head (PILL_PHONE_STICKY_CSS)", THEME_MOTION_FIX_HEAD.includes("data-sl-pill-sticky"))
  const layout = code(M + "assets/header-layout.css")
  check("the sticky logo shrinks by transform only (nothing beside it moves)", /\.header-sticky > header\.header\[data-logo-sticky\] \.header__logo > :is\(a, h1\) \{\s*transform: scale\(var\(--hs-logo-sticky-scale, 1\)\);/.test(layout) && layout.includes("@media (prefers-reduced-motion: reduce)"))
  check("the menu bar reaches the edges with a shadow, never widening the page", layout.includes("box-shadow: 0 0 0 100vmax var(--color-background);") && layout.includes("clip-path: inset(0 -100vmax);"))
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
})()
