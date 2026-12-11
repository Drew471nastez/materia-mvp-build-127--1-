/**
 * ===========================================================================
 *  ASKED TO CHANGE SOMETHING, IT CHANGES SOMETHING OR SAYS WHY NOT (round 83)
 * ===========================================================================
 * The owner: "I told it 'make this section better' and it did nothing. I told
 * it to do something and it did nothing."
 *
 * What was happening, each one measured in tests/ask-ai-acts-r83.test.ts:
 *
 *   PROSE AND NO TOOL CALL   the model answered "I tightened the heading" and
 *                            called nothing. The loop took a reply with no
 *                            tool call as the end of the run and reported it
 *                            as a success with that sentence as the reply.
 *   A PATCH THAT MISSED      edit_section_code whose find was not in the file
 *                            is refused (rightly), the model then closed with
 *                            "Done", and the run was a success with no change.
 *   A WRITE OF THE SAME      update_section with the values the section
 *   VALUES                   already had counted as an operation, so the
 *                            reply's first line read "Edited: Hero".
 *   A QUESTION BACK          "make it better" on a built in section was
 *                            answered with "Make an editable copy?".
 *
 * So the draft is compared before and after, on the server, every run: the
 * sections, the theme settings and the files the run may touch. A run that
 * was asked for a change and made none is sent back ONCE with a direct
 * instruction (what it said, what refused it, which section to act on), and
 * if there is still no difference the creator is told what happened in a
 * sentence or two. Never "Done".
 *
 * And the reply's second line is read off that same difference: which
 * settings, how many blocks, which file. What was changed, not what the model
 * says it changed.
 *
 * Pure: no database, no provider.
 */
import type { ThemeState } from "./operations"
import type { Intent } from "./intent"
import type { BlockInstance, SectionInstance } from "../types"

/* ── is it a request to change something ─────────────────────────────── */

const QUESTION_WORD = /^(?:what|why|how|who|where|when|which|is|are|was|were|does|do|did|should|tell me|explain|show me how)\b/i
const POLITE_ASK = /^(?:please\s+)?(?:can|could|would|will)\s+you\b/i
const CHANGE_VERB =
  /\b(make|change|add|remove|delete|hide|show|build|create|design|redesign|rebuild|set|put|move|rewrite|write|fix|update|replace|turn|give|improve|polish|upgrade|tidy|clean|simplify|tighten|shorten|lengthen|swap|use|try|restyle|rework|redo|reorder|rearrange|centre|center|align|increase|decrease|reduce|enlarge|shrink|duplicate|rename|translate|insert|include|recolou?r|animate|code)\b/i

/**
 * "MAKE THIS BETTER", "IMPROVE THIS", "MAKE IT LOOK NICER", "FIX THIS SECTION":
 * no named thing to change, only that it should be better. The model decides
 * what and acts; it never asks what was meant.
 */
const NAMES_A_THING =
  /\b(heading|headline|title|subtitle|text|copy|button|colou?rs?|background|font|image|photo|picture|logo|link|spacing|padding|margin|layout|columns?|grid|animation|price|border|shadow|icon|menu|video|form|width|height|size|align\w*)\b/i
const LEAD = /^(?:please\s+)?(?:can you\s+|could you\s+)?(?:just\s+)?/i
const VAGUE_VERB = /^(?:improve|polish|upgrade|enhance|refine|fix up|clean up|tidy up|spruce up|level up)\b/i
const VAGUE_END =
  /\b(better|nicer|good|great|cooler|prettier|cleaner|pop|stand out|more (?:professional|modern|premium|polished|interesting|appealing|attractive|beautiful)|look (?:good|better|nice|nicer|great|right|professional)|something (?:with|about))\b/i

export function isVagueAsk(prompt: string): boolean {
  const text = prompt.replace(/\s+/g, " ").trim()
  if (!text || text.length > 90) return false
  if (NAMES_A_THING.test(text)) return false
  const rest = text.replace(LEAD, "")
  if (VAGUE_VERB.test(rest)) return true
  return /^(?:make|do)\b/i.test(rest) && VAGUE_END.test(rest)
}

