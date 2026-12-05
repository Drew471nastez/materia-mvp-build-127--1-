/**
 * ===========================================================================
 *  STORELIB AS AN MCP SERVER
 * ===========================================================================
 * The Model Context Protocol is how Claude Code, Codex, Cursor and others
 * take tools from a server. This answers its JSON-RPC over plain HTTP
 * (the "Streamable HTTP" transport, stateless: every POST is complete in
 * itself, and there is no server-sent stream to hold open on a serverless
 * function).
 *
 * WHAT A MODEL ON THE OTHER END KNOWS is what this file says and nothing
 * else: the `instructions`, each tool's name, description and schema, each
 * result and each error. Round 83 rewrote all four for that reader:
 *
 *   instructions   what Storelib is, what a site is made of, the order of
 *                  work, how the tools answer (./instructions.ts)
 *   descriptions   when to use the tool, what comes back, what to call next
 *   schemas        closed objects, enums where a value is one of a set, an
 *                  example where a shape is not obvious; arguments are
 *                  checked against them here, so a misspelt argument is an
 *                  error naming the right one, never a silent default
 *   results        JSON, small, paged where a list is long; a write says
 *                  `changed` and the new state
 *   errors         what was wrong and what to send instead
 *
 * NO DESIGN RULES. The rulebook's design, copy and redesign groups, the
 * skills and the taste notes of the shared checkers are not on this surface.
 * What is checked is correctness: lib/agent-access/checks.ts.
 *
 * OLD NAMES STILL ANSWER. A client holding last month's tool list can call
 * storelib_update_styles, storelib_create_safe_patch, storelib_site and the
 * rest (`hidden` below); they are not listed, so a model reading the list
 * meets one name per job.
 *
 * Pure: it is handed the operations already bound to one connection, so it
 * can be tested without a request, a database or a token.
 * See tests/agent-connection.test.ts and tests/external-ai-r83.test.ts.
 */
import type { ThemeError } from "@/lib/storelib-theme/types"
import type { FileEntry, OpResult } from "./operations"
import type { SiteBrief } from "./site-brief"
import { PAGE_OP_NAMES } from "./page-ops"
import { agentRulesText } from "@/lib/agent-rules"
import { DEV_PAGES } from "@/lib/developers/pages"
import { pageText } from "@/lib/developers/render-text"
import { docSection } from "@/lib/developers/doc-sections"
import { instructionsWithMemory, overviewText, serverInstructions } from "./instructions"
import { referenceIndex, referenceText, referenceTopicIds, referenceTopics } from "./reference"
import { nearest } from "./catalogue"
import { CHECK_NAMES } from "./checks"
import { DATA_KINDS } from "./data-kinds"

/** The protocol versions this server can speak, newest first. */
export const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"] as const

export interface BoundOps {
  siteName: string
  agentName: string
  list: () => Promise<OpResult<{ framework: { engine: number; schema: number }; docs: string; writable: string; files: FileEntry[] }>>
  read: (path: string) => Promise<OpResult<{ path: string; source: string; origin: string; updated_at: string | null }>>
  compile: (path: string, source: string) => OpResult<{ path: string; warnings: ThemeError[] }>
  write: (path: string, source: string, baseUpdatedAt?: string) => Promise<OpResult<{ path: string; type: string; created: boolean; drafted: boolean; updated_at: string | null }>>
  /** The whole developer hub as text. Kept for the HTTP API; the MCP tool reads one page at a time. */
  guide: () => string
  /** The docs page of rules. Optional so older test doubles still bind. */
  rules?: () => string
  /** What the website is: see ./site-brief.ts. Optional so older test doubles still bind. */
  site?: () => Promise<OpResult<SiteBrief>>
  /**
   * The project tools (./project.ts): pages, settings, the catalogue, data,
   * tests and preview. Each answers text for the agent. Optional so older
   * test doubles bind.
   */
  project?: ProjectOps
  /**
   * AI Memory for this website (lib/ai-memory/store.ts), bound to the token's
   * creator and website in ./bind.ts. Optional so older test doubles bind.
   */
  memory?: MemoryOps
}

type Args = Record<string, unknown>
export interface MemoryOps {
  /** This website's notes and the creator's everywhere ones, as the block every agent is shown, with ids. */
  read: () => Promise<OpResult<string>>
  /** Keep one note for this website, from what the creator said or confirmed. */
  remember: (args: Args) => Promise<OpResult<string>>
  /** Delete one of this website's notes by its id. */
  forget: (args: Args) => Promise<OpResult<string>>
}
export interface ProjectOps {
  readProject: () => Promise<OpResult<string>>
  readPage: (args: Args) => Promise<OpResult<string>>
  readSelectedSection: (args: Args) => Promise<OpResult<string>>
  searchComponents: (args: Args) => Promise<OpResult<string>>
  createSection: (args: Args) => Promise<OpResult<string>>
  editSection: (args: Args) => Promise<OpResult<string>>
  /** Optional so older test doubles still bind. */
  patchSection?: (args: Args) => Promise<OpResult<string>>
  updateStyles: (args: Args) => Promise<OpResult<string>>
  createPage: (args: Args) => Promise<OpResult<string>>
  createSafePatch: (args: Args) => Promise<OpResult<string>>
  runTests: (args: Args) => Promise<OpResult<string>>
  runPreview: (args: Args) => Promise<OpResult<string>>
  /** Round 83. Optional so older test doubles still bind; a tool without its operation is not listed. */
  listSectionTypes?: (args: Args) => Promise<OpResult<string>>
  readSectionType?: (args: Args) => Promise<OpResult<string>>
  readData?: (args: Args) => Promise<OpResult<string>>
}

type Json = Record<string, unknown>
export interface RpcRequest { jsonrpc?: string; id?: string | number | null; method?: string; params?: Json }
export type RpcResponse =
  | { jsonrpc: "2.0"; id: string | number | null; result: unknown }
  | { jsonrpc: "2.0"; id: string | number | null; error: { code: number; message: string } }

/* ── the schemas' shared parts ─────────────────────────────────────── */

