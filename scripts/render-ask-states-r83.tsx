/**
 * A RUN'S STEPS, MOUNTED FOR scripts/check-ask-states-r83.mjs.
 *
 * The real parts, fed the way the builder feeds them:
 *
 *   #chat   one exchange of Ask Storelib's thread: the chat's own reducer
 *           (lib/website-builder/ask-activity.ts reduceActivity and
 *           settleActivity), the real RunSteps inside the thread's fold, and
 *           the real AnswerMeta with ChangedSections under it once the run
 *           is over. window.__push(line) is one line of the stream;
 *           window.__finish("done" | "failed" | "stopped" | any status) ends
 *           it the way theme-chat.tsx does; window.__reset() starts again.
 *   #card   the real AgentProgressPanel (a site build's card).
 *           window.__events(list) hands it events as a poll would (merged
 *           by the hook's own mergeEvents); window.__status(status) is the
 *           job's status.
 *
 * `?phone` draws the chat as the phone's sheet does (the `phone` prop).
 * `?gallery` draws every state at once, still, for the screenshots.
 */
import React from "react"
import { createRoot } from "react-dom/client"
import { AnswerMeta } from "@/components/website-builder/ask-activity"
import { ChangedSections, RunSteps } from "@/components/website-builder/run-steps"
import { AgentProgressPanel } from "@/components/website-builder/ai-generation/agent-progress-panel"
import { EMPTY_ACTIVITY, changeSummary, reduceActivity, settleActivity, type Activity } from "@/lib/website-builder/ask-activity"
import { stepsRun } from "@/lib/website-builder/run-steps"
import { mergeEvents } from "@/lib/website-builder/ai-site/use-generation"
import type { AgentJobView } from "@/lib/website-builder/ai-site/agent-progress"
import type { AgentEvent } from "@/lib/ai-builder/types"

type Win = Window & {
  __push?: (line: Record<string, unknown>) => void
  __finish?: (how: string) => void
  __reset?: () => void
  __events?: (list: AgentEvent[]) => void
  __status?: (status: string) => void
  __shown?: string[]
}
const w = window as Win
const query = new URLSearchParams(location.search)
const phone = query.has("phone")

function end(activity: Activity, how: string): Activity {
  if (how === "done") return settleActivity(activity)
  if (how === "failed") return settleActivity(activity, true, { reason: "Storelib AI is busy right now. Try again in a moment." })
  if (how === "stopped") return settleActivity(activity, false, { stopped: true })
  return settleActivity(activity, false, { status: how })
}

