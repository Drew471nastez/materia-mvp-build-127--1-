"use client"

/**
 * ===========================================================================
 *  START WITH AI IN THE EDITOR: THE PROGRESS VIEW
 * ===========================================================================
 * The editor opens on the new website at once and this card says what the
 * server is doing ("Planning your design…", "Writing pages…", "Adding
 * photos…", "Checking…") while the canvas fills in under it, section by
 * section, editable as it lands (lib/website-builder/ai-site/use-generation.ts
 * replays the job's operations through the editor's own AI path).
 *
 * Then one of three endings, said plainly:
 *   READY        the website is made; Done, or ask the AI for a change.
 *   WITH GAPS    made, and what was left out is listed; Ask AI to fix.
 *   STOPPED      a step failed part way; what was made is kept; Continue
 *                picks up where it stopped, or Ask AI to fix.
 *
 * Pure view: the hook owns the polling. The editor's own colours (a light
 * card in the Storelib UI), one column at a phone's width.
 *
 * ROUND N (N1): this is the CLASSIC build (the agent is off for the
 * account), and it says so: it fills the theme's own sections, it is not
 * the new AI builder that designs from scratch, and the card never lets one
 * pass for the other. The editor docks it in a corner like the agent's
 * card, so the canvas filling in under it stays in view.
 */
import * as React from "react"
import { Check, Loader2, RotateCw, X } from "lucide-react"
import { tt } from "@/lib/i18n/text"
import type { JobView } from "@/lib/website-builder/ai-site/job"
import { classicRun, type ClassicStage } from "@/lib/website-builder/ai-site/classic-run"
import { RunSteps } from "@/components/website-builder/run-steps"
import { NEXT_ACTION } from "@/components/website-builder/ai-generation/agent-progress-panel"

export type GenerationMode = "job" | "inline"
export type GenerationPhase = "working" | "complete" | "partial" | "stopped"

type View = Pick<JobView, "status" | "step" | "progress" | "error" | "notes" | "findings"> & Partial<Pick<JobView, "activity">>

/** Which ending, if any, the view is in. */
export function generationPhase(view: View): GenerationPhase {
  if (view.step === "done") return view.status === "complete" ? "complete" : "partial"
  if (view.status === "failed" || (view.status === "partial" && view.error)) return "stopped"
  return "working"
}

/** The steps the creator sees. Building the pages is part of planning the design; coding is the site's own sections. */
function stages(): { key: ClassicStage; steps: JobView["step"][]; doing: string }[] {
  return [
    { key: "plan", steps: ["plan", "build"], doing: tt("Planning your design…") },
    { key: "code", steps: ["code"], doing: tt("Coding your sections…") },
    { key: "write", steps: ["write"], doing: tt("Writing pages…") },
    { key: "photos", steps: ["photos"], doing: tt("Adding photos…") },
    { key: "check", steps: ["check"], doing: tt("Checking…") },
  ]
}

/** A step's row: the words the building canvas says for the same step, so the card and the canvas say one thing. */
function stageWords(key: ClassicStage): string {
  switch (key) {
    case "plan":
      return tt("Planning the design")
    case "code":
      return tt("Coding the sections")
    case "write":
      return tt("Writing the pages")
    case "photos":
      return tt("Adding photos")
    default:
      return tt("Checking the pages")
  }
}

/**
 * What the coder is on and what it just finished, at most three lines: a file still being written (its latest "code"
 * with no "coded" or "skipped" after it) first, then the newest finished ones. Pure.
 */
export function codeActivity(list: NonNullable<JobView["activity"]>): { kind: "code" | "coded"; name: string }[] {
  const open: { kind: "code"; name: string }[] = []
  const shut = new Set<string>()
  const done: { kind: "coded"; name: string }[] = []
  for (let i = list.length - 1; i >= 0; i--) {
    const a = list[i]
    if (a.kind === "coded" || a.kind === "skipped") {
      if (a.kind === "coded" && done.length < 3) done.push({ kind: "coded", name: a.name })
      shut.add(a.name)
    } else if (!shut.has(a.name) && !open.some((o) => o.name === a.name)) open.push({ kind: "code", name: a.name })
  }
  return [...open.reverse(), ...done].slice(0, 3)
}

const BUTTON = "inline-flex h-11 items-center justify-center gap-1.5 rounded-[10px] px-4 text-[14px] font-semibold outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-[#1a1a2e]/20 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:rounded-lg sm:px-3.5 sm:text-[13px] [-webkit-tap-highlight-color:transparent]"
const PRIMARY = `${BUTTON} bg-[#1a1a2e] text-white hover:bg-[#2d2d44]`
const SECONDARY = `${BUTTON} border border-[#e5e7eb] bg-white text-[#1a1a2e] hover:bg-[#f8f9fa]`

