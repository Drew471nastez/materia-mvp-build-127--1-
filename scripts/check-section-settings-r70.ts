/**
 * Does every section setting change what the section draws? (round 70)
 *
 *   node --import tsx scripts/check-section-settings-r70.ts [section ...] [--template default] [--out FILE]
 *   R70_SECTIONS="slideshow rich-text" R70_OUT=out.json node <scratchpad>/r65/m4/run-some.mjs scripts/check-section-settings-r70.ts
 *
 * Each section of theme-packages/materia/base is put on a page alone, as Add
 * section puts it (its preset, scripts/theme-templates/sections.ts), and drawn
 * through the engine as the live website draws it. Then, one setting at a
 * time, its value is changed to another value its schema allows, and the
 * section is drawn again. A setting whose change leaves the section's markup
 * exactly as it was does nothing on the page: nothing drawn for it, and
 * nothing written that a script could read.
 *
 * A setting that only matters once another is on (a speed under Autoplay) is
 * tried a second time with every checkbox of the section turned on and every
 * empty text and colour filled, and a third time with every checkbox off (a
 * margin under "Remove spacing"), and once more with its visible_if met where
 * that is a plain value. One shown only with a picture, a product or a video
 * the fixture has none of is listed apart ("conditional"), and so is a
 * legacy id the panel hides ({{ false }}). What is left is listed as dead.
 *
 * Settings that are not values (header, paragraph), and resources the
 * fixture cannot fill (a product, a collection, a menu, a picture), are
 * left out and counted as "not tried".
 */
import { writeFileSync } from "node:fs"

import { CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared"
import { answer } from "../lib/storelib-theme/compat/site"
import type { SchemaField } from "../lib/website-builder/types"
import { importTemplate } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { ALONE_ID, sectionAsAdded, sectionMarkup, sectionTypesOf } from "./theme-templates/sections"

const args = [...process.argv.slice(2), ...(process.env.R70_SECTIONS ?? "").split(/\s+/).filter(Boolean), ...(process.env.R70_OUT ? ["--out", process.env.R70_OUT] : [])]
const value = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined)
const template = value("--template") ?? "default"
const OUT = value("--out")
const names = args.filter((a, i) => !a.startsWith("--") && !["--out", "--template"].includes(args[i - 1]))

const SKIP = new Set(["header", "paragraph", "product", "collection", "blog", "page", "link_list", "image_picker", "video", "product_list", "collection_list", "font_picker", "metaobject", "metaobject_list", "article", "focal_point"])
const TEXT = new Set(["text", "textarea", "inline_richtext", "richtext", "html", "liquid", "url", "video_url"])

/** Another value the setting can hold, or undefined when there is none to try. */
function otherValue(f: SchemaField, now: unknown): unknown {
  const t = String(f.type)
  if (t === "checkbox") return !(now === true || now === "true")
  if (t === "range" || t === "number") {
    const min = typeof f.min === "number" ? f.min : 0
    const max = typeof f.max === "number" ? f.max : min + 100
    const cur = Number(now ?? f.default ?? min)
    return cur === max ? min : max
  }
  if (t === "select" || t === "radio" || t === "text_alignment") {
    const opts = (f.options ?? []).map((o) => String((o as { value: unknown }).value))
    const pick = opts.find((o) => o !== String(now ?? f.default ?? ""))
    return pick ?? (t === "text_alignment" ? (now === "center" ? "left" : "center") : undefined)
  }
  if (t === "color" || t === "color_background") return now === "#1d6b4f" ? "#7a2e8f" : "#1d6b4f"
  if (t === "color_scheme") return now === "scheme-2b5c6c91-201d-4fb1-aba3-e6d562656976" ? "default" : "scheme-2b5c6c91-201d-4fb1-aba3-e6d562656976"
  if (t === "url") return "/pages/r70-probe"
  if (t === "video_url") return "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
  if (TEXT.has(t)) return t === "richtext" ? "<p>R70 probe words</p>" : "R70 probe words"
  return undefined
}

