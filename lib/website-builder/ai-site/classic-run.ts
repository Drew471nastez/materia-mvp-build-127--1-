/**
 * ===========================================================================
 *  THE CLASSIC BUILD, AS THE SAME LIST OF STEPS (round 84)
 * ===========================================================================
 * Round 83 gave Ask AI and the agent build one list of steps
 * (../run-steps.ts, drawn by components/website-builder/run-steps.tsx). The
 * classic build (the agent is off for the account, or the site is built in
 * the editor's own request) kept a percentage bar and five dots, so the same
 * product had two ways of saying "this is what it is doing".
 *
 * A classic job does not send events: it has the step it is on and, while it
 * codes, what the coder is on. That is enough for the list: the stages
 * before the one in hand are done, the one in hand is working (and what the
 * coder made is listed under Coding), the ones after are waiting. Nothing is
 * kept between renders; the same view always gives the same list, with the
 * same keys, so a row is never swapped under the eye.
 *
 * Pure. Driven by tests/ai-build-experience-r84.test.ts.
 */
import type { RunList, RunStep, StepLine } from "../run-steps"
import type { JobStep } from "./job"

export type ClassicStage = "plan" | "code" | "write" | "photos" | "check"
export type ClassicPhase = "working" | "complete" | "partial" | "stopped"

/** The stages the creator sees. Building the pages is part of planning the design. */
export const CLASSIC_STAGES: readonly { key: ClassicStage; steps: readonly JobStep[] }[] = [
  { key: "plan", steps: ["plan", "build"] },
  { key: "code", steps: ["code"] },
  { key: "write", steps: ["write"] },
  { key: "photos", steps: ["photos"] },
  { key: "check", steps: ["check"] },
]

/** Things listed under Coding. Past these, the oldest are counted and not listed. */
export const CLASSIC_LINES = 12

export interface ClassicWords {
  stage: (key: ClassicStage) => string
  coding: (name: string) => string
  coded: (name: string) => string
}

/** Which stage a job's step is. -1 once it is done. */
export function classicStageIndex(step: string): number {
  return CLASSIC_STAGES.findIndex((s) => (s.steps as readonly string[]).includes(step))
}

/** What the coder made and is making, oldest first, one line a name; a file left out is not listed. */
export function classicCodeLines(activity: readonly { kind: string; name: string }[], working: boolean, words: Pick<ClassicWords, "coding" | "coded">): { lines: StepLine[]; more: number } {
  const state = new Map<string, "code" | "coded" | "skipped">()
  for (const a of activity) {
    if (!a || typeof a.name !== "string" || !a.name) continue
    if (a.kind === "code" || a.kind === "coded" || a.kind === "skipped") state.set(a.name, a.kind)
  }
  const all: StepLine[] = []
  for (const [name, kind] of state) {
    if (kind === "skipped") continue
    /* Still being written only while the stage is in hand: once it is over, what never finished is not shown as going. */
    if (kind === "code" && !working) continue
    all.push({ key: `classic:code:${name}`, label: kind === "code" ? words.coding(name) : words.coded(name), state: kind === "code" ? "working" : "done", count: 1 })
  }
  const more = Math.max(0, all.length - CLASSIC_LINES)
  return { lines: more ? all.slice(more) : all, more }
}

export function classicRun(view: { step: string; activity?: readonly { kind: string; name: string }[] | null }, phase: ClassicPhase, words: ClassicWords): RunList {
  const at = classicStageIndex(view.step)
  const over = phase === "complete" || phase === "partial"
  const steps: RunStep[] = CLASSIC_STAGES.map((stage, i) => {
    const before = over || at === -1 || i < at
    const here = !before && i === at
    const state: RunStep["state"] = before ? "done" : here ? (phase === "stopped" ? "failed" : "working") : phase === "stopped" ? "stopped" : "waiting"
    const code = stage.key === "code" && (before || here) ? classicCodeLines(view.activity ?? [], here && phase === "working", words) : { lines: [], more: 0 }
    return {
      key: `classic:${stage.key}`,
      label: words.stage(stage.key),
      state,
      lines: code.lines,
      more: code.more,
      count: state === "waiting" || state === "stopped" ? 0 : 1,
      group: code.lines.length > 0,
      implicit: false,
    }
  })
  return {
    steps,
    thinking: "",
    status: phase === "working" ? "working" : phase === "complete" ? "done" : phase === "partial" ? "partial" : "failed",
    summary: null,
    seen: {},
    home: {},
  }
}
