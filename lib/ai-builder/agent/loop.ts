/**
 * ===========================================================================
 *  THE AGENT LOOP: ONE SLICE OF A JOB, RESUMABLE
 * ===========================================================================
 * `runAgentSlice(job, checkpoint, deps, { deadline })` is what L2's runner
 * calls once per invocation (architecture D6). It runs iterations (one model
 * call and its tools each) until one of:
 *
 *   the job is done        finish passed verify          → complete
 *   repairs ran out        verify still fails            → partial, honest
 *   a budget is spent      wall clock, iterations, spend → partial (failed if
 *                                                           nothing was made)
 *   cancel requested       checked before every call     → cancelled
 *   this invocation's time deadline minus callReserveMs → running: save the
 *                                                           checkpoint, chain
 *
 * and returns the events it emitted, the checkpoint to save (always under
 * MAX_CHECKPOINT_BYTES), and the spend. Nothing is lost between slices: the
 * files and pages are in the database, the checkpoint carries the concept,
 * the plan, the ids, the repair counts and a digest of the conversation.
 *
 * PHASES (AgentPhase): brief (deterministic: the store's real data and
 * the site as it is) → plan (the model's own plan, on the strong model) →
 * build (the tool loop) → verify (finish: every correctness check) → repair
 * (only what failed, bounded) → finish.
 *
 * MONEY: before every call the worst case of that call (its input as sent
 * plus maxOutputTokensPerCall, at the model's price, or Opus's when the model
 * is unpriced) must fit what is left of the job's cap; after it the real
 * usage is added and reported as a `spend` event.
 */
import "server-only"
import { ZERO_USAGE, type AgentTurn, type ProviderTurn, type ToolResult } from "@/lib/sites/agent/types"
import { costOf, rateFor } from "@/lib/sites/agent/models"
import { AGENT_TOOL_NAMES, type AgentEvent, type AgentJobStatus, type AgentPhase, type AgentToolName, type BudgetStop, type ValidationIssue } from "../types"
import type { AgentToolInputs, AgentToolOutputs, ToolSet } from "../agent-tools"
import type { AgentDeps, AgentJobInput, ModelRole } from "./ports"
import { AGENT_SYSTEM, briefMessage, picturesBrief } from "./prompts"
import { isMateriaInstall, themeBrief } from "./materia"
import { TOOL_LIST } from "./tool-specs"
import { compactCheckpoint, compactLive, resumeTurns, toCheckpointTurns } from "./compact"
import { newCheckpoint, type CriticState, type LoopCheckpoint } from "./state"
import { defectLine, type CriticReport, type Defect, type DefectKind } from "../visual-critic/types"
import { createToolSet, renderPage, validateAll, siteAddresses, type EventDraft } from "./tools-impl"
import { brokenRoute, errorsOf } from "./validate"
import { storeIssues, storeFloorIssues } from "./store-check"
import { chromeLinks, completenessIssues } from "./site-plan"
import { needsBrief, startState, wiringIssues } from "./site-whole"
import { roleFor } from "./model-routing"
import { blockIssues, imageSlotIssues } from "./content-check"
import { demoIssues, demoState } from "./demo-content"
import { demoPictureState, pictureIssues, skippedPicturesNote } from "./picture-check"
import { brokenMenuLinks, materiaMenusToStart, menusText, type Menus } from "./site-menus"
import { makingWords } from "@/lib/storelib-ai/images/prompt"
import { DEFAULT_MAX_IMAGES } from "./tools-impl"

export interface SliceOptions {
  /** This invocation's end (ms since epoch). No call starts later than deadline - budget.callReserveMs. */
  deadline: number
  /** At most this many model calls in this slice (the runner's iteration budget). */
  maxIterations?: number
  /**
   * The provider turns the previous slice of THIS invocation ended with (SliceResult.live), so a runner
   * that asks for one call at a time (L2's sliceStepper) keeps one live conversation inside a request:
   * the model sees its last tool results whole, not the digest a new request starts from.
   */
  live?: AgentTurn[]
}

export interface SliceResult {
  /** "running": not finished, save the checkpoint and chain another invocation. */
  status: AgentJobStatus
  phase: AgentPhase
  iteration: number
  checkpoint: LoopCheckpoint
  events: AgentEvent[]
  /** This slice. */
  usage: { usd: number; inputTokens: number; outputTokens: number; calls: number }
  /** The whole job so far. */
  totalUsd: number
  stopped?: BudgetStop
  /** For the creator, when the job ended. */
  summary?: string
  error?: string
  /** Round 85: this invocation has less time left than the next call needs: save and chain, start no call. */
  waiting?: boolean
  /** The live provider turns at the end of this slice, for `SliceOptions.live` of the next one in the same request. */
  live: AgentTurn[]
}

/** Most failed provider calls in a row before the job stops. */
const MAX_FAILURES = 3
/** Turns without a tool call before the loop takes it as "done". */
const MAX_NUDGES = 2
const OPUS_FALLBACK = "claude-opus-5-5"
/**
 * THE DESIGN REVIEW'S BOUNDS (round O, O4). At most this many reviews per job (each draws, measures and looks);
 * a review that finds hard gates or high defects sends the agent back once more, and the next is the last word.
 */
export const MAX_CRITIC_ROUNDS = 2
/** A review needs at least this much of the invocation left (the browser and the vision call); less, and it waits for the next invocation once. */
export const CRITIC_MIN_MS = 45_000
/** And never more than this. */
export const CRITIC_MAX_MS = 150_000

/** The most a call could cost: its input as sent and every output token it may write. */
export function worstCaseUsd(model: string, inputChars: number, maxOutputTokens: number): number {
  const priced = rateFor(model) ? model : OPUS_FALLBACK
  return costOf(priced, { ...ZERO_USAGE, inputTokens: Math.ceil(inputChars / 3), outputTokens: maxOutputTokens }).usd
}

function capOf(job: AgentJobInput, deps: AgentDeps): number {
  return deps.models.ownKey ? job.budget.maxUsdOwnKey : job.budget.maxUsd
}

