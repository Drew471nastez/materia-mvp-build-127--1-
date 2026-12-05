/**
 * ===========================================================================
 *  THE EXTERNAL AI SURFACE (round 83): WHAT AN OUTSIDE MODEL IS TOLD
 * ===========================================================================
 * The owner: "make the external AI much better at understanding how to do
 * things... use no design filter rules, use its own judgement, and just
 * understand Storelib dynamic data and Storelib overall."
 *
 * An outside model knows only what mcp.storelib.com tells it, so this suite
 * is that model: it POSTs JSON-RPC to the real route handler
 * (app/api/mcp/route.ts) with a real connection key, over the in-memory
 * PostgREST the journeys use (tests/_journey), and reads what comes back.
 *
 *   the instructions say what Storelib is, what a site is made of and the
 *   order of work, inside the length every client keeps;
 *
 *   every listed tool has a description worth reading and a closed schema;
 *
 *   a session: read the site, the catalogue, the data and the reference,
 *   change a section's settings, write a new section onto the page, check
 *   and render it, and the DRAFT changed while the live half did not;
 *
 *   a write that changes nothing says so and writes nothing;
 *
 *   a bad input is answered with what to send instead;
 *
 *   built-in files, other folders and a read only key still refuse;
 *
 *   nothing on the surface tells the model how its work should look.
 */
