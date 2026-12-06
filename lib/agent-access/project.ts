/**
 * ===========================================================================
 *  THE PROJECT TOOLS: READ THE SITE, CHANGE ITS PAGES, TEST, PREVIEW
 * ===========================================================================
 * What mcp.storelib.com offers beyond section files (./operations.ts):
 *
 *   read_project            the site in one small read: what it is, its
 *                           pages, counts of what it sells, what is open
 *   read_page               one page's sections, as an outline or in full
 *   read_section            one section: every control with what it takes
 *                           and its value now, and its blocks
 *   list_section_types      the catalogue (./catalogue.ts), a page at a time
 *   read_section_type       one type's whole schema, before adding it
 *   create_section          a new section file, placed on a page
 *   edit_section            a change to a section file the creator has
 *   update_settings         settings on a section, a block or the theme
 *   create_page             a new page, with sections from the library
 *   edit_page               several page operations as one change, with a
 *                           restore point taken first
 *   run_tests               ./checks.ts over a file or a page, and a render
 *   run_preview             the draft preview link, and the page checks
 *
 * WHAT A WRITE ANSWERS (round 83). JSON, small, with `changed`: true and the
 * new state (the file's updated_at, the page's sections in order, which
 * settings moved), or `changed`: false and why, when what was sent is what
 * was already there. A write that changes nothing writes nothing: no
 * restore point, no version, no line in the builder's log. It used to
 * answer "saved as a draft: 1 change" either way.
 *
 * SCOPE. Every read and write below is keyed on `who.installId`, which the
 * token decided (./tokens.ts); no argument an agent sends names an install,
 * a creator or a table. Page keys are checked against the same shape and
 * reserved names the public site uses, section and block ids are looked up
 * on that page, and paths go through ./protected.ts.
 *
 * NOTHING IS LOST. Before any page or theme write, a backup of the whole
 * site is taken (lib/website-builder/backups.ts, restorable from Website
 * Settings › Backups), every value is sanitised by the same function the
 * editor's save uses, and everything lands in the DRAFT columns. Section
 * files keep a version on every save (theme-file-drafts.ts).
 *
 * THE OPEN BUILDER. A page change is logged with its operations, and a
 * builder that is open replays them into what it is showing rather than
 * saving over them (app/website-builder/editor, handleAgentEvents). Without
 * the log (RUN_AGENT_MCP.sql not yet run) a page write could be undone by
 * the next autosave, so page tools refuse until it exists.
 */
import { PAGES_PER_SITE_ABUSE_CEILING } from "@/lib/billing/plan-config"
import "server-only"

import type { AgentIdentity } from "./tokens"
import { agentMayWrite, isThemeConfigFile } from "./protected"
import { readFile, writeSection, type OpResult } from "./operations"
import { siteBrief } from "./site-brief"
import { checkOps, opsScope, type PageOpInput } from "./page-ops"
import { purposeOfType } from "@/lib/storelib-ai/materia/catalogue"
import { searchComponents } from "./components"
import { ALL_CHECKS, CHECK_NAMES, checkId, checkPageState, checkSectionFile, renderChecks, resultsView, type CheckResult, type ExternalCheck } from "./checks"
import { describeBlockType, describeSectionType, fieldViews, listSectionTypes, nearest } from "./catalogue"
import { validateSection } from "@/lib/storelib-ai/validate"
import { applyOp, blockSpecs, buildSection, fieldsFor, maxBlocks, type ThemeOp, type ThemeState } from "@/lib/website-builder/agent/operations"
import { applySourceEdits } from "@/lib/website-builder/agent/code-edits"
import { installContextFor, schemaMapFor, schemaOf, type InstallContext, type SchemaMap } from "@/lib/website-builder/agent/schemas"
import { platformSettingsDoc } from "@/lib/storelib-theme/platform-settings"
import { editorContent } from "@/lib/website-builder/theme-file-drafts"
import { sanitizeSections } from "@/lib/website-builder/sanitize-sections"
import { takeBackup } from "@/lib/website-builder/backups"
import { BLOG_PAGE_KEYS, BUILT_IN_PAGE_KEYS, pageKeyFromSegment, pageTitleFromKey } from "@/lib/website-builder/site-pages"
import { blogArticleSections, blogListingSections } from "@/lib/website-builder/blog-page"
import { ADDABLE_SECTIONS, SECTION_CATEGORIES } from "@/lib/website-builder/section-schemas"
import { newPreviewToken } from "@/lib/website-builder/preview-link"
import { siteOrigin } from "@/lib/website-builder/site-seo-data"
import { toPageSlug } from "@/lib/sites/slug"
import type { BlockInstance, SectionInstance } from "@/lib/website-builder/types"
import { shopProducts } from "@/lib/website-builder/shop-products"
import { storeMenusOrNull, withStoreMenus, writeStoreMenus } from "@/lib/website-builder/store-menus-server"
import { fileCols, resolveRefs } from "@/lib/website-builder/theme-file-refs"

type Db = { from: (table: string) => any } // eslint-disable-line @typescript-eslint/no-explicit-any

const NOT_READY = "Page changes over MCP need RUN_AGENT_MCP.sql to be run once on this Storelib database. Section files work already."

export interface Focus {
  page_key: string
  section_id: string | null
  block_id: string | null
  updated_at: string
}

/* ── reads ─────────────────────────────────────────────────────────── */

/**
 * The creator's own files that change what a page op may do: sections (the
 * schema map), theme blocks (what Add block lists, ./page-ops.ts), and the
 * Theme settings files (what update_theme takes). The same files the builder
 * reads for the same things.
 */
const CONTEXT_FILES = ["layout/theme.storelib", "config/settings_schema.json", "shopify/config/settings_panel.json"]
async function customSources(db: Db, installId: string): Promise<Record<string, string>> {
  const cols = await fileCols("path, content, draft_content")
  const files = () => db.from("store_theme_custom_files").select(cols).eq("install_id", installId)
  const reads = await Promise.all([files().like("path", "sections/%"), files().like("path", "blocks/%"), files().in("path", CONTEXT_FILES)])
  const data = await resolveRefs(reads.flatMap((r: { data?: unknown[] | null }) => r.data ?? []) as { path: string; content: string; draft_content?: string | null }[])
  const out: Record<string, string> = {}
  for (const row of (data ?? []) as { path: string; content: string; draft_content?: string | null }[]) {
    const src = editorContent(row)
    if (typeof src === "string" && src.trim()) out[row.path] = src
  }
  return out
}

