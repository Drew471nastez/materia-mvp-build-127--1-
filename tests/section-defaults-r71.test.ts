/**
 * ROUND 71 (t2): EVERY SECTION'S DEFAULT STATE. WORDS YOU CAN READ, AND SOMETHING TO SEE.
 *
 * The owner: sections added from Add a section, by the AI or in a template showed white words on white (Margin's
 * About: eyebrow and heading visible only when selected), and some drew nothing: Studio hero a plain grey card,
 * Boutique Rail an empty rail, "Templates that stay tidy" empty below its buttons, Logo row empty.
 *
 *   CARD GROUND     a card is painted in the page's own background (the theme's first colour scheme), what a section
 *                   with no fill of its own lands on on the canvas and the site. It was the library's white, so a section
 *                   made for a dark page was invisible in its own theme's library.
 *   ENTRANCES       the library's frames run no script and froze motion with `animation: none`, which also dropped the
 *                   state a "rise in" ends in: words that start at opacity 0 stayed there (Studio hero). Every animation
 *                   is now at its end (zero length, once), and nothing moves.
 *   PREVIEW MODE    the library's page is Shopify's section picker preview (request.visual_preview_mode): Materia shows
 *                   what its scripts would reveal (mt-preview), Boutique Rail's garments hang instead of waiting to drop.
 *   LIGHT PAGES     a video sales letter section "As designed" is light words for a dark page; with no background of its
 *                   own on a light page it follows the page's colour scheme (vsl-frame). Its own template is unchanged.
 *   PLACEHOLDERS    Studio hero's empty picture is the theme's placeholder scene in the section's own colours, not a flat
 *                   grey; the Templates opening shows a placeholder where its picture goes.
 *   MEASURED        scripts/check-section-defaults-r71.ts: every preset of every section, in a light, a dark and two
 *                   templates with schemes of their own, as a library card and added to a real page, in Chromium:
 *                   words under 3:1 against what is painted behind them, blank and hollow sections.
 *
 *   npx tsx tests/section-defaults-r71.test.ts
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { libraryCardBackground, libraryPage, libraryThemeOptions, previewDocument, previewSectionFor, sectionMarkup, sheetDocument } from "@/components/website-builder/compat/compat-section-preview"
import { themeOfInstall } from "@/lib/storelib-theme/compat/page"
import type { CompatPage, CompatTheme } from "@/lib/storelib-theme/compat/theme"
import type { SectionSchema } from "@/lib/website-builder/types"
import { importTemplate, type ImportedTemplate } from "../scripts/theme-templates/site"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) passed++
  else failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `  ${JSON.stringify(detail)}`}`)
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

const themes = new Map<string, { t: ImportedTemplate; theme: CompatTheme }>()
async function load(id: string) {
  let hit = themes.get(id)
  if (!hit) {
    const t = await importTemplate(`materia/${id}`)
    hit = { t, theme: themeOfInstall(t.files, t.theme.settings, libraryThemeOptions("probe", t.files, () => "probe")) }
    themes.set(id, hit)
  }
  return hit
}
function card(theme: CompatTheme, rows: Record<string, string>, type: string, page: CompatPage = libraryPage()): string {
  const schema = theme.schemaOf("sections", type) as unknown as SectionSchema
  return sectionMarkup(theme, page, previewSectionFor(type, 0, schema), rows, 1200, 800).replace(/\s+/g, " ")
}
const frameOf = (html: string) => html.match(/<div data-own-font class="(vsl[^"]*)" style="([^"]*)"/) ?? ["", "", ""]

console.log("\nA CARD IS PAINTED IN THE PAGE'S OWN BACKGROUND")
{
  const light = await load("notionsite")
  const dark = await load("soundpacks")
  check("a light theme: its page white", libraryCardBackground(light.theme) === "rgb(255, 255, 255)", libraryCardBackground(light.theme))
  check("a dark theme: its page dark (soundpacks #0b0b0c)", libraryCardBackground(dark.theme) === "rgb(11, 11, 12)", libraryCardBackground(dark.theme))
  const { html } = sheetDocument(dark.theme, libraryPage(), dark.t.files, 1200, 800)
  check("the sheet paints every card with it, in the cards' own first layer", /body>sl-card\[data-sl-card\]\{background-color:rgb\(11, 11, 12\)!important\}/.test(html))
  const bare = themeOfInstall({}, {}, libraryThemeOptions("i", {}, () => "v"))
  check("a theme that names no page colour: none (the library's white)", libraryCardBackground(bare) === null)
}

console.log("\nEVERY ENTRANCE AT ITS END, NOTHING MOVING")
{
  const { t, theme } = await load("notionsite")
  const schema = theme.schemaOf("sections", "merch-hero") as unknown as SectionSchema
  const doc = previewDocument(theme, libraryPage(), previewSectionFor("merch-hero", 0, schema))
  const style = doc.match(/<style data-storelib-preview>([\s\S]*?)<\/style>/)?.[1] ?? ""
  check("no `animation: none` on everything (it dropped where a fade in ends: opacity 0)", !/\*,\*::before,\*::after\{animation:none/.test(style))
  check("every animation zero long, once, from the start", /animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important/.test(style))
  check("still no transition", /transition:none!important/.test(style))
  check("(why) Studio hero's words start at opacity 0 and rise in, forwards", /opacity: 0; transform: translateY\(12px\);\s*animation: mhero-rise-[^;]*forwards/.test(read("theme-packages/materia/base/sections/merch-hero.liquid")))
  check("a rail's garments hang where no script drops them (installed themes too)", /\[data-drop\] \.brail__g\{opacity:1!important;transform:none!important\}/.test(style))
  void t
}

console.log("\nTHE LIBRARY'S PAGE IS THE SECTION PICKER'S PREVIEW")
{
  const { t, theme } = await load("notionsite")
  check("libraryPage: visualPreview", libraryPage().visualPreview === true && libraryPage().designMode === true)
  const { html } = sheetDocument(theme, libraryPage(), t.files, 1200, 800)
  check("Materia's <html> carries mt-preview in the library", /<html\b[^>]*class="[^"]*\bmt-preview\b/.test(html))
  const canvas = sheetDocument(theme, { ...libraryPage(), visualPreview: undefined } as CompatPage, t.files, 1200, 800).html
  check("and not on a page that is not a preview (canvas, site)", !/<html\b[^>]*class="[^"]*\bmt-preview\b/.test(canvas))
  check("Boutique Rail: garments hang in a preview", /html\.mt-preview #shopify-section-\{\{ sid \}\} \[data-drop\] \.brail__g \{ opacity: 1; transform: none; \}/.test(read("theme-packages/materia/base/sections/boutique-rail.liquid")))
  const rail = card(theme, t.files, "boutique-rail")
  check("Boutique Rail's default: eight sample garments, real photographs", (rail.match(/brail-sample-\d-side\.webp/g) ?? []).length === 8)
}

console.log("\nA VIDEO SALES LETTER SECTION ON A LIGHT PAGE")
{
  const light = await load("notionsite")
  for (const type of ["vsl-split", "vsl-logos", "vsl-hero"]) {
    const [, cls, style] = frameOf(card(light.theme, light.t.files, type))
    check(`${type} on a white page follows the page's scheme: dark words, white surface`, /\bvsl--scheme\b/.test(cls) && /--vsl-ink-rgb: var\(--color-heading-rgb\)/.test(style) && /--vsl-surface-rgb: 255, 255, 255/.test(style), { cls, style })
  }
  const vsl = await load("vsl")
  for (const type of ["vsl-split", "vsl-logos", "vsl-hero"]) {
    const [, cls] = frameOf(card(vsl.theme, vsl.t.files, type))
    check(`${type} in its own dark template: as designed, unchanged`, !/\bvsl--scheme\b/.test(cls), cls)
  }
  const snippet = read("theme-packages/materia/base/snippets/vsl-frame.liquid")
  check("over its own colour or picture it stays as designed", /vf\.background_image != blank[\s\S]*vf_own_bg = true[\s\S]*vf\.background_color != blank and vf\.background_color\.alpha != 0[\s\S]*if vf_own_bg == false/.test(snippet))
  check("the page's scheme is walked to (`| first` gives nothing for a list of schemes)", /for vf_s in settings\.color_schemes/.test(snippet) && !/color_schemes \| first/.test(snippet))
}

console.log("\nNO EMPTY PICTURE BOXES")
{
  const { t, theme } = await load("notionsite")
  const hero = card(theme, t.files, "merch-hero")
  check("Studio hero: not the flat grey rectangle", !hero.includes("fill=%22%23ececec%22/%3E%3C/svg%3E"))
  const src = decodeURIComponent((hero.match(/<img src="data:image\/svg\+xml,([^"]*)" data-placeholder/)?.[1] ?? "").replace(/&quot;/g, '"'))
  check("Studio hero: the theme's placeholder scene, in the section's own colours (#111 lines on #ececec)", src.startsWith("<svg") && /fill="rgb\(17,17,17\)" fill-opacity="\.35"/.test(src) && /<path/.test(src), src.slice(0, 160))
  const ws = card(theme, t.files, "workspace-hero")
  const media = ws.match(/<div class="wsh__media">([\s\S]*?)<\/div>/)?.[1] ?? ""
  check("Templates opening: a placeholder where its picture goes", /<svg data-ph[^>]*class="[^"]*wsh__ph-img/.test(media) || /<svg data-ph/.test(media), media.slice(0, 160))
  const dark = await load("soundpacks")
  const ph = decodeURIComponent((card(dark.theme, dark.t.files, "merch-hero").match(/<img src="data:image\/svg\+xml,([^"]*)" data-placeholder/)?.[1] ?? "").replace(/&quot;/g, '"'))
  check("on a dark theme the Studio hero placeholder keeps its own light ground (the words over it are the section's #111)", /fill="rgb\(227,227,227\)"/.test(ph), ph.slice(150, 320))
  check("the placeholder snippet finds the first scheme by walking the list", /for ph_s in settings\.color_schemes/.test(read("theme-packages/materia/base/snippets/placeholder-image.liquid")))
}

console.log("\nWORDS MADE FOR ONE KIND OF PAGE, ON THE OTHER")
{
  const dark = await load("soundpacks")
  const creator = await load("creator")
  const panel = (h: string) => h.match(/<div class="chh__panel" style="([^"]*)"/)?.[1] ?? null
  check("a light card on a dark scheme takes a dark ink (Creator hello on soundpacks)", /--color-heading: #141414/.test(panel(card(dark.theme, dark.t.files, "creator-hello")) ?? ""), panel(card(dark.theme, dark.t.files, "creator-hello")))
  check("in its own light template nothing is printed", panel(card(creator.theme, creator.t.files, "creator-hello")) === "")
  const ink = (h: string) => h.match(/\.space-clock-[^ ]+ \{[^}]*?color: (#[0-9a-f]{6});/i)?.[1]
  const light = await load("default")
  const space = await load("space")
  check("Space's white clock on a white page takes the page's heading colour", ink(card(light.theme, light.t.files, "space-clock")) === "#111111", ink(card(light.theme, light.t.files, "space-clock")))
  check("and stays white on Space's own dark page", ink(card(space.theme, space.t.files, "space-clock")) === "#ffffff")
  const faq = (h: string) => h.match(/pfq__heading \{[^}]*color: (#[0-9a-f]{6})/i)?.[1]
  check("a poster shop's dark words on a dark page take the page's heading colour (a transparent background is none)", faq(card(dark.theme, dark.t.files, "posters-faq")) === "#f3f3f4")
  const ph = decodeURIComponent((card(dark.theme, dark.t.files, "image-2").match(/src="data:image\/svg\+xml,([^"]*)"/)?.[1] ?? "").replace(/&quot;/g, '"'))
  check("a placeholder drawn in currentColor takes the ink in an <img> (it was black on a dark theme)", /fill-opacity="\.35" color="rgb\(161,161,168\)"/.test(ph), ph.slice(0, 260))
}

console.log("\nAN ADDED SECTION IS NEVER EMPTY ON THE CANVAS")
{
  const { t, theme } = await load("default")
  const base = libraryPage()
  const canvas = { ...base, visualPreview: undefined, themeDesignMode: false } as CompatPage
  const site = { ...base, visualPreview: undefined, designMode: false } as CompatPage
  const words = (h: string) => h.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
  const circlesCanvas = card(theme, t.files, "collection-circles", canvas)
  check("Collection Circles with no collection: drawn on the canvas (the theme told it is the website drew nothing)", /<img|<svg/.test(circlesCanvas) || words(circlesCanvas).length > 0)
  check("and still nothing on the live site, as before", words(card(theme, t.files, "collection-circles", site)) === "" && !/<img|<svg/.test(card(theme, t.files, "collection-circles", site).replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, "")))
  check("a countdown with no end date is shown in the builder (data-cd-editor), hidden on the site", /<section class="cin[^>]*\sdata-cd-editor[\s>]/.test(card(theme, t.files, "countdown-inline", canvas)) && !/<section class="cin[^>]*\sdata-cd-editor[\s>]/.test(card(theme, t.files, "countdown-inline", site)))
  check("(how) the engine draws an empty builder section again in editor mode, only for the builder", /storelib_in_builder === true && markupLooksEmpty\(html\)/.test(read("lib/storelib-theme/compat/theme.ts")) && /design_mode: true/.test(read("lib/storelib-theme/compat/theme.ts")))
}

console.log("\nMEASURED")
{
  const audit = read("scripts/check-section-defaults-r71.ts")
  check("scripts/check-section-defaults-r71.ts: light, dark and own-scheme templates, library and canvas, contrast 3:1, blank and hollow", /default,soundpacks,notionsite,newleaf/.test(audit) && /library,canvas/.test(audit) && /worst < 3/.test(audit) && /spread < 0\.006/.test(audit) && /hollow/.test(audit))
  check("the audit draws the library's page and ground (libraryPage, libraryCardBackground)", /libraryPage\(\)/.test(audit) && /libraryCardBackground\(theme\)/.test(audit))
  check("the r69 thumbnail audit puts its cards in the sheet's body, not in a stylesheet comment", /sheet\.lastIndexOf\("<\/body>"\)/.test(read("scripts/check-library-thumbs-r69.ts")))
  check("registered in the push suite", read("scripts/run-push-tests.mjs").includes('"tests/section-defaults-r71.test.ts"'))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)

