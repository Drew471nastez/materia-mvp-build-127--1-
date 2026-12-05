/**
 * ===========================================================================
 *  ROUND 83: A RUN AS ONE ORDERED LIST OF STEPS, PINNED
 * ===========================================================================
 * The owner: "Make the states of the planning of Ask AI Storelib work
 * better: smoother, cleaner." What was wrong is written at the top of
 * lib/website-builder/run-steps.ts. This drives its reducer, the two
 * adapters (the chat's lines, a site build's events) and the words
 * (lib/website-builder/run-words.ts) with made up streams: slow, fast, with
 * a failure, with a stop, out of order and twice.
 *
 * What a browser has to measure (rows that do not move, a list that does not
 * scroll under a reader) is scripts/check-ask-states-r83.mjs.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { AgentEvent } from "@/lib/ai-builder/types"
import { EMPTY_ACTIVITY, reduceActivity, settleActivity, type Activity } from "@/lib/website-builder/ask-activity"
import { EMPTY_RUN, OPENING_KEY, PLAN_KEY, allSettled, askRunEvents, buildRun, buildRunEvents, openRun, reduceRun, reduceRunAll, stepInHand, stepsRun, type RunEvent, type RunList } from "@/lib/website-builder/run-steps"
import { GENERIC_STEP, endStatus, looksInternal, plainLabel, toolWords } from "@/lib/website-builder/run-words"
import { RunSteps } from "@/components/website-builder/run-steps"
import { AgentProgressPanel, agentPanelState } from "@/components/website-builder/ai-generation/agent-progress-panel"
import type { AgentJobView } from "@/lib/website-builder/ai-site/agent-progress"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 500)}` : ""}`) }
}

const shape = (l: RunList) => l.steps.map((s) => `${s.key}=${s.state}`).join(" ")
const keys = (l: RunList) => l.steps.map((s) => s.key)
const run = (events: RunEvent[], from: RunList = EMPTY_RUN) => reduceRunAll(from, events)
/** Every prefix of a stream keeps the keys it had, in the order it had them: nothing is inserted above a row, removed, or renamed. */
function appendOnly(events: RunEvent[], from: RunList = EMPTY_RUN): boolean {
  let list = from
  let before = keys(list)
  for (const e of events) {
    list = reduceRun(list, e)
    const now = keys(list)
    if (before.some((k, i) => now[i] !== k)) return false
    before = now
  }
  return true
}

