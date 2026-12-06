/**
 * ===========================================================================
 *  START WITH AI STOPPED AT "PLANNING PAGES: DID NOT WORK" (wave 20)
 * ===========================================================================
 * The owner's screenshot: "Something went wrong. What was made so far is saved
 * as a draft", Reading your description done, Planning pages "did not work",
 * Start over / Try again. Production said why (Vercel runtime logs, 6 December
 * 2026, POST /api/website-builder/ai-jobs/<id>/run and /continue):
 *
 *   [storelib ai] provider anthropic claude-opus-5-5: failed 400 400
 *   {"type":"error","error":{"type":"invalid_request_error","message":"Schemas
 *   contains too many optional parameters (36), which would make grammar
 *   compilation inefficient. Reduce the number of optional parameters in your
 *   tool schemas (limit: 24)."}}
 *   [ai-agent] the loop ended the job { error: 'That did not go through. Try again.' }
 *
 * Anthropic limits the strict schemas of ONE request together: 20 strict
 * tools, 24 optional parameters, 16 union types. The provider marked the first
 * 20 ready tools strict and nothing else; the site AI's new menu, SEO and item
 * tools took the optional parameters of those 20 past 24, so the very first
 * model call of every build was refused, and Try again sent the same request.
 *
 * Checked here, with fakes only (no model, no database, no network):
 *   1. THE ROOT CAUSE   the real tool list over the old rule is past 24; the
 *                       provider now keeps every strict budget, and a schema
 *                       refusal is sent again with no strict tool at all.
 *   2. THE JOB          a planning turn through the provider against a fake
 *                       Anthropic that enforces the limits completes.
 *   3. THE CARD         every stop says its class (allowance, busy, timeout,
 *                       unknown); the allowance with the plan's words and an
 *                       Upgrade link, never "Something went wrong"; Try again
 *                       revives the job.
 *   4. THE ALLOWANCE    never fails closed on our fault (a read that fails lets
 *                       the run go, logged); the ledger missing counts the rows;
 *                       the caps fit a whole build; staff are not counted.
 */
import { readFileSync } from "node:fs"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { createAnthropicProvider, isStrictSchemaRefused, MAX_STRICT_TOOLS } from "@/lib/sites/agent/anthropic-provider"
import { STRICT_LIMITS, strictCost, strictPicks, strictReady } from "@/lib/sites/agent/strict-schema"
import { TOOL_LIST } from "@/lib/ai-builder/agent/tool-specs"
import { estimateSiteUsd } from "@/lib/ai-builder/agent/model-routing"
import { PLAN_CONFIG, UPGRADE_PATH } from "@/lib/billing/plan-config"
import { aiRefusalMessage, aiUsageFrom, reserveAiEdit, type AiReservation } from "@/lib/ai-usage/quota"
import { isStaffJob, jobCostCapStop, reserveJobEdit } from "@/lib/ai-usage/jobs-server"
import type { AgentStepContext, AgentStepper, AgentStepResult } from "@/lib/ai-builder/agent-step"
import type { AgentCheckpoint } from "@/lib/ai-builder/types"
import { classify, emptyRunState, planContinue, runAgentInvocation, type AgentJobPatch, type AgentJobRecord, type AgentRunDeps, type AgentStore, type EventRow } from "@/lib/website-builder/ai-site/agent-runner"
import { agentView } from "@/lib/website-builder/ai-site/agent-view"
import { stopReason } from "@/lib/website-builder/ai-site/agent-progress"
import { parseStartOptions } from "@/lib/website-builder/ai-site/start-options"
import { PLAN_MODEL } from "@/lib/website-builder/ai-site/models"
import { AgentProgressPanel } from "@/components/website-builder/ai-generation/agent-progress-panel"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail).slice(0, 600)}`}`)
  }
}
const read = (p: string) => readFileSync(p, "utf8")

/* ── a fake Anthropic that keeps the API's strict schema limits ────────── */

type SentTool = { name: string; strict?: boolean; input_schema: unknown }
type Sent = { model: string; tools?: SentTool[] }

