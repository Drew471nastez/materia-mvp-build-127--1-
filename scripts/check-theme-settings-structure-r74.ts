/**
 * ROUND 74: THEME SETTINGS IN THE EXPORT'S GROUPS, THE PAGES THE SAME.
 *   npx tsx scripts/check-theme-settings-structure-r74.ts [old-schema.json]
 *
 * Draws a few pages of three templates with the settings schema as it is,
 * and again with the schema given (origin/main's, before the regrouping),
 * and says whether the HTML differs. Settings only moved between groups, so
 * every page must come out byte for byte the same, design mode included.
 * With no argument it prints each page's hash, for a later comparison.
 */
import { readFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { importTemplate } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"

const oldSchema = process.argv[2] ? readFileSync(process.argv[2]) : null
const TEMPLATES = ["clothing", "coach", "merch"]
const PATHS = ["/", "/collections/all", "/cart", "/search?q=a"]

async function draw(id: string, schema: Buffer | null): Promise<Map<string, string>> {
  const imp = await importTemplate(`materia/${id}`, schema ? (files) => { files.set("config/settings_schema.json", schema) } : undefined)
  const out = new Map<string, string>()
  const panel = JSON.parse(imp.files["shopify/config/settings_panel.json"] ?? "[]") as { name: string; settings: unknown[] }[]
  console.log(`${id} ${schema ? "before" : "now"}: ${panel.map((g) => `${g.name} (${g.settings.length})`).join(", ")}`)
  const built = auditSite(imp, id, false)
  for (const design of [false, true]) {
    built.site.designMode = design
    for (const full of PATHS) {
      const [path, q = ""] = full.split("?")
      const html = String((await answer(built.site, { method: "GET", path, query: new URLSearchParams(q), body: null, cart: [] })).body)
      out.set(`${id} ${design ? "canvas" : "live"} ${full}`, html)
    }
  }
  return out
}

void (async () => {
  let differ = 0
  for (const id of TEMPLATES) {
    const now = await draw(id, null)
    const before = oldSchema ? await draw(id, oldSchema) : null
    for (const [k, html] of now) {
      const h = createHash("sha256").update(html).digest("hex").slice(0, 12)
      if (!before) { console.log(`${h}  ${k}`); continue }
      const was = before.get(k) ?? ""
      const same = was === html
      if (!same) differ++
      console.log(`${same ? "same  " : "DIFFER"}  ${k}  (${html.length} bytes)`)
      if (!same) {
        let i = 0
        while (i < html.length && html[i] === was[i]) i++
        console.log(`        before: ${JSON.stringify(was.slice(Math.max(0, i - 80), i + 120))}\n        after:  ${JSON.stringify(html.slice(Math.max(0, i - 80), i + 120))}`)
      }
    }
  }
  if (oldSchema) console.log(differ ? `\n${differ} pages differ` : "\nevery page the same")
  process.exit(differ ? 1 : 0)
})()