function reducer() {
  out("\n1. The reducer: one ordered list, stable keys, five states")
  const a = run([
    { type: "start", key: "read", label: "Reading the page", group: true, implicit: true },
    { type: "start", key: "plan", label: "Planning", group: true, implicit: true },
    { type: "start", key: "hero", label: "Writing Hero", group: true, implicit: true },
    { type: "line", key: "c1", label: "Reading the Hero section", state: "working" },
  ])
  check("a headline is over once the next begins, and one thing is working", shape(a) === "read=done plan=done hero=working", shape(a))
  check("a tool call is listed under the step in hand and is what it is doing", a.steps[2].lines.length === 1 && a.steps[2].detail === "Reading the Hero section" && stepInHand(a)?.key === "hero")
  const b = run([{ type: "line", key: "c1", label: "Reading the Hero section", state: "done" }, { type: "line", key: "c2", label: "Editing the Hero section", state: "working" }, { type: "line", key: "c2", label: "", state: "failed" }], a)
  check("a line settles by its own key, and a failure of one call does not fail the step", b.steps[2].lines.map((l) => l.state).join(",") === "done,failed" && b.steps[2].state === "working")
  const same = run([{ type: "line", key: "c3", label: "Editing the Hero section", state: "working" }, { type: "line", key: "c3", label: "", state: "done" }], b)
  check("the same words twice in a row are one line that counts", same.steps[2].lines.length === 2 && same.steps[2].lines[1].count === 2 && same.steps[2].lines[1].state === "done")

  out("\n2. Said once: a headline already in the list is not a new row, and never lights an old one")
  const again = run([{ type: "start", key: "plan", label: "Planning", group: true, implicit: true, fold: true }], a)
  check("'Planning' again while Hero is in hand: no new row, the first row stays done", shape(again) === shape(a) && again.steps[1].state === "done" && again.steps[2].detail === "Planning", { shape: shape(again), detail: again.steps[2].detail })
  const lone = run([{ type: "start", key: "x", label: "Checking contrast" }, { type: "done", key: "x" }, { type: "start", key: "y", label: "Saving" }, { type: "done", key: "y" }, { type: "start", key: "x", label: "Checking contrast" }])
  check("a step that runs again after others: a row of its own at the end, the old one as it was", shape(lone) === "x=done y=done x~2=working", shape(lone))
  const closed = run([{ type: "done", key: "x" }], lone)
  check("  and its done lands on the new row", shape(closed) === "x=done y=done x~2=done", shape(closed))
  const twice = run([{ type: "start", key: "p1", label: "Planning", implicit: true }, { type: "start", key: "p2", label: "Planning", implicit: true }])
  check("the same words as the row before: that row, once", twice.steps.length === 1 && twice.steps[0].state === "working")

  out("\n3. The plan: waiting rows that the work then takes over")
  const planned = run([{ type: "plan", items: [{ key: "task:1", label: "Add a FAQ" }, { key: "task:2", label: "Change the hero button" }] }])
  check("each part of the plan is a row, waiting", shape(planned) === "task:1=waiting task:2=waiting" && stepsRun(planned) === 0)
  const first = run([{ type: "start", key: "task:1", label: "Add a FAQ", group: true }, { type: "line", key: "t1", label: "Adding the FAQ section", state: "working" }], planned)
  check("a part begins in its own row; nothing moves", shape(first) === "task:1=working task:2=waiting" && first.steps[0].lines.length === 1)
  const second = run([{ type: "done", key: "task:1" }, { type: "start", key: "task:2", label: "Change the hero button", group: true }], first)
  check("  and the next takes over the next row", shape(second) === "task:1=done task:2=working" && second.steps[0].lines[0].state === "done")
  check("the plan said twice adds nothing", run([{ type: "plan", items: [{ key: "task:1", label: "Add a FAQ" }] }], second) === second)
  const prose = run([{ type: "start", key: "r", label: "Reading the page", implicit: true }, { type: "plan", text: "I will rewrite the hero headline. Then I will tighten the FAQ." }])
  check("a plan in prose is one row with its sentences under it, never a paragraph in the list", prose.steps[1].key === PLAN_KEY && prose.steps[1].lines.length === 2 && prose.steps[1].state === "done", prose.steps[1])
  check("  and it does not end the step in hand", prose.steps[0].state === "working")

  out("\n4. Late, twice and out of order are harmless")
  const withIds: RunEvent[] = [
    { id: "1", type: "start", key: "a", label: "Reading your description", implicit: true, group: true },
    { id: "2", type: "line", key: "l2", label: "Wrote the hero section" },
    { id: "3", type: "start", key: "b", label: "Checking for errors", implicit: true, group: true },
  ]
  const once = run(withIds)
  check("an event taken once is dropped the second time (the same object back)", run(withIds, once) === once)
  check("a done for a step that is not open changes nothing", run([{ type: "done", key: "nope" }, { type: "done", key: "a" }], once) === once)
  check("a line that settles after its step has closed changes nothing", run([{ type: "line", key: "l2", label: "", state: "failed" }], once).steps[0].lines[0].state === "done")
  const late = run([{ id: "9", type: "line", key: "l9", label: "Made the About page" }], once)
  check("an event that arrives late goes under the step in hand; no row moves", keys(late).join() === keys(once).join() && late.steps[1].lines.length === 1)
  check("anything this does not know is ignored", reduceRun(once, { type: "sparkle", key: "x" } as unknown as RunEvent) === once && reduceRun(once, null as unknown as RunEvent) === once)
  const stream: RunEvent[] = [...withIds, { type: "plan", text: "One. Two." }, { type: "start", key: "a", label: "Reading your description", implicit: true }, { type: "line", key: "z", label: "No errors found" }, { type: "detail", text: "Designing the header" }, { type: "start", key: "c", label: "Finishing up", implicit: true }, { type: "end", status: "complete" }]
  check("only ever appended: every key stays where it first was, whatever arrives", appendOnly(stream) && appendOnly([...stream].reverse()))

  out("\n5. How a run ends")
  const mid = run([
    { type: "plan", items: [{ key: "task:1", label: "Add a FAQ" }, { key: "task:2", label: "Change the hero button" }] },
    { type: "start", key: "task:1", label: "Add a FAQ", group: true },
    { type: "line", key: "t1", label: "Adding the FAQ section", state: "working" },
    { type: "thinking", text: "The FAQ should sit above the footer." },
  ])
  const done = reduceRun(mid, { type: "end", status: "succeeded" })
  check("done: nothing is working, thinking is gone", done.status === "done" && allSettled(done) && done.thinking === "" && shape(done) === "task:1=done task:2=stopped", shape(done))
  check("  a part that never began is not counted as work", stepsRun(done) === 1)
  const stopped = reduceRun(mid, { type: "end", status: "stopped" })
  check("stopped: the step in hand is stopped, never done", stopped.status === "stopped" && shape(stopped) === "task:1=stopped task:2=stopped" && allSettled(stopped))
  const failedRun = reduceRun(mid, { type: "end", status: "failed", reason: "Storelib AI is busy right now. Try again in a moment." })
  check("failed: the step in hand failed, with the reason", failedRun.status === "failed" && failedRun.steps[0].state === "failed" && /busy/.test(failedRun.steps[0].reason ?? "") && failedRun.steps[0].lines[0].state === "failed")
  check("  a stack or JSON is never the reason", reduceRun(mid, { type: "end", status: "failed", reason: "TypeError: x is not a function at foo (bar.js:1)" }).reason === undefined && reduceRun(mid, { type: "end", status: "failed", reason: '{"error":{"type":"overloaded"}}' }).reason === undefined)
  const odd = reduceRun(mid, { type: "end", status: "quarantined" })
  check("a status nobody has heard of: ended as unknown, rows stopped, never drawn as done", odd.status === "unknown" && odd.statusRaw === "quarantined" && allSettled(odd) && odd.steps.every((s) => s.state === "stopped"))
  check("nothing changes after the end", run([{ type: "start", key: "late", label: "Late" }, { type: "thinking", text: "hm" }, { type: "end", status: "failed" }], done) === done)
  const claimed = reduceRun(reduceRun(mid, { type: "summary", status: "no_change" }), { type: "end", status: "done" })
  check("the server's own 'nothing changed' is how a closed stream ends", claimed.status === "no_change")
  check("  and it still refines a plain done when it arrives after", reduceRun(done, { type: "summary", status: "no_change" }).status === "no_change")
  const sum = reduceRun(done, { type: "summary", text: "Rewrote the headline.", sections: ["Hero", "FAQ"] })
  check("the summary is kept after the end, with the sections by name", sum.summary?.text === "Rewrote the headline." && sum.summary.sections.join() === "Hero,FAQ")
  check("end statuses read from whatever is sent", endStatus("complete") === "done" && endStatus("No Change") === "no_change" && endStatus("cancelled") === "stopped" && endStatus("refused") === "failed" && endStatus(undefined) === "unknown" && endStatus("") === "unknown")
}

