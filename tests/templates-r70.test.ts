/**
 * Round 70, three templates (worker s1):
 *
 *   SLIDER      Before/After Slider 2 can sweep its divider once when the
 *               page opens ("Sweep the divider when the page opens", off by
 *               default): Web Animations on the before layer's clip-path and
 *               the handle's transform, never for reduced motion, stopped by
 *               a pointer or a key, once per section in the editor so a
 *               redraw never replays it. The handle moves by transform, so a
 *               drag repaints without a layout.
 *   COLDFRAME   the hero sweeps, on a new pair from one real photograph
 *   EBOOK       Say It Plainly in Fraunces over Schibsted Grotesk, a cover
 *               typeset in both and rendered as a paperback and an e-reader
 *   STOIC       the challenge funnel becomes Hold the Line, five days of
 *               Stoic practice, dark, with a man teaching on a dark stage
 *
 * Measured in Chromium by scripts/check-ba-intro-r70.mjs (frames, the stop on
 * touch, reduced motion, the editor redraw).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

import { SAMPLE_SHOPS } from "../scripts/theme-templates/shops"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}

const ROOT = process.cwd()
const BASE = join(ROOT, "theme-packages", "materia", "base")
const TEMPLATES = join(ROOT, "theme-packages", "materia", "templates")
const read = (p: string) => readFileSync(p, "utf8")
const json = (p: string) => { const t = read(p); return JSON.parse(t.slice(t.indexOf("{"))) as Record<string, any> }
const page = (t: string, f: string) => json(join(TEMPLATES, t, "templates", f))
const settingsOf = (t: string) => json(join(TEMPLATES, t, "config", "settings_data.json")).current as Record<string, any>
const filesOf = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? filesOf(join(dir, d.name)) : [join(dir, d.name)]))
/* The words a visitor can be shown: every string value with a space in it, in every page and group of a template (comments, keys and the switched off overlay popups left out). */
const wordsIn = (v: unknown): string[] => (typeof v === "string" ? (v.includes(" ") ? [v] : []) : Array.isArray(v) ? v.flatMap(wordsIn) : v && typeof v === "object" ? Object.values(v).flatMap(wordsIn) : [])
const copyOf = (t: string) => filesOf(join(TEMPLATES, t)).filter((f) => f.endsWith(".json") && !f.includes("overlay-group")).flatMap((f) => wordsIn(json(f))).join("\n")
const slugOf = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
const webpSize = (p: string) => { const b = readFileSync(p); const i = b.indexOf("VP8X"); return i > 0 ? { alpha: (b[i + 8] & 0x10) !== 0, w: 1 + b.readUIntLE(i + 12, 3), h: 1 + b.readUIntLE(i + 15, 3) } : null }

