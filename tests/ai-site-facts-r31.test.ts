/**
 * Round 31, second pass: what a finished "Start with AI" website holds, and
 * the code agent's questions.
 *
 * The whole site engine (lib/ai-builder/agent) is driven by a scripted
 * provider, as in tests/ai-builder-agent.test.ts, on six stores. Measured
 * before this round: a site whose own header had no way to the cart, a price
 * and a rating nobody gave, and "Your heading here" all finished "complete".
 *
 *   1. the pure checks (lib/ai-builder/agent/store-check.ts)
 *   2. six stores: the first turn carries the store, the site finishes whole
 *   3. each defect is refused at finish with words the model can act on,
 *      repaired when the model fixes it, and ends partial when it never does
 *   4. what is left alone: a store that sells nothing, the theme's own
 *      header, a price the creator wrote, an edit, a redesign
 *   5. the code agent's questions go through the same policy
 *   6. third pass: the floor the store's data and the request imply (products
 *      on home that can be bought, no empty product list, no refused binding
 *      left, the blog, pages asked for, policies), told up front with the
 *      kind of store; compare-at prices
 *
 * SCRIPTED, SAID PLAINLY: this proves the checks and the plumbing. It says
 * nothing about what a real model designs.
 */
import { readFileSync } from "node:fs"
import { NO_TEMPLATES } from "@/lib/ai-builder/agent/templates"
import { runAgentSlice } from "@/lib/ai-builder/agent/loop"
import { memoryStore } from "@/lib/ai-builder/agent/memory-store"
import { AGENT_SYSTEM, briefMessage } from "@/lib/ai-builder/agent/prompts"
import { wholeSiteIssues as siteWholeIssues } from "@/lib/ai-builder/agent/site-whole"
import { isMainPage, isTemplateKey } from "@/lib/ai-builder/agent/site-plan"
import { amountOf, askedLines, inventedFactIssues, moneyIn, placeholderWordIssues, SEARCH_FROM, storeIssues, storeFloorIssues as wholeSiteIssues, type StoreCheckInput, type StoreFloorInput as WholeSiteInput } from "@/lib/ai-builder/agent/store-check"
import { runtimeCapabilities } from "@/lib/ai-builder/capabilities"
import { storeKindFor } from "@/lib/storelib-ai/archetypes"
import type { PlacedSection } from "@/lib/ai-builder/agent/content-check"
import type { RuntimeCapabilities } from "@/lib/ai-builder/runtime-contract"
import type { AgentDeps, AgentJobInput } from "@/lib/ai-builder/agent/ports"
import type { ProviderRequest } from "@/lib/sites/agent/types"
import { judgeAsk, noMoreAsksNote } from "@/lib/sites/agent/questions"
import { DEFAULT_JOB_BUDGET, type JobBudget } from "@/lib/ai-builder/types"
import { ABOUT, CAPS, CONCEPT, FOOTER, HEADER as BASE_HEADER, HERO, PROGRAMS, SEO_CALLS, scripted, type Step, PROGRAM_BLOCKS } from "./ai-builder-agent-fixtures"

/* Changed on purpose (round 84): a store whose buyers sign in for what they bought (downloads, lessons) needs a link to
   the account in its own header (site.need_account), and home and each page a search title (site.seo_missing). These
   builds carry both, as a real run is now held to. */
const HEADER = BASE_HEADER.replace('  <button class="ch__menu ch__cart"', '  <a class="ch__link" href="{{ routes.account_url | url }}">{{ settings.account_label }}</a>\n  <button class="ch__menu ch__cart"').replace('{ "type": "text", "id": "cart_label", "label": "Cart button", "default": "Cart" },', '{ "type": "text", "id": "cart_label", "label": "Cart button", "default": "Cart" },\n    { "type": "text", "id": "account_label", "label": "Account link", "default": "Account" },')
import { homeSections, pageSections, sitePlan, templateCalls, writeWholeSite } from "./ai-builder-whole-site-fixtures"

/* Round N (N3): a new website hands in its site plan with the concept, and is a whole site before finish (lib/ai-builder/agent/site-plan.ts). */
const PLAN = sitePlan(["programs", "about"])

/** The rest of a whole site (PLAN) around a hero the step before wrote: the other components, home of ten, programs and about of six, the templates. */
const JOB_ID = "11111111-2222-3333-4444-555555555555"
const T0 = Date.UTC(2026, 10, 9, 12, 0, 0)

function jobInput(over: Partial<AgentJobInput> = {}, budget: Partial<JobBudget> = {}): AgentJobInput {
  return { jobId: JOB_ID, creatorId: "creator-a", installId: "install-a", prompt: "A website for my strength coaching: small group classes and an 8 week program.", mode: "blank", options: { generation: "blank", category: "fitness_coach" }, budget: { ...DEFAULT_JOB_BUDGET, ...budget }, startedAt: T0, spentUsd: 0, lastEventSeq: 0, ...over }
}

