/**
 * ROUND 84: A BUILT SITE IS WHOLE, AND EVERYTHING ON IT WORKS
 * ===========================================================
 * The owner: "Make sure it understands Storelib and creates a site with all
 * its pages, all the sections necessary, the design settings, schema and
 * blocks, the searches and drawers and functionality and themes."
 *
 * What this proves, with a scripted model (no real model is called):
 *
 *   1. what a site needs is derived from the store's real data, for a store
 *      that sells physical, digital and course products, a store with only a
 *      membership, and an empty store; and the model is told before it plans
 *   2. a build that skips each needed thing is refused at finish with an error
 *      that names the tool call, and passes once it is done (three stores)
 *   3. a need left out on purpose is accepted with a reason and said to the
 *      creator; a made up need is refused with the real ones
 *   4. the drawn page is checked for behaviour: add to cart, the bag, a search
 *      form, a panel's parts, links in the drawn header
 *   5. the new tools: set_menu, set_seo, set_section_blocks, items inside
 *      items, theme fonts and choices held to the real lists
 *   6. a template site: its theme and pages cannot stay as installed
 *   7. nothing about taste came back (round 83's assertions), and the sizes
 */
import { AGENT_SYSTEM, briefMessage, storeDataBrief } from "@/lib/ai-builder/agent/prompts"
import { PAGE_TEMPLATES, PLATFORM_PAGES, SITE_PARTS, storelibKnowledge, storelibKnowledgeSearch } from "@/lib/storelib-ai/knowledge"
import { forSiteBuilder } from "@/lib/ai-builder/agent/knowledge"
import { TOOL_LIST, TOOL_SPECS } from "@/lib/ai-builder/agent/tool-specs"
import { errorsOf } from "@/lib/ai-builder/agent/validate"
import { runAgentSlice } from "@/lib/ai-builder/agent/loop"
import { memoryStore } from "@/lib/ai-builder/agent/memory-store"
import { completenessIssues } from "@/lib/ai-builder/agent/site-plan"
import { needsBrief, siteNeeds, startState, storeFacts, wiringIssues } from "@/lib/ai-builder/agent/site-whole"
import JSZip from "jszip"
import { readFileSync } from "node:fs"
import { composeTemplateZip } from "@/lib/themes/template-packages"
import { convertShopifyTheme } from "@/lib/storelib-theme/shopify/convert"
import { blockPaths, fontHandleProblem, locateBlock, nearestFontHandles, themeWrite } from "@/lib/ai-builder/agent/tools-impl"
import { themeFunctionLines, themeSettingsSchema, THEME_SETTINGS_SCHEMA_PATH } from "@/lib/ai-builder/agent/materia"
import { brandOf, localizationFacts, runtimeCapabilities } from "@/lib/ai-builder/capabilities"
import { resumeTurns } from "@/lib/ai-builder/agent/compact"
import type { AgentDeps, AgentJobInput } from "@/lib/ai-builder/agent/ports"
import type { LoopCheckpoint } from "@/lib/ai-builder/agent/state"
import { DEFAULT_JOB_BUDGET } from "@/lib/ai-builder/types"
import type { RuntimeCapabilities } from "@/lib/ai-builder/runtime-contract"
import type { SectionInstance } from "@/lib/website-builder/types"
import { CAPS as BASE_CAPS, FOOTER, HEADER as HEADER_WITH_BAG, HERO, PROGRAMS, PROGRAM_BLOCKS, scripted, type Step } from "./ai-builder-agent-fixtures"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${typeof detail === "string" ? detail.slice(0, 2400) : JSON.stringify(detail).slice(0, 2400)}`}`)
  }
}

/* ── three stores ─────────────────────────────────────────────────────── */

const product = (id: string, title: string, kind: string, slug: string, price = "£20") => ({ id, title, kind, price, url: `/products/${slug}`, checkout_url: `/checkout/${id}`, available: true, variants: [] })
const EMPTY: RuntimeCapabilities = { ...BASE_CAPS, store: { name: "Iron & Chalk", currency: "GBP", brandImage: null, tagline: null }, products: [], features: [] }
const MIXED: RuntimeCapabilities = {
  ...EMPTY,
  /* Twelve products: search is a need from twelve things to find (round 31's measure, kept in the merge). */
  products: [product("prod_bag", "Chalk bag", "physical", "chalk-bag"), product("prod_pdf", "Mobility guide", "digital", "mobility-guide", "£9"), product("prod_course", "Barbell basics", "course", "barbell-basics", "£60"), ...Array.from({ length: 9 }, (_, i) => product(`prod_plan_${i + 1}`, `Training plan ${i + 1}`, "digital", `training-plan-${i + 1}`, "£12"))],
  collections: [{ id: "col_kit", title: "Kit", url: "/collections/kit", products_count: 1 }],
  features: ["shop", "courses"],
  localization: { defaultLanguage: "en", languages: ["en", "ro"], currencies: ["GBP", "EUR"], markets: ["United Kingdom", "Europe"] },
  brand: { name: "Iron & Chalk", logo: "https://files.storelib.com/creator-a/logo.png", favicon: null, colors: { primary_color: "#c2410c" } },
}
const MEMBERS: RuntimeCapabilities = { ...EMPTY, products: [product("prod_club", "The lifting club", "membership", "the-lifting-club", "£15/month")], features: ["shop", "memberships"] }

/* ── components ───────────────────────────────────────────────────────── */

/* The fixture header with the working parts a store that sells needs: the bag, search, the account. */
/* The shared header carries a cart button (round 31). These builds start from one that has none, to see it asked for. */
const HEADER = HEADER_WITH_BAG.replace(/\n\s*<button class="ch__menu ch__cart"[^\n]*<\/button>/, "").replace('\n    { "type": "text", "id": "cart_label", "label": "Cart button", "default": "Cart" },', "").replace("\n.ch__cart { display: inline-block; }", "")
const HEADER_FULL = HEADER.replace(
  '<button class="ch__menu" type="button" data-storelib-menu="{{ settings.menu.handle }}">{{ settings.menu_label }}</button>',
  '<button class="ch__menu" type="button" data-storelib-menu="{{ settings.menu.handle }}">{{ settings.menu_label }}</button>\n  <button class="ch__tool" type="button" data-storelib-search aria-label="{{ settings.search_label }}"><span data-storelib-icon="search" aria-hidden="true"></span></button>\n  <a class="ch__tool" href="{{ routes.account_url | url }}">{{ settings.account_label }}</a>\n  <button class="ch__tool" type="button" data-storelib-cart aria-label="{{ settings.cart_label }}"><span data-storelib-icon="bag" aria-hidden="true"></span><span data-storelib-cart-count></span></button>',
).replace('{ "type": "text", "id": "menu_label", "label": "Menu button", "default": "Menu" },', '{ "type": "text", "id": "menu_label", "label": "Menu button", "default": "Menu" },\n    { "type": "text", "id": "search_label", "label": "Search button", "default": "Search" },\n    { "type": "text", "id": "account_label", "label": "Account link", "default": "Account" },\n    { "type": "text", "id": "cart_label", "label": "Cart button", "default": "Cart" },')
/* A header that draws the menu's links and gives a phone no way to open them. */
const HEADER_NO_PHONE = HEADER.replace(/\n\s*<button class="ch__menu"[^\n]*<\/button>/, "").replace('\n    { "type": "text", "id": "menu_label", "label": "Menu button", "default": "Menu" },', "")
const HERO_HOME = HERO.replace('"default": "/programs"', '"default": "/"')
const HEADER_PATH = "sections/ai_coach_header.storelib"
const HERO_PATH = "sections/ai_coach_hero.storelib"
const FOOTER_PATH = "sections/ai_coach_footer.storelib"
const LIST_PATH = "sections/ai_program_list.storelib"

