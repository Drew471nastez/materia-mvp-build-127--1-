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

export async function startSweep(template: string, opts: { canvas?: boolean } = {}) {
  /* BEFORE=1: the theme's layout as round 73 shipped it too (its one-copy script switched any copy off). */
  const imported = await importTemplate(`materia/${template}`, process.env.BEFORE === "1" ? (files) => {
    const at = [...files.keys()].find((k) => /(^|\/)layout\/theme\.liquid$/.test(k))
    if (at) files.set(at, execFileSync("git", ["show", "ea1a73306:theme-packages/materia/base/layout/theme.liquid"]))
  } : undefined)
  const built = auditSite(imported, template, false)
  if (opts.canvas) built.site.designMode = true
  /* BEFORE=1: the bridge as it was before round 74, its kept stylesheets switched off by the theme like any other copy. */
  const bridge = process.env.BEFORE === "1" ? beforeR74(CANVAS_BRIDGE) : CANVAS_BRIDGE
  const post = opts.canvas
    ? (html: string) => html.replace(/<head([^>]*)>/i, `<head$1>${CANVAS_HEAD}`).replace(/<\/body>/i, () => `<script>window.__slInspect=false;${bridge}</script></body>`)
    : undefined
  const served = await serve(built, join("scripts", "theme-templates", "products", template), { eager: true, post })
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
  return {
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
