/**
 * ROUND 83: THE WEBSITE AI DESIGNS WITH ITS OWN JUDGEMENT AND KNOWS STORELIB
 * ==========================================================================
 * The owner's words: the AI website builder, from a template and from
 * scratch, was bad at understanding what to do, and must use no design rules
 * and no references, only its own judgement and real knowledge of Storelib
 * and the store's data.
 *
 * What this proves, with a scripted model (no real model is called):
 *
 *   1. the prompt: none of the removed design steering, and the platform
 *      knowledge generated from the real registries
 *   2. a component the old design gate refused (a "banned" word, an em dash,
 *      an indigo gradient, an emoji) is saved now
 *   3. what is wrong is still refused, with an answer that can be acted on:
 *      broken template code, a setting the schema does not have, an invented
 *      id, an unfinished placeholder, a remote script
 *   4. the store's real products reach the model before it plans, on a site
 *      from nothing and on a site from a template
 *   5. a site from a template: the theme's own sections say which settings
 *      they have, a page can be read in full, a wrong id is answered with the
 *      real ones, the theme's settings and the menus can be changed, and the
 *      job cannot finish while the template's sample words are on a page
 *   6. the plan is the model's own: no concept is asked for, the task list
 *      is held at finish, and the plan survives a resume
 *   7. fixing what the checks found is answered by the build model
 */
import JSZip from "jszip"
import { AGENT_SYSTEM, briefMessage, storeDataBrief } from "@/lib/ai-builder/agent/prompts"
import { DATA_BINDINGS, PAGE_TEMPLATES, PRODUCT_KINDS, storelibKnowledge, storelibKnowledgeSearch } from "@/lib/storelib-ai/knowledge"
import { STORELIB_HOOKS } from "@/lib/ai-builder/runtime-contract"
import { MOTION_ISLAND_KINDS } from "@/lib/storelib-theme/motion-islands"
import { TOOL_LIST, TOOL_SPECS } from "@/lib/ai-builder/agent/tool-specs"
import { forSiteBuilder, platformKnowledge } from "@/lib/ai-builder/agent/knowledge"
import { validateFile, errorsOf, schemaInfo } from "@/lib/ai-builder/agent/validate"
import { runAgentSlice } from "@/lib/ai-builder/agent/loop"
import { roleKind } from "@/lib/ai-builder/agent/model-routing"
import { memoryStore } from "@/lib/ai-builder/agent/memory-store"
import { digest as resumeDigest } from "@/lib/ai-builder/agent/compact"
import type { AgentDeps, AgentJobInput } from "@/lib/ai-builder/agent/ports"
import type { LoopCheckpoint } from "@/lib/ai-builder/agent/state"
import { DEFAULT_JOB_BUDGET } from "@/lib/ai-builder/types"
import type { RuntimeCapabilities } from "@/lib/ai-builder/runtime-contract"
import { sitePlannerSystem } from "@/lib/website-builder/agent/site-plan"
import { placeholderIn } from "@/lib/website-builder/ai-site/craft"
import { composeTemplateZip } from "@/lib/themes/template-packages"
import { convertShopifyTheme } from "@/lib/storelib-theme/shopify/convert"
import { CAPS as BASE_CAPS, FOOTER, HEADER, HERO, scripted, type Step } from "./ai-builder-agent-fixtures"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${typeof detail === "string" ? detail.slice(0, 1800) : JSON.stringify(detail).slice(0, 1800)}`}`)
  }
}

/* The store: a real product with a picture and a description, as readRuntimeCapabilities gives it. */
const PICTURE = "https://files.storelib.com/creator-a/strength-block.jpg"
const CAPS: RuntimeCapabilities = {
  ...BASE_CAPS,
  products: [{ ...BASE_CAPS.products[0], image: PICTURE, description: "Eight weeks of barbell work written for your numbers, three sessions a week.", category: "Coaching" }],
}