function depsFor(store: ReturnType<typeof memoryStore>, steps: Step[], extra: Partial<AgentDeps> = {}) {
  /* One script across both roles: the plan model answers while the phase is "plan", the loop model after. Each role records what it was sent. */
  let i = 0
  const role = (id: string) => {
    const rec = {
      id,
      requests: [] as ProviderRequest[],
      calls: 0,
      async complete(req: ProviderRequest) {
        rec.requests.push({ ...req, turns: [...req.turns] })
        rec.calls++
        return scripted([steps[i++] ?? { calls: [["finish", { summary: "Done." }]] }]).complete(req)
      },
    }
    return rec
  }
  const plan = role("plan")
  const loop = role("loop")
  const clock = { t: T0 }
  const deps: AgentDeps = {
    store,
    models: { plan: { provider: plan, model: "claude-opus-5-5", effort: "medium" }, loop: { provider: loop, model: "claude-sonnet-5-5", effort: "low" }, small: { provider: loop, model: "claude-haiku-5-5" }, ownKey: false },
    templates: NO_TEMPLATES,
    capabilities: async () => CAPS,
    now: () => (clock.t += 1_000),
    ...extra,
  }
  return { deps, plan, loop, clock }
}


/* The fitness coach website, as a model would build it. */
function fitnessSteps(store: ReturnType<typeof memoryStore>): Step[] {
  return [
    /* 1 (plan model): a write before the concept is refused; then the concept. */
    { text: "Planning the look first.", calls: [["write_file", { path: "sections/ai_coach_hero.storelib", content: HERO }], ["report_progress", { phase: "plan", label: "Concept", concept: CONCEPT, pages: PLAN, tasks: ["Header and footer", "Home: hero and programs", "Programs page", "About page"] }]] },
    /* 2: real data and tokens. */
    { calls: [["list_capabilities", {}], ["set_tokens", { tokens: { colors: { background: "#f4efe6", surface: "#ebe4d8", text: "#1d1b18", muted: "#5c564d", accent: "#c2410c", accentText: "#ffffff", border: "#d6cdbd", inverse: { background: "#1d1b18", text: "#f4efe6", accent: "#fb923c" } }, fonts: { heading: "Oswald", body: "Inter" }, radius: { small: 2, medium: 4, large: 0 }, spacing: { scale: 1.1, sectionY: 96, pageWidth: 1240, gutter: 24 }, motion: { level: "subtle", style: "rise", durationMs: 500 }, custom: { radius: "2px", grain: "0.06" } } }]] },
    /* 3: five original components. */
    {
      calls: [
        ["write_file", { path: "sections/ai_coach_header.storelib", content: HEADER }],
        ["write_file", { path: "sections/ai_coach_hero.storelib", content: HERO }],
        ["write_file", { path: "sections/ai_program_list.storelib", content: PROGRAMS }],
        ["write_file", { path: "sections/ai_coach_footer.storelib", content: FOOTER }],
        ["write_file", { path: "sections/ai_coach_story.storelib", content: ABOUT }],
      ],
    },
    /* 3b (round N): the rest of a whole site, the templates' components among them. */
    ...writeWholeSite().map((calls) => ({ calls })),
    /* 4: pages. */
    { calls: [["add_page", { key: "programs", title: "Programs" }], ["add_page", { key: "about", title: "About", seo: { description: "Who coaches you." } }], ...SEO_CALLS] },
    /* 5: compose. */
    {
      calls: [
        [
          "set_page_sections",
          {
            page: "home",
            sections: homeSections([
              { type: "ai_coach_hero", settings: { heading: "Lift with a plan", cta_url: "/programs" } },
              { type: "ai_program_list", blocks: PROGRAM_BLOCKS },
            ]),
          },
        ],
        ["set_page_sections", { page: "programs", sections: pageSections({ type: "ai_program_list", settings: { heading: "All programs" } }) }],
        ["set_page_sections", { page: "about", sections: pageSections({ type: "ai_coach_story" }) }],
        ...templateCalls(),
      ],
    },
    /* 6: bind a real product (and try an invented one). */
    () => {
      const id = store.project.pages.home.find((s) => s.type === "ai_program_list")?.id ?? ""
      return { calls: [["list_pages", {}], ["bind_data", { page: "home", sectionId: id, prop: "product", kind: "product", ids: ["prod_invented"] }], ["bind_data", { page: "home", sectionId: id, prop: "product", kind: "product", ids: ["prod_8week"] }]] }
    },
    /* 7: checks. */
    { calls: [["validate", {}], ["render_check", { page: "home" }], ["render_check", { page: "programs" }], ["render_check", { page: "product" }]] },
    /* 8: done. */
    { calls: [["finish", { summary: "A three page site for Iron & Chalk with its own header and footer. Fill in your class times and story." }]] },
  ]
}

/* ── round 31 ─────────────────────────────────────────────────────────── */

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 900)}`}`)
  }
}

type Steps = ReturnType<typeof fitnessSteps>
type Store = ReturnType<typeof memoryStore>
const prod = (id: string, title: string, kind: string, price: string) => ({ id, title, kind, price, url: `/products/${id}`, checkout_url: `/checkout/${id}`, available: true, variants: [] })
const capsFor = (name: string, currency: string, products: ReturnType<typeof prod>[], extra: Partial<RuntimeCapabilities> = {}): RuntimeCapabilities => ({ ...CAPS, store: { name, currency, brandImage: null, tagline: null }, products: products as never, ...extra })

