/**
 * ===========================================================================
 *  A RUN'S STEPS, KEPT WITH ITS ANSWER (round 84)
 * ===========================================================================
 * The owner: "more smooth, more clean, no issues". Round 83 left this open:
 * the list of steps lived only in the stream. Reload the editor, or open the
 * chat on another device, and a finished run had lost its steps and its
 * links to the sections it changed; a run the reload cut short was a message
 * with nothing under it.
 *
 * WHERE IT IS KEPT, WITHOUT A NEW TABLE OR COLUMN. An exchange is two rows
 * of theme_chat_messages, and the answer's row has `ops`, a JSON list of the
 * changes the run made. The route folds the very lines it streams through
 * the chat's own reducer (./run-steps.ts) and, when the run is over, puts
 * what it has as ONE MORE ENTRY at the end of that list:
 *
 *   { kind: "~run", v: 1, status, steps: [...], summary? }
 *
 * No operation's kind starts with "~", so nothing that applies or counts
 * operations mistakes it for one, and both readers of the column know it:
 * readThemeChat (lib/website-builder/agent/chat.ts) takes it out of `ops`
 * and hands it to the chat as `run`; the conversation's memory
 * (lib/website-builder/agent/memory.ts) skips "~" kinds. An older client
 * never sees it, an answer written before this round simply has none.
 *
 * WHAT IS KEPT is small on purpose (a few kilobytes at most): each step's
 * words and how it ended, what it did under it as words only, the summary's
 * sentence and the changed sections with their ids. Never a prompt, a file
 * or a model's reasoning.
 *
 * A RUN CUT SHORT. The route ends a run when its reader leaves, so a reload
 * part way through leaves either an answer row that says "stopped" (with the
 * steps it got to) or, when the function died first, a question with no
 * answer. `unanswered` says whether the chat should look once more for the
 * answer before it says so.
 *
 * Pure. Driven by tests/ai-build-experience-r84.test.ts.
 */
import { askRunEvents, openRun, reduceRun, reduceRunAll, type RunList, type RunStep, type StepLine, type StepState } from "./run-steps"
import { endStatus, plainLabel, type RunStatus } from "./run-words"

export const RUN_MARK = "~run"
export const RUN_RECORD_VERSION = 1

/** Steps kept for one run. A run in parts lists a dozen; a long one is cut at the end it reached. */
export const RECORD_STEPS = 40
/** Things kept under one step. */
export const RECORD_LINES = 12
const WORDS = 120

export interface RecordedStep {
  label: string
  state: Exclude<StepState, "waiting" | "working">
  /** How many times it ran, when more than once. */
  count?: number
  reason?: string
  /** What it did, as words. */
  lines?: string[]
  /** Things it did past RECORD_LINES. */
  more?: number
}

export interface RunTarget {
  id: string
  name: string
}

export interface RunRecord {
  v: 1
  status: Exclude<RunStatus, "working">
  steps: RecordedStep[]
  reason?: string
  /** The run's own sentence of what changed, the sections by name, and the ones still on the page by id. */
  summary?: { text?: string; sections?: string[]; changed?: RunTarget[] }
}

const cut = (text: unknown, max = WORDS): string => {
  if (typeof text !== "string") return ""
  const t = text.replace(/\s+/g, " ").trim()
  return t.length > max ? `${t.slice(0, max - 3).trimEnd()}...` : t
}

/** The words the opening row has before a run has said anything, on the server as in the chat. */
export const RECORD_OPENING = "Reading the page"

/**
 * One line of the stream folded into the list, the way the chat folds it
 * (lib/website-builder/ask-activity.ts reduceActivity): the first line finds
 * the opening row already there.
 */
export function foldRunLine(list: RunList, line: unknown): RunList {
  if (!line || typeof line !== "object") return list
  const from = list.steps.length || list.status !== "working" ? list : openRun(RECORD_OPENING)
  const events = askRunEvents(line as Record<string, unknown>, from)
  return events.length ? reduceRunAll(from, events) : list
}

/** The list, ended the way the route says the run ended. */
export function endRunList(list: RunList, status: unknown, reason?: string | null): RunList {
  if (list.status !== "working") return list
  return reduceRun(list.steps.length ? list : openRun(RECORD_OPENING), { type: "end", status, ...(reason ? { reason } : {}) })
}

/** The changed sections of a `done` line, each with an id and a name. Anything else is dropped. */
export function readTargets(raw: unknown, max = 8): RunTarget[] {
  if (!Array.isArray(raw)) return []
  const out: RunTarget[] = []
  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const id = cut((item as { id?: unknown }).id, 128)
    const name = cut((item as { name?: unknown }).name, 80)
    if (id && name && !out.some((t) => t.id === id)) out.push({ id, name })
    if (out.length >= max) break
  }
  return out
}

/** A finished list as what is kept. A list still working is recorded as stopped: nothing kept ever says it is going. */
export function recordRun(list: RunList, changed: RunTarget[] = []): RunRecord {
  const ended = list.status === "working" ? endRunList(list, "stopped") : list
  const kept: RecordedStep[] = ended.steps.slice(0, RECORD_STEPS).map((s) => {
    const state = s.state === "waiting" || s.state === "working" ? "stopped" : s.state
    const lines = s.lines.map((l) => cut(l.label)).filter(Boolean)
    const reason = cut(s.reason, 200)
    return {
      label: cut(s.label) || "Working",
      state,
      ...(s.count > 1 ? { count: Math.min(s.count, 999) } : {}),
      ...(reason ? { reason } : {}),
      ...(lines.length ? { lines: lines.slice(0, RECORD_LINES) } : {}),
      ...(lines.length > RECORD_LINES || s.more > 0 ? { more: Math.max(0, lines.length - RECORD_LINES) + s.more } : {}),
    }
  })
  const text = cut(ended.summary?.text, 240)
  const sections = (ended.summary?.sections ?? []).map((n) => cut(n, 80)).filter(Boolean).slice(0, 8)
  const targets = readTargets(changed)
  const reason = cut(ended.reason, 200)
  return {
    v: RUN_RECORD_VERSION,
    status: ended.status === "working" ? "stopped" : ended.status,
    steps: kept,
    ...(reason ? { reason } : {}),
    ...(text || sections.length || targets.length ? { summary: { ...(text ? { text } : {}), ...(sections.length ? { sections } : {}), ...(targets.length ? { changed: targets } : {}) } } : {}),
  }
}

