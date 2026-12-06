/**
 * ===========================================================================
 *  ROUND 84: HOW BUILDING WITH THE AI FEELS, THE PURE PARTS PINNED
 * ===========================================================================
 * scripts/check-ai-build-experience-r84.mjs walks Ask AI and Start with AI
 * in the real editor at 1280 and 390 against scripted routes, and measures
 * what a creator feels. What it found that has a pure cause is pinned here.
 *
 * 1. A run's steps are kept with its answer, with no new table or column
 *    (lib/website-builder/run-record.ts): one more entry at the end of the
 *    answer's `ops`, which every reader of that column knows to set aside.
 * 2. The server folds the lines it streams through the reducer the chat
 *    draws from, so the list read back is the list that was watched.
 * 3. "Nothing changed" is said outright by the route, and the chat reads it
 *    as an answer, not as a step that did not work.
 * 4. The summary's links carry section ids read off the draft's difference.
 * 5. A question read back with no answer is a run cut short, said as that.
 * 6. The classic build draws the same list of steps as everything else.
 * 7. Start with AI: the first reads are close together, a section placed is
 *    read sooner, a section already in view is not glided to, the build
 *    ends on Home with what to do next.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import {
  RECHECK_MS,
  RECORD_LINES,
  RECORD_STEPS,
  RUN_MARK,
  STILL_RUNNING_MS,
  endRunList,
  foldRunLine,
  readRunRecord,
  readTargets,
  recordRun,
  runFromRecord,
  splitRunMark,
  unanswered,
  withRunMark,
} from "@/lib/website-builder/run-record"
import { EMPTY_RUN, type RunList } from "@/lib/website-builder/run-steps"
import { EMPTY_ACTIVITY, activityFromOps, reduceActivity, settleActivity } from "@/lib/website-builder/ask-activity"
import { restoreExchanges } from "@/lib/website-builder/ask-restore"
import { diffTargets, type DraftDiff } from "@/lib/website-builder/agent/act"
import { sameQuestion } from "@/lib/website-builder/agent/chat"
import { progress } from "@/lib/website-builder/agent/progress"
import { CLASSIC_LINES, classicCodeLines, classicRun, classicStageIndex, type ClassicWords } from "@/lib/website-builder/ai-site/classic-run"
import { AGENT_POLL_FIRST_MS, AGENT_POLL_FIRST_TRIES, AGENT_POLL_LIVE_MS, AGENT_POLL_MIN_MS, agentPollDelay } from "@/lib/website-builder/ai-site/use-generation"
import { LIVE_MAX_WAIT_MS, LIVE_QUIET_MS, liveRefreshDelay } from "@/lib/website-builder/ai-site/live-build"
import { clearOf, settledInView, wellInView } from "@/lib/website-builder/canvas-scroll"
import { GenerationPanel } from "@/components/website-builder/ai-generation/generation-panel"
import { AgentProgressPanel } from "@/components/website-builder/ai-generation/agent-progress-panel"
import { ChangedSections } from "@/components/website-builder/run-steps"

let passed = 0
let failed = 0
const failures: string[] = []
const out = console.log.bind(console)
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; out(`  ok    ${label}`) }
  else { failed++; failures.push(label); out(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 500)}` : ""}`) }
}

const root = process.cwd()
const read = (p: string) => readFileSync(join(root, p), "utf8")

/** A run as the route streams it: a phase is a step, what it does is listed under it, then the done line. */
const LINES: Record<string, unknown>[] = [
  { type: "progress", phase: "reading", label: "Reading the page" },
  { type: "progress", phase: "editing", label: "Making the changes" },
  { type: "step", id: "s1", label: "Rewriting the hero", state: "working" },
  { type: "op", op: { kind: "update_section", sectionId: "hero-1", settings: { heading: "New" } }, label: "Changed the heading" },
  { type: "step", id: "s1", label: "Rewriting the hero", state: "done" },
  { type: "step", id: "s2", label: "Adding testimonials", state: "working" },
  { type: "op", op: { kind: "add_section", section: { id: "r84-new", type: "proof_testimonials" } }, label: "Added Testimonials" },
  { type: "step", id: "s2", label: "Adding testimonials", state: "done" },
  { type: "progress", phase: "done", label: "Done", detail: "Rewrote the hero and added testimonials.", sections: ["Hero", "Testimonials"], changed: [{ id: "hero-1", name: "Hero" }, { id: "r84-new", name: "Testimonials" }] },
]