/**
 * Whether the words ask for something to be changed. A question, a greeting
 * and a thank you do not, and are answered in words as they always were.
 */
export function asksForChange(prompt: string, intent: Intent | null | undefined, ctx: { images?: number; aim?: "edit" | "new" | "replace" | null } = {}): boolean {
  const text = prompt.replace(/\s+/g, " ").trim()
  if (intent?.kind === "QUESTION") return false
  if (ctx.aim === "new" || ctx.aim === "replace") return true
  if (!text) return (ctx.images ?? 0) > 0
  if (POLITE_ASK.test(text)) return CHANGE_VERB.test(text)
  if (QUESTION_WORD.test(text)) return false
  if (intent && intent.kind !== "LOCAL_EDIT" && intent.kind !== "CONTENT_CHANGE" && intent.kind !== "STYLE_CHANGE") return true
  if (CHANGE_VERB.test(text) || isVagueAsk(text) || /\b(bigger|smaller|darker|lighter|bolder|wider|narrower|tighter|more|less)\b/i.test(text)) return true
  return otherLanguageAsk(text)
}

/*
  ROUND 89: A CHANGE ASKED FOR IN ANOTHER LANGUAGE. The verbs above are English, so "Rends le titre plus grand" or
  "Haz el título más grande" was never held to a change: the model's "J'ai agrandi le titre", with no tool called,
  was reported as done. Words that are not English are read by their shape instead: a question (a question mark,
  or Spanish's opening one) and a short thank you, greeting or word of praise are answers; anything else asks for
  a change. English keeps the rules above, so a short English reply ("Looks great") is never pushed to act.
*/
const ENGLISH_WORD = /\b(?:the|this|that|these|those|my|your|our|please|it|its|is|are|was|and|with|of|to|be|for|from|can|you|i|me|we|looks?|good|great|nice|ok|okay|cool|perfect|thanks?|hi|hello|hey|yes|no)\b/i
const NOT_ASCII_LETTER = /[^\u0000-\u007f]/
const OTHER_QUESTION = /[?？]|^¿/
const THANKS_OR_PRAISE = /(?:merci|gracias|danke|grazie|obrigad|bedankt|dank je|tack|dzięki|спасибо|ありがとう|谢谢|謝謝|감사|bonjour|salut|hola|hallo|ciao|olá|ola|hej|привет|こんにちは|你好|안녕|parfait|perfecto|perfekt|perfetto|perfeito|génial|genial|super|très bien|muy bien|sehr gut|molto bene|muito bem|bravo|joli|bonito|schön|bello|bom|bueno)/i

function otherLanguageAsk(text: string): boolean {
  const foreign = NOT_ASCII_LETTER.test(text.replace(/[\p{P}\p{S}\s]/gu, "")) || (!ENGLISH_WORD.test(text) && text.split(/\s+/).length >= 3)
  if (!foreign) return false
  if (OTHER_QUESTION.test(text)) return false
  if (THANKS_OR_PRAISE.test(text) && text.split(/\s+/).length <= 4) return false
  return true
}

/** Said to the model beside an open ended request with a section in hand. */
export const DECIDE_AND_ACT = `DECIDE AND ACT. The request is open ended on purpose: the creator wants this to be better and trusts you to see how. This overrides "change only what they asked for": what they asked for is your judgement. Do not ask what they mean, do not list options, and do not answer with advice. Read what it is about (the open section; with none open, the section it names or the page), pick the two to four changes that would most improve it for this business (a heading and copy that say something specific, a clearer order of importance, spacing and alignment, a call to action that is missing or weak, a layout that fits what it holds, how it reads on a phone), and make them now with the edit tools: its settings and blocks where they cover it, its code where they do not. Nothing about the house style, the references or the design rules is a reason to leave it as it is. When you are done, say in one or two sentences exactly what you changed.`

/* ── what a refused write was refused for, in words for the creator ──── */

