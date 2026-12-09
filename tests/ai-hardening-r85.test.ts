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
 */
import * as esbuild from "esbuild"
import { runAgentSlice } from "@/lib/ai-builder/agent/loop"
import { memoryStore } from "@/lib/ai-builder/agent/memory-store"
import type { AgentDeps, AgentJobInput } from "@/lib/ai-builder/agent/ports"
import { DEFAULT_JOB_BUDGET } from "@/lib/ai-builder/types"
import { agentLoop, type LoopResult } from "@/lib/sites/agent/loop"
import { ProjectWorkspace } from "@/lib/sites/agent/tools"
import { blankProject } from "@/lib/sites/starter"
import type { AgentEvent, AgentProvider, AgentTurn, ProviderRequest, ProviderTurn } from "@/lib/sites/agent/types"
import { CAPS, HERO, scripted, type Step } from "./ai-builder-agent-fixtures"
import { AGENT_SYSTEM } from "@/lib/ai-builder/agent/prompts"
import { TOOL_LIST } from "@/lib/ai-builder/agent/tool-specs"
import { platformKnowledge } from "@/lib/ai-builder/agent/knowledge"
import { AGENT_TOOL_NAMES } from "@/lib/ai-builder/types"
import { referenceTopics, sharedKnowledge } from "@/lib/agent-access/reference"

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

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
