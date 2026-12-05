/**
 * ===========================================================================
 *  storelib_run_tests: THE CHECKS, AND ONLY CHECKS THAT HAVE AN ANSWER
 * ===========================================================================
 * An agent that says "done" has to be able to find out whether it is. These
 * are the checks it runs, and every one names a failure with an objective
 * answer and a fix:
 *
 *   compile        the file compiles, every name it reads is declared
 *   wiring         the file works on a real page (lib/storelib-ai/quality.ts
 *                  and integration.ts): no fixed ids, a script that stays in
 *                  its own section, links, pictures and copy the creator can
 *                  edit, products read from the store, a layout a phone fits
 *   render         each section drawn on the server with the draft's values
 *                  and the store's products: what a visitor would read, and
 *                  what came out empty or broken
 *   page-types     every section on the page is a type this site has
 *   page-settings  every setting on the page is one its section declares
 *   contrast       text against its background, 4.5:1 or better
 *   limits         sections per page and blocks per section
 *
 * They are the same functions the save paths run. The write tools refuse a
 * section file that fails compile or wiring, so a file an agent could save
 * is a file these pass; the page checks are what an agent runs after a patch.
 *
 * NOT A TASTE CHECK (round 83). Nothing here judges how a section looks or
 * reads. The shared checkers also carry advice about look (follow the
 * scheme, follow the theme's fonts, add colour settings); a connected agent
 * is not shown it (LOOK_ADVICE), because it decides that itself.
 *
 * No command runs. Nothing here spawns a process, reads the filesystem or
 * reaches the network: an agent's "run the tests" is these functions over
 * this site's rows, and nothing on the host is reachable from it.
 *
 * Pure. tests/agent-mcp.test.ts drives it.
 */

import { validateSection } from "@/lib/storelib-ai/validate"
import { contrastFindings } from "@/lib/website-builder/agent/review"
import { fieldsFor, type ThemeState } from "@/lib/website-builder/agent/operations"
import { schemaOf, type SchemaMap } from "@/lib/website-builder/agent/schemas"
import { LIMITS } from "@/lib/storelib-theme/types"
import type { CheckId } from "@/lib/agent-skills"
import { isStorelibSection, renderStorelibSection } from "@/lib/website-builder/storelib-runtime"
import type { SectionInstance, ThemeSettingsValues } from "@/lib/website-builder/types"

/** The checks by the names a connected agent uses. "wiring" is the shared checkers' "quality"; "render" is this file's own. */
export type ExternalCheck = Exclude<CheckId, "quality"> | "wiring" | "render"

export interface CheckResult {
  check: ExternalCheck
  target: string
  ok: boolean
  /** What failed, one line each, with a line number or section id. */
  problems: string[]
  /** Worth knowing, not a failure. */
  warnings: string[]
}

export const ALL_CHECKS: ExternalCheck[] = ["compile", "wiring", "render", "page-types", "page-settings", "contrast", "limits"]
export const CHECK_NAMES: readonly ExternalCheck[] = ALL_CHECKS

/** A check by name, taking the old "quality" for "wiring". Null for anything else. */
export function checkId(value: unknown): ExternalCheck | null {
  if (value === "quality") return "wiring"
  return (ALL_CHECKS as unknown[]).includes(value) ? (value as ExternalCheck) : null
}

/**
 * Advice about how a section looks, from the shared checkers. Allowed by
 * every one of them ("That is allowed") and never a refusal, so it is noise
 * to a model that was asked to use its own judgement, and it reads as a
 * rule. Left out of what a connected agent is told.
 */
const LOOK_ADVICE = new Set([
  "integration-scheme",
  "integration-colour",
  "integration-font",
  "integration-heading",
  "integration-button",
  "integration-button-hover",
  "integration-spacing",
  "integration-text",
  "hardcoded-colour",
  "no-colour-scheme",
  "advice-colour-settings",
  "advice-rich-heading",
  "advice-rich-body",
])

/** compile and quality for one section file. */
export function checkSectionFile(path: string, source: string, wanted: readonly ExternalCheck[] = ALL_CHECKS): CheckResult[] {
  const type = /^sections\/([a-z0-9_-]+)\.storelib$/.exec(path)?.[1]
  /* The same gate the write tools apply, so a file that tests clean is a file an agent can save. */
  const v = validateSection(source, { path, expectType: type, strict: true })
  const out: CheckResult[] = []
  if (wanted.includes("compile")) {
    out.push({
      check: "compile",
      target: path,
      ok: !(v.ok === false && v.reason === "compile"),
      problems: v.ok === false && v.reason === "compile" ? v.errors.map((e) => `${path}${e.line ? `:${e.line}` : ""} ${e.message}`) : [],
      warnings: [],
    })
  }
  if (wanted.includes("wiring") && !(v.ok === false && v.reason === "compile")) {
    const failed = v.ok === false && v.reason === "quality"
    out.push({
      check: "wiring",
      target: path,
      ok: !failed,
      problems: failed ? v.findings.filter((f) => f.severity === "error").map((f) => `${path}: ${f.message}`) : [],
      warnings: v.ok === true ? v.findings.filter((f) => !LOOK_ADVICE.has(f.id)).map((f) => f.message) : [],
    })
  }
  return out
}