export type RefusalKind = "patch" | "compile" | "checks" | "locked" | "builtin" | "save" | "other"

export interface Refusal {
  tool: string
  kind: RefusalKind
  /** The first thing the tool said, for the model's second try. */
  detail: string
}

/** For a refusal whose kind the caller does not already know, read off what the tool said. */
export function refusalKind(output: string): RefusalKind {
  const text = output.slice(0, 600)
  if (/only section you may change|Only the open section may change|follows your last change/i.test(text)) return "locked"
  if (/built in file|drawn by Storelib itself|no source for/i.test(text)) return "builtin"
  if (/the text to find is not in the file|in the file more than once|edits change nothing|needs find and replace|nothing to find/i.test(text)) return "patch"
  return "other"
}

const REFUSAL_WORDS: Record<RefusalKind, string> = {
  patch: "its edit did not match the section's code",
  compile: "the code it wrote did not compile",
  checks: "the code it wrote did not pass Storelib's checks",
  locked: "the change needed something outside the selected section, and this edit is limited to it",
  builtin: "this section is drawn by Storelib and the change needs its code",
  save: "the new code could not be saved",
  other: "the edit was refused",
}

const firstSentence = (text: string, max = 220): string => {
  const clean = text.replace(/\s+/g, " ").trim()
  const cut = clean.split(/(?<=[.!?])\s/)[0] ?? clean
  return cut.length > max ? `${cut.slice(0, max - 1).trimEnd()}…` : cut
}

/** A closing sentence that reports a change: "I tightened the heading", "Updated the colours", "Done". */
const CLAIMS_WORK =
  /^(?:done\b|all set\b|finished\b|sure\b|ok(?:ay)?\b)|\b(?:i(?:'ve| have)?|we(?:'ve| have)?)\s+(?:just\s+|now\s+)?(?:changed|updated|added|made|rewrote|rewritten|improved|set|moved|removed|replaced|tightened|polished|redesigned|rebuilt|created|built|adjusted|increased|reduced|swapped|refined|cleaned|fixed|restyled|reworked|edited|applied|gave|given)\b|^(?:changed|updated|added|made|rewrote|improved|set|moved|removed|replaced|tightened|polished|redesigned|rebuilt|created|built|adjusted|fixed|restyled|reworked|edited|applied)\b|\b(?:has|have) been (?:changed|updated|added|improved|redesigned|rewritten|applied)\b|\bis now\b|\bnow (?:has|reads|uses|shows)\b/i

export function claimsWork(said: string): boolean {
  return CLAIMS_WORK.test(said.replace(/\s+/g, " ").trim())
}

/** A closing sentence that says why not: "I could not: this section has no heading", "There is no button here to move". */
const GIVES_REASON =
  /^(?:i (?:could not|couldn't|can't|cannot|was unable|am unable|did not|didn't)\b|unable to\b|there (?:is|are) no\b|(?:this|that|it|the [a-z ]{1,40}?) (?:has no|have no|does not|doesn't|do not|cannot|can't|is not|isn't|already)\b|no [a-z ]{1,30} (?:to|was|is|were)\b|nothing (?:to|here)\b)/i

export function givesReason(said: string): boolean {
  const text = said.replace(/\s+/g, " ").trim()
  return GIVES_REASON.test(text) && !claimsWork(text)
}

/**
 * THE ONE PUSH. What the model reads when it closed a run that changed
 * nothing: what it said, what refused it, and where to act.
 */