function words() {
  out("\n6. Words: an internal name never reaches the list")
  check("words pass through as they are", plainLabel("Reading the Hero section") === "Reading the Hero section" && plainLabel("  Writing   pricing.storelib ") === "Writing pricing.storelib")
  check("a tool's own name is worded", plainLabel("write_section_code") === toolWords("write_section_code") && !/_/.test(plainLabel("write_section_code")) && plainLabel("read_store") === "Reading your products")
  check("a build tool's own summary is worded", plainLabel("write_file sections/ai_hero_banner.storelib") === "Designing the hero banner" && plainLabel("set_tokens") === "Choosing colors and fonts", plainLabel("write_file sections/ai_hero_banner.storelib"))
  check("a tool nobody named still reads as words", plainLabel("frobnicate_widget") === GENERIC_STEP && toolWords("") === GENERIC_STEP)
  check("a call id, a uuid and JSON are the generic step", [plainLabel("call_Abc123xyz9"), plainLabel("0b9f6c1e-1c1f-4c55-9d2a-6f1f0f7f9a11"), plainLabel('{"tool":"x"}')].every((w) => w === GENERIC_STEP) && looksInternal("toolu_01ABCdef"))
  check("a path in a sentence is named", plainLabel("Writing sections/ai_hero_banner.storelib") === "Writing the hero banner section")
  check("nothing in, nothing out", plainLabel("") === "" && plainLabel(undefined) === "" && plainLabel(42) === "")
  const viaReducer = run([{ type: "start", key: "k", label: "update_section" }, { type: "line", key: "l", label: "call_9f8a7b6c5d" }, { type: "detail", text: "sections/ai_footer.storelib" }])
  const said = [viaReducer.steps[0].label, ...viaReducer.steps.flatMap((s) => [s.detail ?? "", ...s.lines.map((l) => l.label)])].join(" | ")
  check("  whichever event carries it", !/_|\.storelib|call/.test(said), said)
}

