/**
 * ROUND 85: THE AI PATHS WHEN THE MODEL SERVICE MISBEHAVES
 * ========================================================
 * Rounds 83, 84 and 31 rewrote Storelib's AI. This drives each path with a
 * scripted model (no real model is called) through what a real service does
 * on a bad day, and holds the finish checks to the tool calls they name.
 *
 *   1. a turn cut off at max_tokens inside a tool call: the half written call
 *      is never run (the site builder, the Sites agent)
 *   2. every tool a surface is told to call is one it has
 *   3. an edit job whose change is a menu, a page's search text or the theme's
 *      settings is a change: never "Nothing was changed"
 *   4. a model call cut short by the invocation's own deadline is not the
 *      service failing: it does not end the job, and the next call waits for
 *      an invocation with the time the last one needed
 *   5. Ask AI building another page while the creator saves that page in a
 *      second tab: the creator's save is not written over
 *   6. Ask AI keeps no taste gate or banned list: its review holds facts only,
 *      and its prompt shows the page's own values without a rule to match them
 */

/**
 * A database for page-builder-server: store_theme_pages rows with updated_at, filters honoured on update, and an
 * `onBackup` hook that runs while the backup is taken (the window between the AI's read and its write).
 */
function pagesDb(rows: { page_key: string; sections: unknown; draft_sections: unknown; updated_at: string }[], onBackup: () => void) {
  let backups = 0
  const query = (table: string) => {
    const filters: [string, unknown][] = []
    let op: "select" | "update" | "insert" = "select"
    let patch: Record<string, unknown> = {}
    let selected = false
    const run = (): { data: unknown; error: unknown } => {
      if (table === "store_theme_pages") {
        const match = (r: Record<string, unknown>) => filters.every(([k, v]) => k === "install_id" || r[k] === v)
        if (op === "update") {
          const hit = rows.filter(match)
          for (const r of hit) Object.assign(r, patch, { updated_at: `t${Date.now()}${Math.random()}` })
          return { data: selected ? hit.map((r) => ({ ...r })) : null, error: null }
        }
        if (op === "insert") {
          if (rows.some((r) => r.page_key === patch.page_key)) return { data: null, error: { message: "duplicate key", code: "23505" } }
          rows.push(Object.assign({}, patch, { updated_at: "t-new" }) as never)
          return { data: selected ? [{ ...patch }] : null, error: null }
        }
        return { data: rows.filter(match).map((r) => ({ ...r })), error: null }
      }
      if (table === "store_theme_backups" && op === "insert") {
        backups++
        onBackup()
        return { data: { id: `b${backups}`, install_id: "install-a", label: "x", source: "ai", created_at: "now" }, error: null }
      }
      return { data: op === "select" ? [] : null, error: null }
    }
    const b: Record<string, unknown> = {
      select: () => ((selected = op !== "select" ? true : selected), b),
      eq: (k: string, v: unknown) => (filters.push([k, v]), b),
      in: () => b,
      is: () => b,
      order: () => b,
      limit: () => b,
      range: () => b,
      neq: () => b,
      lt: () => b,
      not: () => b,
      delete: () => ((op = "update"), (patch = {}), b),
      update: (p: Record<string, unknown>) => ((op = "update"), (patch = p), b),
      insert: (p: Record<string, unknown>) => ((op = "insert"), (patch = p), b),
      maybeSingle: async () => {
        const r = run()
        return { ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data }
      },
      single: async () => {
        const r = run()
        return { ...r, data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data }
      },
      then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, bad),
    }
    return b
  }
  return { from: query }
}
import * as esbuild from "esbuild"
import { runAgentSlice } from "@/lib/ai-builder/agent/loop"
import { memoryStore } from "@/lib/ai-builder/agent/memory-store"
import type { AgentDeps, AgentJobInput } from "@/lib/ai-builder/agent/ports"
import { DEFAULT_JOB_BUDGET } from "@/lib/ai-builder/types"
import { agentLoop, type LoopResult } from "@/lib/sites/agent/loop"
import { ProjectWorkspace } from "@/lib/sites/agent/tools"
import { blankProject } from "@/lib/sites/starter"
import type { AgentEvent, AgentProvider, AgentTurn, ProviderRequest, ProviderTurn } from "@/lib/sites/agent/types"
import { CAPS, CONCEPT, FOOTER, HEADER, HERO, scripted, type Step } from "./ai-builder-agent-fixtures"
import { createToolSet } from "@/lib/ai-builder/agent/tools-impl"
import { newCheckpoint } from "@/lib/ai-builder/agent/state"
import { runTool, verify } from "@/lib/ai-builder/agent/loop"
import { AGENT_SYSTEM } from "@/lib/ai-builder/agent/prompts"
import { TOOL_LIST } from "@/lib/ai-builder/agent/tool-specs"
import { platformKnowledge } from "@/lib/ai-builder/agent/knowledge"
import { AGENT_TOOL_NAMES } from "@/lib/ai-builder/types"
import { referenceTopics, sharedKnowledge } from "@/lib/agent-access/reference"
import { sitePages } from "@/lib/website-builder/agent/page-builder-server"
import { schemaMapFor } from "@/lib/website-builder/agent/schemas"
import { reviewSections } from "@/lib/website-builder/agent/review"
import { describeHouseStyle, readHouseStyle } from "@/lib/website-builder/agent/house-style"
import { buildSection } from "@/lib/website-builder/agent/operations"
import { readFileSync } from "node:fs"
import { describePatterns } from "@/lib/storelib-ai/patterns"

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