export function actNote(opts: { said: string; target?: string | null; refusal?: Refusal | null; vague?: boolean; canCode?: boolean }): string {
  const said = opts.said.replace(/\s+/g, " ").trim().slice(0, 600)
  const lines = [
    "NOTHING HAS CHANGED. The page, the theme settings and every file are exactly as they were when this request arrived, so the creator is looking at the same thing they asked you to change.",
    said ? `You wrote: "${said}". Words do not change the page. Do that now, with the edit tools.` : "You replied without calling a tool. Make the change now, with the edit tools.",
    opts.target ? `Act on ${opts.target}.` : "",
    opts.refusal
      ? opts.refusal.kind === "patch"
        ? `Your ${opts.refusal.tool.replace(/_/g, " ")} did not match the file, so it saved nothing. Read the file again (read_section_code) and send the edit with a find copied exactly from it, or send the whole file with write_section_code.`
        : `Your last write was refused: ${firstSentence(opts.refusal.detail, 300)} Fix exactly that and send it again, or make the change another way (settings and blocks instead of code, or the other way round).`
      : "",
    opts.vague ? "The request is open ended: choose the improvements yourself and make them. Do not ask what they mean." : "",
    opts.canCode
      ? "Settings and blocks: update_section, update_block, add_block, move_block. Markup, layout, CSS or motion: edit_section_code on the section's own file (copy_section_to_code first for a built in section; no need to ask)."
      : "Use update_section, update_block, add_block and the other write tools.",
    "Only if it truly cannot be done here, reply with one sentence that starts \"I could not\" and says the exact reason. Do not say it is done unless a tool call changed something.",
  ]
  return lines.filter(Boolean).join("\n")
}

/**
 * WHAT THE CREATOR IS TOLD WHEN NOTHING CHANGED, in one or two sentences:
 * that nothing changed, and why. Never the model's claim that it did.
 */
export function nothingChanged(opts: { said: string; refusal?: Refusal | null; pushed: boolean }): string {
  const said = opts.said.replace(/\s+/g, " ").trim()
  if (opts.refusal) {
    const why = REFUSAL_WORDS[opts.refusal.kind]
    const tail = opts.refusal.kind === "locked" ? "Clear the section lock and send it again." : "Send it again, or say exactly what to change."
    return `Nothing was changed. Storelib AI tried, but ${why}${opts.pushed ? ", and a second try did not get through either" : ""}. ${tail}`
  }
  if (said && givesReason(said)) return `Nothing was changed. ${firstSentence(said)}`
  return `Nothing was changed. Storelib AI described a change but did not make it${opts.pushed ? ", even when asked a second time" : ""}. Send it again, or say exactly what to change.`
}

/* ── the draft, before and after ─────────────────────────────────────── */

export interface SectionChange {
  id: string
  name: string
  /** Setting ids whose value differs. */
  settings: string[]
  blocksAdded: number
  blocksRemoved: number
  blocksChanged: number
  blocksMoved: boolean
  renamed: boolean
  hidden: boolean | null
  /** Its type changed (an editable copy of a built in one). */
  retyped: boolean
  /** Its file was rewritten. */
  code: boolean
}

export interface DraftDiff {
  added: { id: string; name: string; after: string | null }[]
  removed: { id: string; name: string }[]
  moved: { id: string; name: string }[]
  changed: SectionChange[]
  /** Theme setting keys whose value differs. */
  theme: string[]
  /** Files whose text differs, by path. */
  files: string[]
  any: boolean
}

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  try {
    return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  } catch {
    return false
  }
}

function flat(blocks: readonly BlockInstance[] | undefined, out: Map<string, BlockInstance> = new Map(), prefix = ""): Map<string, BlockInstance> {
  for (const b of blocks ?? []) {
    const key = `${prefix}${b.id}`
    out.set(key, b)
    flat(b.blocks, out, `${key}/`)
  }
  return out
}

const isChrome = (s: SectionInstance) => s.type === "header" || s.type === "footer" || !!s.group

/**
 * The difference between the draft the request arrived with and the draft the
 * run leaves. `ignore` are theme setting keys that are notes, not a change
 * anybody sees (the project's memory).
 */