const T0 = Date.UTC(2026, 11, 5, 9, 0, 0)
function jobOf(over: Partial<AgentJobInput>): AgentJobInput {
  return { jobId: "83838383-1111-2222-3333-444444444444", creatorId: "creator-a", installId: "install-a", prompt: "A website for my strength coaching: small group classes and an 8 week program.", mode: "blank", options: { generation: "blank" }, budget: DEFAULT_JOB_BUDGET, startedAt: T0, spentUsd: 0, lastEventSeq: 0, ...over }
}
function depsOf(store: ReturnType<typeof memoryStore>, steps: Step[], extra: Partial<AgentDeps> = {}) {
  const model = scripted(steps, { id: "scripted" })
  let t = T0
  const deps: AgentDeps = {
    store,
    models: { plan: { provider: model, model: "plan-model", effort: "medium" }, loop: { provider: model, model: "loop-model" }, small: { provider: model, model: "small-model" }, ownKey: false },
    capabilities: async () => CAPS,
    now: () => (t += 1_000),
    ...extra,
  }
  return { deps, model }
}
/** Every tool answer the model was sent, by the call's id (call_<turn>_<n>, tests/ai-builder-agent-fixtures.ts). */
function answers(model: ReturnType<typeof scripted>, live: { role: string }[] = []): Map<string, string> {
  const out = new Map<string, string>()
  const read = (turns: readonly unknown[]) => {
    for (const t of turns as { role: string; results?: { id: string; output: string }[] }[]) if (t.role === "tool") for (const r of t.results ?? []) out.set(r.id, r.output)
  }
  for (const q of model.requests) read(q.turns)
  read(live)
  return out
}
const firstTurn = (model: ReturnType<typeof scripted>): string => {
  const t = model.requests[0]?.turns[0] as { content?: string } | undefined
  return String(t?.content ?? "")
}

/* A hero the old gates refused: a "banned" word and an em dash in its defaults, an indigo to violet gradient, an emoji. */
const TASTE_HERO = HERO.replace('"default": "Lift with a plan"', '"default": "Unlock your strength — seamless coaching \u{1F4AA}"').replace(".hx__kicker {", ".hx__band { background: linear-gradient(135deg, #6366f1, #8b5cf6); }\n.hx__kicker {")
const BROKEN_LIQUID = HERO.replace("{% if settings.kicker %}", "{% if settings.kicker %}{% if settings.heading %}")
const UNKNOWN_KEY = HERO.replace("{{ settings.heading }}", "{{ settings.headline_text }}")
const PLACEHOLDER = HERO.replace('"default": "Lift with a plan"', '"default": "Your heading goes here"')
const REMOTE = HERO.replace("</template>", '<script src="https://cdn.example.com/x.js"></script>\n</template>')
const HERO_PATH = "sections/ai_coach_hero.storelib"

const PLAN = [
  { key: "home", sections: ["Header", "Opening: who the coach is and the 8 week block", "Footer"] },
]

