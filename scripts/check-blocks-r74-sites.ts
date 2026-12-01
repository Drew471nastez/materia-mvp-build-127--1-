/**
 * Sites for scripts/check-blocks-r74.mjs: a Materia template drawn by the
 * compat engine's answer() from this checkout, on a local port, whose pages
 * the sweep rewrites between visits. A section is given blocks the way the
 * editor's Add block makes them (lib/website-builder/block-picker.ts
 * blockDefaults: the block schema's own defaults, from the editor's schema
 * of the section, scripts/theme-templates/sections.ts editorSchemaOf).
 */
import { execFileSync } from "node:child_process"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { importTemplate, serve } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { editorSchemaOf, homeWith, sectionAsAdded, sectionTypesOf } from "./theme-templates/sections"
import { blockDefaults } from "../lib/website-builder/block-picker"
import { CANVAS_BRIDGE, CANVAS_HEAD } from "../lib/storelib-theme/compat/canvas-bridge"
import { SHEET_COPIES_SCRIPT } from "../lib/storelib-theme/compat/sheet-copies"
import type { StoredBlock, StoredSection } from "../lib/storelib-theme/compat/page"
import { SITE_TEMPLATES } from "../lib/storelib-ai/templates/registry"
import { filled, pageHtml, schemaOf as nativeSchemaOf } from "../tests/ai-templates-p2b-kit"
import type { SectionInstance } from "../lib/website-builder/types"

/** Block types Add block offers for a section: the schema's, without the placeholders for app and theme blocks. */
export function blockTypesOf(schema: { blocks?: { type: string; name?: string }[] } | null): string[] {
  return (schema?.blocks ?? []).map((b) => b.type).filter((t) => !t.startsWith("@"))
}

