/**
 * ===========================================================================
 *  A SECTION CHECKS ITSELF: DRAWN WITH ITS PRESET AT 390 AND 1280, MEASURED
 *  (round 84)
 * ===========================================================================
 * After a section is written, and before anybody is told it is done, it is
 * drawn the way it will arrive on a page: by the real renderer
 * (../storelib-runtime.ts, through ./page-document.ts), with its own preset
 * and this site's theme settings. Then, where a browser can start, it is
 * opened at a phone's width and a laptop's and measured
 * (./section-measure.ts).
 *
 * What comes back is a list of facts with their numbers, and whether the
 * browser half ran. A check that could not be done says so: `measured` is
 * false with the reason, never an empty list passed off as clean.
 *
 * The caller gives the model ONE round to repair what was found, measures
 * again, and says plainly what remains (./write-section.ts).
 *
 * A theme's own Liquid section (a site made from a Storelib template) is
 * drawn by the theme engine with the whole theme around it, which this
 * cannot do for one file: it is reported as not measured. A Storelib section
 * written INTO such a site is measured like any other.
 */
import { compileSection } from "@/lib/storelib-theme/storelib/compile"
import { isCompatSource } from "@/lib/storelib-theme/compat/theme"
import { instanceFromSchema } from "../ai-placement"
import { renderStorelibSection } from "../storelib-runtime"
import type { SectionInstance, ThemeSettingsValues } from "../types"
import { composePageDocument } from "./page-document"
import { SECTION_MEASURE_SCRIPT, SELF_CHECK_WIDTHS, describeFacts, factsFromHtml, factsFromMeasures, type SectionFact, type SectionMeasure } from "./section-measure"

export interface SelfCheckInput {
  /** sections/<type>.storelib */
  path: string
  type: string
  source: string
  /** Every other file of the theme, so a section that holds theme blocks or snippets finds them. */
  sources?: Record<string, string>
  /** This site's theme settings. */
  theme?: Record<string, unknown> | null
  /** Draw this placed section instead of the preset: an edit is checked with the creator's own content. */
  instance?: SectionInstance
}

export interface SelfCheckReport {
  /** Whether a browser drew and measured it. False: only what the drawn HTML says was checked. */
  measured: boolean
  /** Why not, in plain words, when `measured` is false. */
  reason?: string
  widths: number[]
  facts: SectionFact[]
  ms: number
}

type Page = {
  setViewport: (v: { width: number; height: number; deviceScaleFactor: number; isMobile: boolean; hasTouch: boolean }) => Promise<void>
  setContent: (html: string, o: { waitUntil: "domcontentloaded" | "load"; timeout: number }) => Promise<unknown>
  evaluate: (script: string) => Promise<unknown>
  emulateMediaFeatures: (f: { name: string; value: string }[]) => Promise<void>
  setJavaScriptEnabled?: (on: boolean) => Promise<void>
}
type Browser = { newPage: () => Promise<Page>; close: () => Promise<void> }

export interface SelfCheckOptions {
  /** Tests hand in their own browser. Absent: the one every cover is taken with (../cover-shot.ts). */
  launch?: () => Promise<Browser>
  /** false: only the drawn HTML is read (no browser is started). */
  browser?: boolean
  timeoutMs?: number
  /** Leave the theme's web fonts out of the document (a test with no network). */
  offline?: boolean
}

/** Whether the section reads the store, the blog or the page's own data: drawn here without them, it may rightly show nothing. */
const READS_STORE = /\b(products|collection|collections|blog|article|page\.product|reviews)\b|_picker"|_list"/

/** The section as one HTML document, drawn by the real renderer with its preset. Pure. */
export function sectionDocument(input: SelfCheckInput): { ok: true; html: string; sectionHtml: string; instance: SectionInstance } | { ok: false; facts: SectionFact[] } {
  if (isCompatSource(input.source)) return { ok: false, facts: [] }
  const compiled = compileSection(input.source, { file: input.path, expectType: input.type })
  if (compiled.ok === false) {
    return { ok: false, facts: [{ kind: "template", message: `${input.path} does not compile: ${compiled.errors.slice(0, 3).map((e) => `${e.line ? `line ${e.line}: ` : ""}${e.message}`).join("; ")}` }] }
  }
  const instance = input.instance ?? instanceFromSchema(`${input.type}-check`, input.type, compiled.value.schema as never)
  const sources = { ...(input.sources ?? {}), [input.path]: input.source }
  const theme = (input.theme ?? {}) as Record<string, unknown>
  const doc = composePageDocument({ sections: [instance], settings: theme }, sources)
  if (doc.failed.length || !doc.drawn.length) {
    const why = doc.failed[0]?.error ?? "the renderer drew nothing"
    return { ok: false, facts: [{ kind: "template", message: `Drawing the section with its preset failed: ${why}. Make the template handle its own default values.` }] }
  }
  let sectionHtml = ""
  try {
    /* As a visitor gets it: an editor-only placeholder is not content. */
    const live = renderStorelibSection(instance, theme as unknown as ThemeSettingsValues, { template: "index", in_editor: false }, sources)
    sectionHtml = live.ok ? live.html : ""
  } catch {
    sectionHtml = ""
  }
  return { ok: true, html: doc.html, sectionHtml, instance }
}