export function GenerationPanel({
  view,
  mode,
  onContinue,
  onAskFix,
  onClose,
  onPublish,
  continuing = false,
}: {
  view: View
  mode: GenerationMode
  onContinue: () => void
  onAskFix: () => void
  onClose: () => void
  /** Round 84: opens the publish panel, which says what goes live before anything does. */
  onPublish?: () => void
  continuing?: boolean
}) {
  const phase = generationPhase(view)
  const list = stages()
  const at = list.findIndex((s) => s.steps.includes(view.step))
  const current = list[Math.max(0, at)]
  const gaps = [...view.notes, ...view.findings].slice(0, 4)
  const run = classicRun(view, phase, {
    stage: stageWords,
    coding: (name) => tt("Coding {name}", { name }),
    coded: (name) => tt("Coded {name}", { name }),
  })
  /* The card's own mark is a row's mark (`.run-mark`), as on the agent build's card. */
  const mark = phase === "working" ? "working" : phase === "stopped" ? "failed" : "done"

  const title =
    phase === "complete" ? tt("Your website is ready") : phase === "partial" ? tt("Your website is ready, with a few gaps") : phase === "stopped" ? tt("Building stopped part way") : current.doing
  const line =
    phase === "complete"
      ? tt("Every section is yours to edit. Publish when you are happy with it.")
      : phase === "partial"
        ? tt("Some parts were left out rather than made up. Ask AI to fix them, or edit them yourself.")
        : phase === "stopped"
          ? tt("Everything made so far is kept. Continue picks up where it stopped.")
          : mode === "inline"
            ? tt("Keep this tab open while your website is built.")
            : tt("You can keep editing, or close this tab: it keeps going.")

  return (
    <section
      role="status"
      aria-live="polite"
      aria-label={tt("Start with AI")}
      data-generation={phase}
      data-generation-engine="classic"
      className="pointer-events-auto w-full overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white text-[#1a1a2e] shadow-[0_8px_30px_rgba(16,24,40,0.12)]"
    >
      <div className="flex items-start gap-3 px-4 pt-4">
        <span aria-hidden className="run-row mt-[3px] !block shrink-0 [animation:none]" data-state={mark} data-generation-mark="">
          <span className="run-mark">
            <span className="run-mark-dot" />
            <Check className="run-mark-check" strokeWidth={2.5} />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold leading-snug">{title}</h2>
          <p className="mt-0.5 text-[13px] leading-snug text-[#6b7280]">{line}</p>
          <p className="mt-1.5 text-[12px] leading-snug text-[#9ca3af]" data-generation-classic="">
            {tt("Built from the theme's sections. The new AI builder isn't on for your account yet.")}
          </p>
        </div>
        {phase !== "working" && (
          <button type="button" onClick={onClose} aria-label={tt("Close")} className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#6b7280] outline-none hover:bg-[#f3f4f6] focus-visible:ring-2 focus-visible:ring-[#1a1a2e]/20">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/*
        ROUND 84: THE SAME LIST OF STEPS AS ASK AI AND THE AGENT BUILD (lib/website-builder/ai-site/classic-run.ts). It
        was a percentage bar over five dots, and a second list for what the coder was on: another way of saying what
        the product says with one list everywhere else. The stage in hand is open, with what it coded under it.
      */}
      {(phase === "working" || phase === "stopped") && (
        <div data-generation-steps="" className="mx-4 mt-3 max-h-[min(34vh,260px)] overflow-y-auto overscroll-contain border-t border-[#f3f4f6] pt-2 [scrollbar-width:thin]">
          <RunSteps list={run} live={phase === "working"} liveLog showDetail={false} label={tt("Steps")} />
        </div>
      )}

      {(phase === "partial" || phase === "stopped") && gaps.length > 0 && (
        <ul className="mx-4 mt-3 space-y-1 rounded-lg bg-[#f8f9fa] px-3 py-2 text-[12.5px] leading-snug text-[#4b5563]">
          {gaps.map((g, i) => (
            <li key={i} className="flex gap-1.5">
              <span aria-hidden>•</span>
              <span className="min-w-0">{g}</span>
            </li>
          ))}
        </ul>
      )}

      <div className={`flex items-center justify-end gap-2 px-4 pb-4 pt-3 ${phase === "complete" ? "flex-nowrap" : "flex-wrap"}`}>
        {phase === "stopped" && (
          <>
            <button type="button" className={SECONDARY} onClick={onAskFix}>
              {tt("Ask AI to fix")}
            </button>
            <button type="button" className={PRIMARY} onClick={onContinue} disabled={continuing} data-generation-continue="">
              {continuing ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <RotateCw className="h-4 w-4" />}
              {tt("Continue")}
            </button>
          </>
        )}
        {phase === "partial" && (
          <>
            <button type="button" className={SECONDARY} onClick={onClose}>
              {tt("Done")}
            </button>
            <button type="button" className={PRIMARY} onClick={onAskFix}>
              {tt("Ask AI to fix")}
            </button>
          </>
        )}
        {phase === "complete" && (
          <>
            <button type="button" className={`${SECONDARY} ${NEXT_ACTION}`} onClick={onAskFix} data-generation-ask="">
              {tt("Ask for a change")}
            </button>
            {onPublish && (
              <button type="button" className={`${SECONDARY} ${NEXT_ACTION}`} onClick={onPublish} data-generation-publish="">
                {tt("Publish")}
              </button>
            )}
            <button type="button" className={`${PRIMARY} ${NEXT_ACTION}`} onClick={onClose} data-generation-done="">
              {tt("Edit website")}
            </button>
          </>
        )}
      </div>
    </section>
  )
}
