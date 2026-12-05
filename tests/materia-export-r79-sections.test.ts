/**
 * THE OWNER'S MATERIA EXPORT OF ROUND 79: SECTIONS AND SECTION ASSETS.
 *
 * The owner edited Materia again and exported it. This half of the port is
 * every section file that changed (169) or is new (5), the stylesheets and
 * scripts only sections load, and the snippets only the new sections render
 * with their assets, pinned against the export itself:
 *
 *   files     each file's text, hashed as the export has it
 *             (tests/fixtures/materia-export-r79-sections.json)
 *   renamed   the export's file, where Storelib files it: the owner's new
 *             Pricing cards and Pricing table are sections/pricing-plans and
 *             sections/pricing-plans-table, since Storelib's own pricing-cards
 *             and pricing-table (other settings) are in templates and stores
 *   adapted   the Storelib changes kept on top of the owner's, one entry per
 *             file with why, and the exact text of each (ours, then the
 *             export's). Put the export's text back in place of ours and the
 *             file is the export, to the byte
 *
 * So a file that loses an adaptation, or misses part of the owner's change,
 * fails here by name. scripts/check-materia-export-r79.mjs draws every one of
 * these sections before and after in Chromium.
 *
 * Left out on purpose: sections/header-group.json (the owner's store's own
 * header, the base has none). Kept although the export dropped them: the
 * sections and stylesheets listed under "Kept".
 *
 *   npx tsx tests/materia-export-r79-sections.test.ts
 */
import { readFileSync, existsSync, readdirSync } from "node:fs"
import { createHash } from "node:crypto"
import { join } from "node:path"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 400)}` : ""}`) }
}

const BASE = join(process.cwd(), "theme-packages", "materia", "base")
const read = (rel: string) => readFileSync(join(BASE, rel), "utf8")
const fixture = JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", "materia-export-r79-sections.json"), "utf8")) as {
  renamed: Record<string, string>
  files: Record<string, string>
  adapted: Record<string, { why: string; hunks: [string, string][] }>
}
const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex")
const where = (rel: string) => fixture.renamed[rel] ?? rel
const schemaOf = (rel: string) => JSON.parse(read(rel).split("{% schema %}")[1].split("{% endschema %}")[0]) as {
  name?: string
  settings?: { id?: string; type?: string; default?: unknown; visible_if?: string }[]
  blocks?: { type: string; name?: string; settings?: { id?: string; type?: string; default?: unknown; visible_if?: string }[] }[]
  presets?: { name?: string; category?: string; settings?: Record<string, unknown>; blocks?: { type: string; settings?: Record<string, unknown> }[] }[]
}

/** The file with each of Storelib's texts put back to the export's, in order. */
function asExported(rel: string, text: string): { text: string } | { missing: string } {
  let out = text
  let at = 0
  for (const [ours, theirs] of fixture.adapted[rel].hunks) {
    const i = out.indexOf(ours, at)
    if (i < 0) return { missing: ours.slice(0, 160) }
    out = out.slice(0, i) + theirs + out.slice(i + ours.length)
    at = i + theirs.length
  }
  return { text: out }
}

console.log("\nEvery file of the export is here\n")
const scope = Object.keys(fixture.files)
check(`the fixture holds the export's ${scope.length} files`, scope.length === 210)
const absent = scope.filter((rel) => !existsSync(join(BASE, where(rel))))
check("all of them are in Storelib's copy", absent.length === 0, absent)