export async function schemasFor(db: Db, installId: string): Promise<{ schemas: SchemaMap; custom: Set<string>; sources: Record<string, string> }> {
  const sources = await customSources(db, installId)
  const custom = new Set(Object.keys(sources).filter((p) => p.startsWith("sections/")).map((p) => p.replace(/^sections\//, "").replace(/\.storelib$/, "")))
  return { schemas: schemaMapFor(sources), custom, sources }
}

/** What the creator has open in the builder, or null. Fail-soft: the table may not exist yet. */
export async function readFocus(db: Db, installId: string): Promise<Focus | null> {
  try {
    const { data, error } = await db.from("theme_editor_focus").select("page_key, section_id, block_id, updated_at").eq("install_id", installId).maybeSingle()
    if (error || !data) return null
    return data as Focus
  } catch {
    return null
  }
}

/** The theme being edited, with the store's menus over its own: menus belong to the store (lib/website-builder/store-menus-server.ts). */
export async function readTheme(db: Db, installId: string, creatorId: string): Promise<{ settings: Record<string, unknown>; rowId: string | null }> {
  const [{ data }, menus] = await Promise.all([
    db.from("store_theme_settings").select("id, settings, draft_settings").eq("install_id", installId).maybeSingle(),
    storeMenusOrNull(db, creatorId),
  ])
  const settings = (data?.draft_settings ?? data?.settings ?? {}) as Record<string, unknown>
  return { settings: withStoreMenus(settings, menus), rowId: (data?.id as string | undefined) ?? null }
}

export async function readPageRow(db: Db, installId: string, pageKey: string): Promise<{ id: string | null; sections: SectionInstance[] }> {
  const { data } = await db.from("store_theme_pages").select("id, sections, draft_sections").eq("install_id", installId).eq("page_key", pageKey).maybeSingle()
  const sections = ((data?.draft_sections ?? data?.sections ?? []) as SectionInstance[]) || []
  /* The blog's templates exist before anybody arranges them: their generated layout, around main_blog or main_article (lib/website-builder/blog-page.ts). */
  if (!data && BLOG_PAGE_KEYS.includes(pageKey)) {
    const home = await readPageRow(db, installId, "home")
    return { id: null, sections: sanitizeSections(pageKey === "blogs" ? blogListingSections(home.sections, {}) : blogArticleSections(home.sections, {})) }
  }
  return { id: (data?.id as string | undefined) ?? null, sections: sanitizeSections(Array.isArray(sections) ? sections : []) }
}

/** A page that is there before it is stored: home, and the blog's two templates. */
const alwaysThere = (key: string) => key === "home" || BLOG_PAGE_KEYS.includes(key)

async function pageKeys(db: Db, installId: string): Promise<string[]> {
  const { data } = await db.from("store_theme_pages").select("page_key").eq("install_id", installId)
  return ((data ?? []) as { page_key: string }[]).map((r) => r.page_key).sort()
}

/** Every page of this install, home first: the list storelib_read_data pages a page at a time. */
export async function pageKeysOf(db: Db, installId: string): Promise<string[]> {
  const keys = await pageKeys(db, installId)
  const all = keys.includes("home") ? keys : ["home", ...keys]
  return all.sort((a, b) => (a === "home" ? -1 : b === "home" ? 1 : a.localeCompare(b)))
}

const json = (value: unknown): string => JSON.stringify(value)

/** "There is no page x", with the pages there are: the next call can be the right one. */
async function noSuchPage(db: Db, installId: string, raw: unknown) {
  const keys = await pageKeysOf(db, installId)
  const near = typeof raw === "string" ? nearest(raw, keys, 3) : []
  return bad(`There is no page "${String(raw)}" on this site.${near.length ? ` Close: ${near.join(", ")}.` : ""} The pages are: ${keys.join(", ")}. Leave \`page\` out for the page open in the builder, else home.`, 404)
}

/** A page key an agent named, checked, or the open page, or home. */
function pageKeyOf(raw: unknown, focus: Focus | null): string | null {
  if (raw === undefined || raw === null || raw === "") return focus?.page_key ?? "home"
  if (typeof raw !== "string") return null
  const key = raw.trim().toLowerCase().replace(/^\//, "")
  if (key === "home" || key === "product" || key === "products" || key === "search" || BLOG_PAGE_KEYS.includes(key)) return key
  return pageKeyFromSegment(key)
}

const bad = (error: string, status = 400) => ({ ok: false as const, status, error })

export async function readProject(db: Db, who: AgentIdentity): Promise<OpResult<string>> {
  const [brief, focus, keys, { custom, schemas }] = await Promise.all([siteBrief(db, who), readFocus(db, who.installId), pageKeysOf(db, who.installId), schemasFor(db, who.installId)])
  if (brief.ok === false) return brief
  const install = installContextFor(schemas)
  const b = brief.value
  const sectionsOn = new Map(b.pages.map((p) => [p.key, p.sections]))
  return {
    ok: true,
    value: json({
      site: { name: b.name, address: b.address, live: b.live, language: b.language, brand: b.brand, seo: b.seo },
      theme: {
        /* Which language its section files are written in: Storelib's own, or Liquid on a theme imported from Shopify. */
        format: install.compat ? "shopify" : "storelib",
        fonts: b.look.fonts,
        button_style: b.look.button_style,
        default_color_scheme: b.look.default_color_scheme,
        color_schemes: b.look.color_schemes.map((c) => c.key),
      },
      pages: keys.map((k) => ({ key: k, title: pageTitleFromKey(k), sections: (sectionsOn.get(k) ?? []).map((x) => x.type) })),
      /* The blog's templates on a Storelib theme: every list of posts ("blogs", around main_blog) and every post ("article", around main_article). Posts are written in Website Settings › Blog, never typed into a section. */
      ...(install.compat ? {} : { blog_templates: BLOG_PAGE_KEYS.map((k) => ({ key: k, title: pageTitleFromKey(k), stored: keys.includes(k) })) }),
      store: {
        published_products: b.products.length,
        examples: b.products.slice(0, 5).map((p) => ({ title: p.title, price: p.price, kind: p.kind })),
      },
      your_section_types: [...custom].sort(),
      theme_blocks: Object.keys(install.blocks).sort(),
      /* Everything Theme settings shows, and how to change it: the theme's settings, Storelib's own, menus and colour schemes. */
      theme_settings: themeSettingsBrief(install),
      open_in_builder: focus ? { page: focus.page_key, section_id: focus.section_id, block_id: focus.block_id, at: focus.updated_at } : null,
      next: "storelib_read_page for a page's sections. storelib_read_data for products, collections, menus and theme settings. storelib_list_section_types for what can be added.",
    }),
  }
}

/** Where each part of Theme settings is, for an agent: the same places a repository's README names. */
function themeSettingsBrief(install: InstallContext) {
  const panels = (platformSettingsDoc(install.compat ? "shopify" : "storelib", install).panels as { name: string; shown: boolean; settings: { id: string; type: string; shown?: boolean }[] }[]).filter((p) => p.shown)
  return {
    change_with: install.compat
      ? "storelib_update_settings with scope \"theme\" for Storelib's own settings below; the theme's own are its shopify/config/settings_schema.json and its values"
      : "storelib_update_settings with scope \"theme\" (storelib_read_data kind \"theme_settings\" lists them), or the files config/settings_data.json (values) and config/settings_schema.json (what they are) with storelib_edit_section",
    /* An imported theme's few by id; a Storelib theme's are its Theme settings, read in config/settings_schema.json. */
    storelib_settings: install.compat ? panels.map((p) => ({ panel: p.name, ids: p.settings.filter((f) => f.type !== "header" && f.shown !== false).map((f) => f.id) })) : panels.map((p) => p.name),
    menus: "the store's menus, shared by every theme: update_theme with \"menus\"",
    colour_schemes: install.compat ? "the theme's own, under its color_schemes setting" : "update_theme with \"color_schemes\" (a built-in scheme keeps only what differs) and \"default_color_scheme\"",
  }
}

/** The words a section shows first, so an outline says which hero is which. */
function firstWords(section: SectionInstance): string {
  for (const id of ["heading", "title", "headline", "text", "label", "name"]) {
    const v = section.settings?.[id]
    if (typeof v === "string" && v.trim()) return v.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)
  }
  return ""
}

const blockOutline = (blocks: BlockInstance[] | undefined, above: string[] = []): unknown[] =>
  (blocks ?? []).map((b) => {
    const path = [...above, b.id].join("/")
    return { id: path, type: b.type, ...(b.blocks?.length ? { blocks: blockOutline(b.blocks, [...above, b.id]) } : {}) }
  })

const blockFull = (blocks: BlockInstance[] | undefined, above: string[] = []): unknown[] =>
  (blocks ?? []).map((b) => {
    const path = [...above, b.id].join("/")
    return { id: path, type: b.type, ...(b.static ? { static: true } : {}), ...(b.hidden ? { hidden: true } : {}), settings: b.settings ?? {}, ...(b.blocks?.length ? { blocks: blockFull(b.blocks, [...above, b.id]) } : {}) }
  })

export async function readPage(db: Db, who: AgentIdentity, args: { page?: unknown; detail?: unknown; offset?: unknown; limit?: unknown }): Promise<OpResult<string>> {
  const focus = await readFocus(db, who.installId)
  const key = pageKeyOf(args.page, focus)
  if (!key) return noSuchPage(db, who.installId, args.page)
  const { id, sections } = await readPageRow(db, who.installId, key)
  if (!id && !alwaysThere(key)) return noSuchPage(db, who.installId, args.page)
  const full = args.detail === "full"
  /* In full, a page at a time: a long page's settings are tens of thousands of characters, and half a JSON document is no document. */
  const offset = typeof args.offset === "number" && args.offset > 0 ? Math.floor(args.offset) : 0
  const limit = full ? Math.max(1, Math.min(typeof args.limit === "number" ? Math.floor(args.limit) : 8, 20)) : sections.length
  const shown = full ? sections.slice(offset, offset + limit) : sections
  return {
    ok: true,
    value: json({
      page: key,
      open_in_builder: focus?.page_key === key,
      total_sections: sections.length,
      ...(full ? { offset, returned: shown.length, next_offset: offset + shown.length < sections.length ? offset + shown.length : null } : {}),
      sections: shown.map((sec, i) =>
        full
          ? { index: offset + i, id: sec.id, type: sec.type, name: sec.name, ...(sec.hidden ? { hidden: true } : {}), settings: sec.settings ?? {}, blocks: blockFull(sec.blocks) }
          : { index: i, id: sec.id, type: sec.type, name: sec.name, ...(sec.hidden ? { hidden: true } : {}), ...(firstWords(sec) ? { shows: firstWords(sec) } : {}), settings: Object.keys(sec.settings ?? {}).length, blocks: blockOutline(sec.blocks) },
      ),
      next: full
        ? "storelib_read_section with a section_id for what each control takes."
        : "storelib_read_section with a section_id for its controls, values and blocks. detail \"full\" returns every section's values, a few sections at a time.",
    }),
  }
}

export async function readSelectedSection(db: Db, who: AgentIdentity, args: { page?: unknown; section_id?: unknown }): Promise<OpResult<string>> {
  const focus = await readFocus(db, who.installId)
  const key = pageKeyOf(args.page, focus)
  if (!key) return noSuchPage(db, who.installId, args.page)
  const wantedId = typeof args.section_id === "string" && args.section_id ? args.section_id : focus?.page_key === key ? focus?.section_id : null
  const [{ sections }, { schemas, custom }] = await Promise.all([readPageRow(db, who.installId, key), schemasFor(db, who.installId)])
  const listed = sections.map((x) => `${x.id} (${x.type})`).join(", ") || "none"
  if (!wantedId) {
    return bad(`Pass section_id: nothing is selected in the builder on "${key}"${focus ? "" : " (it is closed)"}. The sections on "${key}" are: ${listed}.`, 404)
  }
  const section = sections.find((x) => x.id === wantedId)
  if (!section) return bad(`There is no section "${wantedId}" on "${key}". Its sections are: ${listed}. A section on another page needs \`page\`.`, 404)
  const path = `sections/${section.type}.storelib`
  const writable = agentMayWrite(path).ok
  const fields = schemaOf(schemas, section.type) ? fieldsFor(section.type, schemas) : []
  const known = new Set(fields.map((f) => f.id))
  const values = section.settings ?? {}
  const stray = Object.keys(values).filter((k) => !known.has(k))
  const cap = maxBlocks(section.type, schemas)
  return {
    ok: true,
    value: json({
      page: key,
      section: { id: section.id, type: section.type, name: section.name, ...(section.hidden ? { hidden: true } : {}), selected_in_builder: focus?.section_id === section.id },
      file: { path, origin: custom.has(section.type) ? "yours" : "theme", writable, ...(writable ? {} : { note: "Built in and read-only. To change how it is built, write your own section beside it; its settings and blocks can still be changed." }) },
      /* Each control with what it takes and its value now: the ids and values storelib_update_settings checks against. */
      settings: fieldViews(fields).map((f) => ({ ...f, value: values[f.id] === undefined ? null : values[f.id] })),
      ...(stray.length ? { values_with_no_control: stray } : {}),
      block_types: blockSpecs(section.type, schemas).map((bl) => ({ type: bl.type, name: bl.name, ...(bl.limit !== undefined ? { limit: bl.limit } : {}), settings: fieldViews(bl.fields) })),
      ...(cap !== undefined ? { max_blocks: cap } : {}),
      blocks: blockFull(section.blocks),
      change: "Settings: storelib_update_settings with this section_id. Blocks: storelib_edit_page with add_block, update_block, move_block or remove_block; a block inside another is named by its path, outer/inner.",
    }),
  }
}

export async function findComponents(db: Db, who: AgentIdentity, query: unknown, limit?: unknown): Promise<OpResult<string>> {
  const { schemas, custom } = await schemasFor(db, who.installId)
  const hits = searchComponents(schemas, typeof query === "string" ? query : "", {
    categories: SECTION_CATEGORIES,
    custom,
    addable: new Set([...ADDABLE_SECTIONS, ...custom]),
    limit: typeof limit === "number" ? limit : undefined,
    purpose: purposeOfType,
  })
  return { ok: true, value: json({ query: typeof query === "string" ? query : "", results: hits.map(({ score: _score, ...h }) => h) }) }
}

/** The catalogue, a page at a time (./catalogue.ts). */
export async function sectionTypes(db: Db, who: AgentIdentity, args: Record<string, unknown>): Promise<OpResult<string>> {
  const { schemas, custom } = await schemasFor(db, who.installId)
  const list = listSectionTypes(
    schemas,
    {
      query: typeof args.query === "string" ? args.query : undefined,
      category: typeof args.category === "string" ? args.category : undefined,
      origin: typeof args.origin === "string" ? args.origin : undefined,
      addable_only: args.addable_only === true,
      offset: typeof args.offset === "number" ? args.offset : undefined,
      limit: typeof args.limit === "number" ? args.limit : undefined,
    },
    { categories: SECTION_CATEGORIES, custom, purpose: purposeOfType },
  )
  if (typeof args.category === "string" && args.category && list.total === 0 && !(args.category in list.categories)) {
    return bad(`There is no category "${args.category}". The categories are: ${Object.keys(list.categories).sort().join(", ")}.`, 404)
  }
  return { ok: true, value: json({ ...list, next: "storelib_read_section_type with a type for every setting and block it takes." }) }
}

/** One section type, or one theme block, whole. */
export async function sectionType(db: Db, who: AgentIdentity, args: Record<string, unknown>): Promise<OpResult<string>> {
  const type = typeof args.type === "string" ? args.type.trim() : ""
  const { schemas, custom } = await schemasFor(db, who.installId)
  const view =
    args.kind === "block"
      ? describeBlockType(schemas, type)
      : describeSectionType(schemas, type, { categories: SECTION_CATEGORIES, custom, purpose: purposeOfType, writable: (path) => agentMayWrite(path).ok })
  if (view.ok === false) return bad(view.error, 404)
  return { ok: true, value: json(view.value) }
}

/* ── writes ────────────────────────────────────────────────────────── */

/** Whether the activity log can carry a page change. Asked before anything is written. */
async function logReady(db: Db): Promise<boolean> {
  try {
    const { error } = await db.from("theme_agent_activity").select("id, detail").limit(0)
    return !error
  } catch {
    return false
  }
}

async function logPage(db: Db, who: AgentIdentity, action: "page" | "page_created", pageKey: string, ops: ThemeOp[]) {
  await db.from("theme_agent_activity").insert({
    install_id: who.installId,
    token_id: who.tokenId,
    agent_name: who.name,
    path: `pages/${pageKey}`,
    action,
    detail: { page: pageKey, ops },
  })
}

/** What a batch did to the page and the theme, counted from the two states rather than from what was asked. */
export interface PatchChanges {
  sections_added: { id: string; type: string; index: number }[]
  sections_removed: { id: string; type: string }[]
  sections_reordered: boolean
  /** A section whose settings, name or visibility moved, with the setting ids that did. */
  sections_changed: { id: string; type: string; settings: string[]; renamed?: true; visibility?: "hidden" | "shown"; blocks_changed?: true }[]
  theme_settings: string[]
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Pure: two states in, what differs out. tests/external-ai-r83.test.ts drives it. */
export function patchChanges(before: ThemeState, after: ThemeState): PatchChanges {
  const was = new Map(before.sections.map((x) => [x.id, x]))
  const now = new Map(after.sections.map((x) => [x.id, x]))
  const kept = (list: SectionInstance[], other: Map<string, SectionInstance>) => list.filter((x) => other.has(x.id)).map((x) => x.id)
  const changed: PatchChanges["sections_changed"] = []
  for (const sec of after.sections) {
    const old = was.get(sec.id)
    if (!old) continue
    const keys = new Set([...Object.keys(old.settings ?? {}), ...Object.keys(sec.settings ?? {})])
    const settings = [...keys].filter((k) => !same(old.settings?.[k], sec.settings?.[k]))
    const renamed = old.name !== sec.name
    const visibility = (old.hidden === true) !== (sec.hidden === true)
    const blocks = !same(old.blocks ?? [], sec.blocks ?? [])
    if (settings.length || renamed || visibility || blocks) {
      changed.push({ id: sec.id, type: sec.type, settings, ...(renamed ? { renamed: true as const } : {}), ...(visibility ? { visibility: sec.hidden ? ("hidden" as const) : ("shown" as const) } : {}), ...(blocks ? { blocks_changed: true as const } : {}) })
    }
  }
  const themeKeys = new Set([...Object.keys(before.settings ?? {}), ...Object.keys(after.settings ?? {})])
  return {
    sections_added: after.sections.map((x, index) => ({ id: x.id, type: x.type, index })).filter((x) => !was.has(x.id)),
    sections_removed: before.sections.filter((x) => !now.has(x.id)).map((x) => ({ id: x.id, type: x.type })),
    sections_reordered: !same(kept(before.sections, now), kept(after.sections, was)),
    sections_changed: changed,
    theme_settings: [...themeKeys].filter((k) => !same((before.settings as Record<string, unknown>)?.[k], (after.settings as Record<string, unknown>)?.[k])),
  }
}

export function anyChange(c: PatchChanges): boolean {
  return c.sections_added.length > 0 || c.sections_removed.length > 0 || c.sections_reordered || c.sections_changed.length > 0 || c.theme_settings.length > 0
}

export interface PatchResult {
  page: string
  /** False when every operation left the page and the theme exactly as they were: nothing was written. */
  changed: boolean
  applied: number
  /** Operations, counted from 1, that changed nothing on their own. */
  no_effect: number[]
  changes: PatchChanges
  /** The page as it now stands, top to bottom. */
  sections: { index: number; id: string; type: string; hidden?: true }[]
  created: string[]
  backup: string | null
  notes: string[]
  tests: CheckResult[]
}

/**
 * Apply a checked batch of operations to one page (and the theme, for
 * update_theme). The one write path for update_settings, edit_page,
 * create_section's placement and create_page.
 */
export async function applyPatch(
  db: Db,
  who: AgentIdentity,
  args: { page?: unknown; ops: unknown; label?: unknown },
  opts: { create?: { key: string; start: SectionInstance[] } } = {},
): Promise<OpResult<PatchResult>> {
  if (!(await logReady(db))) return bad(NOT_READY, 503)
  const focus = await readFocus(db, who.installId)
  const key = opts.create?.key ?? pageKeyOf(args.page, focus)
  if (!key) return noSuchPage(db, who.installId, args.page)

  const [row, theme, { schemas }] = await Promise.all([
    opts.create ? Promise.resolve({ id: null, sections: opts.create.start }) : readPageRow(db, who.installId, key),
    readTheme(db, who.installId, who.creatorId),
    schemasFor(db, who.installId),
  ])
  if (!opts.create && !row.id && !alwaysThere(key)) {
    const keys = await pageKeysOf(db, who.installId)
    return bad(`There is no page "${key}". The pages are: ${keys.join(", ")}. Make a new one with storelib_create_page.`, 404)
  }

  const start: ThemeState = { sections: row.sections, settings: theme.settings }
  /* A new page with nothing asked for beyond its header and footer is still a page. */
  const empty = !!opts.create && Array.isArray(args.ops) && args.ops.length === 0
  const checked = empty ? { ok: true as const, ops: [] as ThemeOp[], state: start, notes: [] as string[], created: [] as string[] } : checkOps(start, args.ops, schemas)
  if (checked.ok === false) return bad(checked.error, 422)
  const scope = opsScope(checked.ops)

  /* What each operation did on its own, and what the batch did together: read off the states, not off the request. */
  const noEffect: number[] = []
  let walk = start
  checked.ops.forEach((op, i) => {
    const next = applyOp(walk, op, schemas)
    if (same(next, walk)) noEffect.push(i + 1)
    walk = next
  })
  const changes = patchChanges(start, checked.state)
  const outline = (state: ThemeState) => state.sections.map((x, index) => ({ index, id: x.id, type: x.type, ...(x.hidden ? { hidden: true as const } : {}) }))
  if (!opts.create && !anyChange(changes)) {
    /* Nothing to write: no restore point, no row touched, no line for the builder to replay. */
    return { ok: true, value: { page: key, changed: false, applied: 0, no_effect: noEffect, changes, sections: outline(start), created: [], backup: null, notes: checked.notes, tests: [] } }
  }

  /* A restore point of the whole site first. A failed backup stops the write: the promise is that nothing is lost. */
  const label = typeof args.label === "string" && args.label.trim() ? args.label.trim() : `${checked.ops.length} change${checked.ops.length === 1 ? "" : "s"} on ${key}`
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const backup = await takeBackup(db as any, who.installId, { label: `Before ${who.name}: ${label}`, source: "ai" })
  if (backup.error) return bad("Could not take a backup before the change, so nothing was changed. Try again.", 503)

  if (scope.page || opts.create) {
    const sections = sanitizeSections(checked.state.sections)
    const write = row.id
      ? await db.from("store_theme_pages").update({ draft_sections: sections }).eq("id", row.id).eq("install_id", who.installId)
      : await db.from("store_theme_pages").insert({ install_id: who.installId, page_key: key, sections: [], draft_sections: sections })
    if (write.error) return bad("Could not save the page just now. Nothing reached visitors; try again.", 500)
  }
  if (scope.theme) {
    const write = theme.rowId
      ? await db.from("store_theme_settings").update({ draft_settings: checked.state.settings }).eq("id", theme.rowId).eq("install_id", who.installId)
      : await db.from("store_theme_settings").insert({ install_id: who.installId, settings: {}, draft_settings: checked.state.settings })
    if (write.error) return bad("Could not save the theme settings just now. Try again.", 500)
    /* A change to the menus is the store's, on every theme, the way the editor saves it. */
    const menusChanged = checked.ops.some((o) => o.kind === "update_theme" && "menus" in (o.settings ?? {}))
    if (menusChanged) await writeStoreMenus(db, who.creatorId, checked.state.settings.menus)
  }

  try {
    await logPage(db, who, opts.create ? "page_created" : "page", key, checked.ops)
  } catch {
    /* the change is saved; an open builder picks it up when it next loads the page */
  }

  const tests = checkPageState(key, checked.state, schemas, ["page-types", "page-settings", "contrast", "limits"])
  return {
    ok: true,
    value: { page: key, changed: true, applied: checked.ops.length, no_effect: noEffect, changes, sections: outline(checked.state), created: checked.created, backup: backup.backup?.id ?? null, notes: checked.notes, tests },
  }
}

/** A patch's answer as the agent reads it: whether anything changed, what, and the page as it now stands. */
export function patchView(r: PatchResult, who: AgentIdentity): Record<string, unknown> {
  if (!r.changed) {
    return {
      changed: false,
      page: r.page,
      message: "Nothing changed: the page and the theme already had every value sent. Nothing was written.",
      sections: r.sections,
      ...(r.notes.length ? { notes: r.notes } : {}),
    }
  }
  const c = r.changes
  return {
    changed: true,
    page: r.page,
    draft: true,
    operations: r.applied,
    ...(r.no_effect.length ? { operations_with_no_effect: r.no_effect } : {}),
    changes: {
      ...(c.sections_added.length ? { sections_added: c.sections_added } : {}),
      ...(c.sections_removed.length ? { sections_removed: c.sections_removed } : {}),
      ...(c.sections_reordered ? { sections_reordered: true } : {}),
      ...(c.sections_changed.length ? { sections_changed: c.sections_changed } : {}),
      ...(c.theme_settings.length ? { theme_settings: c.theme_settings } : {}),
    },
    sections: r.sections,
    ...(r.notes.length ? { adjusted: r.notes } : {}),
    checks: resultsView(r.tests),
    restore_point: r.backup ? `Taken first ("Before ${who.name}"), in Website Settings, Backups.` : null,
    live: "Not yet. It is a draft until the owner publishes; an open builder shows it now.",
  }
}

/** The old words, for callers that still read a sentence (the HTTP API's log line). */
export function describePatch(r: PatchResult, who: AgentIdentity): string {
  return json(patchView(r, who))
}

/** update_settings: one settings change on a section, a block or the theme, as a one-operation patch. */
export async function updateStyles(db: Db, who: AgentIdentity, args: Record<string, unknown>): Promise<OpResult<PatchResult>> {
  const scope = typeof args.scope === "string" ? args.scope : args.block_id ? "block" : args.section_id ? "section" : "theme"
  const settings = args.settings
  if (!settings || typeof settings !== "object" || Array.isArray(settings) || Object.keys(settings as object).length === 0) {
    return bad('settings is an object of setting id to value with at least one id, such as { "heading": "New in this week" }. storelib_read_section lists a section\'s ids and what each takes.')
  }
  if ((scope === "section" || scope === "block") && !(typeof args.section_id === "string" && args.section_id)) {
    return bad(`scope "${scope}" needs section_id, from storelib_read_page.${scope === "block" ? " And block_id, from storelib_read_section." : ""} For the whole site's settings use scope "theme".`)
  }
  if (scope === "block" && !(typeof args.block_id === "string" && args.block_id)) return bad('scope "block" needs block_id, from storelib_read_section. A block inside another is named by its path, outer/inner.')
  let op: PageOpInput
  if (scope === "theme") op = { op: "update_theme", settings: settings as Record<string, unknown> }
  else if (scope === "block") op = { op: "update_block", section_id: String(args.section_id ?? ""), block_id: String(args.block_id ?? ""), settings: settings as Record<string, unknown> }
  else if (scope === "section") op = { op: "update_section", section_id: String(args.section_id ?? ""), settings: settings as Record<string, unknown> }
  else return bad('scope is "section", "block" or "theme".')
  return applyPatch(db, who, { page: args.page, ops: [op], label: `Settings on ${scope === "theme" ? "the theme" : String(args.section_id)}` })
}

export async function createPage(db: Db, who: AgentIdentity, args: { title?: unknown; sections?: unknown }): Promise<OpResult<PatchResult>> {
  const title = typeof args.title === "string" ? args.title.replace(/\s+/g, " ").trim().slice(0, 80) : ""
  if (!title) return bad("title is the page's name, such as \"Size guide\".")
  const key = toPageSlug(title)
  if (!key || pageKeyFromSegment(key) === null) return bad("That name does not make a usable address. Use letters or numbers.")
  const existing = await pageKeys(db, who.installId)
  if (BUILT_IN_PAGE_KEYS.has(key) || existing.includes(key)) return bad(`There is already a page at /${key}. Change it with storelib_edit_page and page "${key}", or pick another title.`, 409)
  /* Pages are unlimited on every plan (wave 19); only the hidden abuse ceiling stops a runaway script (lib/billing/plan-config PAGES_PER_SITE_ABUSE_CEILING, was 60). */
  if (existing.length >= PAGES_PER_SITE_ABUSE_CEILING) return bad(`This site has ${PAGES_PER_SITE_ABUSE_CEILING} pages, which is the most it holds.`, 413)

  /* The new page takes the site's own header and footer, as the builder's Add page does. */
  const home = await readPageRow(db, who.installId, "home")
  const start = home.sections.filter((s) => s.type === "header" || s.type === "footer")
  const types = Array.isArray(args.sections) ? args.sections.filter((t): t is string => typeof t === "string").slice(0, 20) : []
  const ops: PageOpInput[] = types.map((t) => ({ op: "add_section", section_type: t }))
  return applyPatch(db, who, { ops, label: `New page ${title}` }, { create: { key, start } })
}

/**
 * The gate the write tools share: the file compiles, and its live values are
 * wired (lib/storelib-ai/integration.ts). A file that fails is not saved, and
 * the answer is each problem on its own line with its fix. Nothing here is
 * about how the section looks.
 */
function gate(path: string, source: string): OpResult<null> {
  if (!source.trim()) return { ok: false, status: 400, error: `source is the whole ${path} file: <template>, optional <style> and <script>, and <schema>. It was empty.` }
  /* A theme settings file is checked by its own reader when it is saved (lib/storelib-theme/theme-config.ts). */
  if (isThemeConfigFile(path)) return { ok: true, value: null }
  const type = /^sections\/([a-z0-9_-]+)\.storelib$/.exec(path)?.[1]
  const v = validateSection(source, { path, expectType: type, strict: true })
  if (v.ok === true) return { ok: true, value: null }
  if (v.reason === "compile") {
    return { ok: false, status: 422, error: `${path} did not compile, so nothing was saved. Fix each line named and send it again. storelib_compile checks a file without saving it.`, errors: v.errors }
  }
  const lines = v.findings.filter((f) => f.severity === "error").map((f) => `- ${f.message}`)
  return { ok: false, status: 422, error: `${path} compiles but was not saved, because ${lines.length === 1 ? "one thing" : `${lines.length} things`} would be wrong on a real page:\n${lines.join("\n")}\nFix ${lines.length === 1 ? "it" : "these"} and send the file again. Everything else can stay as it is.` }
}

/** Where a save was refused because the file moved: say how to carry on. */
function conflictHelp<T>(r: OpResult<T>, path: string): OpResult<T> {
  if (r.ok === true || r.status !== 409 || !/saved somewhere else/.test(r.error)) return r
  return { ...r, error: `${path} was saved by someone else after you read it, so your change was not written. Read it again with storelib_read_file, make the change on what is there now, and send the new updated_at as base_updated_at.` }
}

export async function createSection(
  db: Db,
  who: AgentIdentity,
  args: { path?: unknown; source?: unknown; page?: unknown; index?: unknown },
  mirror: (path: string, source: string) => void,
): Promise<OpResult<string>> {
  const path = typeof args.path === "string" ? args.path : ""
  const source = typeof args.source === "string" ? args.source : ""
  const allowed = agentMayWrite(path)
  if (allowed.ok === false) return bad(allowed.error, allowed.status)
  const existing = await readFile(db, who.installId, path)
  if (existing.ok === true) {
    return bad(`${path} already exists (updated_at ${existing.value.updated_at ?? "never saved"}). Change it with storelib_patch_section or storelib_edit_section, or pick another file name for a new section.`, 409)
  }
  const g = gate(path, source)
  if (g.ok === false) return g

  const place = args.page !== undefined && args.page !== null && args.page !== ""
  /* Placed on a page, the page change is what the builder follows, so the file itself is logged as not to be placed twice. */
  const saved = await writeSection(db, who, path, source, undefined, { placed: place })
  if (saved.ok === false) return saved
  mirror(path, source)
  const out: Record<string, unknown> = {
    changed: true,
    created: true,
    path,
    type: saved.value.type,
    updated_at: saved.value.updated_at,
    draft: true,
    checks: { compile: "pass", wiring: "pass" },
  }
  if (place) {
    const index = typeof args.index === "number" ? args.index : undefined
    const r = await applyPatch(db, who, { page: args.page, ops: [{ op: "add_section", section_type: saved.value.type, index }], label: `New section ${saved.value.type}` })
    out.placed = r.ok === true ? patchView(r.value, who) : { placed: false, error: `The file is saved but was not put on the page: ${r.error}`, next: `Place it with storelib_edit_page: { "op": "add_section", "section_type": "${saved.value.type}" }.` }
  } else {
    out.placed = { placed: false, note: `Not on a page yet. A builder that is open puts it on the page it shows; otherwise add it with storelib_edit_page: { "op": "add_section", "section_type": "${saved.value.type}" }.` }
  }
  out.next = `Revise it with storelib_patch_section and base_updated_at "${saved.value.updated_at ?? ""}". storelib_run_tests with this path renders it.`
  return { ok: true, value: json(out) }
}

export async function editSection(
  db: Db,
  who: AgentIdentity,
  args: { path?: unknown; source?: unknown; base_updated_at?: unknown },
  mirror: (path: string, source: string) => void,
): Promise<OpResult<string>> {
  const path = typeof args.path === "string" ? args.path : ""
  const source = typeof args.source === "string" ? args.source : ""
  const allowed = agentMayWrite(path)
  if (allowed.ok === false) return bad(allowed.error, allowed.status)
  const existing = await readFile(db, who.installId, path)
  if (existing.ok === false) return bad(`There is no ${path} to change. Make it with storelib_create_section, or check the name with storelib_list_files.`, 404)
  /* The same text as is there now: nothing to save, no version to keep, and no "saved" to report. */
  if (existing.value.source === source) {
    return { ok: true, value: json({ changed: false, path, updated_at: existing.value.updated_at, message: "Nothing changed: the file already has exactly this source. Nothing was saved." }) }
  }
  const base = typeof args.base_updated_at === "string" && args.base_updated_at ? args.base_updated_at : undefined
  if (!base && existing.value.updated_at) {
    return bad(`Send base_updated_at "${existing.value.updated_at}" (the file's updated_at from storelib_read_file), so a newer save by the owner is never written over. Nothing was saved.`, 409)
  }
  const g = gate(path, source)
  if (g.ok === false) return g
  const saved = conflictHelp(await writeSection(db, who, path, source, base), path)
  if (saved.ok === false) return saved
  mirror(path, source)
  const before = existing.value.source.split("\n")
  const after = source.split("\n")
  return {
    ok: true,
    value: json({
      changed: true,
      path,
      updated_at: saved.value.updated_at,
      previous_updated_at: existing.value.updated_at,
      draft: true,
      lines: { before: before.length, after: after.length },
      ...(isThemeConfigFile(path) ? { note: "Theme settings in the builder follow this file." } : { checks: { compile: "pass", wiring: "pass" } }),
      previous_version: "kept",
      next: `Send "${saved.value.updated_at ?? ""}" as base_updated_at on the next change to this file.`,
    }),
  }
}

/**
 * A CHANGE TO PART OF A SECTION FILE, as find-and-replace edits rather than
 * the whole file resent (lib/website-builder/agent/code-edits.ts, the same
 * rule the builder's assistant works by). Each find must be in the file
 * exactly once. What the edits produce then goes through storelib_edit_section
 * unchanged: the built-in refusal, base_updated_at, compile, the wiring
 * checks, a draft with the previous version kept, and the mirror to GitHub.
 */
export async function patchSection(
  db: Db,
  who: AgentIdentity,
  args: { path?: unknown; edits?: unknown; base_updated_at?: unknown },
  mirror: (path: string, source: string) => void,
): Promise<OpResult<string>> {
  const path = typeof args.path === "string" ? args.path : ""
  const allowed = agentMayWrite(path)
  if (allowed.ok === false) return bad(allowed.error, allowed.status)
  const existing = await readFile(db, who.installId, path)
  if (existing.ok === false) return bad(`There is no ${path} to change. Make it with storelib_create_section, or check the name with storelib_list_files.`, 404)
  const applied = applySourceEdits(existing.value.source, args.edits)
  /* Edits that leave the file as it was are not a mistake to correct; they are a write that did nothing, and it is said so. */
  if (applied.ok === false && /change nothing/i.test(applied.error)) {
    return { ok: true, value: json({ changed: false, path, updated_at: existing.value.updated_at ?? null, message: "Nothing changed: every replace is the text its find already was. Nothing was saved." }) }
  }
  if (applied.ok === false) return bad(`${applied.error.replace(/write_section_code/g, "storelib_edit_section")} Nothing was saved. Copy each find from storelib_read_file exactly, with enough of the line around it to be in the file once.`, 400)
  const saved = await editSection(db, who, { path, source: applied.source, base_updated_at: args.base_updated_at }, mirror)
  if (saved.ok === false) return saved
  const view = JSON.parse(saved.value) as Record<string, unknown>
  return { ok: true, value: json(view.changed === false ? { ...view, message: "Nothing changed: every replace is the text its find already was. Nothing was saved." } : { ...view, edits_applied: applied.applied }) }
}

/* ── tests and preview ─────────────────────────────────────────────── */

/** The store's products for a render, or none when they cannot be read: a render check never fails for want of a product. */
async function productsForRender(db: Db, who: AgentIdentity) {
  try {
    return await shopProducts(db, who.creatorId)
  } catch {
    return []
  }
}

export async function runTests(db: Db, who: AgentIdentity, args: { path?: unknown; page?: unknown; checks?: unknown }): Promise<OpResult<string>> {
  let wanted: ExternalCheck[] = ALL_CHECKS
  if (Array.isArray(args.checks) && args.checks.length) {
    const unknown = args.checks.filter((c) => !checkId(c))
    if (unknown.length) return bad(`${unknown.map((u) => `"${String(u)}"`).join(", ")} ${unknown.length === 1 ? "is not a check" : "are not checks"}. The checks are: ${CHECK_NAMES.join(", ")}. Leave \`checks\` out to run them all.`)
    wanted = [...new Set(args.checks.map((c) => checkId(c)!))]
  }

  const results: CheckResult[] = []
  const path = typeof args.path === "string" ? args.path : ""
  const { schemas, sources } = await schemasFor(db, who.installId)
  let products: Awaited<ReturnType<typeof productsForRender>> | null = null
  const cards = async () => (products ??= await productsForRender(db, who))
  const theme = await readTheme(db, who.installId, who.creatorId)

  if (path) {
    const file = await readFile(db, who.installId, path)
    if (file.ok === false) return bad(`${file.error}. storelib_list_files lists the files; a path looks like sections/price_table.storelib.`, file.status)
    results.push(...checkSectionFile(path, file.value.source, wanted))
    const type = /^sections\/([a-z0-9_-]+)\.storelib$/.exec(path)?.[1]
    if (type && wanted.includes("render") && file.value.origin === "yours") {
      /* As it arrives when added: its first preset, or its defaults. */
      const fresh = buildSection(`${type}-check`, type, schemas)
      if (fresh) results.push(...renderChecks(`${path} as added`, [fresh], theme.settings, { ...sources, [path]: file.value.source }, await cards(), "home"))
    }
  }
  if (!path || args.page !== undefined) {
    const focus = await readFocus(db, who.installId)
    const key = pageKeyOf(args.page, focus)
    if (!key) return noSuchPage(db, who.installId, args.page)
    const { sections } = await readPageRow(db, who.installId, key)
    results.push(...checkPageState(key, { sections, settings: theme.settings }, schemas, wanted))
    if (!path && (wanted.includes("compile") || wanted.includes("wiring"))) {
      /* The creator's own section files used on this page: the ones an agent can have broken. */
      const used = new Set(sections.map((s) => `sections/${s.type}.storelib`))
      for (const [p, src] of Object.entries(sources)) if (used.has(p)) results.push(...checkSectionFile(p, src, wanted))
    }
    if (wanted.includes("render")) results.push(...renderChecks(`page ${key}`, sections, theme.settings, sources, await cards(), key))
  }
  return { ok: true, value: json(resultsView(results, { full: true })) }
}

export async function runPreview(db: Db, who: AgentIdentity, args: { page?: unknown }): Promise<OpResult<string>> {
  const focus = await readFocus(db, who.installId)
  const key = pageKeyOf(args.page, focus)
  if (!key) return noSuchPage(db, who.installId, args.page)
  const [{ data: install }, { data: creator }] = await Promise.all([
    db.from("store_theme_installs").select("id, preview_token").eq("id", who.installId).eq("creator_id", who.creatorId).maybeSingle(),
    db.from("creators").select("slug").eq("id", who.creatorId).maybeSingle(),
  ])
  if (!install) return bad("This connection's site no longer exists.", 404)

  let token = (install as { preview_token?: string | null }).preview_token ?? null
  let made = false
  if (!token) {
    token = newPreviewToken()
    const { error } = await db.from("store_theme_installs").update({ preview_token: token }).eq("id", who.installId).eq("creator_id", who.creatorId)
    if (error) token = null
    else made = true
  }
  const slug = (creator as { slug?: string } | null)?.slug ?? ""
  const origin = slug ? await siteOrigin(who.creatorId, slug) : ""
  const draftUrl = token && origin ? `${origin}/preview/${token}${key === "home" ? "" : `/${key}`}` : null
  const builderUrl = `https://storelib.com/website-builder/editor/${who.installId}?page=${encodeURIComponent(key)}`

  const [{ sections }, { settings }, { schemas, sources }] = await Promise.all([readPageRow(db, who.installId, key), readTheme(db, who.installId, who.creatorId), schemasFor(db, who.installId)])
  const tests = [
    ...checkPageState(key, { sections, settings }, schemas, ["page-types", "contrast", "limits"]),
    ...renderChecks(`page ${key}`, sections, settings, sources, await productsForRender(db, who), key),
  ]
  return {
    ok: true,
    value: json({
      page: key,
      draft_url: draftUrl,
      ...(draftUrl ? { draft_url_note: `Shows the drafts and is not indexed.${made ? " This call made the site's preview link; the owner can turn it off under Publish." : ""}` } : { draft_url_note: "No draft link could be made on this Storelib yet. The render below is the page as the drafts make it." }),
      builder_url: builderUrl,
      ...resultsView(tests, { full: true }),
    }),
  }
}
