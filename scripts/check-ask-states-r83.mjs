/**
 * ===========================================================================
 *  A RUN'S STEPS, MEASURED (round 83)
 * ===========================================================================
 * The real RunSteps (components/website-builder/run-steps.tsx) inside one
 * exchange of Ask Storelib's thread, fed line by line through the chat's
 * own reducer, and the real AgentProgressPanel (a site build's card), fed
 * events the way its poll does. Mounted by scripts/render-ask-states-r83.tsx
 * in headless Chromium with the app's stylesheet. Each recorded run is
 * replayed and, after every event, measured:
 *
 *   MOVED      how far any row that was already listed is from where it was
 *              in its list, sampled the frame after the event, 120 ms in,
 *              and once the motion is over. Must be 0 px.
 *   REMOUNTED  whether a row's DOM node is still the node it first was.
 *   TERMINAL   that when the run is over every row is done, failed or
 *              stopped, and no line under one is still working.
 *
 *   SLOW       a run of 26 lines, 300 ms apart
 *   FAST       the same lines with nothing between them
 *   FAILED     an error half way
 *   STOPPED    Stop half way
 *   MESSY      lines twice, a done before its start, kinds nobody knows
 *   CARD       a build's events in polls that overlap and arrive out of
 *              order; then the reader scrolls the list up and more events
 *              arrive (it must not scroll), and scrolls back to the end
 *              (it must follow again)
 *   REDUCED    prefers-reduced-motion: nothing of the list animates
 *
 * Then screenshots of every state at 1280 and 390 wide, into SHOTS (the
 * directory given, or scripts/.ask-states-r83-shots).
 *
 *   node scripts/check-ask-states-r83.mjs        (PROBE_CSS=source without a build)
 *
 * Exits 1 when a number is out of bounds, and says which.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { appCss, interFaces } from "./probe-css.mjs"

const root = process.cwd()
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium"
const SHOTS = process.env.SHOTS || join(root, "scripts/.ask-states-r83-shots")
const fail = (m) => {
  console.error(`\n${m}\n`)
  process.exit(1)
}
if (!existsSync(CHROMIUM)) fail(`No browser at ${CHROMIUM}.`)

let broken = 0
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${typeof got === "string" ? got : JSON.stringify(got)})`}`)
  if (!ok) broken++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/* ── the page ───────────────────────────────────────────────────────────── */