function chat() {
  out("\n7. Ask Storelib's stream, through the chat's own reducer")
  const feed = (lines: Record<string, unknown>[], from: Activity = EMPTY_ACTIVITY) => lines.reduce((a, l) => reduceActivity(a, l), from)
  const lines: Record<string, unknown>[] = [
    { type: "conversation", id: "c", title: "t" },
    { type: "subject", text: "Editing Hero" },
    { type: "progress", phase: "reading", label: "Reading the page" },
    { type: "progress", phase: "planning", label: "Planning" },
    { type: "plan", text: "I will rewrite the headline and warm up the button." },
    { type: "step", id: "call_1", label: "Reading the Hero section", state: "running" },
    { type: "step", id: "call_1", label: "Reading the Hero section", state: "done" },
    { type: "progress", phase: "writing", label: "Writing Hero" },
    { type: "step", id: "call_2", label: "Changing the Hero section", state: "running" },
    { type: "op", op: { kind: "update_section", id: "hero" }, label: "Changed the headline" },
    { type: "step", id: "call_2", label: "Changing the Hero section", state: "done" },
    { type: "progress", phase: "planning", label: "Planning" },
    { type: "working", tool: "update_section" },
    { type: "progress", phase: "checking", label: "Checking contrast" },
  ]
  const a = feed(lines)
  check("the opening row is the server's first headline: one row, its key kept", a.run.steps[0].key === OPENING_KEY && a.run.steps[0].label === "Reading the page" && a.run.steps.filter((s) => s.label === "Reading the page").length === 1)
  check("headlines are the steps; tool calls are listed under them", a.run.steps.map((s) => s.label).join(" > ") === "Reading the page > Planning > Plan > Writing Hero > Checking contrast", a.run.steps.map((s) => s.label))
  check("  five rows for fourteen lines, and a second 'Planning' made none", a.run.steps.length === 5 && a.run.steps.filter((s) => s.label === "Planning").length === 1)
  check("  one thing working: the newest", a.run.steps.filter((s) => s.state === "working").map((s) => s.label).join() === "Checking contrast")
  const hero = a.run.steps.find((s) => s.label === "Writing Hero")
  check("  what Hero did is under Hero", hero?.lines.map((l) => l.label).join() === "Changing the Hero section" && feed(lines.slice(0, 6)).run.steps[1].lines[0]?.label === "Reading the Hero section", hero?.lines)
  let list = EMPTY_ACTIVITY
  let before: string[] = []
  let moved = false
  for (const l of lines) {
    list = reduceActivity(list, l)
    const now = keys(list.run)
    if (before.some((k, i) => now[i] !== k)) moved = true
    before = now
  }
  check("no key moves or goes as the stream arrives", !moved)
  check("the chat's own lines change nothing (the same object back)", reduceActivity(a, { type: "recorded", messageId: "m" }) === a && reduceActivity(a, { type: "checkpoint", checkpoint: {} }) === a)

  const ended = settleActivity(reduceActivity(a, { type: "progress", phase: "done", label: "Done", detail: "Rewrote the headline.", sections: ["Hero"] }))
  check("done: every row settled, the summary names the section", ended.run.status === "done" && allSettled(ended.run) && ended.run.summary?.sections.join() === "Hero" && ended.done?.sections.join() === "Hero")
  const stop = settleActivity(a, false, { stopped: true })
  check("Stop: the row in hand is stopped (it used to get a check)", stop.run.status === "stopped" && stop.run.steps[4].state === "stopped" && stop.run.steps[3].state === "done")
  const fail = settleActivity(a, true, { reason: "Storelib AI is busy right now. Try again in a moment." })
  check("an error: the row in hand failed, with why", fail.run.status === "failed" && fail.run.steps[4].state === "failed" && /busy/.test(fail.run.steps[4].reason ?? ""))
  check("settling twice changes nothing", settleActivity(stop) === stop && settleActivity(fail, true) === fail)

  const tried = settleActivity(feed([{ type: "progress", phase: "reading", label: "Reading the page" }, { type: "progress", phase: "writing", label: "Writing Hero" }, { type: "step", id: "c", label: "Changing the Hero section", state: "failed" }]))
  check("a run that set out to change something and changed nothing ends as no change", tried.run.status === "no_change", tried.run.status)
  const asked = settleActivity(feed([{ type: "progress", phase: "reading", label: "Reading the page" }, { type: "step", id: "c", label: "Reading your products", state: "done" }]))
  check("  a run that only read and answered is simply done", asked.run.status === "done")
  const told = settleActivity(feed([{ type: "progress", phase: "reading", label: "Reading the page" }, { type: "outcome", outcome: "no_change" }]))
  check("  the route's own outcome line is believed, whatever word it gains", told.run.status === "no_change" && settleActivity(feed([{ type: "progress", phase: "reading", label: "Reading the page" }, { type: "outcome", outcome: "stopped" }])).run.status === "stopped")
  check("  and the done line may carry it too (status, outcome, or changed: false)", ["status", "outcome"].every((f) => settleActivity(feed([{ type: "progress", phase: "done", label: "Done", [f]: "no_change" }])).run.status === "no_change") && settleActivity(feed([{ type: "progress", phase: "done", label: "Done", changed: false }])).run.status === "no_change")
  check("an unknown final status is unknown, not done", settleActivity(a, false, { status: "paused_by_policy" }).run.status === "unknown")

  const parts = feed([
    { type: "plan", text: "1. Add a FAQ\n2. Change the hero button" },
    { type: "step", id: "task:1", label: "Part 1 of 2: Add a FAQ", state: "running" },
    { type: "progress", phase: "planning", label: "Planning" },
    { type: "step", id: "call_1", label: "Adding the FAQ section", state: "running" },
    { type: "step", id: "call_1", label: "Adding the FAQ section", state: "done" },
    { type: "step", id: "task:1", label: "Part 1 of 2: Add a FAQ", state: "done" },
    { type: "step", id: "task:2", label: "Part 2 of 2: Change the hero button", state: "running" },
  ])
  check("a request in parts: the plan's rows are the steps, said once", parts.run.steps.map((s) => `${s.label}=${s.state}`).join(" | ") === "Reading the page=done | Add a FAQ=done | Change the hero button=working", parts.run.steps.map((s) => `${s.label}=${s.state}`))
  check("  a headline inside a part is its detail, a call is listed under it", parts.run.steps[1].lines.map((l) => l.label).join() === "Adding the FAQ section" && !parts.run.steps.some((s) => s.label === "Planning"))

  const unknown = feed([{ type: "progress", phase: "reading", label: "Reading the page" }, { type: "telemetry", n: 1 }, { type: "benchmark", label: "Measuring the page" }, { type: "audit", id: "a1", label: "Checking links", state: "running" }, { type: "audit", id: "a1", label: "Checking links", state: "done" }])
  check("a kind of line added later: ignored without words, shown by its words with them", unknown.run.steps.length === 1 && unknown.run.steps[0].lines.map((l) => `${l.label}=${l.state}`).join() === "Checking links=done" && askRunEvents({ type: "telemetry", n: 1 }, unknown.run).length === 0)
  const q = feed([{ type: "progress", phase: "reading", label: "Reading the page" }, { type: "question", id: "q", question: "Which page?", options: ["Home", "About"] }])
  check("it stopped to ask: nothing is still working", q.run.status === "done" && allSettled(q.run))
  check("a thread read back from history has no rows and nothing working", EMPTY_ACTIVITY.run.steps.length === 0 && reduceActivity(EMPTY_ACTIVITY, { type: "op", op: { kind: "update_section", id: "x" } }).run.steps.length === 0)
}