/* Changed on purpose (round 83): a section the owner's next export changed again is pinned by that export's suite (tests/materia-export-r83-sections.test.ts and its fixture), not here, the way round 75 hands its files to this round. */
const newer = new Set(readdirSync(join(process.cwd(), "tests", "fixtures")).filter((f) => /^materia-export-r83-.*\.json$/.test(f)).flatMap((f) => Object.keys((JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", f), "utf8")) as { files?: Record<string, string> }).files ?? {})))
console.log("\nThe same as the export, or the export plus the adaptations listed\n")
const same: string[] = []
const differ: string[] = []
for (const rel of scope) {
  if (absent.includes(rel) || newer.has(rel) || newer.has(where(rel))) continue
  const text = read(where(rel))
  if (!fixture.adapted[rel]) { (sha(text) === fixture.files[rel] ? same : differ).push(rel); continue }
  const back = asExported(rel, text)
  if ("missing" in back) { check(`${rel}: ${fixture.adapted[rel].why}`, false, { lost: back.missing }); continue }
  check(`${rel}: ${fixture.adapted[rel].why}`, sha(back.text) === fixture.files[rel], "with Storelib's texts put back, the file is not the export")
}
check(`${same.length} files are the export as it is${newer.size ? ` (${scope.filter((r) => newer.has(r) || newer.has(where(r))).length} pinned by round 83's export instead)` : ""}`, differ.length === 0, differ)
check("every adaptation says why", Object.values(fixture.adapted).every((a) => a.why && a.why !== "?" && a.hunks.length > 0))

console.log("\nNew sections, in Add section\n")
const NEW: Record<string, string> = { "hero-spotlight": "03 · Hero & slideshows", "media-story": "07 · Image & text", "proof-split": "07 · Image & text", "pricing-plans": "14 · Comparisons", "pricing-plans-table": "14 · Comparisons", "guarantee-banner-2": "06 · Benefits & features" }
const catalogue = readFileSync(join(process.cwd(), "lib", "storelib-ai", "materia", "catalogue.generated.ts"), "utf8")
for (const [type, category] of Object.entries(NEW)) {
  const s = schemaOf(`sections/${type}.liquid`)
  check(`${type}: a preset in ${category}, with blocks or settings to draw`, !!s.presets?.length && s.presets.every((p) => p.category === category) && s.presets.some((p) => (p.blocks?.length ?? 0) > 0 || Object.keys(p.settings ?? {}).length > 0 || (s.blocks ?? []).length === 0))
  check(`  in the catalogue, addable`, catalogue.includes(`{"type":"${type}","name":`) && new RegExp(`\\{"type":"${type}","name":"[^"]*","purpose":"[^"]*","addable":true`).test(catalogue))
  for (const m of read(`sections/${type}.liquid`).matchAll(/\{%-?\s*render '([^']+)'/g)) check(`  its snippet ${m[1]} is in the theme`, existsSync(join(BASE, "snippets", `${m[1]}.liquid`)))
  for (const m of read(`sections/${type}.liquid`).matchAll(/'([\w.-]+\.(?:css|js))' \| asset_url/g)) check(`  its asset ${m[1]} is in the theme`, existsSync(join(BASE, "assets", m[1])))
}
check("the owner's pricing sections are named apart from Storelib's: Plan cards, Plan table", schemaOf("sections/pricing-plans.liquid").name === "Plan cards" && schemaOf("sections/pricing-plans-table.liquid").name === "Plan table" && schemaOf("sections/pricing-plans.liquid").presets?.[0].name === "Plan cards" && schemaOf("sections/pricing-plans-table.liquid").presets?.[0].name === "Plan table")
check("  both render the export's snippets/pricing-cards", ["pricing-plans", "pricing-plans-table"].every((t) => read(`sections/${t}.liquid`).includes("{% render 'pricing-cards', section: section %}")))
check("Storelib's own pricing-cards and pricing-table are unchanged (Pricing cards and Pricing table, their own classes)", schemaOf("sections/pricing-cards.liquid").name === "Pricing cards" && /"class": "pricing-cards-section"/.test(read("sections/pricing-cards.liquid")) && schemaOf("sections/pricing-table.liquid").name === "Pricing table" && /"class": "pricing-table-section"/.test(read("sections/pricing-table.liquid")))
check("the contact bar loads its own stylesheet (moved out of materia-sections.css by the owner)", read("sections/contact-bar.liquid").includes("'section-contact-bar.css' | asset_url") && existsSync(join(BASE, "assets", "section-contact-bar.css")))
const heroes = ["hero-benefits", "hero-collage", "hero-image1", "hero-pro-scrolling", "hero-section-pro", "heroproduct1", "hero-spotlight", "media-story"]
check("the owner's hero extra blocks (hx_) in the eight heroes, drawn by snippets/hero-extra-block", heroes.every((h) => read(`sections/${h}.liquid`).includes("render 'hero-extra-block'") && (schemaOf(`sections/${h}.liquid`).blocks ?? []).some((b) => b.type.startsWith("hx_"))))

console.log("\nProduct sections keep the static Product details block\n")
check("main-product-tb and featured-product-tb draw their blocks through blocks/_product-details (stores since round 75 keep their product blocks in it)", ["main-product-tb", "featured-product-tb"].every((t) => read(`sections/${t}.liquid`).includes("{% content_for 'block', type: '_product-details', id: 'product-details', closest.product: product %}") && !read(`sections/${t}.liquid`).includes("{% content_for 'blocks' %}")))
check("  blocks/_product-details does the export's quantity offer clean up", existsSync(join(BASE, "blocks", "_product-details.liquid")) && read("blocks/_product-details.liquid").includes("<!--mt-nqo-->"))
check("  the owner's star rating for search engines is taken", read("sections/main-product-tb.liquid").includes('"@type": "AggregateRating"'))

check("main-product and featured-product offer Benefit bullets, Social proof badge and Delivery timeline (every template's product page)", ["main-product", "featured-product"].every((t) => ["benefit_bullets", "proof_badge", "delivery_timeline"].every((b) => (schemaOf(`sections/${t}.liquid`).blocks ?? []).some((x) => x.type === b))))
check("  the proof badge says Loved by our customers, with no number, by default and as its fallback", (schemaOf("sections/main-product.liquid").blocks ?? []).find((x) => x.type === "proof_badge")?.settings?.find((f) => f.id === "text")?.default === "Loved by our customers" && read("snippets/proof-badge.liquid").includes("default: 'Loved by our customers'") && !/\d,\d{3}\+/.test(read("snippets/proof-badge.liquid")))

console.log("\nWhat stores already saved still works\n")
check("Storelib's Guarantee banner keeps its settings and blocks (ten templates use them); the owner's rewrite is Guarantee trust bar", (schemaOf("sections/guarantee-banner.liquid").blocks ?? []).some((b) => b.type === "point") && schemaOf("sections/guarantee-banner-2.liquid").name === "Guarantee trust bar" && read("sections/guarantee-banner-2.liquid").includes("'section-guarantee-banner-2.css' | asset_url") && existsSync(join(BASE, "assets", "section-guarantee-banner-2.css")))
check("main-product and featured-product keep the Vertical benefits block", ["main-product", "featured-product"].every((t) => (schemaOf(`sections/${t}.liquid`).blocks ?? []).some((b) => b.type === "vertical_benefits")))
const cd1Ids = (schemaOf("sections/countdown-timer1.liquid").settings ?? []).map((f) => f.id)
check("Countdown Pro 1 keeps the seven colours stores saved, and its labels fall back to Text colour", ["section_background_color", "container_background_color", "section_background_image_color", "hours_text_color", "minutes_text_color", "seconds_text_color", "section_bg"].every((id) => cd1Ids.includes(id)) && read("sections/countdown-timer1.liquid").includes("assign cd1_l1 = st.hours_text_color | default: st.timer_color"))
check("  the editor's live colours say the same", read("assets/live-countdown.js").includes("s.hours_text_color || s.timer_color") && read("assets/live-countdown.js").includes("v('num-pad-m', px(s.countdown_padding_mobile, 10))"))

console.log("\nKept although the export dropped them\n")
for (const rel of ["sections/hero-product2.liquid", "sections/hero-product3.liquid", "sections/hero-split-media.liquid", "sections/social-follow-cta.liquid", "sections/testimon4.liquid", "assets/hero-product-two.css", "assets/section-hero-split-media.css", "assets/section-testimon4.css"]) check(rel, existsSync(join(BASE, rel)))

console.log("\nThe header: the owner's changes on Storelib's header\n")
const header = read("sections/header.liquid")
const hs = schemaOf("sections/header.liquid")
const pill = hs.blocks?.find((b) => b.settings?.some((f) => f.id === "header_pill_enable"))
check("Show the pill on: every page (the export's default) or the homepage", pill?.settings?.find((f) => f.id === "header_pill_pages")?.default === "all" && header.includes("elsif pgs.header_pill_pages != 'index'"))
check("  it floats over the first section only on the homepage; elsewhere its section keeps the pill's room", /if request\.page_type == 'index'\n\s+assign pill_enabled = true\n\s+assign pill_legacy = true\n\s+elsif pgs\.header_pill_pages != 'index'\n\s+assign pill_enabled = true\n\s+endif/.test(header))
check("text beside the logo: Show the text on phones, and data-logo-text-m", hs.settings?.some((f) => f.id === "logo_text_beside_mobile") === true && header.includes("data-logo-text-m{% endif %}") && header.includes("> header:not([data-logo-text-m]) .header__logo-beside { display: none !important; }"))
check("the glass band clear once the pill sticks; the header button links to all products", header.includes("{%- if pgs.glass_enabled %}") && header.includes("cbs.button_link | default: routes.all_products_collection_url"))
check("phone menu Categories with pictures; Fine-tune the glass", hs.settings?.some((f) => f.id === "menu_collection_image") === true && hs.settings?.some((f) => f.id === "menu_collection_image_size") === true && pill?.settings?.some((f) => f.id === "glass_fine_tune") === true)
check("kept: an SVG logo works with no Use SVG logo switch (one set before would vanish)", !hs.settings?.some((f) => f.id === "logo_svg_enable") && header.includes("assign logo_svg_d = section_st.logo_svg | strip"))
check("kept: Arrow on every row, and the pill blur settings blocks/pill_glass reads", hs.settings?.some((f) => f.id === "menu_mobile_chevrons") === true && pill?.settings?.some((f) => f.id === "header_pill_blur") === true)

console.log("\nStorelib's words\n")
const owned = [...new Set(scope.map(where).filter((r) => r.startsWith("sections/")))]
/* Two strings older than this export (in Storelib's copy before round 79, pinned by round 75), left for their own round: the product sections' "Loved by 10,000+ happy customers" and the gift's "Unlocked" text. */
const OLDER = ['"Loved by 10,000+ happy customers"', '"Unlocked text"', '"Unlocked! Your gift ships with this order."']
const schemaText = (rel: string) => OLDER.reduce((t, o) => (["sections/featured-product.liquid", "sections/main-product.liquid"].includes(rel) ? t.split(o).join('""') : t), read(rel).split("{% schema %}")[1] ?? "")
const counts = owned.filter((rel) => /"(Loved by (12|20|25|10),000\+[^"]*|2,000\+ reviews|Join 25,000\+[^"]*|and 1,500\+ others[^"]*|[^"]*20,000\+ happy customers[^"]*|[^"]*more than 20,000[^"]*|[^"]*2,400\+[^"]*|Rated 4\.9 by 3,000\+ reviews|4\.8\/5 from 12,000\+ reviews|\[rating\]\/5 based on 12,400\+ reviews|<p>Join 25,000\+ subscribers[^"]*)"/.test(schemaText(rel)))
check("no invented counts in the owner's new defaults and presets", counts.length === 0, counts)
const banned = owned.filter((rel) => /"[^"]*\b(Unlock|unlock|Elevate|elevate|seamless|Seamless|effortless|Effortless|supercharge|Supercharge)[^"]*"/.test(schemaText(rel)))
check("no Unlock, Elevate, seamless or effortless in their settings and presets", banned.length === 0, banned)
check("the popups keep Storelib's preset settings with the owner's words", /"name": "Coupon popup",\s*"category": "19 · Popups & notifications",\s*"settings"/.test(read("sections/coupon-promotion-newsletter-popup.liquid")) && read("sections/coupon-promotion-newsletter-popup.liquid").includes('"button_text": "Get my 15% off"') && read("sections/spin-wheel-popup.liquid").includes('"label": "Free shipping"'))
check("the contact form's default address is example.com, not a real store's", read("sections/contactformsimple2.liquid").includes('"line1": "hello@example.com"') && !read("sections/contactformsimple2.liquid").includes("yourstore.com"))
check("the collection banner keeps round 78's small widths and takes the owner's eager first banners", /srcset="\{\{ img \| image_url: width: 384 \}\} 384w/.test(read("sections/collection-banner.liquid")) && read("sections/collection-banner.liquid").includes('loading="eager" fetchpriority="high"'))

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