const T0 = Date.UTC(2026, 11, 6, 9, 0, 0)
function jobOf(over: Partial<AgentJobInput> = {}): AgentJobInput {
  return { jobId: "84848484-1111-2222-3333-444444444444", creatorId: "creator-a", installId: "install-a", prompt: "A website for my strength coaching and the kit I sell.", mode: "blank", options: { generation: "blank" }, budget: DEFAULT_JOB_BUDGET, startedAt: T0, spentUsd: 0, lastEventSeq: 0, ...over }
}
function depsOf(store: ReturnType<typeof memoryStore>, caps: RuntimeCapabilities, steps: Step[], extra: Partial<AgentDeps> = {}) {
  const model = scripted(steps, { id: "scripted" })
  let t = T0
  const deps: AgentDeps = { store, models: { plan: { provider: model, model: "plan-model", effort: "medium" }, loop: { provider: model, model: "loop-model" }, small: { provider: model, model: "small-model" }, ownKey: false }, capabilities: async () => caps, now: () => (t += 1_000), ...extra }
  return { deps, model }
}
function answers(model: ReturnType<typeof scripted>, live: { role: string }[] = []): Map<string, string> {
  const out = new Map<string, string>()
  const read = (turns: readonly unknown[]) => {
    for (const t of turns as { role: string; results?: { id: string; output: string }[] }[]) if (t.role === "tool") for (const r of t.results ?? []) out.set(r.id, r.output)
  }
  for (const q of model.requests) read(q.turns)
  read(live)
  return out
}
const firstTurn = (model: ReturnType<typeof scripted>): string => String((model.requests[0]?.turns[0] as { content?: string } | undefined)?.content ?? "")
const homeOf = (store: ReturnType<typeof memoryStore>) => (store.project.pages.home ?? []) as unknown as SectionInstance[]
const idOf = (store: ReturnType<typeof memoryStore>, type: string) => homeOf(store).find((s) => s.type === type)?.id ?? "none"

const sec = (id: string, type: string, over: Partial<SectionInstance> = {}): SectionInstance => ({ id, type, name: type, settings: {}, blocks: [], ...over })
const codes = (issues: { severity: string; code: string }[]) => errorsOf(issues as never).map((i) => i.code)

/* The first steps of every blank build here: the plan, the frame and a home page. */
const frame = (header: string, plan: unknown[], home: Record<string, unknown>[] = []): Step[] => [
  { calls: [["report_progress", { phase: "plan", label: "Plan", pages: plan, tasks: [] }]] },
  { calls: [["write_file", { path: HEADER_PATH, content: header }], ["write_file", { path: HERO_PATH, content: HERO_HOME }], ["write_file", { path: FOOTER_PATH, content: FOOTER }], ["write_file", { path: LIST_PATH, content: PROGRAMS }]] },
  { calls: [["set_page_sections", { page: "home", sections: [{ type: "ai_coach_header", group: "header" }, { type: "ai_coach_hero", settings: { cta_url: "/" } }, ...home, { type: "ai_coach_footer", group: "footer", settings: { contact_url: "/" } }] }]] },
]
const HOME_PLAN = [{ key: "home", sections: ["Opening"] }]

