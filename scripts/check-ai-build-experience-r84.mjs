/**
 * ===========================================================================
 *  BUILDING WITH THE AI, AS IT FEELS (round 84)
 * ===========================================================================
 * The owner: "more smooth, more clean, no issues".
 *
 * The real editor (scripts/render-editor-probe.tsx through editor-probe-
 * harness.mjs, a production bundle) with the network answered by the probe
 * page: Ask AI's route streams a scripted run (PROBE_AGENT_STREAM, lines on
 * a clock, a router and a route that take as long as real ones), a Start
 * with AI job answers its events on a clock and writes the drafts as it goes
 * (PROBE_JOB), and the thread is read back as the chat route answers it
 * (PROBE_CHAT). No model is called.
 *
 * ASK AI, at 1280 and at 390 (the bottom sheet), one after another in one
 * editor: an edit to a section on screen, an edit to one off screen, a new
 * section, Undo, a run that changes nothing, a run that fails part way, a
 * refusal before it starts, Stop, a follow up, and a reload part way.
 *
 * A SITE BUILD: the editor opened on a job, sections and a second page
 * arriving, to its end.
 *
 * Measured, in the page:
 *   FIRST     ms from Send to the message being in the thread, and to the
 *             first row of steps, with a router that takes 600 ms and a route
 *             that takes 1200 ms to open its stream
 *   COMPOSER  empty after Send, and still holding the caret
 *   REDRAWN   section boxes taken out of the canvas while a run plays (a
 *             redraw of the page where one section changed)
 *   CANVAS    how far the canvas scrolled while the run played, in how many
 *             moves, and whether the changed section is in view at the end
 *   THREAD    whether the thread is at its end when the run is over
 *   SHIFT     layout shift (the browser's own measure) in the canvas, in the
 *             chat and in the build card while a run plays
 *   ARRIVED   ms from an operation leaving the server to the canvas showing it
 *   UNDO      one press of Undo takes the whole run back
 *   SAVED     the draft that is saved holds the new section (Publish sees it)
 *   ENDINGS   how each ending reads: its state, its words, its next actions
 *   RELOAD    what the thread shows for a run the reload cut short
 *
 *   node scripts/check-ai-build-experience-r84.mjs
 *     WIDTHS=1280,390   ONLY=ask|build   SHOTS=<dir>   JSON=<file>   BUDGET=0 (report only)
 *     EDITOR_BUNDLE=<file> (before and after are two bundles)
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

process.env.PROBE_CSS = process.env.PROBE_CSS ?? "source"
const { bundle, css } = await import("./editor-probe-harness.mjs")
const { openEditor, sleep, STORELIB_GLOBALS } = await import("./canvas-probe-kit.mjs")

const WIDTHS = (process.env.WIDTHS ?? "1280,390").split(",").map(Number)
const ONLY = process.env.ONLY ? new RegExp(process.env.ONLY, "i") : null
const BUDGET = process.env.BUDGET !== "0"
const SHOTS = process.env.SHOTS ?? ""
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
let broken = 0
const report = {}
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : BUDGET ? "FAIL" : "note"}  ${what}${got === undefined ? "" : `   (${typeof got === "string" ? got : JSON.stringify(got).slice(0, 260)})`}`)
  if (!ok) broken++
  return ok
}
const note = (what, got) => console.log(`  --    ${what}${got === undefined ? "" : `   (${typeof got === "string" ? got : JSON.stringify(got).slice(0, 320)})`}`)

const JOB_ID = "11111111-2222-4333-8444-555555555555"
const CONVERSATION = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"

/* ── in the editor's document, from before it opens ───────────────────── */
const WATCH = String.raw`
(function () {
  var R = window.__r84 = { on: false, t0: 0, shifts: [], removed: 0, cy: [], ty: [], sendAt: 0, had: 0, firstExchange: 0, firstPaint: 0, firstStep: 0, watch: {}, seen: {}, first: {}, born: performance.now(), card: [], pages: [] }
  try {
    new PerformanceObserver(function (l) {
      l.getEntries().forEach(function (e) {
        if (!R.on) return
        var where = "other", who = []
        ;(e.sources || []).forEach(function (s) {
          var n = s.node
          if (n && n.nodeType !== 1) n = n.parentElement
          if (!n || !n.closest) return
          var named = n.closest("[id],[data-section-box],[data-ask-exchange],[data-building-canvas]")
          who.push((n.tagName || "").toLowerCase() + (n.id ? "#" + n.id : "") + (named && named !== n ? " in " + (named.id || named.tagName.toLowerCase()) : "") + " " + Math.round(s.previousRect.top) + ">" + Math.round(s.currentRect.top) + " h" + Math.round(s.previousRect.height) + ">" + Math.round(s.currentRect.height))
          if (n.closest("#wb-preview-root")) where = "canvas"
          else if (where !== "canvas" && n.closest("[data-ask-dock],[data-ask-sheet]")) where = "chat"
          else if (where === "other" && n.closest("[data-generation-dock]")) where = "card"
        })
        R.shifts.push({ t: Math.round(e.startTime - R.t0), v: e.value, input: e.hadRecentInput, where: where, who: who })
      })
    }).observe({ type: "layout-shift" })
  } catch (e) {}
  var scroller = function (el) {
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      var s = getComputedStyle(n).overflowY
      if ((s === "auto" || s === "scroll") && n.scrollHeight > n.clientHeight + 1) return n
    }
    return null
  }
  window.__r84Canvas = function () { var b = document.querySelector("#wb-preview-root [data-section-box]"); return (b && scroller(b)) || document.getElementById("wb-preview-root") }
  window.__r84Thread = function () { var all = document.querySelectorAll("[data-ask-exchange]"); return all.length ? scroller(all[all.length - 1]) : null }
  var sent = function () { R.sendAt = performance.now(); R.had = document.querySelectorAll("[data-ask-exchange]").length; R.firstExchange = 0; R.firstPaint = 0; R.firstStep = 0 }
  document.addEventListener("click", function (e) { if (e.target && e.target.closest && e.target.closest("[data-ask-send]")) sent() }, true)
  document.addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey && e.target && e.target.tagName === "TEXTAREA" && e.target.closest("[data-ask-dock],[data-ask-sheet]")) sent() }, true)
  var FIRSTS = { building: "[data-building-canvas]", card: "[data-agent-generation],[data-generation]", box: "#wb-preview-root [data-section-box]", loading: "[data-editor-loading]" }
  new MutationObserver(function (list) {
    var now = performance.now()
    for (var k in FIRSTS) if (!R.first[k] && document.querySelector(FIRSTS[k])) R.first[k] = Math.round(now - R.born)
    var app = document.getElementById("app")
    if (app && app.firstElementChild && app.firstElementChild.id !== "probe-fallback" && !R.first.app) { R.first.app = Math.round(now - R.born); R.first.appSaid = (app.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80) }
    if (R.sendAt && !R.firstExchange && document.querySelectorAll("[data-ask-exchange]").length > R.had) {
      R.firstExchange = now - R.sendAt
      requestAnimationFrame(function () { R.firstPaint = performance.now() - R.sendAt })
    }
    if (R.sendAt && R.firstExchange && !R.firstStep) {
      var all = document.querySelectorAll("[data-ask-exchange]")
      if (all.length && all[all.length - 1].querySelector("[data-run-step]")) R.firstStep = now - R.sendAt
    }
    if (!R.on) return
    list.forEach(function (m) {
      if (!m.target || !m.target.closest || !m.target.closest("#wb-preview-root")) return
      m.removedNodes.forEach(function (n) { if (n.nodeType === 1 && (n.matches("[data-section-box]") || n.querySelector("[data-section-box]"))) R.removed++ })
    })
  }).observe(document, { childList: true, subtree: true })
  var tick = function (t) {
    if (R.on) {
      var c = window.__r84Canvas(), th = window.__r84Thread()
      R.cy.push(c ? c.scrollTop : 0)
      var ids = Array.prototype.map.call(document.querySelectorAll("#wb-preview-root [data-section-box]"), function (b) { return b.id.replace("wb-section-", "") }).join(",") + (document.querySelector("[data-building-canvas]") ? " (building)" : "")
      if (!R.pages.length || R.pages[R.pages.length - 1].ids !== ids) R.pages.push({ t: Math.round(performance.now() - R.t0), ids: ids })
      R.ty.push(th ? Math.round(th.scrollHeight - th.scrollTop - th.clientHeight) : 0)
      var root = document.getElementById("wb-preview-root")
      for (var k in R.watch) if (!R.seen[k]) { var el = document.getElementById(k); if (el || (root && root.textContent.indexOf(k) >= 0)) R.seen[k] = performance.now() }
      var title = document.querySelector("[data-agent-title]"), line = document.querySelector("[data-agent-line]")
      if (title) { var say = (title.textContent || "") + " | " + (line ? line.textContent : ""); if (!R.card.length || R.card[R.card.length - 1].say !== say) R.card.push({ t: Math.round(performance.now() - R.t0), say: say, boxes: document.querySelectorAll("#wb-preview-root [data-section-box]").length }) }
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  window.__r84Start = function (watch) {
    R.shifts = []; R.removed = 0; R.cy = []; R.ty = []; R.watch = {}; R.seen = {}; R.card = []; R.pages = []; R.t0 = performance.now()
    ;(watch || []).forEach(function (k) { R.watch[k] = 1 })
    document.querySelectorAll("#wb-preview-root [data-section-box]").forEach(function (b) { b.__r84 = 1 })
    R.on = true
  }
  window.__r84Stop = function () {
    R.on = false
    var moves = 0, path = 0, biggest = 0, moving = false
    for (var i = 1; i < R.cy.length; i++) { var d = Math.abs(R.cy[i] - R.cy[i - 1]); if (d > 0.5) { path += d; biggest = Math.max(biggest, d); if (!moving) moves++; moving = true } else moving = false }
    var sum = function (w) { return Math.round(R.shifts.filter(function (s) { return s.where === w && !s.input }).reduce(function (a, s) { return a + s.v }, 0) * 10000) / 10000 }
    var fresh = 0
    document.querySelectorAll("#wb-preview-root [data-section-box]").forEach(function (b) { if (!b.__r84) fresh++ })
    return {
      first: { exchange: Math.round(R.firstExchange), paint: Math.round(R.firstPaint), step: Math.round(R.firstStep) },
      removed: R.removed, fresh: fresh,
      canvas: { from: Math.round(R.cy[0] || 0), to: Math.round(R.cy[R.cy.length - 1] || 0), moves: moves, path: Math.round(path), biggest: Math.round(biggest) },
      threadGapAtEnd: R.ty.length ? R.ty[R.ty.length - 1] : null,
      shift: { canvas: sum("canvas"), chat: sum("chat"), card: sum("card"), other: sum("other") },
      seen: R.seen, t0: R.t0, card: R.card, pages: R.pages.map(function (p) { return p.t + "ms " + p.ids }),
      shiftLog: R.shifts.filter(function (s) { return !s.input && s.v >= 0.004 }).map(function (s) { return s.t + "ms " + s.where + " " + (Math.round(s.v * 10000) / 10000) + ": " + s.who.slice(0, 3).join(" | ") }),
    }
  }
})()
`