const STATES: readonly string[] = ["done", "failed", "stopped"]

/** What was kept, read back. Null for anything that is not a record this knows; a bad part of one is dropped, never trusted. */
export function readRunRecord(raw: unknown): RunRecord | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Record<string, unknown>
  if (r.v !== RUN_RECORD_VERSION || !Array.isArray(r.steps)) return null
  const status = endStatus(r.status)
  const steps: RecordedStep[] = []
  for (const item of r.steps.slice(0, RECORD_STEPS)) {
    if (!item || typeof item !== "object") continue
    const s = item as Record<string, unknown>
    const label = plainLabel(s.label)
    if (!label) continue
    const state = (STATES.includes(String(s.state)) ? s.state : "stopped") as RecordedStep["state"]
    const lines = Array.isArray(s.lines) ? s.lines.map((l) => plainLabel(l)).filter(Boolean).slice(0, RECORD_LINES) : []
    const count = Number.isFinite(s.count) ? Math.max(1, Math.min(999, Math.floor(s.count as number))) : 1
    const more = Number.isFinite(s.more) ? Math.max(0, Math.min(9999, Math.floor(s.more as number))) : 0
    const reason = cut(s.reason, 200)
    steps.push({ label, state, ...(count > 1 ? { count } : {}), ...(reason ? { reason } : {}), ...(lines.length ? { lines } : {}), ...(more ? { more } : {}) })
  }
  const sum = r.summary && typeof r.summary === "object" ? (r.summary as Record<string, unknown>) : null
  const text = sum ? cut(sum.text, 240) : ""
  const sections = sum && Array.isArray(sum.sections) ? sum.sections.map((n) => cut(n, 80)).filter(Boolean).slice(0, 8) : []
  const changed = sum ? readTargets(sum.changed) : []
  const reason = cut(r.reason, 200)
  return {
    v: RUN_RECORD_VERSION,
    status,
    steps,
    ...(reason ? { reason } : {}),
    ...(text || sections.length || changed.length ? { summary: { ...(text ? { text } : {}), ...(sections.length ? { sections } : {}), ...(changed.length ? { changed } : {}) } } : {}),
  }
}

/** A record as the list the chat draws: every row settled, keys of its own. */
export function runFromRecord(record: RunRecord): RunList {
  const steps: RunStep[] = record.steps.map((s, i) => {
    const lineState: StepLine["state"] = s.state === "failed" ? "failed" : "done"
    return {
      key: `kept:${i}`,
      label: s.label,
      state: s.state,
      lines: (s.lines ?? []).map((label, j) => ({ key: `kept:${i}:${j}`, label, state: j === (s.lines?.length ?? 0) - 1 ? lineState : "done", count: 1 })),
      more: s.more ?? 0,
      count: s.count ?? 1,
      group: (s.lines?.length ?? 0) > 0,
      implicit: false,
      ...(s.reason ? { reason: s.reason } : {}),
    }
  })
  return {
    steps,
    thinking: "",
    status: record.status,
    summary: record.summary ? { ...(record.summary.text ? { text: record.summary.text } : {}), sections: record.summary.sections ?? [] } : null,
    ...(record.reason ? { reason: record.reason } : {}),
    seen: {},
    home: {},
  }
}

/* ── in the answer's list of changes ───────────────────────────────────── */

const isMark = (op: unknown): boolean => !!op && typeof op === "object" && (op as { kind?: unknown }).kind === RUN_MARK

/** The run's changes with what is kept of its steps as one more entry at the end. */
export function withRunMark<T>(ops: readonly T[], record: RunRecord | null | undefined): (T | ({ kind: typeof RUN_MARK } & RunRecord))[] {
  const clean = ops.filter((op) => !isMark(op))
  return record ? [...clean, { kind: RUN_MARK, ...record }] : clean
}

/** The changes without that entry, and the entry read. */
export function splitRunMark<T>(ops: readonly T[] | null | undefined): { ops: T[]; run: RunRecord | null } {
  const list = Array.isArray(ops) ? ops : []
  let run: RunRecord | null = null
  const clean: T[] = []
  for (const op of list) {
    if (isMark(op)) run = readRunRecord(op) ?? run
    else clean.push(op)
  }
  return { ops: clean, run }
}

/* ── a run nobody answered ─────────────────────────────────────────────── */

/** How long after a question a run may still be going on the server (the route lives 300 s, and closes after it). */
export const STILL_RUNNING_MS = 6 * 60_000

/**
 * A question read back with no answer after it. `recent`: asked so lately
 * that the run may still be closing on the server, so the chat looks once
 * more before it says the run was cut short.
 */
export function unanswered(askedAt: string | null | undefined, now: number): { recent: boolean } {
  const at = askedAt ? Date.parse(askedAt) : NaN
  return { recent: Number.isFinite(at) && now - at >= 0 && now - at < STILL_RUNNING_MS }
}

/** How long to wait before looking again for the answer of a run that may still be closing: twice, then it is said to be cut short. */
export const RECHECK_MS: readonly number[] = [4_000, 12_000]