/** The canvas bridge as it was before round 74: the kept copy counted (and switched off) by the theme, the section's own copies taken out of it. */
export function beforeR74(bridge: string): string {
  const out = bridge
    .replace(/try \{\n\s*Object\.defineProperty\(l, "rel"[\s\S]*?\} catch \(e\) \{\}\n/, "")
    .replace('.then(nextTurn).then(function () {\n      var el', '.then(nextTurn).then(function () {\n      links.forEach(function (l) { l.remove(); });\n      var el')
    .replace('keep(l.href, sheets ? sheets[l.getAttribute("href")] : undefined); });\n    return el;', 'keep(l.href, sheets ? sheets[l.getAttribute("href")] : undefined); l.remove(); });\n    return el;')
  if (out === bridge || /defineProperty\(l, "rel"/.test(out) || !out.includes("links.forEach(function (l) { l.remove(); });")) throw new Error("beforeR74: the bridge changed shape")
  return out
}

export async function startSweep(template: string, opts: { canvas?: boolean; draft?: boolean; sheetScript?: "installed" | "r74" } = {}) {
  /* BEFORE=1: the theme's layout as round 73 shipped it too (its one-copy script switched any copy off). */
  const imported = await importTemplate(`materia/${template}`, process.env.BEFORE === "1" || process.env.OLD_LAYOUT === "1" ? (files) => {
    const at = [...files.keys()].find((k) => /(^|\/)layout\/theme\.liquid$/.test(k))
    if (at) files.set(at, execFileSync("git", ["show", "ea1a73306:theme-packages/materia/base/layout/theme.liquid"]))
  } : undefined)
  const built = auditSite(imported, template, false)
  if (opts.canvas) built.site.designMode = true
  /* BEFORE=1: the bridge as it was before round 74, its kept stylesheets switched off by the theme like any other copy. */
  const bridge = process.env.BEFORE === "1" ? beforeR74(CANVAS_BRIDGE) : CANVAS_BRIDGE
  /*
    sheetScript (round 75's before numbers): Materia's one-live-copy stylesheet script as a store installed it
    before round 74 ("installed") or as round 74 shipped it ("r74"), in place of the one the page is now served
    with (lib/storelib-theme/compat/sheet-copies.ts): what a store's pages ran before this round.
  */
  const sheetScript = opts.sheetScript ? execFileSync("git", ["show", `${opts.sheetScript === "installed" ? "ea1a73306" : "188d68547"}:theme-packages/materia/base/layout/theme.liquid`]).toString().match(/<script>\(function\(\)\{if\(!window\.MutationObserver\)return;var reg=\{\};[\s\S]*?\}\)\(\);<\/script>/)?.[0] : null
  if (opts.sheetScript && !sheetScript) throw new Error("sheetScript: no script in that layout")
  const unfix = (html: string) => (sheetScript ? html.replace(SHEET_COPIES_SCRIPT, () => sheetScript) : html)
  const post = opts.canvas
    ? (html: string) => unfix(html).replace(/<head([^>]*)>/i, `<head$1>${CANVAS_HEAD}`).replace(/<\/body>/i, () => `<script>window.__slInspect=false;${bridge}</script></body>`)
    : sheetScript ? unfix : undefined
  /* draft: stylesheets and scripts answered as the editor's draft route answers them (round 75): revalidated on every ask, 60ms late. */
  const served = await serve(built, join("scripts", "theme-templates", "products", template), { eager: true, post, ...(opts.draft ? { assetCache: "private, max-age=0, must-revalidate", assetDelayMs: 60 } : {}) })
  const original = JSON.parse(JSON.stringify(built.site.pages)) as typeof built.site.pages
  const product = built.site.products.find((p) => ((p.settings.options as unknown[]) ?? []).length) ?? built.site.products[0]

  const schemaOf = (type: string) => editorSchemaOf(imported, type).schema
  /* A section that takes theme blocks ("@theme": Product information on theme blocks) offers every file in blocks/, each with its own schema's defaults. */
  const themeBlocksDir = join("theme-packages", "materia", "base", "blocks")
  const themeBlocks = readdirSync(themeBlocksDir).filter((f) => f.endsWith(".liquid")).map((f) => f.replace(/\.liquid$/, ""))
  const themeBlockDefaults = (type: string): Record<string, unknown> => {
    const m = readFileSync(join(themeBlocksDir, `${type}.liquid`), "utf8").match(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/)
    const out: Record<string, unknown> = {}
    for (const f of (m ? JSON.parse(m[1]).settings : []) ?? []) if (f.id && f.default !== undefined) out[f.id] = f.default
    return out
  }
  const takesThemeBlocks = (type: string) => !!schemaOf(type)?.accepts?.includes("@theme")
  /** A block as Add block makes it. */
  const block = (type: string, sectionType: string, n: number): StoredBlock => {
    const id = `r74_${type.replace(/\W+/g, "_")}_${n}`
    if (takesThemeBlocks(sectionType)) return { id, type, settings: themeBlockDefaults(type) }
    const def = schemaOf(sectionType)?.blocks?.find((b) => b.type === type)
    return { id, type, settings: blockDefaults(def) as Record<string, unknown> }
  }
  /** The section as Add section places it, with `types` in place of its preset's blocks (null keeps the preset's). */
  const sectionWithBlocks = (type: string, types: string[] | null, id = "r74_section"): StoredSection => {
    const added = sectionAsAdded(imported, type, id).section
    if (types) added.blocks = types.map((t, i) => block(t, type, i))
    return added
  }
  /** Where a section is drawn: on the product page in place of the main product section, on the cart page, on the collection page, or on home. */
  const place = (section: StoredSection): string => {
    built.site.pages = JSON.parse(JSON.stringify(original))
    const pages = built.site.pages as Record<string, StoredSection[]>
    const swapIn = (key: string, match: (s: StoredSection) => boolean, path: string) => {
      const list = pages[key]
      /* An overlay (a pop-up, a bar) is drawn one at a time by its group; it is measured on home as a section of its own instead. */
      const at = list?.findIndex((s) => match(s) && s.group !== "overlay") ?? -1
      if (!list || at < 0) return null
      section.id = list[at].id
      /* Its place in a group (header, footer, an overlay's slot) too. */
      if (list[at].group) section.group = list[at].group
      if (list[at].slot) section.slot = list[at].slot
      list[at] = section
      return path
    }
    const t = section.type
    const productPath = `/products/${product.settings.slug}`
    /* A section the store's pages already have (the header, the footer, the main product, the cart's items) is drawn where it is, in its place. */
    for (const [key, path] of [["product", productPath], ["cart", "/cart"], ["collection", "/collections/new-in"], ["list-collections", "/collections"]] as const) {
      const r = swapIn(key, (s) => s.type === t, path)
      if (r) return r
    }
    if (/^main-product/.test(t)) {
      const r = swapIn("product", (s) => /^main-product/.test(s.type), productPath)
      if (r) return r
    }
    pages.home = homeWith(built, [section]).filter((s) => s === section || !(s.type === section.type && s.group === "overlay"))
    return "/"
  }
  /** Every value a section's own select, radio and checkbox settings take (round 75: each setting changed to each of its options). */
  const settingChoices = (type: string): { id: string; values: unknown[] }[] => {
    const out: { id: string; values: unknown[] }[] = []
    for (const f of ((schemaOf(type) as { fields?: unknown[] } | null)?.fields ?? []) as { id?: string; type?: string; options?: { value: unknown }[]; default?: unknown }[]) {
      if (!f.id) continue
      if (f.type === "checkbox" || f.type === "toggle") out.push({ id: f.id, values: [!f.default, !!f.default] })
      else if ((f.type === "select" || f.type === "radio" || f.type === "alignment") && f.options?.length) out.push({ id: f.id, values: [...f.options.map((o) => o.value).filter((v) => v !== f.default), f.default ?? f.options[0].value] })
    }
    return out
  }
  /** Round 75: `place`, with a second copy of the section (its preset's blocks) right after it, so the two share their stylesheets as two sections of one type do. */
  const placeTwice = (section: StoredSection): string => {
    const at = place(section)
    for (const list of Object.values(built.site.pages as Record<string, StoredSection[]>)) {
      const i = list.indexOf(section)
      if (i < 0) continue
      const twin = sectionAsAdded(imported, section.type, `${section.id}_twin`).section
      if (section.group) twin.group = section.group
      if (section.slot) twin.slot = section.slot
      list.splice(i + 1, 0, twin)
      break
    }
    return at
  }
  return {
    settingChoices,
    placeTwice,
    base: served.base,
    close: () => served.server.close(),
    missing: served.missing,
    types: sectionTypesOf(imported),
    schemaOf,
    blockTypesOf: (type: string) => (takesThemeBlocks(type) ? themeBlocks : blockTypesOf(schemaOf(type))),
    sectionWithBlocks,
    place,
    reset: () => { built.site.pages = JSON.parse(JSON.stringify(original)) },
    productPageSections: () => ((original as Record<string, StoredSection[]>).product ?? []).map((s) => s.type),
    /** Every section type the template's own pages hold (round 75: what a second template is swept for). */
    pageSections: () => [...new Set(Object.values(original as Record<string, StoredSection[]>).flat().map((s) => s.type))],
  }
}

/*
  Storelib's own templates (lib/storelib-ai/templates): every section file
  that takes blocks, drawn as the canvas and the live page draw it
  (tests/ai-templates-p2b-kit.ts pageHtml), with its preset's settings and
  every block type its schema offers, each with its schema's defaults.
*/

export function nativePages(only?: string[]): { template: string; type: string; mode: string; sid: string; html: string }[] {
  const out: { template: string; type: string; mode: string; sid: string; html: string }[] = []
  for (const t of SITE_TEMPLATES) {
    if (only && !only.includes(t.id)) continue
    const pages = filled(t)
    const placed = new Map<string, SectionInstance>()
    for (const p of pages) for (const s of p.sections) if (!placed.has(s.type)) placed.set(s.type, s)
    for (const [file, source] of Object.entries(t.files)) {
      const type = file.replace(/^sections\//, "").replace(/\.storelib$/, "")
      let schema: ReturnType<typeof nativeSchemaOf>
      try { schema = nativeSchemaOf(source) } catch { continue }
      const kinds = (schema.blocks ?? []).map((b) => b.type).filter((x) => !x.startsWith("@"))
      if (!kinds.length) continue
      const defaults = (k: string) => Object.fromEntries((schema.blocks?.find((b) => b.type === k)?.settings ?? []).filter((f) => f.id && (f as { default?: unknown }).default !== undefined).map((f) => [f.id!, (f as { default?: unknown }).default]))
      const base = placed.get(type) ?? { id: type, type, settings: Object.fromEntries((schema.settings ?? []).filter((f) => f.id && (f as { default?: unknown }).default !== undefined).map((f) => [f.id!, (f as { default?: unknown }).default])) }
      const sid = `r74_${type}`
      const section = { ...base, id: sid, blocks: kinds.map((k, i) => ({ id: `r74_${k}_${i}`, type: k, settings: defaults(k) })) } as SectionInstance
      const key = pages.find((p) => p.sections.some((s) => s.type === type))?.key ?? "home"
      out.push({ template: t.id, type, mode: "together", sid, html: pageHtml(t, [section], key).html })
    }
  }
  return out
}

/*
  Round 75: each of a Storelib template's sections with each of its select,
  radio and checkbox settings set to each value in turn (the others at the
  preset's), drawn as the page draws it.
*/
export function nativeSettingPages(only?: string[]): { template: string; type: string; mode: string; sid: string; html: string }[] {
  const out: { template: string; type: string; mode: string; sid: string; html: string }[] = []
  for (const t of SITE_TEMPLATES) {
    if (only && !only.includes(t.id)) continue
    const pages = filled(t)
    const placed = new Map<string, SectionInstance>()
    for (const p of pages) for (const s of p.sections) if (!placed.has(s.type)) placed.set(s.type, s)
    for (const [type, base] of placed) {
      const source = t.files[`sections/${type}.storelib`]
      if (!source) continue
      let schema: ReturnType<typeof nativeSchemaOf>
      try { schema = nativeSchemaOf(source) } catch { continue }
      const key = pages.find((p) => p.sections.some((s) => s.type === type))?.key ?? "home"
      for (const f of (schema.settings ?? []) as { id?: string; type?: string; options?: { value: unknown }[]; default?: unknown }[]) {
        if (!f.id) continue
        const values = f.type === "checkbox" ? [!(base.settings?.[f.id] ?? f.default)] : (f.type === "select" || f.type === "radio") ? (f.options ?? []).map((o) => o.value).filter((v) => v !== (base.settings?.[f.id] ?? f.default)) : []
        for (const v of values) {
          const sid = `r75_${type}`
          const section = { ...base, id: sid, settings: { ...(base.settings ?? {}), [f.id]: v } } as SectionInstance
          out.push({ template: t.id, type, mode: `${f.id}=${JSON.stringify(v)}`, sid, html: pageHtml(t, [section], key).html })
        }
      }
    }
  }
  return out
}