/** Counted the way the API documents it, independently of lib/sites/agent/strict-schema.ts. */
function apiCount(tools: SentTool[]): { strict: number; optional: number; unions: number } {
  let optional = 0
  let unions = 0
  const walk = (n: unknown): void => {
    if (!n || typeof n !== "object" || Array.isArray(n)) return
    const s = n as Record<string, unknown>
    if ((Array.isArray(s.type) && s.type.length > 1) || Array.isArray(s.anyOf) || Array.isArray(s.oneOf)) unions++
    if (s.properties && typeof s.properties === "object") {
      const req = new Set((s.required as string[] | undefined) ?? [])
      for (const [k, v] of Object.entries(s.properties as Record<string, unknown>)) {
        if (!req.has(k)) optional++
        walk(v)
      }
    }
    walk(s.items)
    for (const k of ["anyOf", "oneOf", "allOf"]) if (Array.isArray(s[k])) (s[k] as unknown[]).forEach(walk)
  }
  const strict = tools.filter((t) => t.strict)
  strict.forEach((t) => walk(t.input_schema))
  return { strict: strict.length, optional, unions }
}

function apiError(message: string) {
  return Object.assign(new Error(`400 ${JSON.stringify({ type: "error", error: { type: "invalid_request_error", message } })}`), { status: 400 })
}

