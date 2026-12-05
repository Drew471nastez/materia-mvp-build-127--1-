/**
 * ===========================================================================
 *  A RUN, AS ONE ORDERED LIST OF STEPS
 * ===========================================================================
 * Round 83. The owner: "Make the states of the planning of Ask AI Storelib
 * work better: smoother, cleaner."
 *
 * WHAT WAS WRONG (read from the code before this file existed):
 *
 *   • Two things said the same step. The chat drew one line with a band of
 *     light ("Editing the Hero section") and, under it, a row saying the
 *     same words with a dot. When the run ended the line was removed and
 *     everything under it moved up by its height.
 *   • A headline was keyed by its words, so the second "Planning" of a run
 *     set the FIRST row back to running: a finished row at the top of the
 *     list lit up again while nothing at the bottom was working.
 *   • Every tool call was its own top level row. A run that touches three
 *     sections listed fifteen rows, and the thread scrolled under them.
 *   • The plan was a paragraph of pre-wrapped text inside the list, as tall
 *     as it was long, and a request in parts was said twice: once in that
 *     paragraph and again as "Part 1 of 3" rows.
 *   • Stop marked the step in hand as done, with a check. The exchange was
 *     tagged "done". Nothing but the word "Stopped." told the two apart.
 *   • A run that changed nothing ended with no summary at all.
 *   • A site build's panel drew its events as a log: no step was ever done
 *     (phases kept a dot for ever), the spinner sat on whichever line was
 *     newest, the oldest lines were cut off the top once there were sixty
 *     (every row moved), a repeated check was a new line each time, and a
 *     status the panel did not know left a card with no button on it.
 *   • Notes and errors of a build were shown in the server's own words.
 *
 * WHAT IT IS NOW. One reducer. A run is `steps`, in the order they began,
 * each with a key it keeps for life (so its row is never remounted) and one
 * of five states:
 *
 *   waiting   said in the plan, not begun
 *   working   in hand; `detail` is the concrete thing ("Editing the Hero section")
 *   done      over
 *   failed    did not work; `reason` says why where the run said
 *   stopped   the run ended before it was over (stopped by the creator, or
 *             the run failed elsewhere)
 *
 * Six kinds of event move it: plan, start, line/detail, done, fail, and at
 * the end summary and end. Anything else is ignored, so a server that gains
 * a new kind of progress line breaks nothing here. Rules that keep it calm:
 *
 *   ONLY EVER APPENDED. A step goes in at the end. Nothing is inserted
 *   above a row that is on screen and no row is removed.
 *   SAID ONCE. The same words twice in a row are one row that counts. A
 *   step that runs again after others is a new row at the end, never the
 *   old row lit again; and "Planning", which comes round every turn, is
 *   the detail of the step in hand after its first time.
 *   LATE AND TWICE ARE HARMLESS. An event with an `id` already seen is
 *   dropped; a `done` for a step that is not open changes nothing; an event
 *   after the end changes nothing but the summary.
 *   NOTHING WORKS AFTER THE END. `end` settles every row.
 *
 * The two adapters at the bottom turn the chat's lines and a build's events
 * into those events. Words go through ./run-words.ts. Pure: driven by
 * tests/ask-states-r83.test.ts.
 */
import type { AgentEvent } from "@/lib/ai-builder/types"
import { toolStep } from "./ai-site/live-build"
import { componentName } from "./ai-site/agent-progress"
import { GENERIC_STEP, endStatus, plainLabel, toolWords, type RunStatus } from "./run-words"

export type { RunStatus } from "./run-words"
export type StepState = "waiting" | "working" | "done" | "failed" | "stopped"

/** One thing a step did, listed under it when it is opened. */
export interface StepLine {
  key: string
  label: string
  state: "working" | "done" | "failed"
  /** How many in a row said the same thing. */
  count: number
  /** A problem found, not a failure of the step: "Found 2 problems". */
  problem?: boolean
}

