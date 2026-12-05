/**
 * ===========================================================================
 *  THE SECTION CATALOGUE, AS A CONNECTED AGENT READS IT
 * ===========================================================================
 * An agent could search the sections by a word and could read the controls
 * of a section already on a page. It could not list what the site has, and
 * it could not read what a section type takes before adding it, so a new
 * section's settings were a guess that the page tools then refused.
 *
 *   listSectionTypes     every type, a page at a time, by category, origin
 *                        or words (the search in ./components.ts)
 *   describeSectionType  one type whole: every setting with what its
 *                        control takes, every block it holds, its presets
 *   describeBlockType    one theme block the same way
 *   fieldView            one setting, small: the one shape every read uses
 *
 * All from the schema map built from this install's own files
 * (lib/website-builder/agent/schemas.ts): the schemas the page tools check a
 * write against are the schemas shown, so what is listed is what is taken.
 *
 * Pure. tests/external-ai-r83.test.ts drives it.
 */
import type { BlockSchema, SchemaField, SectionSchema } from "@/lib/website-builder/types"
import { blockCatalogFor, type SchemaMap } from "@/lib/website-builder/agent/schemas"
import { searchComponents } from "./components"

/** A setting as an agent needs it: its id, what it is, and what it will take. Nothing it cannot act on. */
export interface FieldView {
  id: string
  type: string
  label: string
  default?: unknown
  options?: string[]
  min?: number
  max?: number
  step?: number
  unit?: string
  visible_if?: string
  responsive?: true
  limit?: number
}

/** Controls that show words in the sidebar and hold no value. */
const NO_VALUE = new Set(["header", "paragraph"])

const short = (v: unknown): unknown => (typeof v === "string" && v.length > 160 ? `${v.slice(0, 157)}...` : v)

export function fieldView(f: SchemaField): FieldView {
  return {
    id: f.id,
    type: f.type,
    label: f.label,
    ...(f.default !== undefined && f.default !== "" ? { default: short(f.default) } : {}),
    ...(f.options?.length ? { options: f.options.map((o) => o.value) } : {}),
    ...(f.min !== undefined ? { min: f.min } : {}),
    ...(f.max !== undefined ? { max: f.max } : {}),
    ...(f.step !== undefined ? { step: f.step } : {}),
    ...(f.unit ? { unit: f.unit } : {}),
    ...(f.visible_if ? { visible_if: f.visible_if } : {}),
    ...(f.responsive ? { responsive: true as const } : {}),
    ...(f.limit !== undefined ? { limit: f.limit } : {}),
  }
}

export function fieldViews(fields: SchemaField[] | undefined): FieldView[] {
  return (fields ?? []).filter((f) => f && typeof f.id === "string" && !NO_VALUE.has(f.type)).map(fieldView)
}

export interface CatalogueOptions {
  categories?: Record<string, string>
  /** The creator's own section types. */
  custom?: Set<string>
  /** Types Add section offers. */
  addable?: Set<string>
  purpose?: (type: string) => string | null
}

export interface CatalogueEntry {
  type: string
  name: string
  category: string
  origin: "theme" | "yours"
  addable: boolean
  about: string
  settings: number
  blocks: string[]
}

function entryOf(type: string, schema: SectionSchema, opts: CatalogueOptions): CatalogueEntry {
  const category = schema.category ?? opts.categories?.[type] ?? ""
  return {
    type,
    name: schema.name ?? type,
    category,
    origin: opts.custom?.has(type) ? "yours" : "theme",
    addable: opts.addable ? opts.addable.has(type) : type !== "header" && type !== "footer",
    about: (schema.description ?? opts.purpose?.(type) ?? "").replace(/\s+/g, " ").trim().slice(0, 140),
    settings: fieldViews(schema.fields).length,
    blocks: (schema.blocks ?? []).map((b) => b.type),
  }
}

export const CATALOGUE_PAGE = 30
export const CATALOGUE_MAX = 60

export interface CatalogueList {
  total: number
  offset: number
  returned: number
  /** Pass as `offset` for the next page, or null when this is the last. */
  next_offset: number | null
  categories: Record<string, number>
  section_types: CatalogueEntry[]
}

/**
 * The types this site has, a page at a time. With `query`, the ones that
 * match it, best first; without, in category then name order, which is a
 * stable order to page through.
 */
export function listSectionTypes(
  schemas: SchemaMap,
  args: { query?: string; category?: string; origin?: string; addable_only?: boolean; offset?: number; limit?: number },
  opts: CatalogueOptions = {},
): CatalogueList {
  let entries = Object.entries(schemas).map(([type, schema]) => entryOf(type, schema, opts))
  const categories: Record<string, number> = {}
  for (const e of entries) categories[e.category || "other"] = (categories[e.category || "other"] ?? 0) + 1

  if (args.query?.trim()) {
    const ranked = searchComponents(schemas, args.query, { ...opts, limit: 40 }).map((h) => h.type)
    const at = new Map(ranked.map((t, i) => [t, i]))
    entries = entries.filter((e) => at.has(e.type)).sort((a, b) => at.get(a.type)! - at.get(b.type)!)
  } else {
    entries.sort((a, b) => Number(b.origin === "yours") - Number(a.origin === "yours") || a.category.localeCompare(b.category) || a.type.localeCompare(b.type))
  }
  if (args.category) entries = entries.filter((e) => (e.category || "other") === args.category)
  if (args.origin === "yours" || args.origin === "theme") entries = entries.filter((e) => e.origin === args.origin)
  if (args.addable_only) entries = entries.filter((e) => e.addable)

  const total = entries.length
  const offset = Math.max(0, Math.floor(args.offset ?? 0))
  const limit = Math.max(1, Math.min(Math.floor(args.limit ?? CATALOGUE_PAGE), CATALOGUE_MAX))
  const page = entries.slice(offset, offset + limit)
  return { total, offset, returned: page.length, next_offset: offset + page.length < total ? offset + page.length : null, categories, section_types: page }
}

