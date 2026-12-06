/**
 * ===========================================================================
 *  EVERY SECTION THE AI WRITES OR EDITS IS A COMPLETE STORELIB SECTION
 *  (round 84)
 * ===========================================================================
 * The owner: "Make the AI smarter and more accurate. Make sure it is able to
 * create cool sections, understands Storelib, and gives them design settings,
 * schema and blocks."
 *
 * No model is called. A scripted model sends section files, and the real
 * gates read them:
 *
 *   - a file that lacks one thing a hand-built section has is sent back with
 *     the words that say what to fix, and is kept once it is fixed
 *   - a complete file is kept as it was sent
 *   - an edit that renames a setting id is caught, with what would be lost
 *   - an edit that keeps its ids keeps the creator's saved values
 *   - a section drawn by the real renderer and measured in a browser reports
 *     an overflow and a low contrast as numbers
 *
 * for a code site (the default theme) and for a Materia install (a site made
 * from a Storelib template, whose own sections are theme Liquid).
 *
 * Run with:  npx tsx tests/section-ai-quality-r84.test.ts   (or npm run test:push)
 */
import { existsSync } from "node:fs"
import JSZip from "jszip"
import { checkSectionSource } from "@/lib/website-builder/agent/compile-feedback"
import { writeSection } from "@/lib/website-builder/agent/write-section"
import { selfCheckSection, selfCheckFeedback, remainingSentence, type SelfCheckReport } from "@/lib/website-builder/agent/section-self-check"
import { READABLE, SELF_CHECK_WIDTHS, factsFromHtml, factsFromMeasures, type SectionMeasure } from "@/lib/website-builder/agent/section-measure"
import { asksForRename, checkFirstClass, sectionView } from "@/lib/storelib-ai/first-class"
import { FORMAT_EXAMPLE, sectionSchemaSpec, formatExampleText } from "@/lib/storelib-ai/section-format"
import { validateSection } from "@/lib/storelib-ai/validate"
import { writerReference } from "@/lib/storelib-ai/reference"
import { validateFile, errorsOf } from "@/lib/ai-builder/agent/validate"
import { CONTROL_TYPES } from "@/lib/storelib-theme/controls/registry"
import { instanceFromSchema } from "@/lib/website-builder/ai-placement"
import { renderStorelibSection } from "@/lib/website-builder/storelib-runtime"
import { compileSection } from "@/lib/storelib-theme/storelib/compile"
import { composeTemplateZip } from "@/lib/themes/template-packages"
import { convertShopifyTheme } from "@/lib/storelib-theme/shopify/convert"
import { isCompatSource } from "@/lib/storelib-theme/compat/theme"
import { themeAgent, type ThemeAgentEvent, type ThemeAgentInput, type ThemeAgentResult } from "@/lib/website-builder/agent/loop"
import { applyOp, type ThemeOp, type ThemeState } from "@/lib/website-builder/agent/operations"
import { classifyIntent } from "@/lib/website-builder/agent/intent"
import { ADDABLE_SECTIONS } from "@/lib/website-builder/section-schemas"
import { AUTO_STRONG_MODEL, autoModel } from "@/lib/website-builder/ask-engines"
import { roleKind } from "@/lib/ai-builder/agent/model-routing"
import type { AgentProvider, ProviderRequest, ProviderTurn, ToolCall } from "@/lib/sites/agent/types"
import type { SectionInstance, ThemeSettingsValues } from "@/lib/website-builder/types"

let passed = 0
let failed = 0
const failures: string[] = []
function check(name: string, ok: boolean, detail: unknown = "") {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    failures.push(name)
    console.log(`  FAIL  ${name}${detail ? `\n        ${typeof detail === "string" ? detail : JSON.stringify(detail)}`.slice(0, 900) : ""}`)
  }
}
const section = (t: string) => console.log(`\n${t}`)

/* ── a scripted model ────────────────────────────────────────────────── */

