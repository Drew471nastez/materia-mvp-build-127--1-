/**
 * ===========================================================================
 *  ASK AI STORELIB ACTS: A REQUEST FOR A CHANGE CHANGES THE DRAFT, OR SAYS
 *  WHY NOT (round 83)
 * ===========================================================================
 * The owner: "Make sure Ask AI Storelib works when I edit a section, works
 * when I create a new section, and make sure it actually changes stuff. I
 * told it 'make this section better' and it did nothing."
 *
 * No model is called. The real loop (lib/website-builder/agent/loop.ts
 * themeAgent, what POST /api/website-builder/themes/[id]/agent runs) and the
 * real section writer (write-section.ts, what POST .../sections/code runs)
 * are driven with scripted models:
 *
 *   (a) one that answers in words and calls no tool
 *   (b) one whose edit does not match the file
 *   (c) one that makes a valid edit
 *   (d) one that creates a section
 *
 * For (a) and (b) the loop as it was (mustAct absent, which is the old path
 * exactly) is shown reporting a success with nothing changed; then the loop
 * the route now runs is shown sending the model back once and, when that
 * changes nothing either, ending as a failure that says so.
 *
 * Run with:  npx tsx tests/ask-ai-acts-r83.test.ts   (or npm run test:push)
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { themeAgent, type ThemeAgentEvent, type ThemeAgentInput, type ThemeAgentResult } from "@/lib/website-builder/agent/loop"
import { applyOp, buildSection, type ThemeOp, type ThemeState } from "@/lib/website-builder/agent/operations"
import { classifyIntent } from "@/lib/website-builder/agent/intent"
import { actNote, asksForChange, claimsWork, describeDiff, diffDraft, isVagueAsk, nothingChanged } from "@/lib/website-builder/agent/act"
import { describeSelectedCode, resolveSelectedSection } from "@/lib/website-builder/agent/selected-section"
import { checkSectionSource } from "@/lib/website-builder/agent/compile-feedback"
import { writeSection } from "@/lib/website-builder/agent/write-section"
import { ADDABLE_SECTIONS } from "@/lib/website-builder/section-schemas"
import { DEFAULT_THEME_SOURCES } from "@/themes/default/sources.generated"
import type { AgentProvider, ProviderRequest, ProviderTurn, ToolCall } from "@/lib/sites/agent/types"
import { GOOD, OWN_PATH, OWN_SOURCE, OWN_TYPE } from "./_ai-quality-v-runs"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail ? `\n        ${detail}` : ""}`)
  }
}
const section = (t: string) => console.log(`\n${t}`)
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8")

/* ── a scripted model ────────────────────────────────────────────────── */

type Scripted = { text?: string; calls?: Array<[string, Record<string, unknown>]>; stop?: ProviderTurn["stop"] }
function scripted(script: Scripted[], sent: ProviderRequest[] = []): AgentProvider {
  let n = 0
  return {
    id: "scripted",
    async complete(request): Promise<ProviderTurn> {
      sent.push(JSON.parse(JSON.stringify({ ...request, signal: undefined })) as ProviderRequest)
      const step = script[n++] ?? { text: "Done." }
      const toolCalls: ToolCall[] = (step.calls ?? []).map(([name, args], i) => ({ id: `c${n}_${i}`, name, argumentsJson: JSON.stringify(args) }))
      return { text: step.text ?? "", toolCalls, raw: [], usage: { inputTokens: 10, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 5 }, stop: step.stop ?? (toolCalls.length ? "tool_calls" : "done") }
    },
  }
}
async function run(input: ThemeAgentInput): Promise<{ result: ThemeAgentResult; events: ThemeAgentEvent[] }> {
  const events: ThemeAgentEvent[] = []
  const loop = themeAgent(input)
  for (;;) {
    const next = await loop.next()
    if (next.done === true) return { result: next.value, events }
    events.push(next.value as ThemeAgentEvent)
  }
}
const userTurns = (r: ProviderRequest) => r.turns.filter((t) => t.role === "user").map((t) => String((t as { content?: unknown }).content ?? ""))
const lastUser = (r: ProviderRequest) => userTurns(r).slice(-1)[0] ?? ""
const s = (id: string, type: string) => buildSection(id, type)!
const applyAll = (state: ThemeState, ops: ThemeOp[]) => ops.reduce((st, op) => applyOp(st, op), state)