function fakeAnthropic(opts: { refuseAnyStrict?: boolean } = {}) {
  const sent: Sent[] = []
  const client = () =>
    ({
      messages: {
        stream: (params: Sent) => {
          sent.push(params)
          return {
            on: () => undefined,
            finalMessage: async () => {
              const c = apiCount(params.tools ?? [])
              if (opts.refuseAnyStrict && c.strict > 0) throw apiError("Schema is too complex for compilation.")
              if (c.strict > 20) throw apiError(`Too many strict tools (${c.strict}). The maximum number of strict tools supported is 20.`)
              if (c.optional > 24) throw apiError(`Schemas contains too many optional parameters (${c.optional}), which would make grammar compilation inefficient. Reduce the number of optional parameters in your tool schemas (limit: 24).`)
              if (c.unions > 16) throw apiError(`Schemas contains too many parameters with union types (${c.unions}) (limit: 16).`)
              return {
                content: [{ type: "tool_use", id: "t1", name: "report_progress", input: { phase: "plan", label: "Planning pages" } }],
                stop_reason: "tool_use",
                usage: { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
              }
            },
          }
        },
      },
    }) as never
  return { client, sent }
}

const TOOLS = TOOL_LIST.map((t) => ({ name: t.name, description: t.description, parameters: (t as unknown as { parameters: unknown }).parameters })) as never
const request = { model: PLAN_MODEL, system: "s", turns: [{ role: "user", content: "A candle shop" }], tools: TOOLS, maxOutputTokens: 1000 } as never

async function main() {
  /* ── 1. the root cause ─────────────────────────────────────────────── */
  console.log("\n1. The root cause: the strict tools' optional parameters, together\n")
  {
    /* What wave 19 sent: the first 20 tools whose schema is ready, whatever they cost together. */
    const old = TOOL_LIST.filter((t) => strictReady((t as unknown as { parameters: unknown }).parameters)).slice(0, 20)
    const oldOptional = old.reduce((s, t) => s + strictCost((t as unknown as { parameters: unknown }).parameters).optional, 0)
    check("reproduced: the old rule puts the site AI's tools past Anthropic's 24 optional parameters", oldOptional > 24, oldOptional)
    check("  the limits are Anthropic's documented ones", STRICT_LIMITS.tools === 20 && STRICT_LIMITS.optional === 24 && STRICT_LIMITS.unions === 16 && MAX_STRICT_TOOLS === 20)

    const picks = strictPicks(TOOL_LIST.map((t) => (t as unknown as { parameters: unknown }).parameters))
    const chosen = TOOL_LIST.filter((_, i) => picks[i])
    const cost = chosen.reduce((s, t) => { const c = strictCost((t as unknown as { parameters: unknown }).parameters); return { optional: s.optional + c.optional, unions: s.unions + c.unions } }, { optional: 0, unions: 0 })
    check("the new choice keeps every budget: tools, optional parameters, unions", chosen.length <= 20 && cost.optional <= 24 && cost.unions <= 16, { n: chosen.length, ...cost })
    check("  the tools the build cannot do without stay strict (read_file, edit_file, finish)", ["read_file", "edit_file", "finish"].every((n) => chosen.some((t) => t.name === n)))
    check("  a tool too large for what is left is sent plain, a later small one can still be strict", strictPicks([{ type: "object", properties: { a: {}, b: {} }, required: [], additionalProperties: false }, { type: "object", properties: { c: {} }, required: [], additionalProperties: false }], { tools: 20, optional: 1, unions: 16 }).join() === "false,true")
    check("  a union typed parameter is counted toward 16", strictCost({ type: "object", properties: { a: { type: ["string", "null"] }, b: { anyOf: [{ type: "string" }, { type: "number" }] } }, required: ["a", "b"], additionalProperties: false }).unions === 2)

    const api = fakeAnthropic()
    const turn = await createAnthropicProvider(api.client).complete(request)
    const c = apiCount(api.sent[0]?.tools ?? [])
    check("the real tool list goes through a fake Anthropic that keeps the limits, in one request", api.sent.length === 1 && turn.toolCalls.length === 1 && c.optional <= 24 && c.strict <= 20, { calls: api.sent.length, ...c })
    check("  every tool is still offered to the model", (api.sent[0]?.tools ?? []).length === TOOL_LIST.length)

    const strictless = fakeAnthropic({ refuseAnyStrict: true })
    const again = await createAnthropicProvider(strictless.client).complete(request)
    check("a schema the API will not compile is sent once more with no strict tool, and the turn goes on", strictless.sent.length === 2 && apiCount(strictless.sent[1]?.tools ?? []).strict === 0 && again.toolCalls.length === 1, strictless.sent.length)
    check("  the production message is recognised as that refusal", isStrictSchemaRefused(apiError("Schemas contains too many optional parameters (36), which would make grammar compilation inefficient. Reduce the number of optional parameters in your tool schemas (limit: 24).")))
    check("  so are too many strict tools and a schema too complex", isStrictSchemaRefused(apiError("Too many strict tools (26).")) && isStrictSchemaRefused(apiError("Schema is too complex for compilation.")))
    check("  another 400, a 429 or a 500 is not sent again for this", !isStrictSchemaRefused(apiError("messages.0: bad")) && !isStrictSchemaRefused(Object.assign(new Error("too many optional parameters"), { status: 429 })) && !isStrictSchemaRefused(Object.assign(new Error("overloaded"), { status: 529 })))
  }

  /* ── 2. the job ────────────────────────────────────────────────────── */
  console.log("\n2. A Start with AI job: planning through the provider\n")
  {
    const api = fakeAnthropic()
    const provider = createAnthropicProvider(api.client)
    const stepper: AgentStepper = {
      ownKey: false,
      start: () => ({ version: 1, iteration: 0, phase: "brief", turns: [], summary: "", openTasks: [], filesTouched: [], pagesTouched: [], repairs: {}, verifyCycles: 0 }),
      async step(cp: AgentCheckpoint, ctx: AgentStepContext): Promise<AgentStepResult> {
        await provider.complete(request)
        const next: AgentCheckpoint = { ...cp, iteration: cp.iteration + 1, phase: "plan", pagesTouched: ["home"] }
        return { checkpoint: next, spend: { usd: 0.2, inputTokens: 1000, outputTokens: 200 }, counts: { pagesPlanned: 4 }, ...(ctx.iteration >= 2 ? { done: { status: "complete", summary: "Made a candle shop.", notes: [] } } : {}) }
      },
    }
    const store = new MemoryStore()
    store.add({ id: "j1" })
    const r = await runAgentInvocation("j1", deps(store, stepper))
    check("the job that died at Planning pages now completes", r.outcome === "ended" && store.jobs.get("j1")!.status === "complete", { r, status: store.jobs.get("j1")!.status })

    /* The same job with the model refusing the request as production did: the card said "Something went wrong". */
    const broken: AgentStepper = { ...stepper, step: async () => { throw new Error("That did not go through. Try again.") } }
    const s2 = new MemoryStore()
    s2.add({ id: "j2" })
    await runAgentInvocation("j2", deps(s2, broken))
    check("reproduced: the provider's refusal ended the job as unknown ('internal')", s2.jobs.get("j2")!.run.errorCode === "internal" && s2.jobs.get("j2")!.status === "failed")
    const view = agentView(viewRow(s2.jobs.get("j2")!), [], 3)
    check("  and the unknown class still offers Try again, which revives the job from its checkpoint", !!view.error?.actions.includes("retry") && planContinue(s2.jobs.get("j2")!, Date.now()).kind === "revive")
  }

  /* ── 3. the card ───────────────────────────────────────────────────── */
  console.log("\n3. The card says the class of the stop\n")
  {
    check("a timeout is its own class", classify(new Error("Request timed out.")).code === "model_timeout" && classify(new Error("DeadlineExceeded: took longer than 60s")).code === "model_timeout")
    check("a busy provider is busy", classify(Object.assign(new Error("529 overloaded_error"), { status: 529 })).code === "model_busy" && classify(new Error("429 rate_limit_error")).code === "model_busy")
    check("the production 400 is unknown, never busy", classify(new Error("400 Schemas contains too many optional parameters (36)")).code === "internal")
    check("timeout and busy say so and offer Try again", stopReason("model_timeout").title === "The AI took too long to answer" && stopReason("model_timeout").actions.includes("retry") && stopReason("model_busy").actions.includes("retry"))

    /* The month's allowance, used up before the job's turn. */
    const growUsage = aiUsageFrom("growth", 500, 20, new Date("2026-12-06T12:00:00Z"), "legacy")
    const words = aiRefusalMessage(growUsage, "edits")
    check("the allowance's words: plan, how many, the way up and the date", /^You've used this month's AI edits on Grow \(500 of 500\)\. Upgrade to Pro \(\/app\/settings\/billing\/upgrade\) or wait until 1 January\./.test(words), words)
    check("  the cost ceiling says the same kind of thing, never 'unlimited'", /^You've used this month's AI allowance on Free, although 3 of 100 edits are left\. Upgrade to Grow/.test(aiRefusalMessage(aiUsageFrom("free", 97, 40, new Date("2026-12-06T12:00:00Z"), "ledger"), "cost")) && !/unlimited/i.test(words))
    check("  Pro has nothing above it: the date only", /It starts again on 1 January/.test(aiRefusalMessage(aiUsageFrom("pro", 1000, 1, new Date("2026-12-06T12:00:00Z"), "ledger"), "edits")))

    const store = new MemoryStore()
    store.add({ id: "j3" })
    const never: AgentStepper = { ownKey: false, start: () => ({ version: 1, iteration: 0, phase: "brief", turns: [], summary: "", openTasks: [], filesTouched: [], pagesTouched: [], repairs: {}, verifyCycles: 0 }), step: async () => { throw new Error("the model must not be reached") } }
    await runAgentInvocation("j3", { ...deps(store, never), allowanceStop: async () => words })
    const job = store.jobs.get("j3")!
    check("a job over the allowance stops before the model, with its own code", job.run.errorCode === "ai_quota" && job.status === "failed" && job.run.errorDetail === words)
    const view = agentView(viewRow(job), [], 3)
    check("  the view carries the words and the upgrade link", view.error?.code === "ai_quota" && view.error.detail === words && view.error.upgrade === UPGRADE_PATH && view.error.actions.includes("upgrade"))
    const html = renderToStaticMarkup(createElement(AgentProgressPanel, { view, events: [], busy: null, problem: null, onCancel: () => {}, onContinue: () => {}, onStartOver: () => {}, onClose: () => {} }))
    check("  the card: the allowance title, the plan's words, an Upgrade link, never 'Something went wrong'", html.includes("You&#x27;ve used this month&#x27;s AI allowance") && html.includes("500 of 500") && html.includes(`href="${UPGRADE_PATH}"`) && !html.includes("Something went wrong"), html.slice(0, 600))
    check("  Try again is offered for after an upgrade, and revives the job", html.includes("data-agent-continue") && planContinue(job, Date.now()).kind === "revive")
    const revived = planContinue(job, Date.now())
    check("  a revived job forgets the old words", revived.kind === "revive" && revived.run.errorCode === null && !revived.run.errorDetail)

    const ok = new MemoryStore()
    ok.add({ id: "j4" })
    let reached = 0
    const counting: AgentStepper = { ...never, step: async (cp) => { reached++; return { checkpoint: { ...cp, iteration: cp.iteration + 1 }, spend: { usd: 0, inputTokens: 0, outputTokens: 0 }, done: { status: "complete", summary: "", notes: [] } } } }
    await runAgentInvocation("j4", { ...deps(ok, counting), allowanceStop: async () => { throw new Error("database timeout") } })
    check("an allowance that cannot be read lets the job go (AI keeps working)", reached === 1 && ok.jobs.get("j4")!.status === "complete")
    const runner = read("lib/website-builder/ai-site/runner.ts")
    check("the runner checks the allowance per slice inside the agent runner, with the job's options", /driveAgentJob\(jobId, origin, started, \(\) => jobCostCapStop\(admin as never, job\.creatorId, job\)\)/.test(runner))
  }

  /* ── 4. the allowance ──────────────────────────────────────────────── */
  console.log("\n4. The allowance: never shut by our own fault, never unlimited\n")
  {
    const month = new Date().toISOString()
    const missing = async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function public.ai_usage_reserve" } })
    /* The owner, Grow, a heavy tester: 120 Ask AI runs and $20 of AI builds this month, part 483 not run. */
    const heavy = () =>
      fakeDb(
        {
          creators: [{ id: "c1", subscription_plan_id: "growth", subscription_status: "active" }],
          site_agent_runs: [],
          storelib_ai_runs: Array.from({ length: 120 }, (_, i) => ({ id: `t${i}`, creator_id: "c1", created_at: month, provider: "anthropic" })),
          ai_site_jobs: [{ id: "j", creator_id: "c1", created_at: month, cost_usd: 14.5 }, { id: "k", creator_id: "c1", created_at: month, cost_usd: 5.5 }],
        },
        { rpc: missing },
      )
    const r = await reserveAiEdit(heavy() as never, "c1", { kind: "ai_job" })
    check("reproduced at wave 19's caps: $20 of builds is over Grow's old $8, so every build stopped", 20 >= 8 && r.usage?.costUsd === 20, r.usage)
    check("  at the new caps the same month starts the build (counted from the rows: no ledger)", r.ok && r.id === null && r.usage?.source === "legacy" && r.usage.editsUsed === 122, r)

    const warned: unknown[] = []
    const was = console.warn
    console.warn = (...a: unknown[]) => void warned.push(a)
    const unreadablePlan = await reserveAiEdit(fakeDb({ creators: [] }, { fail: { "creators.select": { message: "timeout" } } }) as never, "c1", { kind: "ai_job" })
    const unreadableRows = await reserveAiEdit(fakeDb({ creators: [{ id: "c1", subscription_plan_id: "growth", subscription_status: "active" }] }, { rpc: missing, fail: { "storelib_ai_runs.select": { code: "57014", message: "statement timeout" } } }) as never, "c1", { kind: "ai_job" })
    console.warn = was
    check("a plan that cannot be read lets the run go, uncounted, and says so in the log", unreadablePlan.ok && unreadablePlan.uncounted === "unreadable" && warned.length >= 1)
    check("  so do rows that cannot be counted", unreadableRows.ok && unreadableRows.uncounted === "unreadable" && warned.length >= 2)

    const over = fakeDb({ creators: [{ id: "c1", subscription_plan_id: "growth", subscription_status: "active" }], site_agent_runs: [], storelib_ai_runs: Array.from({ length: 500 }, (_, i) => ({ id: `t${i}`, creator_id: "c1", created_at: month, provider: "anthropic" })), ai_site_jobs: [] }, { rpc: async () => ({ data: null, error: { code: "57014", message: "statement timeout" } }) })
    const refused = (await reserveAiEdit(over as never, "c1", { kind: "ai_job" })) as Extract<AiReservation, { ok: false }>
    check("a ledger that answered with an error counts the rows instead: still never unlimited", !refused.ok && refused.status === 429 && refused.code === "ai_quota" && /\(500 of 500\)/.test(refused.error), refused)
    const res = await reserveJobEdit(over as never, "c1", "key-1", { own: async () => false, staff: async () => false })
    const body = res ? ((await res.json()) as { code?: string; error?: string }) : null
    check("  the job door answers 429 with the code and the words", res?.status === 429 && body?.code === "ai_quota" && /Upgrade to Pro/.test(body?.error ?? ""))

    const staff = await reserveJobEdit(over as never, "c1", "key-2", { own: async () => false, staff: async () => true })
    check("staff (the admin session) are not stopped by the allowance", staff === null)
    check("  nor is a job staff started, on its later turns", (await jobCostCapStop(over as never, "c1", { options: { generation: "theme", aiStaff: true } })) === null && isStaffJob({ aiStaff: true }) && !isStaffJob({ aiStaff: "yes" }))
    const staffDirect = await reserveAiEdit({ from: () => { throw new Error("no read for staff") } } as never, "c1", { kind: "theme_agent", staff: true })
    check("  a staff reservation reads nothing and counts nothing", staffDirect.ok && staffDirect.uncounted === "staff" && staffDirect.id === null)
    const parsed = parseStartOptions({ generation: "theme", aiStaff: true })
    check("  the browser cannot say it is staff: the start options never read aiStaff", parsed.ok && !("aiStaff" in parsed.options))
    const create = read("app/api/website-builder/themes/create/route.ts")
    check("  the create route reads the admin session on the server and marks the job", /const aiStaff = generating \? await aiStaffRequest\(\) : false/.test(create) && /if \(aiStaff\) Object\.assign\(options, \{ aiStaff: true \}\)\s+const job = await startJobRow\(/.test(create))
    check("  the staff check is the existing admin session check", /isAdminAuthenticated/.test(read("lib/ai-usage/staff-server.ts")) && /import "server-only"/.test(read("lib/ai-usage/staff-server.ts")))
    check("  Ask AI and the code site agent pass it too", /staff: await aiStaffRequest\(\)/.test(read("app/api/website-builder/themes/[installId]/agent/route.ts")) && /staff: await aiStaffRequest\(\)/.test(read("app/api/sites/[siteId]/agent/route.ts")))

    /* The caps against what one build costs, on the models Start with AI runs (plan medium, build high, both Opus). */
    const build = estimateSiteUsd({ plan: "claude-opus-5-5", write: "claude-opus-5-5", loop: "claude-opus-5-5" }, { plan: "medium", write: "high", loop: "medium" }).total
    check("one Start with AI build is about $12 to $16", build >= 10 && build <= 16, build)
    for (const plan of ["free", "growth", "pro"] as const) {
      const cap = PLAN_CONFIG[plan].aiMonthlyCostCapUsd
      check(`  ${PLAN_CONFIG[plan].name}: one build is at most half the cap ($${cap}), and every website the plan keeps can be built once`, build <= cap / 2 && build * PLAN_CONFIG[plan].maxSites <= cap, { build, cap, sites: PLAN_CONFIG[plan].maxSites })
    }
    check("  still a ceiling, never unlimited", (["free", "growth", "pro"] as const).every((p) => Number.isFinite(PLAN_CONFIG[p].aiMonthlyCostCapUsd) && PLAN_CONFIG[p].aiMonthlyCostCapUsd > 0 && PLAN_CONFIG[p].aiMonthlyCostCapUsd <= 250))
  }

  console.log(`\n${passed} passed, ${failed} failed\n`)
  if (failed > 0) {
    console.log("Failing:", failures.join(", "))
    process.exit(1)
  }
}

/* ── the fakes ─────────────────────────────────────────────────────────── */

class MemoryStore implements AgentStore {
  jobs = new Map<string, AgentJobRecord>()
  add(job: Partial<AgentJobRecord> & { id: string }): AgentJobRecord {
    const j: AgentJobRecord = { creatorId: "c1", ownerUserId: "u1", installId: "i1", prompt: "A candle shop", mode: "theme", options: {}, status: "queued", phase: null, iteration: 0, checkpoint: null, budget: null, cancelRequestedAt: null, lastEventSeq: 0, attempts: 0, leaseUntil: null, createdAt: new Date().toISOString(), run: emptyRunState(), ...job }
    this.jobs.set(j.id, j)
    return j
  }
  async load(id: string) {
    const j = this.jobs.get(id)
    return j ? structuredClone(j) : null
  }
  async claim(job: AgentJobRecord, now: number, leaseMs: number) {
    const j = this.jobs.get(job.id)
    if (!j || j.attempts !== job.attempts) return false
    j.leaseUntil = new Date(now + leaseMs).toISOString()
    j.attempts += 1
    j.status = "running"
    return true
  }
  async save(id: string, fence: number, p: AgentJobPatch) {
    const j = this.jobs.get(id)
    if (!j || j.attempts !== fence) return false
    if (p.status !== undefined) j.status = p.status
    if (p.phase !== undefined) j.phase = p.phase
    if (p.checkpoint !== undefined) j.checkpoint = structuredClone(p.checkpoint)
    if (p.run !== undefined) j.run = structuredClone(p.run)
    if (p.leaseUntil !== undefined) j.leaseUntil = p.leaseUntil
    return true
  }
  async appendEvents(_j: string, _c: string, rows: EventRow[]) {
    return { ok: true, last: rows.length }
  }
  async flags() {
    return { cancelRequested: false }
  }
  async previewErrors() {
    return []
  }
  async liveCount() {
    return 0
  }
  async park() {}
}

function deps(store: MemoryStore, stepper: AgentStepper): AgentRunDeps {
  return { store, stepperFor: async () => stepper, kick: async () => true, log: () => {}, sleep: async () => {} }
}

function viewRow(j: AgentJobRecord) {
  return { id: j.id, install_id: j.installId, status: j.status, phase: j.phase, last_event_seq: 0, cancel_requested_at: null, run: j.run }
}

type Row = Record<string, unknown>
/** A Supabase-shaped fake: select (with count head), eq, gte, not like, maybeSingle; a table missing is 42P01; `fail` answers an error. */
function fakeDb(tables: Record<string, Row[]>, opts: { rpc?: (fn: string, a: Record<string, unknown>) => Promise<unknown>; fail?: Record<string, { code?: string; message: string }> } = {}) {
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = []
    let head = false
    let single = false
    const run = async () => {
      const failure = opts.fail?.[`${table}.select`]
      if (failure) return { data: null, error: failure, count: null }
      if (!(table in tables)) return { data: null, error: { code: "42P01", message: `relation "${table}" does not exist` }, count: null }
      const out = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)))
      if (head) return { data: null, error: null, count: out.length }
      if (single) return { data: out[0] ?? null, error: null }
      return { data: out, error: null }
    }
    const q: Record<string, unknown> = {
      select(_c?: string, o?: { head?: boolean }) {
        head = !!o?.head
        return q
      },
      eq(k: string, v: unknown) {
        filters.push((r) => r[k] === v)
        return q
      },
      gte(k: string, v: string) {
        filters.push((r) => String(r[k] ?? "") >= v.slice(0, 7))
        return q
      },
      not(k: string, _op: string, pattern: string) {
        const prefix = pattern.replace(/%$/, "")
        filters.push((r) => !String(r[k] ?? "").startsWith(prefix))
        return q
      },
      maybeSingle() {
        single = true
        return run()
      },
      then(resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) {
        return run().then(resolve, reject)
      },
    }
    return q
  }
  return { from, rpc: opts.rpc ?? (async () => ({ data: null, error: { code: "PGRST202", message: "could not find the function" } })) }
}

void main()