async function main() {
  const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${template}`)
  const built = auditSite(imported, template, false)
  const types = names.length ? names : sectionTypesOf(imported)
  const draw = async (section: ReturnType<typeof sectionAsAdded>["section"]) => {
    built.site.pages.home = [section]
    /* The section alone, through the Section Rendering API: what the page draws for it, without the rest of the page. */
    const out = await answer(built.site, { method: "GET", path: "/", query: new URLSearchParams({ section_id: ALONE_ID }), body: null, cart: [] })
    /* Without the ids the engine numbers per draw. */
    return (sectionMarkup(String(out.body), ALONE_ID) ?? "").replace(/\b(?:uid|id|for|aria-controls|aria-labelledby|data-id)="[^"]*\d{5,}[^"]*"/g, "")
  }
  const rows: { type: string; tried: number; skipped: number; dead: string[]; hidden: string[]; conditional: string[]; unstable?: boolean }[] = []
  let tried = 0
  let dead = 0
  for (const type of types) {
    const added = sectionAsAdded(imported, type)
    const fields = (added.schema?.fields ?? []) as SchemaField[]
    const row = { type, tried: 0, skipped: 0, dead: [] as string[], hidden: [] as string[], conditional: [] as string[], unstable: false }
    let base: string
    try {
      base = await draw(added.section)
      if ((await draw(added.section)) !== base) row.unstable = true
    } catch (e) {
      console.log(`${type}: did not draw (${String(e).slice(0, 120)})`)
      continue
    }
    if (!base) {
      rows.push(row)
      continue
    }
    /* Everything on: every checkbox true, every empty text filled. */
    const on = { ...added.section, settings: { ...added.section.settings } }
    for (const f of fields) {
      if (String(f.type) === "checkbox") on.settings[f.id] = true
      else if (TEXT.has(String(f.type)) && !(on.settings[f.id] ?? f.default)) on.settings[f.id] = otherValue(f, "")
      else if (/^color(_background)?$/.test(String(f.type)) && !(on.settings[f.id] ?? f.default)) on.settings[f.id] = otherValue(f, "")
    }
    const off = { ...on, settings: { ...on.settings } }
    for (const f of fields) if (String(f.type) === "checkbox") off.settings[f.id] = false
    let onBase: string | null = null
    let offBase: string | null = null
    for (const f of fields) {
      if (SKIP.has(String(f.type)) || !f.id) {
        row.skipped++
        continue
      }
      const now = added.section.settings?.[f.id] ?? f.default
      const next = otherValue(f, now)
      if (next === undefined) {
        row.skipped++
        continue
      }
      row.tried++
      tried++
      const changed = await draw({ ...added.section, settings: { ...added.section.settings, [f.id]: next } }).catch(() => "threw")
      if (changed !== base) continue
      onBase ??= await draw(on).catch(() => "")
      const nowOn = on.settings[f.id] ?? f.default
      const nextOn = otherValue(f, nowOn)
      const changedOn: string = nextOn === undefined ? onBase : await draw({ ...on, settings: { ...on.settings, [f.id]: nextOn } }).catch(() => "threw")
      if (changedOn !== onBase) continue
      /* And with every checkbox off: a margin is drawn only while "Remove spacing" is off. */
      offBase ??= await draw(off).catch(() => "")
      const nextOff = otherValue(f, off.settings[f.id] ?? f.default)
      const changedOff: string = nextOff === undefined ? offBase : await draw({ ...off, settings: { ...off.settings, [f.id]: nextOff } }).catch(() => "threw")
      if (changedOff !== offBase) continue
      /* Shown only when another setting says so (its visible_if): tried once more with that condition met where it is a plain value. */
      const cond = String(f.visible_if ?? "")
      if (cond && !/\{\{\s*false\s*\}\}/.test(cond)) {
        const meet = { ...added.section, settings: { ...added.section.settings } }
        let met = 0
        for (const m of cond.matchAll(/section\.settings\.(\w+)\s*(==|!=)\s*'([^']*)'/g)) {
          if (m[2] === "==") { meet.settings[m[1]] = m[3]; met++ }
          else if (meet.settings[m[1]] === m[3]) {
            const other = fields.find((x) => x.id === m[1])
            const v = other ? otherValue(other, m[3]) : undefined
            if (v !== undefined) { meet.settings[m[1]] = v; met++ }
          }
        }
        for (const m of cond.matchAll(/section\.settings\.(\w+)(?!\s*(?:==|!=|\.|\w))/g)) {
          const other = fields.find((x) => x.id === m[1])
          if (other && String(other.type) === "checkbox") { meet.settings[m[1]] = true; met++ }
        }
        if (met) {
          const meetBase = await draw(meet).catch(() => "")
          const nextMeet = otherValue(f, meet.settings[f.id] ?? f.default)
          if (nextMeet !== undefined && (await draw({ ...meet, settings: { ...meet.settings, [f.id]: nextMeet } }).catch(() => "threw")) !== meetBase) continue
        }
        /* A condition on a picture, a product or a menu the fixture has none of: not reached, listed apart. */
        if (/!= blank|== blank|\.size|\bproduct\b|\bimage\b|\bvideo\b|_image|_video/.test(cond)) {
          row.conditional.push(`${f.id} (${cond.replace(/[{}]/g, "").trim()})`)
          continue
        }
      }
      /* Hidden from the panel on purpose (a legacy id kept so saved stores read): listed apart. */
      if (/\{\{\s*false\s*\}\}/.test(String(f.visible_if ?? ""))) row.hidden.push(f.id)
      else {
        row.dead.push(`${f.id} (${f.type})`)
        dead++
      }
    }
    rows.push(row)
    if (row.dead.length || row.unstable) console.log(`${type}: ${row.dead.length} of ${row.tried} do nothing${row.unstable ? " (draws differ run to run)" : ""}${row.dead.length ? `: ${row.dead.join(", ")}` : ""}${row.conditional.length ? ` | ${row.conditional.length} not reached` : ""}`)
  }
  console.log(`\n${types.length} sections, ${tried} settings tried, ${dead} do nothing`)
  if (OUT) writeFileSync(OUT, JSON.stringify(rows, null, 1))
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