/* The files a run may read and write: the creator's own, Storelib's shipped ones behind them. Every write is recorded. */
function codeStub(files: Record<string, string>) {
  const writes: { type: string; source: string; create?: boolean }[] = []
  const code: NonNullable<ThemeAgentInput["code"]> = {
    read: (type) => files[`sections/${type}.storelib`] ?? DEFAULT_THEME_SOURCES[`sections/${type}.storelib`] ?? null,
    origin: (type) => (`sections/${type}.storelib` in files ? "own" : DEFAULT_THEME_SOURCES[`sections/${type}.storelib`] ? "builtin" : "product"),
    async write(type, source, opts) {
      writes.push({ type, source, create: opts?.create })
      files[`sections/${type}.storelib`] = source
      return { ok: true as const }
    },
  }
  return { code, writes }
}

/* The page: Storelib's hero (a built in section), the creator's own FAQ file, a footer. */
const HERO_HEADING: string = "Welcome to the bakery"
const page = (): ThemeState => ({
  sections: [s("header-1", "header"), { ...s("hero-1", "hero_centered"), name: "Hero", settings: { heading: HERO_HEADING } }, { ...s("faq-1", "faq_accordion"), type: OWN_TYPE, name: "My FAQ" }, s("footer-1", "footer")],
  settings: {},
})
const intentFor = (prompt: string, selected = true) => classifyIntent(prompt, { selected, bodySections: 2 })
const base = (prompt: string, over: Partial<ThemeAgentInput> = {}): ThemeAgentInput => ({
  provider: scripted([]),
  model: "m",
  prompt,
  state: page(),
  page: "home",
  addable: [...ADDABLE_SECTIONS],
  intent: intentFor(prompt, !!over.selectedSectionId),
  newId: (type) => `${type}-new`,
  ...over,
})