import "./_journey/env"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { MemoryDb } from "./_journey/postgrest"
import { Net } from "./_journey/net"
import { hashToken, mintToken } from "@/lib/agent-access/token-format"
import { POST } from "@/app/api/mcp/route"
import { MEMORY_TOOLS, PROJECT_TOOLS, TOOLS, checkArguments } from "@/lib/agent-access/mcp"
import { INSTRUCTIONS_BUDGET, overviewText, serverInstructions } from "@/lib/agent-access/instructions"
import { referenceText, referenceTopics, sharedKnowledge } from "@/lib/agent-access/reference"
import { describeSectionType, listSectionTypes, nearest } from "@/lib/agent-access/catalogue"
import { patchChanges, anyChange } from "@/lib/agent-access/project"
import { checkSectionFile } from "@/lib/agent-access/checks"
import { agentRulesText, builderAgentRules } from "@/lib/agent-rules"
import { agentsGuide } from "@/lib/github-sync/core"
import { CONTEXT_ROOTS } from "@/lib/storelib-theme/storelib/compile"
import { CONTROL_TYPES } from "@/lib/storelib-theme/controls/registry"
import { STOREFRONT_HOOKS } from "@/lib/website-builder/storefront-hooks"
import { schemaMapFor } from "@/lib/website-builder/agent/schemas"
import { pageText } from "@/lib/developers/render-text"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail: unknown = "") {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; failures.push(name); console.log(`  FAIL  ${name}${detail ? `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 900)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")

const BANNED = /\b(unlock|elevate|seamless|powerful|effortless(ly)?|supercharge|transform)\b/i
/** What design steering reads like: a banned look, a taste verdict, a reference to copy. */
const STEERING = /generic (saas|ai)|ai slop|\bslop\b|glassmorphism|bento|purple gradient|no gradients|giant (empty )?hero|random pills|cards inside cards|person with taste|a designer hired|premium|reference sites?|design contract|banned (pattern|word)/i

const CREATOR = "11111111-1111-4111-8111-111111111111"
const INSTALL = "22222222-2222-4222-8222-222222222222"
const OTHER_INSTALL = "33333333-3333-4333-8333-333333333333"

const SECTION = (heading = "Why people stay", type = "why_stay") => `<template>
<section class="why" data-scheme="{{ settings.color_scheme }}">
  <h2 class="why__title">{{ settings.heading }}</h2>
  {% if settings.button_label != "" %}
    <a class="why__link" href="{{ settings.button_url | default: '#' | url }}">{{ settings.button_label }}</a>
  {% endif %}
</section>
</template>
<style>
.why { container-type: inline-size; padding: 48px 20px; background: var(--scheme-background); color: var(--scheme-text); }
.why__title { margin: 0 0 12px; }
</style>
<schema>
{
  "type": "${type}",
  "name": "Why people stay",
  "settings": [
    { "type": "color_scheme", "id": "color_scheme", "label": "Colour scheme", "default": "white" },
    { "type": "text", "id": "heading", "label": "Heading", "default": "${heading}" },
    { "type": "text", "id": "button_label", "label": "Button label", "default": "Read the story" },
    { "type": "url", "id": "button_url", "label": "Button link" }
  ],
  "presets": [{ "name": "Why people stay" }]
}
</schema>
`

async function main() {
  /* ── a Storelib, in memory, with one site and two keys ─────────────── */
  const db = new MemoryDb()
  const net = new Net(db)
  net.install()
  const now = new Date().toISOString()
  const key = mintToken()
  const readOnly = mintToken()
  db.rows("creators").push({ id: CREATOR, user_id: "44444444-4444-4444-8444-444444444444", slug: "astrid", username: "astrid", display_name: "Astrid", created_at: now })
  db.rows("store_theme_installs").push({ id: INSTALL, creator_id: CREATOR, name: "Astrid Studio", status: "published", created_at: now })
  db.rows("store_theme_installs").push({ id: OTHER_INSTALL, creator_id: "55555555-5555-4555-8555-555555555555", name: "Somebody else", status: "published", created_at: now })
  const liveHome = [
    { id: "header-1", type: "header", name: "Header", settings: {}, blocks: [], hidden: false },
    { id: "faq-1", type: "faq", name: "FAQ", settings: { heading: "Questions" }, blocks: [], hidden: false },
    { id: "footer-1", type: "footer", name: "Footer", settings: {}, blocks: [], hidden: false },
  ]
  db.rows("store_theme_pages").push({ id: "66666666-6666-4666-8666-666666666666", install_id: INSTALL, page_key: "home", sections: liveHome, draft_sections: null })
  db.rows("store_theme_pages").push({ id: "77777777-7777-4777-8777-777777777777", install_id: OTHER_INSTALL, page_key: "home", sections: [{ id: "secret-1", type: "faq", name: "FAQ", settings: { heading: "NOT YOURS" }, blocks: [], hidden: false }], draft_sections: null })
  db.rows("store_theme_settings").push({ id: "88888888-8888-4888-8888-888888888888", install_id: INSTALL, settings: { brand_name: "Astrid Studio" }, draft_settings: null })
  db.rows("theme_agent_tokens").push({ id: "99999999-9999-4999-8999-999999999991", install_id: INSTALL, creator_id: CREATOR, name: "Claude", token_hash: hashToken(key.token), token_prefix: key.prefix, revoked_at: null, last_used_at: now, expires_at: null, scopes: ["read", "write"], created_at: now })
  db.rows("theme_agent_tokens").push({ id: "99999999-9999-4999-8999-999999999992", install_id: INSTALL, creator_id: CREATOR, name: "Reader", token_hash: hashToken(readOnly.token), token_prefix: readOnly.prefix, revoked_at: null, last_used_at: now, expires_at: null, scopes: ["read"], created_at: now })

  let rpcId = 0
  const post = async (body: unknown, token: string | null = key.token) => {
    const res = await POST(new Request("https://mcp.storelib.com/", { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }))
    const jsonBody = (await res.json().catch(() => null)) as any // eslint-disable-line @typescript-eslint/no-explicit-any
    return { status: res.status, json: jsonBody }
  }
  const rpc = async (method: string, params?: Record<string, unknown>, token: string | null = key.token) => (await post({ jsonrpc: "2.0", id: ++rpcId, method, params }, token)).json
  /** One tool call: its text, parsed when it is JSON, and whether it was an error. */
  const call = async (name: string, args: Record<string, unknown> = {}, token: string = key.token) => {
    const r = await rpc("tools/call", { name, arguments: args }, token)
    const textOut: string = r?.result?.content?.[0]?.text ?? r?.error?.message ?? ""
    let data: any = null // eslint-disable-line @typescript-eslint/no-explicit-any
    try { data = JSON.parse(textOut) } catch { data = null }
    return { text: textOut, data, isError: r?.result?.isError === true || !!r?.error, protocolError: !!r?.error }
  }
  const page = () => db.rows("store_theme_pages").find((p) => p.install_id === INSTALL && p.page_key === "home")!
  const files = () => db.rows("store_theme_custom_files").filter((f) => f.install_id === INSTALL)

  console.log("\nThe key is checked before anything is said")
  check("no key: 401", (await post({ jsonrpc: "2.0", id: 1, method: "tools/list" }, null)).status === 401)
  check("a made up key: refused", (await post({ jsonrpc: "2.0", id: 1, method: "tools/list" }, mintToken().token)).status >= 401)

  console.log("\nThe instructions")
  const init = await rpc("initialize", { protocolVersion: "2025-06-18" })
  const instructions: string = init?.result?.instructions ?? ""
  check("initialize answers with instructions", instructions.length > 800, init)
  check("they name the site and the connection", instructions.includes('"Astrid Studio"') && instructions.includes('"Claude"'))
  check("they say what Storelib is", /Storelib is a hosted website and store builder/.test(instructions))
  check("they say what a site is made of: theme, pages, sections, settings, blocks, section files", ["theme", "A page is an ordered list of sections", "settings and blocks", "sections/<type>.storelib", "<schema>"].every((w) => instructions.includes(w)))
  check("they say dynamic data is read, never typed", /Products, collections, menus, blog posts[^\n]*live data[^\n]*never typed/.test(instructions))
  const order = ["storelib_read_project", "storelib_read_data", "storelib_update_settings", "storelib_run_tests", "Publish only happens when the owner"].map((w) => instructions.indexOf(w))
  check("the order of work: read the site, read the data, change, check, publish is the owner's", order.every((n) => n > 0) && order.join() === [...order].sort((a, b) => a - b).join(), order)
  check("they say how a write answers", /"changed": false/.test(instructions) && /Never report a change that came back false/.test(instructions))
  check("they leave design to the model", /Design, layout and wording are your call\./.test(instructions))
  const core = serverInstructions({ siteName: "Astrid Studio", agentName: "Claude" })
  check(`the whole of it fits what every client keeps (${core.length} of ${INSTRUCTIONS_BUDGET})`, core.length <= INSTRUCTIONS_BUDGET, core.length)
  check("every tool the instructions name is a tool", (core.match(/storelib_[a-z_]+/g) ?? []).every((n) => [...TOOLS, ...PROJECT_TOOLS].some((t) => t.name === n && !t.hidden)), (core.match(/storelib_[a-z_]+/g) ?? []).filter((n) => ![...TOOLS, ...PROJECT_TOOLS].some((t) => t.name === n && !t.hidden)))

  console.log("\nThe tools")
  const listed: { name: string; description: string; inputSchema: any; annotations?: any }[] = (await rpc("tools/list"))?.result?.tools ?? [] // eslint-disable-line @typescript-eslint/no-explicit-any
  const names = listed.map((t) => t.name)
  console.log(`        listed (${names.length}): ${names.join(", ")}`)
  const wanted = ["storelib_read_project", "storelib_read_page", "storelib_read_section", "storelib_read_data", "storelib_list_section_types", "storelib_read_section_type", "storelib_reference", "storelib_guide", "storelib_update_settings", "storelib_edit_page", "storelib_create_page", "storelib_list_files", "storelib_read_file", "storelib_compile", "storelib_create_section", "storelib_patch_section", "storelib_edit_section", "storelib_run_tests", "storelib_run_preview"]
  check("every tool of the new surface is listed", wanted.every((w) => names.includes(w)), wanted.filter((w) => !names.includes(w)))
  check("the read tools come first, in the order they are used", names.slice(0, 4).join() === "storelib_read_project,storelib_read_page,storelib_read_section,storelib_read_data")
  check("one name per job: the old names are not listed", !["storelib_rules", "storelib_skills", "storelib_site", "storelib_write_section", "storelib_update_styles", "storelib_create_safe_patch", "storelib_search_components", "storelib_read_selected_section"].some((n) => names.includes(n)))
  check("names are unique", new Set(names).size === names.length)
  const thin = listed.filter((t) => (t.description ?? "").length < 140)
  check("every description is long enough to say when to use it and what comes back", thin.length === 0, thin.map((t) => `${t.name}:${t.description.length}`))
  const noReturn = listed.filter((t) => !/\bReturns?\b|\bAnswers\b|\banswer/.test(t.description))
  check("every description says what comes back", noReturn.length === 0, noReturn.map((t) => t.name))
  /* Closed at every level a schema describes, settings excepted: its keys are the section's own setting ids. */
  const open: string[] = []
  const walk = (schema: any, at: string) => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!schema || typeof schema !== "object") return
    if (schema.type === "object" && schema.additionalProperties !== false && !/settings$/.test(at)) open.push(at)
    if (schema.type === "string" && !schema.enum && !schema.description && !/(\.name|\.label|\.sections\[\])$/.test(at)) open.push(`${at} (no description)`)
    for (const [k, v] of Object.entries(schema.properties ?? {})) walk(v, `${at}.${k}`)
    if (schema.items) walk(schema.items, `${at}[]`)
  }
  for (const t of listed) walk(t.inputSchema, t.name)
  check("every schema is a closed object, and every free string says what it is", open.length === 0, open)
  const required = listed.filter((t) => (t.inputSchema.required ?? []).some((r: string) => !(r in (t.inputSchema.properties ?? {}))))
  check("every required argument is declared", required.length === 0)
  const enums = { storelib_read_data: "kind", storelib_read_page: "detail", storelib_update_settings: "scope", storelib_guide: "page", storelib_list_files: "origin" } as Record<string, string>
  check("an argument with a known set of values is an enum", Object.entries(enums).every(([tool, arg]) => Array.isArray(listed.find((t) => t.name === tool)?.inputSchema.properties?.[arg]?.enum)))
  check("page operations are an enum, and the reference topics too", Array.isArray(listed.find((t) => t.name === "storelib_edit_page")?.inputSchema.properties.ops.items.properties.op.enum) && Array.isArray(listed.find((t) => t.name === "storelib_reference")?.inputSchema.properties.topics.items.enum))
  check("each tool says whether it only reads", listed.every((t) => typeof t.annotations?.readOnlyHint === "boolean") && listed.find((t) => t.name === "storelib_read_page")?.annotations.readOnlyHint === true && listed.find((t) => t.name === "storelib_edit_page")?.annotations.readOnlyHint === false)
  check("no tool takes an argument that names a site, a creator or a key", [...TOOLS, ...PROJECT_TOOLS, ...MEMORY_TOOLS].every((t) => !Object.keys((t.inputSchema as { properties?: object }).properties ?? {}).some((k) => /install|creator|site_id|user|token/i.test(k))))
  const surfaceText = [instructions, ...listed.map((t) => `${t.description} ${JSON.stringify(t.inputSchema)}`)].join("\n")
  check("no em dashes and none of the banned words in what the model reads", !/—/.test(surfaceText) && !BANNED.test(surfaceText), (surfaceText.match(BANNED) ?? [""])[0])

  console.log("\nA session, 1: read the site")
  const project = await call("storelib_read_project")
  check("read_project is one small JSON read", !!project.data && project.text.length < 6_000, project.text.length)
  check("it names the site, its theme format and its pages with their sections", project.data?.site?.name === "Astrid Studio" && project.data?.theme?.format === "storelib" && project.data?.pages?.[0]?.key === "home" && project.data.pages[0].sections.join() === "header,faq,footer", project.data)
  check("it says what to read next", /storelib_read_page/.test(project.data?.next ?? "") && /storelib_read_data/.test(project.data?.next ?? ""))
  const home = await call("storelib_read_page", { page: "home" })
  check("read_page outlines the page with every section's id", home.data?.total_sections === 3 && home.data.sections[1].id === "faq-1" && home.data.sections[1].shows === "Questions", home.data)
  check("it only ever reaches this key's site", !/NOT YOURS|secret-1/.test(home.text + project.text))
  const full = await call("storelib_read_page", { page: "home", detail: "full", limit: 2 })
  check("in full it is paged, and still a whole JSON document", full.data?.returned === 2 && full.data.next_offset === 2 && full.data.sections[1].settings.heading === "Questions", full.data)
  const faq = await call("storelib_read_section", { page: "home", section_id: "faq-1" })
  const heading = (faq.data?.settings ?? []).find((f: { id: string }) => f.id === "heading")
  check("read_section gives each control with its type and its value now", heading?.value === "Questions" && typeof heading?.type === "string" && Array.isArray(faq.data?.block_types), faq.data)
  check("and says whether the file is the agent's to change", faq.data?.file?.writable === false && /read-only/.test(faq.data.file.note ?? ""))

  console.log("\nA session, 2: the catalogue, the data and the platform")
  const catalogue = await call("storelib_list_section_types", { limit: 10 })
  check("the catalogue is paged", catalogue.data?.returned === 10 && catalogue.data.total > 10 && catalogue.data.next_offset === 10 && Object.keys(catalogue.data.categories).length > 2, catalogue.data)
  check("a page of it is small", catalogue.text.length < 5_000, catalogue.text.length)
  const found = await call("storelib_list_section_types", { query: "frequently asked questions" })
  check("and searchable by what a section is for", /faq/.test(found.data?.section_types?.[0]?.type ?? ""), found.data?.section_types?.slice(0, 3))
  const faqType = await call("storelib_read_section_type", { type: "faq" })
  check("read_section_type gives the whole schema: settings, blocks, how to add it", faqType.data?.settings?.some((f: { id: string }) => f.id === "heading") && Array.isArray(faqType.data.blocks) && /add_section/.test(faqType.data.use), faqType.data)
  const products = await call("storelib_read_data", { kind: "products" })
  check("read_data products answers with the template lines that read them", Array.isArray(products.data?.items) && /for block in products/.test(products.data.in_a_template.join(" ")) && /checkout_url/.test(products.data.in_a_template.join(" ")), products.data)
  check("and says plainly when the store has none", /no published products/.test(products.data?.note ?? ""), products.data?.note)
  const menus = await call("storelib_read_data", { kind: "menus" })
  check("read_data menus says how a section reads one", /link_list/.test(JSON.stringify(menus.data?.in_a_template ?? "")) && /settings\.menu\.links/.test(JSON.stringify(menus.data.in_a_template)))
  const pagesData = await call("storelib_read_data", { kind: "pages" })
  check("read_data pages lists the pages", pagesData.data?.items?.[0]?.key === "home" && pagesData.data.items[0].sections === 3, pagesData.data)
  const themeGroups = await call("storelib_read_data", { kind: "theme_settings" })
  check("read_data theme_settings lists the groups, then one group's controls and values", Array.isArray(themeGroups.data?.groups) && themeGroups.data.groups.length > 3, themeGroups.data)
  const oneGroup = await call("storelib_read_data", { kind: "theme_settings", group: themeGroups.data?.groups?.[0]?.group })
  check("  one group: each control with what it takes and its value", Array.isArray(oneGroup.data?.settings) && oneGroup.data.settings.every((f: Record<string, unknown>) => "value" in f && typeof f.type === "string"), oneGroup.data)
  const schemes = await call("storelib_read_data", { kind: "color_schemes" })
  check("read_data color_schemes gives this site's schemes with their colours", schemes.data?.items?.length >= 3 && typeof schemes.data.items[0].background === "string" && typeof schemes.data.default === "string", schemes.data)
  const index = await call("storelib_reference")
  check("storelib_reference with no topic is the overview and the list", /STORELIB, AND WHAT A CONNECTION REACHES/.test(index.text) && /template-data:/.test(index.text) && /store-binding:/.test(index.text))
  const ref = await call("storelib_reference", { topics: ["template-data", "setting-types", "storefront-hooks"] })
  check("the template data is the compiler's own list of roots", [...CONTEXT_ROOTS].every((r) => ref.text.includes(`- ${r}: `)), [...CONTEXT_ROOTS].filter((r) => !ref.text.includes(`- ${r}: `)))
  check("  and every root is described, none left as \"see the guide\"", !/see storelib_guide page "dynamic-values"/.test(ref.text))
  check("the setting types are the control registry's", CONTROL_TYPES.every((t) => ref.text.includes(`- ${t}: `)), CONTROL_TYPES.filter((t) => !ref.text.includes(`- ${t}: `)))
  check("the storefront hooks are the storefront's own list", Object.values(STOREFRONT_HOOKS).every((h) => ref.text.includes(h)))
  check("an imported theme's Liquid objects are listed from the objects the engine builds", /product: .*\bvariants\b/.test((referenceText(["liquid-objects"]) as { text: string }).text) && /linklists\[handle\]: .*\blinks\b/.test((referenceText(["liquid-objects"]) as { text: string }).text))
  check("every topic answers with text", referenceTopics().every((t) => t.text().length > 80))
  const guide = await call("storelib_guide")
  check("storelib_guide with no page is a list, not the whole hub", guide.text.length < 4_000 && /- schema: /.test(guide.text), guide.text.length)
  const longPage = await call("storelib_guide", { page: "schema" })
  check("a long page answers with its outline", longPage.text.length < 16_000 && /Pass `heading`/.test(longPage.text), longPage.text.length)
  const outlineHeading = (longPage.text.match(/^- (.+)$/m) ?? [])[1] ?? ""
  const part = await call("storelib_guide", { page: "schema", heading: outlineHeading })
  check("and one heading of it is that part", part.text.startsWith(`## ${outlineHeading}`) && !part.isError, outlineHeading)

  console.log("\nA session, 3: change a section's settings")
  const before = JSON.stringify(page().sections)
  const update = await call("storelib_update_settings", { page: "home", section_id: "faq-1", settings: { heading: "Before you order" } })
  check("update_settings answers changed: true with what moved", update.data?.changed === true && update.data.changes.sections_changed[0].id === "faq-1" && update.data.changes.sections_changed[0].settings.join() === "heading", update.data)
  check("  and the page as it now stands, and the checks", update.data?.sections?.length === 3 && typeof update.data.checks?.passed === "boolean" && update.data.draft === true)
  const draftFaq = (page().draft_sections as { id: string; settings: Record<string, unknown> }[] | null)?.find((x) => x.id === "faq-1")
  check("the DRAFT changed", draftFaq?.settings.heading === "Before you order", page().draft_sections)
  check("the live half did not", JSON.stringify(page().sections) === before)
  check("a restore point was taken first", db.rows("store_theme_backups").some((b) => b.install_id === INSTALL) || /Taken first/.test(update.data?.restore_point ?? ""), update.data?.restore_point)
  const reread = await call("storelib_read_section", { page: "home", section_id: "faq-1" })
  check("reading it back shows the new value", reread.data?.settings?.find((f: { id: string }) => f.id === "heading")?.value === "Before you order")

  console.log("\nA write that changes nothing says so")
  const backupsBefore = db.rows("store_theme_backups").length
  const activityBefore = db.rows("theme_agent_activity").length
  const again = await call("storelib_update_settings", { page: "home", section_id: "faq-1", settings: { heading: "Before you order" } })
  check("the same value again: changed false, in words", again.data?.changed === false && /Nothing changed/.test(again.data.message), again.data)
  check("  and nothing was written: no restore point, no line for the builder", db.rows("store_theme_backups").length === backupsBefore && db.rows("theme_agent_activity").length === activityBefore)
  const mixed = await call("storelib_edit_page", { page: "home", ops: [{ op: "update_section", section_id: "faq-1", settings: { heading: "Before you order" } }, { op: "rename_section", section_id: "faq-1", name: "Ordering questions" }] })
  check("in a batch, the operation that did nothing is named", mixed.data?.changed === true && mixed.data.operations_with_no_effect?.join() === "1" && mixed.data.changes.sections_changed[0].renamed === true, mixed.data)
  const s0 = { sections: [{ id: "a", type: "faq", name: "A", settings: { heading: "x" }, blocks: [], hidden: false }], settings: { radius: 4 } }
  check("patchChanges: equal states are no change", !anyChange(patchChanges(s0, JSON.parse(JSON.stringify(s0)))))
  check("patchChanges: a theme setting, a new section and a moved one are each seen", anyChange(patchChanges(s0, { ...s0, settings: { radius: 8 } })) && patchChanges(s0, { ...s0, settings: { radius: 8 } }).theme_settings.join() === "radius" && patchChanges(s0, { ...s0, sections: [...s0.sections, { ...s0.sections[0], id: "b" }] }).sections_added[0].id === "b")

  console.log("\nA session, 4: write a new section, put it on the page, check it")
  const compiled = await call("storelib_compile", { path: "sections/why_stay.storelib", source: SECTION() })
  check("storelib_compile says it compiles and that nothing was saved", /compiles\. Nothing was saved/.test(compiled.text) && files().length === 0, compiled.text)
  const created = await call("storelib_create_section", { path: "sections/why_stay.storelib", source: SECTION(), page: "home", index: 1 })
  check("create_section answers with the file's state", created.data?.changed === true && created.data.created === true && created.data.type === "why_stay" && typeof created.data.updated_at === "string", created.text.slice(0, 600))
  const newId: string = created.data?.placed?.changes?.sections_added?.[0]?.id ?? ""
  check("and where it was placed, with the new section's id", /^why_stay-/.test(newId) && created.data.placed.sections.some((x: { id: string }) => x.id === newId), created.data?.placed)
  const file = files().find((f) => f.path === "sections/why_stay.storelib")
  check("the file is a draft", !!file && String(file.draft_content ?? file.content ?? "").includes("Why people stay") && (file.content ?? "") !== SECTION(), file && { content: String(file.content ?? "").length, draft: String(file.draft_content ?? "").length })
  check("the page's draft holds the new section, between the header and the footer", (page().draft_sections as { type: string }[]).map((x) => x.type).join() === "header,why_stay,faq,footer", (page().draft_sections as { type: string }[]).map((x) => x.type))
  check("the live page still has three sections", (page().sections as unknown[]).length === 3)
  const readBack = await call("storelib_read_file", { path: "sections/why_stay.storelib" })
  check("read_file heads the source with its origin, lines and updated_at", /^sections\/why_stay\.storelib \(yours, \d+ lines, updated_at \d{4}-/.test(readBack.text) && readBack.text.includes("<schema>"), readBack.text.slice(0, 120))
  const stamp = (readBack.text.match(/updated_at ([^)]+)\)/) ?? [])[1] ?? ""
  const patched = await call("storelib_patch_section", { path: "sections/why_stay.storelib", base_updated_at: stamp, edits: [{ find: "padding: 48px 20px;", replace: "padding: 72px 20px;" }] })
  check("patch_section changes the lines named and answers with the new updated_at", patched.data?.changed === true && patched.data.edits_applied === 1 && typeof patched.data.updated_at === "string", patched.text.slice(0, 500))
  check("  the draft file has the change", String(files().find((f) => f.path === "sections/why_stay.storelib")?.draft_content ?? "").includes("padding: 72px 20px;"))
  const samePatch = await call("storelib_patch_section", { path: "sections/why_stay.storelib", base_updated_at: patched.data?.updated_at, edits: [{ find: "padding: 72px 20px;", replace: "padding: 72px 20px;" }] })
  check("a patch that leaves the file as it was: changed false", samePatch.data?.changed === false && /Nothing changed/.test(samePatch.data.message), samePatch.text.slice(0, 300))
  const versions = db.rows("store_theme_file_versions").filter((v) => v.path === "sections/why_stay.storelib").length
  const sameEdit = await call("storelib_edit_section", { path: "sections/why_stay.storelib", base_updated_at: patched.data?.updated_at, source: String(files().find((f) => f.path === "sections/why_stay.storelib")?.draft_content ?? "") })
  check("the same source again: changed false, and no version kept for it", sameEdit.data?.changed === false && db.rows("store_theme_file_versions").filter((v) => v.path === "sections/why_stay.storelib").length === versions, sameEdit.text.slice(0, 300))
  const set = await call("storelib_update_settings", { page: "home", section_id: newId, settings: { heading: "Made in small batches", button_url: "/about" } })
  check("the new section takes settings by the ids its schema declares", set.data?.changed === true, set.text.slice(0, 400))
  const tests = await call("storelib_run_tests", { page: "home" })
  const drawn = (tests.data?.rendered ?? []).find((r: { section_id: string }) => r.section_id === newId)
  check("run_tests renders the page and reads back what a visitor would see", tests.data?.passed === true && /Made in small batches/.test(drawn?.reads ?? "") && drawn.links === 1, tests.text.slice(0, 900))
  check("  with every check named", ["compile", "wiring", "render", "page-types", "page-settings", "contrast", "limits"].every((c) => (tests.data?.ran ?? []).some((line: string) => line.startsWith(c))), tests.data?.ran)
  const fileTests = await call("storelib_run_tests", { path: "sections/why_stay.storelib", checks: ["compile", "wiring", "render"] })
  check("for a file: compile, wiring, and a render of it as added", fileTests.data?.passed === true && (fileTests.data.rendered ?? []).some((r: { reads: string }) => /Why people stay/.test(r.reads)), fileTests.text.slice(0, 600))
  const preview = await call("storelib_run_preview", { page: "home" })
  check("run_preview gives the builder link and the same render", /website-builder\/editor/.test(preview.data?.builder_url ?? "") && typeof preview.data.passed === "boolean" && Array.isArray(preview.data.rendered), preview.text.slice(0, 400))
  const made = await call("storelib_create_page", { title: "Size guide", sections: ["faq"] })
  check("create_page answers with the new page and its sections' ids", made.data?.changed === true && made.data.page === "size-guide" && made.data.sections.some((x: { type: string }) => x.type === "faq"), made.text.slice(0, 500))

  console.log("\nA bad input is answered with what to send instead")
  const typo = await call("storelib_read_page", { pagee: "home" })
  check("a misspelt argument names the right one", typo.isError && /"pagee" is not an argument here\. Did you mean "page"\?/.test(typo.text) && /takes: page, detail, offset, limit/.test(typo.text), typo.text)
  const badEnum = await call("storelib_read_data", { kind: "orders" })
  check("a value outside its set lists the set", badEnum.isError && /"kind" must be one of: products, collections, menus/.test(badEnum.text), badEnum.text)
  const missing = await call("storelib_read_data", {})
  check("a missing argument says what it is", missing.isError && /Missing "kind"/.test(missing.text), missing.text)
  const noPage = await call("storelib_read_page", { page: "hom" })
  check("an unknown page lists the pages, closest first", noPage.isError && /There is no page "hom"/.test(noPage.text) && /Close: home/.test(noPage.text) && /The pages are: home/.test(noPage.text), noPage.text)
  const noSection = await call("storelib_read_section", { page: "home", section_id: "faq-9" })
  check("an unknown section lists the page's sections", noSection.isError && /faq-1 \(faq\)/.test(noSection.text), noSection.text)
  const noSetting = await call("storelib_update_settings", { page: "home", section_id: "faq-1", settings: { headline: "x" } })
  check("a setting the section does not declare lists the ones it does", noSetting.isError && /headline/.test(noSetting.text) && /heading/.test(noSetting.text) && /Nothing was changed/.test(noSetting.text), noSetting.text.slice(0, 400))
  const noType = await call("storelib_edit_page", { page: "home", ops: [{ op: "add_section", section_type: "faqs" }] })
  check("an unknown section type names close ones and the catalogue", noType.isError && /Close names: [^.]*faq/.test(noType.text) && /storelib_list_section_types/.test(noType.text), noType.text)
  const noScope = await call("storelib_update_settings", { scope: "section", settings: { heading: "x" } })
  check("a section scope with no section says where the id comes from", noScope.isError && /needs section_id, from storelib_read_page/.test(noScope.text), noScope.text)
  const noBase = await call("storelib_edit_section", { path: "sections/why_stay.storelib", source: SECTION("Another heading") })
  check("a change without base_updated_at is told the value to send", noBase.isError && /Send base_updated_at "\d{4}-/.test(noBase.text) && /Nothing was saved/.test(noBase.text), noBase.text)
  const broken = await call("storelib_create_section", { path: "sections/broken_one.storelib", source: SECTION(undefined, "broken_one").replace("{{ settings.heading }}", "{{ settings.missing_one }}") })
  check("a file that does not compile is refused with the line, and nothing is saved", broken.isError && /did not compile, so nothing was saved/.test(broken.text) && /broken_one\.storelib:\d+/.test(broken.text) && !files().some((f) => f.path === "sections/broken_one.storelib"), broken.text.slice(0, 400))
  const typed = await call("storelib_create_section", { path: "sections/typed_link.storelib", source: SECTION(undefined, "typed_link").replace(`href="{{ settings.button_url | default: '#' | url }}"`, 'href="https://example.com/sale"') })
  check("a link typed into the markup is refused with its fix (a correctness check, kept)", typed.isError && /typed into the markup/.test(typed.text) && /url setting/.test(typed.text) && !files().some((f) => f.path === "sections/typed_link.storelib"), typed.text.slice(0, 400))
  const dup = await call("storelib_create_section", { path: "sections/why_stay.storelib", source: SECTION() })
  check("creating a file that exists points at the tools that change it", dup.isError && /already exists/.test(dup.text) && /storelib_patch_section/.test(dup.text), dup.text)
  const unknownTool = await call("storelib_read_sections", {})
  check("an unknown tool names the closest and lists the tools", unknownTool.protocolError && /Did you mean storelib_read_section/.test(unknownTool.text) && /The tools are: storelib_read_project/.test(unknownTool.text), unknownTool.text.slice(0, 300))
  const badTopic = checkArguments(TOOLS.find((t) => t.name === "storelib_reference")!, { topics: ["products"] })
  check("an unknown reference topic lists the topics", badTopic.ok === false && /must be one of: /.test(badTopic.error) && /store-binding/.test(badTopic.error))
  check("a number sent as text is read as the number", (checkArguments(PROJECT_TOOLS.find((t) => t.name === "storelib_read_page")!, { limit: "5" }) as unknown as { args: { limit: number } }).args.limit === 5)
  check("a name is matched to its nearest", nearest("testimonial", ["faq", "testimonials", "hero"])[0] === "testimonials")

  console.log("\nProtected files, other folders and scopes still refuse")
  const builtIn = await call("storelib_edit_section", { path: "sections/faq.storelib", source: SECTION() })
  check("a built-in section is not changed", builtIn.isError && /built-in sections/.test(builtIn.text) && !files().some((f) => f.path === "sections/faq.storelib"), builtIn.text.slice(0, 300))
  check("  nor patched", (await call("storelib_patch_section", { path: "sections/header.storelib", edits: [{ find: "a", replace: "b" }] })).isError && !files().some((f) => f.path === "sections/header.storelib"))
  for (const path of ["layout/theme.storelib", "templates/index.json", "config/secrets.json", "sections/../layout/theme.storelib", "/etc/passwd", "sections/Upper.storelib"]) {
    const r = await call("storelib_create_section", { path, source: SECTION() })
    check(`  ${path} is refused`, r.isError && !files().some((f) => f.path === path), r.text.slice(0, 160))
  }
  const oldName = await call("storelib_write_section", { path: "sections/hero.storelib", source: SECTION() })
  check("the old write name is held to the same list", oldName.isError && /built-in sections/.test(oldName.text))
  const filesBefore = files().length
  const draftBefore = JSON.stringify(page().draft_sections)
  const ro = async (name: string, args: Record<string, unknown>) => call(name, args, readOnly.token)
  check("a read only key reads", (await ro("storelib_read_page", { page: "home" })).data?.total_sections === 4)
  for (const [name, args] of [
    ["storelib_update_settings", { page: "home", section_id: "faq-1", settings: { heading: "No" } }],
    ["storelib_edit_page", { page: "home", ops: [{ op: "remove_section", section_id: "faq-1" }] }],
    ["storelib_create_page", { title: "Nope" }],
    ["storelib_create_section", { path: "sections/nope.storelib", source: SECTION() }],
    ["storelib_edit_section", { path: "sections/why_stay.storelib", source: SECTION("No") }],
    ["storelib_patch_section", { path: "sections/why_stay.storelib", edits: [{ find: "72px", replace: "8px" }] }],
    ["storelib_write_section", { path: "sections/nope.storelib", source: SECTION() }],
    ["storelib_update_styles", { settings: { radius: 1 } }],
    ["storelib_create_safe_patch", { ops: [{ op: "remove_section", section_id: "faq-1" }] }],
  ] as [string, Record<string, unknown>][]) {
    const r = await ro(name, args)
    check(`  and ${name} answers that it cannot change the site`, r.isError && /can read the site but not change it/.test(r.text), r.text.slice(0, 160))
  }
  check("  and nothing moved", files().length === filesBefore && JSON.stringify(page().draft_sections) === draftBefore)
  check("no tool publishes: the live halves are as they began", JSON.stringify(page().sections) === before && files().every((f) => (f.content ?? "") === "" || f.content !== f.draft_content) && db.rows("store_theme_installs").find((i) => i.id === INSTALL)?.status === "published")
  check("the other site was never touched", JSON.stringify(db.rows("store_theme_pages").find((p) => p.install_id === OTHER_INSTALL)?.draft_sections ?? null) === "null")
  const routeSrc = read("app/api/mcp/route.ts")
  check("the route still authenticates before it reads the body", routeSrc.indexOf("await authenticateAgent(request)") > 0 && routeSrc.indexOf("await authenticateAgent(request)") < routeSrc.indexOf("await readBodyCapped(request, MAX_BODY)"))
  check("and the rate limit and the key's scopes are where they were", /bucket: "agent"/.test(read("lib/agent-access/tokens.ts")) && /canWrite: scopesCanWrite\(row\.scopes\)/.test(read("lib/agent-access/tokens.ts")) && /const readOnly = who\.canWrite === false/.test(read("lib/agent-access/bind.ts")))

  console.log("\nNo design steering on this surface")
  const oldSkills = (await call("storelib_skills", { task: "redesign the whole site so it looks premium" })).text
  const everything = [
    instructions,
    overviewText(),
    ...listed.map((t) => t.description),
    ...referenceTopics().map((t) => t.text()),
    (await call("storelib_rules")).text,
    oldSkills,
    (await rpc("prompts/get", { name: "storelib-task", arguments: { task: "make a landing page" } }))?.result?.messages?.[0]?.content?.text ?? "",
    (await rpc("resources/read", { uri: "storelib://rules" }))?.result?.contents?.[0]?.text ?? "",
    agentsGuide({ siteName: "Astrid", branch: "main", root: "" }),
  ]
  const hit = everything.map((t) => t.match(STEERING)?.[0]).find(Boolean)
  check("no banned look, taste verdict or reference to copy anywhere a connected model reads", !hit, hit)
  check("the rules an outside agent reads have no design, copy style or redesign group", !/## UI and design|## Copy\n|## Small change or new direction/.test(agentRulesText()) && /## Real facts/.test(agentRulesText()))
  check("Storelib AI in the builder keeps its own (another worker's surface)", /UI AND DESIGN:/.test(builderAgentRules()) && /COPY:/.test(builderAgentRules()))
  check("the old skills tool answers with the reference, never a design brief", /replaced by storelib_reference/.test(oldSkills) && !/Skills for this task/.test(oldSkills))
  check("the docs' rules page has no list of banned looks or words", !STEERING.test(pageText("rules")) && !/Never write `unlock`/.test(pageText("rules")))
  /* Look advice from the shared checkers is not shown; what breaks a page still is. */
  const plain = SECTION().replace("background: var(--scheme-background); color: var(--scheme-text);", "background: #123456; color: #fefefe; font-family: Georgia, serif;")
  const noted = checkSectionFile("sections/why_stay.storelib", plain)
  check("a fixed colour or a named font draws no note", noted.every((r) => r.ok) && !noted.some((r) => r.warnings.some((w) => /fixed colour|names a font|That is allowed|colour scheme/.test(w))), noted.flatMap((r) => r.warnings))
  const fixedId = checkSectionFile("sections/why_stay.storelib", SECTION().replace('<h2 class="why__title">', '<h2 id="title" class="why__title">'))
  check("a fixed id (two copies on one page would share it) still fails", fixedId.some((r) => r.check === "wiring" && !r.ok), fixedId)

  console.log("\nThe catalogue and the shared knowledge")
  const schemas = schemaMapFor()
  const all = listSectionTypes(schemas, { limit: 60 })
  check("the catalogue is the schema map the page tools check against", all.total === Object.keys(schemas).length)
  check("a type that is not there names close ones", (describeSectionType(schemas, "testimonial") as { error?: string }).error?.includes("Close names") === true)
  /* JOIN POINT with worker g3: sharedKnowledge() reads storelibKnowledge from lib/storelib-ai/knowledge.ts when it is exported. */
  const shared = sharedKnowledge()
  check("the shared platform knowledge is a reference topic when it is there, and nothing breaks when it is not", shared === "" ? !referenceTopics().some((t) => t.id === "platform") : referenceTopics()[0].id === "platform")

  console.log("\nThe docs match the tools")
  const ai = read("content/developers/ai.md")
  check("every listed tool is in the developer docs", names.every((n) => ai.includes(`\`${n}\``)), names.filter((n) => !ai.includes(`\`${n}\``)))
  check("and the generated docs are the markdown", pageText("ai").includes("storelib_read_data") && pageText("ai").includes("storelib_reference"))

  net.uninstall()
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) { console.log(`\nFailed:\n${failures.map((f) => `  - ${f}`).join("\n")}`); process.exit(1) }
  process.exit(0)
}

void main()