function main() {
  console.log("SLIDER")
  const section = read(join(BASE, "sections", "before-and-after-slider-2.liquid"))
  const schema = JSON.parse(section.slice(section.indexOf("{% schema %}") + 12, section.indexOf("{% endschema %}")))
  const intro = schema.settings.find((s: any) => s.id === "intro_reveal")
  check("the section offers the sweep as a setting, off by default", !!intro && intro.type === "checkbox" && intro.default === false)
  check("  and prints it on the slider only when it is on", section.includes(`{% if st.intro_reveal %} data-bam-intro="true"{% endif %}`))
  const css = read(join(BASE, "snippets", "media-ba-compare-style.liquid"))
  check("the handle moves by transform, not by left", /transform: translate3d\(calc\(var\(--bam-pos, 50%\) - 50%\), 0, 0\)/.test(css) && !/left: var\(--bam-pos/.test(css))
  check("  --bam-pos is a registered percentage, so it can be animated and the clip and handle share each frame", /@property --bam-pos \{ syntax: '<percentage>'; inherits: true; initial-value: 50%; \}/.test(css))
  check("  and lets the picture take the pointer (the box listens)", /\.bam-compare__handle \{[^}]*pointer-events: none/.test(css))
  for (const f of ["before-after-media-runtime.js", "media-live-before-after.js"]) {
    const js = read(join(BASE, "assets", f))
    check(`${f}: the sweep animates the one registered value the clip and the handle read`, /box\.animate\(frames\(p => \(\{'--bam-pos': p \+ '%'\}\)\)/.test(js) && !/animate\([^)]*(left|width|margin)/.test(js) && /window\.CSSPropertyRule/.test(js))
    check(`  it never plays for reduced motion`, /prefers-reduced-motion: reduce/.test(js))
    check(`  it waits until half the picture is in view and both pictures are decoded`, /intersectionRatio >= \.5/.test(js) && /img\.decode/.test(js))
    check(`  a pointer or a key stops it where it is`, (js.match(/stopIntro\(state\);\n\s+if \(e\.button > 0/g) ?? []).length === 1 && /on\(handle, 'keydown', e => \{\n\s+stopIntro\(state\);/.test(js) && /getPropertyValue\('--bam-pos'\)/.test(js))
    check(`  it plays once (a set of sections that have played)`, /played\.has\(key\)/.test(js) && /played\.add\(key\)/.test(js))
  }
  const live = read(join(BASE, "assets", "media-live-before-after.js"))
  check("in the editor it is keyed by the section id, so a redraw never replays it, and switching it on plays it once", /intro\(state, id \|\| root\)/.test(live) && /played\.delete\(state\.id \|\| root\)/.test(live))

  console.log("\nCOLDFRAME")
  const lut = page("lutshop", "index.json")
  const hero = lut.sections[lut.order[0]]
  const slider = Object.values(hero.blocks as Record<string, any>).find((b: any) => b.type === "slider") as any
  check("the hero sweeps when the page opens", hero.type === "before-and-after-slider-2" && hero.settings.intro_reveal === true)
  check("  on the valley pair, both pictures present", /lutshop-ba-valley-before\.webp$/.test(slider.settings.before_image) && /lutshop-ba-valley-after\.webp$/.test(slider.settings.after_image) && ["before", "after"].every((s) => existsSync(join(TEMPLATES, "lutshop", "assets", `lutshop-ba-valley-${s}.webp`))))
  check("  the old street pair is gone", !existsSync(join(TEMPLATES, "lutshop", "assets", "lutshop-ba-street-after.webp")) && !JSON.stringify(lut).includes("lutshop-ba-street"))

  console.log("\nEBOOK")
  const ebook = settingsOf("authorbook")
  check("headings in Fraunces, text in Schibsted Grotesk", ebook.font_heading_google_family === "Fraunces" && ebook.font_body_google_family === "Schibsted Grotesk")
  const loadable = new Set(read(join(BASE, "snippets", "font-variables.liquid")).match(/assign mt_fonts = '([^']+)'/)![1].split("|").map((r) => r.split(":")[0]))
  check("  both are fonts the theme loads", loadable.has("Fraunces") && loadable.has("Schibsted Grotesk") && loadable.has("Instrument Serif") && loadable.has("Geist"))
  const bookHero = page("authorbook", "index.json").sections.hero
  check("the hero says Plain words sell., then the formats under the button", bookHero.blocks.section_heading_1.settings.heading_text === "Plain words sell." && bookHero.block_order.at(-1) === "section_para_4" && /PDF and EPUB/.test(bookHero.blocks.section_para_4.settings.p_text))
  /* Changed on purpose (r73): the owner wanted one real looking ebook, so the hero shows the flat cover as Hero Product 2's CSS 3D book instead of a rendered paperback and e-reader. */
  const coverFile = readFileSync(join(TEMPLATES, "authorbook", "assets", "authorbook-cover.webp"))
  const book = webpSize(join(TEMPLATES, "authorbook", "assets", "authorbook-cover.webp")) ?? (coverFile.toString("ascii", 12, 16) === "VP8 " ? { alpha: false, w: coverFile.readUInt16LE(26) & 0x3fff, h: coverFile.readUInt16LE(28) & 0x3fff } : null)
  check("the hero's book is the flat cover, stood up as a 3D book", !!book && book.w >= 900 && bookHero.settings.media_style === "book" && /authorbook-cover\.webp$/.test(bookHero.settings.body_bg_image) && bookHero.settings.book_title === "Say it plainly." && bookHero.settings.book_author === "Hanna Reyes", book)
  check("  its drawing sources are kept", ["authorbook-scene.html", "authorbook-cover.html", "authorbook-spine.html", "README.txt"].every((f) => existsSync(join(ROOT, "scripts", "theme-templates", "draw-r70", f))))

  console.log("\nSTOIC")
  const st = settingsOf("challenge")
  const schemes = st.color_schemes as Record<string, { settings: Record<string, string> }>
  /* Changed on purpose (r72): the owner asked for a different look; three plaster schemes and one ink scheme (tests/challenge-r72.test.ts). */
  check("three light schemes and one ink scheme", Object.values(schemes).filter((s) => luminance(s.settings.background) > 0.7).length === 3 && Object.values(schemes).filter((s) => luminance(s.settings.background) < 0.02).length === 1, Object.fromEntries(Object.entries(schemes).map(([k, s]) => [k, s.settings.background])))
  const low = Object.entries(schemes).flatMap(([id, s]) => [["background", "text_color"], ["background", "heading_color"], ["btn_primary_background", "btn_primary_color"], ["btn_primary_hover_background", "btn_primary_hover_color"]].filter(([a, b]) => contrast(s.settings[a], s.settings[b]) < 4.5).map(([a, b]) => `${id} ${a}/${b}`))
  check("  text and buttons stay 4.5:1 or more", low.length === 0, low)
  /* Changed on purpose (r72): Cormorant Garamond over Instrument Sans. */
  check("Cormorant Garamond headings over Instrument Sans", st.font_heading_google_family === "Cormorant Garamond" && st.font_body_google_family === "Instrument Sans")
  /* The JSON as written, comments (history) left out: the words a visitor can be shown. */
  const copy = copyOf("challenge")
  check("the copy is about Stoic practice", /Epictetus/.test(copy) && /Seneca/.test(copy) && /Marcus Aurelius/.test(copy) && /Hold the Line/.test(copy))
  const stale = copy.match(/.{0,30}\b(newsletter|Letterday|Elise|first issue|subject line|Issue Library)\b.{0,30}/i)
  check("  nothing left of the newsletter challenge", !stale, stale?.[0])
  const sales = page("challenge", "index.json")
  const shop = SAMPLE_SHOPS.challenge
  const has = (h: string) => shop.products.some((p) => slugOf(p.title) === h)
  check("the funnel sells products the sample shop has", sales.sections.offer.settings.product === "hold-the-line" && has("hold-the-line") && has("the-evening-review-journal") && has("the-stoic-year"))
  check("  every product and post picture exists", [...shop.products, ...(shop.posts ?? [])].every((p: any) => existsSync(join(ROOT, "scripts", "theme-templates", "products", "challenge", p.image))))
  /* Changed on purpose (r72): the owner asked for no photographs of people; the teacher is told in words. */
  check("no photograph of the teacher is left, and none is credited", !existsSync(join(TEMPLATES, "challenge", "assets", "challenge-host.webp")) && !read(join(TEMPLATES, "CREDITS.md")).includes("photo-1560439513-74b037a25d84"))
  const credits = read(join(TEMPLATES, "CREDITS.md"))
  for (const t of ["challenge", "lutshop", "authorbook"]) {
    const missing = readdirSync(join(TEMPLATES, t, "assets")).filter((a) => !credits.includes(`assets/${a}`))
    check(`${t}: every picture is credited`, missing.length === 0, missing)
  }

  console.log("\nCOPY")
  const AI = /\b(unlock|elevate|seamless|powerful|effortless(ly)?|supercharge|transform(s|ing|ation)?|revolutioni[sz]e|game.?changer|leverage|unleash|empower)\b/i
  const written = [copyOf("challenge"), copyOf("authorbook"), JSON.stringify(SAMPLE_SHOPS.challenge), intro.label + intro.info]
  const ai = written.map((t) => t.match(new RegExp(`.{0,30}${AI.source}.{0,30}`, "i"))?.[0]).filter(Boolean)
  check("no AI words in what this round wrote", ai.length === 0, ai)
  check("no em dash", written.every((t) => !t.includes("—")))

  console.log("\nCHECKS")
  check("this test runs with the suite", read(join(ROOT, "scripts", "run-push-tests.mjs")).includes('"tests/templates-r70.test.ts"'))
  check("the Chromium measurement exists", existsSync(join(ROOT, "scripts", "check-ba-intro-r70.mjs")))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}
main()