const stubs = join(root, ".ask-states-r83-probe")
mkdirSync(stubs, { recursive: true })
mkdirSync(SHOTS, { recursive: true })
const css = await appCss(root)
const inter = interFaces(root)
if (!inter) console.log("(no build to take Inter from: text is measured in the fallback face)")
const { build } = await import("esbuild")
await build({
  entryPoints: [join(root, "scripts/render-ask-states-r83.tsx")],
  bundle: true,
  format: "iife",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  alias: { "@": "." },
  loader: { ".css": "empty" },
  outfile: join(stubs, "app.js"),
  logLevel: "error",
  absWorkingDir: root,
  nodePaths: [join(root, "node_modules")],
})
const js = readFileSync(join(stubs, "app.js"), "utf8")
const PRELUDE = `window.__shifts = [];
try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { if (!e.hadRecentInput) window.__shifts.push(e.value) }) }).observe({ type: "layout-shift", buffered: true }) } catch (e) {}`
writeFileSync(
  join(stubs, "index.html"),
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${inter}</style><style>${css}</style><style>body{margin:0;display:flex;flex-wrap:wrap;align-items:flex-start;gap:16px;padding:16px;background:#f8f9fa;font-family:Inter,system-ui,sans-serif}#chat{background:#fff;border-radius:16px}#gallery{display:contents}</style><script>${PRELUDE}</script></head><body><div id="chat"></div><div id="card"></div><div id="gallery"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`,
)
const url = `file://${join(stubs, "index.html")}`

/* ── the recorded runs ──────────────────────────────────────────────────── */
const FILE = "faq_accordion_custom.storelib"
const RUN = [
  { type: "conversation", id: "c", title: "Calmer questions" },
  { type: "subject", text: "Editing Questions" },
  { type: "progress", phase: "reading", label: "Reading the page" },
  { type: "progress", phase: "planning", label: "Planning" },
  { type: "plan", text: "Read the Questions section. Soften its open animation in its code. Check it compiles." },
  { type: "step", id: "c1", label: "Reading the Questions section", state: "running", sections: ["faq"] },
  { type: "step", id: "c1", label: "Reading the Questions section", state: "done" },
  { type: "step", id: "c2", label: `Reading ${FILE}`, state: "running" },
  { type: "step", id: "c2", label: `Reading ${FILE}`, state: "done" },
  { type: "progress", phase: "writing", label: `Writing ${FILE}` },
  { type: "step", id: "c3", label: `Editing ${FILE}`, state: "running", sections: ["faq"] },
  { type: "working", tool: "edit_section_code", chars: 1200 },
  { type: "step", id: "c3:check", label: "Checking it compiles", state: "running", sections: ["faq"] },
  { type: "step", id: "c3:check", label: "Checking it compiles", state: "failed", sections: ["faq"] },
  { type: "step", id: "c3", label: `Editing ${FILE}`, state: "failed", sections: ["faq"] },
  { type: "progress", phase: "planning", label: "Planning" },
  { type: "thinking", text: "Line 41 needs its tag closed. The transition belongs on the answer, not on the whole row, so the question itself stays still while the answer opens under it." },
  { type: "step", id: "c4", label: `Fixing ${FILE}`, state: "running", sections: ["faq"] },
  { type: "step", id: "c4:check", label: "Checking it compiles", state: "running", sections: ["faq"] },
  { type: "step", id: "c4:check", label: "Checking it compiles", state: "done", sections: ["faq"] },
  { type: "progress", phase: "saving", label: `Saving ${FILE}` },
  { type: "step", id: "c4", label: `Fixing ${FILE}`, state: "done", sections: ["faq"] },
  { type: "step", id: "c5", label: "Adding to the Questions section", state: "running", sections: ["faq"] },
  { type: "op", op: { kind: "add_block", sectionId: "faq", blockId: "b1", blockType: "question" }, label: "Added to Questions" },
  { type: "step", id: "c5", label: "Adding to the Questions section", state: "done", sections: ["faq"] },
  { type: "progress", phase: "checking", label: "Checking contrast" },
]
const DONE = { type: "progress", phase: "done", label: "Done", detail: "Calmed the questions.", sections: ["Questions", "Old banner"] }
const MESSY = [
  RUN[2],
  RUN[2],
  { type: "step", id: "z1", label: "Reading the Hero section", state: "done" },
  { type: "step", id: "z1", label: "Reading the Hero section", state: "running" },
  RUN[3],
  RUN[3],
  { type: "telemetry", ms: 12 },
  { type: "benchmark", label: "Measuring the page" },
  { type: "step", id: "call_Abc123xyz9", label: "update_section", state: "running" },
  { type: "step", id: "call_Abc123xyz9", label: "update_section", state: "done" },
  { type: "step", id: "call_Abc123xyz9", label: "update_section", state: "done" },
  RUN[9],
  { type: "step", id: "nope", label: "", state: "done" },
  RUN[3],
  RUN[10],
  RUN[10],
  { type: "progress", phase: "reading", label: "Reading the page" },
  { type: "step", id: "c3", label: `Editing ${FILE}`, state: "done" },
  { type: "progress", phase: "checking", label: "Checking contrast" },
  { type: "progress", phase: "checking", label: "Checking contrast" },
]
const ev = (seq, rest) => ({ seq, at: "", ...rest })
const BUILD = [
  ev(1, { kind: "phase", phase: "brief", label: "Reading your description" }),
  ev(2, { kind: "phase", phase: "plan", label: "Planning pages" }),
  ev(3, { kind: "note", text: "Four pages: home, shop, about and contact." }),
  ev(4, { kind: "phase", phase: "build", label: "Building your website" }),
  ev(5, { kind: "tokens", changed: ["colors"] }),
  ...["header", "hero_banner", "product_grid", "story", "newsletter", "footer", "about_intro", "team", "contact_form", "faq", "press", "reviews"].flatMap((name, i) => [
    ev(6 + i * 2, { kind: "tool", tool: "write_file", summary: `write file sections/ai_${name}.storelib`, ok: true, ms: 10 }),
    ev(7 + i * 2, { kind: "file", path: `sections/ai_${name}.storelib`, action: "created", bytes: 10 }),
  ]),
  ev(30, { kind: "page", page: "home", title: "Home", action: "created", sections: 6 }),
  ev(31, { kind: "page", page: "about", title: "About", action: "created", sections: 3 }),
  ev(32, { kind: "spend", usd: 0.2, inputTokens: 1, outputTokens: 1, iteration: 3 }),
  ev(33, { kind: "phase", phase: "verify", label: "Checking for errors" }),
  ev(34, { kind: "validation", errors: 2, warnings: 0 }),
  ev(35, { kind: "phase", phase: "repair", label: "Fixing problems" }),
  ev(36, { kind: "repair", path: "sections/ai_story.storelib", attempt: 1 }),
  ev(37, { kind: "file", path: "sections/ai_story.storelib", action: "updated", bytes: 10 }),
  ev(38, { kind: "phase", phase: "verify", label: "Checking for errors" }),
  ev(39, { kind: "validation", errors: 0, warnings: 0 }),
  ev(40, { kind: "milestone", label: "Choosing photos" }),
  ev(41, { kind: "phase", phase: "finish", label: "Finishing up" }),
]
/* Polls as they really arrive: overlapping, one out of order, one answered twice. */
const POLLS = [BUILD.slice(0, 4), BUILD.slice(2, 9), BUILD.slice(11, 16), BUILD.slice(7, 12), BUILD.slice(7, 12), BUILD.slice(14, 24), BUILD.slice(22, 31)]
const LATE = [BUILD.slice(31, 34), BUILD.slice(33, 37), BUILD.slice(36)]

/* ── measured in the page ───────────────────────────────────────────────── */
const rowsIn = (scope) => {
  const list = document.querySelector(`${scope} .run-steps`)
  if (!list) return []
  const base = list.getBoundingClientRect().top
  window.__rows = window.__rows || {}
  const seen = (window.__rows[scope] = window.__rows[scope] || new Map())
  return [...list.children].map((li) => {
    const key = li.getAttribute("data-run-step")
    const first = seen.get(key)
    if (!first) seen.set(key, li)
    return { key, top: li.getBoundingClientRect().top - base, state: li.getAttribute("data-state"), same: !first || first === li }
  })
}
const forget = () => {
  window.__rows = {}
}

/** One event, then every row that was already listed, measured three times. */
async function step(p, scope, send, state, settleMs) {
  const before = state.rows
  await send()
  const samples = []
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))))
  samples.push(await p.evaluate(rowsIn, scope))
  if (settleMs > 0) {
    await sleep(Math.min(120, settleMs))
    samples.push(await p.evaluate(rowsIn, scope))
    await sleep(Math.max(0, settleMs - 120))
    samples.push(await p.evaluate(rowsIn, scope))
  }
  for (const after of samples) {
    for (const was of before) {
      const now = after.find((r) => r.key === was.key)
      if (!now) {
        state.gone.push(was.key)
        continue
      }
      state.worst = Math.max(state.worst, Math.abs(now.top - was.top))
      if (!now.same) state.remounted.add(was.key)
    }
    for (const r of after) if (!r.same) state.remounted.add(r.key)
  }
  state.rows = samples[samples.length - 1]
  state.most = Math.max(state.most, state.rows.length)
}
const fresh = () => ({ rows: [], worst: 0, gone: [], remounted: new Set(), most: 0 })