export function diffDraft(opts: {
  before: ThemeState
  after: ThemeState
  sourcesBefore?: Record<string, string>
  sourcesAfter?: Record<string, string>
  name: (s: SectionInstance) => string
  ignore?: readonly string[]
}): DraftDiff {
  const { before, after, name } = opts
  const was = new Map(before.sections.map((s) => [s.id, s]))
  const now = new Map(after.sections.map((s) => [s.id, s]))
  const filesBefore = opts.sourcesBefore ?? {}
  const filesAfter = opts.sourcesAfter ?? {}
  const files = [...new Set([...Object.keys(filesBefore), ...Object.keys(filesAfter)])].filter((p) => (filesBefore[p] ?? null) !== (filesAfter[p] ?? null)).sort()
  const rewritten = new Set(files.map((p) => /^sections\/(.+)\.storelib$/.exec(p)?.[1]).filter((t): t is string => !!t))

  const added: DraftDiff["added"] = []
  after.sections.forEach((s, at) => {
    if (was.has(s.id)) return
    const prev = [...after.sections.slice(0, at)].reverse().find((x) => !isChrome(x) && was.has(x.id))
    added.push({ id: s.id, name: name(s), after: prev ? name(prev) : null })
  })
  const removed = before.sections.filter((s) => !now.has(s.id)).map((s) => ({ id: s.id, name: name(s) }))

  /* Moved: its place among the sections that were there before and still are. */
  const keptBefore = before.sections.filter((s) => now.has(s.id)).map((s) => s.id)
  const keptAfter = after.sections.filter((s) => was.has(s.id)).map((s) => s.id)
  const moved: DraftDiff["moved"] = []
  if (!same(keptBefore, keptAfter)) {
    for (const id of keptAfter) {
      const a = keptBefore.indexOf(id)
      const b = keptAfter.indexOf(id)
      const prevBefore = keptBefore[a - 1] ?? null
      const prevAfter = keptAfter[b - 1] ?? null
      if (prevBefore !== prevAfter && moved.length < 6) moved.push({ id, name: name(now.get(id)!) })
    }
  }

  const changed: SectionChange[] = []
  for (const s of after.sections) {
    const old = was.get(s.id)
    if (!old) continue
    const keys = [...new Set([...Object.keys(old.settings ?? {}), ...Object.keys(s.settings ?? {})])]
    const settings = keys.filter((k) => !same(old.settings?.[k], s.settings?.[k]))
    const a = flat(old.blocks)
    const b = flat(s.blocks)
    let blocksAdded = 0
    let blocksRemoved = 0
    let blocksChanged = 0
    for (const [key, block] of b) {
      const prior = a.get(key)
      if (!prior) blocksAdded++
      else if (!same(prior.settings, block.settings) || prior.type !== block.type || !!prior.hidden !== !!block.hidden) blocksChanged++
    }
    for (const key of a.keys()) if (!b.has(key)) blocksRemoved++
    const order = (m: Map<string, BlockInstance>, other: Map<string, BlockInstance>) => [...m.keys()].filter((k) => other.has(k))
    const blocksMoved = !same(order(a, b), order(b, a))
    const change: SectionChange = {
      id: s.id,
      name: name(s),
      settings,
      blocksAdded,
      blocksRemoved,
      blocksChanged,
      blocksMoved,
      renamed: (old.name ?? "") !== (s.name ?? "") || (old.label ?? "") !== (s.label ?? ""),
      hidden: !!old.hidden !== !!s.hidden ? !!s.hidden : null,
      retyped: old.type !== s.type,
      code: rewritten.has(s.type) && old.type === s.type,
    }
    if (settings.length || blocksAdded || blocksRemoved || blocksChanged || blocksMoved || change.renamed || change.hidden !== null || change.retyped || change.code) changed.push(change)
  }

  const ignore = new Set(opts.ignore ?? [])
  const themeKeys = [...new Set([...Object.keys(before.settings ?? {}), ...Object.keys(after.settings ?? {})])]
  const theme = themeKeys.filter((k) => !ignore.has(k) && !same(before.settings?.[k], after.settings?.[k])).sort()

  const any = added.length > 0 || removed.length > 0 || moved.length > 0 || changed.length > 0 || theme.length > 0 || files.length > 0
  return { added, removed, moved, changed, theme, files, any }
}

/* ── the sections it changed, by id ───────────────────────────────────── */

