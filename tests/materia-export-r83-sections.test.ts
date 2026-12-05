/**
 * THE OWNER'S MATERIA EXPORT OF ROUND 83: SECTIONS.
 *
 * The owner edited Materia again and exported it. This half of the port is
 * the 24 section files the export changed against the round 79 export
 * Storelib had ported, pinned against the export itself
 * (tests/fixtures/materia-export-r83-sections.json):
 *
 *   files     each file's text, hashed as the export has it
 *   adapted   the Storelib changes kept on top of the owner's, one entry per
 *             file with why, and the exact text of each (ours, then the
 *             export's). Put the export's text back in place of ours and the
 *             file is the export, to the byte
 *   dropped   a Storelib change the owner's new version makes unneeded: the
 *             file is now the export's
 *   kept      a file Storelib keeps its own version of, and why
 *   left_out  files of the export this half does not port, and why
 *   needs     the files outside sections/ the export changed or added that
 *             each section draws with (the other half of the port:
 *             tests/materia-export-r83-global.test.ts)
 *
 * The export changed no setting id, type or default in these files: three
 * option labels and one section class (checked below), so the catalogue,
 * the panels, the presets and the templates' stored JSON need no change.
 *
 * scripts/check-export-sections-r83.mjs draws every one of these sections,
 * as added and filled, at 390 and 1280 in Chromium.
 *
 *   npx tsx tests/materia-export-r83-sections.test.ts
 */