const PATH = { type: "string", minLength: 1, maxLength: 200, description: 'A theme file path. Yours to write: "sections/<type>.storelib" or "blocks/<type>.storelib" (lower case letters, digits, _ and -), "config/settings_schema.json", "config/settings_data.json". Example: "sections/price_table.storelib".' }
const SOURCE = { type: "string", minLength: 1, description: "The WHOLE file: <template>, optional <style> and <script>, then <schema> with its JSON. storelib_reference topic \"section-file\" has the format." }
const BASE = { type: "string", description: 'The updated_at you last read for this file (storelib_read_file, or the last write\'s answer), such as "2026-12-05T10:15:00.000Z". Required once the file has been saved, so a newer save by the owner is never written over.' }
const NONE = { type: "object", properties: {}, additionalProperties: false } as const
const PAGE = { type: "string", minLength: 1, maxLength: 80, description: 'A page key from storelib_read_project, such as "home", "about" or "products". Leave it out for the page open in the builder, or home when the builder is closed.' }
const SECTION_ID = { type: "string", minLength: 1, maxLength: 120, description: 'A section\'s id from storelib_read_page, such as "hero-3f9a1c20b7".' }
const BLOCK_ID = { type: "string", minLength: 1, maxLength: 400, description: 'A block\'s id from storelib_read_section. A block inside another is its path, such as "row-1a2b/heading-9f8e".' }
const SETTINGS = { type: "object", description: 'Setting id to new value, using only ids the section, block or theme declares (storelib_read_section, storelib_read_section_type, storelib_read_data kind "theme_settings"). Only the ids sent change. Example: { "heading": "New this week", "padding_top": 48 }.', additionalProperties: true }
const OFFSET = { type: "integer", minimum: 0, description: "Where to start, from the previous answer's next_offset. 0 or left out for the first page." }
const limitOf = (dflt: number, max: number) => ({ type: "integer", minimum: 1, maximum: max, description: `How many to return. ${dflt} when left out, at most ${max}.` })

const OP = {
  type: "object",
  description:
    'One page operation. Which fields it takes depends on `op`: add_section (section_type, index?, settings?), update_section (section_id, settings), move_section (section_id, index), remove_section (section_id), rename_section (section_id, name), set_section_visibility (section_id, hidden), add_block (section_id, block_type, index?, settings?, parent_block_id?), update_block / move_block / remove_block (section_id, block_id, and settings or index), update_theme (settings). Example: { "op": "update_section", "section_id": "hero-3f9a1c20b7", "settings": { "heading": "New this week" } }.',
  properties: {
    op: { type: "string", enum: PAGE_OP_NAMES },
    section_id: SECTION_ID,
    section_type: { type: "string", minLength: 1, maxLength: 64, description: 'A section type from storelib_list_section_types, such as "faq".' },
    block_id: BLOCK_ID,
    block_type: { type: "string", minLength: 1, maxLength: 64, description: "A block type the section takes, from storelib_read_section (block_types) or storelib_read_section_type." },
    parent_block_id: { type: "string", minLength: 1, maxLength: 400, description: "add_block only: the path of a block that holds blocks, to add inside it." },
    index: { type: "integer", minimum: 0, description: "Position, counted from 0. For a section, among the sections between the header and the footer as storelib_read_page numbers them. Left out, a new section or block goes last." },
    hidden: { type: "boolean" },
    name: { type: "string", minLength: 1, maxLength: 60 },
    settings: SETTINGS,
  },
  required: ["op"],
  additionalProperties: false,
} as const

interface Tool {
  name: string
  title: string
  description: string
  inputSchema: Json
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: boolean }
  /** Answered when called, left out of tools/list: a name from before round 83. */
  hidden?: true
}

const READ = { readOnlyHint: true, openWorldHint: false } as const
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const

const DOC_PAGES = DEV_PAGES.map((p) => p.slug || "overview")

/* ── tools that need only the file operations ──────────────────────── */

export const TOOLS: readonly Tool[] = [
  {
    name: "storelib_reference",
    title: "How Storelib works",
    description:
      "Platform knowledge, one short topic at a time, generated from the engine's own registries so it is never out of date. Call it with no arguments for the list of topics. Read \"template-data\" (every name a template can read) and \"section-file\" (the file format, filters, setting types) before writing a section file; \"page-operations\" before a storelib_edit_page call you are unsure of; a task topic such as \"store-binding\", \"site-chrome\", \"forms\" or \"blog\" when the work touches it. Returns plain text. Several topics can be asked for at once.",
    inputSchema: {
      type: "object",
      properties: { topics: { type: "array", minItems: 1, maxItems: 6, items: { type: "string", enum: referenceTopicIds() }, description: 'Topic ids. Example: ["template-data", "store-binding"]. Left out, the list of topics with a line on each.' } },
      additionalProperties: false,
    },
    annotations: READ,
  },
  {
    name: "storelib_guide",
    title: "Developer docs, a page at a time",
    description:
      "The Storelib developer docs (storelib.com/developers), for depth storelib_reference does not have: worked examples, the schema in full, header and footer, selling, imported Shopify themes. With no arguments, the list of pages with a line on each. With `page`, that page, or its outline of headings when it is long. With `page` and `heading`, that one part. Returns markdown.",
    inputSchema: {
      type: "object",
      properties: {
        page: { type: "string", enum: DOC_PAGES, description: 'A page of the docs. Example: "schema".' },
        heading: { type: "string", minLength: 1, maxLength: 120, description: "The start of a ## heading on that page, from its outline. Example: \"Blocks\"." },
      },
      additionalProperties: false,
    },
    annotations: READ,
  },
  {
    name: "storelib_list_files",
    title: "List theme files",
    description:
      "Returns the theme's files as JSON, a page at a time: path, origin (\"yours\" for a file the owner or an agent saved, \"theme\" for a shipped one), whether you may write it, and whether it has unpublished changes. Use `origin` \"yours\" to see only this site's own files, and `folder` to see one folder. For what section types exist and what they take, storelib_list_section_types is the better read.",
    inputSchema: {
      type: "object",
      properties: {
        origin: { type: "string", enum: ["all", "yours", "theme"], description: 'Which files. "all" when left out.' },
        folder: { type: "string", enum: ["sections", "blocks", "config", "templates", "layout", "snippets", "assets", "locales"], description: "Only the files in this folder." },
        offset: OFFSET,
        limit: limitOf(80, 200),
      },
      additionalProperties: false,
    },
    annotations: READ,
  },
  {
    name: "storelib_read_file",
    title: "Read a theme file",
    description:
      "Returns one file's source as text: the saved draft where there is one, else the shipped version. The first line gives its origin, line count and updated_at; send that updated_at back as base_updated_at when you change the file. Reading a built-in section close to what you need is a good way to learn the format. `from_line` and `to_line` read part of a long file.",
    inputSchema: {
      type: "object",
      properties: {
        path: PATH,
        from_line: { type: "integer", minimum: 1, description: "First line to return, counted from 1." },
        to_line: { type: "integer", minimum: 1, description: "Last line to return." },
      },
      required: ["path"],
      additionalProperties: false,
    },
    annotations: READ,
  },
  {
    name: "storelib_compile",
    title: "Check a file without saving",
    description:
      "Compile a section or block file WITHOUT saving it. Answers that it compiles, or every error as path:line message. Use it while drafting a file; the write tools run the same compile and refuse a file that fails. Fix the line an error names instead of rewriting the file.",
    inputSchema: { type: "object", properties: { path: PATH, source: SOURCE }, required: ["path", "source"], additionalProperties: false },
    annotations: { ...READ, idempotentHint: true },
  },
  /* ── names from before round 83: answered, not listed ── */
  {
    name: "storelib_rules",
    title: "Agent rules",
    description: "The overview of Storelib and what the server checks, then the rules page of the docs. storelib_reference has the same knowledge by topic.",
    inputSchema: NONE,
    annotations: READ,
    hidden: true,
  },
  {
    name: "storelib_site",
    title: "Site brief",
    description: "What this website is: name, address, brand, look, each page's sections by type, and its published products. storelib_read_project and storelib_read_data answer the same in smaller reads.",
    inputSchema: NONE,
    annotations: READ,
    hidden: true,
  },
  {
    name: "storelib_write_section",
    title: "Save a file",
    description: "Save a section, block or theme settings file as a draft. storelib_create_section and storelib_edit_section do the same and answer with the new state.",
    inputSchema: { type: "object", properties: { path: PATH, source: SOURCE, base_updated_at: BASE }, required: ["path", "source"], additionalProperties: false },
    annotations: WRITE,
    hidden: true,
  },
]