export async function runAgentSlice(job: AgentJobInput, saved: LoopCheckpoint | null, deps: AgentDeps, opts: SliceOptions): Promise<SliceResult> {
  const now = deps.now ?? Date.now
  const cp: LoopCheckpoint = saved ? { ...saved, turns: [...saved.turns], repairs: { ...saved.repairs }, known: { ...saved.known } } : newCheckpoint()
  const events: AgentEvent[] = []
  /* This slice's live provider turns; merged into the saved checkpoint by result(). */
  let turns: AgentTurn[] = []
  /* Turns before this index are already in the saved checkpoint (the resume turn, or what an earlier slice of this request saved). */
  let liveStart = 1
  const usage = { usd: 0, inputTokens: 0, outputTokens: 0, calls: 0 }
  cp.seq = Math.max(cp.seq, job.lastEventSeq)

  const emit = (draft: EventDraft) => {
    const event = { ...draft, seq: ++cp.seq, at: new Date(now()).toISOString() } as AgentEvent
    events.push(event)
    try {
      void Promise.resolve(deps.emit?.(event)).catch(() => undefined)
    } catch {
      /* a progress write never stops the work */
    }
  }
  const setPhase = (phase: AgentPhase, label: string) => {
    if (cp.phase === phase) return
    cp.phase = phase
    emit({ kind: "phase", phase, label: label || phase })
  }

  /* ── the end of a job, whichever way it ends ───────────────────────── */
  /* The end event of a job finished from inside the finish tool: emitted after that tool's own event, so "finished" is always the last. */
  let pendingEnd: EventDraft | null = null
  const finished = (status: Exclude<AgentJobStatus, "queued" | "running">, summary: string, failing: string[] = [], stopped?: BudgetStop, error?: string, defer = false): SliceResult => {
    cp.final = { status, summary, failing }
    if (stopped) cp.stopped = stopped
    if (status === "complete") setPhase("finish", "Done")
    const end: EventDraft = { kind: "finished", status, ...(stopped ? { stopped } : {}) }
    if (defer) pendingEnd = end
    else emit(end)
    return result(status, summary, stopped, error)
  }
  const result = (status: AgentJobStatus, summary?: string, stopped?: BudgetStop, error?: string): SliceResult => ({
    status,
    phase: cp.phase,
    iteration: cp.iteration,
    checkpoint: compactCheckpoint(turns.length ? { ...cp, turns: [cp.turns[0], ...toCheckpointTurnsTail(cp, turns.slice(liveStart))] } : cp),
    events,
    usage,
    totalUsd: Math.round((job.spentUsd + usage.usd) * 1e6) / 1e6,
    ...(stopped ? { stopped } : {}),
    ...(summary ? { summary } : {}),
    ...(error ? { error } : {}),
    live: turns,
  })
  /* Round 85: a menu, a page's search text, the theme's settings or a deleted file is a change too (cp.otherChanges). */
  const madeSomething = () => cp.filesTouched.length > 0 || cp.pagesTouched.length > 0 || (cp.otherChanges?.length ?? 0) > 0
  const stopFor = (why: BudgetStop): SliceResult => {
    const words: Record<BudgetStop, string> = { wall_clock: "ran out of time", iterations: "used all its steps", spend: "reached its spending cap", repairs: "could not fix every problem in the rounds it had", cancelled: "was cancelled" }
    const made = madeSomething() ? ` What it made is kept as a draft: ${[...cp.filesTouched, ...cp.pagesTouched.map((p) => `page ${p}`), ...(cp.otherChanges ?? [])].join(", ")}.` : " Nothing was changed."
    const status = why === "cancelled" ? "cancelled" : madeSomething() ? "partial" : "failed"
    return finished(status, `The AI ${words[why]}.${made}${cp.openTasks.length ? ` Not done: ${cp.openTasks.join("; ")}.` : ""}`, [], why)
  }

  if (cp.final) return result(cp.final.status, cp.final.summary, cp.stopped)

  /* ── brief: deterministic, once ─────────────────────────────────────── */
  if (cp.turns.length === 0) {
    emit({ kind: "phase", phase: "brief", label: "Reading your store" })
    const [caps, pages, files, settings] = await Promise.all([deps.capabilities().catch(() => null), deps.store.listPages(), deps.store.listFiles(), deps.store.readSettings().catch(() => ({}) as Record<string, unknown>)])
    cp.caps = caps
    const scoped = job.edit || job.redesign === "changes"
    /*
      Changed on purpose (round 83). This phase used to choose an art direction, type systems and reference sites,
      pour in a starting template, compose a home page and set fonts and colour schemes, all before the model had
      read a word. The owner asked for the model's own judgement, with no design rules and no references. So the
      first turn is now only what is real: the request, the store's data (every product with its price, picture and
      description), the site as it stands with what each section says, the menus, and what the theme offers.
      Nothing is changed in the site before the model decides to change it.
    */
    const theme = (() => {
      try {
        return themeBrief({ files, pages, settings, template: job.options?.template ?? null })
      } catch {
        return { text: "", install: false, name: null as string | null }
      }
    })()
    if (theme.install) cp.materia = { template: job.options?.template ?? "", score: 0, matched: [], install: true }
    /* A new website from a template: the sample words it arrived with, so finish can say which were never replaced. */
    if (!job.edit && !job.redesign && theme.install && job.mode !== "blank") cp.demo = demoState(theme.name ?? "template", pages)
    /* Round 84: and how it arrived (hashes), so finish can tell a page or the theme's settings nobody touched (./site-whole.ts). */
    if (!job.edit && !job.redesign && theme.install && job.mode !== "blank") cp.start = startState(pages, settings)
    /* Round 84: and the pictures it arrived with. A picture that is the store's own (the creator already put it there) is never the template's. */
    if (!job.edit && !job.redesign && theme.install && job.mode !== "blank") {
      const src: Record<string, string> = {}
      for (const f of files) if (f.text.trim()) src[f.path] = f.text
      cp.demoPictures = demoPictureState(theme.name ?? "template", pages, src, new Set((caps?.pictures ?? []).map((p) => p.url)))
    }
    const menus = await currentMenus(deps, theme.install, settings, pages.map((p) => p.key)).catch(() => null)
    const pictures = await (deps.images?.available() ?? Promise.resolve({ generate: null, stock: false })).catch(() => ({ generate: null, stock: false }))
    cp.turns.push({
      role: "user",
      text: briefMessage({
        job,
        caps,
        pages,
        files,
        pictures: picturesBrief({ ...pictures, maxImages: deps.images?.maxImages ?? job.budget.maxImages ?? DEFAULT_MAX_IMAGES }),
        ...(theme.text ? { theme: theme.text } : {}),
        ...(menus ? { menus: menusText(menus) } : {}),
        demo: cp.demo ? { name: cp.demo.name, phrases: cp.demo.samples.length } : null,
        materiaInstall: theme.install,
        /* Round 84: what THIS store's site needs to be whole, from its data, before the plan (./site-whole.ts). */
        ...(scoped ? {} : { needs: needsBrief(caps, { mode: job.mode, materia: theme.install, pageKeys: pages.map((p) => p.key) }) }),
      }),
    })
    if (scoped) setPhase("build", "Making your change")
    else setPhase("plan", "Planning your site")
  }

  /* ── the tool loop ──────────────────────────────────────────────────── */
  turns = opts.live?.length ? [...opts.live] : resumeTurns(cp)
  liveStart = turns.length
  const done: { r: SliceResult | null } = { r: null }
  let sliceCalls = 0

  const onFinish = async (input: AgentToolInputs["finish"]): Promise<AgentToolOutputs["finish"]> => {
    /*
      ROUND 83: EDIT WITH AI THAT CHANGED NOTHING IS NOT COMPLETE. An edit job that reached finish with no file and no
      page written used to pass every check (there was nothing to check) and end "complete" with the model's own
      summary. It is sent back once with a direct instruction; a second finish with nothing written ends the job as
      failed, saying so. The same rule Ask Storelib is held to (lib/website-builder/agent/act.ts).
    */
    if (job.edit && !madeSomething()) {
      const said = String(input.summary ?? "").replace(/\s+/g, " ").trim().slice(0, 400)
      if (!cp.actPushed) {
        cp.actPushed = true
        emit({ kind: "note", text: "Nothing has changed yet, so the change is being made now." })
        return { ok: false, reason: `NOTHING HAS CHANGED. Every file and page is exactly as it was.${said ? ` You wrote: "${said}". Words do not change the website.` : ""} Read the file the request is about, then make the change now with edit_file (old copied exactly from the file) or write_file with the whole file, or the page tools for a page, and call finish again. If the request is open ended, choose the improvements yourself. Only if it truly cannot be done, call finish with a summary that starts "I could not" and says the exact reason.` }
      }
      const reason = /^i (?:could not|couldn't|cannot|can't)\b/i.test(said) ? ` ${said.split(/(?<=[.!?])\s/)[0]}` : " The AI described a change but did not make it, even when asked a second time. Send it again, or say exactly what to change."
      done.r = finished("failed", `Nothing was changed.${reason}`, [], undefined, "no_change", true)
      return { ok: false, reason: "The job ends: nothing was changed, and the creator is told so." }
    }
    /*
      Round 83: THE PLAN IS CARRIED TO THE END. A model that calls finish with steps of its own plan still open is
      told which, once: it does them, or says they are done or dropped (report_progress with tasks). Asked once per
      job, so a model that forgot to tick its list is not held up twice; what is still open then is said in the summary.
    */
    if (cp.openTasks.length && !cp.tasksAsked && !job.edit) {
      cp.tasksAsked = true
      return { ok: false, reason: `Not finished: your own plan still lists ${cp.openTasks.length} step${cp.openTasks.length === 1 ? "" : "s"} as open:\n${cp.openTasks.map((t, i) => `${i + 1}. ${t}`).join("\n")}\nDo each one that is not done. Then call report_progress with "tasks" set to what is still open ([] when nothing is) and call finish again.` }
    }
    setPhase("verify", "Checking everything")
    const issues = await verify(job, deps, cp)
    const errors = errorsOf(issues)
    emit({ kind: "validation", errors: errors.length, warnings: issues.length - errors.length })
    if (!errors.length) {
      /* Every check passes; now the pages are drawn in a real browser and measured, where one is available. */
      const look = await browserCheck()
      if (look.block) return { ok: false, reason: look.block }
      const open = cp.openTasks.length ? ` Not done from the plan: ${cp.openTasks.slice(0, 6).join("; ")}.` : ""
      /* Round 84: what the site was built without on purpose is said, so the creator can add it. */
      const without = cp.leftOut?.length && !job.edit ? ` Left out on purpose: ${cp.leftOut.slice(0, 8).map((l) => `${l.need.replace(/^sell:/, "selling ").replace(/-/g, " ")} (${l.reason})`).join("; ")}.` : ""
      const said = `${String(input.summary ?? "").slice(0, 1_000) || "The website is ready to review."}${open}${without}${skippedPicturesNote(cp.images)}`
      /* Round 84: which pictures were asked for and not made, and why, said plainly whatever the model wrote. */
      if (look.partial) {
        done.r = finished("partial", `${said} ${look.partial}`.trim(), look.failing ?? [], undefined, undefined, true)
        return { ok: false, reason: "The browser check still finds problems that must be fixed, and its rounds are used up. The job ends as partial and says so." }
      }
      done.r = finished("complete", `${said}${criticNote(cp.critic)}`, [], undefined, undefined, true)
      return { ok: true }
    }
    /* Round 31: a site wide fact is named in words in the summary the creator reads, not by its code. */
    const failing = [...new Set(errors.map((e) => e.path ?? (e.sectionId ? `section ${e.sectionId}` : SITE_FACT_WORDS[e.code] ?? (e.code.startsWith("site.need_sell_") ? "a way to buy what the store sells" : e.code))))]
    const repairable = errors.some((e) => !e.path || (cp.repairs[e.path] ?? 0) < job.budget.maxRepairsPerFile)
    if (cp.verifyCycles < job.budget.maxVerifyCycles && repairable) {
      cp.verifyCycles += 1
      setPhase("repair", `Fixing ${failing.length} thing${failing.length === 1 ? "" : "s"}`)
      return { ok: false, reason: `Not finished: ${errors.length} problem${errors.length === 1 ? "" : "s"} to fix first (round ${cp.verifyCycles} of ${job.budget.maxVerifyCycles}). Fix only these, then call finish again:\n${errors.slice(0, 20).map((e, i) => `${i + 1}. (${e.code}) ${e.path ? `${e.path}: ` : e.sectionId ? `[${e.sectionId}] ` : ""}${e.message.slice(0, 1_600)}`).join("\n")}${errors.length > 20 ? `\nand ${errors.length - 20} more, shown once these are fixed.` : ""}` }
    }
    const summary = `${String(input.summary ?? "").slice(0, 600)}${skippedPicturesNote(cp.images)} Not everything passed its checks, so this is a partial website: ${failing.slice(0, 8).join(", ")} still ${failing.length === 1 ? "has a problem" : "have problems"} (${errors.slice(0, 3).map((e) => e.code).join(", ")}). Everything is a draft; nothing is live.`.trim()
    done.r = finished("partial", summary, failing, undefined, undefined, true)
    return { ok: false, reason: "The checks still fail and the repair rounds are used up. The job ends as partial and says so." }
  }

  /*
    ═══════════════════════════════════════════════════════════════════════
     THE BROWSER CHECK: THE PAGES DRAWN AND MEASURED
    ═══════════════════════════════════════════════════════════════════════
    After every other check passes, the pages the job made are drawn in a headless browser at 1440 and 390 wide
    (lib/ai-builder/visual-critic) and measured.

    Changed on purpose (round 83). This used to be a design review: a vision model scored the pages on identity,
    composition and typography against Storelib's design rules, and a low score sent the agent back to "improve
    the design". That is a taste critic, and the owner asked for the model's own judgement. What is left is what a
    browser can measure and a visitor would hit (BROWSER_FACTS): the page scrolls sideways on a phone, text cannot
    be read against what is behind it, a picture does not load, the first call to action goes nowhere, a section
    draws empty, placeholder words are shown. Those block finish like a compile error. Nothing else from the
    report is acted on, and no rules or concept are handed to it.

    Bounded: MAX_CRITIC_ROUNDS checks per job, inside the invocation's time. No browser: "not checked in a
    browser", never a pass.
  */
  const browserCheck = async (): Promise<{ block?: string; partial?: string; failing?: string[] }> => {
    if (!deps.visualCritic) return {}
    const st: CriticState = cp.critic ? { ...cp.critic, gates: [...cp.critic.gates], open: [...cp.critic.open] } : { rounds: 0, targeted: false, gates: [], open: [] }
    cp.critic = st
    if (st.rounds >= MAX_CRITIC_ROUNDS) return {}
    const stored = await deps.store.listPages()
    const pages = pagesToReview(job, cp, stored)
    if (!pages.length) return {}
    /* No browser here at all: said once, plainly, and the job goes on. */
    const can = deps.visualCritic.available?.() ?? { ok: true as const }
    if (can.ok === false) {
      st.rounds = MAX_CRITIC_ROUNDS
      st.status = "unverified"
      st.reason = (can as { reason: string }).reason
      emit({ kind: "note", text: `Not checked in a browser: ${st.reason}.` })
      return {}
    }
    const left = opts.deadline - now() - 5_000
    if (left < CRITIC_MIN_MS) {
      if (!st.deferred) {
        st.deferred = true
        return { block: "Everything passes its checks. The browser check (the pages drawn at desktop and phone width and measured) needs a fresh moment: call finish again now with the same summary, changing nothing." }
      }
      st.rounds = MAX_CRITIC_ROUNDS
      st.status = "unverified"
      st.reason = "there was no time left to draw the pages"
      emit({ kind: "note", text: "Not checked in a browser: there was no time left to draw the pages." })
      return {}
    }
    cp.phase = "verify"
    emit({ kind: "phase", phase: "verify", label: "Checking the pages in a browser" })
    const files = await deps.store.listFiles()
    const sources: Record<string, string> = {}
    for (const f of files) if (f.text.trim()) sources[f.path] = f.text
    let report: CriticReport
    try {
      report = await deps.visualCritic({
        brief: job.prompt,
        pages,
        project: { pages: stored, settings: await deps.store.readSettings(), sources, capabilities: cp.caps ?? null },
        picturesAvailable: await picturesAvailable(deps),
        maxUsd: Math.max(0, capOf(job, deps) - (job.spentUsd + usage.usd)),
        timeoutMs: Math.min(CRITIC_MAX_MS, left),
      })
    } catch (thrown) {
      report = { status: "unverified", reason: `the browser check failed (${thrown instanceof Error ? thrown.message.slice(0, 120) : "no answer"})`, pages, defects: [], shots: [], usage: { usd: 0, inputTokens: 0, outputTokens: 0, calls: 0 }, ms: 0 }
    }
    /* Anything the check spent is the job's spend. */
    if (report.usage.calls > 0 || report.usage.usd > 0) {
      usage.usd = Math.round((usage.usd + report.usage.usd) * 1e6) / 1e6
      usage.inputTokens += report.usage.inputTokens
      usage.outputTokens += report.usage.outputTokens
      usage.calls += report.usage.calls
      cp.usd = Math.round((job.spentUsd + usage.usd) * 1e6) / 1e6
      cp.inputTokens += report.usage.inputTokens
      cp.outputTokens += report.usage.outputTokens
      emit({ kind: "spend", usd: report.usage.usd, inputTokens: report.usage.inputTokens, outputTokens: report.usage.outputTokens, iteration: cp.iteration })
    }
    st.rounds += 1
    st.status = report.status === "reviewed" ? "measured" : report.status
    st.reason = report.reason
    if (report.status === "unverified") {
      /* Nothing was drawn, so nothing passed or failed: said, and the job goes on. No second try. */
      st.rounds = MAX_CRITIC_ROUNDS
      st.gates = []
      st.open = []
      emit({ kind: "note", text: `Not checked in a browser: ${report.reason ?? "no browser was available"}.` })
      return {}
    }
    /* Only what the browser measured, and of that only what a visitor would hit. A judgement is never acted on. */
    const facts = report.defects.filter((d) => d.source === "measure" && BROWSER_FACTS.has(d.kind))
    const gates = facts.filter((d) => d.gate || d.severity === "critical")
    st.gates = gates.map(defectLine).slice(0, 8)
    st.open = gates.map((d) => plainDefect(d)).slice(0, 6)
    emit({ kind: "note", text: reviewWords(report.pages.length, gates.length), ...(report.shotKept ? { shot: true } : {}) })

    const last = st.rounds >= MAX_CRITIC_ROUNDS
    if (gates.length && !last) {
      setPhase("repair", `Fixing ${gates.length} thing${gates.length === 1 ? "" : "s"} the browser found`)
      return { block: repairList(st.rounds, gates) }
    }
    if (gates.length && last) {
      const failing = [...new Set(gates.map((d) => (d.sectionType ? `sections/${d.sectionType}.storelib` : `page ${d.page}`)))]
      return { partial: `Drawn in a browser, ${gates.length} thing${gates.length === 1 ? " is" : "s are"} still broken: ${gates.slice(0, 3).map(plainDefect).join("; ")}. Everything is a draft; nothing is live.`, failing }
    }
    return {}
  }

  /* Round P (P1): a picture's cost is the job's spend, like a model call's, and is reported the same way. */
  const spend = (usd: number) => {
    if (!(usd > 0)) return
    usage.usd = Math.round((usage.usd + usd) * 1e6) / 1e6
    cp.usd = Math.round((job.spentUsd + usage.usd) * 1e6) / 1e6
    emit({ kind: "spend", usd, inputTokens: 0, outputTokens: 0, iteration: cp.iteration })
  }
  const spendLeft = () => Math.max(0, capOf(job, deps) - (job.spentUsd + usage.usd))
  const tools = createToolSet({ job, deps, cp, emit, onFinish, setPhase, spend, spendLeft })


  while (!done.r) {
    if (await deps.cancelled?.().catch(() => false)) return stopFor("cancelled")
    const t = now()
    if (t - job.startedAt >= job.budget.maxWallMs) return stopFor("wall_clock")
    if (cp.iteration >= job.budget.maxIterations) return stopFor("iterations")
    if (t + job.budget.callReserveMs > opts.deadline || (opts.maxIterations !== undefined && sliceCalls >= opts.maxIterations)) {
      return result("running")
    }
    /*
      Round 85: A CALL STARTS ONLY WITH THE TIME THE LAST ONE NEEDED. A call that outlives the invocation is cut by
      its deadline: its tokens are spent and nothing comes back. The time the last call took (or was given before it
      was cut) is the room the next one waits for, up to a fresh invocation's.
    */
    const need = Math.max(job.budget.callReserveMs, Math.min(cp.callMs ?? 0, Math.max(job.budget.callReserveMs, job.budget.perInvocationMs - 30_000)))
    if (t + need > opts.deadline) return { ...result("running"), waiting: true }

    /* Round P (P5): by phase. Plan on the strong model, the build (the components) on the strong model at effort high, fixes on the loop model (./model-routing.ts). */
    const role: ModelRole = roleFor(cp.phase, deps.models)
    const maxOutputTokens = job.budget.maxOutputTokensPerCall
    const inputChars = AGENT_SYSTEM.length + JSON.stringify(TOOL_LIST).length + JSON.stringify(turns).length
    const spent = job.spentUsd + usage.usd
    if (spent >= capOf(job, deps) || spent + worstCaseUsd(role.model, inputChars, maxOutputTokens) > capOf(job, deps)) return stopFor("spend")

    let turn: ProviderTurn
    const timer = AbortSignal.timeout(Math.max(5_000, opts.deadline - t))
    const callStart = Date.now()
    try {
      turn = await role.provider.complete({
        model: role.model,
        system: AGENT_SYSTEM,
        turns,
        tools: TOOL_LIST,
        maxOutputTokens,
        effort: role.effort,
        cacheKey: `ai-builder:${job.installId}`,
        signal: timer,
      })
    } catch (thrown) {
      /*
        Round 85: CUT BY THIS INVOCATION'S OWN DEADLINE, not the service failing. Three of those in a row ended a
        working job as "The AI service failed 3 times". It waits for an invocation with the time this call was given
        and more; only a call that does not fit even a fresh invocation, three times running, ends the job.
      */
      if (timer.aborted) {
        cp.callMs = Math.max(cp.callMs ?? 0, Date.now() - callStart + 15_000)
        cp.deadlineCuts = (cp.deadlineCuts ?? 0) + 1
        if (cp.deadlineCuts >= MAX_FAILURES && cp.callMs >= job.budget.perInvocationMs - 30_000) {
          return finished(madeSomething() ? "partial" : "failed", `Each step of the AI took longer than the server gives one step, ${MAX_FAILURES} times in a row.${madeSomething() ? " What was made is kept as a draft." : ""}`, [], undefined, "step_too_long")
        }
        emit({ kind: "note", text: "That step needed more time than was left. It starts again with more." })
        return { ...result("running"), waiting: true }
      }
      cp.failures += 1
      const message = thrown instanceof Error ? thrown.message.slice(0, 300) : "The model did not answer."
      emit({ kind: "error", message, retryable: cp.failures < MAX_FAILURES })
      if (cp.failures >= MAX_FAILURES) {
        return finished(madeSomething() ? "partial" : "failed", `The AI service failed ${MAX_FAILURES} times in a row (${message}).${madeSomething() ? " What was made is kept as a draft." : ""}`, [], undefined, message)
      }
      continue
    }
    cp.failures = 0
    cp.deadlineCuts = 0
    cp.callMs = Date.now() - callStart
    cp.iteration += 1
    sliceCalls += 1
    const callUsd = costOf(rateFor(role.model) ? role.model : OPUS_FALLBACK, turn.usage).usd
    usage.usd = Math.round((usage.usd + callUsd) * 1e6) / 1e6
    usage.inputTokens += turn.usage.inputTokens
    usage.outputTokens += turn.usage.outputTokens
    usage.calls += 1
    cp.usd = Math.round((job.spentUsd + usage.usd) * 1e6) / 1e6
    cp.inputTokens += turn.usage.inputTokens
    cp.outputTokens += turn.usage.outputTokens
    emit({ kind: "spend", usd: callUsd, inputTokens: turn.usage.inputTokens, outputTokens: turn.usage.outputTokens, iteration: cp.iteration })

    if (turn.stop === "refusal") {
      turns.push({ role: "assistant", content: turn.text, toolCalls: turn.toolCalls, raw: turn.raw })
      return finished(madeSomething() ? "partial" : "failed", "The AI declined this request.", [], undefined, "refusal")
    }

    /*
      Round 85: CUT OFF INSIDE A TOOL CALL. A turn stopped at max_tokens can end inside a tool call whose arguments are
      only partly written (the provider parses what arrived). Run, a page list cut short replaced the whole page with
      its first section. Nothing of such a turn is run: it is kept as text, and the model is asked for smaller steps.
    */
    if (turn.stop === "length" && turn.toolCalls.length) {
      turns.push({ role: "assistant", content: turn.text.trim() || "(cut off)", toolCalls: [] })
      turns.push({ role: "user", content: `Your last reply was cut off at the output limit inside a tool call, so none of its ${turn.toolCalls.length} tool call${turn.toolCalls.length === 1 ? "" : "s"} ran and nothing changed. Send them again in smaller steps: one file per write_file, one page per call.` })
      continue
    }

    turns.push({ role: "assistant", content: turn.text, toolCalls: turn.toolCalls, raw: turn.raw })

    if (!turn.toolCalls.length) {
      cp.nudges += 1
      if (cp.nudges > MAX_NUDGES) {
        const said = await onFinish({ summary: turn.text || "Finished." })
        if (done.r) break
        /* The list itself (verify's errors or the design review's defects): "listed above" listed nothing before. */
        turns.push({ role: "user", content: said.ok === false && said.reason ? `${said.reason}` : "Fix the problems listed above, then call finish." })
        continue
      }
      turns.push({ role: "user", content: turn.stop === "length" ? "Your answer was cut off. Use the tools in smaller steps: one file per write_file." : "Carry on with the tools. When the website is done, call finish." })
      continue
    }
    cp.nudges = 0

    const results: ToolResult[] = []
    /*
      Round P (P1): pictures asked for in the same turn are made side by side, three at a time: a run of
      consecutive generate_image / find_photo calls is answered together, results in the order asked.
    */
    const pictureRuns = new Map<number, () => Promise<string[]>>()
    for (let i = 0; i < turn.toolCalls.length; i++) {
      if (!PICTURE_TOOLS.has(turn.toolCalls[i].name) || (i > 0 && PICTURE_TOOLS.has(turn.toolCalls[i - 1].name))) continue
      let j = i
      while (j < turn.toolCalls.length && PICTURE_TOOLS.has(turn.toolCalls[j].name)) j++
      const run = turn.toolCalls.slice(i, j)
      if (run.length > 1) pictureRuns.set(i, () => inPool(run.map((call) => () => runTool(tools, call.name, call.argumentsJson, emit, now)), PICTURE_CONCURRENCY))
    }
    const settled = new Map<number, string>()
    for (const [index, call] of turn.toolCalls.entries()) {
      if (done.r) {
        results.push({ id: call.id, output: JSON.stringify({ ok: false, reason: "The job already finished." }) })
        continue
      }
      if (await deps.cancelled?.().catch(() => false)) {
        results.push({ id: call.id, output: JSON.stringify({ ok: false, reason: "Cancelled." }) })
        turns.push({ role: "tool", results })
        return stopFor("cancelled")
      }
      const run = pictureRuns.get(index)
      if (run) (await run()).forEach((output, k) => settled.set(index + k, output))
      const ready = settled.get(index)
      results.push({ id: call.id, output: ready ?? (await runTool(tools, call.name, call.argumentsJson, emit, now)) })
    }
    turns.push({ role: "tool", results })
    turns = compactLive(turns)
  }

  if (pendingEnd) emit(pendingEnd)
  /* Built again so the checkpoint holds the last tool results too. */
  const end = done.r as SliceResult | null
  const final = cp.final as LoopCheckpoint["final"]
  return end && final ? result(final.status, final.summary, cp.stopped, end.error) : result("running")
}