function blockView(b: BlockSchema) {
  return {
    type: b.type,
    name: b.name,
    ...(b.limit !== undefined ? { limit: b.limit } : {}),
    ...(b.theme ? { theme_block: true } : {}),
    ...(b.accepts?.length ? { holds: b.accepts } : {}),
    ...(b.max_blocks !== undefined ? { max_blocks: b.max_blocks } : {}),
    settings: fieldViews(b.fields),
  }
}

/** Types whose names are nearest to one that is not there: shared letters first, then a common prefix. */
export function nearest(wanted: string, known: string[], n = 5): string[] {
  const w = wanted.toLowerCase().replace(/[^a-z0-9]+/g, "")
  if (!w) return known.slice(0, n)
  const score = (k: string) => {
    const c = k.toLowerCase().replace(/[^a-z0-9]+/g, "")
    if (c === w) return 100
    if (c.includes(w) || w.includes(c)) return 60 + Math.min(c.length, w.length)
    let prefix = 0
    while (prefix < c.length && prefix < w.length && c[prefix] === w[prefix]) prefix++
    const parts = wanted.toLowerCase().split(/[^a-z0-9]+/).filter((p) => p.length > 2)
    return prefix * 3 + parts.filter((p) => c.includes(p)).length * 10
  }
  return known
    .map((k) => ({ k, s: score(k) }))
    .filter((x) => x.s >= 6)
    .sort((a, b) => b.s - a.s || a.k.localeCompare(b.k))
    .slice(0, n)
    .map((x) => x.k)
}

export type TypeView = { ok: true; value: Record<string, unknown> } | { ok: false; error: string }

/** One section type whole: what storelib_edit_page will take for it. */
export function describeSectionType(schemas: SchemaMap, type: string, opts: CatalogueOptions & { writable?: (path: string) => boolean } = {}): TypeView {
  const schema = schemas[type]
  if (!schema) {
    const near = nearest(type, Object.keys(schemas))
    return { ok: false, error: `There is no section type "${type}" on this site.${near.length ? ` Close names: ${near.join(", ")}.` : ""} storelib_list_section_types lists them all.` }
  }
  const entry = entryOf(type, schema, opts)
  const path = `sections/${type}.storelib`
  const declared = (schema.blocks ?? []).map(blockView)
  const accepts = schema.accepts ?? []
  const themeBlocks = accepts.length
    ? Object.values(blockCatalogFor(schemas))
        .filter((b) => (accepts.includes("@theme") ? !b.private : accepts.includes(b.type)))
        .map((b) => b.type)
    : []
  return {
    ok: true,
    value: {
      type,
      name: entry.name,
      category: entry.category,
      origin: entry.origin,
      addable: entry.addable,
      ...(entry.about ? { about: entry.about } : {}),
      file: { path, writable: opts.writable ? opts.writable(path) : false },
      settings: fieldViews(schema.fields),
      blocks: declared,
      ...(themeBlocks.length ? { theme_blocks_it_holds: themeBlocks } : {}),
      ...(schema.max_blocks !== undefined ? { max_blocks: schema.max_blocks } : {}),
      presets: (schema.presets ?? []).map((p) => p.name),
      use: entry.addable
        ? `Add it with storelib_edit_page: { "op": "add_section", "section_type": "${type}" }. It arrives filled from its first preset; send "settings" with any of the ids above to change them.`
        : "It is part of every page and is not added. Change its settings with storelib_update_settings.",
    },
  }
}

/** One theme block the same way. */
export function describeBlockType(schemas: SchemaMap, type: string): TypeView {
  const catalog = blockCatalogFor(schemas)
  const block = catalog[type]
  if (!block) {
    const near = nearest(type, Object.keys(catalog))
    return { ok: false, error: `There is no theme block "${type}" on this site.${near.length ? ` Close names: ${near.join(", ")}.` : ""} The theme blocks are: ${Object.keys(catalog).sort().join(", ") || "none"}. A block a section declares itself is listed under that section type.` }
  }
  return {
    ok: true,
    value: {
      ...blockView(block),
      file: { path: `blocks/${type}.storelib` },
      presets: (block.presets ?? []).map((p) => p.name),
      use: `A section that holds theme blocks takes it with storelib_edit_page: { "op": "add_block", "section_id": "...", "block_type": "${type}" }.`,
    },
  }
}