/** Draw one section with its preset, and measure it at 390 and 1280 where a browser can start. Never throws. */
export async function selfCheckSection(input: SelfCheckInput, opts: SelfCheckOptions = {}): Promise<SelfCheckReport> {
  const t0 = Date.now()
  const widths = [...SELF_CHECK_WIDTHS]
  if (isCompatSource(input.source)) {
    return { measured: false, reason: "a theme's own section is drawn by the theme engine with the whole theme around it", widths, facts: [], ms: Date.now() - t0 }
  }
  const doc = sectionDocument(input)
  if (doc.ok === false) return { measured: false, reason: "it could not be drawn", widths, facts: doc.facts, ms: Date.now() - t0 }
  const facts: SectionFact[] = factsFromHtml(doc.sectionHtml, { readsStore: READS_STORE.test(input.source) })
  if (opts.browser === false) return { measured: false, reason: "no browser was asked for", widths, facts, ms: Date.now() - t0 }

  const html = opts.offline ? doc.html.replace(/<link rel="stylesheet"[^>]*>/g, "") : doc.html
  const timeoutMs = opts.timeoutMs ?? 25_000
  let browser: Browser | null = null
  const work = (async (): Promise<SectionMeasure[]> => {
    const start = opts.launch ?? (async () => (await import("../cover-shot")).launch() as unknown as Promise<Browser>)
    browser = await start()
    const page = await browser.newPage()
    /* Measured at rest: the section's own script runs in a sandbox on the live page, and an entrance animation is not an empty section. */
    await page.setJavaScriptEnabled?.(false).catch(() => undefined)
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]).catch(() => undefined)
    const measures: SectionMeasure[] = []
    for (const width of widths) {
      const phone = width < 600
      await page.setViewport({ width, height: phone ? 844 : 800, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone })
      await page.setContent(html, { waitUntil: opts.offline ? "domcontentloaded" : "load", timeout: 10_000 }).catch(() => undefined)
      await Promise.race([page.evaluate("document.fonts && document.fonts.ready.then(() => true)").catch(() => undefined), new Promise((r) => setTimeout(r, 2_500))])
      measures.push((await page.evaluate(SECTION_MEASURE_SCRIPT)) as SectionMeasure)
    }
    return measures
  })()
  try {
    const measures = await Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("the browser ran out of time")), timeoutMs))])
    return { measured: true, widths, facts: [...facts, ...factsFromMeasures(measures)], ms: Date.now() - t0 }
  } catch (thrown) {
    const reason = thrown instanceof Error ? thrown.message.replace(/\s+/g, " ").slice(0, 120) : "no browser could start"
    return { measured: false, reason: /Could not find|ENOENT|executable|spawn|launch/i.test(reason) ? "no browser is available on this server" : reason, widths, facts, ms: Date.now() - t0 }
  } finally {
    const open = browser as Browser | null
    await open?.close().catch(() => undefined)
    work.then(() => (browser as Browser | null)?.close().catch(() => undefined)).catch(() => undefined)
  }
}

/** What the model is sent once, to repair: the facts, and what they were measured with. */
export function selfCheckFeedback(report: SelfCheckReport): string {
  if (!report.facts.length) return ""
  const how = report.measured ? `DRAWN WITH ITS PRESET AND MEASURED IN A BROWSER AT ${report.widths.join(" AND ")} PX WIDE` : "DRAWN WITH ITS PRESET"
  return `${how}. These are measurements, not opinions:\n${describeFacts(report.facts)}`
}

/** One plain sentence for the creator about what a repair round did not fix. Empty when nothing remains. */
export function remainingSentence(report: SelfCheckReport | null): string {
  if (!report || !report.facts.length) return ""
  const first = report.facts[0].message.split(/(?<=\.)\s/)[0]
  const more = report.facts.length - 1
  return `Still to fix: ${first}${more > 0 ? ` (and ${more} more)` : ""}`
}