/** Round 31: what a site wide check is called in the summary a creator reads. */
const SITE_FACT_WORDS: Record<string, string> = { "site.need_cart": "the way to the cart", "site.need_search": "search", "site.home_products": "showing the products on home", "site.home_buy": "the way to buy from home", "site.need_blog": "the link to the blog", "site.asked_page": "a page you asked for", "site.need_policies": "the links to the policy pages", "site.need_account": "the link to the account", "site.need_mobile_menu": "the menu on a phone", "site.need_book": "the way to book", "site.need_community": "the way into the community", "site.need_theme": "the theme's settings", "site.seo_missing": "the search titles", "site.page_untouched": "pages still as the template installed them", "site.unreachable": "a page nothing links to", "site.template_undecided": "the shop's templates" }

/* ── the design review's words (round O, O4) ─────────────────────────── */

/** Which pages the review looks at: home first on a new site, then the pages the job made or whose components it wrote. */
export function pagesToReview(job: AgentJobInput, cp: LoopCheckpoint, stored: { key: string; sections: { type: string; hidden?: boolean }[] }[]): string[] {
  const scoped = !!job.edit || job.redesign === "changes"
  const types = new Set(cp.filesTouched.map((p) => /^sections\/(.+)\.storelib$/.exec(p)?.[1]).filter((t): t is string => !!t))
  const has = (key: string) => stored.some((p) => p.key === key && p.sections.some((s) => !s.hidden))
  const order: string[] = []
  const add = (key: string) => {
    if (!order.includes(key) && has(key)) order.push(key)
  }
  if (!scoped) add("home")
  for (const key of cp.pagesTouched) add(key)
  for (const p of stored) if (p.sections.some((s) => types.has(s.type))) add(p.key)
  return order
}