export interface RunStep {
  /** Kept for the life of the run: the row's React key. */
  key: string
  label: string
  state: StepState
  /** What is in hand while it works. Cleared when it settles. */
  detail?: string
  /** Why it failed, in plain words, when the run said. */
  reason?: string
  lines: StepLine[]
  /** Lines past LINES_KEPT, counted and not kept. */
  more: number
  /** How many times it ran. 0 for a step the plan named that never began. */
  count: number
  /** Lines that arrive while it works are listed under it. */
  group: boolean
  /** Over as soon as the next step begins, whether or not the server said so. */
  implicit: boolean
}

export interface RunSummary {
  /** One sentence of what changed. */
  text?: string
  /** The sections it changed, by the names the sidebar uses. */
  sections: string[]
}

export interface RunList {
  steps: RunStep[]
  /** What it is thinking, while it thinks. Folded away when the next step begins. */
  thinking: string
  status: RunStatus
  /** The final status as the server sent it, when it was not one this knows. */
  statusRaw?: string
  /** Why the run failed. */
  reason?: string
  summary: RunSummary | null
  /** What the server said the outcome was before the stream closed ("no_change"). */
  claim?: RunStatus
  /** Event ids already taken. */
  seen: Readonly<Record<string, true>>
  /** Where a key lives now: a step's key, or "step\nline" for a line. "" for one that was folded into a detail. */
  home: Readonly<Record<string, string>>
}

export type RunEvent = { id?: string } & (
  | { type: "plan"; items?: { key: string; label: string }[]; text?: string }
  | {
      type: "start"
      key: string
      label: string
      group?: boolean
      implicit?: boolean
      detail?: string
      /** Words the list already has, said again while another step is in hand, are that step's detail and not a new row ("Planning", every turn). */
      fold?: boolean
    }
  | { type: "line"; key: string; label: string; state?: StepLine["state"]; problem?: boolean }
  | { type: "detail"; key?: string; text: string }
  | { type: "done"; key: string }
  | { type: "fail"; key: string; reason?: string }
  | { type: "thinking"; text: string }
  | { type: "summary"; text?: string; sections?: string[]; status?: unknown }
  | { type: "end"; status: unknown; reason?: string }
)

export const EMPTY_RUN: RunList = { steps: [], thinking: "", status: "working", summary: null, seen: {}, home: {} }

/** Lines kept under one step. A build writes a few dozen files; past this they are counted. */
export const LINES_KEPT = 120
/** The plan's own row. */
export const PLAN_KEY = "plan"
/** The row a run opens with, before the server has said anything. */
export const OPENING_KEY = "~open"

/** A run that has just been sent: one row, working, so the list is there from the first frame. */
export function openRun(label: string): RunList {
  return { ...EMPTY_RUN, steps: [step(OPENING_KEY, label, "working", { group: true, implicit: true })] }
}

function step(key: string, label: string, state: StepState, o: { group?: boolean; implicit?: boolean; detail?: string } = {}): RunStep {
  return { key, label, state, lines: [], more: 0, count: 1, group: o.group ?? false, implicit: o.implicit ?? false, ...(o.detail ? { detail: o.detail } : {}) }
}

const over = (s: StepState) => s === "done" || s === "failed" || s === "stopped"

/** A step settled: nothing under it is still going and it has nothing in hand. */
function settle(s: RunStep, state: Exclude<StepState, "waiting" | "working">, reason?: string): RunStep {
  const lineState: StepLine["state"] = state === "failed" ? "failed" : "done"
  const lines = s.lines.some((l) => l.state === "working") ? s.lines.map((l) => (l.state === "working" ? { ...l, state: lineState } : l)) : s.lines
  const { detail: _detail, ...rest } = s
  void _detail
  return { ...rest, state, lines, ...(reason ? { reason } : {}) }
}

const replaceAt = <T,>(list: T[], at: number, item: T): T[] => {
  const next = list.slice()
  next[at] = item
  return next
}

/** The newest step that is working, a group first asked for when `group`. */
function workingAt(steps: RunStep[], group = false): number {
  for (let i = steps.length - 1; i >= 0; i--) if (steps[i].state === "working" && (!group || steps[i].group)) return i
  return -1
}

function sentences(text: string): string[] {
  const out: string[] = []
  for (const raw of text.split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9])/)) {
    const line = plainLabel(raw.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, ""))
    if (line) out.push(line)
  }
  return out.slice(0, 8)
}