/* ── driving the chat ─────────────────────────────────────────────────── */
const phone = (w) => w < 700

async function box(ed, w) {
  if (phone(w)) {
    const open = await ed.js(() => !!document.querySelector("[data-ask-sheet] textarea"))
    if (!open) {
      await ed.js(() => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? "").trim() === "Ask Storelib")?.click())
      await sleep(700)
    }
  }
  const handle = await ed.page.evaluateHandle(() => [...document.querySelectorAll("[data-ask-sheet] textarea, [data-ask-dock] textarea")].find((t) => t.getClientRects().length > 0) ?? null)
  const el = handle.asElement()
  if (!el) throw new Error("no Ask box on screen")
  return el
}

async function ask(ed, w, text, stream, o = {}) {
  await ed.js((s, d, f) => { window.PROBE_AGENT_STREAM = s; window.PROBE_AGENT_DECIDE_MS = d; window.PROBE_AGENT_FIRST_MS = f; window.probeAgentSent = [] }, stream, o.decideMs ?? 0, o.firstMs ?? 0)
  const el = await box(ed, w)
  await el.click()
  await ed.page.keyboard.type(text)
  if (o.before) await o.before()
  await ed.js((watch) => window.__r84Start(watch), o.watch ?? [])
  const sendButton = await ed.page.evaluateHandle(() => [...document.querySelectorAll("[data-ask-send]")].find((b) => b.getClientRects().length > 0) ?? null)
  if (sendButton.asElement()) await sendButton.asElement().click()
  else await ed.page.keyboard.press("Enter")
}