/** One defect in the creator's words: where and what. */
function plainDefect(d: Defect): string {
  return `${d.page}${d.sectionType ? ` (${d.sectionType.replace(/^ai_/, "").replace(/_/g, " ")})` : ""}: ${d.what.replace(/\.$/, "")}`.slice(0, 220)
}

/**
 * What the browser check may block finish for: things a browser measures and a visitor hits. Changed on purpose
 * (round 83): not a missing call to action, a heading's wrap, a tap target's size, an empty picture slot or how
 * many items a list has, which are the design's own business.
 */
export const BROWSER_FACTS: ReadonlySet<DefectKind> = new Set<DefectKind>(["overflow", "contrast", "image-broken", "dead-cta", "placeholder-copy", "empty-section"])

/** The progress panel's line after the browser check. Plain, short. */
function reviewWords(pages: number, gates: number): string {
  return `Checked ${pages === 1 ? "the page" : `${pages} pages`} in a browser on desktop and phone: ${gates === 0 ? "nothing broken" : `${gates} thing${gates === 1 ? "" : "s"} to fix`}.`
}

/** What the finish tool tells the agent to fix: specific, numbered, and bounded. */
function repairList(round: number, gates: Defect[]): string {
  const lines = gates.slice(0, 14).map((d, i) => `${i + 1}. ${defectLine(d)}${d.sectionType ? ` (file sections/${d.sectionType}.storelib)` : ""}`)
  return `Not finished: the pages were drawn in a browser (1440 and 390 wide, scripts off) and ${gates.length} thing${gates.length === 1 ? " is" : "s are"} broken for a visitor (check ${round} of ${MAX_CRITIC_ROUNDS}). Fix only these, in the named component or that section's settings, then call finish again:\n${lines.join("\n")}`
}

