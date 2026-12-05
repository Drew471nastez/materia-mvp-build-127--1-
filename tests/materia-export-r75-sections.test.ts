/**
 * THE OWNER'S MATERIA EXPORT OF ROUND 75: SECTIONS, BLOCKS, TEMPLATES AND
 * SECTION ASSETS.
 *
 * The owner edited Materia again and exported it. Every file of this half of
 * the export that changed or is new (174 sections changed and 11 new, 70
 * blocks changed and 4 new, 9 templates, product.hz-test.json, the section
 * assets and four snippets only the new sections render) is pinned here
 * against the export itself:
 *
 *   files     each file's text, hashed as the export has it
 *             (tests/fixtures/materia-export-r75-sections.json)
 *   adapted   the Storelib changes kept on top of the owner's, one entry
 *             per file with why, and the exact text of each (ours, then the
 *             export's). Put the export's text back in place of ours and the
 *             file is the export, to the byte
 *
 * So a file that loses an adaptation, or misses part of the owner's change,
 * fails here by name. Templates are compared as data (keys sorted), since
 * the export writes them on one line.
 *
 * Left out on purpose: templates/index.json and templates/product.json (the
 * base has no home or product page since round 72; each template has its
 * own). product.hz-test.json is the owner's temporary Add block preview test:
 * the base theme keeps it, no template takes it (BASE_PAGES_FOR).
 */
import { readFileSync, existsSync, readdirSync } from "node:fs"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { BASE_PAGES_FOR, baseFileFor } from "@/lib/themes/template-packages"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 400)}` : ""}`) }
}