import { readFileSync, existsSync } from "node:fs"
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
const fixture = JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", "materia-export-r83-sections.json"), "utf8")) as {
  files: Record<string, string>
  adapted: Record<string, { why: string; hunks: [string, string][] }>
  dropped: Record<string, string>
  kept: Record<string, string>
  left_out: Record<string, string>
  needs: Record<string, { direct: string[]; through: string[] }>
}
const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex")
const schemaOf = (rel: string) => JSON.parse(read(rel).split("{% schema %}")[1].split("{% endschema %}")[0]) as {
  class?: string
  settings?: { id?: string; type?: string; default?: unknown }[]
  blocks?: { type: string; settings?: { id?: string; type?: string; default?: unknown; options?: { value: string; label: string }[] }[] }[]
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

console.log("\nEvery section the export changed is here\n")
const scope = Object.keys(fixture.files)
check(`the fixture holds the export's ${scope.length} section files`, scope.length === 24 && scope.every((rel) => rel.startsWith("sections/")))
const absent = scope.filter((rel) => !existsSync(join(BASE, rel)))
check("all of them are in Storelib's copy", absent.length === 0, absent)

console.log("\nThe same as the export, or the export plus the adaptations listed\n")
const same: string[] = []
const differ: string[] = []
for (const rel of scope) {
  if (absent.includes(rel)) continue
  const text = read(rel)
  if (!fixture.adapted[rel]) { (sha(text) === fixture.files[rel] ? same : differ).push(rel); continue }
  const back = asExported(rel, text)
  if ("missing" in back) { check(`${rel}: ${fixture.adapted[rel].why}`, false, { lost: back.missing }); continue }
  check(`${rel}: ${fixture.adapted[rel].why}`, sha(back.text) === fixture.files[rel], "with Storelib's texts put back, the file is not the export")
}
check(`${same.length} files are the export as it is`, differ.length === 0 && same.length === 11, differ)
check("every adaptation says why", Object.keys(fixture.adapted).length === 13 && Object.values(fixture.adapted).every((a) => a.why && a.why !== "?" && a.hunks.length > 0))

console.log("\nWhat the owner changed, by name\n")
const qv = read("sections/product-quickview.liquid")
check("quick view: an option's values are compared as text, so one is pressed when it opens", qv.includes("assign qv_sel_name = option.selected_value | default: qv_variant.options[qv_opt_i] | append: ''") && qv.includes("assign qv_vs = product.variants | where: qv_opt_key, qv_val_name") && qv.includes('aria-pressed="{% if qv_val_name == qv_sel_name %}true{% else %}false{% endif %}"'))
check("  a group with nothing pressed takes the starting variant's value (never opens on Unavailable)", qv.includes("if (g.querySelector('[aria-pressed=\"true\"]')) return;") && qv.includes("var want = start.options[gi];"))
check("  on phones the sheet's scroll does not bounce under the Add to cart bar; on computers the details scroll without a scrollbar", qv.includes(".tingle-modal.quickview .qv { overscroll-behavior-y: none; }") && qv.includes(".tingle-modal.quickview .qv__info::-webkit-scrollbar { display: none; width: 0; height: 0; }"))
const bb = read("sections/bundle-builder.liquid")
check("bundle builder: once a real product is in the set, shoppers see only the real rows", /if bp == blank and picked > 0\n\s+unless request\.design_mode\n\s+continue\n\s+endunless\n\s+endif/.test(bb))
check("  kept: a set with no product at all is the editor's sample only", bb.includes("{%- if chosen > 0 or request.design_mode -%}"))
check("slideshow: the heading grows from its phone size at 768px to its computer size at 1200px", read("sections/slideshow.liquid").includes("@media (min-width: 768px) and (max-width: 1199.98px) {") && read("sections/slideshow.liquid").includes("* ((100vw - 768px) / 432))) !important; }"))
check("reels wall: a narrow tile keeps the picture and one tap target", read("sections/reels-wall.liquid").includes(".rw-tile { container-type: inline-size; }") && read("sections/reels-wall.liquid").includes("@container (max-width: 170px) {") && read("sections/reels-wall.liquid").includes("@container (max-width: 84px) {"))
check("benefits bar 2 and benefits tabs say their phone columns", read("sections/benefits-bar-2.liquid").includes('data-cols-m="{{ st.cols_mobile | default: 2 }}"') && read("sections/benefits-tabs.liquid").includes(`data-cols-m="{% if st.cols_mobile == '2' %}2{% else %}1{% endif %}"`))
check("  Columns on phones is a setting both already had", ["benefits-bar-2", "benefits-tabs"].every((t) => schemaOf(`sections/${t}.liquid`).settings?.some((f) => f.id === "cols_mobile")))
check("before and after: the avatars overlap from the start of the line (right to left too)", read("sections/before-and-after-reveal.liquid").includes("margin-inline-start: -{{ tb.avatar_overlap | default: 18 }}px;") && !read("sections/before-and-after-reveal.liquid").includes("margin-left: -{{ tb.avatar_overlap"))
check("exit offer: the button sits in a row of its own", read("sections/exit-offer-popup.liquid").includes('<div class="eo__cta"><a class="btn '))
check("hero benefits: each picture asks for its own widths, 1px where it is hidden", read("sections/hero-benefits.liquid").includes("{%- render 'image-srcset', image: image_desktop, sizes: '(min-width: 1024px) 40vw, 1px', widths: '480,750,1080,1440' %}") && read("sections/hero-benefits.liquid").includes("{%- render 'image-srcset', image: mobile_image, sizes: '(min-width: 1024px) 1px, 100vw', widths: '480,750,1080' %}"))
check("hotspots: the computer's picture is 1px wide on a phone that has its own", read("sections/hotspotsection.liquid").includes("assign hss_sizes = '(max-width: 749px) 1px, 100vw'") && read("sections/hotspotsection.liquid").includes("sizes: hss_sizes, widths: '375, 750, 1100, 1500, 1920'"))
for (const [t, kind] of [["hero-section-pro", "pro"], ["promo-banner-2", "background"], ["promo-banner-4", "card"], ["promotion-banner-pro-2", "strip"]] as const) {
  const text = read(`sections/${t}.liquid`)
  check(`${t}: its settings printed before first paint (mk-initial-style, ${kind}), the close button shown only when asked`, text.includes(`{% render 'mk-initial-style', section: section, kind: '${kind}' %}<section id="mk-{{ section.id }}"`) && text.includes("data-mk-close{% unless section.settings.show_close == true %} hidden{% endunless %}>"))
}
check("Hero product 1: its settings printed before first paint (hp1-initial-style)", read("sections/heroproduct1.liquid").includes(`{% render 'hp1-initial-style', section: section %}<section id="hp3-{{ section.id }}"`))
check("the heroes and banners' pictures come in the window's size (image-srcset)", ["hero-image1", "hero-section-pro", "heroproduct1", "promo-banner-2", "promotion-banner-pro-2"].every((t) => read(`sections/${t}.liquid`).includes("{% render 'image-srcset', image: ")))
check("Hero Pro 1: the picture over the text stays hidden until it has one", read("sections/hero-section-pro.liquid").includes("{% if block.settings.image_over_text == blank and block.settings.artwork_sample != true %} hidden{% endif %}"))
check("each page's counters start at 0 in the section's own file", read("sections/category-banners.liquid").startsWith("{%- assign cb1_n = 0 -%}") && read("sections/category-banners-2.liquid").startsWith("{%- assign cb2_n = 0 -%}") && read("sections/collection-banner.liquid").startsWith("{%- assign cbn_n = 0 -%}") && read("sections/page-404.liquid").startsWith("{%- assign p404_titled = false -%}"))
check("wavy banner: the reversed side by side layout stacks on phones", read("sections/wavyrichtextbanner.liquid").includes(".LoudzTextButtonContent--contentLayout-horizontal_reverse .LoudzTextBox{width:100%}@media(min-width: 992px){"))

console.log("\nSettings: three labels and one class, nothing a saved page holds\n")
const backdrop = (rel: string) => schemaOf(rel).blocks?.find((b) => b.type === "story_videos")?.settings?.find((f) => f.id === "backdrop")?.options?.find((o) => o.value === "none")?.label
check("Story videos' backdrop, in Main product and Featured product: None is named Soft dim (its value stays none)", backdrop("sections/main-product.liquid") === "Soft dim" && backdrop("sections/featured-product.liquid") === "Soft dim")
check("WhatsApp chat's section is marked has-overlay (the page does not isolate it: lib/storelib-theme/compat/collection-fix.ts)", schemaOf("sections/whatsapp-chat.liquid").class === "s-tt not-hide-br has-overlay")
check("no template or test still says the old label", !["sections/main-product.liquid", "sections/featured-product.liquid", "blocks/story_videos.liquid"].some((rel) => read(rel).includes("Page stays as is")))

console.log("\nStorelib's change dropped where the owner's does the same\n")
for (const [rel, why] of Object.entries(fixture.dropped)) {
  check(`${rel}: ${why.slice(0, 110)}`, sha(read(rel)) === fixture.files[rel] && !read(rel).includes("--mk-overlay-opacity0"))
}

console.log("\nKept, and left out\n")
check("sections/main-article.liquid is Storelib's own article page (no copy link button to change)", Object.keys(fixture.kept).join() === "sections/main-article.liquid" && existsSync(join(BASE, "sections/main-article.liquid")) && !read("sections/main-article.liquid").includes("data-mtb-copy"))
check("the base has no header group or home page of the owner's store", !existsSync(join(BASE, "sections/header-group.json")) && !existsSync(join(BASE, "templates/index.json")) && !!fixture.left_out["sections/header-group.json"] && !!fixture.left_out["templates/index.json"])
check("the heroes keep the video poster picture", ["hero-image1", "hero-section-pro", "heroproduct1"].every((t) => read(`sections/${t}.liquid`).includes('"id": "video_poster"') && /video_poster != blank %\} poster="/.test(read(`sections/${t}.liquid`))))
check("the collection banner keeps round 78's small widths", /srcset="\{\{ img \| image_url: width: 384 \}\} 384w/.test(read("sections/collection-banner.liquid")))
const counts = scope.filter((rel) => /"(Loved by (12|20|25),000\+[^"]*|2,000\+ reviews|Join 25,000\+[^"]*|and 1,500\+ others[^"]*|[^"]*20,000\+ happy customers[^"]*|Rated 4\.9 by 3,000\+ reviews|4\.8\/5 from 12,000\+ reviews)"/.test(read(rel).split("{% schema %}")[1] ?? ""))
check("no invented counts came back into the defaults and presets", counts.length === 0, counts)

console.log("\nWhat these sections draw with, from the other half of the port\n")
const NEW = ["snippets/image-srcset.liquid", "snippets/mk-initial-style.liquid", "snippets/mk-color.liquid", "snippets/hp1-initial-style.liquid"]
const named = [...new Set(Object.values(fixture.needs).flatMap((n) => [...n.direct, ...n.through]))]
check("the fixture names the new snippets these sections render", NEW.every((s) => named.includes(s)))
for (const s of NEW) {
  const users = Object.entries(fixture.needs).filter(([, n]) => n.direct.includes(s) || n.through.includes(s)).map(([rel]) => rel.slice(9, -7))
  check(`${s} is in the theme (${users.join(", ")})`, existsSync(join(BASE, s)))
}
if (existsSync(join(BASE, "snippets/mk-initial-style.liquid"))) {
  check("marketing-sections.js marks a section painted, so the first paint's CSS steps aside", read("assets/marketing-sections.js").includes("data-mk-painted"))
  check("every snippet and asset a changed section names is in the theme", scope.every((rel) => [...read(rel).matchAll(/\{%-?\s*render '([^']+)'/g)].every((m) => existsSync(join(BASE, "snippets", `${m[1]}.liquid`))) && [...read(rel).matchAll(/'([\w.-]+\.(?:css|js))' \| asset_url/g)].every((m) => existsSync(join(BASE, "assets", m[1])))))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