/** What the finish summary says about the browser check, honestly. */
export function criticNote(st: CriticState | undefined): string {
  if (!st || !st.status) return ""
  if (st.status === "unverified") return ` Not checked in a browser: ${st.reason ?? "no browser was available"}.`
  return " Checked in a browser on desktop and phone."
}

/** The saved turns after the brief: what the checkpoint had before this slice, then this slice's live turns. */
function toCheckpointTurnsTail(cp: LoopCheckpoint, fresh: AgentTurn[]): LoopCheckpoint["turns"] {
  const before = cp.turns.slice(1)
  /* The first live turn is the brief (or the resume digest), which the checkpoint already holds as turns[0] + before. */
  return [...before, ...toCheckpointTurns(fresh)].slice(-400)
}

/** Round P (P1): the picture tools, run side by side within a turn, at most this many at once. */
const PICTURE_TOOLS = new Set<string>(["generate_image", "find_photo"])
export const PICTURE_CONCURRENCY = 3

/** Runs the tasks with at most `limit` at once; the results in the tasks' order. */
export async function inPool<T>(tasks: (() => Promise<T>)[], limit: number): Promise<T[]> {
  const out: T[] = new Array(tasks.length)
  let next = 0
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++
      out[i] = await tasks[i]()
    }
  }
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), tasks.length) }, worker))
  return out
}