const ev = (seq: number, rest: Record<string, unknown>): AgentEvent => ({ seq, at: "", ...rest }) as AgentEvent

function build() {
  out("\n8. A site build's events")
  const events: AgentEvent[] = [
    ev(1, { kind: "phase", phase: "brief", label: "Reading your description" }),
    ev(2, { kind: "phase", phase: "plan", label: "Planning pages" }),
    ev(3, { kind: "phase", phase: "build", label: "Building your website" }),
    ev(4, { kind: "tool", tool: "write_file", summary: "write file sections/ai_header.storelib", ok: true, ms: 10 }),
    ev(5, { kind: "file", path: "sections/ai_header.storelib", action: "created", bytes: 10 }),
    ev(6, { kind: "page", page: "home", title: "Home", action: "created", sections: 4 }),
    ev(7, { kind: "spend", usd: 0.1, inputTokens: 1, outputTokens: 1, iteration: 1 }),
    ev(8, { kind: "phase", phase: "verify", label: "Checking for errors" }),
    ev(9, { kind: "validation", errors: 2, warnings: 0 }),
    ev(10, { kind: "phase", phase: "repair", label: "Fixing problems" }),
    ev(11, { kind: "repair", path: "sections/ai_header.storelib", attempt: 1 }),
    ev(12, { kind: "phase", phase: "verify", label: "Checking for errors" }),
    ev(13, { kind: "validation", errors: 0, warnings: 0 }),
  ]
  const a = buildRun(EMPTY_RUN, events)
  check("each phase is a step with a state; the newest works", a.steps.map((s) => `${s.label}=${s.state}`).join(" | ") === "Reading your description=done | Planning pages=done | Building your website=done | Checking for errors=done | Fixing problems=done | Checking for errors=working", a.steps.map((s) => `${s.label}=${s.state}`))
  check("what a phase made is under it, in plain words", a.steps[2].lines.map((l) => l.label).join(" | ") === "Wrote the header section | Made the Home page" && a.steps[3].lines[0].problem === true && a.steps[3].lines[0].label === "Found 2 problems")
  check("handing the same events over again adds nothing (the same object back)", buildRun(a, events) === a)
  const shuffled = [events[8], events[2], events[12], events[0], events[5], events[4], events[1], events[3], events[6], events[7], events[9], events[10], events[11], events[5], events[0]]
  check("out of order and twice in one batch: the same list", JSON.stringify(buildRun(EMPTY_RUN, shuffled).steps) === JSON.stringify(a.steps))
  const polls = [events.slice(0, 5), events.slice(3, 9), events.slice(0, 2), events.slice(7)]
  let polled = EMPTY_RUN
  let before: string[] = []
  let moved = false
  for (const batch of polls) {
    polled = buildRun(polled, batch)
    const now = keys(polled)
    if (before.some((k, i) => now[i] !== k)) moved = true
    before = now
  }
  check("polls that overlap: every row keeps its key and its place", !moved && keys(polled).join() === keys(a).join())
  check("a card opened late, its first events gone: the lines still have a step", buildRun(EMPTY_RUN, events.slice(4, 7), { opening: "Building your website" }).steps.map((s) => `${s.label}:${s.lines.length}`).join() === "Building your website:2")
  check("a finished event does not end the list (a job can be continued)", buildRunEvents(ev(20, { kind: "finished", status: "partial" })).length === 0)
  check("a kind added later: ignored without words, never thrown on", buildRunEvents(ev(21, { kind: "telemetry" })).length === 0 && buildRunEvents(null as unknown as AgentEvent).length === 0 && buildRunEvents(ev(22, { kind: "milestone", label: "Choosing photos" }))[0]?.type === "detail")
  const raw = buildRun(EMPTY_RUN, [ev(1, { kind: "phase", phase: "build", label: "x" }), ev(2, { kind: "note", text: "write_file sections/ai_hero.storelib" }), ev(3, { kind: "error", message: "TypeError: cannot read properties of undefined at run (loop.ts:10)", retryable: false })])
  const said = raw.steps[0].lines.map((l) => l.label).join(" | ")
  check("a note or an error in the server's own words is never shown as it came", !/write_file|\.storelib|TypeError|loop\.ts/.test(said), said)

  out("\n9. The card")
  const view: AgentJobView = { id: "j", installId: "i", engine: "agent", status: "running", phase: "verify", seq: 13, events: [], more: false, counts: {}, error: null, cancelRequested: false, summary: null, notes: [], continues: { used: 0, max: 3 } }
  const html = (v: AgentJobView, list = events) => renderToStaticMarkup(createElement(AgentProgressPanel, { view: v, events: list, busy: null, problem: null, onCancel() {}, onContinue() {}, onStartOver() {}, onClose() {} }))
  const working = html(view)
  const states = (h: string) => [...h.matchAll(/data-run-step="[^"]*" data-state="([a-z]+)"/g)].map((m) => m[1])
  check("working: six rows, one of them working, no spinner per line", states(working).join() === "done,done,done,done,done,working" && !/animate-spin/.test(working), states(working))
  check("  the step in hand is open, so what it made can be read", /data-state="working" data-open=""/.test(working))
  const cancelled = html({ ...view, status: "cancelled" })
  check("cancelled: the step in hand is stopped, nothing is working", states(cancelled).join() === "done,done,done,done,done,stopped" && /Building cancelled/.test(cancelled))
  const failedHtml = html({ ...view, status: "failed", error: { code: "model_busy", message: "", actions: ["retry"] } })
  check("failed: the step in hand failed, and says why", states(failedHtml).join() === "done,done,done,done,done,failed" && /The AI is busy/.test(failedHtml) && /Try again/.test(failedHtml))
  const complete = html({ ...view, status: "complete", summary: "Made a candle shop." })
  check("complete: every row done", states(complete).every((s) => s === "done") && /data-agent-done/.test(complete))
  const odd = html({ ...view, status: "archived" as unknown as AgentJobView["status"] })
  check("a status the card has never heard of: it says it ended, nothing works, and it can be closed", agentPanelState({ status: "archived" as unknown as AgentJobView["status"], cancelRequested: false }) === "ended" && /Building ended/.test(odd) && /data-agent-done/.test(odd) && !states(odd).includes("working") && !/data-agent-cancel/.test(odd), states(odd))
  check("no em dash, no tool's own words", ![working, cancelled, failedHtml, complete, odd].some((h) => /—|write file|\.storelib/.test(h)))
}

function view() {
  out("\n10. The list, drawn")
  const live = renderToStaticMarkup(createElement(RunSteps, { list: EMPTY_RUN, live: true }))
  check("before the first line: one row, working, under the key the reducer gives it", new RegExp(`data-run-step="${OPENING_KEY}" data-state="working"`).test(live) && /Reading the page/.test(live))
  check("a thread read back (not live, no steps) draws nothing", renderToStaticMarkup(createElement(RunSteps, { list: EMPTY_RUN, live: false })) === "")
  const list = run([
    { type: "plan", items: [{ key: "task:1", label: "Add a FAQ" }, { key: "task:2", label: "Change the hero button" }] },
    { type: "start", key: "task:1", label: "Add a FAQ", group: true },
    { type: "line", key: "t1", label: "Adding the FAQ section", state: "working" },
    { type: "thinking", text: "The FAQ should sit above the footer." },
  ], openRun("Reading the page"))
  const html = renderToStaticMarkup(createElement(RunSteps, { list, live: true }))
  check("a row per step, keyed by the step, with its state", [...html.matchAll(/data-run-step="([^"]*)" data-state="([a-z]+)"/g)].map((m) => `${m[1]}=${m[2]}`).join(" ") === `${OPENING_KEY}=done task:1=working task:2=waiting`, html.slice(0, 300))
  check("the thing in hand is beside the working row, thinking under the list", /data-run-detail="">Adding the FAQ section/.test(html) && /data-run-thinking=""><span>The FAQ should sit above the footer\./.test(html))
  check("a row with something under it is a button that says whether it is open", /aria-expanded="false"/.test(html) && /class="run-more" inert=""/.test(html))
  const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8")
  const reduced = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce) {", css.indexOf(".ask-code-rows")))
  check("reduced motion: rows, the working dot, the folds and the fades are all still", /\.run-row:last-child, \.run-detail[^}]*animation: none/.test(reduced) && /\.run-more, \.run-think \{ transition: none/.test(reduced.replace(/\.run-line, \.run-mark-dot, \.run-mark-check, \.run-chevron, /, "")))
  check("a row enters by growing from no height, never by moving what is above it", /@keyframes run-row-in \{\s*from \{ grid-template-rows: 0fr; opacity: 0; \}/.test(css))
  const chatSrc = readFileSync(join(process.cwd(), "components/website-builder/theme-chat.tsx"), "utf8")
  check("the thread draws the one list, and no second line over it", /<RunSteps list=\{run\} live=\{exchange\.running\}/.test(chatSrc) && !/<ActivityLine|<StepsTimeline/.test(chatSrc))
  check("Stop ends the list as stopped, and the exchange says so", /settleActivity\(e\.activity, !stopped, \{ stopped \}\)/.test(chatSrc) && /ending === "stopped" \? "stopped"/.test(chatSrc))
  check("nothing changed, and an ending nobody knows, are said in words", /Nothing was changed\./.test(chatSrc) && /This run ended without saying how/.test(chatSrc))
  const listSrc = readFileSync(join(process.cwd(), "components/website-builder/run-steps.tsx"), "utf8")
  check("the list follows its end only while the reader is there, by its own scrollTop", /pinned\.current = el\.scrollHeight - el\.scrollTop - el\.clientHeight <= STICK_SLACK_PX/.test(listSrc) && !/scrollIntoView\(/.test(listSrc))
  check("no user agent is read anywhere in it", ![listSrc, readFileSync(join(process.cwd(), "lib/website-builder/run-steps.ts"), "utf8")].some((s) => /navigator\.userAgent/.test(s)))
}

function main() {
  reducer()
  words()
  chat()
  build()
  view()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

main()