const BASE = join(process.cwd(), "theme-packages", "materia", "base")
const read = (rel: string) => readFileSync(join(BASE, rel), "utf8")
const fixture = JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", "materia-export-r75-sections.json"), "utf8")) as {
  files: Record<string, string>
  adapted: Record<string, { why: string; hunks: [string, string][] }>
}
const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex")
const sorted = (v: unknown): unknown => Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])])) : v
const canon = (t: string) => JSON.stringify(sorted(JSON.parse(t.replace(/^\s*\/\*[\s\S]*?\*\//, ""))), null, 2) + "\n"
const textOf = (rel: string) => rel.startsWith("templates/") ? canon(read(rel)) : read(rel)
/* Changed on purpose (r79): a file the owner's next export (/home/user/materia-new3) changed again is
   pinned by round 79's suites (tests/materia-export-r79-*.test.ts), not by this round's copy. Only on a
   machine that has that export; everywhere else every file is held to this round's export as before. */
const NEWER = "/home/user/materia-new3"
const changedSince = (rel: string) => {
  const p = join(NEWER, rel)
  if (!existsSync(join(NEWER, "layout/theme.liquid"))) return false
  if (!existsSync(p)) return true
  const t = readFileSync(p, "utf8")
  return sha(rel.startsWith("templates/") ? canon(t) : t) !== fixture.files[rel]
}

/** The file with each of Storelib's texts put back to the export's, in order; null when one is not where it should be. */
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
check(`the fixture holds the export's ${scope.length} files`, scope.length === 321)
const absent = scope.filter((rel) => !existsSync(join(BASE, rel)))
check("all of them are in Storelib's copy", absent.length === 0, absent)

/* Round 79: a file a newer export changed again is pinned by that export's suite (tests/materia-export-r79-*.test.ts and its fixture), not here. */
/* Changed on purpose (round 83): the next export (tests/materia-export-r83-*.test.ts and its fixtures) changed seven of this round's files again (the Story videos block, the exit offer, the quick view, the 404 page, the reels wall, the wavy banner, and sections round 79 already held); they are pinned there. */
const newer = new Set(readdirSync(join(process.cwd(), "tests", "fixtures")).filter((f) => /^materia-export-r(79|83)-.*\.json$/.test(f)).flatMap((f) => Object.keys((JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", f), "utf8")) as { files?: Record<string, string> }).files ?? {})))
console.log("\nThe same as the export, or the export plus the adaptations listed\n")
const same: string[] = []
const differ: string[] = []
for (const rel of scope) {
  if (absent.includes(rel) || newer.has(rel)) continue
  if (changedSince(rel)) continue
  const text = textOf(rel)
  if (!fixture.adapted[rel]) { (sha(text) === fixture.files[rel] ? same : differ).push(rel); continue }
  const back = asExported(rel, text)
  if ("missing" in back) { check(`${rel}: ${fixture.adapted[rel].why}`, false, { lost: back.missing }); continue }
  check(`${rel}: ${fixture.adapted[rel].why}`, sha(back.text) === fixture.files[rel], "with Storelib's texts put back, the file is not the export")
}
check(`${same.length} files are the export as it is${newer.size ? ` (${scope.filter((r) => newer.has(r)).length} pinned by round 79's or round 83's export instead)` : ""}`, differ.length === 0, differ)
check("every adaptation says why", Object.values(fixture.adapted).every((a) => a.why && a.why !== "?" && a.hunks.length > 0))

console.log("\nWhat the owner changed, by name\n")
check("main-product-tb draws its blocks in a static Product details block", read("sections/main-product-tb.liquid").includes("{% content_for 'block', type: '_product-details', id: 'product-details', closest.product: product %}"))
check("  blocks/_product-details takes theme and app blocks", /"type": "@theme"[\s\S]*"type": "@app"/.test(read("blocks/_product-details.liquid")))
for (const t of ["blocks-test", "bundle-focus", "gallery-grid", "minimal", "stacked-media", "sticky-info", "story"]) {
  const main = (JSON.parse(read(`templates/product.${t}.json`)) as { sections: { main: { type: string; blocks: Record<string, { type: string; static?: boolean; blocks?: Record<string, unknown> }> } } }).sections.main
  const details = main.blocks["product-details"]
  check(`  product.${t}: the product blocks sit in it`, main.type === "main-product-tb" && details?.type === "_product-details" && details.static === true && Object.keys(details.blocks ?? {}).length > 0 && Object.keys(main.blocks).length === 1)
}
const blocksTest = JSON.parse(read("templates/product.blocks-test.json")) as { sections: Record<string, { type: string; blocks?: Record<string, { settings: Record<string, unknown> }> }> }
check("  the Storelib copy edits moved with the blocks (no 'Unlocked!', no invented rating count)", JSON.stringify(blocksTest).includes('"done_text":"Your gift ships with this order."') && !/Unlocked!|2,000\+|8,000\+/.test(JSON.stringify(blocksTest)))
check("  the owner's new Coverflow and Guarantees sections are on it", blocksTest.sections.tm_coverflow_BU9zyb?.type === "tm-coverflow" && blocksTest.sections.guarantees_Phn4xG?.type === "guarantees")
for (const s of ["countdown-purple", "faq-highlight", "featured-product-tb", "guarantees", "hz-product-test", "ribbons-3d", "ribbons-crossing", "ribbons-holiday", "ribbons-wellness", "scrolling-icon-bar", "tm-coverflow"]) {
  check(`new section ${s}`, existsSync(join(BASE, "sections", `${s}.liquid`)))
}
check("the popups the owner named keep Storelib's preset settings under the owner's name and category", /"name": "Spin the wheel",\s*"category": "19 · Popups & notifications",\s*"settings"/.test(read("sections/spin-wheel-popup.liquid")) && /"name": "Back to top",\s*"category": "19 · Popups & notifications",\s*"settings"/.test(read("sections/Back-to-top-pro.liquid")))
check("FAQ reveals keep round 69 (contents armed, never the colour) with the owner's visual preview guard", ["Faq1", "faq", "faq5"].every((f) => read(`sections/${f}.liquid`).includes("request.design_mode != true and request.visual_preview_mode != true") && /\[data-faq-armed\] > \.faq\d__inner/.test(read(`sections/${f}.liquid`))))

console.log("\nKept out on purpose\n")
check("the base has no home or product page (round 72)", !existsSync(join(BASE, "templates/index.json")) && !existsSync(join(BASE, "templates/product.json")))
check("product.hz-test.json is the base's only, no template takes it", existsSync(join(BASE, "templates/product.hz-test.json")) && BASE_PAGES_FOR["templates/product.hz-test.json"]?.length === 0 && !baseFileFor("templates/product.hz-test.json", "clothing") && !baseFileFor("templates/product.hz-test.json", "default"))
check("the test section is not offered by Add section (no presets)", /"presets": \[\]/.test(read("sections/hz-product-test.liquid")))

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