/** One tool call: arguments parsed, the tool run, its result as the JSON text the model reads. Errors are results. */
export async function runTool(tools: ToolSet, name: string, argumentsJson: string, emit: (e: EventDraft) => void, now: () => number = Date.now): Promise<string> {
  const started = now()
  if (!(AGENT_TOOL_NAMES as readonly string[]).includes(name)) return JSON.stringify({ ok: false, error: `There is no tool "${name}".` })
  let args: Record<string, unknown>
  try {
    args = argumentsJson.trim() ? (JSON.parse(argumentsJson) as Record<string, unknown>) : {}
    if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("not an object")
  } catch {
    emit({ kind: "tool", tool: name as AgentToolName, summary: "arguments were not JSON", ok: false, ms: 0 })
    return JSON.stringify({ ok: false, error: "The arguments were not a JSON object. Send them again." })
  }
  let output: unknown
  try {
    output = await (tools[name as AgentToolName] as (input: unknown) => Promise<unknown>)(args)
  } catch (thrown) {
    output = { ok: false, error: `The tool failed: ${(thrown instanceof Error ? thrown.message : String(thrown)).slice(0, 300)}` }
  }
  const ok = !(output && typeof output === "object" && "ok" in output && (output as { ok: unknown }).ok === false)
  emit({ kind: "tool", tool: name as AgentToolName, summary: summarise(name, args, output), ok, ms: Math.max(0, now() - started) })
  const text = JSON.stringify(output)
  return text.length > 80_000 ? `${text.slice(0, 80_000)}…` : text
}