function scripted(script: string[], sent: ProviderRequest[] = []): AgentProvider {
  let n = 0
  return {
    id: "scripted",
    async complete(request): Promise<ProviderTurn> {
      sent.push(JSON.parse(JSON.stringify({ ...request, signal: undefined })) as ProviderRequest)
      const text = script[n++] ?? "OK"
      return { text, toolCalls: [], raw: [], usage: { inputTokens: 10, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 5 }, stop: "done" }
    },
  }
}
/** A scripted model that calls tools: the Ask AI loop's. */
type Step = { text?: string; calls?: Array<[string, Record<string, unknown>]> }
function scriptedTools(script: Step[], sent: ProviderRequest[] = []): AgentProvider {
  let n = 0
  return {
    id: "scripted",
    async complete(request): Promise<ProviderTurn> {
      sent.push(JSON.parse(JSON.stringify({ ...request, signal: undefined })) as ProviderRequest)
      const step = script[n++] ?? { text: "Done." }
      const toolCalls: ToolCall[] = (step.calls ?? []).map(([name, args], i) => ({ id: `c${n}_${i}`, name, argumentsJson: JSON.stringify(args) }))
      return { text: step.text ?? "", toolCalls, raw: [], usage: { inputTokens: 10, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 5 }, stop: toolCalls.length ? "tool_calls" : "done" }
    },
  }
}
async function runLoop(input: ThemeAgentInput): Promise<ThemeAgentResult> {
  const loop = themeAgent(input)
  for (;;) {
    const next = await loop.next()
    if (next.done === true) return next.value
    void (next.value as ThemeAgentEvent)
  }
}

/** Everything the model was sent after its first file: the corrective words. */
const sentBack = (sent: ProviderRequest[]) => JSON.stringify(sent.slice(2).map((r) => r.turns))

/* ── the complete section, and one copy of it per missing thing ──────── */

const TYPE = "format_example"
const PATH = `sections/${TYPE}.storelib`
const GOOD = FORMAT_EXAMPLE
const swap = (source: string, from: string, to: string) => {
  if (!source.includes(from)) throw new Error(`the fixture no longer holds: ${from.slice(0, 60)}`)
  return source.replace(from, to)
}

interface Lacking {
  what: string
  source: string
  /** What the corrective feedback must say. */
  says: RegExp
  /** Refused, or kept with a note handed back. */
  as: "error" | "note"
}

const LACKING: Lacking[] = [
  {
    what: "a setting that is declared and never read",
    source: swap(GOOD, '{ "type": "text", "id": "image_alt", "label": "Picture description" },', '{ "type": "text", "id": "image_alt", "label": "Picture description" },\n    { "type": "text", "id": "kicker", "label": "Kicker", "default": "New" },'),
    says: /"?kicker"?/,
    as: "error",
  },
  {
    what: "a value that is read and never declared",
    source: swap(GOOD, '<h2 class="fe__h">', '<p class="fe__k">{{ settings.eyebrow }}</p><h2 class="fe__h">'),
    says: /eyebrow/,
    as: "error",
  },
  {
    what: "text typed into the template",
    source: swap(GOOD, '<h2 class="fe__h">{{ settings.heading | raw }}</h2>', '<h2 class="fe__h">{{ settings.heading | raw }}</h2><p class="fe__k">Everything you get when you join the programme today</p>'),
    says: /Everything you get|typed|setting/i,
    as: "error",
  },
  {
    what: "numbered settings where blocks belong",
    source: swap(
      swap(GOOD, '{ "type": "header", "id": "hdr_layout", "label": "Layout" },', '{ "type": "text", "id": "item_1_title", "label": "Item 1 title", "default": "One" }, { "type": "text", "id": "item_1_text", "label": "Item 1 text", "default": "First" }, { "type": "text", "id": "item_2_title", "label": "Item 2 title", "default": "Two" }, { "type": "text", "id": "item_2_text", "label": "Item 2 text", "default": "Second" }, { "type": "text", "id": "item_3_title", "label": "Item 3 title", "default": "Three" }, { "type": "text", "id": "item_3_text", "label": "Item 3 text", "default": "Third" },\n    { "type": "header", "id": "hdr_layout", "label": "Layout" },'),
      '<ul class="fe__list">',
      '<p>{{ settings.item_1_title }} {{ settings.item_1_text }}</p><p>{{ settings.item_2_title }} {{ settings.item_2_text }}</p><p>{{ settings.item_3_title }} {{ settings.item_3_text }}</p><ul class="fe__list">',
    ),
    says: /block/i,
    as: "error",
  },
  {
    what: "no preset",
    source: GOOD.replace(/,\s*"presets":\s*\[[\s\S]*\]\s*\n\}\s*<\/schema>/, "\n}\n</schema>"),
    says: /preset/i,
    as: "error",
  },
  {
    what: "products typed in by hand instead of read from the store",
    source: swap(swap(GOOD, '"category": "content"', '"category": "products"'), '"default": "Weekly lesson"', '"default": "Course bundle, $49"'),
    says: /never reads the store|Never type products in/i,
    as: "error",
  },
  {
    what: "a link kept in a text control",
    source: swap(GOOD, '{ "type": "url", "id": "button_url", "label": "Button link", "default": "/products" }', '{ "type": "text", "id": "button_url", "label": "Button link", "default": "/products" }'),
    says: /button_url[\s\S]*url/i,
    as: "error",
  },
  {
    what: "a fixed id, which breaks the second copy on a page",
    source: swap(GOOD, '<h2 class="fe__h">', '<h2 id="title" class="fe__h">'),
    says: /id/i,
    as: "error",
  },
  {
    what: "a picture with no width and height",
    source: swap(swap(GOOD, ' width="1200" height="900"', ""), " aspect-ratio: 4 / 3;", ""),
    says: /width and height/i,
    as: "note",
  },
]