async function main() {
  /* ── 0. round 31's four new templates, held to the template checks ──── */
  console.log("\n0. the four templates added in round 31 pass the template checks the way a build on them is held to")
  for (const id of ["takeone", "plainwork", "vslhigh", "linkbio"]) {
    const converted = await convertShopifyTheme(await JSZip.loadAsync(await composeTemplateZip(`materia/${id}`)), { fallbackName: "AI website" })
    if (converted.ok === false) throw new Error(`the ${id} template did not convert`)
    const sources = Object.fromEntries(Object.entries(converted.theme.files).filter(([path]) => path.endsWith(".storelib"))) as Record<string, string>
    const pages = converted.theme.pages.map((x) => ({ key: x.page_key, sections: x.sections as unknown as SectionInstance[] }))
    const menus = JSON.parse(readFileSync(`theme-packages/materia/templates/${id}/menus.json`, "utf8"))
    const settings = { shopify: { type_header_font: "inter_n4", colors_accent: "#111111" } }
    const start = startState(pages as never, settings)
    const at = (pg: typeof pages, st: Record<string, unknown>) => codes(completenessIssues({ pages: pg as never, sources, settings: st, caps: EMPTY, mode: "theme", plan: null, materia: true, menus, start }))
    const asInstalled = at(pages, settings)
    const own = pages.filter((x) => x.key === "home" || (!["product", "collection", "products", "search", "cart", "404", "blog", "article", "contact", "password", "page", "list-collections", "collections"].includes(x.key) && x.sections.length > 0)).map((x) => x.key)
    check(`${id}: as installed, every page it ships is linked from its own menus (no site.unreachable)`, !asInstalled.includes("site.unreachable"), { own, keys: pages.map((x) => `${x.key}:${x.sections.length}`), said: errorsOf(completenessIssues({ pages: pages as never, sources, settings, caps: EMPTY, mode: "theme", plan: null, materia: true, menus, start }) as never).map((i) => i.message.slice(0, 160)) })
    check(`${id}:   the theme's own page and blog templates are not taken for pages to rewrite, title and link`, !/\b(?:blog|page)\b[,.]/.test(errorsOf(completenessIssues({ pages: pages as never, sources, settings, caps: EMPTY, mode: "theme", plan: null, materia: true, menus, start }) as never).filter((i) => /page_untouched|seo_missing|unreachable/.test(i.code)).map((i) => i.message.split(". ")[0]).join(" | ")))
    check(`${id}:   and a build that changed nothing is refused: pages untouched, theme settings untouched, no search titles`, ["site.page_untouched", "site.need_theme", "site.seo_missing"].every((c) => asInstalled.includes(c)), asInstalled)
    const touched = pages.map((x) => ({ ...x, sections: x.sections.map((sx, i) => (i === x.sections.findIndex((y) => !y.group) ? { ...sx, settings: { ...sx.settings, r84_changed: "Written for this business" } } : sx)) }))
    const seo = Object.fromEntries(own.filter((k) => k !== "home").map((k) => [k, { title: `${k} at Iron & Chalk`, description: `What ${k} holds for a visitor to Iron & Chalk.` }]))
    const done = at(touched, { shopify: { ...settings.shopify, colors_accent: "#c2410c" }, seo_title: "Iron & Chalk", seo_description: "Strength coaching in small groups.", page_seo: seo })
    check(`${id}:   rewritten, with the theme set and set_seo done for home and its pages, none of the four is left`, !["site.page_untouched", "site.need_theme", "site.seo_missing", "site.unreachable"].some((c) => done.includes(c)), done)
  }

  /* ── 1. what a site needs, from the store's data ───────────────────── */
  console.log("\n1. what this store's site needs is derived from its data")
  const blank = { mode: "blank" as const, materia: false, pageKeys: ["home"] }
  const mixedNeeds = siteNeeds(MIXED, blank).map((n) => n.id)
  check("a store with physical, digital and course products: each kind must be buyable, and the header needs the bag, search, the account and a phone menu", ["sell:physical", "sell:digital", "sell:course", "cart", "search", "account", "mobile-menu"].every((id) => mixedNeeds.includes(id)), mixedNeeds)
  const memberNeeds = siteNeeds(MEMBERS, blank).map((n) => n.id)
  check("a store with only a membership: the membership, the bag, the account; no search for one product", memberNeeds.includes("sell:membership") && memberNeeds.includes("cart") && memberNeeds.includes("account") && !memberNeeds.includes("search"), memberNeeds)
  check("  and its need says the shop's list does not show a membership", /does not show this kind/.test(siteNeeds(MEMBERS, blank).find((n) => n.id === "sell:membership")?.why ?? ""))
  const emptyNeeds = siteNeeds(EMPTY, blank).map((n) => n.id)
  check("an empty store: nothing to sell, so only what every blank site needs", emptyNeeds.join() === "mobile-menu" && storeFacts(EMPTY).empty, emptyNeeds)
  check("a store with bookings, a community and posts needs each reachable", ["book", "community", "blog"].every((id) => siteNeeds({ ...EMPTY, forms: [{ id: "f1", title: "Book a call", kind: "booking", booking: true, url: "/request/forms/f1" }], communities: [{ id: "c1", name: "The club", url: "/community/the-club" }], blog: { posts: 4 } }, blank).some((n) => n.id === id)))
  check("a template site needs its theme settings set, and none of the blank site's header parts (the theme draws them)", siteNeeds(MIXED, { mode: "theme", materia: true }).map((n) => n.id).join() === "sell:physical,sell:digital,sell:course,theme")

  const mixedBrief = needsBrief(MIXED, blank)
  check("the brief lists the needs by id with the fact behind each", /\[sell:course\]/.test(mixedBrief) && /1 published course product/.test(mixedBrief) && /\[cart\]/.test(mixedBrief) && /sells 1 physical, 10 digital, 1 course/.test(mixedBrief), mixedBrief)
  check("  and says how the templates enter the plan", /product \(every product's page\)/.test(mixedBrief) && /"reason"/.test(mixedBrief))
  const emptyBrief = needsBrief(EMPTY, blank)
  check("an empty store's brief says how to build a site that works once products exist, without inventing any", /THE STORE IS EMPTY/.test(emptyBrief) && /never type a product, a price or a review/.test(emptyBrief) && /\{% for block in products %\}/.test(emptyBrief), emptyBrief)
  const data = storeDataBrief(MIXED)
  check("the store's data says the kinds with counts, the languages, the markets and the brand", /12 published: 1 physical, 10 digital, 1 course/.test(data) && /2 languages \(en, ro/.test(data) && /prices in GBP, EUR/.test(data) && /logo https:\/\/files\.storelib\.com\/creator-a\/logo\.png/.test(data) && /primary #c2410c/.test(data), data)
  check("  a one language, one currency store is told no switch is needed", /No language or currency switch is needed/.test(storeDataBrief({ ...EMPTY, localization: { defaultLanguage: "en", languages: ["en"], currencies: ["GBP"], markets: [] } })))
  check("capabilities read the saved languages and markets as facts", JSON.stringify(localizationFacts({ default_language: "en", languages: [{ code: "ro", published: true }, { code: "de", published: false }], markets: [{ name: "Europe", currency: "EUR", active: true }, { name: "Old", currency: "USD", active: false }] }, "GBP")) === JSON.stringify({ defaultLanguage: "en", languages: ["en", "ro"], currencies: ["GBP", "EUR"], markets: ["Europe"] }))
  check("  and the site's identity from its settings (a Storelib theme's or a template theme's)", brandOf({ logo_url: "https://x.example/l.png", primary_color: "#112233" }).logo === "https://x.example/l.png" && brandOf({ shopify: { logo: "/files/l.png", favicon: "/files/f.png" } }).favicon === "/files/f.png" && brandOf({}).logo === null)
  const built = runtimeCapabilities({ store: EMPTY.store, products: [], collections: null, communities: [], forms: {}, pages: [], menus: null, blogPosts: 0, reviews: null, username: null, mainDomain: "storelib.com", social: [], localization: MIXED.localization, brand: MIXED.brand })
  check("  both reach list_capabilities", built.localization?.languages.length === 2 && built.brand?.logo === MIXED.brand?.logo)

  /* ── 2a. physical + digital + course, from nothing ─────────────────── */
  console.log("\n2a. a store that sells physical, digital and course products (blank site)")
  {
    const store = memoryStore({ pages: { home: [] } })
    const { deps, model } = depsOf(store, MIXED, [
      ...frame(HEADER, HOME_PLAN),
      /* 4: finish with none of it done. */
      { calls: [["finish", { summary: "Done." }]] },
      /* 5: the header gets its parts; the shop is linked; search text; the templates decided. */
      { calls: [["write_file", { path: HEADER_PATH, content: HEADER_FULL }], ["set_menu", { handle: "main-menu", links: [{ title: "Shop", url: "/products" }] }], ["set_seo", { page: "home", title: "Iron & Chalk: strength coaching and kit", description: "Small group strength coaching, a barbell course and the kit to train with." }], ["report_progress", { phase: "plan", label: "Plan", pages: [...HOME_PLAN, { key: "product", sections: [], reason: "Keeps the platform's product layout for now." }, { key: "products", sections: [], reason: "Keeps the platform's shop layout for now." }, { key: "search", sections: [], reason: "Keeps the platform's results layout for now." }] }], /* home shows the products (round 31's site.home_products, kept in the merge) */ ["set_page_sections", { page: "home", sections: [{ type: "ai_coach_header", group: "header" }, { type: "ai_coach_hero", settings: { cta_url: "/" } }, { type: "ai_program_list", blocks: PROGRAM_BLOCKS }, { type: "ai_coach_footer", group: "footer", settings: { contact_url: "/" } }] }]] },
      { calls: [["finish", { summary: "Done." }]] },
    ])
    const r = await runAgentSlice(jobOf(), null, deps, { deadline: T0 + 20 * 60_000, maxIterations: 6 })
    const a = answers(model, r.live)
    const first = firstTurn(model)
    check("before it plans, the model is told what this store's site needs", first.includes("WHAT THIS STORE'S SITE NEEDS TO BE WHOLE") && first.includes("[sell:course]") && first.indexOf("WHAT THIS STORE'S SITE NEEDS") < first.indexOf("THE SITE NOW"), first.slice(0, 1500))
    const refused = a.get("call_4_0") ?? ""
    for (const [code, words] of [["site.need_sell_physical", "bind_data"], ["site.need_sell_digital", "prod_pdf"], ["site.need_sell_course", "prod_course"], ["site.need_cart", "data-storelib-cart"], ["site.need_search", "data-storelib-search"], ["site.need_account", "routes.account_url"], ["site.template_undecided", '"reason"'], ["site.seo_missing", "set_seo"]] as const) {
      check(`finish is refused: ${code}, with what to do (${words})`, refused.includes(`(${code})`) && refused.includes(words), refused.slice(0, 3000))
    }
    check("  every refusal offers the honest way out (skip with a reason)", refused.includes('skip') && refused.includes('\\"need\\": \\"search\\"'))
    check("set_menu, set_seo and the plan are accepted", ["call_5_0", "call_5_1", "call_5_2", "call_5_3"].every((id) => /"ok":true/.test(a.get(id) ?? "")), [a.get("call_5_0"), a.get("call_5_1"), a.get("call_5_2"), a.get("call_5_3")])
    check("once each is done, the same site finishes complete", r.status === "complete", a.get("call_6_0") ?? r.summary)
    check("  the search text is where the live page reads it", store.project.settings.seo_title === "Iron & Chalk: strength coaching and kit" && typeof store.project.settings.seo_description === "string")
  }

  /* ── 2b. only a membership ─────────────────────────────────────────── */
  console.log("\n2b. a store with only a membership (blank site)")
  {
    const store = memoryStore({ pages: { home: [] } })
    const planned = [{ key: "home", sections: ["Opening", "What the club is"] }, { key: "product", sections: [], reason: "Keeps the platform's product layout." }, { key: "products", sections: [], reason: "Keeps the platform's shop layout." }]
    const { deps, model } = depsOf(store, MEMBERS, [
      ...frame(HEADER_FULL, planned, [{ type: "ai_program_list", blocks: PROGRAM_BLOCKS }]),
      /* 4: the shop is linked, which does not sell a membership. */
      { calls: [["set_menu", { handle: "main-menu", links: [{ title: "Shop", url: "/products" }] }], ["set_seo", { page: "home", title: "The lifting club", description: "A monthly strength club with a written plan." }], ["finish", { summary: "Done." }]] },
      /* 5: an invented id, then the real one. */
      () => ({ calls: [["bind_data", { page: "home", sectionId: idOf(store, "ai_program_list"), prop: "product", kind: "product", ids: ["prod_gold"] }], ["bind_data", { page: "home", sectionId: idOf(store, "ai_program_list"), prop: "product", kind: "product", ids: ["prod_club"] }]] }),
      { calls: [["finish", { summary: "Done." }]] },
    ])
    const r = await runAgentSlice(jobOf({ prompt: "A site for my lifting club membership." }), null, deps, { deadline: T0 + 20 * 60_000, maxIterations: 6 })
    const a = answers(model, r.live)
    const refused = a.get("call_4_2") ?? ""
    check("a link to the shop does not sell a membership: finish is refused", refused.includes("(site.need_sell_membership)") && /does not show this kind/.test(refused) && refused.includes("prod_club"), refused.slice(0, 2000))
    check("  and nothing else is asked of it", !/site\.need_(cart|account|search|mobile)/.test(refused) && !/site\.template_undecided/.test(refused), refused.slice(0, 2000))
    check("an invented product id is refused with the real one", /binding\.unknown_id/.test(a.get("call_5_0") ?? "") && /prod_club/.test(a.get("call_5_0") ?? ""), a.get("call_5_0"))
    check("bound to the real membership, the site finishes complete", /"ok":true/.test(a.get("call_5_1") ?? "") && r.status === "complete", a.get("call_6_0") ?? r.summary)
  }

  /* ── 2c. an empty store ────────────────────────────────────────────── */
  console.log("\n2c. an empty store (blank site)")
  {
    const store = memoryStore({ pages: { home: [] } })
    const { deps, model } = depsOf(store, EMPTY, [
      ...frame(HEADER_NO_PHONE, [{ key: "home", sections: ["Opening", "What the coaching is", "How to reach me"] }]),
      { calls: [["add_page", { key: "about", title: "About" }], ["finish", { summary: "Done." }]] },
      /* 5: a phone menu; the page filled; search text; the plan as built. */
      () => ({ calls: [["write_file", { path: HEADER_PATH, content: HEADER }], ["set_page_sections", { page: "about", sections: [{ type: "ai_coach_hero", settings: { heading: "Who coaches you", cta_url: "/" } }] }], ["set_seo", { page: "home", title: "Iron & Chalk strength coaching", description: "Small group strength coaching with a written plan." }], ["set_seo", { page: "about", title: "About Iron & Chalk", description: "Who coaches you and how the groups run." }], ["report_progress", { phase: "plan", label: "Plan", pages: [{ key: "home", sections: ["Opening"] }, { key: "about", sections: ["Who coaches you"] }] }]] }),
      { calls: [["finish", { summary: "Done." }]] },
    ])
    const r = await runAgentSlice(jobOf({ prompt: "A site for my strength coaching. I have no products yet." }), null, deps, { deadline: T0 + 20 * 60_000, maxIterations: 6 })
    const a = answers(model, r.live)
    const first = firstTurn(model)
    check("the brief says the store is empty and how to build for the day it is not", first.includes("THE STORE IS EMPTY") && first.includes("PRODUCTS: none published"), first.slice(0, 1200))
    const refused = a.get("call_4_1") ?? ""
    check("finish is refused: the header draws a menu a phone cannot open", refused.includes("(site.need_mobile_menu)") && refused.includes("data-storelib-menu"), refused.slice(0, 2400))
    check("  the plan promised three sections on home and it holds one", refused.includes("(site.plan_sections_short)") && /holds 1/.test(refused), refused.slice(0, 2400))
    check("  home and the added page have no search text", refused.includes("(site.seo_missing)") && /home/.test(refused))
    check("  the page with nothing on it is named", /page\.empty/.test(refused) && /about/.test(refused))
    check("  nothing is asked that needs a product: no bag, no search, no templates", !/site\.need_(cart|search|account|sell)/.test(refused) && !/template_undecided/.test(refused), refused.slice(0, 2400))
    check("once done, the empty store's site finishes complete, with no product typed anywhere", r.status === "complete" && !/£|\$\d/.test(JSON.stringify(store.project.pages)), a.get("call_6_0") ?? r.summary)
  }

  /* ── 3. left out on purpose ────────────────────────────────────────── */
  console.log("\n3. a need left out on purpose, with a reason")
  {
    const store = memoryStore({ pages: { home: [] } })
    const planned = [...HOME_PLAN, { key: "product", sections: [], reason: "Keeps the platform's product layout." }, { key: "products", sections: [], reason: "Keeps the platform's shop layout." }]
    const { deps, model } = depsOf(store, MIXED, [
      ...frame(HEADER_FULL.replace(/\n\s*<button class="ch__tool" type="button" data-storelib-search[^\n]*<\/button>/, "").replace('\n    { "type": "text", "id": "search_label", "label": "Search button", "default": "Search" },', ""), planned, [{ type: "ai_program_list", blocks: PROGRAM_BLOCKS }]),
      { calls: [["set_menu", { handle: "main-menu", links: [{ title: "Shop", url: "/products" }] }], ["set_seo", { page: "home", title: "Iron & Chalk", description: "Strength coaching and the kit to train with." }], ["report_progress", { phase: "build", label: "Deciding", skip: [{ need: "quick-view", reason: "Not something this site has." }] }], ["report_progress", { phase: "build", label: "Deciding", skip: [{ need: "search", reason: "no" }] }], ["report_progress", { phase: "build", label: "Deciding", skip: [{ need: "search", reason: "Three products, all linked from the shop page." }] }]] },
      { calls: [["finish", { summary: "Done." }]] },
    ])
    const r = await runAgentSlice(jobOf(), null, deps, { deadline: T0 + 20 * 60_000, maxIterations: 5 })
    const a = answers(model, r.live)
    check("a need this site does not have is refused, with the real ones by id", /plan\.skip_invalid/.test(a.get("call_4_2") ?? "") && /sell:course/.test(a.get("call_4_2") ?? "") && /search \(/.test(a.get("call_4_2") ?? ""), a.get("call_4_2"))
    check("a reason that is not a sentence is refused", /needs a reason/.test(a.get("call_4_3") ?? ""), a.get("call_4_3"))
    check("a real need with a reason is kept", /"ok":true/.test(a.get("call_4_4") ?? "") && r.checkpoint.leftOut?.[0]?.need === "search", a.get("call_4_4"))
    check("the site finishes without search, and the creator is told what was left out and why", r.status === "complete" && /Left out on purpose: search \(Three products/.test(r.summary ?? ""), r.summary ?? a.get("call_5_0"))
    check("a resumed job is told what it left out", /LEFT OUT ON PURPOSE/.test(String(resumeTurns({ ...(r.checkpoint as LoopCheckpoint), final: undefined })[0] && (resumeTurns(r.checkpoint as LoopCheckpoint)[0] as { content: string }).content)))
  }

  /* ── 4. the templates and the drawn page ───────────────────────────── */
  console.log("\n4. templates do their job, and the drawn page is wired")
  {
    const tpl = (body: string) => `<template>\n${body}\n</template>\n<schema>{ "schema_version": 1, "name": "x", "settings": [] }</schema>`
    const sources = {
      [HEADER_PATH]: HEADER_FULL,
      [FOOTER_PATH]: FOOTER,
      "sections/ai_product_words.storelib": tpl("<section><h2>Why train with us</h2></section>"),
      "sections/ai_product_main.storelib": tpl("<section><h1>{{ product.title }}</h1><p>{{ product.price }}</p></section>"),
      "sections/ai_product_buy.storelib": tpl('<section><h1>{{ product.title }}</h1><button type="button" data-storelib-add-to-cart="{{ product.id }}">Add</button></section>'),
      "sections/ai_shop_words.storelib": tpl("<section><h1>The shop</h1></section>"),
      "sections/ai_shop_grid.storelib": tpl("<section>{% for block in products %}<a href=\"{{ block.settings.url | url }}\">{{ block.settings.title }}</a>{% endfor %}</section>"),
    }
    const home = [sec("hd", "ai_coach_header", { group: "header", settings: { menu: "main-menu" } }), sec("ft", "ai_coach_footer", { group: "footer", settings: { contact_url: "/" } })]
    const settings = { menus: { "main-menu": { title: "Main menu", links: [{ title: "Shop", url: "/products" }] } }, seo_title: "Iron & Chalk", seo_description: "Coaching and kit." }
    const site = (pages: { key: string; sections: SectionInstance[] }[], plan = [{ key: "home", sections: [] as string[] }, { key: "search", sections: [] as string[], reason: "Keeps the platform's layout." }]) => codes(completenessIssues({ pages: [{ key: "home", sections: [...home, sec("h1", "ai_shop_words")] }, ...pages], sources, settings, caps: MIXED, mode: "blank", plan: { pages: [...plan, ...pages.map((p) => ({ key: p.key, sections: [] as string[], reason: "Designed on the page itself." }))] } }))
    check("a product template whose sections never read the product is refused", site([{ key: "product", sections: [sec("p1", "ai_product_words")] }, { key: "products", sections: [sec("s1", "ai_shop_grid")] }]).includes("site.product_template_no_product"))
    check("a product template that draws the product with no way to buy is refused", site([{ key: "product", sections: [sec("p1", "ai_product_main")] }, { key: "products", sections: [sec("s1", "ai_shop_grid")] }]).includes("site.product_no_buy"))
    check("a list template that lists no products is refused", site([{ key: "product", sections: [sec("p1", "ai_product_buy")] }, { key: "products", sections: [sec("s1", "ai_shop_words")] }]).includes("site.list_no_products"))
    const good = site([{ key: "product", sections: [sec("p1", "ai_product_buy")] }, { key: "products", sections: [sec("s1", "ai_shop_grid")] }])
    check("a product template with add to cart and a shop that loops the products pass", good.length === 0, good)
    check("with no template in the plan at all, the plan is asked to decide each", codes(completenessIssues({ pages: [{ key: "home", sections: [...home, sec("h1", "ai_shop_words")] }], sources, settings, caps: MIXED, mode: "blank", plan: { pages: [{ key: "home", sections: [] }] } })).includes("site.template_undecided"))
    check("a policy page the site has must be linked from the frame when the store sells", codes(completenessIssues({ pages: [{ key: "home", sections: [...home, sec("h1", "ai_shop_words")] }, { key: "refund-policy", sections: [sec("r1", "ai_shop_words")] }], sources, settings, caps: MIXED, mode: "blank", plan: null })).includes("site.need_policies"))

    const broken = (href: string) => (["/", "/products", "/cart", "/search", "/account"].includes(href.split("?")[0]) ? null : href)
    const wire = (page: string, html: string, over: Partial<Parameters<typeof wiringIssues>[0]> = {}) => wiringIssues({ page, html, caps: MIXED, materia: false, mode: "blank", broken, ...over }).map((i) => i.code)
    check("a drawn product page with no add to cart, buy form or Buy now link is refused", wire("product", "<section><h1>Chalk bag</h1><p>£20</p></section>").includes("wiring.add_to_cart"))
    check("  an add to cart button that drew no product id is refused", wire("product", '<button data-storelib-add-to-cart="">Add</button>').includes("wiring.add_to_cart"))
    check("  a real hook, a theme's cart form and a Buy now link each pass", [`<button data-storelib-add-to-cart="prod_bag">Add</button>`, `<form method="post" action="/cart/add"><button name="add">Add</button></form>`, `<a href="/checkout/prod_bag">Buy now</a>`].every((h) => wire("product", h).length === 0))
    const bare = '<header><a href="/">Iron & Chalk</a><nav><a href="/products">Shop</a></nav></header>'
    check("a template's drawn header with no bag is refused when the store sells", wire("home", bare, { materia: true, mode: "theme" }).includes("wiring.cart_opener"))
    check("  a site of its own components is refused once for it, by site.need_cart, not here too", !wire("home", bare).includes("wiring.cart_opener") && codes(completenessIssues({ pages: [{ key: "home", sections: home }], sources: { ...sources, [HEADER_PATH]: HEADER }, settings, caps: MIXED, mode: "blank", plan: null })).filter((c) => /cart/.test(c)).join() === "site.need_cart")
    check("  with the bag hook, or a link to /cart, it passes", wire("home", '<header><nav><a href="/products">Shop</a></nav><button data-storelib-cart></button></header>').length === 0 && wire("home", '<header><nav><a href="/cart">Cart</a></nav></header>').length === 0)
    check("  a store that sells nothing is not asked for a bag", wire("home", "<header><nav><a href=\"/\">Home</a></nav></header>", { caps: EMPTY }).length === 0)
    check("a link in the drawn header to an address the site does not have is refused, by address", wiringIssues({ page: "home", html: '<header><nav><a href="/programs">Programs</a></nav><button data-storelib-cart></button></header>', caps: MIXED, materia: false, mode: "blank", broken }).some((i) => i.code === "wiring.menu_link" && i.message.includes("/programs") && i.message.includes("set_menu")))
    check("a search form that does not submit to /search, or has no field named q, is refused", wire("home", '<header><form role="search" action="/find"><input name="term"></form><button data-storelib-cart></button></header>').filter((c) => c.startsWith("wiring.search")).length === 2)
    check("  a form to /search with a field named q passes", wire("home", '<header><form action="/search" method="get"><input type="search" name="q"></form><button data-storelib-cart></button></header>').length === 0)
    check("a cart panel with no checkout button, or with nothing that opens it, is refused", wire("about", '<div data-storelib-cart-panel><ul data-storelib-cart-lines><li data-storelib-cart-line hidden></li></ul><button data-storelib-cart-close></button></div>').filter((c) => c === "wiring.cart_panel").length === 2)
    check("  a whole panel with an opener passes", wire("about", '<button data-storelib-cart></button><div data-storelib-cart-panel><ul data-storelib-cart-lines><li data-storelib-cart-line hidden></li></ul><button data-storelib-checkout></button><button data-storelib-cart-close></button></div>').length === 0)
  }

  /* ── 5. the tools ──────────────────────────────────────────────────── */
  console.log("\n5. the new tools, and their refusals")
  {
    const nested: SectionInstance["blocks"] = [{ id: "row", type: "group", settings: {}, blocks: [{ id: "title", type: "heading", settings: { text: "Old" } }, { id: "inner", type: "group", settings: {}, blocks: [{ id: "deep", type: "text", settings: {} }] }] }]
    check("an item inside an item is found by its path, and by its own id", JSON.stringify(locateBlock(nested ?? [], "row/title")) === "[0,0]" && JSON.stringify(locateBlock(nested ?? [], "deep")) === "[0,1,0]" && locateBlock(nested ?? [], "nope") === null)
    check("  every item is named by its path in a refusal", blockPaths(nested).join() === "row (group),row/title (heading),row/inner (group),row/inner/deep (text)")

    const store = memoryStore({ pages: { home: [] } })
    const listId = () => idOf(store, "ai_program_list")
    const blocksNow = () => (homeOf(store).find((s) => s.type === "ai_program_list")?.blocks ?? []).map((b) => String(b.settings.name))
    const firstBlock = () => homeOf(store).find((s) => s.type === "ai_program_list")?.blocks?.[0]?.id ?? "none"
    const { deps, model } = depsOf(store, MIXED, [
      ...frame(HEADER_FULL, HOME_PLAN, [{ type: "ai_program_list", blocks: PROGRAM_BLOCKS }]),
      /* 4: menus. */
      { calls: [["set_menu", { handle: "main-menu", links: [{ title: "Programs", url: "/programs" }] }], ["set_menu", { handle: "main-menu", links: [{ title: "Shop", url: "/products" }, { title: "Kit", url: "/collections/kit", links: [{ title: "Chalk bag", url: "/products/chalk-bag" }] }] }], ["set_menu", { handle: "main-menu", add: [{ title: "Course", url: "/products/barbell-basics" }], remove: ["Kit"] }], ["set_menu", { handle: "main-menu", remove: ["Nothing"] }], ["set_menu", { handle: "side", links: [{ title: "Home", url: "/" }] }], ["set_menu", { handle: "Main Menu!", links: [] }]] },
      /* 5: search text. */
      { calls: [["set_seo", { page: "home", title: "x".repeat(71), description: "ok" }], ["set_seo", { page: "product", title: "Products" }], ["set_seo", { page: "nope", title: "Nope" }], ["set_seo", { page: "home", title: "[Your title]", description: "A real line." }], ["set_seo", { page: "home", title: "Iron & Chalk", description: "Strength coaching and the kit to train with." }]] },
      /* 6: items. */
      () => ({ calls: [["set_section_blocks", { page: "home", sectionId: listId(), add: [{ type: "slide", settings: { name: "Open gym" } }] }], ["set_section_blocks", { page: "home", sectionId: listId(), add: [{ type: "program", settings: { title: "Open gym" } }] }], ["set_section_blocks", { page: "home", sectionId: listId(), add: [{ type: "program", settings: { name: "Technique clinic", when: "First Sunday of the month" } }] }], ["set_section_blocks", { page: "home", sectionId: listId(), remove: [firstBlock()] }], ["set_section_blocks", { page: "home", sectionId: listId() }], ["set_section_blocks", { page: "home", sectionId: listId(), add: Array.from({ length: 9 }, (_, i) => ({ type: "program", settings: { name: `Session ${i}` } })) }]] }),
      () => ({ calls: [["set_section_blocks", { page: "home", sectionId: listId(), order: [(homeOf(store).find((s) => s.type === "ai_program_list")?.blocks ?? []).at(-1)?.id ?? "x"] }], ["set_section_settings", { page: "home", sectionId: listId(), blockId: "no-such-item", settings: { name: "x" } }], ["list_pages", { page: "home" }], ["list_pages", { theme: true }]] }),
    ])
    const r = await runAgentSlice(jobOf(), null, deps, { deadline: T0 + 20 * 60_000, maxIterations: 7 })
    const a = answers(model, r.live)
    check("set_menu: a link to a page the site does not have is refused, with the addresses it has", /menu\.link/.test(a.get("call_4_0") ?? "") && /\/programs/.test(a.get("call_4_0") ?? "") && /\/products\/chalk-bag/.test(a.get("call_4_0") ?? ""), a.get("call_4_0"))
    check("  a whole menu with a sub link is saved", /"ok":true/.test(a.get("call_4_1") ?? "") && /"links":2/.test(a.get("call_4_1") ?? ""), a.get("call_4_1"))
    const menu = (store.project.settings.menus as Record<string, { links: { title: string; url: string }[] }>)["main-menu"]
    check("  add and remove change single links and keep the rest", /"ok":true/.test(a.get("call_4_2") ?? "") && menu.links.map((l) => l.title).join() === "Shop,Course", menu)
    check("  removing a link that is not there is refused with the links that are", /menu\.remove/.test(a.get("call_4_3") ?? "") && /Shop → \/products/.test(a.get("call_4_3") ?? ""), a.get("call_4_3"))
    check("  a menu no header or footer reads is saved, and says so", /"ok":true/.test(a.get("call_4_4") ?? "") && /menu\.unread/.test(a.get("call_4_4") ?? ""), a.get("call_4_4"))
    check("  a handle that is not one is refused with the site's menus", /menu\.handle/.test(a.get("call_4_5") ?? "") && /main-menu/.test(a.get("call_4_5") ?? ""), a.get("call_4_5"))
    check("set_seo: a title too long is refused with its length", /71 characters/.test(a.get("call_5_0") ?? ""), a.get("call_5_0"))
    check("  a template is refused, and says where search text goes", /is a template/.test(a.get("call_5_1") ?? "") && /home/.test(a.get("call_5_1") ?? ""), a.get("call_5_1"))
    check("  a page that does not exist is refused with the pages", /There is no page/.test(a.get("call_5_2") ?? ""), a.get("call_5_2"))
    check("  a placeholder is refused", /placeholder/.test(a.get("call_5_3") ?? ""), a.get("call_5_3"))
    check("  real text is saved", /"ok":true/.test(a.get("call_5_4") ?? ""), a.get("call_5_4"))
    check("set_section_blocks: a block type the section does not have is refused with the real ones", /page\.block/.test(a.get("call_6_0") ?? "") && /It takes: program/.test(a.get("call_6_0") ?? ""), a.get("call_6_0"))
    check("  a setting the block type does not have is refused with its real ids", /"ok":false/.test(a.get("call_6_1") ?? "") && /name:text/.test(a.get("call_6_1") ?? "") && /when:text/.test(a.get("call_6_1") ?? ""), a.get("call_6_1"))
    check("  an item is added, and its id comes back", /"ok":true/.test(a.get("call_6_2") ?? "") && /"ids":\[/.test(a.get("call_6_2") ?? ""), a.get("call_6_2"))
    check("  an item is removed, the rest untouched", /"ok":true/.test(a.get("call_6_3") ?? ""), a.get("call_6_3"))
    check("  with nothing to do it says what it takes and what is there", /blocks\.shape/.test(a.get("call_6_4") ?? "") && /Its items now/.test(a.get("call_6_4") ?? ""), a.get("call_6_4"))
    check("  more items than the schema's max_blocks is refused", /blocks\.max/.test(a.get("call_6_5") ?? "") && /at most 8/.test(a.get("call_6_5") ?? ""), a.get("call_6_5"))
    check("  order moves an item first", /"ok":true/.test(a.get("call_7_0") ?? "") && blocksNow()[0] === "Technique clinic" && blocksNow().length === 3, blocksNow())
    check("set_section_settings: an item that is not there is refused with the items that are", /page\.block_missing/.test(a.get("call_7_1") ?? "") && /\(program\)/.test(a.get("call_7_1") ?? ""), a.get("call_7_1"))
    check("list_pages shows each item with its id and the block types the section takes", /block_types/.test(a.get("call_7_2") ?? "") && /Technique clinic/.test(a.get("call_7_2") ?? ""), (a.get("call_7_2") ?? "").slice(0, 600))

    check("a theme font the platform does not serve is refused with the closest it has", !!fontHandleProblem("helvetica_neue_n4") && fontHandleProblem("inter_n4") === null && fontHandleProblem("playfair_display_i7") === null && fontHandleProblem("serif_n4") === null && nearestFontHandles("playfair_n7").some((h) => h === "playfair_display_n7"), [fontHandleProblem("helvetica_neue_n4"), nearestFontHandles("playfair_n7")])
    const themeNow = { heading_font: "inter_n7", search_type: "popup", page_width: 1200 }
    const fontBad = themeWrite({ heading_font: "sf_pro_display_n6" }, themeNow)
    check("  set_tokens theme: the same, with the handle form explained", fontBad.changed.length === 0 && fontBad.issues.some((i) => i.code === "theme.font" && /closest it has/.test(i.message)), fontBad.issues)
    check("  a family name where a handle goes is answered with the handle to send", themeWrite({ heading_font: "Playfair Display" }, themeNow).issues.some((i) => /send "playfair_display_n7"/.test(i.message)), themeWrite({ heading_font: "Playfair Display" }, themeNow).issues)
    check("  a font the platform serves is saved", themeWrite({ heading_font: "playfair_display_n7" }, themeNow).changed.join() === "heading_font")
    const schema = themeSettingsSchema({ [THEME_SETTINGS_SCHEMA_PATH]: JSON.stringify([{ name: "Search", settings: [{ type: "select", id: "search_type", label: "Search type", options: [{ value: "popup" }, { value: "drawer" }, { value: "none" }] }] }, { name: "Layout", settings: [{ type: "range", id: "page_width", min: 1000, max: 1600 }] }]) })
    const optionBad = themeWrite({ search_type: "modal" }, themeNow, schema)
    check("a theme choice the theme does not offer is refused with its choices (from the theme's own schema)", optionBad.changed.length === 0 && optionBad.issues.some((i) => i.code === "theme.option" && /popup, drawer, none/.test(i.message)), optionBad.issues)
    check("  a number outside its range is refused with the range", themeWrite({ page_width: 4000 }, themeNow, schema).issues.some((i) => i.code === "theme.range" && /1000 to 1600/.test(i.message)))
    check("  a choice it offers is saved", themeWrite({ search_type: "drawer" }, themeNow, schema).changed.join() === "search_type")
    const lines = themeFunctionLines({ search_type: "popup", show_wishlist: true, card_show_quickview: false, action_after_add_cart: "open_drawer", logo: "", btn_radius: 4 }, schema)
    check("the brief says how the theme's cart, search, quick view and wishlist are set, by real id and choices", lines.some((l) => l.startsWith('search_type="popup" (one of popup|drawer|none) [Search]')) && lines.some((l) => l.startsWith("card_show_quickview=false")) && lines.some((l) => l.startsWith("action_after_add_cart")) && !lines.some((l) => l.startsWith("btn_radius")), lines)
  }

  /* ── 6. a template site ────────────────────────────────────────────── */
  console.log("\n6. a site on a template: nothing left as installed, every page reachable")
  {
    const theme = { shopify: { heading_font: "inter_n7", search_type: "popup" } }
    const pages = [
      { key: "home", sections: [sec("hero", "hero-image1", { settings: { heading: "Train with Maya" } })] },
      { key: "about", sections: [sec("story", "rich-text", { settings: { text: "Maya has coached for ten years." } })] },
    ]
    const start = startState(pages, theme)
    const seo = { seo_title: "Iron & Chalk", seo_description: "Coaching.", page_seo: { about: { title: "About", description: "Who coaches you." } } }
    const run = (over: { pages?: typeof pages; settings?: Record<string, unknown>; menus?: Record<string, { title: string; links: { title: string; url: string }[] }>; leftOut?: { need: string; reason: string }[] }) => errorsOf(completenessIssues({ pages: over.pages ?? pages, sources: {}, settings: { ...theme, ...seo, ...(over.settings ?? {}) }, caps: EMPTY, mode: "theme", plan: null, materia: true, menus: over.menus ?? { "main-menu": { title: "Main menu", links: [{ title: "About", url: "/pages/about" }] } }, leftOut: over.leftOut ?? [], start }))
    const asInstalled = run({})
    check("a template build that never touched the theme's settings is refused, and told how", asInstalled.some((i) => i.code === "site.need_theme" && /list_pages "theme": true/.test(i.message) && /set_tokens "theme"/.test(i.message)), asInstalled.map((i) => i.code))
    check("  and each page still exactly as installed is named", asInstalled.some((i) => i.code === "site.page_untouched" && /home, about/.test(i.message) && /remove_page/.test(i.message)))
    const done = pages.map((p) => ({ ...p, sections: p.sections.map((s) => ({ ...s, settings: { ...s.settings, heading: "Strength coaching in small groups" } })) }))
    check("with the theme set and the pages rewritten, it passes", run({ pages: done, settings: { shopify: { heading_font: "oswald_n6", search_type: "popup" } } }).length === 0, run({ pages: done, settings: { shopify: { heading_font: "oswald_n6", search_type: "popup" } } }))
    check("  keeping the template's look is a choice the model can state", !run({ pages: done, leftOut: [{ need: "theme", reason: "The creator asked to keep this template's look." }] }).some((i) => i.code === "site.need_theme"))
    check("a page no menu links to is refused with the exact call", run({ pages: done, settings: { shopify: { heading_font: "oswald_n6" } }, menus: { "main-menu": { title: "Main menu", links: [{ title: "Home", url: "/" }] } } }).some((i) => i.code === "site.unreachable" && /set_menu \{ "handle": "main-menu", "add": \[\{ "title": "...", "url": "\/pages\/about" \}\] \}/.test(i.message)))
    const sells = errorsOf(completenessIssues({ pages: done, sources: {}, settings: { shopify: { heading_font: "oswald_n6" }, ...seo }, caps: MEMBERS, mode: "theme", plan: null, materia: true, menus: { "main-menu": { title: "Main menu", links: [{ title: "About", url: "/pages/about" }, { title: "Shop", url: "/collections/all" }] } }, start }))
    check("on a template site too, a membership needs its own way in (the shop's list leaves it out)", sells.some((i) => i.code === "site.need_sell_membership"), sells.map((i) => i.code))
  }

  /* ── 7. the prompt ─────────────────────────────────────────────────── */
  console.log("\n7. the prompt: the platform described, no taste added")
  /* Round 83's list, unchanged: none of the removed design steering may come back. */
  const REMOVED = ["senior designer-developer", "Never write:", "No em dashes", "No emoji as icons", "visual concept", "signatureMoves", "typeSystem", "COMPLETE SECTIONS", "TEMPLATE FIRST", "STARTING DIRECTIONS", "anti-slop", "anti slop", "cliché", "HOW THIS STUDIO DESIGNS", "NEVER THE EASY DEFAULT", "glassmorphism", "text on background at least 4.5:1", "ten sections"]
  /* And this round's own: nothing that names a reference, a banned list, or what looks good. */
  const TASTE = ["reference site", "inspired by", "in the style of", "best practice", "banned", "do not use the font", "overused", "generic", "premium", "modern look", "beautiful", "stunning", "award winning", "at least six sections", "at least 6 sections", "minimum of"]
  const tools = JSON.stringify(TOOL_LIST)
  const briefs = `${needsBrief(MIXED, blank)}\n${needsBrief(EMPTY, blank)}\n${needsBrief(MIXED, { mode: "theme", materia: true })}`
  for (const [name, text] of [["the system prompt", AGENT_SYSTEM], ["the tools", tools], ["the needs brief", briefs]] as const) {
    const hit = [...REMOVED, ...TASTE].filter((p) => text.toLowerCase().includes(p.toLowerCase()))
    check(`${name}: none of the removed design steering, no reference or banned-list phrase`, hit.length === 0, hit)
  }
  check("it still says the design is the model's own", /THE DESIGN IS YOURS/.test(AGENT_SYSTEM) && /nothing checks your taste/.test(AGENT_SYSTEM))
  /* Changed on purpose (round 85): carried whole with the site builder's own tool names in place of tools it does not have (forSiteBuilder). */
  const knowledge = forSiteBuilder(storelibKnowledge({ flow: "both" }))
  check("the knowledge is carried whole, and now says the pages the platform serves and who draws each working part (from the registries)", AGENT_SYSTEM.includes(knowledge) && PLATFORM_PAGES.every((p) => knowledge.includes(`- ${p.url}: ${p.what}`)) && SITE_PARTS.every((p) => knowledge.includes(`- ${p.part}:`)) && PAGE_TEMPLATES.every((t) => knowledge.includes(`- ${t.key} (`)))
  check("  drawers, search as you type, quick view, wishlist, markets and the empty store are each said", ["Cart drawer", "Search as you type", "Quick view", "Wishlist", "LANGUAGES AND MARKETS", "AN EMPTY STORE"].every((w) => knowledge.includes(w)))
  check("  per flow: a template site is told the theme's side only", storelibKnowledge({ flow: "template", format: false }).includes("the theme's own drawer") && !storelibKnowledge({ flow: "template", format: false }).includes("data-storelib-cart-panel of your own replaces it"))
  check("  search_knowledge finds it", storelibKnowledgeSearch("how does quick view and the wishlist work", 6).some((e) => e.id === "whole-site"))
  check("the new tools are offered, each with a closed schema", ["set_menu", "set_seo", "set_section_blocks"].every((n) => TOOL_LIST.some((t) => t.name === n) && (TOOL_SPECS[n as "set_menu"].parameters as { additionalProperties: boolean }).additionalProperties === false))
  check("the site checks in the prompt name what finish holds a site to", /set_seo/.test(AGENT_SYSTEM) && /report_progress "skip"/.test(AGENT_SYSTEM) && /field named q/.test(AGENT_SYSTEM))
  const first = briefMessage({ job: jobOf(), caps: MIXED, pages: [{ key: "home", sections: [] }], files: [], needs: needsBrief(MIXED, blank) })
  /* Measured on origin/main before this round: system prompt 43,664 characters, tools 17,991 (20 tools). After the merge with the round's pictures and section work and round 31: 59,897 and 25,535 (23 tools). */
  console.log(`  sizes: system prompt ${AGENT_SYSTEM.length} characters (was 43664), tools ${tools.length} (was 17991; ${TOOL_LIST.length} tools, was 20), first turn for the three kind store ${first.length}, of which the needs ${needsBrief(MIXED, blank).length}`)
  check("the prompt stays inside what one cached prefix holds", AGENT_SYSTEM.length < 64_000 && tools.length < 28_000, [AGENT_SYSTEM.length, tools.length])

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