const STORES: Record<string, { prompt: string; caps: RuntimeCapabilities }> = {
  "sample packs": { prompt: "A website for my drum kits and sample packs", caps: capsFor("Low End Theory Audio", "USD", [prod("p_808", "808 Vault Vol. 2", "digital", "$29"), prod("p_lofi", "Lofi Drum Kit", "digital", "$19"), prod("p_midi", "Trap MIDI Pack", "digital", "$15")], { collections: [{ id: "c_kits", title: "Drum kits", products_count: 2, url: "/collections/drum-kits" }] as never, reviews: { count: 41, average: 4.8 } }) },
  "notion templates": { prompt: "Make me a website for my Notion templates", caps: capsFor("Tidy Desk", "EUR", [prod("p_os", "Freelancer OS", "digital", "€39"), prod("p_budget", "Budget Tracker", "digital", "€12")]) },
  course: { prompt: "A site for my watercolour course", caps: capsFor("Paper & Pigment", "USD", [prod("p_course", "Watercolour from zero", "course", "$149")]) },
  coach: { prompt: "A website for my strength coaching", caps: CAPS },
  streetwear: { prompt: "Website for my streetwear label", caps: capsFor("NORTHSIDE", "GBP", [prod("p_hood", "Heavyweight hoodie", "physical", "£85"), prod("p_tee", "Box tee", "physical", "£35"), prod("p_cap", "Six panel cap", "physical", "£28")], { collections: [{ id: "c_ss", title: "SS26", products_count: 3, url: "/collections/ss26" }] as never }) },
  ebook: { prompt: "A website for my sourdough ebook", caps: capsFor("Crumb Notes", "USD", [prod("p_book", "The Weeknight Sourdough", "digital", "$14")]) },
}

async function build(key: string, mutate?: (steps: Steps, store: Store) => Steps, over: Partial<AgentJobInput> = {}, opts: { bindAsScripted?: boolean } = {}) {
  const s = STORES[key]
  const store = memoryStore({ pages: { home: [] }, settings: {} })
  /* The script binds the coach's product; on another store it binds that store's first one, as a model reading the brief would. */
  const real = (step: Steps[number]): Steps[number] => (typeof step === "function" ? ((() => JSON.parse(JSON.stringify((step as () => unknown)()).replace(/"prod_8week"/g, JSON.stringify(s.caps.products[0]?.id ?? "prod_8week")))) as Steps[number]) : step)
  const base = opts.bindAsScripted ? fitnessSteps(store) : fitnessSteps(store).map(real)
  const steps = mutate ? mutate(base, store) : base
  const { deps, loop } = depsFor(store, steps, { capabilities: async () => s.caps })
  const r = await runAgentSlice(jobInput({ prompt: s.prompt, ...over }), null, deps, { deadline: T0 + 30 * 60_000 })
  /* Every tool result the model was sent, as one text: what finish told it is in there. */
  const told = JSON.stringify(loop.requests.flatMap((q) => q.turns).filter((t) => (t as { role: string }).role === "tool"))
  return { r, store, told }
}
/** Steps put in just before the script's last step (finish). */
const beforeFinish = (...extra: Steps) => (steps: Steps) => [...steps.slice(0, -1), ...extra, steps[steps.length - 1]]
const heroId = (store: Store) => store.project.pages.home.find((s) => s.type === "ai_coach_hero")?.id ?? ""
const setHero = (store: Store, settings: Record<string, unknown>): Steps[number] => (() => ({ calls: [["set_section_settings", { page: "home", sectionId: heroId(store), settings }]] })) as Steps[number]
const FINISH = { calls: [["finish", { summary: "Done." }]] } as Steps[number]
/** The fixture header as it was before this round: no way to the cart. */
const NO_CART_HEADER = HEADER.replace(/\n  <button class="ch__menu ch__cart"[^\n]*\n/, "\n").replace("\n.ch__cart { display: inline-block; }", "").replace('\n    { "type": "text", "id": "cart_label", "label": "Cart button", "default": "Cart" },', "")
const withHeader = (content: string) => (steps: Steps) => steps.map((step) => (typeof step === "function" ? step : { ...step, calls: step.calls?.map((c) => (c[0] === "write_file" && (c[1] as { path: string }).path === "sections/ai_coach_header.storelib" ? ([c[0], { ...c[1], content }] as typeof c) : c)) }))

const section = (type: string, settings: Record<string, unknown>, extra: Partial<PlacedSection> = {}): PlacedSection => ({ id: `${type}-1`, type, settings, ...extra })
const site = (sections: PlacedSection[], caps: RuntimeCapabilities | null, prompt = "A website for my shop", sources: Record<string, string> = {}, settings: Record<string, unknown> = {}) => ({ pages: [{ key: "home", sections }], sources, settings, caps, prompt })
const codes = (issues: { code: string }[]) => issues.map((i) => i.code).join(",")

/* Changed on purpose (round 84): the way to the cart and to search, the blog's link and the policy pages' links were
   checked twice after the merge, here (site.cart_way, site.search_way, site.blog_unlinked, site.policy_unlinked) and as
   needs of lib/ai-builder/agent/site-whole.ts. One rule is kept, the needs (site.need_cart, site.need_search,
   site.need_blog, site.need_policies), and these pins read it. */
const needIssues = (input: StoreCheckInput, only: RegExp) => {
  const own = (input.pages.find((p) => p.key === "home")?.sections ?? []).some((x) => x.group === "header" && /^ai_/.test(x.type))
  return siteWholeIssues({ pages: input.pages as never, sources: input.sources, settings: input.settings, caps: input.caps, mode: own ? "blank" : "theme", materia: false, plan: null, isMainPage, isTemplateKey }).filter((i) => only.test(i.code))
}
const storeFunctionIssues = (input: StoreCheckInput) => needIssues(input, /^site\.need_(?:cart|search)$/)