async function main() {
  /* ── 1. the prompt ─────────────────────────────────────────────────── */
  console.log("\n1. the prompt: platform knowledge in, design steering out")
  const REMOVED = [
    "senior designer-developer",
    "Never write:",
    "No em dashes",
    "No emoji as icons",
    "visual concept",
    "signatureMoves",
    "typeSystem",
    "COMPLETE SECTIONS",
    "TEMPLATE FIRST",
    "STARTING DIRECTIONS",
    "anti-slop",
    "anti slop",
    "cliché",
    "HOW THIS STUDIO DESIGNS",
    "NEVER THE EASY DEFAULT",
    "glassmorphism",
    "text on background at least 4.5:1",
    "ten sections",
  ]
  const tools = JSON.stringify(TOOL_LIST)
  check("the agent's system prompt holds none of the removed design steering", REMOVED.every((p) => !AGENT_SYSTEM.toLowerCase().includes(p.toLowerCase())), REMOVED.filter((p) => AGENT_SYSTEM.toLowerCase().includes(p.toLowerCase())))
  check("  nor do the tools it is offered", REMOVED.every((p) => !tools.toLowerCase().includes(p.toLowerCase())), REMOVED.filter((p) => tools.toLowerCase().includes(p.toLowerCase())))
  check("  it says the design is the model's own", /THE DESIGN IS YOURS/.test(AGENT_SYSTEM) && /nothing checks your taste/.test(AGENT_SYSTEM))
  check("  the classic planner's prompt holds none of it either", REMOVED.every((p) => !sitePlannerSystem().toLowerCase().includes(p.toLowerCase())) && REMOVED.every((p) => !sitePlannerSystem({ free: true }).toLowerCase().includes(p.toLowerCase())), REMOVED.filter((p) => sitePlannerSystem({ free: true }).toLowerCase().includes(p.toLowerCase())))
  /* Changed on purpose (round 85): carried whole with the site builder's own tool names in place of tools it does not have (forSiteBuilder). */
  const knowledge = forSiteBuilder(storelibKnowledge({ flow: "both" }))
  check("the system prompt carries the platform knowledge whole (one source: lib/storelib-ai/knowledge.ts)", AGENT_SYSTEM.includes(knowledge))
  check("  generated from the registries: every page template with its address and what it reads", PAGE_TEMPLATES.every((t) => knowledge.includes(`- ${t.key} (${t.title}, ${t.url}): ${t.reads}`)))
  check("  every data binding and every product kind", Object.keys(DATA_BINDINGS).every((k) => knowledge.includes(k)) && Object.keys(PRODUCT_KINDS).every((k) => knowledge.includes(k)))
  check("  every storefront hook", Object.values(STORELIB_HOOKS).every((h) => knowledge.includes(String(h))), Object.values(STORELIB_HOOKS).filter((h) => !knowledge.includes(String(h))))
  check("  every motion island", MOTION_ISLAND_KINDS.every((k) => knowledge.includes(`- ${k}:`)))
  const forTemplate = storelibKnowledge({ flow: "template", format: false })
  check("storelibKnowledge(opts) answers a string per flow (the export other surfaces read)", typeof forTemplate === "string" && forTemplate.includes("A SITE ON A STORELIB TEMPLATE") && !forTemplate.includes("A SITE WRITTEN AS ITS OWN COMPONENTS") && !forTemplate.includes("THE SECTION FILE FORMAT") && storelibKnowledge({ flow: "scratch" }).includes("A SITE WRITTEN AS ITS OWN COMPONENTS"))
  check("search_knowledge answers how the platform works, not design references", (await platformKnowledge()({ query: "how do product bindings work", limit: 3 })).length > 0 && storelibKnowledgeSearch("motion islands", 2).some((r) => r.id === "motion-islands"))
  check("  the starting template browser is not offered", !TOOL_LIST.some((t) => t.name === "list_templates") && !!TOOL_SPECS.list_templates)
  console.log(`  sizes: system prompt ${AGENT_SYSTEM.length} characters, tools ${tools.length}`)

  /* ── 2. taste is not judged ────────────────────────────────────────── */
  console.log("\n2. a component the design gate refused is saved now")
  const taste = validateFile(HERO_PATH, TASTE_HERO, { brief: "A website for my strength coaching" })
  check("a banned word, an em dash, an emoji and an indigo gradient: no error", errorsOf(taste).length === 0, errorsOf(taste))
  check("  the classic engine's copy check lets the same words through", placeholderIn("Unlock your strength — seamless coaching") === null)

  /* ── 3. what is wrong is still refused ─────────────────────────────── */
  console.log("\n3. what is wrong is still refused, with an answer to act on")
  const broken = errorsOf(validateFile(HERO_PATH, BROKEN_LIQUID))
  check("broken template code is refused (compile)", broken.some((i) => i.code.startsWith("compile")), broken)
  check("  the answer says the file was not saved and where", /did not compile/.test(broken[0]?.message ?? "") && /line|endif|if/i.test(broken[0]?.message ?? ""), broken[0]?.message)
  const unknown = errorsOf(validateFile(HERO_PATH, UNKNOWN_KEY))
  check("a setting the schema does not have is refused, by name", unknown.some((i) => i.code.startsWith("compile") && i.message.includes("headline_text")), unknown)
  check("an unfinished placeholder is still refused", errorsOf(validateFile(HERO_PATH, PLACEHOLDER)).length > 0 && placeholderIn("Lorem ipsum dolor sit amet") !== null)
  check("a remote script is still refused", errorsOf(validateFile(HERO_PATH, REMOTE)).length > 0)

  /* ── 4. from nothing: the store first, the plan the model's own ────── */
  console.log("\n4. a site from nothing, scripted model")
  const blank = memoryStore({ pages: { home: [] } })
  const heroId = () => ((blank.project.pages.home ?? []) as unknown as { id: string; type: string }[]).find((s) => s.type === "ai_coach_hero")?.id ?? "none"
  const b = depsOf(blank, [
    /* 1: a write before any plan; then a plan with no concept at all. */
    { calls: [["write_file", { path: HERO_PATH, content: TASTE_HERO }], ["report_progress", { phase: "plan", label: "Plan", design: "Black, one orange. Oswald capitals.", pages: PLAN, tasks: ["Header and footer", "Home"] }]] },
    /* 2: the taste hero, a broken file, the frame. */
    { calls: [["write_file", { path: HERO_PATH, content: TASTE_HERO }], ["write_file", { path: "sections/ai_broken.storelib", content: BROKEN_LIQUID.replace(/ai_coach_hero/g, "ai_broken") }], ["write_file", { path: "sections/ai_coach_header.storelib", content: HEADER }], ["write_file", { path: "sections/ai_coach_footer.storelib", content: FOOTER }]] },
    /* 3: place them; a setting that does not exist; an invented product id. */
    { calls: [["set_page_sections", { page: "home", sections: [{ id: "hd", type: "ai_coach_header", group: "header" }, { id: "hero", type: "ai_coach_hero", settings: { heading: "Lift with a plan", cta_url: "/products/8-week-strength-block" } }, { id: "ft", type: "ai_coach_footer", group: "footer" }] }]] },
    () => ({ calls: [["set_section_settings", { page: "home", sectionId: heroId(), settings: { headline: "Strong by spring" } }], ["set_section_settings", { page: "home", sectionId: heroId(), settings: { layout: "diagonal" } }], ["set_section_settings", { page: "home", sectionId: heroId(), settings: { layout: "stacked" } }], ["list_pages", { page: "home" }]] }),
    /* 5: finish with the task list still open. */
    { calls: [["finish", { summary: "Done." }]] },
  ])
  const blankJob = jobOf({})
  const br = await runAgentSlice(blankJob, null, b.deps, { deadline: T0 + 20 * 60_000, maxIterations: 5 })
  const ba = answers(b.model, br.live)
  const first = firstTurn(b.model)
  check("before it plans, the model has the store's real product: name, price, id, address", ["8 week strength block", "£120", "prod_8week", "/products/8-week-strength-block"].every((x) => first.includes(x)), first.slice(0, 1200))
  check("  its picture and what it says about itself", first.includes(PICTURE) && first.includes("Eight weeks of barbell work"))
  check("  the creator's own words come first, undiluted by a design brief", first.startsWith("THE REQUEST (the creator's words):\n" + blankJob.prompt) && REMOVED.every((p) => !first.toLowerCase().includes(p.toLowerCase())))
  check("  no template was poured into a site from nothing", (blank.project.pages.home ?? []).every((s: { type: string }) => s.type.startsWith("ai_")))
  check("a change before the plan is refused, and says what to send", /plan\.site_missing/.test(ba.get("call_1_0") ?? "") && /report_progress/.test(ba.get("call_1_0") ?? ""), ba.get("call_1_0"))
  check("a plan with no concept is accepted; the notes on the look are kept as written", /"ok":true/.test(ba.get("call_1_1") ?? "") && br.checkpoint.design === "Black, one orange. Oswald capitals." && br.checkpoint.sitePlan?.pages[0]?.key === "home", ba.get("call_1_1"))
  check("the component the design gate refused is saved", /"ok":true/.test(ba.get("call_2_0") ?? "") && !!blank.project.files[HERO_PATH], ba.get("call_2_0"))
  check("the broken component is not saved, and the answer says why", /"ok":false/.test(ba.get("call_2_1") ?? "") && /did not compile/.test(ba.get("call_2_1") ?? "") && !blank.project.files["sections/ai_broken.storelib"], ba.get("call_2_1"))
  check("a setting id the schema does not have: refused with the real ids", /settings\.nothing|settings\.unknown/.test(ba.get("call_4_0") ?? "") && /heading/.test(ba.get("call_4_0") ?? "") && /kicker/.test(ba.get("call_4_0") ?? ""), ba.get("call_4_0"))
  check("a choice the schema does not offer: refused with the choices", /settings\.option/.test(ba.get("call_4_1") ?? "") && /split/.test(ba.get("call_4_1") ?? "") && /stacked/.test(ba.get("call_4_1") ?? ""), ba.get("call_4_1"))
  check("  a choice it does offer is saved", /"ok":true/.test(ba.get("call_4_2") ?? "") && ((blank.project.pages.home ?? []) as unknown as { type: string; settings?: Record<string, unknown> }[]).find((s) => s.type === "ai_coach_hero")?.settings?.layout === "stacked", ba.get("call_4_2"))
  const page = ba.get("call_4_3") ?? ""
  check("list_pages with a page shows each section's values and what it can be set to", /Lift with a plan/.test(page) && /can_set/.test(page) && /split/.test(page), page.slice(0, 900))
  const fin = ba.get("call_5_0") ?? ""
  check("finish with steps still open is not taken as done: the open steps come back", br.status !== "complete" && /Header and footer/.test(fin), fin.slice(0, 900))

  /* The plan survives a resume: the next invocation starts from the checkpoint's digest. */
  const digest = resumeDigest(br.checkpoint as LoopCheckpoint)
  check("a resumed job is told its own plan, its notes and its open steps", /Black, one orange/.test(digest) && /home/.test(digest) && /Header and footer/.test(digest), digest.slice(0, 900))

  /* ── 5. from a template ────────────────────────────────────────────── */
  console.log("\n5. a site from a Storelib template (trainer), scripted model")
  const converted = await convertShopifyTheme(await JSZip.loadAsync(await composeTemplateZip("materia/trainer")), { fallbackName: "AI website" })
  if (converted.ok === false) throw new Error("the trainer template did not convert")
  const theme = converted.theme
  const sources = Object.fromEntries(Object.entries(theme.files).filter(([p]) => p.endsWith(".storelib"))) as Record<string, string>
  const home = (theme.pages.find((p) => p.page_key === "home")?.sections ?? []) as unknown as { id: string; type: string; group?: string; settings?: Record<string, unknown> }[]
  /* A home section with a line of sample words in a text setting of its schema. */
  const target = home.find((s) => !s.group && Object.entries(s.settings ?? {}).some(([k, v]) => typeof v === "string" && v.split(" ").length >= 4 && schemaInfo(s.type, sources)?.settings.some((f) => f.id === k && /text/.test(f.type))))
  if (!target) throw new Error("no home section with sample words")
  const info = schemaInfo(target.type, sources)
  const textId = Object.entries(target.settings ?? {}).find(([k, v]) => typeof v === "string" && v.split(" ").length >= 4 && info?.settings.some((f) => f.id === k && /text/.test(f.type)))?.[0] as string
  check("a theme section says which settings it has (it used to say none)", (info?.settings.length ?? 0) > 3, info?.settings.length)

  const shop = memoryStore({ files: sources, pages: Object.fromEntries(theme.pages.map((p) => [p.page_key, p.sections as never])), settings: JSON.parse(JSON.stringify(theme.settings)) })
  const shopify = (theme.settings as { shopify: Record<string, unknown> }).shopify
  const numberId = Object.entries(shopify).find(([, v]) => typeof v === "number")?.[0] as string
  const m = depsOf(shop, [
    { calls: [["list_pages", { page: "home" }], ["list_pages", { theme: true }], ["set_section_settings", { page: "home", sectionId: target.id, settings: { [textId]: "Strength coaching in small groups, written for your numbers" } }]] },
    { calls: [["report_progress", { phase: "plan", label: "Plan", pages: [{ key: "home", sections: ["Opening", "The 8 week block", "Contact"] }], tasks: [] }]] },
    { calls: [["set_section_settings", { page: "home", sectionId: target.id, settings: { [`${textId}_wrong`]: "x" } }], ["set_section_settings", { page: "home", sectionId: target.id, settings: { [textId]: "Strength coaching in small groups, written for your numbers" } }]] },
    { calls: [["set_tokens", { theme: { not_a_theme_setting: 4 } }], ["set_tokens", { theme: { [numberId]: shopify[numberId] === 0 ? 1 : 0 } }], ["set_tokens", { menus: { "main-menu": [{ title: "Programs", url: "/pages/no-such-page" }] } }], ["set_tokens", { menus: { "main-menu": [{ title: "The 8 week block", url: "/products/8-week-strength-block" }] } }]] },
    { calls: [["finish", { summary: "Done." }]] },
  ], { /* The theme's own Liquid is drawn by the preview renderer on the server (renderCheckForInstall), not by the in-memory one. */ renderCheck: async () => ({ ok: true, issues: [], htmlBytes: 1 }) })
  const tr = await runAgentSlice(jobOf({ mode: "theme", options: { generation: "theme", template: "trainer" } }), null, m.deps, { deadline: T0 + 20 * 60_000, maxIterations: 5 })
  const ma = answers(m.model, tr.live)
  const mfirst = firstTurn(m.model)
  check("before it plans, the model has the store's real product and its picture", ["8 week strength block", "prod_8week", PICTURE].every((x) => mfirst.includes(x)))
  check("  the site as installed: its sections by id, with what each says today", mfirst.includes("THE SITE NOW") && mfirst.includes(`[${target.id}] ${target.type}`), mfirst.slice(0, 600))
  check("  and that the template's words are samples to replace", /sample phrases across the site/.test(mfirst) && !/TEMPLATE FIRST/.test(mfirst))
  check("  the system prompt is the same one, so its cache is shared", m.model.requests[0].system === AGENT_SYSTEM && b.model.requests[0].system === AGENT_SYSTEM)
  const full = ma.get("call_1_0") ?? ""
  check("reading is open before the plan: a page in full, with setting ids and choices", /can_set/.test(full) && full.includes(target.id) && full.includes(textId), full.slice(0, 600))
  check("  and the theme's own settings", (ma.get("call_1_1") ?? "").includes(numberId), (ma.get("call_1_1") ?? "").slice(0, 400))
  check("  a change before the plan is refused", /plan\.site_missing/.test(ma.get("call_1_2") ?? ""), ma.get("call_1_2"))
  check("a wrong setting id on a theme section: refused with the real ids", /settings\.(nothing|unknown)/.test(ma.get("call_3_0") ?? "") && (ma.get("call_3_0") ?? "").includes(textId), ma.get("call_3_0"))
  const after = (shop.project.pages.home as unknown as { id: string; settings?: Record<string, unknown> }[]).find((s) => s.id === target.id)
  check("the real id is written", after?.settings?.[textId] === "Strength coaching in small groups, written for your numbers", ma.get("call_3_1"))
  check("a theme setting the theme does not have is refused", /"ok":false/.test(ma.get("call_4_0") ?? "") && /not_a_theme_setting/.test(ma.get("call_4_0") ?? ""), ma.get("call_4_0"))
  const shopifyNow = (shop.project.settings as { shopify?: Record<string, unknown> }).shopify ?? {}
  check("a real theme setting is changed", /"ok":true/.test(ma.get("call_4_1") ?? "") && shopifyNow[numberId] !== shopify[numberId], ma.get("call_4_1"))
  check("a menu link to a page the site does not have is refused, with the addresses it has", /menu\.link/.test(ma.get("call_4_2") ?? "") && /no-such-page/.test(ma.get("call_4_2") ?? ""), ma.get("call_4_2"))
  check("a menu link to a real product is saved", /"ok":true/.test(ma.get("call_4_3") ?? ""), ma.get("call_4_3"))
  const mfin = ma.get("call_5_0") ?? ""
  check("finish is refused while the template's sample words are on a page", tr.status !== "complete" && /template\.sample_copy/.test(mfin), mfin.slice(0, 900))
  check("  the refusal names sections to rewrite", /home › /.test(mfin) && /set_section_settings/.test(mfin) && /sample/i.test(mfin), mfin)

  /* ── 6. the brief, measured ─────────────────────────────────────────── */
  console.log("\n6. sizes")
  const scratchBrief = briefMessage({ job: blankJob, caps: CAPS, pages: [{ key: "home", sections: [] }], files: [] })
  console.log(`  first turn: from nothing ${first.length} characters, from the trainer template ${mfirst.length}`)
  check("the store's data is the same text in both flows (storeDataBrief)", scratchBrief.includes(storeDataBrief(CAPS)) && mfirst.includes(storeDataBrief(CAPS)))

  /* ── 7. who answers the repairs ────────────────────────────────────── */
  console.log("\n7. model routing")
  check("verify and repair turns are answered by the build model, not the smaller loop model", roleKind("repair") === "write" && roleKind("verify") === "write" && roleKind("build") === "write" && roleKind("plan") === "plan")

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