/** A short line for the progress view: never a file body. */
function summarise(name: string, args: Record<string, unknown>, output: unknown): string {
  const o = (output ?? {}) as { ok?: boolean; issues?: ValidationIssue[]; reason?: string }
  const target = typeof args.path === "string" ? args.path : typeof args.page === "string" ? `page ${args.page}` : typeof args.key === "string" ? `page ${args.key}` : typeof args.query === "string" ? `"${args.query.slice(0, 60)}"` : typeof args.label === "string" ? args.label.slice(0, 80) : ""
  const errors = Array.isArray(o.issues) ? o.issues.filter((i) => i.severity === "error").length : 0
  /* A plan that could not be read says so in words, never as an ok line (round M). */
  if (name === "report_progress" && o.ok === false) {
    const has = (code: string) => Array.isArray(o.issues) && o.issues.some((i) => i.code === code)
    if (has("plan.site_invalid")) return `The site plan needs another pass (${errors} thing${errors === 1 ? "" : "s"} to fix)`.slice(0, 200)
    return "The site plan comes first: the pages and their sections"
  }
  /* Round P (P1): pictures in plain words, never the prompt: "Made the hero photo". */
  if (name === "generate_image" || name === "find_photo") {
    const purpose = typeof args.purpose === "string" ? args.purpose : name === "find_photo" ? "stock" : undefined
    return o.ok === false ? `${makingWords(purpose).replace(/^Making/, "Could not make")}: ${String(o.reason ?? "refused").replace(/\.$/, "").slice(0, 120)}`.slice(0, 200) : makingWords(purpose, true)
  }
  return `${name.replace(/_/g, " ")}${target ? ` ${target}` : ""}${o.ok === false ? (errors ? `: ${errors} error${errors === 1 ? "" : "s"}` : o.reason ? `: ${String(o.reason).slice(0, 60)}` : ": refused") : ""}`.slice(0, 200)
}

/** The menus the site's header and footer draw: the store's on a template site, the theme's own otherwise. */
export async function currentMenus(deps: Pick<AgentDeps, "store">, materia: boolean, settings: Record<string, unknown>, pageKeys: readonly string[]): Promise<Menus | null> {
  if (materia && deps.store.readStoreMenus) return materiaMenusToStart(await deps.store.readStoreMenus(), pageKeys)
  const own = settings.menus
  return own && typeof own === "object" && !Array.isArray(own) ? (own as Menus) : null
}

/**
 * VERIFY: every file the job touched and the site (validateAll), every page it touched drawn (the render check and
 * the editor's runtime errors), and the facts of a whole site.
 *
 * Changed on purpose (round 83). Gone from here: the anti slop review of the files and the drawn pages (banned
 * looks, fonts, words and layouts), the novelty comparison with other sites, the required visual concept, the
 * section counts, the likeness score against the starting template, and "a new website must write a component"
 * (a site built well from its theme's sections needs none). Everything left is something that is broken or untrue
 * for a visitor whatever the site looks like.
 */