const T0 = Date.UTC(2026, 11, 9, 9, 0, 0)
const HERO_PATH = "sections/ai_coach_hero.storelib"
function jobOf(over: Partial<AgentJobInput> = {}): AgentJobInput {
  return { jobId: "85858585-1111-2222-3333-444444444444", creatorId: "creator-a", installId: "install-a", prompt: "A website for my strength coaching.", mode: "blank", options: { generation: "blank" }, budget: DEFAULT_JOB_BUDGET, startedAt: T0, spentUsd: 0, lastEventSeq: 0, ...over }
}
function depsOf(store: ReturnType<typeof memoryStore>, steps: Step[], extra: Partial<AgentDeps> = {}) {
  const model = scripted(steps, { id: "scripted" })
  let t = T0
  const deps: AgentDeps = { store, models: { plan: { provider: model, model: "plan-model", effort: "medium" }, loop: { provider: model, model: "loop-model" }, small: { provider: model, model: "small-model" }, ownKey: false }, capabilities: async () => CAPS, now: () => (t += 1_000), ...extra }
  return { deps, model }
}

/** Every assistant tool call in a conversation has its answer in the next tool turn: anything else is a 400 from the API. */
function pairedCalls(turns: readonly AgentTurn[]): boolean {
  for (let i = 0; i < turns.length; i++) {
    const t = turns[i]
    if (t.role !== "assistant" || !t.toolCalls?.length) continue
    const next = turns[i + 1]
    if (!next || next.role !== "tool") return false
    const ids = new Set(next.results.map((r) => r.id))
    if (!t.toolCalls.every((c) => ids.has(c.id))) return false
    /* And the replayed blocks carry no tool_use the conversation does not answer. */
  }
  for (let i = 0; i < turns.length; i++) {
    const t = turns[i]
    if (t.role !== "assistant" || !Array.isArray(t.raw)) continue
    const uses = (t.raw as { type?: string; id?: string }[]).filter((b) => b.type === "tool_use").map((b) => b.id)
    if (!uses.length) continue
    const next = turns[i + 1]
    if (!next || next.role !== "tool") return false
    const ids = new Set(next.results.map((r) => r.id))
    if (!uses.every((id) => ids.has(id as string))) return false
  }
  return true
}

function answers(model: ReturnType<typeof scripted>): Map<string, string> {
  const out = new Map<string, string>()
  for (const q of model.requests) for (const t of q.turns as { role: string; results?: { id: string; output: string }[] }[]) if (t.role === "tool") for (const r of t.results ?? []) out.set(r.id, r.output)
  return out
}

async function drain(loop: AsyncGenerator<AgentEvent, LoopResult>): Promise<{ events: AgentEvent[]; result: LoopResult }> {
  const events: AgentEvent[] = []
  for (;;) {
    const step = await loop.next()
    if (step.done) return { events, result: step.value as LoopResult }
    events.push(step.value as AgentEvent)
  }
}

type SitesStep = { text?: string; calls?: [string, Record<string, unknown>][]; stop?: ProviderTurn["stop"]; throws?: unknown }
function sitesModel(steps: SitesStep[]): AgentProvider & { requests: ProviderRequest[] } {
  let i = 0
  const self = {
    id: "scripted-sites",
    requests: [] as ProviderRequest[],
    async complete(req: ProviderRequest): Promise<ProviderTurn> {
      self.requests.push({ ...req, turns: [...req.turns] })
      const step = steps[i++] ?? { text: "Done." }
      if (step.throws) throw step.throws
      const toolCalls = (step.calls ?? []).map(([name, args], n) => ({ id: `s_${i}_${n}`, name, argumentsJson: JSON.stringify(args) }))
      return {
        text: step.text ?? "",
        toolCalls,
        raw: [...(step.text ? [{ type: "text", text: step.text }] : []), ...toolCalls.map((c) => ({ type: "tool_use", id: c.id, name: c.name, input: JSON.parse(c.argumentsJson) }))],
        usage: { inputTokens: 2_000, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 400 },
        stop: step.stop ?? (toolCalls.length ? "tool_calls" : "done"),
      }
    },
  }
  return self
}