async function main() {
  // ═══════════════════════════════════════════════════════════════════════
  section("The format the models are given is the format the gates read")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const spec = sectionSchemaSpec()
    const missing = CONTROL_TYPES.filter((t) => !new RegExp(`(^|\\n)\\s*${t}\\b`).test(spec))
    check("every control type in the registry has its line in the schema text", missing.length === 0, missing)
    check("the one whole example is in the writer's reference", writerReference().includes(GOOD.slice(0, 400)) && formatExampleText().includes(GOOD))
    const compiled = compileSection(GOOD, { file: PATH, expectType: TYPE })
    check("the example compiles", compiled.ok === true, compiled.ok === false ? compiled.errors : "")
    const strict = validateSection(GOOD, { strict: true })
    check("passes the strict validator", strict.ok === true, strict)
    check("and has nothing left to say about being a complete section", checkFirstClass(GOOD).length === 0, checkFirstClass(GOOD))
    const view = sectionView(GOOD)
    check("it shows a schema with settings, a block type with a limit, and a preset that fills it", !!view && view.settings.length > 8 && view.blocks.length === 1 && view.presets.length === 1 && JSON.stringify(view.blocks[0]).includes('"limit"'))
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("A complete section passes untouched (code site)")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const gate = checkSectionSource({ path: PATH, type: TYPE, source: GOOD, before: null, strict: true, slop: false })
    check("the Ask AI gate keeps it, with no note", gate.ok === true && !(gate as { notes?: unknown[] }).notes?.length, gate)
    const gen = validateFile("sections/ai_format_example.storelib", GOOD.replace('"type": "format_example"', '"type": "ai_format_example"'))
    check("the site generator's gate keeps it too", errorsOf(gen).length === 0, gen)
    const sent: ProviderRequest[] = []
    const plan = "NAME: Points with picture\nELEMENTS:\n- a heading\n- a list\nBUILD: a split"
    const out = await writeSection({ provider: scripted([plan, GOOD], sent), model: "m", prompt: "a list of what is included, with a picture", takenTypes: [], takenNames: [], review: false, userAsked: true })
    check("the section writer keeps it on the first send, byte for byte", out.ok === true && (out as { value: { source: string } }).value.source === GOOD && sent.length === 2, JSON.stringify(out).slice(0, 300))
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("A section that lacks one thing is told which, and is kept once fixed")
  // ═══════════════════════════════════════════════════════════════════════
  for (const lack of LACKING) {
    const gate = checkSectionSource({ path: PATH, type: TYPE, source: lack.source, before: null, strict: true, slop: false })
    if (lack.as === "error") {
      const feedback = gate.ok === false ? gate.feedback : ""
      check(`${lack.what}: refused, and told what to fix`, gate.ok === false && lack.says.test(feedback), gate.ok === false ? feedback.slice(0, 500) : gate)
      /* The writer: the lacking file, then the fixed one. */
      const sent: ProviderRequest[] = []
      const out = await writeSection({ provider: scripted(["NAME: Points with picture\nELEMENTS:\n- a heading\nBUILD: a split", lack.source, GOOD], sent), model: "m", prompt: "a list of what is included", takenTypes: [], takenNames: [], review: false, userAsked: true })
      check(`${lack.what}: the writer sends it back with those words and keeps the fixed file`, out.ok === true && (out as { value: { source: string } }).value.source === GOOD && sent.length === 3 && lack.says.test(sentBack(sent)), `${sent.length} sends; ${JSON.stringify(out).slice(0, 200)}; ${sentBack(sent).slice(0, 400)}`)
    } else {
      const notes = gate.ok === true ? (gate.notes ?? []).map((n) => n.message).join(" | ") : ""
      check(`${lack.what}: kept, with a note that says so`, gate.ok === true && lack.says.test(notes), gate.ok === false ? gate.feedback.slice(0, 400) : notes || "no note")
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("An edit keeps what the creator saved (code site)")
  // ═══════════════════════════════════════════════════════════════════════
  const compiledGood = compileSection(GOOD, { file: PATH, expectType: TYPE })
  if (compiledGood.ok === false) throw new Error("the example does not compile")
  const placed: SectionInstance = (() => {
    const base = instanceFromSchema("fe-1", TYPE, compiledGood.value.schema as never)
    return { ...base, settings: { ...base.settings, heading: "Our Tuesday class", button_label: "Book a place" } }
  })()
  {
    const renamed = GOOD.replace(/"id": "heading"/, '"id": "title_text"').replace("{{ settings.heading | raw }}", "{{ settings.title_text | raw }}")
    const gate = checkSectionSource({ path: PATH, type: TYPE, source: renamed, before: GOOD, instances: [placed], strict: true, slop: false })
    const feedback = gate.ok === false ? gate.feedback : ""
    check("a renamed setting id is refused", gate.ok === false, gate)
    check("with the old id, the new one, and how many placed sections would lose content", /"heading"/.test(feedback) && /"title_text"/.test(feedback) && /1 section/.test(feedback), feedback.slice(0, 500))

    const renamedBlock = GOOD.replace('{ "type": "point", "name": "Point"', '{ "type": "card", "name": "Card"').replace(/\{ "type": "point"/g, '{ "type": "card"')
    const blockGate = checkSectionSource({ path: PATH, type: TYPE, source: renamedBlock, before: GOOD, instances: [placed], strict: true, slop: false })
    check("a renamed block type is refused, with how many placed blocks it would strand", blockGate.ok === false && /"point"/.test(blockGate.feedback) && /block/.test(blockGate.feedback), blockGate)

    /* Asked for in the creator's own words, a rename is their call: kept, with the values to move said. */
    const asked = checkSectionSource({ path: PATH, type: TYPE, source: renamed, before: GOOD, instances: [placed], strict: true, slop: false, renames: asksForRename("rename the heading setting to title_text") ? "note" : "error" })
    check("a rename the creator asked for is kept, and told to move what was saved", asked.ok === true && (asked.notes ?? []).some((n) => /^fc-renamed/.test(n.id) && /move what is saved/.test(n.message)), asked)
    check("\"make this section better\" is not a request to rename anything", !asksForRename("make this section better") && !asksForRename("change the heading to Summer drop") && asksForRename("Rename the heading setting"))

    /* A real edit: a new setting, new markup, new CSS; every id that was there stays. */
    const edited = swap(
      swap(swap(GOOD, '{ "type": "text", "id": "image_alt", "label": "Picture description" },', '{ "type": "text", "id": "image_alt", "label": "Picture description" },\n    { "type": "text", "id": "kicker", "label": "Kicker", "default": "This term" },'), '<h2 class="fe__h">', '{% if settings.kicker != blank %}<p class="fe__k">{{ settings.kicker }}</p>{% endif %}<h2 class="fe__h">'),
      ".fe__h { margin: 0;",
      ".fe__k { margin: 0 0 8px; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; }\n.fe__h { margin: 0;",
    )
    const kept = checkSectionSource({ path: PATH, type: TYPE, source: edited, before: GOOD, instances: [placed], strict: true, slop: false })
    check("an edit that adds a setting and keeps every id is kept", kept.ok === true, kept)
    const drawn = renderStorelibSection(placed, {} as ThemeSettingsValues, { template: "index", in_editor: false }, { [PATH]: edited })
    check("and the placed section still shows what the creator typed", drawn.ok === true && drawn.html.includes("Our Tuesday class") && drawn.html.includes("Book a place"), drawn.ok ? drawn.html.slice(0, 300) : drawn)
    check("with the new setting showing its default beside it", drawn.ok === true && drawn.html.includes("This term"))

    /* A fault the file already had is not this edit's fault. */
    const old = swap(GOOD, ' width="1200" height="900"', "")
    const again = checkSectionSource({ path: PATH, type: TYPE, source: swap(old, "Six lessons", "Eight lessons"), before: old, instances: [placed], strict: true, slop: false })
    check("an edit is not charged for what the file already lacked", again.ok === true && !(again.notes ?? []).some((n) => n.id === "fc-image-size"), again)
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("\"Make this section better\": read first, a real change, saved content kept, what changed said")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const mk = (id: string, type: string): SectionInstance => ({ id, type, settings: {}, blocks: [] }) as unknown as SectionInstance
    const state: ThemeState = { sections: [mk("header-1", "header"), { ...placed, name: "What is included" } as never, mk("footer-1", "footer")] as never, settings: { button_border_radius: 4 } as never }
    const files: Record<string, string> = { [PATH]: GOOD }
    const writes: string[] = []
    const code: NonNullable<ThemeAgentInput["code"]> = {
      read: (type) => files[`sections/${type}.storelib`] ?? null,
      origin: (type) => (`sections/${type}.storelib` in files ? "own" : "builtin"),
      async write(type, source) {
        writes.push(source)
        files[`sections/${type}.storelib`] = source
        return { ok: true as const }
      },
    }
    const renamed = GOOD.replace(/"id": "heading"/, '"id": "title_text"').replace("{{ settings.heading | raw }}", "{{ settings.title_text | raw }}")
    const better = swap(
      swap(swap(GOOD, '{ "type": "text", "id": "image_alt", "label": "Picture description" },', '{ "type": "text", "id": "image_alt", "label": "Picture description" },\n    { "type": "text", "id": "kicker", "label": "Kicker", "default": "This term" },'), '<h2 class="fe__h">', '{% if settings.kicker != blank %}<p class="fe__k">{{ settings.kicker }}</p>{% endif %}<h2 class="fe__h">'),
      ".fe__h { margin: 0;",
      ".fe__k { margin: 0 0 8px; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; }\n.fe__h { margin: 0;",
    )
    const prompt = "make this section better"
    const sent: ProviderRequest[] = []
    const result = await runLoop({
      provider: scriptedTools(
        [
          { calls: [["write_section_code", { sectionType: TYPE, source: renamed }]] },
          { calls: [["write_section_code", { sectionType: TYPE, source: better }]] },
          { text: "I added a kicker line above the heading, with its own setting." },
        ],
        sent,
      ),
      model: "m",
      prompt,
      state,
      page: "home",
      addable: [...ADDABLE_SECTIONS],
      intent: classifyIntent(prompt, { selected: true, bodySections: 1 }),
      newId: (type) => `${type}-new`,
      selectedSectionId: placed.id,
      lockToSelection: true,
      sources: { ...files },
      code,
      mustAct: "auto",
    })
    const first = JSON.stringify(sent[0]?.turns ?? "")
    check("the first message carries the section's whole file", first.includes("ITS WHOLE FILE IS BELOW") && first.includes("fe__in fe__in--"), first.slice(0, 300))
    check("its current settings, as the creator saved them", first.includes("Our Tuesday class"))
    check("and the theme's settings", /THEME SETTINGS/.test(first) && first.includes("button_border_radius"))
    check("it is told to keep every setting id and to list what it changed", /Keep every setting id and block type it has/.test(first) && /list each thing you changed/.test(first))
    const second = JSON.stringify(sent[1]?.turns ?? "")
    check("the edit that renames a setting id is refused in the loop, with the id", /is gone and/.test(second) && /title_text/.test(second) && writes.length === 1, `${writes.length} writes`)
    check("the next edit is kept", result.status === "succeeded" && writes[0] === better, `${result.status} ${result.error ?? ""}`)
    check("the reply says what changed, read off the draft", /code/i.test(result.changed ?? ""), result.changed ?? "none")
    const after = (result.ops as ThemeOp[]).reduce((st, op) => applyOp(st, op), state)
    const kept = after.sections.find((x) => x.id === placed.id)
    check("and what the creator typed is still in the section", kept?.settings.heading === "Our Tuesday class" && kept?.settings.button_label === "Book a place")
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("A Materia install: a new section, and an edit to one of the theme's own")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const converted = await convertShopifyTheme(await JSZip.loadAsync(await composeTemplateZip("materia/trainer")), { fallbackName: "AI website" })
    if (converted.ok === false) throw new Error("the trainer template did not convert")
    const theme = converted.theme
    const sources = Object.fromEntries(Object.entries(theme.files).filter(([p]) => p.endsWith(".storelib"))) as Record<string, string>
    const settings = JSON.parse(JSON.stringify(theme.settings)) as Record<string, unknown>

    /* A new section there is a Storelib section, held to the same rules. */
    const AI_PATH = "sections/ai_format_example.storelib"
    const aiGood = GOOD.replace('"type": "format_example"', '"type": "ai_format_example"')
    const okNew = checkSectionSource({ path: AI_PATH, type: "ai_format_example", source: aiGood, before: null, sources, theme: settings, strict: true, slop: false })
    check("a complete new section passes untouched", okNew.ok === true, okNew)
    check("the site generator's gate keeps it there too", errorsOf(validateFile(AI_PATH, aiGood, { sources, theme: settings })).length === 0)
    const noPreset = LACKING.find((l) => l.what === "no preset")!.source.replace('"type": "format_example"', '"type": "ai_format_example"')
    const lackNew = checkSectionSource({ path: AI_PATH, type: "ai_format_example", source: noPreset, before: null, sources, theme: settings, strict: true, slop: false })
    check("one with no preset is refused with the same words", lackNew.ok === false && /preset/i.test(lackNew.feedback), lackNew)
    const numbered = LACKING.find((l) => l.what === "numbered settings where blocks belong")!.source.replace('"type": "format_example"', '"type": "ai_format_example"')
    const genNumbered = errorsOf(validateFile(AI_PATH, numbered, { sources, theme: settings }))
    check("the generator is told to use blocks for numbered settings", genNumbered.some((i) => /block/i.test(i.message)), genNumbered)

    /* One of the theme's own Liquid sections, placed on the home page with saved content. */
    const home = (theme.pages.find((p) => p.page_key === "home")?.sections ?? []) as unknown as SectionInstance[]
    const pick = home
      .map((s) => ({ s, path: `sections/${s.type}.storelib`, view: sources[`sections/${s.type}.storelib`] ? sectionView(sources[`sections/${s.type}.storelib`]) : null }))
      .map((x) => ({ ...x, id: (x.view?.settings ?? []).map((f) => String((f as { id?: string }).id ?? "")).find((id) => id && typeof (x.s.settings as Record<string, unknown>)?.[id] === "string" && new RegExp(`"id":\\s*"${id}"`).test(sources[x.path] ?? "")) }))
      .find((x) => x.view && x.id)
    if (!pick || !pick.id) throw new Error("no theme section with a saved text setting on the home page")
    const liquid = sources[pick.path]
    check("its own sections are theme Liquid", isCompatSource(liquid) && pick.view?.format === "liquid", pick.path)

    const same = checkSectionSource({ path: pick.path, type: pick.s.type, source: `${liquid}\n`, before: liquid, instances: home, sources, theme: settings, strict: true, slop: false })
    check("a theme section saved as it was passes", same.ok === true, same)

    const renamedId = `${pick.id}_new`
    /* Everywhere the id is written: the schema the panel is made from and any copy the theme's markup keeps. */
    const renamed = liquid.replace(new RegExp(`("id":\\s*)"${pick.id}"`, "g"), `$1"${renamedId}"`).split(`section.settings.${pick.id}`).join(`section.settings.${renamedId}`)
    const caught = checkSectionSource({ path: pick.path, type: pick.s.type, source: renamed, before: liquid, instances: home, sources, theme: settings, strict: true, slop: false })
    check("an edit that renames a setting id is refused, with the id and what the creator would lose", caught.ok === false && caught.feedback.includes(`"${pick.id}"`) && /section/.test(caught.feedback), caught.ok === false ? caught.feedback.slice(0, 500) : caught)

    const undeclared = swap(liquid, "\n</template>", "\n<p>{{ section.settings.never_declared_r84 }}</p>\n</template>")
    const und = checkSectionSource({ path: pick.path, type: pick.s.type, source: undeclared, before: liquid, instances: home, sources, theme: settings, strict: true, slop: false })
    check("an edit that reads a setting the schema does not declare is refused by name", und.ok === false && /never_declared_r84/.test(und.feedback), und)

    const wide = swap(liquid, "\n</template>", "\n<style>\nbody { margin: 0; }\n</style>\n</template>")
    const wideGate = checkSectionSource({ path: pick.path, type: pick.s.type, source: wide, before: liquid, instances: home, sources, theme: settings, strict: true, slop: false })
    const wideNote = checkFirstClass(wide, { before: liquid }).find((n) => n.id === "fc-unscoped")
    check("CSS that styles the whole page is never a refusal on a theme's own section", wideGate.ok === true, wideGate)
    check("it is a note that names the selector and the fix", !!wideNote && wideNote.severity === "warning" && /\{ \.\.\. \}/.test(wideNote.message) && /shopify-section/.test(wideNote.message), wideNote ?? checkFirstClass(wide, { before: liquid }).map((n) => n.id))

    /* The values the creator saved are still read by an edit that keeps its ids. */
    const savedValue = (pick.s.settings as Record<string, unknown>)[pick.id]
    const after = sectionView(`${liquid}\n`)
    check("an edit that keeps its ids leaves the saved value under a setting that still exists", !!after && after.settings.some((f) => (f as { id?: string }).id === pick.id) && typeof savedValue === "string")

    const report = await selfCheckSection({ path: pick.path, type: pick.s.type, source: liquid, sources, theme: settings }, { browser: false })
    check("a theme section is reported as not measured, with the reason, never as clean", report.measured === false && !!report.reason && report.facts.length === 0, report)
    const drawnNew = await selfCheckSection({ path: AI_PATH, type: "ai_format_example", source: aiGood, sources, theme: settings }, { browser: false })
    check("a Storelib section written into that site is drawn with its preset and the theme's settings", drawnNew.facts.length === 0 && drawnNew.reason === "no browser was asked for", drawnNew)
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("The measured self check says numbers")
  // ═══════════════════════════════════════════════════════════════════════
  const BAD = swap(
    swap(GOOD, ".fe__h { margin: 0; color: var(--s-heading);", ".fe__h { margin: 0; width: 900px; color: var(--s-heading);"),
    ".fe__item { border-top: 1px solid var(--s-border); padding-top: 16px; }",
    ".fe__item { border-top: 1px solid var(--s-border); padding-top: 16px; background: #ffffff; }\n.fe__item-p { color: #c9c9c9; }",
  )
  {
    /* The part that needs no browser: measurements in, sentences with their numbers out. */
    const measures: SectionMeasure[] = [
      { width: 390, scrollOverflow: 510, height: 900, items: [{ kind: "overflow", selector: "h2.fe__h", a: 510, text: "What is included" }, { kind: "contrast", selector: "div.fe__item-p", text: "A new lesson every Monday.", a: 1.66, large: false, color: "rgb(201, 201, 201)", background: "rgb(255, 255, 255)" }] },
      { width: 1280, scrollOverflow: 0, height: 700, items: [{ kind: "contrast", selector: "div.fe__item-p", text: "A new lesson every Monday.", a: 1.66, large: false, color: "rgb(201, 201, 201)", background: "rgb(255, 255, 255)" }, { kind: "zero-media", selector: "img", a: 600, b: 0 }] },
    ]
    const facts = factsFromMeasures(measures)
    const over = facts.find((f) => f.kind === "overflow")
    const low = facts.find((f) => f.kind === "contrast")
    check("an overflow is said in pixels, at the width it happened", !!over && /390px/.test(over.message) && /510px/.test(over.message), facts)
    check("a low contrast is said as its ratio against the one it needs", !!low && /1\.66/.test(low.message) && new RegExp(String(READABLE.normal).replace(".", "\\.")).test(low.message), low)
    check("the same fault at both widths is said once", facts.filter((f) => f.kind === "contrast").length === 1)
    check("a picture drawn with no height is a fact too", facts.some((f) => f.kind === "zero-media" && /0px/.test(f.message)), facts)
    check("no fact is an opinion about how it looks", facts.every((f) => !/\b(ugly|generic|boring|bland|beautiful|modern|clean|premium|slop)\b/i.test(f.message)))
    check("template code left on the page is read from the drawn HTML", factsFromHtml("<section><h2>{{ settings.heading }}</h2><p>Some words here</p></section>").some((f) => f.kind === "template"))
    check("and so is a section that draws nothing with its preset", factsFromHtml("<section><div></div></section>").some((f) => f.kind === "empty"))
    check("it is measured at a phone and a laptop", SELF_CHECK_WIDTHS.join(",") === "390,1280")
  }
  {
    /* The real thing: the real renderer, a real browser. Skipped, and said so, where none is installed. */
    const local = process.env.CHROMIUM_PATH || ["/opt/pw-browsers/chromium", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"].find((p) => existsSync(p))
    const exe = local && existsSync(`${local}/chrome-linux/chrome`) ? `${local}/chrome-linux/chrome` : local
    if (!exe || !existsSync(exe)) {
      console.log("  note  no local browser: the browser half of the self check was not run here")
    } else {
      const launch = async () => {
        const puppeteer = (await import("puppeteer-core")).default
        return puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"] }) as never
      }
      const bad = await selfCheckSection({ path: PATH, type: TYPE, source: BAD }, { launch, offline: true, timeoutMs: 40_000 })
      const over = bad.facts.find((f) => f.kind === "overflow")
      const low = bad.facts.find((f) => f.kind === "contrast")
      check("the constructed bad section was drawn and measured", bad.measured === true, bad)
      check("its 900px heading is reported as an overflow at 390, in pixels", !!over && over.width === 390 && (over.value ?? 0) > 400 && /\d+px/.test(over.message), bad.facts)
      check("its pale grey on white is reported as a contrast ratio below 4.5", !!low && (low.value ?? 9) < 2 && /\d\.\d+:1/.test(low.message), bad.facts)
      const words = selfCheckFeedback(bad)
      check("the model is sent those as measurements", /MEASURED IN A BROWSER AT 390 AND 1280/.test(words) && /not opinions/.test(words), words.slice(0, 300))
      const good = await selfCheckSection({ path: PATH, type: TYPE, source: GOOD }, { launch, offline: true, timeoutMs: 40_000 })
      check("the complete section measures clean at both widths", good.measured === true && good.facts.length === 0, good)
      console.log(`  note  measured in ${bad.ms}ms and ${good.ms}ms`)
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("One repair round on what was measured, then what remains is said")
  // ═══════════════════════════════════════════════════════════════════════
  {
    /* A file the gates keep, which the (scripted) measurement says overflows. */
    const WIDE = swap(GOOD, '"default": 32 }', '"default": 40 }')
    const overflow: SelfCheckReport = { measured: true, widths: [390, 1280], facts: factsFromMeasures([{ width: 390, scrollOverflow: 510, height: 900, items: [{ kind: "overflow", selector: "h2.fe__h", a: 510, text: "What is included" }] }]), ms: 1 }
    const clean: SelfCheckReport = { measured: true, widths: [390, 1280], facts: [], ms: 1 }
    const plan = "NAME: Points with picture\nELEMENTS:\n- a heading\nBUILD: a split"

    /* Repaired: the bad file, then the fixed one when the measurement is sent. */
    const sent: ProviderRequest[] = []
    const seen: string[] = []
    const fixed = await writeSection({
      provider: scripted([plan, WIDE, GOOD], sent),
      model: "m",
      prompt: "a list of what is included",
      takenTypes: [],
      takenNames: [],
      userAsked: true,
      selfCheck: async (file) => {
        seen.push(file.source)
        return file.source === WIDE ? overflow : clean
      },
    })
    const fv = fixed.ok ? fixed.value : null
    check("the measurement goes to the model once, with its number", sent.length === 3 && /510px/.test(JSON.stringify(sent[2].turns)), `${sent.length} sends`)
    check("the repaired file is kept and measured again", !!fv && fv.source === GOOD && seen.length === 2 && fv.reviewed === "refined", fv ? `${fv.reviewed} ${seen.length}` : fixed)
    check("and nothing is left to say", !!fv && fv.selfCheck?.measured === true && fv.selfCheck.found === 1 && fv.selfCheck.remaining.length === 0 && fv.selfCheck.note === "", fv?.selfCheck)

    /* Not repaired: the same bad file comes back. One round, no more. */
    const sent2: ProviderRequest[] = []
    const stuck = await writeSection({ provider: scripted([plan, WIDE, WIDE, GOOD], sent2), model: "m", prompt: "a list of what is included", takenTypes: [], takenNames: [], userAsked: true, selfCheck: async () => overflow })
    const sv = stuck.ok ? stuck.value : null
    check("a repair that fixes nothing is not asked for twice", sent2.length === 3, `${sent2.length} sends`)
    check("the section is still delivered, with what remains said plainly", !!sv && sv.selfCheck?.remaining.length === 1 && /^Still to fix: /.test(sv.selfCheck.note) && /510px/.test(sv.selfCheck.note), sv?.selfCheck)
    check("the sentence for the creator has no banned word and no em dash", !!sv && !/\b(unlock|elevate|seamless|powerful|effortlessly|supercharge|transform)\b|[—]/i.test(sv.selfCheck?.note ?? ""))

    /* No browser: said, never passed off as clean. */
    const none = await writeSection({ provider: scripted([plan, GOOD, "OK"]), model: "m", prompt: "a list of what is included", takenTypes: [], takenNames: [], userAsked: true, selfCheck: async () => ({ measured: false, reason: "no browser is available on this server", widths: [390, 1280], facts: [], ms: 1 }) })
    const nv = none.ok ? none.value : null
    check("where no browser can start, the result says it was not measured", !!nv && nv.selfCheck?.measured === false && /Not measured in a browser/.test(nv.selfCheck.note), nv?.selfCheck)
    check("a writer given no self check claims nothing", (await writeSection({ provider: scripted([plan, GOOD]), model: "m", prompt: "a list", takenTypes: [], takenNames: [], review: false, userAsked: true }).then((r) => (r.ok ? r.value.selfCheck : "failed"))) === undefined)
    check("nothing remaining is an empty sentence", remainingSentence(clean) === "" && remainingSentence(null) === "")
  }

  // ═══════════════════════════════════════════════════════════════════════
  section("Which model writes a section (unchanged this round, pinned here)")
  // ═══════════════════════════════════════════════════════════════════════
  {
    const kindOf = (prompt: string, selected: boolean) => classifyIntent(prompt, { selected, bodySections: 3 }).kind
    const open = ["make this section better", "improve this section", "polish this section"]
    check("an open ended ask about a section is not a small edit, so Auto runs it on the stronger model", open.every((p) => autoModel({ kind: kindOf(p, true) }) === AUTO_STRONG_MODEL), open.map((p) => kindOf(p, true)))
    check("so does a change to a section's code, and a new section", autoModel({ kind: "LOCAL_EDIT", codeFocus: true }) === AUTO_STRONG_MODEL && autoModel({ kind: "LOCAL_EDIT", code: true }) === AUTO_STRONG_MODEL)
    check("a reworded heading stays on the smaller one: no cost was added to small edits", autoModel({ kind: kindOf("change the heading to Summer drop", true) }) !== AUTO_STRONG_MODEL)
    check("the site generator writes and repairs its sections on its write model", roleKind("build") === "write" && roleKind("repair") === "write")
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