/** The page checks, for one page as it stands (or as a patch left it). */
export function checkPageState(pageKey: string, state: ThemeState, schemas: SchemaMap, wanted: readonly ExternalCheck[] = ALL_CHECKS): CheckResult[] {
  const target = `page ${pageKey}`
  const out: CheckResult[] = []

  if (wanted.includes("page-types")) {
    const unknown = state.sections.filter((s) => !schemaOf(schemas, s.type))
    out.push({
      check: "page-types",
      target,
      ok: unknown.length === 0,
      problems: unknown.map((s) => `[${s.id}] is a "${s.type}" section, and this site has no section of that type. Write sections/${s.type}.storelib or remove it.`),
      warnings: [],
    })
  }

  if (wanted.includes("page-settings")) {
    /**
     * A WARNING, NOT A FAILURE, for a setting the schema no longer declares.
     * A section file that dropped a setting leaves the old value on every
     * page that used it; it does nothing, and it is not the agent's to
     * delete. A value a control cannot take IS a failure: it is what the
     * page tools refuse, so only a hand edit or an old row can have it.
     */
    const problems: string[] = []
    const warnings: string[] = []
    for (const s of state.sections) {
      const fields = schemaOf(schemas, s.type) ? fieldsFor(s.type, schemas) : []
      if (!fields.length) continue
      const byId = new Map(fields.map((f) => [f.id, f]))
      for (const [id, value] of Object.entries(s.settings ?? {})) {
        const f = byId.get(id)
        if (!f) {
          warnings.push(`[${s.id}] ${s.type}: "${id}" is not a setting of this section; it has no effect.`)
          continue
        }
        if ((f.type === "select" || f.type === "radio") && f.options?.length && typeof value === "string" && value !== "") {
          if (!f.options.some((o) => o.value === value)) problems.push(`[${s.id}] ${s.type}: "${id}" is "${value}", which is not one of its choices (${f.options.map((o) => o.value).join(", ")}).`)
        }
        if ((f.type === "range" || f.type === "number") && typeof value === "number") {
          if ((f.min !== undefined && value < f.min) || (f.max !== undefined && value > f.max)) {
            problems.push(`[${s.id}] ${s.type}: "${id}" is ${value}, outside ${f.min ?? "-"} to ${f.max ?? "-"}.`)
          }
        }
      }
    }
    out.push({ check: "page-settings", target, ok: problems.length === 0, problems, warnings: warnings.slice(0, 20) })
  }

  if (wanted.includes("contrast")) {
    const problems: string[] = []
    const all = new Set(state.sections.map((s) => s.id))
    for (const s of state.sections) {
      if (s.hidden || !schemaOf(schemas, s.type)) continue
      /* Every colour the section has, as if just written: the whole page is checked, not only a run's changes. */
      const written = new Set(fieldsFor(s.type, schemas).map((f) => f.id))
      for (const f of contrastFindings(s, state.settings, written, state, all, schemas)) problems.push(`[${s.id}] ${s.type}: ${f.message}`)
    }
    out.push({ check: "contrast", target, ok: problems.length === 0, problems, warnings: [] })
  }

  if (wanted.includes("limits")) {
    const problems: string[] = []
    if (state.sections.length > LIMITS.sectionsPerTemplate) problems.push(`The page has ${state.sections.length} sections; it holds ${LIMITS.sectionsPerTemplate}.`)
    for (const s of state.sections) {
      if ((s.blocks?.length ?? 0) > LIMITS.blocksPerSection) problems.push(`[${s.id}] has ${s.blocks?.length} blocks; a section holds ${LIMITS.blocksPerSection}.`)
    }
    out.push({ check: "limits", target, ok: problems.length === 0, problems, warnings: [] })
  }

  return out
}

/** The results as an agent reads them: a verdict first, then what to fix. */
export function describeResults(results: CheckResult[]): string {
  const failed = results.filter((r) => !r.ok)
  const head = failed.length
    ? `FAILED: ${failed.length} of ${results.length} checks. Fix these, then run storelib_run_tests again.`
    : `PASSED: all ${results.length} checks.`
  const lines = results.map((r) => {
    const mark = r.ok ? "pass" : "FAIL"
    const detail = [...r.problems.map((p) => `    - ${p}`), ...r.warnings.slice(0, 8).map((w) => `    note: ${w}`)]
    return [`  ${mark}  ${r.check}  ${r.target}`, ...detail].join("\n")
  })
  return [head, ...lines].join("\n")
}

/* ── render ─────────────────────────────────────────────────────────── */

