/**
 * ===========================================================================
 *  WHAT THE SERVER TELLS A MODEL THE MOMENT IT CONNECTS
 * ===========================================================================
 * Claude, ChatGPT, Cursor and the rest put an MCP server's `instructions` in
 * the model's context on connect. It is the only thing every connected model
 * is certain to have read, so it has to say, in its first two thousand
 * characters (some clients keep no more): what Storelib is, what a site is
 * made of, the order to work in, and how the tools answer.
 *
 * It used to be the workflow and a list of edges, with "no generic AI
 * styling" among them. A model given that knew it must inspect, plan and
 * test, and did not know what a section was or where products came from.
 *
 * NO DESIGN RULES HERE (round 83, the owner: "use no design filter rules,
 * use its own judgement"). Design, layout and wording are the agent's. What
 * is said is what the server checks: a file compiles, live data is read
 * rather than typed, a page's settings are valid, built-in files and
 * everything private stay out of reach.
 *
 * THE SHARED KNOWLEDGE. lib/storelib-ai/knowledge.ts is where the platform
 * facts live for every Storelib model. When it exports `storelibKnowledge`
 * (worker g3, round 83) that text is the reference topic "platform"
 * (./reference.ts sharedKnowledge) and the overview below points at it. This
 * file stands without it.
 *
 * Pure. tests/external-ai-r83.test.ts reads it.
 */
import { sharedKnowledge } from "./reference"

/** Kept under this so a client that cuts instructions short still has all of it. */
export const INSTRUCTIONS_BUDGET = 2_000

export function serverInstructions(ctx: { siteName: string; agentName: string }): string {
  return [
    `Storelib is a hosted website and store builder. You are connected to one website, "${ctx.siteName}", as "${ctx.agentName}". Every change you make is saved as a draft. The owner publishes.`,
    [
      "HOW A SITE IS MADE",
      "- A site is a theme: pages, Theme settings (fonts, colour schemes, buttons, menus) and section files.",
      "- A page is an ordered list of sections. A section has a type, settings and blocks. The header and footer are shared by every page.",
      "- A section type is one file, sections/<type>.storelib: <template> ({{ }} and {% %} tags, not JSX or Vue), <style>, optional <script>, and a <schema> declaring every setting and block the template reads.",
      "- Products, collections, menus, blog posts and the shop's details are live data a template reads. They are never typed into a section.",
    ].join("\n"),
    [
      "ORDER OF WORK",
      "1. Read the site: storelib_read_project, then storelib_read_page and storelib_read_section for what you will touch.",
      "2. Read the data and the platform: storelib_read_data (products, collections, menus, theme settings), storelib_reference (\"template-data\" and \"section-file\" before writing a file).",
      "3. Change it. Settings and blocks: storelib_update_settings, storelib_edit_page. A section the site already has: storelib_list_section_types, storelib_read_section_type. A new file only when none fits: storelib_create_section, then storelib_patch_section to revise.",
      "4. Check: storelib_run_tests compiles and renders what you changed. storelib_run_preview gives the draft link.",
      "5. Say what changed. Publish only happens when the owner does it.",
    ].join("\n"),
    [
      "HOW THE TOOLS ANSWER",
      "- A write returns \"changed\": true with the new state, or \"changed\": false when nothing differed. Never report a change that came back false.",
      "- An error says what was wrong and what to send instead.",
      "- A fact no tool has: ask one short question. Never invent it.",
      "- Built-in sections are read-only: write your own beside one. Orders, buyers and the account are out of reach.",
    ].join("\n"),
    "Design, layout and wording are your call.",
  ].join("\n\n")
}

/** The instructions, then what the owner asked to be remembered, which may be cut by a client and is also storelib_memory_read. */
export function instructionsWithMemory(ctx: { siteName: string; agentName: string }, memory: string): string {
  const base = serverInstructions(ctx)
  return memory ? `${base}\n\n${memory}` : base
}

/**
 * The longer account, for the reference topic "overview" and the prompts:
 * the same picture with the parts a first read leaves out.
 */
export function overviewText(): string {
  const shared = sharedKnowledge()
  return [
    "STORELIB, AND WHAT A CONNECTION REACHES",
    "Storelib hosts a creator's website and store: digital products (presets, templates, courses, ebooks, memberships) and physical ones, with Storelib's own checkout. A connection key reaches one website and nothing else of the account.",
    [
      "THE PARTS",
      "- Theme: one copy per website. It holds the pages, the Theme settings and the files. Most sites run a Storelib theme; some run a theme imported from Shopify, whose section files are Liquid (storelib_read_project says which under theme.format; topic liquid-objects).",
      "- Pages: \"home\", the store's own templates (\"products\", \"product\", \"collections\", \"search\", the blog's \"blogs\" and \"article\") and pages the creator made. Each is a list of section instances between the header and the footer.",
      "- Section instance: { id, type, settings, blocks }. Its settings are values for the ids its type declares. Blocks are the repeated things inside it (slides, questions, links), each { id, type, settings }.",
      "- Section type: sections/<type>.storelib. The built-in library is read-only to a connection; a section you write is the creator's own and can be changed. A theme block is blocks/<type>.storelib, held by any section that accepts it.",
      "- Theme settings: values every section reads (fonts, type scale, colour schemes, buttons, layout, logo, social links) and the store's menus. config/settings_schema.json declares them and config/settings_data.json holds their values.",
      "- Live data: products, collections, menus, blog posts, the shop and its routes. A template reads them by name; storelib_read_data shows this site's and the lines that read each.",
    ].join("\n"),
    [
      "DRAFT AND PUBLISHED",
      "Every page, setting and file has a published half and a draft half. A connection reads the draft where there is one and writes only the draft. A restore point of the whole site is taken before a page or theme change, and each file save keeps the version before it. Nothing here publishes, deletes a page or deletes a file.",
    ].join("\n"),
    [
      "WHAT THE SERVER CHECKS ON A WRITE",
      "- A section file compiles: the four blocks parse, the schema is valid, every name the template reads is declared.",
      "- It is wired to the platform: links, pictures and copy are settings the creator can edit, a menu is a link_list, products and prices are read from the store, a script stays inside its own section.",
      "- A page change names sections, blocks and settings that exist, with values their controls take.",
      "- The path is one a connection may write (sections/ and blocks/ of your own, the two theme settings files).",
      "It does not judge how the result looks or reads.",
    ].join("\n"),
    shared ? "The reference topic \"platform\" has the shared platform notes." : "",
  ]
    .filter(Boolean)
    .join("\n\n")
}
