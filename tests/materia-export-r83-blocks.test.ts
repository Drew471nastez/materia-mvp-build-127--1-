/**
 * THE OWNER'S MATERIA EXPORT OF ROUND 83: BLOCKS AND TEMPLATES.
 *
 * What the export changed, against the round 79 export Storelib had ported:
 *
 *   blocks     one file, blocks/story_videos.liquid, and one word in it: the
 *              backdrop's first option is now named Soft dim, not Page stays
 *              as is (its value is still `none`; what it draws is in
 *              assets/pib-pro.css, the other half of the port). Storelib keeps its own block file, as round 79
 *              decided for every product block (the export's moved the markup
 *              to snippets/pib-b-story_videos and dropped the product, the
 *              Add block preview and the sample), and takes the owner's
 *              settings: the schema is the export's, to the byte.
 *   templates  one file, templates/index.json, the owner's demo home, which
 *              lost its Pricing cards section. The base has no home page
 *              (round 72; each Storelib template brings its own), so nothing
 *              is ported, as in rounds 75 and 79.
 *
 * No setting id, type or default changed, so no stored template and no
 * installed site holds a value that needs moving.
 *
 * tests/fixtures/materia-export-r83-blocks.json pins the export: the block's
 * schema and the file's hash (which hands the file from round 75's pin to
 * this one).
 */
import { readFileSync, readdirSync, existsSync } from "node:fs"
import { createHash } from "node:crypto"
import { join } from "node:path"
import { pibBranches, branchesOf } from "../scripts/build-materia-pib-one.mjs"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 400)}` : ""}`) }
}

const BASE = join(process.cwd(), "theme-packages", "materia", "base")
const read = (rel: string) => readFileSync(join(BASE, rel), "utf8")
const fixture = JSON.parse(readFileSync(join(process.cwd(), "tests", "fixtures", "materia-export-r83-blocks.json"), "utf8")) as {
  supersedes: string[]
  schemas: Record<string, string>
  files: Record<string, string>
  copy: Record<string, [string, string][]>
  kept: Record<string, string>
  templates: Record<string, string>
}
const sha = (t: string) => createHash("sha256").update(t, "utf8").digest("hex")
const schemaOf = (t: string) => t.slice(t.indexOf("{% schema %}"))
const markupOf = (t: string) => t.slice(0, t.indexOf("{% schema %}"))
const asExported = (rel: string, t: string) => (fixture.copy[rel] ?? []).reduce((s, [ours, theirs]) => s.replace(ours, theirs), t)
const CASE = "          {%- case pib_t -%}\n"
const REL = "blocks/story_videos.liquid"

console.log("\nThe one block the export changed takes the owner's settings\n")
check("the fixture holds it, and hands it over from round 75's pin", Object.keys(fixture.schemas).join() === REL && fixture.supersedes.join() === REL && Object.keys(fixture.files).join() === REL)
const text = read(REL)
check("its settings, defaults and presets are the export's", sha(asExported(REL, schemaOf(text))) === fixture.schemas[REL])
const schema = JSON.parse(schemaOf(text).replace("{% schema %}", "").replace("{% endschema %}", "")) as { settings: { id?: string; default?: unknown; options?: { value: string; label: string }[] }[] }
const backdrop = schema.settings.find((f) => f.id === "backdrop")
check("  the backdrop's first choice is Soft dim, saved as none like before", backdrop?.options?.[0]?.value === "none" && backdrop.options[0].label === "Soft dim" && !text.includes("Page stays as is"))
check("  every value a store may have saved is still a choice: none, blur, dark", (backdrop?.options ?? []).map((o) => o.value).join() === "none,blur,dark", backdrop?.options)

console.log("\nStorelib's block file stays\n")
const m = markupOf(text)
check(`${fixture.kept[REL].slice(0, 120)}`, m.includes("assign product = closest.product | default: product") && m.includes("{%- if request.visual_preview_mode -%}") && m.includes("{%- case pib_t -%}") && !text.includes("render 'pib-b-"))
const own = branchesOf(text, text.indexOf(CASE) + CASE.length).branches.get("story_videos")
const want = pibBranches(read("snippets/pib-one.liquid")).get("story_videos")?.body
check("  it draws pib-one's branch for story_videos", !!own && !!want && own.body.trim() === want.trim())

console.log("\nTemplates\n")
check("the base has no home page: the owner's demo home is not ported", !existsSync(join(BASE, "templates/index.json")) && !!fixture.templates["templates/index.json"])
const used = readdirSync(join(BASE, "templates")).filter((f) => f.endsWith(".json") && read(`templates/${f}`).includes('"backdrop"'))
check("no template of the base saves a backdrop the label change could touch", used.every((f) => !read(`templates/${f}`).includes("Page stays as is")), used)

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