const textOf = (html: string) =>
  html
    .replace(/<(script|style|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim()

export interface RenderedSection {
  id: string
  type: string
  ok: boolean
  /** The first words a visitor would read in it. */
  reads: string
  links: number
  images: number
  problems: string[]
  notes: string[]
}

/**
 * ONE SECTION, DRAWN. The same pure function the site and the builder draw
 * with (lib/website-builder/storelib-runtime.ts), so what is read back here
 * is what a visitor would be sent. Null for a section this cannot draw on
 * its own (a built-in drawn by the app, an imported theme's Liquid).
 */
export function renderOne(
  section: SectionInstance,
  theme: Record<string, unknown>,
  sources: Record<string, string>,
  products: { id: string; type: string; settings: Record<string, unknown> }[],
  pageKey: string,
): RenderedSection | null {
  if (!isStorelibSection(section.type, sources)) return null
  const base = { id: section.id, type: section.type }
  try {
    const r = renderStorelibSection(section, theme as unknown as ThemeSettingsValues, { template: pageKey === "home" ? "index" : `page.${pageKey}`, in_editor: false }, sources, products as never)
    if (r.ok === false) {
      return { ...base, ok: false, reads: "", links: 0, images: 0, problems: r.errors.slice(0, 6).map((e) => `${e.file ?? `sections/${section.type}.storelib`}${e.line ? `:${e.line}` : ""} ${e.message}`), notes: [] }
    }
    const html = r.html
    const reads = textOf(html)
    const problems: string[] = []
    const notes: string[] = []
    if (/\{\{|\{%/.test(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ""))) problems.push("Template tags were printed as text ({{ or {% reached the page). A tag is unclosed or sits where the template language does not read it.")
    const emptyImg = (html.match(/<img\b[^>]*\ssrc\s*=\s*""/gi) ?? []).length
    if (emptyImg) problems.push(`${emptyImg === 1 ? "An image is" : `${emptyImg} images are`} drawn with an empty src. Put each behind {% if settings.image %} so an unset picture draws nothing.`)
    const deadLinks = (html.match(/<a\b[^>]*\shref\s*=\s*"(?:#|)"/gi) ?? []).length
    if (deadLinks) notes.push(`${deadLinks} link${deadLinks === 1 ? " goes" : "s go"} nowhere yet (an empty or "#" address): their url settings have no value.`)
    if (!section.hidden && reads === "" && !/<(img|video|iframe|svg|picture|canvas|input|form)\b/i.test(html)) {
      notes.push("It draws nothing a visitor can see with its current settings (an empty store, an unset picture or text, or an editor-only state).")
    }
    return { ...base, ok: problems.length === 0, reads: reads.slice(0, 180), links: (html.match(/<a\b/gi) ?? []).length, images: (html.match(/<img\b/gi) ?? []).length, problems, notes }
  } catch (e) {
    return { ...base, ok: false, reads: "", links: 0, images: 0, problems: [`It could not be drawn: ${e instanceof Error ? e.message.slice(0, 200) : "an error while rendering"}.`], notes: [] }
  }
}

/** The render check over a list of sections, with what each drew kept for the answer. */
export function renderChecks(
  target: string,
  sections: SectionInstance[],
  theme: Record<string, unknown>,
  sources: Record<string, string>,
  products: { id: string; type: string; settings: Record<string, unknown> }[],
  pageKey: string,
): (CheckResult & { rendered: RenderedSection[] })[] {
  const rendered = sections.filter((s) => !s.hidden).map((s) => renderOne(s, theme, sources, products, pageKey)).filter((r): r is RenderedSection => r !== null)
  return [
    {
      check: "render",
      target,
      ok: rendered.every((r) => r.ok),
      problems: rendered.flatMap((r) => r.problems.map((p) => `[${r.id}] ${r.type}: ${p}`)),
      warnings: rendered.flatMap((r) => r.notes.map((n) => `[${r.id}] ${r.type}: ${n}`)),
      rendered,
    },
  ]
}

/**
 * The results as JSON for a connected agent: the verdict, each failure with
 * what to fix, and with `full` every check by name and what the render drew.
 */
export function resultsView(results: CheckResult[], opts: { full?: boolean } = {}): Record<string, unknown> {
  const failed = results.filter((r) => !r.ok)
  const notes = results.flatMap((r) => r.warnings.slice(0, 8).map((w) => `${r.check} ${r.target}: ${w}`)).slice(0, 20)
  const rendered = results.flatMap((r) => (r as CheckResult & { rendered?: RenderedSection[] }).rendered ?? [])
  return {
    passed: failed.length === 0,
    ran: results.map((r) => `${r.check} ${r.target}: ${r.ok ? "pass" : "FAIL"}`),
    ...(failed.length ? { failed: failed.map((r) => ({ check: r.check, target: r.target, problems: r.problems.slice(0, 20) })), next: "Fix what each problem names, then run storelib_run_tests again." } : {}),
    ...(notes.length ? { notes } : {}),
    ...(opts.full && rendered.length ? { rendered: rendered.map((r) => ({ section_id: r.id, type: r.type, reads: r.reads, links: r.links, images: r.images })) } : {}),
  }
}