/**
 * THE SECTIONS THE DIFFERENCE NAMES THAT ARE STILL ON THE PAGE, each with
 * its id (round 84): the ones added, the ones changed, the ones only moved.
 * The chat's summary makes each a way to its section, and a name alone does
 * not find it when two sections share one, when the creator renamed it, or
 * when the name the run used is the type's and the sidebar's is not. At most
 * `max`; a section removed has nowhere to go and is left out.
 */
export function diffTargets(diff: DraftDiff, max = 8): { id: string; name: string }[] {
  const out: { id: string; name: string }[] = []
  const take = (id: string, name: string) => {
    if (id && name && !out.some((t) => t.id === id)) out.push({ id, name })
  }
  for (const a of diff.added) take(a.id, a.name)
  for (const c of diff.changed) take(c.id, c.name)
  for (const m of diff.moved) take(m.id, m.name)
  return out.slice(0, max)
}

/* ── the difference, in a few plain words ─────────────────────────────── */

const list = (items: string[], max = 4): string => {
  const shown = items.slice(0, max)
  const more = items.length - shown.length
  if (more > 0) shown.push(`${more} more`)
  if (shown.length <= 1) return shown.join("")
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`
}

const plain = (id: string) => id.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim()
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`

/**
 * What changed, from the difference: "Hero: heading, button label and
 * padding top. FAQ: 2 blocks added." At most `max` parts, so it stays a line.
 * `label` gives a setting's name as the sidebar shows it.
 */
export function describeDiff(diff: DraftDiff, opts: { label?: (sectionId: string, settingId: string) => string | null | undefined; themeLabel?: (id: string) => string | null | undefined; max?: number } = {}): string {
  const parts: string[] = []
  for (const a of diff.added) parts.push(`Added ${a.name}${a.after ? ` after ${a.after}` : ""}`)
  for (const c of diff.changed) {
    const bits: string[] = []
    if (c.settings.length) bits.push(list(c.settings.map((k) => (opts.label?.(c.id, k) || plain(k)).toLowerCase())))
    if (c.blocksAdded) bits.push(`${count(c.blocksAdded, "block")} added`)
    if (c.blocksRemoved) bits.push(`${count(c.blocksRemoved, "block")} removed`)
    if (c.blocksChanged) bits.push(`${count(c.blocksChanged, "block")} changed`)
    if (c.blocksMoved && !c.blocksAdded && !c.blocksRemoved) bits.push("blocks reordered")
    if (c.code) bits.push("its code")
    if (c.retyped) bits.push("now an editable copy")
    if (c.hidden !== null) bits.push(c.hidden ? "hidden" : "shown again")
    if (c.renamed && !bits.length) bits.push("renamed")
    if (bits.length) parts.push(`${c.name}: ${bits.join("; ")}`)
  }
  const justMoved = diff.moved.filter((m) => !diff.changed.some((c) => c.id === m.id))
  if (justMoved.length) parts.push(`Moved ${list(justMoved.map((m) => m.name), 3)}`)
  if (diff.removed.length) parts.push(`Removed ${list(diff.removed.map((r) => r.name), 3)}`)
  if (diff.theme.length) parts.push(`Theme: ${list(diff.theme.map((k) => (opts.themeLabel?.(k) || plain(k)).toLowerCase()))}`)
  /* A file nobody on this page draws (a new type not placed, the theme's settings schema). */
  const loose = diff.files.filter((p) => {
    const type = /^sections\/(.+)\.storelib$/.exec(p)?.[1]
    return !type || (!diff.changed.some((c) => c.code || c.retyped) && !diff.added.length)
  })
  if (loose.length && !parts.length) parts.push(`Rewrote ${list(loose.map((p) => p.replace(/^sections\/|\.storelib$/g, "")), 3)}`)
  const max = opts.max ?? 4
  const shown = parts.slice(0, max)
  if (parts.length > max) shown.push(`${parts.length - max} more`)
  return shown.length ? `${shown.join(". ")}.` : ""
}