async function main() {
  // ═══════════════════════════════════════════════════════════════════════
  section("(a) The model answers in words and calls no tool")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const CLAIM = "I tightened the heading and gave the section more room, so it reads cleaner now."
    /* AS IT WAS: mustAct absent is the loop before this round, line for line. */
    const oldSent: ProviderRequest[] = []
    const old = await run(base("make this section better", { provider: scripted([{ text: CLAIM }], oldSent), selectedSectionId: "hero-1", lockToSelection: true }))
    check("BEFORE: the run is a success", old.result.status === "succeeded", old.result.status)
    check("BEFORE: its reply is the model's claim", old.result.message === CLAIM)
    check("BEFORE: and nothing on the draft changed", old.result.ops.length === 0 && !old.result.wroteCode && JSON.stringify(applyAll(page(), old.result.ops)) === JSON.stringify(page()))
    check("BEFORE: one model call, no second try", oldSent.length === 1, `${oldSent.length}`)

    /* NOW: the same model, on the loop the route runs. */
    const sent: ProviderRequest[] = []
    const now = await run(base("make this section better", { provider: scripted([{ text: CLAIM }, { text: "The section is improved." }], sent), selectedSectionId: "hero-1", lockToSelection: true, mustAct: "auto" }))
    check("AFTER: the model is asked a second time", sent.length === 2, `${sent.length}`)
    const push = sent[1] ? lastUser(sent[1]) : ""
    check("the push says nothing has changed", /^NOTHING HAS CHANGED\./.test(push), push.slice(0, 200))
    check("quotes what the model said it did", push.includes(CLAIM))
    check("names the selected section to act on", /Act on .*\[hero-1\]/.test(push), push)
    check("and tells it to use the edit tools", /update_section/.test(push) && /edit tools/.test(push))
    check("an open ended request: it is told to choose and not to ask", /choose the improvements yourself/.test(push))
    check("still nothing: the run is a failure, never a success", now.result.status === "failed" && now.result.noChange === true, now.result.status)
    check("the creator is told nothing was changed", /^Nothing was changed\./.test(now.result.error ?? ""), now.result.error ?? "")
    check("in at most two sentences", (now.result.error ?? "").split(/(?<=[.!?])\s/).length <= 3, now.result.error ?? "")
    check("the model's claim is not passed on as the reply", !(now.result.error ?? "").includes("improved") && now.result.message === "")
    check("no headline, no line of changes, no Done", !now.result.headline && !now.result.changed && !/\bDone\b/.test(`${now.result.error}${now.result.message}`))
    check("no `done` progress event was sent", !now.events.some((e) => e.type === "progress" && (e as { phase?: string }).phase === "done"))
    check("the push is said on the stream as a thinking line (an existing event shape)", now.events.some((e) => e.type === "thinking" && /Nothing has changed yet/.test((e as { text: string }).text)))

    /* And the usual ending: pushed once, the model acts. */
    const acted: ProviderRequest[] = []
    const fixed = await run(
      base("make this section better", {
        provider: scripted([{ text: CLAIM }, { calls: [["update_section", { id: "hero-1", settingsJson: JSON.stringify({ heading: "Lessons that fit a lunch break" }) }]] }, { text: "I rewrote the heading." }], acted),
        selectedSectionId: "hero-1",
        lockToSelection: true,
        mustAct: "auto",
      }),
    )
    check("pushed once, it makes the edit and the run succeeds", fixed.result.status === "succeeded" && !fixed.result.noChange && acted.length === 3, `${fixed.result.status} ${acted.length} ${fixed.result.error ?? ""}`)
    const after = applyAll(page(), fixed.result.ops)
    check("the draft really differs: the hero's heading", after.sections[1].settings.heading === "Lessons that fit a lunch break" && HERO_HEADING !== "Lessons that fit a lunch break")
    check("the reply's line is read off the diff: the section and the setting", /^Hero[^:]*: .*heading/i.test(fixed.result.changed ?? ""), fixed.result.changed ?? "")
    check("it is pushed once only", userTurns(acted[2]).filter((t) => /^NOTHING HAS CHANGED/.test(t)).length === 1)

    /* A reason, not a claim, is passed on. */
    const why = await run(base("make the heading bigger", { provider: scripted([{ text: "Sure." }, { text: "I could not: this section has no heading." }]), selectedSectionId: "hero-1", lockToSelection: true, mustAct: "auto" }))
    check("a second answer that gives a reason is what the creator reads", why.result.status === "failed" && /^Nothing was changed\. I could not: this section has no heading\.$/.test(why.result.error ?? ""), why.result.error ?? "")
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("(a) A question is still answered in words, with no push")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const sent: ProviderRequest[] = []
    const q = await run(base("what font is this section using?", { provider: scripted([{ text: "Inter, from the theme." }], sent), selectedSectionId: "hero-1", mustAct: "auto" }))
    check("one call, a success, the answer as the reply", sent.length === 1 && q.result.status === "succeeded" && q.result.message === "Inter, from the theme.", `${sent.length} ${q.result.status}`)
    check("a question is not a request for a change", !asksForChange("what font is this section using?", intentFor("what font is this section using?")) && !asksForChange("how do I add a product", null) && !asksForChange("thanks", intentFor("thanks")))
    check("a polite request is", asksForChange("can you improve this?", intentFor("can you improve this?")) && asksForChange("could you fix the heading?", intentFor("could you fix the heading?")))
    check("\"can you improve this?\" is no longer classified as a question", intentFor("can you improve this?").kind !== "QUESTION" && intentFor("could you fix the heading?").kind !== "QUESTION" && intentFor("will you tidy this up?").kind !== "QUESTION")
    check("a real question still is", intentFor("can you tell me what this section is for?").kind === "QUESTION" && intentFor("what does this do?").kind === "QUESTION")
    check("plain requests are", ["make this section better", "improve this", "make it look nicer", "change the heading to Hello", "add a button", "bigger", "add a testimonials section under the hero"].every((p) => asksForChange(p, intentFor(p))))
    check("the box said a new section: a request for a change whatever the words", asksForChange("pricing", intentFor("pricing"), { aim: "new" }))
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("(b) The model's edit does not match the file")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const MISS = { sectionType: OWN_TYPE, edits: [{ find: "this text is nowhere in the file at all", replace: "x" }] }
    const prompt = "make the questions open with a smooth slide"
    const oldStub = codeStub({ [OWN_PATH]: OWN_SOURCE })
    const old = await run(base(prompt, { provider: scripted([{ calls: [["edit_section_code", MISS]] }, { text: "Done. The questions now slide open." }]), selectedSectionId: "faq-1", lockToSelection: true, sources: { [OWN_PATH]: OWN_SOURCE }, code: oldStub.code }))
    check("BEFORE: the edit is refused and nothing is written", oldStub.writes.length === 0)
    check("BEFORE: yet the run is a success that says it is done", old.result.status === "succeeded" && /^Done\./.test(old.result.message), `${old.result.status}: ${old.result.message}`)
    check("BEFORE: the refused step is the only trace", old.events.some((e) => e.type === "step" && (e as { state: string }).state === "failed"))

    const stub = codeStub({ [OWN_PATH]: OWN_SOURCE })
    const sent: ProviderRequest[] = []
    const now = await run(base(prompt, { provider: scripted([{ calls: [["edit_section_code", MISS]] }, { text: "Done. The questions now slide open." }, { text: "Done." }], sent), selectedSectionId: "faq-1", lockToSelection: true, sources: { [OWN_PATH]: OWN_SOURCE }, code: stub.code, mustAct: "auto" }))
    const push = sent[2] ? lastUser(sent[2]) : ""
    check("AFTER: the model is sent back once", sent.length === 3 && /^NOTHING HAS CHANGED/.test(push), `${sent.length}`)
    check("told its edit did not match the file, and how to send it again", /did not match the file/.test(push) && /read_section_code/.test(push) && /write_section_code/.test(push), push)
    check("still nothing: a failure", now.result.status === "failed" && now.result.noChange === true && stub.writes.length === 0, now.result.status)
    check("that says why: the edit did not match the section's code", /^Nothing was changed\. Storelib AI tried, but its edit did not match the section's code, and a second try did not get through either\./.test(now.result.error ?? ""), now.result.error ?? "")
    check("and never the model's \"Done\"", !/\bDone\b/.test(now.result.error ?? "") && now.result.message === "")

    /* Sent back, it reads the file and lands the edit. */
    const good = codeStub({ [OWN_PATH]: OWN_SOURCE })
    const line = OWN_SOURCE.split("\n").find((l) => /<style/.test(l)) ?? ""
    const landed = await run(
      base(prompt, {
        provider: scripted([{ calls: [["edit_section_code", MISS]] }, { text: "Done." }, { calls: [["edit_section_code", { sectionType: OWN_TYPE, edits: [{ find: line, replace: `${line}\n/* r83 */` }] }]] }, { text: "The answers now ease open." }]),
        selectedSectionId: "faq-1",
        lockToSelection: true,
        sources: { [OWN_PATH]: OWN_SOURCE },
        code: good.code,
        mustAct: "auto",
      }),
    )
    check("sent back, a matching edit is kept and the run succeeds", landed.result.status === "succeeded" && good.writes.length === 1 && good.writes[0].source.includes("/* r83 */"), `${landed.result.status} ${landed.result.error ?? ""}`)
    check("the canvas is told the new source before the reply (a `code` event)", landed.events.some((e) => e.type === "code" && (e as { path: string }).path === OWN_PATH))
    check("the reply's line says its code changed, by the section's name", /My FAQ: its code/.test(landed.result.changed ?? ""), landed.result.changed ?? "")
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("(c) The model makes a valid edit")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const sent: ProviderRequest[] = []
    const ok = await run(
      base("change the heading to Bake better bread with more space above it", {
        provider: scripted([{ calls: [["update_section", { id: "hero-1", settingsJson: JSON.stringify({ heading: "Bake better bread", padding_top: 120 }) }]] }, { text: "The heading reads Bake better bread, with more room above it." }], sent),
        selectedSectionId: "hero-1",
        lockToSelection: true,
        mustAct: "auto",
      }),
    )
    check("two calls: the edit and the closing sentence, no push", sent.length === 2 && !sent.some((r) => /NOTHING HAS CHANGED/.test(lastUser(r))), `${sent.length} ${sent.slice(2).map((r) => lastUser(r).slice(0, 300)).join(" || ")}`)
    check("a success with one operation streamed", ok.result.status === "succeeded" && ok.result.ops.length === 1 && ok.events.filter((e) => e.type === "op").length === 1)
    const after = applyAll(page(), ok.result.ops)
    check("applied the way the browser applies it, the draft has the new heading", after.sections[1].settings.heading === "Bake better bread")
    check("the line names what changed from the diff, in the sidebar's words", /heading/.test(ok.result.changed ?? "") && /padding|space|top/i.test(ok.result.changed ?? ""), ok.result.changed ?? "")
    check("short: one line, no em dash", !(ok.result.changed ?? "").includes("\n") && !/[—–]/.test(ok.result.changed ?? "") && (ok.result.changed ?? "").length < 160)

    /* A write of the values the section already has is an operation and no change. */
    const same = [{ calls: [["update_section", { id: "hero-1", settingsJson: JSON.stringify({ heading: HERO_HEADING }) }]] as Scripted["calls"] }, { text: "Updated the heading." }, { text: "Updated the heading." }]
    const oldSame = await run(base("make this section better", { provider: scripted(same), selectedSectionId: "hero-1", lockToSelection: true }))
    check("BEFORE: the same values written back read as \"Edited: Hero\"", oldSame.result.status === "succeeded" && /^Edited: /.test(oldSame.result.headline ?? ""), `${oldSame.result.status} ${oldSame.result.headline}`)
    const nowSame = await run(base("make this section better", { provider: scripted(same), selectedSectionId: "hero-1", lockToSelection: true, mustAct: "auto" }))
    check("AFTER: no difference in the draft is no change, whatever ran", nowSame.result.status === "failed" && nowSame.result.noChange === true && !nowSame.result.headline, `${nowSame.result.status} ${nowSame.result.headline}`)
    check("and it says the change was described and not made", /described a change but did not make it/.test(nowSame.result.error ?? ""), nowSame.result.error ?? "")

    /* A page or theme level request: update_theme is a change like any other. */
    const theme = await run(base("make the whole site's buttons square", { provider: scripted([{ calls: [["update_theme", { settingsJson: JSON.stringify({ button_border_radius: 0 }) }]] }, { text: "Buttons are square now." }]), mustAct: "auto", intent: intentFor("make the whole site's buttons square", false) }))
    check("a theme setting changed counts, and is named", theme.result.status === "succeeded" && /^Theme: /.test(theme.result.changed ?? ""), `${theme.result.status} ${theme.result.error ?? ""} ${theme.result.changed ?? ""}`)
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("(d) The model creates a section: a code site, and a Materia (imported) site")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const prompt = "create a new section under the hero that lists what members get"
    for (const kind of ["code site", "Materia install"] as const) {
      const sources: Record<string, string> = kind === "Materia install" ? { "layout/theme.storelib": '<template compat="shopify">\n{{ content_for_layout }}\n</template>' } : {}
      const stub = codeStub({})
      const sent: ProviderRequest[] = []
      const made = await run(
        base(prompt, {
          provider: scripted([{ calls: [["create_section", { sectionType: "good_list", source: GOOD, index: -1, settingsJson: "{}" }]] }, { text: "A list of what members get now sits under the hero." }], sent),
          sources,
          code: stub.code,
          mustAct: "auto",
          intent: intentFor(prompt, false),
          target: { action: "add", sections: [], placement: { index: 2 }, confidence: "sure", via: "rules" } as never,
        }),
      )
      check(`${kind}: the run succeeds with the file written as a new one`, made.result.status === "succeeded" && stub.writes.length === 1 && stub.writes[0].create === true && stub.writes[0].type === "good_list", `${made.result.status} ${made.result.error ?? ""}`)
      const types = made.events.map((e) => e.type)
      check(`${kind}: the canvas gets the file, then the section, before the reply`, types.indexOf("code") >= 0 && types.indexOf("code") < types.lastIndexOf("op"))
      const add = made.result.ops.find((op) => op.kind === "add_section") as Extract<ThemeOp, { kind: "add_section" }> | undefined
      check(`${kind}: the add carries the built section, so the editor needs no reload to place it`, !!add?.section && add.section.type === "good_list" && Array.isArray(add.section.blocks) && add.section.blocks.length === 2)
      check(`${kind}: the model sent "the end"; it lands where the words said, under the hero`, add?.index === 2, `${add?.index}`)
      const after = applyAll({ ...page(), sections: page().sections }, made.result.ops)
      check(`${kind}: applied, it is the section right after the hero`, after.sections.findIndex((x) => x.type === "good_list") === 2 && after.sections[1].id === "hero-1", after.sections.map((x) => x.type).join(","))
      check(`${kind}: the reply's line is from the diff`, /^Added Good list after Hero/.test(made.result.changed ?? ""), made.result.changed ?? "")
      check(`${kind}: wroteCode, so the route saves the file and sends sources-changed`, made.result.wroteCode === true)
    }

    /* The box said where ("New section below Hero"): that index, whatever the model sent. */
    const stub = codeStub({})
    const boxed = await run(
      base("testimonials from students", {
        provider: scripted([{ calls: [["create_section", { sectionType: "good_list", source: GOOD, index: 3, settingsJson: "{}" }]] }, { text: "Added." }]),
        code: stub.code,
        mustAct: "auto",
        selectedSectionId: "hero-1",
        selectionAim: { kind: "new", index: 2 },
      }),
    )
    const add = boxed.result.ops.find((op) => op.kind === "add_section") as Extract<ThemeOp, { kind: "add_section" }> | undefined
    check("the box's place wins over the index the model sent", boxed.result.status === "succeeded" && add?.index === 2, `${boxed.result.status} ${add?.index} ${boxed.result.error ?? ""}`)

    /* A section of the theme's own, added after the open one when the model gives no place. */
    const builtIn = await run(base("add a FAQ", { provider: scripted([{ calls: [["add_section", { sectionType: "faq_accordion", index: -1, settingsJson: "{}" }]] }, { text: "Added a FAQ." }]), mustAct: "auto", selectedSectionId: "hero-1", intent: intentFor("add a FAQ", false) }))
    const added = builtIn.result.ops.find((op) => op.kind === "add_section") as Extract<ThemeOp, { kind: "add_section" }> | undefined
    check("add_section with no place goes just below the open section", builtIn.result.status === "succeeded" && added?.index === 2, `${builtIn.result.status} ${added?.index} ${builtIn.result.error ?? ""}`)

    /* Asked to create, answered in words: pushed, then honest. */
    const none = await run(base(prompt, { provider: scripted([{ text: "Here is what I would add: a list of benefits." }, { text: "A benefits list would work well under the hero." }]), code: codeStub({}).code, mustAct: "auto", intent: intentFor(prompt, false) }))
    check("a create answered with advice ends as nothing changed", none.result.status === "failed" && none.result.noChange === true && /^Nothing was changed\./.test(none.result.error ?? ""), none.result.error ?? "")
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("A vague request on a selected section: decide and act, never a question")
  // ═══════════════════════════════════════════════════════════════════════
  {
    check("what counts as open ended", ["make this section better", "improve this", "make it look nicer", "can you improve this?", "polish this section", "make this pop"].every(isVagueAsk))
    check("and what does not", ["make the heading bigger", "change the colours to blue", "add a button", "what is this", "improve the layout of the pricing cards"].every((p) => !isVagueAsk(p)))

    const sent: ProviderRequest[] = []
    const stub = codeStub({})
    const asked = await run(
      base("make this section better", {
        provider: scripted(
          [
            { calls: [["ask_creator", { question: "What would you like improved?", options: ["The copy", "The layout"], why: "It is open ended.", imageSectionId: "", imageBlockId: "", imageSetting: "" }]] },
            { calls: [["ask_creator", { question: "This needs code. Make an editable copy?", options: ["Make an editable copy", "Keep it as it is"], why: "Built in.", imageSectionId: "", imageBlockId: "", imageSetting: "" }]] },
            { calls: [["copy_section_to_code", { id: "hero-1" }]] },
            { calls: [["update_section", { id: "hero-1", settingsJson: JSON.stringify({ heading: "Bread worth getting up for" }) }]] },
            { text: "I rewrote the heading and made the section an editable copy." },
          ],
          sent,
        ),
        selectedSectionId: "hero-1",
        lockToSelection: true,
        code: stub.code,
        mustAct: "auto",
      }),
    )
    const first = sent[0] ? userTurns(sent[0])[0] : ""
    check("the first message tells it to decide and act", /DECIDE AND ACT\./.test(first) && /Do not ask what they mean/.test(first))
    check("and that no house style or design rule is a reason to leave it", /Nothing about the house style, the references or the design rules is a reason to leave it as it is/.test(first))
    check("a built in section: copy it without asking, in the section's own description", /copy_section_to_code on \[hero-1\] without asking/.test(first) && !/ask_creator once/.test(first), first.match(/ITS CODE[^\n]*/)?.[0] ?? "")
    const toolOut = (i: number) => JSON.stringify(sent[i]?.turns.filter((t) => t.role === "tool").slice(-1) ?? "")
    check("a question about what \"better\" means is refused back to the model", /Do not ask about this: the creator left it to you/.test(toolOut(1)), toolOut(1).slice(0, 300))
    check("so is \"Make an editable copy?\"", /No need to ask\. Call copy_section_to_code/.test(toolOut(2)), toolOut(2).slice(0, 300))
    check("no question reached the creator", !asked.events.some((e) => e.type === "question") && !asked.result.asked)
    check("the copy is made and the edit lands", asked.result.status === "succeeded" && stub.writes.length === 1 && stub.writes[0].create === true, `${asked.result.status} ${asked.result.error ?? ""}`)
    check("the line says both, from the diff", /heading/.test(asked.result.changed ?? "") && /now an editable copy/.test(asked.result.changed ?? ""), asked.result.changed ?? "")
    const sel = resolveSelectedSection(page().sections, "hero-1", () => "builtin")!
    check("describeSelectedCode: a built in section is copied without asking", /without asking/.test(describeSelectedCode(sel)) && !/ask_creator/.test(describeSelectedCode(sel)))

    /* A question the model does need (a picture) still goes through on a specific request. */
    const pic = await run(base("put my portrait in the hero", { provider: scripted([{ calls: [["ask_creator", { question: "Which picture should the hero show?", options: ["Upload image", "Paste image URL"], why: "It needs your portrait.", imageSectionId: "hero-1", imageBlockId: "", imageSetting: "image" }]] }]), selectedSectionId: "hero-1", mustAct: "auto" }))
    check("a question that asks for a picture still reaches the creator, and is not a failure", pic.result.status === "succeeded" && !!pic.result.asked && !pic.result.noChange, `${pic.result.status} ${pic.result.error ?? ""}`)
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("No taste rule refuses an edit or a create the creator asked for")
  // ═══════════════════════════════════════════════════════════════════════
  {
    /* The anti-slop "emoji-icons" and "placeholder-copy" rules, on a file that compiles and draws. */
    const SLOPPY = GOOD.replace('"default": "Weekly lessons"', '"default": "🚀 Weekly lessons"').replace('"default": "A new lesson every Monday."', '"default": "Lorem ipsum dolor sit amet, consectetur adipiscing elit."')
    const held = checkSectionSource({ path: "sections/good_list.storelib", type: "good_list", source: SLOPPY, before: null, strict: true, brief: "a list" })
    const free = checkSectionSource({ path: "sections/good_list.storelib", type: "good_list", source: SLOPPY, before: null, strict: true, brief: "a list", slop: false })
    /* Changed on purpose (round 83): the generator's gate lost its taste rules too; it now holds only the placeholder text, as "Not true or not finished". */
    check("the generator's gate still holds the placeholder text in such a file", held.ok === false && /Not true or not finished/.test((held as { feedback: string }).feedback), JSON.stringify(held).slice(0, 200))
    check("Ask Storelib's edit and create path does not", free.ok === true, JSON.stringify(free).slice(0, 300))
    const broken = checkSectionSource({ path: "sections/good_list.storelib", type: "good_list", source: GOOD.replace("{% endfor %}", ""), before: null, strict: true, slop: false })
    check("a file that does not compile is still refused there", broken.ok === false && (broken as { reason: string }).reason === "compile")
    const dupe = checkSectionSource({ path: "sections/good_list.storelib", type: "good_list", source: GOOD.replace('<h2 class="gd__h">', '<h2 id="title" class="gd__h">'), before: null, strict: true, slop: false })
    check("and so is a fact about the file (a fixed id that breaks a second copy)", dupe.ok === false)

    const stub = codeStub({})
    const made = await run(base("create a new section that lists what members get", { provider: scripted([{ calls: [["create_section", { sectionType: "good_list", source: SLOPPY, index: 2, settingsJson: "{}" }]] }, { text: "Added the list." }]), code: stub.code, mustAct: "auto", intent: intentFor("create a new section that lists what members get", false) }))
    check("the loop keeps that section on its first write", made.result.status === "succeeded" && stub.writes.length === 1, `${made.result.status} ${made.result.error ?? ""}`)

    /* The section writer (POST .../sections/code): three tries, all of them the same file. */
    const plan = { text: "NAME: Good list\nELEMENTS:\n- a heading\n- a list\nBUILD: a split" }
    const before = await writeSection({ provider: scripted([plan, { text: SLOPPY }, { text: SLOPPY }, { text: SLOPPY }]), model: "m", prompt: "a list of what members get", takenTypes: [], takenNames: [], review: false })
    check("BEFORE (the generator's writer, unchanged): three tries, then no section", before.ok === false, JSON.stringify(before).slice(0, 200))
    const now = await writeSection({ provider: scripted([plan, { text: SLOPPY }]), model: "m", prompt: "a list of what members get", takenTypes: [], takenNames: [], review: false, userAsked: true })
    check("AFTER (asked for in the editor): kept on the first try", now.ok === true && (now as { value: { type: string } }).value.type === "good_list", JSON.stringify(now).slice(0, 300))
    const bad = await writeSection({ provider: scripted([plan, { text: "<template><div>{% for %}</div></template>" }, { text: "nope" }, { text: "still nope" }]), model: "m", prompt: "a list", takenTypes: [], takenNames: [], review: false, userAsked: true })
    check("a file that never compiles is still an honest failure, with the reason", bad.ok === false && typeof (bad as { error?: string }).error === "string" && (bad as { error: string }).error.length > 0)
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("The diff, and the words made from it")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const before = page()
    const name = (x: { name: string; type: string }) => x.name || x.type
    check("the same draft is no difference", !diffDraft({ before, after: page(), name }).any)
    check("the project's own notes are not a change", !diffDraft({ before, after: { ...page(), settings: { ai_brief: { v: 1 } } }, name, ignore: ["ai_brief"] }).any)
    const after = page()
    after.sections[1] = { ...after.sections[1], settings: { ...after.sections[1].settings, heading: "New" }, blocks: [...(after.sections[1].blocks ?? []), { id: "b-new", type: "button", settings: {} }] }
    after.sections.splice(2, 0, { ...s("t-1", "faq_accordion"), name: "Questions" })
    after.settings = { button_border_radius: 0 }
    const d = diffDraft({ before, after, sourcesBefore: { [OWN_PATH]: OWN_SOURCE }, sourcesAfter: { [OWN_PATH]: `${OWN_SOURCE}\n` }, name })
    check("a setting, a block, a new section, a theme value and a file are each found", d.any && d.changed.some((c) => c.id === "hero-1" && c.settings.includes("heading") && c.blocksAdded === 1) && d.added.length === 1 && d.theme.includes("button_border_radius") && d.files.includes(OWN_PATH) && d.changed.some((c) => c.id === "faq-1" && c.code))
    const words = describeDiff(d)
    check("said in one short line", /Added Questions after /.test(words) && /heading/.test(words) && /1 block added/.test(words) && /My FAQ: its code/.test(words) && /Theme: button border radius/.test(words) && !words.includes("\n"), words)
    check("a moved section is a change", diffDraft({ before, after: { ...page(), sections: [page().sections[0], page().sections[2], page().sections[1], page().sections[3]] }, name }).moved.length > 0)

    const banned = /\b(unlock|elevate|seamless|powerful|effortlessly|supercharge|transform)\b|[—]/i
    const said = [
      nothingChanged({ said: "Done.", pushed: true }),
      nothingChanged({ said: "I could not: there is no heading here.", pushed: true }),
      nothingChanged({ said: "", refusal: { tool: "edit_section_code", kind: "patch", detail: "x" }, pushed: true }),
      nothingChanged({ said: "", refusal: { tool: "update_section", kind: "locked", detail: "x" }, pushed: false }),
      nothingChanged({ said: "", refusal: { tool: "write_section_code", kind: "compile", detail: "x" }, pushed: true }),
    ]
    check("every sentence the creator can be told starts with what happened", said.every((t) => /^Nothing was changed\./.test(t)), said.join(" | "))
    check("is one or two more sentences at most", said.every((t) => t.split(/(?<=[.!?])\s/).length <= 3), said.join(" | "))
    check("and uses none of the banned words or an em dash", said.every((t) => !banned.test(t)) && !banned.test(actNote({ said: "x", vague: true, canCode: true })))
    check("a locked edit says to clear the lock", /Clear the section lock/.test(said[3]))
    check("a claim is told from a reason", claimsWork("Done.") && claimsWork("I updated the heading.") && claimsWork("The heading is now bigger.") && !claimsWork("I could not: there is no heading here.") && !claimsWork("This section has no button to move."))
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("The routes run it this way")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const route = read("app/api/website-builder/themes/[installId]/agent/route.ts")
    check("the agent route turns the check on", /mustAct: resume \? asksForChange\(asked, intent/.test(route) && /: "auto",/.test(route))
    check("a no-change run is failed there, so its staged code is discarded and the chat shows an error, not a reply", /if \(result\.status === "succeeded"\) \{[\s\S]{0,400}journal\.commit/.test(route) && /journal\.discard\(\)/.test(route) && /send\(\{ type: "error", message: result\.error/.test(route))
    check("the reply's first line is the diff's", /\[result\.changed \|\| result\.headline, text\]/.test(route))
    check("and no bare \"Done.\" stands in for a reply when the diff has words", /result\.changed \? "" : "Done\."/.test(route))
    const writer = read("app/api/website-builder/themes/[installId]/sections/code/route.ts")
    check("the section writer route says the creator asked", /userAsked: true/.test(writer))
    const loop = read("lib/website-builder/agent/loop.ts")
    check("the loop passes slop: false on every strict check of its own", (loop.match(/strict: true/g) ?? []).length >= 4 && !/strict: true, brief: prompt/.test(loop) && (loop.match(/slop: false/g) ?? []).length >= 4)
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) {
    console.log(failures.map((f) => `  - ${f}`).join("\n"))
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