const GOOD_APP = `export default function App() {\n  return <h1>Rebuilt</h1>\n}\n`

async function main() {
  /* ── 1. cut off inside a tool call ─────────────────────────────────── */
  console.log("\n1. a turn cut off at max_tokens: its half written tool call is never run")
  {
    /* A page of three sections; the cut off call lists one of them (its array was still being written). */
    const store = memoryStore({ files: { [HERO_PATH]: HERO }, pages: { home: [0, 1, 2].map((n) => ({ id: `hero_${n}`, type: "ai_coach_hero", name: "Hero", settings: {}, blocks: [] })) as never } })
    const { deps, model } = depsOf(store, [
      { calls: [["report_progress", { phase: "plan", label: "Plan", pages: [{ key: "home", sections: ["Opening"] }], tasks: [] }]] },
      { calls: [["set_page_sections", { page: "home", sections: [{ type: "ai_coach_hero" }] }]], stop: "length" },
      { calls: [["finish", { summary: "Stopped here." }]] },
    ])
    const r = await runAgentSlice(jobOf(), null, deps, { deadline: T0 + 10 * 60_000, maxIterations: 3 })
    check("site builder: the half written page list was not applied (home keeps its three sections)", (store.project.pages.home ?? []).length === 3, (store.project.pages.home ?? []).length)
    const after = model.requests[2]
    const told = JSON.stringify(after?.turns.slice(-1) ?? [])
    check("  the model is told its reply was cut off and nothing of it ran", /cut off/i.test(told) && /(none|nothing) of (it|its)/i.test(told), told.slice(0, 400))
    check("  the conversation it is sent next answers every tool call it carries", pairedCalls(after?.turns ?? []), after?.turns.map((t) => t.role))
    check("  the job carries on (it is not ended by the cut off)", r.status === "running" || r.status === "failed" || r.status === "partial", r.status)
  }
  {
    const workspace = new ProjectWorkspace(blankProject("Cut"))
    const before = workspace.files["src/App.tsx"]
    const provider = sitesModel([
      { calls: [["write_file", { path: "src/App.tsx", content: "export default function App() {\n  return <h1>Reb" }]], stop: "length" },
      { calls: [["write_file", { path: "src/App.tsx", content: GOOD_APP }]] },
      { calls: [["run_build", {}]] },
      { text: "Rebuilt the page." },
    ])
    const { result } = await drain(agentLoop({ provider, model: "test-model", prompt: "rebuild the page", workspace, esbuild, maxTurns: 8 }))
    const second = provider.requests[1]
    check("Sites agent: the cut off write_file was not run (the next request still sees the old file untouched)", !JSON.stringify(second?.turns ?? []).includes("Wrote src/App.tsx") && provider.requests.length >= 2, second?.turns.map((t) => t.role))
    check("  the model is told it was cut off", /cut off/i.test(JSON.stringify(second?.turns.slice(-1) ?? [])), JSON.stringify(second?.turns.slice(-1) ?? []).slice(0, 300))
    check("  the conversation it is sent next answers every tool call it carries", pairedCalls(second?.turns ?? []))
    check("  the run still ends with the whole file", workspace.files["src/App.tsx"] === GOOD_APP && before !== GOOD_APP && result.status === "succeeded", { status: result.status, message: result.message })
  }

  {
    /* A reply cut off at the output limit with words and no tool call is not the model saying it is done. */
    const workspace = new ProjectWorkspace(blankProject("Cut"))
    const provider = sitesModel([
      { calls: [["write_file", { path: "src/App.tsx", content: GOOD_APP }]] },
      { calls: [["run_build", {}]] },
      { text: "Rebuilt the page. Next I will add the header with", stop: "length" },
      { text: "Rebuilt the page and added the header." },
    ])
    const { result } = await drain(agentLoop({ provider, model: "test-model", prompt: "rebuild the page", workspace, esbuild, maxTurns: 8 }))
    const fourth = provider.requests[3]
    check("Sites agent: text cut off at the limit is not taken as done; it is asked to go on", provider.requests.length === 4 && /cut off/i.test(JSON.stringify(fourth?.turns.slice(-1) ?? [])), { requests: provider.requests.length, last: JSON.stringify(fourth?.turns.slice(-1) ?? []).slice(0, 300) })
    check("  the run ends on the reply that finished", result.status === "succeeded" && result.message === "Rebuilt the page and added the header.", { status: result.status, message: result.message })
    const twice = sitesModel([
      { calls: [["write_file", { path: "src/App.tsx", content: GOOD_APP }]] },
      { calls: [["run_build", {}]] },
      { text: "Rebuilt the page and", stop: "length" },
      { text: "Rebuilt the page and the", stop: "length" },
      { text: "never sent" },
    ])
    const second = await drain(agentLoop({ provider: twice, model: "test-model", prompt: "rebuild the page", workspace: new ProjectWorkspace(blankProject("Cut")), esbuild, maxTurns: 8 }))
    check("  asked once: a second cut in a row ends the run on what it said", twice.requests.length === 4 && second.result.status === "succeeded", { requests: twice.requests.length, status: second.result.status })
  }

  /* ── 2. the tools each surface is told about ─────────────────────────── */
  console.log("\n2. what a surface reads names only tools it has")
  {
    /* The editor assistant's tools, which the shared platform text was written for. */
    const ASK_ONLY = ["read_menus", "edit_menu", "read_blog", "add_block", "remove_block", "update_section", "read_section", "build_page", "make_picture", "read_section_code"]
    const words = (t: string) => new Set([...t.matchAll(/\b([a-z]+_[a-z_]+)\b/g)].map((m) => m[1]))
    const own = new Set<string>(AGENT_TOOL_NAMES)
    const told = words(AGENT_SYSTEM + JSON.stringify(TOOL_LIST))
    check("site builder: its system prompt names no editor assistant tool", ASK_ONLY.every((w) => !told.has(w) || own.has(w)), ASK_ONLY.filter((w) => told.has(w) && !own.has(w)))
    const search = platformKnowledge()
    const found = new Set<string>()
    for (const q of ["header and footer", "blog posts list", "theme block nested group", "own cart drawer", "menu", "whole site"]) for (const e of await search({ query: q, limit: 8 })) for (const w of words(e.body)) found.add(w)
    check("  nor does any search_knowledge answer", ASK_ONLY.every((w) => !found.has(w) || own.has(w)), ASK_ONLY.filter((w) => found.has(w) && !own.has(w)))
    check("  the menu sentence names set_menu, the nested block sentence set_section_blocks", found.has("set_menu") && found.has("set_section_blocks"))
    const outside = words(sharedKnowledge() + referenceTopics().map((t) => t.text()).join("\n"))
    check("external agents: the reference names no editor assistant tool", !["read_menus", "edit_menu", "read_blog"].some((w) => outside.has(w)), ["read_menus", "edit_menu", "read_blog"].filter((w) => outside.has(w)))
  }

  /* ── 3. an edit that changed settings, a menu or search text ─────────── */
  console.log("\n3. Edit with AI: a change made with set_menu, set_seo or set_tokens is a change")
  for (const [label, call] of [
    ["set_menu", ["set_menu", { handle: "main-menu", links: [{ title: "Shop", url: "/products" }] }]],
    ["set_seo", ["set_seo", { page: "home", title: "Iron and Chalk strength coaching", description: "Barbell coaching in small groups." }]],
    ["set_tokens", ["set_tokens", { tokens: { colors: { background: "#ffffff", surface: "#f4f4f2", text: "#111111", muted: "#555555", accent: "#1f7a4d", accentText: "#ffffff", border: "#dddddd" } } }]],
  ] as [string, [string, Record<string, unknown>]][]) {
    const store = memoryStore({ files: { [HERO_PATH]: HERO }, pages: { home: [{ id: "hero_1", type: "ai_coach_hero", name: "Hero", settings: {}, blocks: [] }] as never } })
    const { deps, model } = depsOf(store, [{ calls: [call] }, { calls: [["finish", { summary: `Done with ${label}.` }]] }, { calls: [["finish", { summary: `Done with ${label}.` }]] }])
    const r = await runAgentSlice(jobOf({ edit: true, mode: "theme", prompt: "Change it." }), null, deps, { deadline: T0 + 10 * 60_000, maxIterations: 4 })
    const first = answers(model).get("call_1_0") ?? ""
    check(`${label}: the tool answered ok`, /"ok":true/.test(first), first.slice(0, 300))
    check(`  the job is not ended as "Nothing was changed"`, r.status !== "failed" && !/Nothing was changed/.test(r.summary ?? "") && !JSON.stringify(model.requests.map((q) => q.turns.slice(-1))).includes("NOTHING HAS CHANGED"), { status: r.status, summary: r.summary })
  }

  /* ── 4. the invocation's deadline is not the service failing ─────────── */
  console.log("\n4. a call cut short by the invocation's own deadline")
  {
    const store = memoryStore()
    let calls = 0
    /* A model that answers only after the invocation is over: every call is aborted by the deadline. */
    const slow: AgentProvider = {
      id: "slow",
      async complete(req: ProviderRequest): Promise<ProviderTurn> {
        calls++
        return await new Promise<ProviderTurn>((_, reject) => {
          const sig = req.signal
          if (sig?.aborted) return reject(sig.reason)
          sig?.addEventListener("abort", () => reject(sig.reason ?? new Error("This operation was aborted")), { once: true })
        })
      },
    }
    const deps: AgentDeps = { store, models: { plan: { provider: slow, model: "plan-model" }, loop: { provider: slow, model: "loop-model" }, small: { provider: slow, model: "small-model" }, ownKey: false }, capabilities: async () => CAPS }
    const budget = { ...DEFAULT_JOB_BUDGET, callReserveMs: 1_000 }
    let saved: Awaited<ReturnType<typeof runAgentSlice>>["checkpoint"] | null = null
    const statuses: string[] = []
    const errors: unknown[] = []
    const started = Date.now()
    /* AbortSignal.timeout does not hold the process open; this does, while the calls wait for it. */
    const keep = setInterval(() => undefined, 1_000)
    for (let i = 0; i < 3; i++) {
      const r = await runAgentSlice(jobOf({ budget, startedAt: started }), saved, deps, { deadline: Date.now() + 1_500, maxIterations: 1 })
      statuses.push(r.status)
      errors.push(...r.events.filter((e) => e.kind === "error"))
      saved = r.checkpoint
    }
    check("three calls cut by the deadline do not end the job as failed", statuses.every((x) => x === "running"), statuses)
    check("  none is reported as the AI service failing", errors.length === 0, errors)
    check("  the provider failure count stays at zero", (saved as { failures?: number } | null)?.failures === 0, (saved as { failures?: number } | null)?.failures)
    /* The next invocation has less time than the last call needed: it starts no call, and waits for a fresh one. */
    const before = calls
    const r = await runAgentSlice(jobOf({ budget, startedAt: started }), saved, deps, { deadline: Date.now() + 1_500, maxIterations: 1 })
    clearInterval(keep)
    check("  an invocation with less time than the call needed starts no call", calls === before && r.status === "running", { calls: calls - before, status: r.status })
  }

  /* ── 5. the creator saves the page Ask AI is building ──────────────── */
  console.log("\n5. Ask AI builds a page while the creator saves that page in another tab")
  {
    const header = { id: "header", type: "header", settings: {}, blocks: [] }
    const footer = { id: "footer", type: "footer", settings: {}, blocks: [] }
    const theirs = [header, { id: "rich_text_mine", type: "rich_text", settings: { heading: "Our story, in my words" }, blocks: [] }, footer]
    const rows = [
      { page_key: "home", sections: [header, footer], draft_sections: null, updated_at: "t0" },
      { page_key: "about", sections: [header, footer], draft_sections: null, updated_at: "t1" },
    ]
    /* While the AI takes its backup, the creator's save of "about" lands (the editor's own conditional write). */
    const db = pagesDb(rows, () => {
      const about = rows.find((r) => r.page_key === "about")!
      about.draft_sections = theirs
      about.updated_at = "t-creator"
    })
    const pages = sitePages(db as never, "install-a", "home")
    const r = await pages.build({ page: "about", sections: [{ type: "rich_text", settings: { heading: "About the studio" } }] }, schemaMapFor({}))
    const about = rows.find((x) => x.page_key === "about")!
    check("the creator's save is still the draft (the AI did not write over it)", JSON.stringify(about.draft_sections).includes("Our story, in my words"), JSON.stringify(about.draft_sections).slice(0, 300))
    check("  the AI is told the page changed and to build it again", r.ok === false && /changed/i.test(r.text), r.text)
    const again = await pages.build({ page: "about", sections: [{ type: "rich_text", settings: { heading: "About the studio" } }] }, schemaMapFor({}))
    check("  built again from the creator's version, it lands and keeps their section", again.ok === true && JSON.stringify(about.draft_sections).includes("About the studio") && JSON.stringify(about.draft_sections).includes("Our story, in my words"), { ok: again.ok, text: again.text.slice(0, 200), draft: JSON.stringify(about.draft_sections).slice(0, 400) })
  }

  /* ── 6. no taste gate left on Ask AI ─────────────────────────────────── */
  console.log("\n6. Ask AI: no banned words, house style or item counts held")
  {
    const faq = buildSection("faq-1", "faq")!
    faq.blocks = (faq.blocks ?? []).slice(0, 1)
    faq.settings.heading = "Elevate your mornings \u2014 seamless coffee"
    const hero = buildSection("hero-1", "hero")!
    const cta = buildSection("cta-1", "cta")!
    const state = { sections: [hero, faq, cta], settings: {} }
    const findings = reviewSections({ state, touched: ["faq-1"], added: ["faq-1"], filled: ["faq-1"], written: { "faq-1": ["heading"] } })
    check("a word from the old banned list, an em dash and one item are not findings", !findings.some((f) => /copy rules|entr(y|ies) in it|vertical rhythm|same colour/.test(f.message)), findings.map((f) => f.message.slice(0, 120)))
    const placeholder = reviewSections({ state: { sections: [hero, { ...faq, settings: { ...(faq.settings as Record<string, unknown>), heading: "Your headline here" } }, cta], settings: {} }, touched: ["faq-1"], added: [], written: { "faq-1": ["heading"] } })
    check("  a placeholder is still a finding (a fact)", placeholder.some((f) => /placeholder/.test(f.message)), placeholder.map((f) => f.message.slice(0, 120)))
    const style = describeHouseStyle(readHouseStyle({ sections: [hero, buildSection("faq-2", "faq")!, cta], settings: {} }))
    check("  the page's own values are shown with no rule attached", !/Never use an em dash|Match it|Stay on those values|Reuse these/.test(style), style)
    const loop = readFileSync("lib/website-builder/agent/loop.ts", "utf8")
    const gone = ["MATCH THE PAGE YOU ARE ON", "A WHOLE PAGE IS AN ORDER, NOT A PILE", "NOT DECORATION", "a section a designer would ship", "FINISHED MEANS"]
    check("  the Ask AI prompt carries none of the removed design lines", gone.every((g) => !loop.includes(g)), gone.filter((g) => loop.includes(g)))
  }

  /* ── 7. read_design_patterns answers which built-in type draws a part, not how it should look ── */
  console.log("\n7. read_design_patterns: which built-in types draw it, no recipe for the look")
  {
    const all = describePatterns()
    const taste = ["generous whitespace", "huge display heading", "Asymmetric grid", "hover that lifts the row", "Your own:", "no second button", "small refined heading", "under a hairline", "Heading size 9 to 13"]
    check("no look recipe in what the tool returns", taste.every((t) => !all.includes(t)), taste.filter((t) => all.includes(t)))
    check("  the built-in types that draw each part are still named", /hero_immersive: Immersive hero\..*\n  Built in: hero_media/.test(all))
    check("  a fact about where content comes from stays", /products come from the store/.test(all))
    const cs = readFileSync("lib/website-builder/agent/creative-section.ts", "utf8")
    const pt = readFileSync("lib/storelib-ai/patterns.ts", "utf8")
    check("  the unused look defaults are gone (DESIGN_CRAFT, DESIGN_RUBRIC, DESIGN_DEFAULTS)", !/export const DESIGN_(CRAFT|RUBRIC)/.test(cs) && !/export const DESIGN_DEFAULTS/.test(pt))
  }

  /* ── 8. each finish code's own suggested fix clears it ───────────────── */
  console.log("\n8. a finish check's suggested fix, run as written, clears that check")
  {
    const store = memoryStore({
      files: { [HERO_PATH]: HERO, "sections/ai_coach_header.storelib": HEADER, "sections/ai_coach_footer.storelib": FOOTER },
      pages: {
        home: [],
        about: [{ id: "ab", type: "ai_coach_hero", name: "Hero", settings: { heading: "Your heading here", kicker: "Every block only $49", photo_alt: "x" }, blocks: [] }],
      } as never,
      settings: {},
    })
    const { deps } = depsOf(store, [])
    const cp = { ...newCheckpoint(), concept: CONCEPT as never, sitePlan: { pages: [] } as never, filesTouched: [HERO_PATH], pagesTouched: ["home", "about"], caps: CAPS }
    const job = jobOf()
    const tools = createToolSet({ job, deps, cp, emit: () => undefined, onFinish: async () => ({ ok: true }), setPhase: () => undefined })
    const before = await verify(job, deps, cp)
    const codes = ["page.empty", "copy.placeholder", "truth.price"]
    check("the three checks are raised on this site", codes.every((c) => before.some((i) => i.code === c)), before.map((i) => i.code))
    /* Each fix is read out of the message itself: the tool, then the page and section it names. */
    for (const code of codes) {
      const issue = before.find((i) => i.code === code)
      if (!issue) continue
      const tool = /\b(set_page_sections|set_section_settings)\b/.exec(issue.message)?.[1] ?? ""
      const page = /page "([^"]+)"/.exec(issue.message)?.[1] ?? /The page (\w+)/.exec(issue.message)?.[1] ?? ""
      const sectionId = /sectionId "([^"]+)"/.exec(issue.message)?.[1] ?? ""
      const settingId = / "(\w+)" (?:still says|says)/.exec(issue.message)?.[1] ?? ""
      const args =
        tool === "set_page_sections"
          ? { page, sections: [{ type: "ai_coach_hero", settings: { heading: "Lift with a plan", photo_alt: "x" } }] }
          : { page, sectionId, settings: { [settingId]: settingId === "heading" ? "Lift with a plan" : "Small groups, a written plan" } }
      const out = await runTool(tools, tool, JSON.stringify(args), () => undefined)
      const after = await verify(job, deps, cp)
      const still = after.filter((i) => i.code === code)
      check(`  ${code}: ${tool} as the message says clears it`, !!tool && still.length === 0, { tool, args, out: out.slice(0, 200), still: still.map((i) => i.message.slice(0, 160)) })
    }
  }

  /* The whole site checks, each fixed with the tool and the arguments its own message names. */
  {
    const store = memoryStore({
      files: { [HERO_PATH]: HERO, "sections/ai_coach_header.storelib": HEADER, "sections/ai_coach_footer.storelib": FOOTER },
      pages: {
        home: [{ id: "h1", type: "ai_coach_hero", name: "Hero", settings: { photo_alt: "x" }, blocks: [] }],
        about: [{ id: "ab", type: "ai_coach_hero", name: "Hero", settings: { photo_alt: "x" }, blocks: [] }],
      } as never,
      settings: {},
    })
    const { deps } = depsOf(store, [])
    const cp = { ...newCheckpoint(), concept: CONCEPT as never, sitePlan: { pages: [] } as never, filesTouched: [HERO_PATH], pagesTouched: ["home", "about"], caps: CAPS }
    const job = jobOf()
    const tools = createToolSet({ job, deps, cp, emit: () => undefined, onFinish: async () => ({ ok: true }), setPhase: () => undefined })
    const msg = async (code: string) => (await verify(job, deps, cp)).find((i) => i.code === code)?.message ?? ""
    const steps: { before?: () => Promise<unknown>; codes: string[]; says: RegExp; tool: string; args: Record<string, unknown>[] }[] = [
      /* "Write one ... and place it on home with group "header"" (the files are written; placing them is the step). */
      { codes: ["site.header_own", "site.footer_own", "site.need_cart"], says: /place it on home with group "header"/, tool: "set_page_sections", args: [{ page: "home", sections: [{ type: "ai_coach_header", group: "header" }, { id: "h1", type: "ai_coach_hero" }, { type: "ai_coach_footer", group: "footer" }] }] },
      /* "set_seo { "page": "<key>", "title", "description" }" for each page */
      { codes: ["site.seo_missing"], says: /set_seo \{ "page": "<key>", "title"/, tool: "set_seo", args: ["home", "about"].map((page) => ({ page, title: `Iron and Chalk ${page}`, description: "Strength coaching in small groups, with a written plan." })) },
      /* "Use one of list_capabilities' pages" for a button's link, and "link its address from a button" to sell the service */
      { codes: ["render.broken_link", "site.need_sell_service"], says: /link its address from a button/, tool: "set_section_settings", args: [{ page: "home", sectionId: "h1", settings: { cta_url: "/products/8-week-strength-block" } }, { page: "about", sectionId: "ab", settings: { cta_url: "/" } }] },
    ]
    for (const step of steps) {
      await step.before?.()
      const said = (await Promise.all(step.codes.map(msg))).join(" ")
      const raised = (await Promise.all(step.codes.map(msg))).every(Boolean)
      const outs: string[] = []
      for (const a of step.args) outs.push(await runTool(tools, step.tool, JSON.stringify(a), () => undefined))
      const left = (await verify(job, deps, cp)).filter((i) => step.codes.includes(i.code))
      check(`  ${step.codes.join(", ")}: ${step.tool} as the message says clears ${step.codes.length === 1 ? "it" : "them"}`, raised && step.says.test(said) && left.length === 0, { raised, said: said.slice(0, 300), outs: outs.map((o) => o.slice(0, 160)), left: left.map((i) => i.message.slice(0, 200)) })
    }
  }

  /* ── 9. the edit a job reserved is given back when it fails having made nothing ── */
  console.log("\n9. a long job that fails having made nothing gives its AI edit back (once the column exists)")
  {
    const jobsMod = (await import("@/lib/ai-usage/job-reservation").catch(() => null)) as null | typeof import("@/lib/ai-usage/job-reservation")
    check("there is a way to remember and give back a job's reservation", !!jobsMod?.rememberJobReservation && !!jobsMod?.refundJobEdit)
    if (jobsMod) {
      const { rememberJobReservation, refundJobEdit, JOB_RESERVATION_COLUMN, reservationRef } = jobsMod
      /* A Supabase-shaped fake of ai_site_jobs, with or without the column. */
      const fake = (withColumn: boolean) => {
        const row: Record<string, unknown> = { id: "job-1", creator_id: "creator-a" }
        const rpcs: { fn: string; args: Record<string, unknown> }[] = []
        const missing = { code: "42703", message: `column ai_site_jobs.${JOB_RESERVATION_COLUMN} does not exist` }
        const db = {
          rpcs,
          row,
          rpc: async (fn: string, args: Record<string, unknown>) => (rpcs.push({ fn, args }), { data: null, error: null }),
          from: () => {
            let patch: Record<string, unknown> | null = null
            let cols = ""
            const q = {
              update: (p: Record<string, unknown>) => ((patch = p), q),
              select: (c: string) => ((cols = c), q),
              eq: () => q,
              maybeSingle: async () => (cols.includes(JOB_RESERVATION_COLUMN) && !withColumn ? { data: null, error: missing } : { data: { ...row }, error: null }),
              then: (res: (v: unknown) => void) => {
                if (patch && JOB_RESERVATION_COLUMN in patch && !withColumn) return res({ data: null, error: missing })
                if (patch) Object.assign(row, patch)
                return res({ data: null, error: null })
              },
            }
            return q
          },
        }
        return db
      }
      check("the ledger reference is the reservation's id, else its key", reservationRef({ ok: true, id: "led-1", usage: null }, "k") === "led-1" && reservationRef({ ok: true, id: null, usage: null }, "k") === "ai-job:k" && reservationRef({ ok: true, id: null, usage: null, uncounted: "staff" }, "k") === null)
      const before = fake(false)
      await rememberJobReservation(before as never, "job-1", "led-1")
      await refundJobEdit(before as never, "job-1")
      check("before the SQL runs: nothing is written and nothing is settled", !(JOB_RESERVATION_COLUMN in before.row) && before.rpcs.length === 0, { row: before.row, rpcs: before.rpcs })
      const after = fake(true)
      await rememberJobReservation(after as never, "job-1", "led-1")
      await refundJobEdit(after as never, "job-1")
      check("after it: the reference is kept on the job and the edit is settled as refunded", after.row[JOB_RESERVATION_COLUMN] === "led-1" && after.rpcs.length === 1 && after.rpcs[0].fn === "ai_usage_settle" && after.rpcs[0].args.p_ref === "led-1" && after.rpcs[0].args.p_status === "refunded" && after.rpcs[0].args.p_creator === "creator-a" && after.rpcs[0].args.p_cost === 0, after.rpcs)
    }
    /* The runner says which ending gives the edit back: failed, with nothing made. */
    const { MemoryAgentStore } = await import("@/lib/website-builder/ai-site/agent-memory-store")
    const { runAgentInvocation } = await import("@/lib/website-builder/ai-site/agent-runner")
    const ending = async (madePage: boolean) => {
      const store = new MemoryAgentStore()
      const patches: Record<string, unknown>[] = []
      const save = store.save.bind(store)
      store.save = async (id, fence, p) => (patches.push(p as never), save(id, fence, p))
      store.add({ id: "j", prompt: "A candle shop" })
      const stepper = {
        ownKey: false,
        start: () => ({ version: 1, iteration: 0, phase: "brief", turns: [], summary: "", openTasks: [], filesTouched: [], pagesTouched: madePage ? ["home"] : [], repairs: {}, verifyCycles: 0 }),
        step: async () => { throw new Error("That did not go through. Try again.") },
      }
      await runAgentInvocation("j", { store, stepperFor: async () => stepper as never, kick: async () => true, log: () => {}, sleep: async () => {} })
      const last = patches.filter((p) => p.finished).pop() ?? {}
      return { status: store.jobs.get("j")!.status, refund: (last as { refundEdit?: boolean }).refundEdit === true }
    }
    const nothing = await ending(false)
    check("a job that failed having made nothing asks for its edit back", nothing.status === "failed" && nothing.refund, nothing)
    const something = await ending(true)
    check("  one that made something keeps it (partial)", something.status === "partial" && !something.refund, something)
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
