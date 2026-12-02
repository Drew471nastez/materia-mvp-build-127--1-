/**
 * Sites for scripts/check-materia-export-r79.mjs: a Materia template drawn by
 * the compat engine from this checkout ("after"), or with the section files
 * of round 79's export put back as they were at BEFORE_COMMIT ("before"),
 * on a local port. A section is placed as Add section places it (its first
 * preset), where a store's page has it (header, product, cart) or on home.
 */
import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { importTemplate, serve } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { homeWith, sectionAsAdded } from "./theme-templates/sections"
import type { StoredSection } from "../lib/storelib-theme/compat/page"

export const BEFORE_COMMIT = "f1692b4d6"

/** `files` (theme paths) as they were at BEFORE_COMMIT: changed ones put back, new ones taken out. */
function putBack(files: Map<string, Buffer>, paths: string[]) {
  for (const rel of paths) {
    try {
      files.set(rel, execFileSync("git", ["show", `${BEFORE_COMMIT}:theme-packages/materia/base/${rel}`], { maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }))
    } catch {
      files.delete(rel)
    }
  }
}

export async function startSite(template: string, opts: { before?: string[] } = {}) {
  const imported = await importTemplate(`materia/${template}`, opts.before ? (files) => putBack(files, opts.before!) : undefined)
  const built = auditSite(imported, template, false)
  const served = await serve(built, join("scripts", "theme-templates", "products", template), { eager: true })
  const original = JSON.parse(JSON.stringify(built.site.pages)) as Record<string, StoredSection[]>
  const product = built.site.products.find((p) => ((p.settings.options as unknown[]) ?? []).length) ?? built.site.products[0]
  const has = (type: string) => imported.files[`sections/${type}.storelib`] !== undefined
  /** The section as Add section places it, drawn where a store's page has it, or on home. Returns the path, or null when the theme has no such section. */
  const place = (type: string): { path: string; id: string } | null => {
    if (!has(type)) return null
    built.site.pages = JSON.parse(JSON.stringify(original))
    const pages = built.site.pages as Record<string, StoredSection[]>
    const section = sectionAsAdded(imported, type, "r79_section").section
    const productPath = `/products/${product.settings.slug}`
    for (const [key, path] of [["product", productPath], ["cart", "/cart"], ["collection", "/collections/new-in"], ["list-collections", "/collections"], ["blog", "/blogs/news"], ["article", null]] as const) {
      const list = pages[key]
      const at = list?.findIndex((s) => s.type === type && s.group !== "overlay") ?? -1
      if (!list || at < 0 || !path) continue
      section.id = list[at].id
      if (list[at].group) section.group = list[at].group
      if (list[at].slot) section.slot = list[at].slot
      list[at] = section
      return { path, id: section.id }
    }
    if (/^main-product/.test(type) && pages.product) {
      const at = pages.product.findIndex((s) => /^main-product/.test(s.type))
      if (at >= 0) { section.id = pages.product[at].id; pages.product[at] = section; return { path: productPath, id: section.id } }
    }
    pages.home = homeWith(built, [section]).filter((s) => s === section || !(s.type === section.type && s.group === "overlay"))
    return { path: "/", id: section.id }
  }
  return {
    base: served.base,
    place,
    has,
    reset: () => { built.site.pages = JSON.parse(JSON.stringify(original)) },
    close: () => served.server.close(),
  }
}