async function main() {
  console.log("\n1. the pure checks")
  const wear = STORES.streetwear.caps
  check("amounts are read however they are written", amountOf("1,299.00") === 1299 && amountOf("1.299,50") === 1299.5 && amountOf("85") === 85 && amountOf("1 299") === 1299)
  check("money in a sentence: symbol first, symbol last, a code", JSON.stringify(moneyIn("Was £199, now 49 € or USD 20").map((m) => m.amount)) === "[199,49,20]", moneyIn("Was £199, now 49 € or USD 20"))
  check("a year, a count and a size are not money", moneyIn("Since 2019, 3 colours, 450 gsm cotton").length === 0)
  check("a price no product has is refused, and says where and how to fix it", (() => { const i = inventedFactIssues(site([section("ai_hero", { heading: "Hoodies from £49" })], wear)); return i.length === 1 && i[0].code === "truth.price" && /£49/.test(i[0].message) && /set_section_settings page "home" sectionId "ai_hero-1"/.test(i[0].message) })())
  check("a real price is fine, in any format", inventedFactIssues(site([section("ai_hero", { heading: "Hoodies from £85.00, tees £35" })], wear)).length === 0)
  check("a price the creator wrote is theirs", inventedFactIssues(site([section("ai_hero", { heading: "Free shipping over £60" })], wear, "Website for my streetwear label. Free shipping over £60.")).length === 0)
  check("free shipping over an amount nobody gave is refused", codes(inventedFactIssues(site([section("ai_hero", { heading: "Free shipping over £60" })], wear))) === "truth.price")
  check("a price inside an item is found, with the item's id", (() => { const i = inventedFactIssues(site([section("ai_list", {}, { blocks: [{ id: "b1", type: "row", settings: { text: "Only $9 today" } }] })], wear)); return i.length === 1 && /blockId "b1"/.test(i[0].message) })())
  check("a hidden section is not read", inventedFactIssues(site([section("ai_hero", { heading: "Now £1" }, { hidden: true })], wear)).length === 0)
  check("colours, addresses and picture settings are not words", inventedFactIssues(site([section("ai_hero", { button_url: "/products/p?price=$9", bg_color: "#$9", photo: "/x/$9.png" })], wear)).length === 0)
  check("a rating on a store with no reviews is refused", codes(inventedFactIssues(site([section("ai_hero", { heading: "Rated 4.9 out of 5" })], wear))) === "truth.rating")
  check("so is a count of customers", codes(inventedFactIssues(site([section("ai_hero", { heading: "Worn by 2,000+ customers" })], wear))) === "truth.rating")
  check("a store with reviews may speak of them", inventedFactIssues(site([section("ai_hero", { heading: "Rated 4.8 by 41 reviews" })], STORES["sample packs"].caps)).length === 0)
  check("a creator who gave the number may show it", inventedFactIssues(site([section("ai_hero", { heading: "Worn by 2,000+ customers" })], wear, "Streetwear label, we have 2,000+ customers")).length === 0)
  check("ordinary numbers are left alone", inventedFactIssues(site([section("ai_hero", { heading: "3 colours, 12 weeks, 450 gsm, since 2019" })], wear)).length === 0)
  check("store data that could not be read checks nothing", inventedFactIssues(site([section("ai_hero", { heading: "Now £1" })], null)).length === 0)
  check("placeholder words in a section's own settings are refused", codes(placeholderWordIssues([{ key: "home", sections: [section("ai_hero", { heading: "Your heading here", intro: "<p>Lorem ipsum dolor sit amet.</p>" })] }])) === "copy.placeholder,copy.placeholder")
  check("real words that only look like it are not", placeholderWordIssues([{ key: "home", sections: [section("ai_hero", { heading: "Put your feet up here", label: "Name", intro: "Add to cart" })] }]).length === 0)

  const head = (type: string, group = "header") => section(type, {}, { group })
  const withSchema = (field: string) => ({ ...src(""), "sections/ai_top.storelib": `<template><header></header></template>\n<schema>\n{ "schema_version": 1, "type": "ai_top", "name": "Top", "kind": "header", "settings": [${field}] }\n</schema>` })
  const src = (cart: string) => ({ "sections/ai_top.storelib": `<template><header>${cart}</header></template>`, "sections/ai_foot.storelib": "<template><footer></footer></template>" })
  check("own header, store sells, no way to the cart: refused", codes(storeFunctionIssues(site([head("ai_top")], wear, "", src("")))) === "site.need_cart")
  check("the cart hook counts", storeFunctionIssues(site([head("ai_top")], wear, "", src("<button data-storelib-cart>Bag</button>"))).length === 0)
  check("the cart count alone does not: it opens nothing", codes(storeFunctionIssues(site([head("ai_top")], wear, "", src("<span data-storelib-cart-count></span>")))) === "site.need_cart")
  check("a link to the cart's address counts", storeFunctionIssues(site([head("ai_top")], wear, "", src('<a href="{{ routes.cart_url }}">Bag</a>'))).length === 0)
  check("so does a cart link in the footer, a url setting or a menu", storeFunctionIssues(site([head("ai_top"), head("ai_foot", "footer")], wear, "", { ...src(""), "sections/ai_foot.storelib": '<template><footer><a href="/cart">Bag</a></footer></template>' })).length === 0 && /* Changed on purpose (round 84): a url setting and a menu count when the header's schema declares them (a url field, a link_list it reads), which is how the one rule kept reads what a header draws. */ storeFunctionIssues(site([section("ai_top", { cart_url: "/cart" }, { group: "header" })], wear, "", withSchema('{ "type": "url", "id": "cart_url", "label": "Bag link" }'))).length === 0 && storeFunctionIssues(site([head("ai_top")], wear, "", withSchema('{ "type": "link_list", "id": "menu", "label": "Menu", "default": "main-menu" }'), { menus: { "main-menu": { links: [{ title: "Bag", url: "/cart" }] } } })).length === 0)
  check("the theme's own header is not asked: it has the cart", storeFunctionIssues(site([head("header")], wear, "", {})).length === 0)
  check("a store that sells nothing needs no cart", storeFunctionIssues(site([head("ai_top")], { ...wear, products: [] }, "", src(""))).length === 0)
  const many = { ...wear, products: Array.from({ length: SEARCH_FROM }, (_, i) => prod(`p${i}`, `Tee ${i}`, "physical", "£35")) as never }
  check(`search is asked for from ${SEARCH_FROM} products, not below`, codes(storeFunctionIssues(site([head("ai_top")], many, "", src("<button data-storelib-cart>Bag</button>")))) === "site.need_search" && storeFunctionIssues(site([head("ai_top")], many, "", src("<button data-storelib-cart>Bag</button><button data-storelib-search>Search</button>"))).length === 0)
  check("the model is told both before it starts (the system prompt's list of what is checked)", /a blank site's header has the bag, search from 12 products or posts up/.test(AGENT_SYSTEM) && /No price, star rating, review count or number of customers/.test(AGENT_SYSTEM))

  console.log("\n2. six stores: the first turn and the finished site")
  for (const [key, s] of Object.entries(STORES)) {
    const brief = briefMessage({ job: jobInput({ prompt: s.prompt }), caps: s.caps, pages: [{ key: "home", sections: [] }], files: [] })
    check(`${key}: the first turn has every product with its id and price, the collections, the reviews and the currency`, s.caps.products.every((p) => brief.includes(p.id) && brief.includes(p.price)) && s.caps.collections.every((c) => brief.includes(c.id)) && brief.includes(s.caps.store.currency) && (s.caps.reviews.count ? brief.includes(`${s.caps.reviews.count} published`) : /REVIEWS: none/.test(brief)))
    const { r, store } = await build(key)
    const pages = store.project.pages
    const menu = ((store.project.settings.menus ?? {}) as Record<string, { links: { url: string }[] }>)["main-menu"]?.links.map((l) => l.url) ?? []
    const all = Object.values(store.project.files as Record<string, string>).join("\n")
    check(`${key}: complete, with home, two pages, the product, collection, shop and search templates`, r.status === "complete" && ["home", "programs", "about", "product", "collection", "products", "search"].every((k) => (pages[k]?.length ?? 0) > 0), { status: r.status, summary: r.summary, pages: Object.keys(pages) })
    check(`${key}: every page is in the menu, the header opens the cart, the theme has its colours`, menu.join(",") === "/programs,/about" && /data-storelib-cart(?![\w-])/.test(all) && !!(store.project.settings.color_schemes as Record<string, unknown> | undefined)?.site, { menu, settings: Object.keys(store.project.settings) })
  }

  console.log("\n3. defects: refused, repaired, or ended partial and said so")
  {
    const a = await build("streetwear", withHeader(NO_CART_HEADER))
    check("a header with no way to the cart: finish is refused with what to add, and never fixed ends partial", a.r.status === "partial" && /site\.need_cart/.test(a.told) && /data-storelib-cart/.test(a.told), { status: a.r.status, summary: a.r.summary })
    check("the summary the creator reads names it in words", /the way to the cart still has a problem/.test(a.r.summary ?? ""), a.r.summary)
    const b = await build("streetwear", (steps, store) => beforeFinish(FINISH, FINISH, { calls: [["read_file", { path: "sections/ai_coach_header.storelib" }]] }, { calls: [["write_file", { path: "sections/ai_coach_header.storelib", content: HEADER }]] })(withHeader(NO_CART_HEADER)(steps)))
    check("fixed by the model after the refusal: complete", b.r.status === "complete" && /site\.need_cart/.test(b.told) && /data-storelib-cart(?![\w-])/.test(String((b.store.project.files as Record<string, string>)["sections/ai_coach_header.storelib"])), { status: b.r.status, summary: b.r.summary })
  }
  {
    const a = await build("streetwear", (steps, store) => beforeFinish(setHero(store, { heading: "Rated 4.9 by 2,000+ customers", intro: "<p>Was £199, now £49 this week only.</p>" }))(steps))
    check("a price and a rating nobody gave: refused by name, never fixed ends partial", a.r.status === "partial" && /truth\.price/.test(a.told) && /truth\.rating/.test(a.told) && /£199, £49/.test(a.told), { status: a.r.status, summary: a.r.summary })
    const b = await build("streetwear", (steps, store) => beforeFinish(setHero(store, { heading: "Rated 4.9 by 2,000+ customers", intro: "<p>Was £199, now £49 this week only.</p>" }), FINISH, FINISH, setHero(store, { heading: "Heavyweight, made to last", intro: "<p>Hoodies from £85.</p>" }))(steps))
    check("rewritten with the store's real price: complete", b.r.status === "complete" && /truth\.price/.test(b.told), { status: b.r.status, summary: b.r.summary })
  }
  {
    const a = await build("ebook", (steps, store) => beforeFinish(setHero(store, { heading: "Your heading here" }))(steps))
    check("placeholder words in a heading: refused, ends partial", a.r.status === "partial" && /copy\.placeholder/.test(a.told), { status: a.r.status, summary: a.r.summary })
    const links = await build("streetwear", (steps, store) => beforeFinish(setHero(store, { cta_url: "/collections/summer" }))(steps))
    check("a button to a collection the store does not have was already refused, and still is", links.r.status === "partial" && /route\.link/.test(links.told) && /\/collections\/summer/.test(links.told), { status: links.r.status })
  }

  console.log("\n4. what is left alone")
  {
    const none = { ...STORES.coach.caps, products: [] }
    const store = memoryStore({ pages: { home: [] }, settings: {} })
    const steps = withHeader(NO_CART_HEADER)(fitnessSteps(store))
    const { deps } = depsFor(store, steps, { capabilities: async () => none })
    const r = await runAgentSlice(jobInput(), null, deps, { deadline: T0 + 30 * 60_000 })
    check("a store with nothing to sell is not asked for a cart", !/cart/.test(r.summary ?? "") , r.summary)
  }
  {
    const pages = [{ key: "home", sections: [section("ai_top", {}, { group: "header" }), section("ai_hero", { heading: "Now £1, rated 4.9 stars" })] }]
    check("the checks are a new website's: one call site, behind !job.edit && !job.redesign", readFileSync("lib/ai-builder/agent/loop.ts", "utf8").split("storeIssues(").length === 2 && /if \(!job\.edit && !job\.redesign\) issues\.push\(\.\.\.storeIssues\(/.test(readFileSync("lib/ai-builder/agent/loop.ts", "utf8")))
    check("together they report all three kinds", codes(storeIssues({ pages, sources: { "sections/ai_top.storelib": "<template><header></header></template>" }, settings: {}, caps: wear, prompt: "" })) === "truth.price,truth.rating")
  }

  console.log("\n5. the code agent's questions (lib/sites/agent)")
  {
    const q = (question: string, suggestions: string[] = []) => ({ id: "q1", question, suggestions })
    const town = judgeAsk(q("Which town are you in?"), "a site for my barber shop")
    check("a fact about the business with a box to type in is asked", town.ok === true)
    const filler = judgeAsk(q("Which town are you in?", ["Cluj", "Other", "Not sure"]), "a site for my barber shop")
    check("filler chips are taken out: Skip already says that", filler.ok === true && JSON.stringify(filler.question.suggestions) === '["Cluj"]', filler)
    check("style, permission, the brief back and two in one are refused unseen", [q("What style do you want, modern or classic?", ["Modern", "Classic"]), q("Should I go ahead and build it?", ["Yes", "No"]), q("Who is this site for?"), q("What is it called, and which town is it in?")].every((x) => judgeAsk(x, "a site for my barber shop").ok === false))
    const refused = judgeAsk(q("Should I go ahead and build it?", ["Yes", "No"]), "a site for my barber shop")
    check("the refusal says it counted and nobody saw it", refused.ok === false && /counted as one of your 3 questions/.test(refused.refused) && /nobody was shown it/.test(refused.refused))
    check("a creator who said ask me is asked anything", judgeAsk(q("What style do you want, modern or classic?", ["Modern", "Classic"]), "a site for my barber shop, ask me about the style").ok === true)
    check("after a skip the model is told there are no more questions", /No more questions this run/.test(noMoreAsksNote()))
    check("the tool and the prompt no longer invite the brief back", !/who it is for\. Ask the moment/.test(readFileSync("lib/sites/agent/tools.ts", "utf8")) && /refused unseen/.test(readFileSync("lib/sites/agent/tools.ts", "utf8")) && /After a skip, no more questions this run/.test(readFileSync("lib/sites/agent/loop.ts", "utf8")))
  }

  console.log("\n6. third pass: what the store's data and the request imply the site has")
  {
    const SRC = { "sections/ai_program_list.storelib": PROGRAMS, "sections/ai_grid.storelib": PROGRAMS.replace(/ai_program_list/g, "ai_grid").replace(/product_picker/g, "product_list"), "sections/ai_coach_hero.storelib": HERO }
    const whole = (sections: PlacedSection[], caps: RuntimeCapabilities | null, over: Partial<WholeSiteInput> = {}, extra: { key: string; sections: PlacedSection[] }[] = []) => wholeSiteIssues({ pages: [{ key: "home", sections }, ...extra], sources: SRC, settings: {}, caps, prompt: "A website for my shop", frameLinks: new Set<string>(), ...over })
    const hero = section("ai_coach_hero", { heading: "Lift" })
    const NO_FALLBACK = { ...SRC, "sections/ai_program_list.storelib": PROGRAMS.replace(/\{% else %\}\{% for product in products %\}.*?\{% endfor %\}\{% endif %\}/, "{% endif %}") }
    check("a header, one hero and a footer for a store that sells: home shows no product, refused", codes(whole([section("ai_coach_header", {}, { group: "header" }), hero, section("ai_coach_footer", {}, { group: "footer" })], wear)) === "site.home_products")
    check("a section bound to a real product shows them", whole([hero, section("ai_program_list", { product: "p_hood" })], wear).length === 0)
    check("so does one that lists the store's products", whole([hero, section("ai_program_list", {})], wear).length === 0)
    check("so does the theme's own product section", whole([hero, section("featured_products", {})], wear).length === 0)
    check("a hidden product section shows nothing", codes(whole([hero, section("ai_program_list", { product: "p_hood" }, { hidden: true })], wear)) === "site.home_products")
    check("a store with nothing to sell is asked for none of it", whole([hero], { ...wear, products: [] }).length === 0)
    const noLink = { ...SRC, "sections/ai_program_list.storelib": PROGRAMS.replace(/<a class="pg__buy"[^\n]*/, "{{ settings.product.title }}{% endif %}") }
    check("products shown with no way to buy or open one: refused; a link to the shop from the frame or home is a way", codes(whole([hero, section("ai_program_list", { product: "p_hood" })], wear, { sources: noLink })) === "site.home_buy" && whole([hero, section("ai_program_list", { product: "p_hood" })], wear, { sources: noLink, frameLinks: new Set(["/products"]) }).length === 0 && whole([section("ai_coach_hero", { cta_url: "/collections/ss26" }), section("ai_program_list", { product: "p_hood" })], wear, { sources: noLink }).length === 0)
    check("a product list with nothing in it is refused, on any page, with the real ids to bind", (() => { const i = whole([hero, section("ai_program_list", { product: "p_hood" })], wear, {}, [{ key: "shop-all", sections: [section("ai_grid", {})] }]); return i.length === 1 && i[0].code === "binding.left_empty" && /bind_data page "shop-all"/.test(i[0].message) && /p_hood, p_tee, p_cap/.test(i[0].message) })())
    check("a product picker nobody tried to fill may be an optional button", whole([hero, section("ai_program_list", { product: "p_hood" })], wear, { sources: NO_FALLBACK }, [{ key: "more", sections: [section("ai_program_list", {}, { id: "pl-2" })] }]).length === 0)
    check("one whose binding was refused and never made good is not", codes(whole([hero, section("ai_program_list", { product: "p_hood" })], wear, { sources: NO_FALLBACK, refusedBindings: ["more:pl-2:product"] }, [{ key: "more", sections: [section("ai_program_list", {}, { id: "pl-2" })] }])) === "binding.left_empty")
    const blog = { ...wear, blog: { posts: 4 } }
    const shows = [hero, section("ai_program_list", { product: "p_hood" })]
    check("a store with posts links its blog from the frame; one without is not asked", (() => { const at = (caps: RuntimeCapabilities, menus: Record<string, unknown>) => codes(needIssues({ pages: [{ key: "home", sections: [section("ai_coach_header", {}, { group: "header" }), ...shows] }], sources: { ...SRC, "sections/ai_coach_header.storelib": HEADER }, settings: { menus }, caps, prompt: "" }, /^site\.need_blog$/)); return at(blog, {}) === "site.need_blog" && at(blog, { "main-menu": { links: [{ title: "Journal", url: "/blogs/news" }] } }) === "" && at(wear, {}) === "" })())
    check("a contact page and an about page the creator asked for must exist", codes(whole(shows, wear, { prompt: "Streetwear site with an about page and a contact page" })) === "site.asked_page,site.asked_page" && whole(shows, wear, { prompt: "Streetwear site with an about page and a contact page" }, [{ key: "about", sections: [hero] }, { key: "contact", sections: [hero] }]).length === 0)
    check("a page nobody asked for is not required", whole(shows, wear, { prompt: "Tell people about my hoodies and how to contact the brand on Instagram" }).length === 0)
    check("a policy page the site has is linked from the frame", (() => { const at = (menus: Record<string, unknown>) => codes(needIssues({ pages: [{ key: "home", sections: [section("ai_coach_header", {}, { group: "header" }), ...shows] }, { key: "privacy-policy", sections: [hero] }], sources: { ...SRC, "sections/ai_coach_header.storelib": HEADER }, settings: { menus }, caps: wear, prompt: "" }, /^site\.need_policies$/)); return at({}) === "site.need_policies" && at({ "main-menu": { links: [{ title: "Privacy", url: "/privacy-policy" }] } }) === "" })())
    check("on a Storelib template the menus and shop pages are the store's: only the products on home are asked", codes(whole([hero], blog, { materia: true, prompt: "with a contact page" })) === "site.home_products")

    console.log("\n   told up front")
    const kinds: Record<string, string> = { "sample packs": "digital_products", "notion templates": "digital_products", course: "course", coach: "coach", streetwear: "apparel", ebook: "digital_products" }
    for (const [key, st] of Object.entries(STORES)) check(`${key}: the kind of store is read from its products when the request does not say (${kinds[key]})`, storeKindFor("make me a website", st.caps.store.name, st.caps.products)?.id === kinds[key] && storeKindFor(st.prompt, st.caps.store.name, st.caps.products)?.id === kinds[key], storeKindFor("make me a website", st.caps.store.name, st.caps.products)?.id)
    const needs = askedLines(blog, "Streetwear site with an about page and a contact page").join("\n")
    check("the needs are derived: products, the blog, the pages asked for, the policies", /sells 3 products: home shows them/.test(needs) && /asked for contact/.test(needs) && /asked for an about page/.test(needs))
    check("nothing implied, nothing listed: no products, no posts, nothing asked", JSON.stringify(askedLines({ ...wear, products: [] }, "a site")) === JSON.stringify(["No blog posts and none asked for: no blog page or section."]))
    const b = (over: Partial<AgentJobInput>) => briefMessage({ job: jobInput({ prompt: STORES.streetwear.prompt, ...over }), caps: wear, pages: [{ key: "home", sections: [] }], files: [] })
    check("a new website's first turn says the kind of store as a fact and what the site has to do", /WHAT THIS SITE HAS TO DO/.test(b({})) && /Kind of store: clothing, streetwear or apparel brand/.test(b({})) && /not a design to follow/.test(b({})) && /home shows them/.test(b({})))
    check("an edit and a redesign are not told it", !/WHAT THIS SITE HAS TO DO/.test(b({ edit: true })) && !/WHAT THIS SITE HAS TO DO/.test(b({ redesign: "full" })) && !/WHAT THIS SITE HAS TO DO/.test(b({ redesign: "changes" })))
    check("the system prompt's list of checks says it too, with no section count", /home shows its products with a way to buy or open one/.test(AGENT_SYSTEM))
    const src = readFileSync("lib/ai-builder/agent/loop.ts", "utf8")
    check("one call site, a new website's only", src.split("storeFloorIssues(").length === 2 && /if \(!job\.edit && !job\.redesign\) \{\n    const homeNow/.test(src))

    console.log("\n   compare-at prices")
    const sale = { ...wear, products: [{ ...wear.products[0], compare_price: "£110" }, ...wear.products.slice(1)] as never }
    check("a true was price is not refused; one nobody gave still is", inventedFactIssues(site([section("ai_hero", { heading: "Was £110, now £85" })], sale)).length === 0 && codes(inventedFactIssues(site([section("ai_hero", { heading: "Was £199, now £85" })], sale))) === "truth.price")
    check("the first turn prints it", /£85 \(was £110\)/.test(briefMessage({ job: jobInput({ prompt: "x" }), caps: sale, pages: [], files: [] })))
    const card = { id: "p1", type: "product", settings: { title: "Hoodie", kind: "physical", price: "£85", compare_price: "£110", url: "/products/hoodie", available: true } }
    const built = runtimeCapabilities({ store: { name: "N", currency: "GBP", brandImage: null, tagline: null }, products: [card, { ...card, id: "p2", settings: { ...card.settings, compare_price: "" } }], collections: null, communities: [], forms: {}, pages: [], menus: null, blogPosts: 0, reviews: null, username: null, mainDomain: "storelib.test", social: [] } as never)
    check("the store data the engine reads carries the compare-at price when there is one", built.products[0].compare_price === "£110" && !("compare_price" in built.products[1]), built.products)

    console.log("\n   driven")
    const thin = async (key: string) => {
      const store = memoryStore({ pages: { home: [] }, settings: {} })
      const steps = [
        { calls: [["report_progress", { phase: "plan", label: "Plan", concept: CONCEPT, pages: [{ key: "home", sections: ["hero"] }], tasks: ["Home"] }]] },
        { calls: [["set_tokens", { tokens: { colors: { background: "#ffffff", surface: "#f3f3f3", text: "#111111", muted: "#555555", accent: "#c2410c", accentText: "#ffffff", border: "#dddddd" } } }]] },
        { calls: [["write_file", { path: "sections/ai_coach_header.storelib", content: HEADER }], ["write_file", { path: "sections/ai_coach_hero.storelib", content: HERO.replace('"default": "/programs"', '"default": "/products"') }], ["write_file", { path: "sections/ai_coach_footer.storelib", content: FOOTER.replace(/\/about/g, "/products") }]] },
        { calls: [["set_page_sections", { page: "home", sections: [{ type: "ai_coach_header", group: "header" }, { type: "ai_coach_hero" }, { type: "ai_coach_footer", group: "footer" }] }]] },
        { calls: [["report_progress", { phase: "build", label: "Done", tasks: [] }]] },
      ] as Steps
      const { deps, loop } = depsFor(store, steps, { capabilities: async () => STORES[key].caps })
      const r = await runAgentSlice(jobInput({ prompt: STORES[key].prompt }), null, deps, { deadline: T0 + 30 * 60_000 })
      return { r, told: JSON.stringify(loop.requests.flatMap((q) => q.turns).filter((t) => (t as { role: string }).role === "tool")) }
    }
    const t = await thin("streetwear")
    check("a one page, one hero site for a store with three products (complete before this pass) is refused and ends partial, in words", t.r.status === "partial" && /site\.home_products/.test(t.told) && /* Changed on purpose (round 84): the thin site is also missing its search title and its template decisions, so the sentence lists several. */ /showing the products on home/.test(t.r.summary ?? ""), { status: t.r.status, summary: t.r.summary })
    const left = await build("streetwear", undefined, {}, { bindAsScripted: true })
    check("a product binding the store refused and the model never made good: refused at finish, ends partial", left.r.status === "partial" && /binding\.left_empty/.test(left.told) && /p_hood, p_tee, p_cap/.test(left.told), { status: left.r.status, summary: left.r.summary })
    const retried = await build("streetwear", (steps, store) => beforeFinish(FINISH, FINISH, (() => ({ calls: [["bind_data", { page: "home", sectionId: store.project.pages.home.find((x) => x.type === "ai_program_list")?.id ?? "", prop: "product", kind: "product", ids: ["p_hood"] }]] })) as Steps[number])(steps), {}, { bindAsScripted: true })
    check("bound again with a real id after the refusal: complete", retried.r.status === "complete" && /binding\.left_empty/.test(retried.told), { status: retried.r.status, summary: retried.r.summary })
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
