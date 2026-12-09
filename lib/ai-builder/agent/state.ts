/**
 * What the loop carries between iterations and between invocations. It IS an
 * AgentCheckpoint (the contract), with the few things the engine needs on
 * top; everything here is small (no file bodies) and saved to
 * ai_site_jobs.checkpoint after every iteration.
 */
import type { RuntimeCapabilities } from "../runtime-contract"
import type { AgentCheckpoint } from "../types"
import type { VisualConcept } from "./concept"
import type { SitePlan } from "./site-plan"
import type { CriticScores, CriticStatus } from "../visual-critic/types"

/** The design review's rounds so far (round O, O4): small, no pictures. */
export interface CriticState {
  /** Reviews run (each one draws, measures and looks). Bounded by MAX_CRITIC_ROUNDS in ./loop.ts. */
  rounds: number
  /** The one targeted repair pass a low score or a high defect earns has been used. */
  targeted: boolean
  /** Asked to call finish again once because there was no time left in that invocation. */
  deferred?: boolean
  status?: CriticStatus
  reason?: string
  scores?: CriticScores
  weighted?: number
  /** Hard gates still failing after the last review. */
  gates: string[]
  /** What the last review still found, one line each, for the honest summary. */
  open: string[]
}
import type { DemoState } from "./demo-content"
import type { DemoPictures } from "./picture-check"

export interface LoopCheckpoint extends AgentCheckpoint {
  /** The accepted visual concept. Writes wait for it on a new website. */
  concept?: VisualConcept
  /** Round O (O2): the creative brief, read from the request and the store, refined by the plan. */
  brief?: unknown
  /** Round O (O2): the chosen art direction (ids; directions.ts), and the seed it was chosen with. */
  direction?: unknown
  /** Round N (N3): every page and template with its sections. A new website's writes wait for it too. */
  sitePlan?: SitePlan
  /** Round O (spec 8.4): this site's fingerprint at its last verify, read by later jobs for the novelty check. Short words only. */
  fingerprint?: unknown
  /** path → sha256 of the text this job last read or wrote: the expectedVersion of its next write. */
  known: Record<string, string>
  /** Files this job created (as opposed to edited). */
  created: string[]
  /** Counter for stable section and block ids. */
  ids: number
  /** The last event number this engine wrote. */
  seq: number
  /** Spend across every invocation, USD. */
  usd: number
  inputTokens: number
  outputTokens: number
  /** Turns that ended without a tool call, in a row. */
  nudges: number
  /** Round 83: an edit that tried to finish with nothing changed was sent back, once. */
  actPushed?: boolean
  /** Provider failures in a row. */
  failures: number
  /** Round 85: how long the last model call took, or was given before this invocation's deadline cut it (ms). */
  callMs?: number
  /** Round 85: calls cut by the invocation's deadline in a row. */
  deadlineCuts?: number
  /** What list_capabilities answered, kept so every slice binds against the same facts. */
  caps?: RuntimeCapabilities | null
  /** Round O (O4): the visual critic's rounds and what it still finds. */
  critic?: CriticState
  /** Round O (O1): the references chosen for this job, and those whose pictures ride with the plan phase's turns (in that order). */
  references?: string[]
  referenceImages?: string[]
  /**
   * Round P (P5): the starting template this new website was built from (template-first), applied in the brief
   * phase. Finish refuses while untouchedTemplateParts still finds its copy or imagery as shipped.
   */
  template?: { id: string; name: string; files: string[]; pages: string[] }
  /**
   * Round 26: the Materia template this job follows as its pattern (lib/storelib-ai/materia/reference.ts), chosen
   * in the brief phase from the creator's words, with the words it matched. Null on an edit.
   */
  materia?: { template: string; score: number; matched: string[]; install: boolean }
  /** Round 69: the site plan composed from every Materia template, written before the first turn (./blueprint.ts). */
  blueprint?: unknown
  /** Round 83: the sample words a template site arrived with, hashed (./demo-content.ts). Finish says which are still on a page. */
  demo?: DemoState
  /** Round 83: the model's own notes on the look it decided, kept so every resume carries them. Never checked. */
  design?: string
  /** Round 83: finish was refused once because the plan still listed open tasks. Asked once per job. */
  tasksAsked?: boolean
  /** Round 84: needs of a whole site the model left out on purpose, with why (./site-whole.ts). Said in the summary. */
  leftOut?: { need: string; reason: string }[]
  /** Round 84: how a template site arrived (hashes), so finish can tell a page or the theme nobody touched. */
  start?: { theme: string | null; pages: Record<string, string> }
  /**
   * Round 85: what this job changed that is neither a file it keeps nor a page: a menu, a page's search text, the
   * theme's settings, a file it deleted ("menu main-menu", "search text home", "theme settings", "deleted <path>").
   * An edit whose whole change is one of these changed the website.
   */
  otherChanges?: string[]
  /** Round P (P1): pictures this job made or found (`made`), tries that failed or were refused, and their cost. */
  /* Round 84: `list` is each one with what it was asked to show and where it went, so the next ask can match the set and a store picture id resolves; `skipped` is what was asked for and not made, with why, for the summary. */
  images?: { made: number; failed: number; usd: number; urls: string[]; list?: MadePicture[]; skipped?: { what: string; why: string }[] }
  /** Round 84: the pictures a template site arrived with, hashed (./picture-check.ts). Finish says which are still on a page. */
  demoPictures?: DemoPictures
  /** Round 31: product bindings that were refused and not yet made good ("page:sectionId:prop"). Finish is refused while one is still empty. */
  refusedBindings?: string[]
  /** Set once the job ended: what to tell the creator. */
  final?: { status: "complete" | "partial" | "failed" | "cancelled"; summary: string; failing: string[] }
}

/** A picture this job made or found. */
export interface MadePicture {
  id: string
  url: string
  alt: string
  width: number
  height: number
  aspect: string
  /** The description it was asked with, shortened. */
  asked: string
  source: "ai" | "stock"
  /** Where the tool put it, when asked to place it. */
  placed?: string
}

export function newCheckpoint(): LoopCheckpoint {
  return {
    version: 1,
    iteration: 0,
    phase: "brief",
    turns: [],
    summary: "",
    openTasks: [],
    filesTouched: [],
    pagesTouched: [],
    repairs: {},
    verifyCycles: 0,
    known: {},
    created: [],
    ids: 0,
    seq: 0,
    usd: 0,
    inputTokens: 0,
    outputTokens: 0,
    nudges: 0,
    failures: 0,
  }
}

/** A checkpoint read back from the database, filled in where an older one lacks a field. */
export function readCheckpoint(raw: unknown): LoopCheckpoint | null {
  if (!raw || typeof raw !== "object") return null
  const r = raw as Partial<LoopCheckpoint>
  if (r.version !== 1 || !Array.isArray(r.turns)) return null
  return { ...newCheckpoint(), ...r } as LoopCheckpoint
}

export const addUnique = (list: string[], item: string) => (list.includes(item) ? list : [...list, item])