/* ── the project tools ─────────────────────────────────────────────── */

export const PROJECT_TOOLS: readonly Tool[] = [
  {
    name: "storelib_read_project",
    title: "Read the site",
    description:
      "START HERE. The site in one small read: its name, address and whether it is live, the theme (its format, fonts, colour scheme keys), every page with its section types in order, how many products the store has published with a few examples, the owner's own section types, the theme blocks, where each part of Theme settings is changed, and what the owner has open in the builder right now. Returns JSON. Then storelib_read_page for a page, and storelib_read_data for the real products, collections, menus and settings.",
    inputSchema: NONE,
    annotations: READ,
  },
  {
    name: "storelib_read_page",
    title: "Read a page",
    description:
      "One page's sections, top to bottom, with the ids every page tool needs. As an outline by default: index, id, type, name, the first words it shows, and its blocks by id and type. With detail \"full\", every section's settings and block settings, a few sections per call (use next_offset). Returns JSON. Read the page before changing it; ids are never guessable.",
    inputSchema: {
      type: "object",
      properties: {
        page: PAGE,
        detail: { type: "string", enum: ["outline", "full"], description: '"outline" when left out.' },
        offset: OFFSET,
        limit: limitOf(8, 20),
      },
      additionalProperties: false,
    },
    annotations: READ,
  },
  {
    name: "storelib_read_section",
    title: "Read a section",
    description:
      "One section on a page, whole: every control it has with its type, choices or range, default and value now; the block types it takes with their controls; its blocks with their values and ids; and whether its file is yours to change. This is what storelib_update_settings and block operations are checked against, so read it before changing a section. Without section_id, the section the owner has selected in the builder. Returns JSON.",
    inputSchema: { type: "object", properties: { page: PAGE, section_id: SECTION_ID }, additionalProperties: false },
    annotations: READ,
  },
  {
    name: "storelib_read_data",
    title: "Read the site's live data",
    description:
      "This site's dynamic data, and the template lines that read it. kind \"products\": the published products with price, availability, addresses and options, plus every field a product has. \"collections\": with their handles. \"menus\": the store's menus as trees. \"pages\": every page. \"blog\": address, categories, newest posts. \"color_schemes\": this site's schemes with their colours. \"theme_settings\": the groups of Theme settings, and with `group` one group's controls with what each takes and its value now. Lists are paged (next_offset). Returns JSON. Use real names, prices and handles from here; never invent them.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: DATA_KINDS, description: "Which data to read." },
        query: { type: "string", maxLength: 80, description: 'products and collections only: keep those whose title contains this. Example: "preset".' },
        group: { type: "string", maxLength: 60, description: 'theme_settings only: a group id from the list this returns without it. Example: "buttons".' },
        offset: OFFSET,
        limit: limitOf(20, 50),
      },
      required: ["kind"],
      additionalProperties: false,
    },
    annotations: READ,
  },
  {
    name: "storelib_list_section_types",
    title: "The section catalogue",
    description:
      "Every section type this site can use: the built-in library and the owner's own. For each: type, name, category, origin, whether it can be added to a page, a line on what it is for, how many settings it has and its block types. Filter by `query` (words for what you need, such as \"testimonials slider\" or \"pricing\"; best match first), `category` or `origin`. Paged with next_offset; the answer also counts the types in each category. Returns JSON. Look here before writing a new section: one that exists is added with storelib_edit_page and no file.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", maxLength: 300, description: 'What the section should do, in a few words. Example: "frequently asked questions".' },
        category: { type: "string", maxLength: 40, description: "Only this category. The categories are in every answer under `categories`." },
        origin: { type: "string", enum: ["yours", "theme"], description: '"yours" for the owner\'s own sections, "theme" for the built-in library.' },
        addable_only: { type: "boolean", description: "Leave out the header, footer and other types that cannot be added to a page." },
        offset: OFFSET,
        limit: limitOf(30, 60),
      },
      additionalProperties: false,
    },
    annotations: READ,
  },
  {
    name: "storelib_read_section_type",
    title: "Read a section type",
    description:
      "One section type's whole schema, before you add it or copy its ids: every setting with its type, choices or range and default, every block it holds with its settings, the theme blocks it accepts, its presets, and whether its file is yours to change. With kind \"block\", a theme block (blocks/<type>.storelib) the same way. Returns JSON. The setting ids here are exactly what add_section and update_section take.",
    inputSchema: {
      type: "object",
      properties: {
        type: { type: "string", minLength: 1, maxLength: 64, description: 'A type from storelib_list_section_types, or a theme block from storelib_read_project. Example: "faq".' },
        kind: { type: "string", enum: ["section", "block"], description: '"section" when left out.' },
      },
      required: ["type"],
      additionalProperties: false,
    },
    annotations: READ,
  },
  {
    name: "storelib_update_settings",
    title: "Change settings",
    description:
      "Change the values of settings: on one section (text, pictures, links, colours, spacing, layout choices, anything it declares), on one block, or on the whole site's Theme settings (scope \"theme\": fonts, colour schemes, buttons, menus, the settings the theme's own config/settings_schema.json declares, and on an imported theme Storelib's Hover and focus, the storelib_* ids). This is the right tool for most edits; no file is written. Every id and value is checked against what the section, block or theme declares, and a refusal lists what it does take. A restore point is taken first. Returns JSON with `changed`, the setting ids that moved and the page checks; `changed` is false when every value was already that.",
    inputSchema: {
      type: "object",
      properties: {
        scope: { type: "string", enum: ["section", "block", "theme"], description: 'What the settings belong to. Left out: "block" when block_id is sent, "section" when section_id is sent, else "theme".' },
        page: PAGE,
        section_id: SECTION_ID,
        block_id: BLOCK_ID,
        settings: SETTINGS,
      },
      required: ["settings"],
      additionalProperties: false,
    },
    annotations: { ...WRITE, idempotentHint: true },
  },
  {
    name: "storelib_edit_page",
    title: "Change a page's sections and blocks",
    description:
      "Several page operations as ONE change: add, move, remove, rename, hide or update sections; add, move, remove or update blocks; update Theme settings. Every operation is checked first, each against the page as the ones before it left it, and if one is refused nothing is written and the error says which and why. A restore point of the whole site is taken before a change. Returns JSON with `changed`, what was added, removed and changed, the ids of new sections, the page's sections in their new order, and the page checks. storelib_reference topic \"page-operations\" lists each operation.",
    inputSchema: {
      type: "object",
      properties: {
        page: PAGE,
        label: { type: "string", maxLength: 80, description: 'A few words naming the change, for the restore point. Example: "FAQ above the footer".' },
        ops: { type: "array", minItems: 1, maxItems: 60, items: OP, description: "The operations, applied in order." },
      },
      required: ["ops"],
      additionalProperties: false,
    },
    annotations: WRITE,
  },
  {
    name: "storelib_create_page",
    title: "Make a page",
    description:
      "A new page with the site's header and footer and the section types listed, each filled from its preset. Its address comes from the title (\"Size guide\" is /size-guide). Refused when a page is already there. Returns JSON with the new page key and its sections with their ids, ready for storelib_update_settings.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 1, maxLength: 80, description: 'The page\'s name. Example: "Size guide".' },
        sections: { type: "array", maxItems: 20, items: { type: "string", minLength: 1, maxLength: 64 }, description: 'Section types from storelib_list_section_types, top to bottom. Example: ["hero", "faq"].' },
      },
      required: ["title"],
      additionalProperties: false,
    },
    annotations: WRITE,
  },
  {
    name: "storelib_create_section",
    title: "Write a new section file",
    description:
      "Save a NEW section type (sections/<type>.storelib) or theme block (blocks/<type>.storelib) as a draft and, with `page`, put the section on that page. Use it when no existing section type does the job. The file must compile and be wired to the platform (links, pictures and copy as settings; products read from the store), or it is refused with each problem and its fix and nothing is saved. Refused if the file exists. Returns JSON with the file's updated_at, where it was placed and the new section's id.",
    inputSchema: {
      type: "object",
      properties: {
        path: PATH,
        source: SOURCE,
        page: PAGE,
        index: { type: "integer", minimum: 0, description: "Where on the page, counted from 0 below the header. Left out, last before the footer." },
      },
      required: ["path", "source"],
      additionalProperties: false,
    },
    annotations: WRITE,
  },
  {
    name: "storelib_patch_section",
    title: "Change part of a file",
    description:
      "Change PART of a file of your own with exact find-and-replace edits. Each `find` is copied from storelib_read_file and must be in the file exactly once; add more of the line around it when it is not. Far smaller than resending the file, and it cannot touch lines you did not name. The result is compiled and checked like storelib_edit_section and saved as a draft with the previous version kept. Returns JSON with `changed` and the new updated_at; `changed` is false when the edits leave the file as it was.",
    inputSchema: {
      type: "object",
      properties: {
        path: PATH,
        edits: {
          type: "array",
          minItems: 1,
          maxItems: 40,
          description: 'Example: [{ "find": "<h2 class=\\"t\\">", "replace": "<h2 class=\\"t t--large\\">" }].',
          items: {
            type: "object",
            properties: { find: { type: "string", minLength: 1, description: "Text that is in the file exactly once." }, replace: { type: "string", description: "What takes its place. An empty string removes it." } },
            required: ["find", "replace"],
            additionalProperties: false,
          },
        },
        base_updated_at: BASE,
      },
      required: ["path", "edits"],
      additionalProperties: false,
    },
    annotations: WRITE,
  },
  {
    name: "storelib_edit_section",
    title: "Replace a file",
    description:
      "Replace the whole source of a file of your own: a section, a theme block, or a theme settings file (config/settings_schema.json declares Theme settings, config/settings_data.json holds their values as { \"current\": { ... } }; a value left out stays, null puts one back to its default). For a small change prefer storelib_patch_section. Built-in sections cannot be changed; write your own beside one. Compiled and checked first, saved as a draft, previous version kept. Returns JSON with `changed` and the new updated_at; `changed` is false when the source is what the file already had.",
    inputSchema: { type: "object", properties: { path: PATH, source: SOURCE, base_updated_at: BASE }, required: ["path", "source"], additionalProperties: false },
    annotations: { ...WRITE, idempotentHint: true },
  },
  {
    name: "storelib_run_tests",
    title: "Check and render",
    description:
      "Check a file, a page, or both, and read back what a visitor would get. For a file (`path`): compile and wiring, and a render of the section as it arrives when added. For a page: every section drawn on the server with the draft's values and the store's products (the first words each shows, its links and images, anything that came out empty or broken), known section types, valid setting values, text contrast and limits. Returns JSON: `passed`, each failure with what to fix, notes, and what was rendered. Run it after a change, before you say it is done.",
    inputSchema: {
      type: "object",
      properties: {
        path: PATH,
        page: PAGE,
        checks: { type: "array", minItems: 1, items: { type: "string", enum: CHECK_NAMES }, description: "Only these checks. All of them when left out." },
      },
      additionalProperties: false,
    },
    annotations: READ,
  },
  {
    name: "storelib_run_preview",
    title: "Draft preview link",
    description:
      "A link to the page as the drafts make it, for the owner (or you, if you can open a browser) to look at, the builder link, and the same render and page checks storelib_run_tests gives. Returns JSON. The link shows drafts and is not indexed.",
    inputSchema: { type: "object", properties: { page: PAGE }, additionalProperties: false },
    annotations: READ,
  },
  /* ── names from before round 83: answered, not listed ── */
  {
    name: "storelib_read_selected_section",
    title: "Read a section",
    description: "The old name of storelib_read_section.",
    inputSchema: { type: "object", properties: { page: PAGE, section_id: SECTION_ID }, additionalProperties: false },
    annotations: READ,
    hidden: true,
  },
  {
    name: "storelib_search_components",
    title: "Search sections",
    description: "Search the section types by what they are for. storelib_list_section_types with `query` is the same search with paging.",
    inputSchema: { type: "object", properties: { query: { type: "string", maxLength: 300 }, limit: { type: "integer", minimum: 1, maximum: 40 } }, required: ["query"], additionalProperties: false },
    annotations: READ,
    hidden: true,
  },
  {
    name: "storelib_update_styles",
    title: "Change settings",
    description: "The old name of storelib_update_settings.",
    inputSchema: {
      type: "object",
      properties: { scope: { type: "string", enum: ["section", "block", "theme"] }, page: PAGE, section_id: SECTION_ID, block_id: BLOCK_ID, settings: SETTINGS },
      required: ["settings"],
      additionalProperties: false,
    },
    annotations: WRITE,
    hidden: true,
  },
  {
    name: "storelib_create_safe_patch",
    title: "Change a page",
    description: "The old name of storelib_edit_page.",
    inputSchema: { type: "object", properties: { page: PAGE, label: { type: "string", maxLength: 80 }, ops: { type: "array", minItems: 1, maxItems: 60, items: OP } }, required: ["ops"], additionalProperties: false },
    annotations: WRITE,
    hidden: true,
  },
  {
    name: "storelib_skills",
    title: "Task notes",
    description: "Replaced by storelib_reference, which holds the platform knowledge by topic.",
    inputSchema: { type: "object", properties: { task: { type: "string" }, id: { type: "string" } }, additionalProperties: false },
    annotations: READ,
    hidden: true,
  },
]