export async function verify(job: AgentJobInput, deps: AgentDeps, cp: LoopCheckpoint): Promise<ValidationIssue[]> {
  const ctx = { job, deps, cp }
  const issues = await validateAll(ctx)
  const stored = await deps.store.listPages()
  /* An edit, and a redesign that makes only the changes asked (round M), answer for what they touched; the rest of the site is the person's. */
  const scoped = job.edit || job.redesign === "changes"
  const pages = scoped ? cp.pagesTouched : stored.map((p) => p.key)
  /* A new website's page that shows nothing of its own is not finished. The theme's template pages (product, search...) are not the agent's to fill. */
  if (!scoped) for (const p of stored) if ((p.key === "home" || cp.pagesTouched.includes(p.key)) && !p.sections.some((s) => !s.hidden && !s.group && s.type !== "header" && s.type !== "footer")) issues.push({ severity: "error", code: "page.empty", message: `The page ${p.key} has no sections of its own, so a visitor would see only the header and footer. Place sections on it with set_page_sections${p.key === "home" ? "" : `, or remove it with remove_page`}.` })
  const wiringRoutes = scoped ? null : siteAddresses(stored.map((p) => p.key), cp.caps ?? null, !!cp.materia?.install)
  for (const page of pages) {
    const r = await renderPage(ctx, page)
    /* Round P (P5): on a new website or a full redesign a visibly empty section, or an empty picture frame drawn to visitors, blocks finish. */
    issues.push(...r.issues.map((i) => ({ ...i, ...(!scoped && (i.code === "render.empty" || i.code === "render.empty_media") ? { severity: "error" as const } : {}), message: `${page}: ${i.message}` })))
    /*
      Round 84: WIRED, READ FROM THE DRAWN PAGE (./site-whole.ts wiringIssues). On a new website the markup the
      engine drew is checked for the behaviour a visitor depends on: the product page has a real add to cart or buy
      link, the header opens the bag, a search form submits to /search with its field, a panel of the site's own has
      its parts and an opener, and every link in the drawn header and footer goes to an address the site has.
    */
    if (wiringRoutes && r.drawn?.html) issues.push(...wiringIssues({ page, html: r.drawn.html, caps: cp.caps ?? null, materia: !!cp.materia?.install, mode: job.mode, broken: (href) => brokenRoute(href, wiringRoutes), leftOut: cp.leftOut ?? [] }))
  }
  const allFiles = await deps.store.listFiles()
  const src: Record<string, string> = {}
  for (const f of allFiles) if (f.text.trim()) src[f.path] = f.text
  const settings = await deps.store.readSettings()
  const materia = isMateriaInstall(src)
  /* The whole site: the pages the plan promised, a frame on a blank site, every page reachable (./site-plan.ts), and what this store's site needs (./site-whole.ts). */
  if (!job.edit && !job.redesign) {
    const drawnMenus = materia && deps.store.readStoreMenus ? await currentMenus(deps, true, settings, stored.map((p) => p.key)).catch(() => null) : null
    issues.push(...completenessIssues({ pages: stored, sources: src, settings, caps: cp.caps ?? null, mode: job.mode, plan: cp.sitePlan ?? null, materia, menus: drawnMenus, leftOut: cp.leftOut ?? [], start: cp.start ?? null }))
  }
  /*
    Items and pictures (./content-check.ts): a placed ai_ section's items are real (not empty, not "Item 1", not
    copies of one another). An edit or a change-only redesign answers for the sections whose files it wrote.
  */
  {
    const touchedTypes = new Set(cp.filesTouched.map((p) => /^sections\/(.+)\.storelib$/.exec(p)?.[1]).filter((t): t is string => !!t))
    const placed = scoped ? stored.filter((p) => cp.pagesTouched.includes(p.key)).map((p) => ({ ...p, sections: p.sections.filter((s) => touchedTypes.has(s.type)) })) : stored
    issues.push(...blockIssues({ pages: placed, sources: src, caps: cp.caps ?? null }))
    issues.push(...imageSlotIssues({ pages: placed, sources: src, picturesAvailable: await picturesAvailable(deps) }))
  }
  /*
    Round 84: the pictures, as facts (./picture-check.ts): none of the template's own left, no picture in two spots,
    no made or stock face beside a name, no made picture standing in for a product, no broken address, alt text.
    An edit answers for the pages it touched, with warnings for repeats it may have inherited.
  */
  issues.push(...pictureIssues({ pages: scoped ? stored.filter((p) => cp.pagesTouched.includes(p.key)) : stored, sources: src, demo: cp.demoPictures, scoped: !!scoped }))
  /* Round 31: no price, rating or count of customers nobody gave, no placeholder words (./store-check.ts). The way to the cart and search is a need of ./site-whole.ts, checked above. */
  if (!job.edit && !job.redesign) issues.push(...storeIssues({ pages: stored, sources: src, settings, caps: cp.caps ?? null, prompt: job.prompt }))
  /* Round 31, third pass: what the store's data and the request imply the site has (products on home that can be bought, no empty product section, a page asked for). The blog and the policies are needs of ./site-whole.ts. */
  if (!job.edit && !job.redesign) {
    const homeNow = stored.find((p) => p.key === "home")?.sections ?? []
    /* Home showing the products (round 31) and each kind being buyable somewhere a visitor can reach (round 84) are two gaps: a shop link in the menu closes the second and not the first, so both are said in the same round. A kind left out on purpose is not asked for on home. */
    const skipHomeProducts = (cp.leftOut ?? []).some((l) => l.need.startsWith("sell:"))
    issues.push(...storeFloorIssues({ pages: stored, sources: src, settings, caps: cp.caps ?? null, prompt: job.prompt, frameLinks: chromeLinks(homeNow, src, settings), materia, refusedBindings: cp.refusedBindings, skipHomeProducts }))
  }
  /* A site that started from a template says none of the template's sample words (./demo-content.ts). */
  if (!job.edit && !job.redesign && cp.demo) issues.push(...demoIssues(cp.demo, stored))
  /* A template site's menus are the store's: a sample link to a collection or page this store does not have goes nowhere. */
  if (!job.edit && !job.redesign && materia && deps.store.readStoreMenus) {
    const menus = await currentMenus(deps, true, settings, stored.map((p) => p.key)).catch(() => null)
    const routes = siteAddresses(stored.map((p) => p.key), cp.caps ?? null, true)
    const gone = brokenMenuLinks(menus, (url) => brokenRoute(url, routes))
    if (gone.length) issues.push({ severity: "error", code: "menu.broken_link", message: `${gone.length} menu link${gone.length === 1 ? " goes" : "s go"} to an address this site does not have: ${gone.slice(0, 12).join("; ")}. Send the menu again with set_menu { "handle": "<handle>", "links": [{ "title", "url" }] } (or "remove" with the urls to take out), each url a page that exists (list_pages), a product or collection address from list_capabilities, or /products, /collections, /cart, /search.` })
  }
  return issues
}

/**
 * Whether this job can make or find pictures: an image slot must then hold one before finish. P1's image service
 * (`deps.images.available()`: a generation provider or stock search); `imageProvider` overrides it (tests, an
 * environment that wants slots enforced or relaxed). Neither: none, and sections are made text-forward.
 */
export async function picturesAvailable(deps: Pick<AgentDeps, "imageProvider" | "images">): Promise<boolean> {
  try {
    if (deps.imageProvider) return (await deps.imageProvider()) === true
    if (!deps.images) return false
    const a = await deps.images.available()
    return !!a?.generate || a?.stock === true
  } catch {
    return false
  }
}