function Exchange({ activity, running, how, prompt, reply }: { activity: Activity; running: boolean; how: string; prompt: string; reply?: string }) {
  const [chosen, setChosen] = React.useState<boolean | null>(null)
  const run = activity.run
  const ending = running ? "working" : run.status
  const open = running || (chosen ?? (ending === "failed" || ending === "stopped" || ending === "unknown"))
  const names = activity.done?.sections ?? []
  const ran = stepsRun(run)
  const count =
    ending === "no_change" ? (
      <span data-ask-no-change="">Nothing was changed.</span>
    ) : ending === "unknown" ? (
      <span data-ask-ended="">This run ended without saying how. Check the page before you go on.</span>
    ) : names.length ? (
      <ChangedSections names={names} find={(name) => (name === "Old banner" ? null : name.toLowerCase())} onShow={(id) => (w.__shown = [...(w.__shown ?? []), id])} />
    ) : (
      changeSummary(activity)
    )
  const words = phone ? "text-[15px] font-[450]" : "text-[13.5px]"
  return (
    <li data-ask-exchange={running ? "running" : how === "failed" ? "failed" : ending === "stopped" ? "stopped" : "done"} className="space-y-2.5" style={{ listStyle: "none" }}>
      <div className="flex justify-end">
        <p className={`max-w-[85%] whitespace-pre-wrap rounded-[18px] bg-[#f1f2f4] px-3.5 py-2 leading-[1.5] text-[#1a1a2e] ${words}`}>{prompt}</p>
      </div>
      {running && activity.subject && <p className={`truncate font-semibold text-[#1a1a2e] ${phone ? "text-[14px]" : "text-[13px]"}`}>{activity.subject}</p>}
      <div data-ask-steps-fold="" data-open={open ? "" : undefined} className="ask-steps-fold" inert={!open}>
        <div className="min-h-0 overflow-hidden">
          <RunSteps list={run} live={running} phone={phone} />
        </div>
      </div>
      {!running && reply && (
        <div data-ask-reply="" className={`leading-relaxed text-[#1a1a2e] ${words}`}>
          {reply}
        </div>
      )}
      {!running && how === "failed" && <p className={`text-red-600 ${phone ? "text-[14px]" : "text-[12.5px]"}`}>Storelib AI is busy right now. Try again in a moment.</p>}
      {!running && how === "failed" && (
        <button type="button" className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-3 text-[12px] text-[#1a1a2e]/75">
          Try again
        </button>
      )}
      {!running && (
        <AnswerMeta
          count={count}
          steps={ran > 0 ? `${ran} step${ran === 1 ? "" : "s"}` : null}
          stepsOpen={open}
          onToggleSteps={() => setChosen(!open)}
          undo={how === "done" && names.length ? "available" : null}
          onUndo={() => {}}
          copyText={reply ?? ""}
          canReport={false}
          report={{ stage: "closed" }}
          onReport={() => {}}
          phone={phone}
        />
      )}
    </li>
  )
}

function Chat() {
  const [activity, setActivity] = React.useState<Activity>(EMPTY_ACTIVITY)
  const [how, setHow] = React.useState<string | null>(null)
  React.useEffect(() => {
    w.__push = (line) => setActivity((a) => reduceActivity(a, line))
    w.__finish = (next) => {
      setActivity((a) => end(a, next))
      setHow(next)
    }
    w.__reset = () => {
      setActivity(EMPTY_ACTIVITY)
      setHow(null)
    }
  }, [])
  return (
    <ul data-chat="" style={{ width: phone ? 358 : 380, margin: 0, padding: 16, fontFamily: "Inter, system-ui, sans-serif" }}>
      <Exchange activity={activity} running={how === null} how={how ?? ""} prompt="Make the questions feel calmer" reply={how === "done" ? "Calmed the questions: a slower open and softer type." : how === "stopped" ? "Stopped." : undefined} />
    </ul>
  )
}

const VIEW: AgentJobView = { id: "j", installId: "i", engine: "agent", status: "running", phase: "build", seq: 0, events: [], more: false, counts: {}, error: null, cancelRequested: false, summary: null, notes: [], continues: { used: 0, max: 3 } }

function Card() {
  const [events, setEvents] = React.useState<AgentEvent[]>([])
  const [status, setStatus] = React.useState("running")
  React.useEffect(() => {
    w.__events = (list) => setEvents((was) => mergeEvents(was, list))
    w.__status = (next) => setStatus(next)
  }, [])
  const phases = events.filter((e) => e.kind === "phase") as (AgentEvent & { phase: AgentJobView["phase"] })[]
  const view: AgentJobView = {
    ...VIEW,
    status: status as AgentJobView["status"],
    phase: phases.length ? phases[phases.length - 1].phase : "brief",
    error: status === "failed" ? { code: "model_busy", message: "", actions: ["retry"] } : null,
    summary: status === "complete" ? "A candle shop with four pages." : null,
  }
  return (
    <div style={{ width: phone ? 358 : 360 }}>
      <AgentProgressPanel view={view} events={events} busy={null} problem={null} onCancel={() => {}} onContinue={() => {}} onStartOver={() => {}} onClose={() => {}} />
    </div>
  )
}

/* ── every state at once, still, for the screenshots ───────────────────── */

const feed = (lines: Record<string, unknown>[]) => lines.reduce((a, l) => reduceActivity(a, l), EMPTY_ACTIVITY)
const BASE: Record<string, unknown>[] = [
  { type: "subject", text: "Editing Questions" },
  { type: "progress", phase: "reading", label: "Reading the page" },
  { type: "progress", phase: "planning", label: "Planning" },
  { type: "step", id: "c1", label: "Reading the Questions section", state: "running" },
  { type: "step", id: "c1", label: "Reading the Questions section", state: "done" },
  { type: "progress", phase: "writing", label: "Writing Questions" },
  { type: "step", id: "c2", label: "Editing faq_accordion.storelib", state: "running" },
  { type: "step", id: "c2:check", label: "Checking it compiles", state: "running" },
  { type: "step", id: "c2:check", label: "Checking it compiles", state: "done" },
]
const PARTS: Record<string, unknown>[] = [
  { type: "subject", text: "Editing the page" },
  { type: "plan", text: "1. Soften the questions' open animation\n2. Rewrite the hero headline\n3. Add a newsletter section above the footer" },
  { type: "step", id: "task:1", label: "Part 1 of 3: Soften the questions' open animation", state: "running" },
  { type: "step", id: "c1", label: "Editing faq_accordion.storelib", state: "running" },
  { type: "step", id: "c1", label: "Editing faq_accordion.storelib", state: "done" },
  { type: "step", id: "task:1", label: "Part 1 of 3: Soften the questions' open animation", state: "done" },
  { type: "step", id: "task:2", label: "Part 2 of 3: Rewrite the hero headline", state: "running" },
  { type: "step", id: "c2", label: "Changing the Hero section", state: "running" },
  { type: "thinking", text: "The headline says what the shop sells but not why it is different. Leading with the slow mornings line reads warmer and keeps the button where it is." },
]
const ev = (seq: number, rest: Record<string, unknown>): AgentEvent => ({ seq, at: "", ...rest }) as AgentEvent
export const BUILD: AgentEvent[] = [
  ev(1, { kind: "phase", phase: "brief", label: "Reading your description" }),
  ev(2, { kind: "phase", phase: "plan", label: "Planning pages" }),
  ev(3, { kind: "phase", phase: "build", label: "Building your website" }),
  ev(4, { kind: "tokens", changed: ["colors"] }),
  ev(5, { kind: "file", path: "sections/ai_header.storelib", action: "created", bytes: 10 }),
  ev(6, { kind: "file", path: "sections/ai_hero_banner.storelib", action: "created", bytes: 10 }),
  ev(7, { kind: "page", page: "home", title: "Home", action: "created", sections: 4 }),
  ev(8, { kind: "tool", tool: "write_file", summary: "write file sections/ai_product_story.storelib", ok: true, ms: 10 }),
]

function Gallery() {
  const working = feed(PARTS)
  const base = feed(BASE)
  const done = settleActivity(feed([...BASE, { type: "step", id: "c2", label: "Editing faq_accordion.storelib", state: "done" }, { type: "op", op: { kind: "update_section", id: "faq" }, label: "Changed Questions" }, { type: "progress", phase: "done", label: "Done", sections: ["Questions", "Hero"] }]))
  const cell: React.CSSProperties = { width: phone ? 358 : 380, margin: 0, padding: 16, background: "#fff", borderRadius: 16, border: "1px solid rgba(229,231,235,0.6)" }
  const card = (status: string, events: AgentEvent[]) => (
    <div style={{ width: phone ? 358 : 360 }}>
      <AgentProgressPanel
        view={{ ...VIEW, status: status as AgentJobView["status"], phase: "build", counts: { pagesPlanned: 4, pagesDone: 1 }, error: status === "failed" ? { code: "model_busy", message: "", actions: ["retry"] } : null }}
        events={events}
        busy={null}
        problem={null}
        onCancel={() => {}}
        onContinue={() => {}}
        onStartOver={() => {}}
        onClose={() => {}}
      />
    </div>
  )
  return (
    <>
      <ul style={cell} data-shot="working"><Exchange activity={working} running how="" prompt="Soften the questions, rewrite the hero headline, then add a newsletter section" /></ul>
      <ul style={cell} data-shot="done"><Exchange activity={done} running={false} how="done" prompt="Make the questions feel calmer" reply="Calmed the questions: a slower open and softer type." /></ul>
      <ul style={cell} data-shot="failed"><Exchange activity={end(base, "failed")} running={false} how="failed" prompt="Make the questions feel calmer" /></ul>
      <ul style={cell} data-shot="stopped"><Exchange activity={end(base, "stopped")} running={false} how="stopped" prompt="Make the questions feel calmer" reply="Stopped." /></ul>
      <ul style={cell} data-shot="no-change"><Exchange activity={end(base, "no_change")} running={false} how="no_change" prompt="Make the questions feel calmer" reply="The questions already open slowly, so I left them as they are." /></ul>
      {card("running", BUILD)}
      {card("failed", BUILD)}
    </>
  )
}

if (query.has("gallery")) {
  createRoot(document.getElementById("gallery")!).render(<Gallery />)
} else {
  createRoot(document.getElementById("chat")!).render(<Chat />)
  createRoot(document.getElementById("card")!).render(<Card />)
}