function folded(lines: Record<string, unknown>[]): RunList {
  let list: RunList = EMPTY_RUN
  for (const line of lines) list = foldRunLine(list, line)
  return list
}

function keptWithTheAnswer() {
  out("\n1. A run's steps are kept with its answer")
  const list = endRunList(folded(LINES), "done")
  const record = recordRun(list, readTargets(LINES[LINES.length - 1].changed))
  check("the record is version 1 and says how the run ended", record.v === 1 && record.status === "done", record)
  check("every step is kept, settled", record.steps.length >= 2 && record.steps.every((s) => s.state === "done"), record.steps)
  check("the steps keep their words, and what each did under it", record.steps[0].label === "Reading the page" && record.steps[1].label === "Making the changes" && record.steps[1].lines?.join("|") === "Rewriting the hero|Adding testimonials", record.steps)
  check("the summary keeps its sentence, the names and the ids", record.summary?.text === "Rewrote the hero and added testimonials." && record.summary?.changed?.[1]?.id === "r84-new" && record.summary?.sections?.length === 2, record.summary)

  const ops = [{ kind: "update_section", sectionId: "hero-1" }, { kind: "add_section" }]
  const stored = withRunMark(ops, record)
  check("it is one more entry at the end of the changes", stored.length === 3 && (stored[2] as { kind: string }).kind === RUN_MARK && RUN_MARK.startsWith("~"))
  check("marked twice is still one entry", withRunMark(stored, record).length === 3)
  check("with no record the changes are as they were", withRunMark(ops, null).length === 2)
  const back = splitRunMark(JSON.parse(JSON.stringify(stored)) as unknown[])
  check("read back: the changes without it, and the record", back.ops.length === 2 && !!back.run && back.run.steps.length === record.steps.length && back.run.status === "done")
  check("an answer written before this round has none", splitRunMark(ops).run === null && splitRunMark(null).ops.length === 0)

  const drawn = runFromRecord(back.run!)
  check("as the list the chat draws: the same rows, none still going", drawn.steps.length === record.steps.length && drawn.status === "done" && drawn.steps.every((s) => s.state !== "working" && s.state !== "waiting"))
  check("its keys are its own and do not repeat", new Set(drawn.steps.map((s) => s.key)).size === drawn.steps.length)

  check("a list still working is kept as stopped: nothing kept says it is going", recordRun(folded(LINES.slice(0, 4))).status === "stopped" && recordRun(folded(LINES.slice(0, 4))).steps.every((s) => s.state !== ("working" as string)))
  const long = Array.from({ length: 80 }, (_, i) => [
    { type: "step", id: `task:${i + 1}`, label: `Part ${i + 1} of 80: Step number ${i}`, state: "working" },
    { type: "step", id: `task:${i + 1}`, label: `Part ${i + 1} of 80: Step number ${i}`, state: "done" },
  ]).flat()
  check("a run in parts lists each part", folded(long).steps.length > RECORD_STEPS)
  check("a long run is cut at a few dozen steps", recordRun(endRunList(folded(long), "done")).steps.length <= RECORD_STEPS)
  check("the record is small", JSON.stringify(recordRun(endRunList(folded(long), "done"))).length < 8_000 && RECORD_LINES <= 20)

  check("a record this does not know is not trusted", readRunRecord({ v: 2, steps: [] }) === null && readRunRecord("x") === null && readRunRecord({ v: 1 }) === null)
  const odd = readRunRecord({ v: 1, status: "who knows", steps: [{ label: "Fine", state: "exploded" }, { label: "", state: "done" }, 7], summary: { changed: [{ id: "a", name: "A" }, { id: "a", name: "Again" }, { name: "no id" }] } })
  check("a bad part of one is dropped", !!odd && odd.steps.length === 1 && odd.steps[0].state === "stopped" && odd.summary?.changed?.length === 1, odd)

  const memory = read("lib/website-builder/agent/memory.ts")
  check("the conversation's memory skips it", /startsWith\("~"\)/.test(memory))
  const chat = read("lib/website-builder/agent/chat.ts")
  check("the answer is stored with it, and read back without it", /ops: withRunMark\(input\.ops, input\.run\)/.test(chat) && /splitRunMark\(row\.ops\)/.test(chat))
}