/**
 * The list with one more event in it. The same object back when the event
 * changes nothing, so a caller can skip the render.
 */
export function reduceRun(list: RunList, event: RunEvent): RunList {
  if (!event || typeof event !== "object" || typeof event.type !== "string") return list
  if (event.id) {
    if (list.seen[event.id]) return list
    const next = apply(list, event)
    return { ...next, seen: { ...next.seen, [event.id]: true } }
  }
  return apply(list, event)
}

/** Every event of a batch, in the order given. */
export function reduceRunAll(list: RunList, events: readonly RunEvent[]): RunList {
  let next = list
  for (const e of events) next = reduceRun(next, e)
  return next
}

function apply(list: RunList, event: RunEvent): RunList {
  const ended = list.status !== "working"

  if (event.type === "summary") {
    const text = typeof event.text === "string" ? event.text.replace(/\s+/g, " ").trim() : ""
    const sections = Array.isArray(event.sections) ? event.sections.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim()) : []
    const claimed = event.status === undefined ? undefined : endStatus(event.status)
    const claim = claimed && claimed !== "unknown" ? claimed : list.claim
    if (!text && !sections.length && claim === list.claim) return list
    const was = list.summary
    const summary: RunSummary = { ...(text || was?.text ? { text: text || was?.text } : {}), sections: sections.length ? sections : (was?.sections ?? []) }
    /* A claim that arrives after the stream closed still refines a plain "done". */
    const status = ended && list.status === "done" && claim && claim !== "done" ? claim : list.status
    return { ...list, summary, status, ...(claim ? { claim } : {}) }
  }

  if (ended) return list

  switch (event.type) {
    case "thinking": {
      const text = typeof event.text === "string" ? event.text.trim().slice(-600) : ""
      return text && text !== list.thinking ? { ...list, thinking: text } : list
    }

    case "plan": {
      if (event.items?.length) {
        const fresh = event.items.filter((item) => item && typeof item.key === "string" && item.key && list.home[item.key] === undefined && !list.steps.some((s) => s.key === item.key))
        const added = fresh.map((item) => ({ ...step(item.key, plainLabel(item.label) || GENERIC_STEP, "waiting", { group: true }), count: 0 }))
        return added.length ? { ...list, steps: [...list.steps, ...added] } : list
      }
      const lines = sentences(typeof event.text === "string" ? event.text : "").map((label, i): StepLine => ({ key: `${PLAN_KEY}:${i}`, label, state: "done", count: 1 }))
      if (!lines.length) return list
      const at = list.steps.findIndex((s) => s.key === PLAN_KEY)
      if (at >= 0) return { ...list, steps: replaceAt(list.steps, at, { ...list.steps[at], lines }) }
      return { ...list, steps: [...list.steps, { ...step(PLAN_KEY, "Plan", "done"), lines }] }
    }

    case "start": {
      const label = plainLabel(event.label) || GENERIC_STEP
      const detail = event.detail ? plainLabel(event.detail) : ""
      const homeKey = list.home[event.key] ?? event.key
      const at = list.steps.findIndex((s) => s.key === homeKey)
      const last = list.steps.length - 1
      if (at >= 0) {
        const s = list.steps[at]
        if (s.state === "working") return detail && detail !== s.detail ? { ...list, steps: replaceAt(list.steps, at, { ...s, detail }) } : list
        if (s.state === "waiting" || at === last) {
          const reopened: RunStep = { ...s, state: "working", count: s.count + 1, ...(detail ? { detail } : {}) }
          delete reopened.reason
          return { ...list, thinking: "", steps: replaceAt(closeImplicit(list.steps, at), at, reopened) }
        }
      }
      /* Words the list already has, while something else is in hand: they are what that step is doing now. */
      const inHand = workingAt(list.steps)
      if (event.fold && inHand >= 0 && list.steps[inHand].label !== label && list.steps.some((s) => s.label === label)) {
        const s = list.steps[inHand]
        return s.detail === label ? list : { ...list, steps: replaceAt(list.steps, inHand, { ...s, detail: label }) }
      }
      if (at >= 0) {
        /* It ran, other steps came after, and it runs again: a row of its own at the end. The old row stays as it was. */
        const again = `${event.key}~${list.steps.filter((x) => x.key.startsWith(`${event.key}~`)).length + 2}`
        return {
          ...list,
          thinking: "",
          steps: [...closeImplicit(list.steps, -1), step(again, label, "working", { group: event.group, implicit: event.implicit, detail })],
          home: { ...list.home, [event.key]: again },
        }
      }
      /* The same words as the row before it: that row, working again. */
      if (last >= 0 && list.steps[last].label === label && list.steps[last].state !== "waiting") {
        const s = list.steps[last]
        const reopened: RunStep = { ...s, state: "working", count: s.state === "working" ? s.count : s.count + 1, ...(detail ? { detail } : {}) }
        delete reopened.reason
        return { ...list, thinking: "", steps: replaceAt(list.steps, last, reopened), home: { ...list.home, [event.key]: s.key } }
      }
      return { ...list, thinking: "", steps: [...closeImplicit(list.steps, -1), step(event.key, label, "working", { group: event.group, implicit: event.implicit, detail })] }
    }

    case "detail": {
      const text = plainLabel(event.text)
      if (!text) return list
      const target = event.key ? list.steps.findIndex((s) => s.key === (list.home[event.key!] ?? event.key)) : workingAt(list.steps)
      if (target < 0) {
        if (event.key || list.steps.length) return list
        return { ...list, steps: [step(`~d:${text}`, text, "working", { group: true, implicit: true })] }
      }
      const s = list.steps[target]
      if (s.state !== "working" || s.detail === text || s.label === text) return list
      return { ...list, steps: replaceAt(list.steps, target, { ...s, detail: text }) }
    }

    case "line": {
      const label = plainLabel(event.label)
      const state = event.state ?? "done"
      const home = list.home[event.key]
      if (home !== undefined) {
        if (home === "") return list
        const [stepKey, lineKey] = home.split("\n")
        const at = list.steps.findIndex((s) => s.key === stepKey)
        if (at < 0) return list
        const s = list.steps[at]
        if (lineKey === undefined) {
          /* It stands as a step of its own. */
          if (state === "working") return list
          return s.state === "working" ? { ...list, steps: replaceAt(list.steps, at, settle(s, state)) } : list
        }
        const li = s.lines.findIndex((l) => l.key === lineKey)
        if (li < 0 || s.lines[li].state === state) return list
        /* A line never goes back to working once it is over, and a step that is over keeps its lines as they settled. */
        if (state === "working" || over(s.state)) return list
        return { ...list, steps: replaceAt(list.steps, at, { ...s, lines: replaceAt(s.lines, li, { ...s.lines[li], state }) }) }
      }
      if (!label) return list
      const at = workingAt(list.steps, true)
      if (at < 0) {
        /* Nothing to list it under: it is a step. */
        const made = step(event.key, label, state === "working" ? "working" : state)
        const last = list.steps[list.steps.length - 1]
        if (last && last.label === label && !last.group && last.state !== "waiting") {
          return { ...list, steps: replaceAt(list.steps, list.steps.length - 1, { ...last, state: made.state, count: last.count + 1 }), home: { ...list.home, [event.key]: last.key } }
        }
        return { ...list, thinking: "", steps: [...closeImplicit(list.steps, -1), made], home: { ...list.home, [event.key]: event.key } }
      }
      const s = list.steps[at]
      const tail = s.lines[s.lines.length - 1]
      const detail = state === "working" ? { detail: label } : {}
      if (tail && tail.label === label) {
        const merged = { ...tail, state, count: tail.count + 1, ...(event.problem ? { problem: true } : {}) }
        return { ...list, thinking: "", steps: replaceAt(list.steps, at, { ...s, ...detail, lines: replaceAt(s.lines, s.lines.length - 1, merged) }), home: { ...list.home, [event.key]: `${s.key}\n${tail.key}` } }
      }
      if (s.lines.length >= LINES_KEPT) return { ...list, steps: replaceAt(list.steps, at, { ...s, ...detail, more: s.more + 1 }), home: { ...list.home, [event.key]: "" } }
      const line: StepLine = { key: event.key, label, state, count: 1, ...(event.problem ? { problem: true } : {}) }
      return { ...list, thinking: "", steps: replaceAt(list.steps, at, { ...s, ...detail, lines: [...s.lines, line] }), home: { ...list.home, [event.key]: `${s.key}\n${event.key}` } }
    }

    case "done":
    case "fail": {
      const home = list.home[event.key] ?? event.key
      if (home === "" || home.includes("\n")) return home ? apply(list, { type: "line", key: event.key, label: "", state: event.type === "done" ? "done" : "failed" }) : list
      const at = list.steps.findIndex((s) => s.key === home)
      if (at < 0) return list
      const s = list.steps[at]
      if (over(s.state)) return list
      return { ...list, steps: replaceAt(list.steps, at, settle(s, event.type === "done" ? "done" : "failed", event.type === "fail" ? plainReason(event.reason) : undefined)) }
    }

    case "end": {
      const sent = endStatus(event.status)
      /* What the server said the outcome was refines a plain "done": the stream closing is not the same as the work being done. */
      const status = sent === "done" && list.claim && list.claim !== "done" ? list.claim : sent
      const reason = plainReason(event.reason)
      const failedAt = status === "failed" ? workingAt(list.steps) : -1
      const steps = list.steps.map((s, i) => {
        if (over(s.state)) return s
        if (s.state === "waiting") return settle(s, "stopped")
        if (status === "done" || status === "no_change" || status === "partial") return settle(s, "done")
        return i === failedAt ? settle(s, "failed", reason) : settle(s, "stopped")
      })
      return {
        ...list,
        steps,
        thinking: "",
        status,
        ...(status === "unknown" && typeof event.status === "string" ? { statusRaw: event.status.slice(0, 40) } : {}),
        ...(reason ? { reason } : {}),
      }
    }
  }
  return list
}