/**
 * AI MEMORY, the same notes Storelib AI keeps (lib/ai-memory/store.ts): what
 * the owner asked to be remembered. Read is the whole block; a write is one
 * note for THIS website only, and a forget reaches only this website's
 * notes. Never a secret.
 */
export const MEMORY_TOOLS: readonly Tool[] = [
  {
    name: "storelib_memory_read",
    title: "Read AI Memory",
    description:
      "What the owner asked Storelib AI or a connected agent to remember about this website: facts about the business, decisions already made, preferences. These are the owner's own words, so follow them unless the owner says otherwise now. Returns text, each note with an id in square brackets. The same notes arrive with the connection; call this when you need them again.",
    inputSchema: NONE,
    annotations: READ,
  },
  {
    name: "storelib_memory_remember",
    title: "Remember a note",
    description:
      "Keep one short note for this website in AI Memory: only something the owner said or confirmed and will want kept (\"we ship from Lisbon\", \"prices are shown without tax\"). Not a log of what you changed, and never a password, key or personal data. The owner sees it and can delete it. Returns the note as kept, or that it was already there.",
    inputSchema: { type: "object", properties: { note: { type: "string", minLength: 3, maxLength: 240, description: "One sentence, under 240 characters." } }, required: ["note"], additionalProperties: false },
    annotations: WRITE,
  },
  {
    name: "storelib_memory_forget",
    title: "Forget a note",
    description: "Delete one of this website's notes from AI Memory by its id, only when the owner says it is wrong or asks you to forget it. Returns the note that was deleted.",
    inputSchema: { type: "object", properties: { id: { type: "string", minLength: 1, maxLength: 64, description: "The id in square brackets from storelib_memory_read." } }, required: ["id"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  },
]

/** Prompts: the overview with a task, and the rules. Clients show them as slash commands. */
export const PROMPTS = [
  { name: "storelib-rules", title: "How to work on a Storelib site", description: "What Storelib is, the order of work, and what the server checks." },
  {
    name: "storelib-task",
    title: "Work on this Storelib site",
    description: "The overview of Storelib, then the task you describe.",
    arguments: [{ name: "task", description: "What you are about to do, in your own words.", required: true }],
  },
] as const

export const RESOURCES = [
  { uri: "storelib://overview", name: "overview", title: "Storelib, and what a connection reaches", mimeType: "text/plain" },
  { uri: "storelib://rules", name: "rules", title: "Storelib agent rules", mimeType: "text/markdown" },
  { uri: "storelib://guide", name: "guide", title: "Storelib developer docs, the list of pages", mimeType: "text/markdown" },
  ...referenceTopics().map((t) => ({ uri: `storelib://reference/${t.id}`, name: `reference-${t.id}`, title: `Reference: ${t.about}`, mimeType: "text/plain" })),
] as const

/* ── answers ───────────────────────────────────────────────────────── */

/** The overview, the rules every outside agent reads, then the docs' rules page. */
function rulesFor(ops: BoundOps): string {
  const page = ops.rules ? ops.rules() : ""
  return [overviewText(), agentRulesText(), page].filter(Boolean).join("\n\n---\n\n")
}

function text(value: string, isError = false) {
  return { content: [{ type: "text", text: value }], ...(isError ? { isError: true } : {}) }
}

/** Compiler errors the way an agent fixes them fastest: file:line message. */
export function formatErrors(errors: ThemeError[] | undefined): string {
  return (errors ?? [])
    .slice(0, 40)
    .map((e) => `${e.file ?? ""}${e.line ? `:${e.line}` : ""} ${e.message}`.trim())
    .join("\n")
}

function refusal<T>(r: OpResult<T>): ReturnType<typeof text> | null {
  if (r.ok === true) return null
  const detail = formatErrors(r.errors)
  return text(detail ? `${r.error}\n${detail}` : r.error, true)
}

function str(params: Json | undefined, key: string): string {
  const v = params?.[key]
  return typeof v === "string" ? v : ""
}

/* ── arguments, checked against the schema the model was shown ──────── */

type Schema = { type?: string; enum?: readonly unknown[]; properties?: Record<string, Schema>; required?: readonly string[]; additionalProperties?: boolean; items?: Schema; minLength?: number; maxLength?: number; minimum?: number; maximum?: number; minItems?: number; maxItems?: number; description?: string }

const aOrAn = (word: string) => (/^[aeiou]/i.test(word) ? `an ${word}` : `a ${word}`)

/**
 * One value against its schema. Returns the value to use (a number sent as
 * "48" is read as 48, "true" as true: what a model means) or an error that
 * names the argument and what it takes. Only what the schemas above use.
 */
function checkValue(value: unknown, schema: Schema, at: string): { value?: unknown; error?: string } {
  const t = schema.type
  if (t === "string") {
    if (typeof value !== "string") return { error: `"${at}" must be a string. Got ${value === null ? "null" : Array.isArray(value) ? "a list" : aOrAn(typeof value)}.` }
    if (schema.enum && !schema.enum.includes(value)) {
      const near = nearest(value, schema.enum.map(String), 3)
      return { error: `"${at}" must be one of: ${schema.enum.join(", ")}. Got "${value.slice(0, 60)}".${near.length && near[0] !== value ? ` Closest: ${near.join(", ")}.` : ""}` }
    }
    if (schema.minLength && value.trim().length < schema.minLength) return { error: `"${at}" is empty.${schema.description ? ` It is: ${schema.description}` : ""}` }
    if (schema.maxLength && value.length > schema.maxLength) return { error: `"${at}" is ${value.length} characters; it takes at most ${schema.maxLength}.` }
    return { value }
  }
  if (t === "integer" || t === "number") {
    const n = typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : value
    if (typeof n !== "number" || !Number.isFinite(n)) return { error: `"${at}" must be a number. Got ${JSON.stringify(value)?.slice(0, 40)}.` }
    if (t === "integer" && !Number.isInteger(n)) return { error: `"${at}" must be a whole number. Got ${n}.` }
    if (schema.minimum !== undefined && n < schema.minimum) return { error: `"${at}" must be at least ${schema.minimum}. Got ${n}.` }
    if (schema.maximum !== undefined && n > schema.maximum) return { error: `"${at}" must be at most ${schema.maximum}. Got ${n}.` }
    return { value: n }
  }
  if (t === "boolean") {
    const b = value === "true" ? true : value === "false" ? false : value
    if (typeof b !== "boolean") return { error: `"${at}" must be true or false. Got ${JSON.stringify(value)?.slice(0, 40)}.` }
    return { value: b }
  }
  if (t === "array") {
    if (!Array.isArray(value)) return { error: `"${at}" must be a list. Got ${value === null ? "null" : aOrAn(typeof value)}.${schema.description ? ` ${schema.description}` : ""}` }
    if (schema.minItems && value.length < schema.minItems) return { error: `"${at}" is an empty list; it needs at least ${schema.minItems} item${schema.minItems === 1 ? "" : "s"}.${schema.description ? ` ${schema.description}` : ""}` }
    if (schema.maxItems && value.length > schema.maxItems) return { error: `"${at}" has ${value.length} items; it takes at most ${schema.maxItems}. Split it across calls.` }
    const out: unknown[] = []
    for (let i = 0; i < value.length; i++) {
      const r: { value?: unknown; error?: string } = schema.items ? checkValue(value[i], schema.items, `${at}[${i}]`) : { value: value[i] }
      if (r.error !== undefined) return { error: r.error }
      out.push(r.value)
    }
    return { value: out }
  }
  if (t === "object") {
    if (!value || typeof value !== "object" || Array.isArray(value)) return { error: `"${at}" must be an object. Got ${value === null ? "null" : Array.isArray(value) ? "a list" : aOrAn(typeof value)}.${schema.description ? ` ${schema.description}` : ""}` }
    const given = value as Json
    const props = schema.properties ?? {}
    const names = Object.keys(props)
    const out: Json = {}
    for (const [k, v] of Object.entries(given)) {
      if (!(k in props)) {
        if (schema.additionalProperties !== false) {
          out[k] = v
          continue
        }
        const near = nearest(k, names, 1)
        const where = at ? `"${at}.${k}"` : `"${k}"`
        return { error: `${where} is not an argument here.${near.length ? ` Did you mean "${near[0]}"?` : ""} ${at ? `"${at}" takes` : "This tool takes"}: ${names.join(", ") || "no arguments"}.` }
      }
      /* Left out is left out: null and undefined are the same as not sending it. */
      if (v === null || v === undefined) continue
      const r = checkValue(v, props[k], at ? `${at}.${k}` : k)
      if (r.error) return r
      out[k] = r.value
    }
    for (const k of schema.required ?? []) {
      if (out[k] === undefined) return { error: `${at ? `"${at}" is missing "${k}"` : `Missing "${k}"`}.${props[k]?.description ? ` It is: ${props[k].description}` : ""}` }
    }
    return { value: out }
  }
  return { value }
}

/** A tool's arguments, checked. Pure, and exported for tests/external-ai-r83.test.ts. */
export function checkArguments(tool: { name: string; inputSchema: Json }, args: Json): { ok: true; args: Json } | { ok: false; error: string } {
  const r = checkValue(args, tool.inputSchema as Schema, "")
  if (r.error) return { ok: false, error: `${tool.name}: ${r.error} Nothing was done.` }
  return { ok: true, args: r.value as Json }
}

/* ── which tools a connection has ──────────────────────────────────── */

const PROJECT_NEEDS: Record<string, keyof ProjectOps> = {
  storelib_patch_section: "patchSection",
  storelib_list_section_types: "listSectionTypes",
  storelib_read_section_type: "readSectionType",
  storelib_read_data: "readData",
}

/** Every tool this connection can call, the old names included. */
function callable(ops: BoundOps): Tool[] {
  const project = ops.project
  return [
    ...TOOLS.filter((t) => t.name !== "storelib_site" || !!ops.site),
    ...(project ? PROJECT_TOOLS.filter((t) => !PROJECT_NEEDS[t.name] || !!project[PROJECT_NEEDS[t.name]]) : []),
    ...(ops.memory ? MEMORY_TOOLS : []),
  ]
}

/** What tools/list answers: the callable ones a model should read, in the order they are used. */
export function listedTools(ops: BoundOps): Tool[] {
  const all = callable(ops).filter((t) => !t.hidden)
  const order = [
    "storelib_read_project",
    "storelib_read_page",
    "storelib_read_section",
    "storelib_read_data",
    "storelib_list_section_types",
    "storelib_read_section_type",
    "storelib_reference",
    "storelib_guide",
    "storelib_update_settings",
    "storelib_edit_page",
    "storelib_create_page",
    "storelib_list_files",
    "storelib_read_file",
    "storelib_compile",
    "storelib_create_section",
    "storelib_patch_section",
    "storelib_edit_section",
    "storelib_run_tests",
    "storelib_run_preview",
  ]
  const at = (n: string) => (order.indexOf(n) < 0 ? order.length : order.indexOf(n))
  return [...all].sort((a, b) => at(a.name) - at(b.name))
}

/** Each project tool, to the bound operation that answers it. */
const PROJECT_CALLS: Record<string, (p: ProjectOps, args: Json) => Promise<OpResult<string>>> = {
  storelib_read_project: (p) => p.readProject(),
  storelib_read_page: (p, a) => p.readPage(a),
  storelib_read_section: (p, a) => p.readSelectedSection(a),
  storelib_read_selected_section: (p, a) => p.readSelectedSection(a),
  storelib_search_components: (p, a) => p.searchComponents(a),
  storelib_list_section_types: (p, a) => p.listSectionTypes!(a),
  storelib_read_section_type: (p, a) => p.readSectionType!(a),
  storelib_read_data: (p, a) => p.readData!(a),
  storelib_create_section: (p, a) => p.createSection(a),
  storelib_edit_section: (p, a) => p.editSection(a),
  storelib_patch_section: (p, a) => p.patchSection!(a),
  storelib_update_settings: (p, a) => p.updateStyles(a),
  storelib_update_styles: (p, a) => p.updateStyles(a),
  storelib_create_page: (p, a) => p.createPage(a),
  storelib_edit_page: (p, a) => p.createSafePatch(a),
  storelib_create_safe_patch: (p, a) => p.createSafePatch(a),
  storelib_run_tests: (p, a) => p.runTests(a),
  storelib_run_preview: (p, a) => p.runPreview(a),
}

/* ── the docs, a page at a time ────────────────────────────────────── */

/** A page above this many characters answers with its outline; one part is then asked for by heading. */
const GUIDE_WHOLE = 14_000

function guideIndex(): string {
  return [
    "Storelib developer docs. Pass `page` for one:",
    ...DEV_PAGES.map((p) => `- ${p.slug || "overview"}: ${p.summary}`),
    "",
    "storelib_reference is the short form of the same knowledge, by topic.",
  ].join("\n")
}

function guideAnswer(page: string, heading: string): { text: string; error?: true } {
  if (!page) return { text: guideIndex() }
  const slug = page === "overview" ? "" : page
  const body = pageText(slug)
  if (!body) return { text: `There is no docs page "${page}". The pages are: ${DOC_PAGES.join(", ")}.`, error: true }
  const headings = body.split("\n").filter((l) => l.startsWith("## ")).map((l) => l.slice(3).trim())
  if (heading) {
    const part = docSection(slug, heading)
    if (!part) return { text: `The page "${page}" has no heading starting "${heading}". Its headings are: ${headings.join(" | ")}.`, error: true }
    return { text: part }
  }
  if (body.length <= GUIDE_WHOLE) return { text: body }
  const intro = body.split(/\n## /)[0].trim()
  return { text: [intro, `This page is ${body.length.toLocaleString("en-US")} characters, so here is its outline. Pass \`heading\` with the start of one of these for that part:`, ...headings.map((h) => `- ${h}`)].join("\n\n") }
}

/* ── the handler ───────────────────────────────────────────────────── */

/**
 * One JSON-RPC message in, its answer out, or null for a notification
 * (which, by the protocol, gets no answer).
 */
export async function handleMcp(msg: RpcRequest, ops: BoundOps): Promise<RpcResponse | null> {
  const id = msg.id ?? null
  const isNotification = msg.id === undefined
  const ok = (result: unknown): RpcResponse => ({ jsonrpc: "2.0", id, result })
  const fail = (code: number, message: string): RpcResponse => ({ jsonrpc: "2.0", id, error: { code, message } })

  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return isNotification ? null : fail(-32600, "Invalid request")
  }
  if (msg.method.startsWith("notifications/")) return null

  switch (msg.method) {
    case "initialize": {
      const asked = str(msg.params, "protocolVersion")
      const version = (PROTOCOL_VERSIONS as readonly string[]).includes(asked) ? asked : PROTOCOL_VERSIONS[0]
      /* What the creator asked to be remembered, in the context from the first message, like Storelib AI's own runs. */
      const remembered = ops.memory ? await ops.memory.read().catch(() => null) : null
      const memoryNote = remembered && remembered.ok === true && remembered.value ? remembered.value : ""
      return ok({
        protocolVersion: version,
        capabilities: { tools: { listChanged: false }, prompts: { listChanged: false }, resources: { listChanged: false } },
        serverInfo: { name: "storelib", title: "Storelib", version: "3.0.0" },
        /* Clients put this in the model's context on connect: what Storelib is and how to work arrive without being asked for. */
        instructions: instructionsWithMemory({ siteName: ops.siteName, agentName: ops.agentName }, memoryNote),
      })
    }
    case "ping":
      return ok({})
    case "tools/list":
      return ok({ tools: listedTools(ops).map(({ hidden: _hidden, ...t }) => t) })
    case "prompts/list":
      return ok({ prompts: PROMPTS })
    case "prompts/get": {
      const name = str(msg.params, "name")
      const promptArgs = (msg.params?.arguments && typeof msg.params.arguments === "object" ? msg.params.arguments : {}) as Json
      if (name === "storelib-rules") {
        return ok({ description: PROMPTS[0].description, messages: [{ role: "user", content: { type: "text", text: rulesFor(ops) } }] })
      }
      if (name === "storelib-task") {
        const task = str(promptArgs, "task").slice(0, 4_000)
        if (!task) return fail(-32602, "The storelib-task prompt needs a task: what you are about to do, in your own words.")
        const body = [serverInstructions({ siteName: ops.siteName, agentName: ops.agentName }), overviewText(), `TASK\n${task}`].join("\n\n")
        return ok({ description: PROMPTS[1].description, messages: [{ role: "user", content: { type: "text", text: body } }] })
      }
      return fail(-32602, `Unknown prompt: ${name}. The prompts are: ${PROMPTS.map((p) => p.name).join(", ")}.`)
    }
    case "resources/list":
      return ok({ resources: RESOURCES })
    case "resources/read": {
      const uri = str(msg.params, "uri")
      const topic = /^storelib:\/\/reference\/([a-z0-9-]+)$/.exec(uri)?.[1]
      const ref = topic ? referenceText([topic]) : null
      const body = uri === "storelib://overview" ? overviewText() : uri === "storelib://rules" ? rulesFor(ops) : uri === "storelib://guide" ? guideIndex() : ref && ref.ok === true ? ref.text : null
      if (body === null) return fail(-32602, `Unknown resource: ${uri}. resources/list has them.`)
      return ok({ contents: [{ uri, mimeType: uri === "storelib://rules" || uri === "storelib://guide" ? "text/markdown" : "text/plain", text: body }] })
    }
    case "tools/call": {
      const name = str(msg.params, "name")
      const tool = callable(ops).find((t) => t.name === name)
      if (!tool) {
        const names = listedTools(ops).map((t) => t.name)
        const near = nearest(name.replace(/^storelib_/, ""), names.map((n) => n.replace(/^storelib_/, "")), 3).map((n) => `storelib_${n}`)
        return fail(-32602, `Unknown tool: ${name}.${near.length ? ` Did you mean ${near.join(" or ")}?` : ""} The tools are: ${names.join(", ")}.`)
      }
      const raw = msg.params?.arguments
      if (raw !== undefined && raw !== null && (typeof raw !== "object" || Array.isArray(raw))) return ok(text(`${name}: arguments must be an object, such as {}. Nothing was done.`, true))
      const checkedArgs = checkArguments(tool, (raw ?? {}) as Json)
      if (checkedArgs.ok === false) return ok(text(checkedArgs.error, true))
      const args = checkedArgs.args

      switch (name) {
        case "storelib_reference": {
          const topics = Array.isArray(args.topics) ? (args.topics as string[]) : []
          if (!topics.length) return ok(text(`${overviewText()}\n\n${referenceIndex()}`))
          const r = referenceText(topics)
          return ok(r.ok === true ? text(r.text) : text(r.error, true))
        }
        case "storelib_guide": {
          const r = guideAnswer(str(args, "page"), str(args, "heading"))
          return ok(text(r.text, r.error === true))
        }
        case "storelib_rules":
          return ok(text(rulesFor(ops)))
        case "storelib_skills":
          return ok(text(`storelib_skills was replaced by storelib_reference, which holds the platform knowledge by topic.\n\n${referenceIndex()}`))
        case "storelib_site": {
          if (!ops.site) return fail(-32602, "Unknown tool: storelib_site")
          const r = await ops.site()
          return ok(refusal(r) ?? text(JSON.stringify(r.ok === true ? r.value : null)))
        }
        case "storelib_list_files": {
          const r = await ops.list()
          if (r.ok === false) return ok(refusal(r))
          const origin = str(args, "origin") || "all"
          const folder = str(args, "folder")
          const all = r.value.files.filter((f) => (origin === "all" || f.origin === origin) && (!folder || f.path.startsWith(`${folder}/`)))
          const offset = typeof args.offset === "number" ? args.offset : 0
          const limit = typeof args.limit === "number" ? args.limit : 80
          const page = all.slice(offset, offset + limit)
          return ok(
            text(
              JSON.stringify({
                total: all.length,
                offset,
                returned: page.length,
                next_offset: offset + page.length < all.length ? offset + page.length : null,
                writable: r.value.writable,
                files: page.map((f) => ({ path: f.path, origin: f.origin, ...(f.writable ? { writable: true } : {}), ...(f.unpublished ? { unpublished: true } : {}) })),
              }),
            ),
          )
        }
        case "storelib_read_file": {
          const r = await ops.read(str(args, "path"))
          if (r.ok === false) {
            const hint = r.status === 404 ? " storelib_list_files lists the files; storelib_list_section_types lists the section types." : r.status === 400 ? ' A path looks like "sections/price_table.storelib", with no leading slash and no "..".' : ""
            return ok(text(`${r.error.replace(/\.$/, "")}.${hint}`, true))
          }
          const lines = r.value.source.split("\n")
          const from = typeof args.from_line === "number" ? Math.min(args.from_line, lines.length) : 1
          const to = typeof args.to_line === "number" ? Math.min(Math.max(args.to_line, from), lines.length) : lines.length
          const part = from === 1 && to === lines.length ? r.value.source : lines.slice(from - 1, to).join("\n")
          const range = from === 1 && to === lines.length ? "" : `, lines ${from}-${to}`
          return ok(text(`${r.value.path} (${r.value.origin}, ${lines.length} lines${range}, updated_at ${r.value.updated_at ?? "never saved"})\n\n${part}`))
        }
        case "storelib_compile": {
          const r = ops.compile(str(args, "path"), str(args, "source"))
          if (r.ok === false) return ok(refusal(r))
          const warnings = formatErrors(r.value.warnings)
          return ok(text(`${r.value.path} compiles. Nothing was saved.${warnings ? `\nNotes:\n${warnings}` : ""}`))
        }
        case "storelib_write_section": {
          const base = str(args, "base_updated_at")
          /* The same text as is there: nothing to save, and nothing to call saved. */
          const now = await ops.read(str(args, "path")).catch(() => null)
          if (now && now.ok === true && now.value.origin === "yours" && now.value.source === str(args, "source")) {
            return ok(text(`Nothing changed: ${now.value.path} already has exactly this source. Nothing was saved. updated_at ${now.value.updated_at ?? "unknown"}.`))
          }
          const r = await ops.write(str(args, "path"), str(args, "source"), base || undefined)
          if (r.ok === false) return ok(refusal(r))
          const v = r.value
          return ok(
            text(
              `${v.path} saved as a draft${v.created ? ", a new section" : ""}. updated_at ${v.updated_at ?? "unknown"}. ` +
                (v.created
                  ? "If the owner has the builder open it is on their page now; otherwise it is in Add Section under Created. "
                  : "The builder shows the change. ") +
                "It goes live when they publish.",
            ),
          )
        }
        case "storelib_memory_read":
        case "storelib_memory_remember":
        case "storelib_memory_forget": {
          if (!ops.memory) return fail(-32602, `Unknown tool: ${name}`)
          const r = name === "storelib_memory_read" ? await ops.memory.read() : name === "storelib_memory_remember" ? await ops.memory.remember(args) : await ops.memory.forget(args)
          return ok(refusal(r) ?? text(r.ok === true ? r.value || "AI Memory has no notes for this website yet." : ""))
        }
        default: {
          const project = ops.project ? PROJECT_CALLS[name] : undefined
          if (!project || !ops.project) return fail(-32602, `Unknown tool: ${name}`)
          const r = await project(ops.project, args)
          return ok(refusal(r) ?? text(r.ok === true ? r.value : ""))
        }
      }
    }
    default:
      return isNotification ? null : fail(-32601, `Method not found: ${msg.method}`)
  }
}