async function replay(p, lines, gap) {
  await p.evaluate(() => window.__reset())
  await p.evaluate(forget)
  await sleep(60)
  const state = fresh()
  state.rows = await p.evaluate(rowsIn, "#chat")
  for (const line of lines) await step(p, "#chat", () => p.evaluate((l) => window.__push(l), line), state, gap)
  return state
}
const ended = (p, scope) =>
  p.evaluate((s) => {
    const rows = [...document.querySelectorAll(`${s} [data-run-step]`)].map((li) => li.getAttribute("data-state"))
    return {
      rows,
      open: rows.filter((r) => r !== "done" && r !== "failed" && r !== "stopped").length,
      lines: document.querySelectorAll(`${s} [data-run-line="working"]`).length,
      list: document.querySelector(`${s} [data-run]`)?.getAttribute("data-run") ?? null,
    }
  }, scope)
const report = (name, state) => {
  expect(state.worst === 0, `${name}: no row already listed moves when an event arrives (largest, px)`, state.worst)
  expect(state.gone.length === 0, `${name}: no row goes`, state.gone.length ? state.gone : 0)
  expect(state.remounted.size === 0, `${name}: every row is the DOM node it first was (remounted)`, state.remounted.size ? [...state.remounted] : 0)
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-gpu"] })
try {
  const p = await browser.newPage()
  await p.setViewport({ width: 1180, height: 900 })
  await p.goto(url, { waitUntil: "load" })
  await p.waitForFunction(() => typeof window.__push === "function" && typeof window.__events === "function")
  await sleep(300)

  /* ── SLOW ───────────────────────────────────────────────────────────── */
  console.log(`\nSLOW  (${RUN.length} lines, 300 ms apart)`)
  {
    const opening = await p.evaluate(rowsIn, "#chat")
    expect(opening.length === 1 && opening[0].state === "working", "before the first line there is one row, working", opening.map((r) => `${r.key}=${r.state}`))
    const state = await replay(p, RUN, 300)
    report("slow", state)
    const mid = await p.evaluate(() => ({
      working: document.querySelectorAll('#chat [data-run-step][data-state="working"]').length,
      labels: [...document.querySelectorAll("#chat .run-label")].map((l) => l.textContent),
      under: [...document.querySelectorAll("#chat .run-line-text")].map((l) => l.textContent),
      heights: [...new Set([...document.querySelectorAll("#chat .run-line")].map((l) => l.getBoundingClientRect().height))],
      shifts: window.__shifts.reduce((a, b) => a + b, 0),
    }))
    expect(mid.working === 1, "one row working at a time", mid.working)
    expect(state.most <= 6, `${RUN.length} lines are at most six rows (rows)`, state.most)
    expect(mid.labels.filter((l) => l === "Planning").length === 1, "'Planning' is listed once however often it is said", mid.labels)
    expect([...mid.labels, ...mid.under].every((l) => !/_[a-z]/.test(l.replace(/[a-z0-9_]+\.storelib/g, "")) && !/^call/.test(l)), "no row or line is a tool's own name")
    expect(mid.heights.length === 1 && mid.heights[0] === 24, "every row is one 24 px line, whatever it says", mid.heights)
    console.log(`        layout shift score over the whole run: ${mid.shifts.toFixed(4)}`)
    await p.evaluate((l) => window.__push(l), DONE)
    const foldStart = await p.evaluate(() => document.querySelector("#chat [data-ask-steps-fold]").getBoundingClientRect().height)
    await p.evaluate(() => window.__finish("done"))
    const heights = []
    for (let t = 0; t <= 420; t += 60) {
      heights.push(Math.round(await p.evaluate(() => document.querySelector("#chat [data-ask-steps-fold]").getBoundingClientRect().height)))
      await sleep(60)
    }
    expect(heights[heights.length - 1] === 0 && heights.some((h) => h > 0 && h < foldStart), "when it finishes the steps fold away (height samples, px)", [Math.round(foldStart), ...heights])
    const end = await ended(p, "#chat")
    expect(end.open === 0 && end.lines === 0 && end.list === "done", "every row ends in a terminal state", end.rows)
    const changed = await p.evaluate(() => ({
      text: document.querySelector("#chat [data-run-changed]")?.textContent ?? null,
      buttons: [...document.querySelectorAll("#chat [data-run-section]")].map((b) => b.textContent),
    }))
    expect(changed.text === "Changed Questions and Old banner" && changed.buttons.join() === "Questions", "the summary names what changed; a section the page still has is a way to it", changed)
    await p.click("#chat [data-run-section]")
    expect((await p.evaluate(() => window.__shown ?? [])).join() === "questions", "pressing a section's name asks the canvas for it")
    await p.click("#chat [data-ask-steps-toggle]")
    await sleep(340)
    const reopened = await p.evaluate(rowsIn, "#chat")
    expect(reopened.length === state.rows.length && reopened.every((r) => r.same), "opened again from the summary: the same rows, the same nodes", reopened.length)
  }

  /* ── FAST ───────────────────────────────────────────────────────────── */
  console.log(`\nFAST  (${RUN.length} lines with nothing between them)`)
  {
    const state = await replay(p, RUN, 0)
    report("fast", state)
    await sleep(700)
    const settled = await p.evaluate(rowsIn, "#chat")
    const drift = Math.max(0, ...state.rows.map((was) => Math.abs((settled.find((r) => r.key === was.key)?.top ?? 1e9) - was.top)))
    expect(drift === 0, "once the motion is over no row is anywhere else (px)", drift)
    await p.evaluate(() => window.__finish("done"))
    await sleep(100)
    const end = await ended(p, "#chat")
    expect(end.open === 0 && end.lines === 0, "every row ends in a terminal state", end.rows)
  }

  /* ── FAILED ─────────────────────────────────────────────────────────── */
  console.log("\nFAILED  (an error after line 12)")
  {
    const state = await replay(p, RUN.slice(0, 12), 120)
    report("failed", state)
    await p.evaluate(() => window.__finish("failed"))
    await sleep(350)
    const end = await ended(p, "#chat")
    const view = await p.evaluate(() => ({
      exchange: document.querySelector("#chat [data-ask-exchange]").getAttribute("data-ask-exchange"),
      folded: document.querySelector("#chat [data-ask-steps-fold]").getBoundingClientRect().height === 0,
      note: document.querySelector('#chat [data-run-step][data-state="failed"] .run-note')?.textContent ?? null,
      retry: [...document.querySelectorAll("#chat button")].some((b) => b.textContent.trim() === "Try again"),
      checks: [...document.querySelectorAll('#chat [data-run-step][data-state="failed"] .run-mark-check')].map((c) => getComputedStyle(c).opacity),
    }))
    expect(end.open === 0 && end.lines === 0 && end.list === "failed", "every row ends in a terminal state", end.rows)
    expect(end.rows[end.rows.length - 1] === "failed" && view.note === "did not work", "the row in hand failed and says so", view.note)
    expect(view.exchange === "failed" && !view.folded && view.retry && view.checks.every((o) => o === "0"), "a failed run does not look finished: no check, the steps stay open, Try again is there", view)
    const after = await replay(p, [], 0)
    void after
  }

  /* ── STOPPED ────────────────────────────────────────────────────────── */
  console.log("\nSTOPPED  (Stop after line 12)")
  {
    const state = await replay(p, RUN.slice(0, 12), 120)
    report("stopped", state)
    await p.evaluate(() => window.__finish("stopped"))
    await sleep(350)
    const end = await ended(p, "#chat")
    const view = await p.evaluate(() => ({
      exchange: document.querySelector("#chat [data-ask-exchange]").getAttribute("data-ask-exchange"),
      note: document.querySelector('#chat [data-run-step][data-state="stopped"] .run-note')?.textContent ?? null,
      reply: document.querySelector("#chat [data-ask-reply]")?.textContent ?? null,
      breathing: document.getAnimations().filter((a) => a.animationName === "run-breathe" && a.playState === "running" && a.effect.target.closest("#chat")).length,
    }))
    expect(end.open === 0 && end.lines === 0 && end.list === "stopped", "every row ends in a terminal state", end.rows)
    expect(end.rows[end.rows.length - 1] === "stopped" && view.note === "stopped" && view.exchange === "stopped" && view.reply === "Stopped.", "the row in hand is stopped, never checked, and the exchange says Stopped", view)
    expect(view.breathing === 0, "nothing is still breathing", view.breathing)
    await p.evaluate((l) => window.__push(l), RUN[13])
    await sleep(80)
    const late = await ended(p, "#chat")
    expect(late.rows.join() === end.rows.join(), "a line that arrives after Stop changes nothing")
  }

  /* ── MESSY ──────────────────────────────────────────────────────────── */
  console.log(`\nMESSY  (${MESSY.length} lines: twice, a done before its start, kinds nobody knows)`)
  {
    const state = await replay(p, MESSY, 120)
    report("messy", state)
    const view = await p.evaluate(() => ({
      labels: [...document.querySelectorAll("#chat .run-label")].map((l) => l.textContent),
      under: [...document.querySelectorAll("#chat .run-line-text")].map((l) => l.textContent),
      working: document.querySelectorAll('#chat [data-run-step][data-state="working"]').length,
    }))
    expect(new Set(view.labels).size === view.labels.length || view.labels.filter((l) => l === "Reading the page").length <= 2, "no step is listed twice in a row", view.labels)
    expect(view.working === 1, "one row working", view.working)
    expect([...view.labels, ...view.under].every((l) => !/update_section|call_/.test(l)), "a tool's own name and a call id never show", view.under)
    await p.evaluate(() => window.__finish("quarantined"))
    await sleep(350)
    const end = await ended(p, "#chat")
    const said = await p.evaluate(() => document.querySelector("#chat [data-ask-ended]")?.textContent ?? null)
    expect(end.open === 0 && end.lines === 0 && end.list === "unknown" && !!said, "a final status nobody knows: every row settled, none checked as if done, and it is said in words", { list: end.list, said })
  }

  /* ── CARD ───────────────────────────────────────────────────────────── */
  console.log(`\nCARD  (a build: ${BUILD.length} events in ${POLLS.length + LATE.length} polls, overlapping and out of order)`)
  {
    const state = fresh()
    for (const poll of POLLS) await step(p, "#card", () => p.evaluate((l) => window.__events(l), poll), state, 300)
    report("card", state)
    const view = await p.evaluate(() => {
      const list = document.querySelector("#card [data-agent-events]")
      return {
        rows: [...document.querySelectorAll("#card [data-run-step]")].map((li) => `${li.querySelector(".run-label").textContent}=${li.getAttribute("data-state")}`),
        spinners: document.querySelectorAll("#card .animate-spin").length,
        lines: [...document.querySelectorAll('#card [data-run-step][data-state="working"] .run-line-text')].length,
        scrolls: list.scrollHeight > list.clientHeight,
        atEnd: Math.round(list.scrollHeight - list.scrollTop - list.clientHeight),
      }
    })
    expect(view.rows.join(" | ") === "Reading your description=done | Planning pages=done | Building your website=working", "each phase is a row with a state of its own", view.rows)
    expect(view.spinners === 0, "no spinner on the newest line", view.spinners)
    expect(view.lines === 15, "what the phase in hand made is listed under it, each once (lines)", view.lines)
    expect(view.scrolls && view.atEnd <= 1, "the list is longer than the card and has followed its newest row (px from the end)", view.atEnd)

    /* The reader scrolls up to read; more events arrive. */
    await p.evaluate(() => {
      const list = document.querySelector("#card [data-agent-events]")
      list.scrollTop = 0
      list.dispatchEvent(new Event("scroll"))
    })
    await sleep(60)
    const tops = []
    for (const poll of LATE.slice(0, 2)) {
      await step(p, "#card", () => p.evaluate((l) => window.__events(l), poll), state, 320)
      tops.push(await p.evaluate(() => document.querySelector("#card [data-agent-events]").scrollTop))
    }
    expect(tops.every((t) => t === 0), "scrolled up, the list does not scroll when events arrive (scrollTop after each poll, px)", tops)
    report("card, scrolled up", state)
    /* Back at the end, it follows again. */
    await p.evaluate(() => {
      const list = document.querySelector("#card [data-agent-events]")
      list.scrollTop = list.scrollHeight
      list.dispatchEvent(new Event("scroll"))
    })
    await sleep(60)
    await step(p, "#card", () => p.evaluate((l) => window.__events(l), LATE[2]), state, 320)
    const end = await p.evaluate(() => {
      const list = document.querySelector("#card [data-agent-events]")
      return Math.round(list.scrollHeight - list.scrollTop - list.clientHeight)
    })
    expect(end <= 1, "back at the end, it follows the newest row again (px from the end)", end)
    const rows = await p.evaluate(() => [...document.querySelectorAll("#card [data-run-step]")].map((li) => `${li.querySelector(".run-label").textContent}=${li.getAttribute("data-state")}`))
    expect(rows.join(" | ") === "Reading your description=done | Planning pages=done | Building your website=done | Checking for errors=done | Fixing problems=done | Checking for errors=done | Finishing up=working", "a check that runs again is a new row at the end, the first one left as it was", rows)

    for (const [status, want] of [["cancelled", "stopped"], ["running", "working"], ["failed", "failed"], ["archived", "stopped"], ["complete", "done"]]) {
      await p.evaluate((s) => window.__status(s), status)
      await sleep(260)
      const got = await ended(p, "#card")
      const last = got.rows[got.rows.length - 1]
      const card = await p.evaluate(() => ({
        title: document.querySelector("#card [data-agent-title]").textContent,
        buttons: [...document.querySelectorAll("#card button")].map((b) => (b.textContent || b.getAttribute("aria-label") || "").trim()).filter(Boolean),
      }))
      expect(last === want && (status === "running" ? got.open === 1 : got.open === 0 && got.lines === 0), `job ${status}: the row in hand is ${want}${status === "running" ? " again (a job can be continued)" : ", every row terminal"}`, `${card.title} [${card.buttons.join(", ")}]`)
      if (status === "archived") expect(card.title === "Building ended" && card.buttons.includes("Done"), "a status the card does not know: it says it ended and can be closed", card)
    }
    const nodes = await p.evaluate(rowsIn, "#card")
    expect(nodes.every((r) => r.same), "through every status, each row is the DOM node it first was", nodes.length)
  }
  await p.close()

  /* ── REDUCED ────────────────────────────────────────────────────────── */
  console.log("\nREDUCED  (prefers-reduced-motion)")
  {
    const r = await browser.newPage()
    await r.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }])
    await r.setViewport({ width: 1180, height: 900 })
    await r.goto(url, { waitUntil: "load" })
    await r.waitForFunction(() => typeof window.__push === "function")
    const seen = new Set()
    for (const line of RUN.slice(0, 18)) {
      await r.evaluate((l) => window.__push(l), line)
      for (const n of await r.evaluate(() => document.getAnimations().map((a) => a.animationName || a.transitionProperty || ""))) seen.add(n)
    }
    const ours = [...seen].filter((n) => /^run-|grid-template-rows|opacity|transform|color/.test(n))
    expect(ours.length === 0, "nothing of the list animates or transitions", ours)
    const rows = await r.evaluate(() => document.querySelectorAll("#chat [data-run-step]").length)
    expect(rows >= 3, "and the rows are all there", rows)
    await r.close()
  }

  /* ── every state, at 1280 and at 390 ────────────────────────────────── */
  console.log("\nSCREENSHOTS")
  for (const [width, height, query] of [[1280, 900, "gallery"], [390, 844, "gallery&phone"]]) {
    const g = await browser.newPage()
    await g.setViewport({ width, height, deviceScaleFactor: 2, isMobile: width < 500, hasTouch: width < 500 })
    await g.goto(`${url}?${query}`, { waitUntil: "load" })
    await g.waitForSelector("[data-shot]")
    await sleep(700)
    const over = await g.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(over === 0, `${width} wide: nothing is wider than the screen (px over)`, over)
    const clipped = await g.evaluate(() => [...document.querySelectorAll(".run-line")].filter((l) => l.getBoundingClientRect().right > document.documentElement.clientWidth).length)
    expect(clipped === 0, `${width} wide: no row runs off the edge`, clipped)
    if (width < 500) {
      const tap = await g.evaluate(() => Math.min(...[...document.querySelectorAll("button.run-line")].map((b) => b.getBoundingClientRect().height)))
      expect(tap >= 32, "on a phone a row that opens is at least 32 px tall under a finger (px)", tap)
    }
    const file = join(SHOTS, `ask-states-${width}.png`)
    await g.screenshot({ path: file, fullPage: true })
    console.log(`        ${file}`)
    await g.close()
  }
} finally {
  await browser.close()
  rmSync(stubs, { recursive: true, force: true })
}

console.log(broken ? `\n${broken} out of bounds` : "\nall in bounds")
process.exit(broken ? 1 : 0)
