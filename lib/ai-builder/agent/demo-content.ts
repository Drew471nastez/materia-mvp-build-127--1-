/**
 * ===========================================================================
 *  A SITE FROM A TEMPLATE SAYS NONE OF THE TEMPLATE'S SAMPLE WORDS
 * ===========================================================================
 * Round 83. A template arrives with sample copy on every page ("Train with
 * the best", a sample coach's bio, sample class names). The old engine held
 * a site to this with a likeness score against the template, which also
 * judged its layout and colours; that part is gone. What stays is a fact a
 * visitor can read: words that were in the template when the job started and
 * are still on a page are somebody else's words.
 *
 *   demoState   every phrase of three words or more the site holds when the
 *               job starts, hashed (no text is kept in the checkpoint)
 *   demoLeft    which of them a visible section still says, and where
 *   demoIssues  the same as issues: errors on home, the frame and the pages
 *               a visitor navigates to; warnings on the platform's templates
 *               (product, cart, search...), whose labels are often right as
 *               they are
 *
 * Pure. No taste in it: it never asks how a section looks.
 */
import { copyPhrases } from "../novelty"
import type { ValidationIssue } from "../types"
import type { StoredPage } from "./ports"
import { isMainPage } from "./site-plan"

export interface DemoState {
  /** The template's name, for messages. */
  name: string
  /** Hashes of the sample phrases. */
  samples: string[]
}

export const MAX_DEMO_SAMPLES = 1_200

export function demoState(name: string, pages: readonly StoredPage[]): DemoState {
  return { name, samples: [...new Set(copyPhrases(pages).map((c) => c.hash))].slice(0, MAX_DEMO_SAMPLES) }
}

export interface DemoLeft {
  page: string
  section: string
  setting: string
}

/** The sample phrases a visible section still says. The frame is counted once, on home. */
export function demoLeft(state: DemoState | undefined, pages: readonly StoredPage[]): DemoLeft[] {
  if (!state?.samples.length) return []
  const samples = new Set(state.samples)
  const visible = pages.map((p) => ({ key: p.key, sections: p.sections.filter((s) => !s.hidden && (p.key === "home" || !s.group)) }))
  return copyPhrases(visible)
    .filter((c) => samples.has(c.hash))
    .map((c) => ({ page: c.page, section: c.section, setting: c.setting }))
}

/** Where a visitor would still read the template's words, with exactly what to do about each. */
export function demoIssues(state: DemoState | undefined, pages: readonly StoredPage[]): ValidationIssue[] {
  const left = demoLeft(state, pages)
  if (!left.length) return []
  const own = left.filter((l) => l.page === "home" || isMainPage(l.page))
  const other = left.filter((l) => !own.includes(l))
  const line = (l: DemoLeft) => `${l.page} › ${l.section} › ${l.setting}`
  const out: ValidationIssue[] = []
  if (own.length) {
    const where = [...new Set(own.map(line))]
    const pagesLeft = [...new Set(own.map((l) => l.page))]
    out.push({
      severity: "error",
      code: "template.sample_copy",
      message: `${where.length} setting${where.length === 1 ? "" : "s"} still hold the ${state?.name ?? "template"}'s sample words, on ${pagesLeft.join(", ")}: ${where.slice(0, 24).join("; ")}${where.length > 24 ? `; and ${where.length - 24} more (list_pages with page shows each section's current values)` : ""}. For each: write this business's own words with set_section_settings (a "block.setting" entry is an item: pass its blockId), or set it to "" to clear it, or take the section off the page with set_page_sections, or remove a page the site does not need with remove_page.`,
    })
  }
  if (other.length) {
    const where = [...new Set(other.map(line))]
    out.push({ severity: "warning", code: "template.sample_copy_template", message: `Sample words are still on the platform's templates: ${where.slice(0, 12).join("; ")}${where.length > 12 ? ` and ${where.length - 12} more` : ""}. Keep a label that is right as it is; rewrite what names another business.` })
  }
  return out
}