/** Steps the server left open (headlines) are over once the next one begins. `keep` is the row about to work. */
function closeImplicit(steps: RunStep[], keep: number): RunStep[] {
  return steps.some((s, i) => i !== keep && s.implicit && s.state === "working") ? steps.map((s, i) => (i !== keep && s.implicit && s.state === "working" ? settle(s, "done") : s)) : steps
}

/** A reason, one line, never an identifier or a stack. */
function plainReason(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined
  const text = raw.replace(/\s+/g, " ").trim()
  if (!text || /^[\[{<]/.test(text) || /\bat \S+ \(|Error:|\b[A-Z][a-z]+Error\b/.test(text)) return undefined
  return text.length > 200 ? `${text.slice(0, 197).trimEnd()}...` : text
}

/* ── read from the list ────────────────────────────────────────────────── */

/** The step in hand: the newest one working. */
export function stepInHand(list: RunList): RunStep | null {
  const at = workingAt(list.steps)
  return at < 0 ? null : list.steps[at]
}

/** Whether every row is in a state that will not change by itself. */
export function allSettled(list: RunList): boolean {
  return list.steps.every((s) => over(s.state) && s.lines.every((l) => l.state !== "working"))
}

/** How many steps ran (the plan's own row and steps never begun are not work). */
export function stepsRun(list: RunList): number {
  return list.steps.filter((s) => s.key !== PLAN_KEY && s.count > 0).length
}

/* ── the chat's lines ──────────────────────────────────────────────────── */

const TASK = /^task:\d+$/
const PART = /^Part \d+ of \d+:\s*/
const NUMBERED = /^\s*(\d+)[.)]\s+(.+)$/

const str = (v: unknown) => (typeof v === "string" ? v : "")

/**
 * One line of Ask Storelib's stream (ThemeAgentEvent, lib/website-builder/
 * agent/loop.ts) as events for the list. `list` is the list so far: a run in
 * parts lists its headlines under the part in hand. A line this does not
 * know is ignored unless it carries words of its own.
 */
export function askRunEvents(line: Record<string, unknown>, list: RunList): RunEvent[] {
  const type = str(line.type)
  switch (type) {
    case "":
    case "conversation":
    case "recorded":
    case "unsaved":
    case "message":
    case "error":
    case "sources-changed":
    case "page":
    case "subject":
    case "code":
    case "question":
    case "continue":
    case "checkpoint":
      return []
    case "thinking":
      return [{ type: "thinking", text: str(line.text) }]
    case "plan": {
      const rows = str(line.text).split("\n").map((r) => r.trim()).filter(Boolean)
      const numbered = rows.map((r) => NUMBERED.exec(r))
      if (rows.length >= 2 && numbered.every(Boolean)) return [{ type: "plan", items: numbered.map((m) => ({ key: `task:${m![1]}`, label: m![2] })) }]
      /* A plan in prose is kept as a row to open, and read now where thinking is read: under the list, folded when work begins. */
      return [{ type: "plan", text: str(line.text) }, { type: "thinking", text: str(line.text).replace(/\s+/g, " ") }]
    }
    case "step": {
      const label = str(line.label).trim()
      const id = str(line.id) || `~step:${label}`
      const state = line.state === "done" || line.state === "failed" ? line.state : "working"
      if (TASK.test(id)) {
        if (state === "done") return [{ type: "done", key: id }]
        if (state === "failed") return [{ type: "fail", key: id }]
        return [{ type: "start", key: id, label: label.replace(PART, ""), group: true }]
      }
      return label ? [{ type: "line", key: id, label, state }] : []
    }
    case "op": {
      const label = str(line.label).trim()
      return label ? [{ type: "detail", text: label }] : []
    }
    case "working":
      return str(line.tool) ? [{ type: "detail", text: toolWords(str(line.tool)) }] : []
    case "outcome":
      /* The route's own word for how it ended ("partial", "stopped", and whatever it gains): kept until the stream closes. */
      return line.outcome !== undefined ? [{ type: "summary", status: line.outcome }] : []
    case "progress": {
      const label = str(line.label).replace(/\s+/g, " ").trim()
      if (line.phase === "done") {
        const status = line.status ?? line.outcome ?? (line.changed === false ? "no_change" : undefined)
        return [{ type: "summary", text: str(line.detail), sections: Array.isArray(line.sections) ? (line.sections as string[]) : [], ...(status !== undefined ? { status } : {}) }]
      }
      if (!label) return []
      /* A request in parts: the part is the step, and where the run is inside it is its detail. */
      if (list.steps.some((s) => TASK.test(s.key))) return [{ type: "detail", text: label }]
      /* "Planning" comes round every turn: the first is a step, the rest are what the step in hand is doing. */
      return [{ type: "start", key: `~p:${label}`, label, group: true, implicit: true, ...(line.phase === "planning" ? { fold: true } : {}) }]
    }
    default: {
      /* A kind of line added on the server later: its words, where it has any. */
      const label = str(line.label).trim() || (/^(status|stage|phase|activity|tool|task)$/.test(type) ? str(line.text).trim() : "")
      if (!label) return []
      const state = line.state === "done" || line.state === "failed" || line.state === "running" ? line.state : null
      if (state && str(line.id)) return [{ type: "line", key: str(line.id), label, state: state === "running" ? "working" : state }]
      return list.steps.length ? [{ type: "detail", text: label }] : [{ type: "start", key: `~${type}:${label}`, label, group: true, implicit: true }]
    }
  }
}

/* ── a site build's events ─────────────────────────────────────────────── */

const PHASE_WORDS: Record<string, string> = {
  brief: "Reading your description",
  plan: "Planning pages",
  build: "Building your website",
  verify: "Checking for errors",
  repair: "Fixing problems",
  finish: "Finishing up",
}

/** A build's phase, as its step: English, the view translates. */
export function phaseLabel(e: { phase?: unknown; label?: unknown }): string {
  if (e.phase === "verify" && /^Reviewing the design/.test(str(e.label))) return "Reviewing the design"
  return PHASE_WORDS[str(e.phase)] ?? (plainLabel(e.label) || GENERIC_STEP)
}

/** One event of a build as a line under the phase in hand, or null for the ones a person does not need to read. */
export function buildLine(e: AgentEvent): { label: string; problem?: boolean; state?: StepLine["state"] } | null {
  switch (e.kind) {
    case "file": {
      const name = componentName(e.path)
      return { label: e.action === "created" ? `Wrote the ${name} section` : e.action === "deleted" ? `Removed the ${name} section` : `Changed the ${name} section` }
    }
    case "page": {
      const title = e.title || e.page
      return { label: e.action === "created" ? `Made the ${title} page` : e.action === "removed" ? `Removed the ${title} page` : `Updated the ${title} page` }
    }
    case "tokens":
      return { label: "Set colors and fonts" }
    case "validation":
      return e.errors > 0 ? { label: e.errors === 1 ? "Found 1 problem" : `Found ${e.errors} problems`, problem: true } : { label: "No errors found" }
    case "repair":
      return { label: `Fixing the ${componentName(e.path)} section` }
    case "note": {
      const text = plainLabel(e.text)
      return text ? { label: text } : null
    }
    case "error": {
      const from = e as unknown as { source?: string; type?: string }
      if (from.source === "preview") return { label: `The ${componentName(from.type || "section")} section showed an error on the page`, problem: true }
      /* The server's own message may be a stack or a provider's JSON: only a plain sentence is shown. */
      return { label: plainReason(e.message) ?? "Something went wrong on this step", problem: true }
    }
    default:
      return null
  }
}

/** The words for one event of a build: a phase's step, a tool's step in hand, or a line. English; a view may hand in its own. */
export type BuildWords = (e: AgentEvent) => { label: string; problem?: boolean } | null

export const buildWords: BuildWords = (e) => {
  if (e.kind === "phase") return { label: phaseLabel(e) }
  if (e.kind === "tool") {
    const words = toolStep(e)
    return words ? { label: words, problem: e.ok === false } : null
  }
  return buildLine(e)
}

/**
 * One event of a site build (AgentEvent) as events for the list. Every one
 * carries its seq as its id, so a poll that answers the same events twice,
 * or out of order, adds nothing twice. A `finished` event does not end the
 * list: a job can be continued, so its status is what ends it (the card
 * says so with `end`).
 */
export function buildRunEvents(e: AgentEvent, say: BuildWords = buildWords): RunEvent[] {
  if (!e || typeof e !== "object" || typeof e.kind !== "string" || !Number.isFinite(e.seq)) return []
  const id = `e${e.seq}`
  switch (e.kind) {
    case "phase":
      return [{ id, type: "start", key: `phase:${e.seq}`, label: say(e)?.label || GENERIC_STEP, group: true, implicit: true }]
    case "tool": {
      const words = say(e)
      if (!words) return []
      if (e.ok === false) return [{ id, type: "line", key: id, label: words.label, problem: true }]
      return [{ id, type: "detail", text: words.label }]
    }
    case "spend":
    case "finished":
      return []
    default: {
      const line = say(e)
      if (line) return [{ id, type: "line", key: id, label: line.label, state: "done", ...(line.problem ? { problem: true } : {}) }]
      /* A kind added later: shown by its words where it has any, otherwise not at all. */
      const loose = e as unknown as { label?: unknown; text?: unknown }
      const label = plainLabel(loose.label) || plainLabel(loose.text)
      return label ? [{ id, type: "detail", text: label }] : []
    }
  }
}

/**
 * A build's events folded in, oldest first whatever order they came in.
 * Events already folded in are skipped by their id, so the whole list can
 * be handed over again on every poll. `opening` is the step a build is on
 * when its first events are no longer held (a card opened late keeps only
 * the newest few hundred): the lines still have a step to sit under.
 */
export function buildRun(list: RunList, events: readonly AgentEvent[], o: { say?: BuildWords; opening?: string } = {}): RunList {
  let next = list
  const sorted = [...events].filter((e) => e && Number.isFinite(e.seq)).sort((a, b) => a.seq - b.seq)
  if (!next.steps.length && next.status === "working" && sorted.length && sorted[0].kind !== "phase") {
    next = reduceRun(next, { type: "start", key: "phase:0", label: o.opening || PHASE_WORDS.build, group: true, implicit: true })
  }
  for (const e of sorted) for (const r of buildRunEvents(e, o.say)) next = reduceRun(next, r)
  return next
}