function sameListOnBothSides() {
  out("\n2. The server folds what it streams the way the chat does")
  let activity = EMPTY_ACTIVITY
  for (const line of LINES) activity = reduceActivity(activity, line)
  const server = folded(LINES)
  check("the same rows, in the same order, with the same words", JSON.stringify(server.steps.map((s) => [s.label, s.state])) === JSON.stringify(activity.run.steps.map((s) => [s.label, s.state])), { server: server.steps.map((s) => s.label), chat: activity.run.steps.map((s) => s.label) })
  check("a line that is not one adds nothing", foldRunLine(server, null) === server && foldRunLine(server, "text") === server)
  const route = read("app/api/website-builder/themes/[installId]/agent/route.ts")
  check("the route folds every line it sends, listening or not", /runList = foldRunLine\(runList, event\)[\s\S]{0,400}if \(!listening\) return/.test(route))
  check("and keeps the list with the answer", /run: keepRunSteps\(\s*endRunList\(runList,/.test(route))
}

function noChangeIsAnAnswer() {
  out("\n3. Nothing changed is said outright")
  const route = read("app/api/website-builder/themes/[installId]/agent/route.ts")
  check("the route sends outcome no_change before the error that explains it", /if \(result\.noChange\) send\(\{ type: "outcome", outcome: "no_change" \}\)\s*send\(\{ type: "error"/.test(route))
  let activity = EMPTY_ACTIVITY
  for (const line of [LINES[0], { type: "step", id: "s1", label: "Looking for the section", state: "working" }, { type: "step", id: "s1", label: "Looking for the section", state: "done" }, { type: "outcome", outcome: "no_change" }]) activity = reduceActivity(activity, line)
  check("the chat hears the claim", activity.run.claim === "no_change", activity.run.claim)
  const settled = settleActivity(activity, false, { status: "no_change" })
  check("the list ends as no change, and no step is marked failed", settled.run.status === "no_change" && settled.run.steps.every((s) => s.state !== "failed"), settled.run)
  const view = read("components/website-builder/theme-chat.tsx")
  check("the chat settles it that way when the error line comes", /e\.activity\.run\.claim === "no_change"/.test(view) && /settleActivity\(e\.activity, false, \{ status: "no_change" \}\)/.test(view))
  check("and draws the reason in ink, with no warning mark", /data-ask-unchanged/.test(view) && /\{!unchanged && <TriangleAlert/.test(view))
  check("an older chat still reads the error alone: the outcome line is extra", /"partial" \| "stopped" \| "no_change"/.test(route))
  const ended = recordRun(endRunList(folded(LINES.slice(0, 2)), "no_change"))
  check("kept as no change too", ended.status === "no_change", ended.status)
}

function linksById() {
  out("\n4. The summary's links carry ids")
  const diff: DraftDiff = {
    added: [{ id: "new-1", name: "Testimonials", after: "hero-1" }],
    removed: [{ id: "gone-1", name: "Old banner" }],
    moved: [{ id: "faq-1", name: "FAQ" }, { id: "hero-1", name: "Hero" }],
    changed: [{ id: "hero-1", name: "Hero", settings: ["heading"], blocksAdded: 0, blocksRemoved: 0, blocksChanged: 0, blocksMoved: false } as DraftDiff["changed"][number]],
    theme: [],
    files: [],
    any: true,
  }
  const targets = diffTargets(diff)
  check("added, then changed, then moved, each once", targets.map((t) => t.id).join(",") === "new-1,hero-1,faq-1", targets)
  check("a section removed has nowhere to go", !targets.some((t) => t.id === "gone-1"))
  check("at most a few", diffTargets({ ...diff, added: Array.from({ length: 20 }, (_, i) => ({ id: `a${i}`, name: `A${i}`, after: null })) }).length === 8)
  const event = progress("done", "Done", { changed: targets })
  check("the done line carries them", Array.isArray(event.changed) && event.changed.length === 3)
  check("and nothing when there are none: an older chat sees the line it always did", !("changed" in progress("done", "Done", {})))
  check("read with care: an id and a name, once each", readTargets([{ id: "a", name: "A" }, { id: "a", name: "B" }, { id: "", name: "x" }, null, "s"]).length === 1 && readTargets("no").length === 0)

  const activity = reduceActivity(EMPTY_ACTIVITY, LINES[LINES.length - 1])
  check("the chat keeps them on the run's summary", activity.done?.targets?.[1]?.id === "r84-new", activity.done)

  /* The names differ between the run and the sidebar ("Testimonials" against "Testimonials Grid"): only the id finds it. */
  const onPage = new Map([["hero-1", "Hero"], ["r84-new", "Testimonials Grid"]])
  const find = (key: string) => (onPage.has(key) ? key : [...onPage].find(([, name]) => name.toLowerCase() === key.toLowerCase())?.[0] ?? null)
  const byName = renderToStaticMarkup(createElement(ChangedSections, { names: ["Hero", "Testimonials"], find, onShow: () => {} }))
  const byId = renderToStaticMarkup(createElement(ChangedSections, { names: ["Hero", "Testimonials"], targets: activity.done?.targets, find, onShow: () => {} }))
  const links = (html: string) => (html.match(/<button/g) ?? []).length
  check("by name, the new section had no link", links(byName) === 1, byName)
  check("by id, both are links", links(byId) === 2, byId)
}

function cutShort() {
  out("\n5. A question with no answer is a run cut short")
  const now = Date.parse("2026-12-06T10:00:00Z")
  const at = (ms: number) => new Date(now - ms).toISOString()
  check("asked moments ago: may still be closing on the server", unanswered(at(20_000), now).recent)
  check("asked long ago: cut short", !unanswered(at(STILL_RUNNING_MS + 1), now).recent)
  check("no time, or a time ahead of the clock: not waited for", !unanswered(null, now).recent && !unanswered("nonsense", now).recent && !unanswered(at(-60_000), now).recent)
  check("looked for twice more, within half a minute", RECHECK_MS.length === 2 && RECHECK_MS[0] >= 2_000 && RECHECK_MS[0] + RECHECK_MS[1] <= 30_000)

  const record = recordRun(endRunList(folded(LINES), "done"), readTargets(LINES[LINES.length - 1].changed))
  const restored = restoreExchanges([
    { id: "u1", role: "user", content: "Rewrite the hero", createdAt: at(600_000) },
    { id: "a1", role: "assistant", content: "Done.", ops: [{ kind: "update_section", sectionId: "hero-1" }], run: record, createdAt: at(590_000) },
    { id: "u2", role: "user", content: "Add a FAQ", createdAt: at(10_000) },
  ] as Parameters<typeof restoreExchanges>[0])
  check("the answered one has its steps and its links again", restored[0].unanswered === false && restored[0].activity.run.steps.length === record.steps.length && restored[0].activity.done?.targets?.length === 2, restored[0])
  check("the last one is unanswered, with when it was asked", restored[1].unanswered === true && restored[1].askedAt === at(10_000))
  const older = activityFromOps([{ kind: "update_section", sectionId: "hero-1" }])
  check("an answer from before this round reads as it did", older.run.steps.length === 0 || older.run.status !== "working")

  const view = read("components/website-builder/theme-chat.tsx")
  check("the chat says so under the message, with Try again", /data-ask-interrupted=\{exchange\.interrupted\}/.test(view) && /This run did not finish/.test(view))
  check("and looks again before it does, dropped if anything else is read or sent", /RECHECK_MS\[attempt\]/.test(view) && /if \(cancelledNow\(\)\) return/.test(view))
  check("Try again runs it in its own place", /if \(exchange\.interrupted\) \{\s*void send\(exchange\.prompt, images, false, \{ into: exchange\.id, \.\.\.\(exchange\.messageId \? \{ retryOf: exchange\.messageId \} : \{\}\) \}\)/.test(view))
  for (const locale of ["de", "es", "fr", "it", "pl", "pt-BR"]) {
    const words = read(`lib/i18n/catalog/${locale}.ts`)
    check(`its words are in the ${locale} catalog`, words.includes('"Checking how this run ended":') && words.includes('"This run did not finish: the editor was closed or reloaded while it worked. Anything it had saved is still on the page.":'))
  }
}

function classicList() {
  out("\n6. The classic build draws the same list")
  const words: ClassicWords = { stage: (k) => `stage ${k}`, coding: (n) => `Coding ${n}`, coded: (n) => `Coded ${n}` }
  check("plan and build are one stage; done is none", classicStageIndex("plan") === 0 && classicStageIndex("build") === 0 && classicStageIndex("code") === 1 && classicStageIndex("done") === -1)
  const coding = classicRun({ step: "code", activity: [{ kind: "code", name: "Header" }, { kind: "code", name: "Programs" }, { kind: "coded", name: "Header" }, { kind: "code", name: "Footer" }, { kind: "skipped", name: "Footer" }] }, "working", words)
  check("five rows: done, working, then waiting", coding.steps.map((s) => s.state).join(",") === "done,working,waiting,waiting,waiting" && coding.status === "working")
  check("what it coded is under Coding, a file left out is not", coding.steps[1].lines.map((l) => `${l.label}:${l.state}`).join("|") === "Coded Header:done|Coding Programs:working", coding.steps[1].lines)
  const again = classicRun({ step: "code", activity: [{ kind: "code", name: "Header" }, { kind: "code", name: "Programs" }, { kind: "coded", name: "Header" }] }, "working", words)
  check("the same view gives the same keys: no row is swapped", again.steps.map((s) => s.key).join() === coding.steps.map((s) => s.key).join() && again.steps[1].lines[0].key === coding.steps[1].lines[0].key)
  const later = classicRun({ step: "photos", activity: [{ kind: "code", name: "Programs" }, { kind: "coded", name: "Header" }] }, "working", words)
  check("past Coding, a file that never finished is not shown as going", later.steps[1].state === "done" && later.steps[1].lines.every((l) => l.state === "done") && later.steps[3].state === "working")
  const stopped = classicRun({ step: "write" }, "stopped", words)
  check("stopped part way: that step failed, the rest did not run", stopped.steps.map((s) => s.state).join(",") === "done,done,failed,stopped,stopped" && stopped.status === "failed")
  check("finished: every row done", classicRun({ step: "done" }, "complete", words).steps.every((s) => s.state === "done") && classicRun({ step: "done" }, "partial", words).status === "partial")
  const many = classicCodeLines(Array.from({ length: 30 }, (_, i) => ({ kind: "coded", name: `S${i}` })), true, words)
  check("a long list keeps the newest and counts the rest", many.lines.length === CLASSIC_LINES && many.more === 30 - CLASSIC_LINES && many.lines[many.lines.length - 1].label === "Coded S29")

  const base = { status: "running" as const, step: "code" as const, progress: 30, error: null, notes: [], findings: [], activity: [{ kind: "code" as const, name: "Programs and prices" }] }
  const html = (view: Parameters<typeof GenerationPanel>[0]["view"], extra: Partial<Parameters<typeof GenerationPanel>[0]> = {}) => renderToStaticMarkup(createElement(GenerationPanel, { view, mode: "job", onContinue: () => {}, onAskFix: () => {}, onClose: () => {}, ...extra }))
  const working = html(base)
  check("the card draws the shared list, with no percentage bar", /class="run-steps"/.test(working) && !/progressbar/.test(working) && /Coding Programs and prices/.test(working), working.slice(0, 300))
  check("its rows say what the building canvas says", /Planning the design/.test(working) && /Coding the sections/.test(working) && /Writing the pages/.test(working))
  const done = html({ ...base, step: "done", status: "complete", progress: 100 }, { onPublish: () => {} })
  check("finished: ask for a change, publish, edit", /data-generation-ask/.test(done) && /data-generation-publish/.test(done) && /Edit website/.test(done))
}

function startWithAi() {
  out("\n7. Start with AI")
  const waiting = { settled: false, hidden: false, realtime: false }
  check("before the first event the reads are close together", agentPollDelay({ ...waiting, idle: 1, started: false }) === AGENT_POLL_FIRST_MS && AGENT_POLL_FIRST_MS < 1_000)
  check("with realtime up too: the first event is what the card waits for", agentPollDelay({ ...waiting, realtime: true, idle: 1, started: false }) === AGENT_POLL_FIRST_MS)
  check("not for ever: after a few it backs off as before", (agentPollDelay({ ...waiting, idle: AGENT_POLL_FIRST_TRIES + 1, started: false }) ?? 0) > AGENT_POLL_MIN_MS)
  check("once it has started, as before", agentPollDelay({ ...waiting, idle: 0, started: true }) === AGENT_POLL_MIN_MS && agentPollDelay({ ...waiting, idle: 0 }) === AGENT_POLL_MIN_MS && agentPollDelay({ ...waiting, realtime: true, idle: 0, started: true }) === AGENT_POLL_LIVE_MS)
  check("never while hidden or once it ended", agentPollDelay({ ...waiting, hidden: true, idle: 0, started: false }) === null && agentPollDelay({ ...waiting, settled: true, idle: 0, started: false }) === null)
  check("a section placed is read within half a second, a burst still once", LIVE_QUIET_MS <= 500 && liveRefreshDelay({ now: 1_000, firstAt: 1_000, lastAt: 1_000 }) === LIVE_QUIET_MS && liveRefreshDelay({ now: 3_900, firstAt: 1_000, lastAt: 3_900 }) === LIVE_MAX_WAIT_MS - 2_900)

  const canvas = { top: 100, bottom: 700 }
  check("a section mostly showing is in view", wellInView(canvas, { top: 152, bottom: 600 }) && wellInView(canvas, { top: 60, bottom: 400 }))
  check("one mostly below is not", !wellInView(canvas, { top: 600, bottom: 1_000 }) && !wellInView(canvas, { top: 800, bottom: 1_200 }))
  check("one taller than the canvas that fills it is", wellInView(canvas, { top: -200, bottom: 1_500 }) && !wellInView(canvas, { top: 560, bottom: 2_600 }))
  check("nothing to measure is not in view", !wellInView(canvas, { top: 0, bottom: 0 }) && !wellInView({ top: 0, bottom: 0 }, { top: 0, bottom: 10 }))

  const page = read("app/(storelib)/website-builder/editor/[installId]/page.tsx")
  check("the end of an AI run does not glide to a section already in view", /revealSection\(onPage\[0\], true, undefined, aiRunStartedAt\.current, true\)/.test(page) && /settledInView\(clearOf\(scroller\.getBoundingClientRect\(\), cover && cover\.height > 0 \? cover : null\), el\.getBoundingClientRect\(\)\)/.test(page))
  /* The Ask card on a computer sits over the lower middle of the canvas. */
  const askCard = { top: 270, bottom: 890 }
  const stage = { top: 52, bottom: 900 }
  check("clear of the card: the room above it", clearOf(stage, askCard).bottom === 270 && clearOf(stage, askCard).top === 52)
  check("no card, or a card not over the canvas: the whole canvas", clearOf(stage, null) === stage && clearOf(stage, { top: 950, bottom: 1_000 }) === stage)
  check("a cover that leaves no room to show anything is not planned around", clearOf(stage, { top: 100, bottom: 900 }) === stage)
  check("a section behind the card is not where it can be watched", !settledInView(clearOf(stage, askCard), { top: 420, bottom: 800 }) && settledInView(stage, { top: 420, bottom: 800 }))
  check("one whose top is already high in that room is left alone", settledInView(clearOf(stage, askCard), { top: 122, bottom: 480 }))
  check("one far below is not", !settledInView(clearOf(stage, askCard), { top: 1_400, bottom: 1_800 }))
  check("a run's first marked section is brought clear of the card, once a run", /revealedForRun\.current === aiRunStartedAt\.current\) return/.test(page) && /revealSection\(aiWorkingIds\[0\], true, undefined, aiRunStartedAt\.current, true\)/.test(page) && /\[data-ask-dock\]\[data-state="open"\] \[data-ask-card\]/.test(page))
  const chatRoute = read("app/api/website-builder/themes/[installId]/agent/route.ts")
  check("Try again on a cut short run answers the kept question", /retryOf: z\.string\(\)\.uuid\(\)\.optional\(\)/.test(chatRoute) && /body\.retryOf \? await reuseThemeQuestion\(/.test(chatRoute))
  const q = { id: "q1", role: "user", content: "Add a FAQ", conversation_id: "c1" }
  const want = { messageId: "q1", prompt: "Add a FAQ", conversationId: "c1" }
  check("the same question, still the newest row: reused", sameQuestion(q, { id: "q1" }, want))
  check("answered since, other words, another conversation, an answer's row, or nothing found: recorded anew", !sameQuestion(q, { id: "a1" }, want) && !sameQuestion({ ...q, content: "Other" }, { id: "q1" }, want) && !sameQuestion({ ...q, conversation_id: "c2" }, { id: "q1" }, want) && !sameQuestion({ ...q, role: "assistant" }, { id: "q1" }, want) && !sameQuestion(null, { id: "q1" }, want) && !sameQuestion(q, null, want))
  check("no error sound for a run that changed nothing", /if \(event\.outcome === "no_change"\) noChangeSaid = true/.test(read("components/website-builder/theme-chat.tsx")) && /if \(!finished && !noChangeSaid\) playAskSound\("error"\)/.test(read("components/website-builder/theme-chat.tsx")))
  check("the footer waits below while a build fills the page", /buildReserve=\{buildLive \|\| buildSettling\}/.test(page) && /\.wb-build-reserve \{ margin-top: 100vh !important; \}/.test(read("app/globals.css")))
  check("the build ends on Home while it is still following", /followAgent\.current \? \(ended \? "home" : followPage\(taken\)\) : null/.test(page) && /box\.finished = true/.test(page))

  const view = { id: "j", status: "complete", phase: "finish", cancelRequested: false, summary: "A four page website for a yoga studio.", notes: [], counts: {}, continues: { used: 0, max: 2 }, error: null, events: [] } as unknown as Parameters<typeof AgentProgressPanel>[0]["view"]
  const card = (extra: Partial<Parameters<typeof AgentProgressPanel>[0]> = {}) => renderToStaticMarkup(createElement(AgentProgressPanel, { view, events: [], busy: null, problem: null, onCancel: () => {}, onContinue: () => {}, onStartOver: () => {}, onClose: () => {}, ...extra }))
  const ended = card({ onAsk: () => {}, onPublish: () => {} })
  check("the made website's card: ask for a change, publish, edit", /data-agent-ask/.test(ended) && /Ask for a change/.test(ended) && /data-agent-publish/.test(ended) && /Edit website/.test(ended), ended.slice(-600))
  check("without those, the card is as it was but for its closing words", !/data-agent-ask/.test(card()) && /data-agent-done/.test(card()))
  const redesign = card({ view: { ...view, redesign: { undo: "available" } } as typeof view, onAsk: () => {}, onPublish: () => {}, onUndo: () => {} })
  check("a redesign keeps its own ending, with Undo", !/data-agent-ask/.test(redesign) && /data-agent-undo/.test(redesign))

  const chat = read("components/website-builder/theme-chat.tsx")
  check("Send with a mouse leaves the caret in the box", /if \(event\.pointerType === "mouse"\) event\.preventDefault\(\)/.test(chat) && /if \(dock\) fieldRef\.current\?\.focus\(\{ preventScroll: true \}\)/.test(chat))
  check("Copy and the flag wrap as one", /data-ask-tools=""/.test(read("components/website-builder/ask-activity.tsx")))
}

function main() {
  keptWithTheAnswer()
  sameListOnBothSides()
  noChangeIsAnAnswer()
  linksById()
  cutShort()
  classicList()
  startWithAi()
  out(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    out(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
  process.exit(0)
}

main()