const lastExchange = (ed) =>
  ed.js(() => {
    const all = document.querySelectorAll("[data-ask-exchange]")
    const e = all[all.length - 1]
    if (!e) return null
    const text = (sel) => [...e.querySelectorAll(sel)].map((n) => (n.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean)
    return {
      state: e.getAttribute("data-ask-exchange"),
      count: all.length,
      run: e.querySelector("[data-run]")?.getAttribute("data-run") ?? null,
      steps: [...e.querySelectorAll("[data-run-step]")].map((s) => `${s.getAttribute("data-state")}: ${(s.querySelector(".run-label")?.textContent ?? "").trim()}`),
      reply: text("[data-ask-reply]").join(" "),
      error: text(".text-red-600, [data-ask-problem]").join(" "),
      noChange: !!e.querySelector("[data-ask-no-change]"),
      interrupted: !!e.querySelector("[data-ask-interrupted]"),
      changed: text("[data-run-changed]").join(" "),
      links: [...e.querySelectorAll("[data-run-section]")].map((b) => b.getAttribute("data-run-section")),
      buttons: [...e.querySelectorAll("button")].map((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean),
    }
  })

async function untilOver(ed, ms = 20_000) {
  const until = Date.now() + ms
  while (Date.now() < until) {
    const e = await lastExchange(ed)
    if (e && e.state !== "running") return e
    await sleep(100)
  }
  return lastExchange(ed)
}

const composer = (ed) =>
  ed.js(() => {
    const t = [...document.querySelectorAll("[data-ask-sheet] textarea, [data-ask-dock] textarea")].find((x) => x.getClientRects().length > 0)
    return t ? { value: t.value, focused: document.activeElement === t } : null
  })

const inView = (ed, id) =>
  ed.js((id) => {
    const b = document.getElementById(`wb-section-${id}`)
    const c = window.__r84Canvas()
    if (!b || !c) return null
    const r = b.getBoundingClientRect()
    const v = c.getBoundingClientRect()
    return Math.round((Math.max(0, Math.min(r.bottom, v.bottom) - Math.max(r.top, v.top)) / Math.max(1, Math.min(r.height, v.height))) * 100)
  }, id)

const clearOfCard = (ed, id) =>
  ed.js((id) => {
    const b = document.getElementById(`wb-section-${id}`)
    const c = window.__r84Canvas()
    const card = document.querySelector('[data-ask-dock][data-state="open"] [data-ask-card]')
    if (!b || !c) return null
    const r = b.getBoundingClientRect()
    const v = c.getBoundingClientRect()
    const k = card ? card.getBoundingClientRect() : null
    const bottom = k && k.height > 0 && k.top < v.bottom ? Math.min(v.bottom, k.top) : v.bottom
    return { px: Math.round(Math.max(0, Math.min(r.bottom, bottom) - Math.max(r.top, v.top))), top: Math.round(r.top - v.top), card: k ? Math.round(k.top) : null }
  }, id)

const scrollCanvasTo = (ed, id) =>
  ed.js((id) => {
    const c = window.__r84Canvas()
    const b = id ? document.getElementById(`wb-section-${id}`) : null
    if (!c) return
    c.scrollTop = b ? c.scrollTop + b.getBoundingClientRect().top - c.getBoundingClientRect().top - 40 : 0
  }, id)

const arrivedAfter = (m, sentType, key, sentList) => {
  const at = sentList.filter((s) => s.type === sentType)[0]?.t
  return at && m.seen[key] ? Math.round(m.seen[key] - at) : null
}

const shot = async (ed, name) => {
  if (SHOTS) await ed.page.screenshot({ path: join(SHOTS, `${name}.png`) })
}

/* A run as the agent route streams it. */
const opening = (n) => [
  { type: "conversation", id: CONVERSATION, title: "Hero wording" },
  { type: "recorded", messageId: `0000000${n}-0000-4000-8000-000000000000` },
  { type: "account", own: null },
  { type: "progress", phase: "reading", label: "Reading the page" },
]
const editRun = (n, id, name, stamp) => [
  ...opening(n),
  { type: "progress", phase: "planning", label: "Planning" },
  { type: "subject", text: `Editing ${name}` },
  { type: "step", id: `s${n}a`, label: `Reading the ${name} section`, state: "running", sections: [id] },
  { type: "step", id: `s${n}a`, label: `Reading the ${name} section`, state: "done", sections: [id] },
  { type: "progress", phase: "writing", label: `Writing ${name}` },
  { type: "step", id: `s${n}b`, label: `Editing the ${name} section`, state: "running", sections: [id] },
  { type: "op", op: { kind: "update_section", id, settings: { heading: stamp } }, label: `Edited ${name}` },
  { type: "step", id: `s${n}b`, label: `Editing the ${name} section`, state: "done", sections: [id] },
  { type: "progress", phase: "checking", label: "Checking contrast" },
  { type: "progress", phase: "done", label: "Done", detail: "The heading is shorter now.", sections: [name], changed: [{ id, name }] },
  { type: "message", text: `${name}: heading.\nThe heading is shorter now.` },
]

/* ── Ask AI ───────────────────────────────────────────────────────────── */
async function askScenarios(w) {
  const chat = `window.PROBE_CHAT={conversation:null,earlier:false,history:"ready",pictures:"ready",messages:[]};try{window.PROBE_CHAT=JSON.parse(sessionStorage.getItem("probe-chat")||"null")||window.PROBE_CHAT}catch(e){}`
  const ed = await openEditor({ kind: "native", bundle, css, globals: `${STORELIB_GLOBALS}${chat}`, init: WATCH, width: w, height: phone(w) ? 844 : 900, touch: phone(w), settle: 4000 })
  const out = (report[`ask-${w}`] = {})
  const tag = `ask-${w}`
  try {
    console.log(`\nASK AI at ${w}`)

    /* 1. An edit to the section on screen, with a router and a route as slow as real ones. */
    await scrollCanvasTo(ed, null)
    const heroHeight = () => ed.js(() => Math.round(document.getElementById("wb-section-hero_centered-1")?.getBoundingClientRect().height ?? 0))
    const tall1 = await heroHeight()
    await ask(ed, w, "Shorten the hero heading", { lines: editRun(1, "hero_centered-1", "Centered Hero", "R84 short hero"), gapMs: 160 }, { decideMs: 600, firstMs: 1200, watch: ["R84 short hero"] })
    await sleep(250)
    const c1 = await composer(ed)
    await sleep(500)
    await shot(ed, `${tag}-1-sent`)
    const waiting = await lastExchange(ed)
    const e1 = await untilOver(ed)
    await sleep(900)
    const m1 = await ed.js(() => window.__r84Stop())
    const sent1 = await ed.js(() => window.probeAgentSent)
    out.edit = { first: m1.first, composer: c1, waiting: waiting?.steps, removed: m1.removed, canvas: m1.canvas, shift: m1.shift, arrived: arrivedAfter(m1, "op", "R84 short hero", sent1), threadGap: m1.threadGapAtEnd, end: e1 }
    expect(m1.first.paint > 0 && m1.first.paint <= 100, "the message is in the thread within 100 ms of Send", m1.first)
    expect(m1.first.step > 0 && m1.first.step <= 100, "a first step is listed within 100 ms of Send, before the server has said anything", m1.first.step)
    expect(!!c1 && c1.value === "" && c1.focused, "the box is empty and still has the caret", c1)
    expect(m1.removed === 0, "an edit to one section redraws no other section", m1.removed)
    expect(m1.canvas.path === 0, "an edit to the section on screen does not scroll the canvas", m1.canvas)
    if (m1.shiftLog.length) note("what moved", m1.shiftLog)
    /*
      THE EDIT'S OWN EFFECT IS NOT A FAULT. At 390 the old heading is two lines and the new one is one, so the section is
      a line shorter and what is under the heading moves up by that line. That is the change asked for. What is held to
      the budget is everything else: a shift when the section kept its height, or one larger than the section's change
      in height accounts for (the share of the screen that moved, by the share of the screen it moved by).
    */
    const grew = Math.abs((await heroHeight()) - tall1)
    const own = grew ? (grew / (phone(w) ? 844 : 900)) * 1.0 : 0
    out.edit.heroHeightChange = grew
    expect(m1.shift.canvas <= 0.02 + own, grew ? `no layout shift in the canvas beyond the edit's own (the section is ${grew} px shorter or taller)` : "no layout shift in the canvas", m1.shift)
    expect(out.edit.arrived !== null && out.edit.arrived <= 250, "the change is on the canvas within 250 ms of leaving the server", out.edit.arrived)
    expect(e1?.state === "done" && e1.run === "done", "it ends as done", { state: e1?.state, run: e1?.run })
    expect((e1?.links ?? []).includes("hero_centered-1"), "the summary links the changed section by its id", { changed: e1?.changed, links: e1?.links })
    expect(m1.threadGap === null || m1.threadGapAtEnd <= 24, "the thread is at its end when the run is over", m1.threadGapAtEnd)
    await shot(ed, `${tag}-2-edit-done`)

    /* 2. An edit to a section off screen: the reader is at the FAQ, the hero changes. */
    await scrollCanvasTo(ed, "faq_accordion-5")
    await sleep(400)
    await ask(ed, w, "Now make it say more", { lines: editRun(2, "hero_centered-1", "Centered Hero", "R84 longer hero"), gapMs: 140 }, { watch: ["R84 longer hero"] })
    const e2 = await untilOver(ed)
    await sleep(1600)
    const m2 = await ed.js(() => window.__r84Stop())
    const seen2 = await inView(ed, "hero_centered-1")
    const clear2 = await clearOfCard(ed, "hero_centered-1")
    const bodies = await ed.js(() => window.probeAgentBodies ?? [])
    out.offscreen = { canvas: m2.canvas, removed: m2.removed, heroInView: seen2, shift: m2.shift, end: e2?.state }
    expect(m2.canvas.moves <= 1, "the canvas moves at most once for a change off screen", m2.canvas)
    expect((seen2 ?? 0) >= 50, "the changed section is in view when the run is over", seen2)
    out.offscreen.clearOfCard = clear2
    if (!phone(w)) expect((clear2?.px ?? 0) >= 120, "and clear of the Ask card: at least 120 px of it shows above the card", clear2)
    expect(m2.removed === 0, "nothing else is redrawn", m2.removed)
    const follow = bodies[bodies.length - 1] ?? {}
    out.followUp = { conversationId: follow.conversationId ?? null, carries: JSON.stringify(follow.sections ?? []).includes("R84 short hero") }
    expect(follow.conversationId === CONVERSATION, "a follow up continues the same conversation", follow.conversationId)
    expect(out.followUp.carries, "and is sent the page as the last run left it")

    /* 3. A new section, placed under the hero. */
    await scrollCanvasTo(ed, null)
    await sleep(300)
    const before3 = await ed.js(() => [...document.querySelectorAll("#wb-preview-root [data-section-box]")].map((b) => b.id))
    const created = [
      ...opening(3),
      { type: "progress", phase: "planning", label: "Planning" },
      { type: "subject", text: "New section: Testimonials" },
      { type: "progress", phase: "writing", label: "Writing Testimonials" },
      { type: "step", id: "s3a", label: "Adding a Testimonials section", state: "running" },
      { type: "op", op: { kind: "add_section", id: "r84-new", sectionType: "proof_testimonials", index: 2 }, label: "Added Testimonials" },
      { type: "op", op: { kind: "update_section", id: "r84-new", settings: { heading: "R84 new section" } }, label: "Edited Testimonials" },
      { type: "step", id: "s3a", label: "Adding a Testimonials section", state: "done", sections: ["r84-new"] },
      { type: "op", op: { kind: "update_section", id: "features_grid-2", settings: { heading: "R84 features too" } }, label: "Edited Feature Grid" },
      { type: "progress", phase: "done", label: "Done", detail: "Three reviews under the hero.", sections: ["Testimonials", "Feature Grid"], changed: [{ id: "r84-new", name: "Testimonials" }, { id: "features_grid-2", name: "Feature Grid" }] },
      { type: "message", text: "Added Testimonials after Centered Hero. Feature Grid: heading.\nThree reviews under the hero." },
    ]
    await ask(ed, w, "Add testimonials under the hero", { lines: created, gapMs: 160 }, { watch: ["wb-section-r84-new", "R84 new section"] })
    const e3 = await untilOver(ed)
    await sleep(1600)
    const m3 = await ed.js(() => window.__r84Stop())
    const sent3 = await ed.js(() => window.probeAgentSent)
    const after3 = await ed.js(() => [...document.querySelectorAll("#wb-preview-root [data-section-box]")].map((b) => b.id))
    const view3 = await inView(ed, "r84-new")
    out.create = { arrived: arrivedAfter(m3, "op", "wb-section-r84-new", sent3), removed: m3.removed, fresh: m3.fresh, canvas: m3.canvas, shift: m3.shift, inView: view3, at: after3.indexOf("wb-section-r84-new"), end: e3 }
    expect(after3.includes("wb-section-r84-new") && after3.length === before3.length + 1, "the new section is in the canvas without a reload", { before: before3.length, after: after3.length })
    expect(after3.indexOf("wb-section-r84-new") === before3.indexOf("wb-section-hero_centered-1") + 1, "it is placed where it was asked for, under the hero", after3.indexOf("wb-section-r84-new"))
    expect(out.create.arrived !== null && out.create.arrived <= 300, "it is drawn within 300 ms of leaving the server", out.create.arrived)
    expect(m3.removed === 0 && m3.fresh === 1, "placing it redraws no other section", { removed: m3.removed, fresh: m3.fresh })
    expect((view3 ?? 0) >= 50, "the new section is in view when the run is over", view3)
    expect(m3.canvas.moves <= 1, "the canvas moves at most once to show it", m3.canvas)
    expect((e3?.links ?? []).includes("r84-new"), "the summary links the new section", { changed: e3?.changed, links: e3?.links })
    await shot(ed, `${tag}-3-create-done`)

    /* The draft that is saved holds it, so Publish does. */
    let saved = false
    for (let i = 0; i < 40 && !saved; i++) {
      saved = await ed.js(() => (window.probeSaves ?? []).some((s) => JSON.stringify(s.body).includes("r84-new")))
      if (!saved && i === 24) await ed.js(() => [...document.querySelectorAll("button")].find((x) => (x.textContent ?? "").trim() === "Save" && !x.disabled)?.click())
      if (!saved) await sleep(250)
    }
    out.create.saved = saved
    expect(saved, "the saved draft holds the new section, so Publish sees it")

    /* 4. Undo: one press takes the whole run back, and only that run. */
    await ed.js(() => document.querySelector('button[aria-label="Undo"]')?.click())
    await sleep(700)
    const undone = await ed.js(() => {
      const root = document.getElementById("wb-preview-root")
      return { gone: !document.getElementById("wb-section-r84-new"), features: !root.textContent.includes("R84 features too"), earlier: root.textContent.includes("R84 longer hero"), boxes: root.querySelectorAll("[data-section-box]").length }
    })
    out.undo = undone
    expect(undone.gone && undone.features, "one Undo takes back the new section and the edit made with it", undone)
    expect(undone.earlier, "and leaves the run before it alone", undone.earlier)

    /* 5. A run that changes nothing. */
    const nothing = [
      ...opening(5),
      { type: "progress", phase: "planning", label: "Planning" },
      { type: "step", id: "s5a", label: "Reading the Centered Hero section", state: "running", sections: ["hero_centered-1"] },
      { type: "step", id: "s5a", label: "Reading the Centered Hero section", state: "done", sections: ["hero_centered-1"] },
      { type: "outcome", outcome: "no_change" },
      { type: "error", message: "Nothing was changed. Storelib AI described a change but did not make it. Send it again, or say exactly what to change." },
    ]
    await ask(ed, w, "Make it pop", { lines: nothing, gapMs: 150 })
    const e5 = await untilOver(ed)
    await sleep(700)
    const m5 = await ed.js(() => window.__r84Stop())
    out.noChange = { end: e5, removed: m5.removed, canvas: m5.canvas }
    expect(e5?.run === "no_change", "a run that changed nothing ends as no change, not as a failure", { state: e5?.state, run: e5?.run, steps: e5?.steps })
    expect(!(e5?.steps ?? []).some((s) => s.startsWith("failed")), "no step is marked as having failed", e5?.steps)
    expect((e5?.buttons ?? []).some((b) => /try again/i.test(b)), "it can be sent again", e5?.buttons)
    await shot(ed, `${tag}-5-no-change`)

    /* 6. A failure part way: what landed stays, and it can be tried again. */
    const failing = [
      ...opening(6),
      { type: "progress", phase: "writing", label: "Writing Feature Grid" },
      { type: "step", id: "s6a", label: "Editing the Feature Grid section", state: "running", sections: ["features_grid-2"] },
      { type: "op", op: { kind: "update_section", id: "features_grid-2", settings: { heading: "R84 kept after failure" } }, label: "Edited Feature Grid" },
      { type: "error", message: "The AI service is busy right now. Try again in a moment." },
    ]
    await ask(ed, w, "Rewrite the features", { lines: failing, gapMs: 150 })
    const e6 = await untilOver(ed)
    await sleep(700)
    await ed.js(() => window.__r84Stop())
    const kept6 = await ed.js(() => document.getElementById("wb-preview-root").textContent.includes("R84 kept after failure"))
    out.failure = { end: e6, kept: kept6 }
    expect(e6?.state === "failed" && /busy/i.test(e6.error ?? ""), "a failure says what went wrong", { state: e6?.state, error: e6?.error })
    expect((e6?.buttons ?? []).some((b) => /try again/i.test(b)), "and offers Try again", e6?.buttons)
    expect(kept6, "what it changed before failing is still on the canvas")
    await shot(ed, `${tag}-6-failed`)

    /* 7. Refused before it starts (too many at once). */
    await ask(ed, w, "And the footer", { lines: [], gapMs: 0, status: 429, error: "That is a lot of requests at once. Try again in a minute." })
    const e7 = await untilOver(ed)
    await sleep(500)
    await ed.js(() => window.__r84Stop())
    out.refused = { end: e7 }
    expect(e7?.state === "failed" && /minute/i.test(e7.error ?? ""), "a refusal is said in the route's own words", { state: e7?.state, error: e7?.error })

    /* 8. Stop: the run ends at once, what it made is kept, the box is ready. */
    const long = [
      ...opening(8),
      { type: "progress", phase: "writing", label: "Writing Rich Text" },
      { type: "step", id: "s8a", label: "Editing the Rich Text section", state: "running", sections: ["text_rich-4"] },
      { type: "op", op: { kind: "update_section", id: "text_rich-4", settings: { heading: "R84 kept after stop" } }, label: "Edited Rich Text" },
      { type: "step", id: "s8a", label: "Editing the Rich Text section", state: "done", sections: ["text_rich-4"] },
      ...Array.from({ length: 30 }, (_, k) => ({ type: "working", tool: "update_section", chars: k * 40, __gap: 300 })),
      { type: "message", text: "Done." },
    ]
    await ask(ed, w, "Rewrite everything", { lines: long, gapMs: 150 }, { watch: ["R84 kept after stop"] })
    for (let i = 0; i < 60; i++) {
      if (await ed.js(() => document.getElementById("wb-preview-root").textContent.includes("R84 kept after stop"))) break
      await sleep(100)
    }
    await sleep(300)
    await shot(ed, `${tag}-8-running`)
    const stopAt = Date.now()
    const stopped = await ed.js(() => { const b = [...document.querySelectorAll("[data-ask-stop]")].find((x) => x.getClientRects().length > 0); b?.click(); return !!b })
    const e8 = await untilOver(ed, 5000)
    const stopMs = Date.now() - stopAt
    await sleep(600)
    await ed.js(() => window.__r84Stop())
    const kept8 = await ed.js(() => document.getElementById("wb-preview-root").textContent.includes("R84 kept after stop"))
    const c8 = await composer(ed)
    out.stop = { button: stopped, ms: stopMs, end: e8, kept: kept8, composer: c8 }
    expect(stopped, "there is a Stop while it runs")
    expect(e8?.state === "stopped" && stopMs < 1500, "Stop ends the run at once, as stopped", { state: e8?.state, run: e8?.run, ms: stopMs })
    expect(kept8, "what it made before Stop is kept")
    expect(!(e8?.steps ?? []).some((s) => s.startsWith("working")), "no step is left working", e8?.steps)
    await shot(ed, `${tag}-8-stopped`)

    /* 9. A reload part way through a run. */
    const slow = [...opening(9), { type: "progress", phase: "writing", label: "Writing Simple CTA" }, { type: "step", id: "s9a", label: "Editing the Simple CTA section", state: "running", sections: ["cta_simple-7"] }, ...Array.from({ length: 40 }, () => ({ type: "working", tool: "update_section", __gap: 300 }))]
    await ask(ed, w, "Rewrite the call to action", { lines: slow, gapMs: 150 })
    await sleep(1500)
    const midway = await lastExchange(ed)
    await ed.js((c) => {
      const at = new Date().toISOString()
      sessionStorage.setItem("probe-chat", JSON.stringify({ conversation: { id: c, title: "Hero wording" }, earlier: false, history: "ready", pictures: "ready", messages: [
        { id: "00000001-0000-4000-8000-000000000000", role: "user", content: "Shorten the hero heading", ops: [], error: null, createdAt: at },
        { id: "00000001-0000-4000-8000-0000000000aa", role: "assistant", content: "Centered Hero: heading.\nThe heading is shorter now.", ops: [{ kind: "update_section", id: "hero_centered-1", settings: { heading: "R84 short hero" } }], error: null, createdAt: at,
          run: { v: 1, status: "done", steps: [{ label: "Reading the page", state: "done" }, { label: "Planning", state: "done" }, { label: "Writing Centered Hero", state: "done", lines: ["Reading the Centered Hero section", "Editing the Centered Hero section"] }, { label: "Checking contrast", state: "done" }], summary: { text: "The heading is shorter now.", sections: ["Centered Hero"], changed: [{ id: "hero_centered-1", name: "Centered Hero" }] } } },
        { id: "00000009-0000-4000-8000-000000000000", role: "user", content: "Rewrite the call to action", ops: [], error: null, createdAt: at },
      ] }))
    }, CONVERSATION)
    await ed.page.reload({ waitUntil: "domcontentloaded" })
    await ed.page.waitForFunction(() => document.querySelectorAll("#wb-preview-root [data-section-box]").length >= 7, { timeout: 120_000, polling: 200 })
    await sleep(2500)
    await box(ed, w)
    await sleep(1500)
    if (!phone(w)) await ed.js(() => { const t = document.querySelector("[data-ask-dock] textarea"); t?.focus(); t?.click() })
    await sleep(800)
    const readBack = () => ed.js(() => [...document.querySelectorAll("[data-ask-exchange]")].map((e) => ({
      state: e.getAttribute("data-ask-exchange"),
      prompt: (e.querySelector("[data-ask-prompt]")?.textContent ?? "").trim(),
      steps: e.querySelectorAll("[data-run-step]").length,
      links: [...e.querySelectorAll("[data-ask-count] button")].length,
      interrupted: e.querySelector("[data-ask-interrupted]")?.getAttribute("data-ask-interrupted") ?? null,
      words: (e.querySelector("[data-ask-interrupted]")?.textContent ?? "").replace(/\s+/g, " ").trim(),
      buttons: [...e.querySelectorAll("button")].map((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean),
    })))
    const back = await readBack()
    await shot(ed, `${tag}-9-after-reload`)
    /* Asked a moment ago, so the chat looks for the answer twice more (3 s, then 7 s) before it says the run was cut short. */
    await sleep(15_000)
    const later = await readBack()
    out.reload = { midway: midway?.steps, back, later }
    const cut = later[later.length - 1]
    expect(back.length === 2, "after a reload the thread is read back", back.map((b) => b.prompt))
    expect((back[0]?.steps ?? 0) >= 3, "a finished run still has its steps after a reload", back[0]?.steps)
    expect(!!back[back.length - 1]?.interrupted, "the run the reload cut short is not left as silence", back[back.length - 1])
    expect(cut?.interrupted === "cut", "and, the answer not having come, says it did not finish", cut)
    expect((cut?.buttons ?? []).some((b) => /try again/i.test(b)), "and can be sent again", cut?.buttons)
    await shot(ed, `${tag}-9-cut-short`)

    expect(ed.errors.length === 0, "nothing thrown", ed.errors)
  } finally {
    await ed.close()
  }
}

/* ── a site build ─────────────────────────────────────────────────────── */
function jobEvents() {
  const home = (...types) => ({ home: ["header#0", ...types, "footer#8"] })
  let seq = 0
  const e = (at, o) => ({ seq: ++seq, __at: at, ...o })
  return [
    e(200, { kind: "phase", phase: "brief", label: "Reading your description" }),
    e(900, { kind: "phase", phase: "plan", label: "Planning pages" }),
    e(1500, { kind: "tool", tool: "report_progress", summary: "report_progress", ok: true, ms: 12 }),
    e(1900, { kind: "phase", phase: "build", label: "Building your website" }),
    e(2300, { kind: "tokens", changed: ["primary_color", "heading_font"] }),
    e(3000, { kind: "file", path: "sections/ai_hero.storelib", action: "created", bytes: 2100 }),
    e(3100, { kind: "page", page: "home", title: "Home", action: "updated", sections: 1, __pages: home("hero_centered#1") }),
    e(4700, { kind: "file", path: "sections/ai_features.storelib", action: "created", bytes: 1800 }),
    e(4800, { kind: "page", page: "home", title: "Home", action: "updated", sections: 2, __pages: home("hero_centered#1", "features_grid#2") }),
    e(6400, { kind: "file", path: "sections/ai_faq.storelib", action: "created", bytes: 1500 }),
    e(6500, { kind: "page", page: "home", title: "Home", action: "updated", sections: 3, __pages: home("hero_centered#1", "features_grid#2", "faq_accordion#5") }),
    e(8000, { kind: "page", page: "about", title: "About", action: "created", sections: 2, __pages: { about: ["header#0", "text_rich#4", "cta_simple#7", "footer#8"] } }),
    e(9300, { kind: "phase", phase: "verify", label: "Checking for errors" }),
    e(9900, { kind: "validation", errors: 0, warnings: 0 }),
    e(10500, { kind: "phase", phase: "finish", label: "Finishing up" }),
    e(11000, { kind: "finished", status: "complete" }),
  ]
}

async function buildScenario(w) {
  const globals = `window.PROBE_PAGES={home:["header#0","footer#8"]};window.PROBE_PAGE_DELAY_MS=0;window.PROBE_JOB=${JSON.stringify({ id: JOB_ID, engine: "agent", events: jobEvents(), end: { status: "complete", summary: "A home page with a hero, three reasons to buy and an FAQ, and an About page.", notes: [] } })};try{sessionStorage.setItem("storelib:start-ai-job:probe-install","${JOB_ID}")}catch(e){}`
  const ed = await openEditor({ kind: "native", wait: false, bundle, css, globals, init: `${WATCH};window.__r84Start(["wb-section-hero_centered-1","wb-section-features_grid-2","wb-section-faq_accordion-5"])`, width: w, height: phone(w) ? 844 : 900, touch: phone(w), settle: 0 })
  const out = (report[`build-${w}`] = {})
  const tag = `build-${w}`
  try {
    console.log(`\nA SITE BUILD at ${w}`)
    await sleep(1200)
    await shot(ed, `${tag}-1-opening`)
    let ended = null
    const shots = { 4200: "2-first-section", 7400: "3-three-sections", 9000: "4-second-page" }
    const t0 = Date.now()
    /* Sections taken off the canvas while the home page fills in. Read before the agent goes on to the About page: following it there swaps the page, which is not a redraw. */
    let removedOnHome = null
    for (let i = 0; i < 200 && !ended; i++) {
      await sleep(200)
      if (removedOnHome === null && Date.now() - t0 > 6600) removedOnHome = await ed.js(() => window.__r84.removed)
      for (const [at, name] of Object.entries(shots)) {
        if (Date.now() - t0 > Number(at)) { await shot(ed, `${tag}-${name}`); delete shots[at] }
      }
      ended = await ed.js(() => { const c = document.querySelector("[data-agent-generation]"); const s = c?.getAttribute("data-agent-generation"); return s && !["waiting", "working", "queued", "running"].includes(s) ? s : null })
    }
    await sleep(2500)
    const m = await ed.js(() => window.__r84Stop())
    const job = await ed.js(() => ({ t0: window.PROBE_JOB.t0, asks: window.PROBE_JOB.asks }))
    const end = await ed.js(() => {
      const c = document.querySelector("[data-agent-generation]")
      return {
        state: c?.getAttribute("data-agent-generation") ?? null,
        title: (c?.querySelector("[data-agent-title]")?.textContent ?? "").trim(),
        line: (c?.querySelector("[data-agent-line]")?.textContent ?? "").trim(),
        buttons: [...(c?.querySelectorAll("button") ?? [])].map((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean),
        steps: [...(c?.querySelectorAll("[data-run-step]") ?? [])].map((s) => `${s.getAttribute("data-state")}: ${(s.querySelector(".run-label")?.textContent ?? "").trim()}`),
        boxes: [...document.querySelectorAll("#wb-preview-root [data-section-box]")].map((b) => b.id),
        page: [...document.querySelectorAll("button")].map((b) => (b.textContent ?? "").trim()).find((t) => / page$/.test(t)) ?? null,
        building: !!document.querySelector("[data-building-canvas]"),
      }
    })
    const first = await ed.js(() => window.__r84.first)
    const due = { "wb-section-hero_centered-1": 3100, "wb-section-features_grid-2": 4800, "wb-section-faq_accordion-5": 6500 }
    const lag = Object.fromEntries(Object.entries(due).map(([k, at]) => [k.replace("wb-section-", ""), m.seen[k] ? Math.round(m.seen[k] - job.t0 - at) : null]))
    out.first = first
    out.lag = lag
    out.removed = { whileHomeFilled: removedOnHome, wholeBuild: m.removed }
    out.canvas = m.canvas
    out.shift = m.shift
    out.shiftLog = m.shiftLog
    out.pages = m.pages
    note("what the canvas held, and when", m.pages)
    note("what moved in the canvas, and when", m.shiftLog)
    out.card = m.card
    out.end = end
    out.polls = job.asks
    note("first signs after the editor's script ran, ms", first)
    note("what the card said, and how many sections the canvas had then", m.card.map((c) => `${c.t}ms [${c.boxes}] ${c.say}`).slice(0, 24))
    expect((first.building ?? first.card ?? 9e9) - (first.app ?? 0) <= 100, "the build is the first thing the editor draws, within 100 ms of its first frame", first)
    expect(Object.values(lag).every((v) => v !== null && v <= 2500), "each section is on the canvas within 2.5 s of the agent placing it", lag)
    expect(removedOnHome !== null && removedOnHome <= 1, "sections already on the canvas are not redrawn as more arrive", out.removed)
    expect(m.shift.canvas <= 0.25, "sections arriving shift the canvas little", m.shift)
    expect(end.state === "complete", "the card ends as complete", end.state)
    expect(/home/i.test(end.page ?? ""), "the build ends on the home page", end.page)
    expect(end.boxes.length >= 4, "with the home page's sections on the canvas", end.boxes)
    expect(end.buttons.some((b) => /ask for a change/i.test(b)) && end.buttons.some((b) => /publish/i.test(b)) && end.buttons.some((b) => /edit website/i.test(b)), "and says what to do next: ask for a change, publish, edit", end.buttons)
    expect(ed.errors.length === 0, "nothing thrown", ed.errors)
    await shot(ed, `${tag}-5-ended`)
  } finally {
    await ed.close()
  }
}

for (const w of WIDTHS) {
  for (const [name, run] of [["ask", askScenarios], ["build", buildScenario]]) {
    if (ONLY && !ONLY.test(name)) continue
    try {
      await run(w)
    } catch (e) {
      console.log(`  FAIL  ${name} at ${w} did not run to its end: ${String(e?.stack ?? e).slice(0, 500)}`)
      broken++
    }
  }
}
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify(report, null, 2))
console.log(broken ? `\n${broken} not as it should be` : "\neverything as it should be")
process.exit(broken && BUDGET ? 1 : 0)
