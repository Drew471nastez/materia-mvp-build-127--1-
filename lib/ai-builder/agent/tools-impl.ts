/**
 * ===========================================================================
 *  THE AGENT'S TOOLS, BOUND TO ONE JOB
 * ===========================================================================
 * `createToolSet(ctx)` gives the 19 tools of the contract
 * (lib/ai-builder/agent-tools.ts), every one bound to the job's install
 * through ctx.deps.store: no tool takes an install id, a creator id or a path
 * outside the install, so the model cannot name another tenant's anything.
 *
 * Permissions, in code rather than in the prompt:
 *   • files: only ^(sections|blocks|snippets)/ai_*.storelib is writable
 *     (WRITABLE_PATH); everything else is read only
 *   • a new website's first write waits for the visual concept
 *   • a file is compiled and checked before it is kept; a refused write
 *     counts toward maxRepairsPerFile, past which the file is left alone
 *   • a write to a file the job did not read (or that moved since) is a
 *     conflict: the creator's edit wins and the agent reads again
 *   • bindings take only ids list_capabilities returned
 *   • blank mode places only ai_ components (no built-in header/footer)
 *   • every write is a draft, authored "ai", tagged with the job id
 *
 * `finish` is answered by the loop (it runs the verify phase).
 */
import { sanitizeSections, ownSectionFields } from "@/lib/website-builder/sanitize-sections"
import { pagePath, pageTitleFromKey, isPageKey, RESERVED_PAGE_KEYS } from "@/lib/website-builder/site-pages"
import { compileSection } from "@/lib/storelib-theme/storelib/compile"
import { controlFor } from "@/lib/storelib-theme/controls/registry"
import { outOfAttempts } from "@/lib/website-builder/agent/compile-feedback"
import { DEFAULT_THEME_SOURCES } from "@/themes/default/sources.generated"
import type { BlockInstance, SectionInstance } from "@/lib/website-builder/types"
import { manifestToSchema, BINDING_CONTROL, withManifest as mergeManifest } from "../manifest"
import { WRITABLE_PATH, type AgentToolInputs, type AgentToolOutputs, type PlacedSectionInput, type ToolSet } from "../agent-tools"
import type { RuntimeCapabilities } from "../runtime-contract"
import { isAiComponentType, type AgentEvent, type AgentPhase, type ComponentManifest, type DataBindingKind, type FileWriteResult, type ValidationIssue } from "../types"
import type { AgentDeps, AgentJobInput, StoredPage } from "./ports"
import { readConcept } from "./concept"
import { platformKnowledge } from "./knowledge"
import { renderCheckPage } from "./render-check"
import { addUnique, type LoopCheckpoint } from "./state"
import { tokensToThemeSettings } from "./tokens"
import { designSettingsWrite } from "../site-settings"
import { DESIGN_CONTRACT_SETTING, DESIGN_MD_PATH, designMdFromSettings, designMdOfSettings, protectOverrides, readContractMeta, recordAiTokens } from "../design-contract"
import { brokenRoute, schemaInfo, siteRoutes, typeOfPath, unknownBindingIds, validateFile, validateSite, errorsOf } from "./validate"
import { describeSitePlan, isTemplateKey, readSitePlan, templatesFor } from "./site-plan"
import { isMateriaInstall, themeValues } from "./materia"
import { materiaMenusToStart, materiaPagePath, pageAddresses, readMenuLinks, withPageLink, withoutPageLinks, type Menus } from "./site-menus"
import { closestTypes, resolveSectionType } from "@/lib/storelib-ai/materia/validate"
import { versionOf } from "./version"
import { presetParts } from "./content-check"
import { makingWords } from "@/lib/storelib-ai/images/prompt"
import { isImageAspect, type ImageAspect, type ImageDirection, type ImageOutcome } from "@/lib/storelib-ai/images/types"
import { isPictureId, pictureId, shapeOf, type StorePicture } from "@/lib/storelib-ai/images/store-pictures"
import { altSettingFor } from "./picture-check"
import type { AgentImageOutput, PictureAsk, PicturePlace } from "../agent-tools"

/** Whether form bindings are drawn by the editor: what the job says, else whether the control registry has form_picker (L4). */
export function formPickerOn(deps: Pick<AgentDeps, "features">): boolean {
  return deps.features?.formPicker ?? !!controlFor("form_picker")
}

/** The ids closest to a wrong one (sharing a word with it), then the rest, at most `max`: what a refusal names so the next call is right. */
export function nearestIds(wrong: string, ids: readonly string[], max = 14): string[] {
  const words = wrong.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2)
  const score = (id: string) => words.filter((w) => id.toLowerCase().includes(w)).length
  return [...ids].sort((a, b) => score(b) - score(a)).slice(0, max)
}

/** Every address this site serves: the platform's, its pages (at /pages/<key> too on a template site), and the store's products, collections, communities and forms. */
export function siteAddresses(pageKeys: readonly string[], caps: RuntimeCapabilities | null, materia: boolean): Set<string> {
  const routes = siteRoutes([...pageKeys], caps)
  if (materia) {
    for (const k of pageKeys) routes.add(materiaPagePath(k))
    routes.add("/collections/all")
  }
  return routes
}

const isColour = (v: unknown) => typeof v === "string" && /^(#[0-9a-f]{3,8}|rgba?\([^)]{3,40}\)|hsla?\([^)]{3,40}\))$/i.test(v.trim())
const isFontHandle = (v: unknown) => typeof v === "string" && /^[a-z0-9]+(?:_[a-z0-9]+)*_[ni][1-9]$/.test(v)

/**
 * A template site's own theme settings, changed (round 83). Pure. Only ids the theme has; each new value the kind
 * the current one is (a number, a switch, a colour, a font handle, a choice as text), because the theme's renderer
 * ignores anything else and the change would look saved and do nothing. Every refusal names what is allowed.
 */
export function themeWrite(raw: unknown, values: Record<string, unknown> | null): { values?: Record<string, unknown>; changed: string[]; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = []
  const err = (code: string, message: string) => issues.push({ severity: "error", code, message })
  if (!values) return { changed: [], issues: [{ severity: "error", code: "theme.none", message: "This site does not stand on a template theme, so it has no \"theme\" settings. Set its look with tokens." }] }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { changed: [], issues: [{ severity: "error", code: "theme.shape", message: 'theme is an object of the theme\'s own setting ids: { "btn_radius": 6, "color_schemes": { "default": { "background": "#ffffff" } } }.' }] }
  const plainIds = Object.keys(values).filter((k) => values[k] === null || typeof values[k] !== "object")
  const next: Record<string, unknown> = { ...values }
  const changed: string[] = []
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k === "color_schemes") {
      const schemes = values.color_schemes && typeof values.color_schemes === "object" && !Array.isArray(values.color_schemes) ? (values.color_schemes as Record<string, { settings?: Record<string, unknown> }>) : {}
      if (!v || typeof v !== "object" || Array.isArray(v)) {
        err("theme.shape", `color_schemes is an object by scheme id. This theme's schemes: ${Object.keys(schemes).join(", ")}.`)
        continue
      }
      const out: Record<string, unknown> = { ...schemes }
      for (const [id, patch0] of Object.entries(v as Record<string, unknown>)) {
        const scheme = schemes[id]
        if (!scheme) {
          err("theme.scheme", `There is no colour scheme "${id}". This theme's schemes: ${Object.keys(schemes).join(", ")}.`)
          continue
        }
        const patch = patch0 && typeof patch0 === "object" && !Array.isArray(patch0) ? ((patch0 as { settings?: unknown }).settings && typeof (patch0 as { settings?: unknown }).settings === "object" ? ((patch0 as { settings: Record<string, unknown> }).settings) : (patch0 as Record<string, unknown>)) : {}
        const colours: Record<string, unknown> = { ...(scheme.settings ?? {}) }
        for (const [ck, cv] of Object.entries(patch)) {
          if (!(ck in colours)) {
            err("theme.colour", `Scheme ${id} has no colour "${ck}". Its colours: ${nearestIds(ck, Object.keys(colours), 30).join(", ")}.`)
            continue
          }
          if (!(isColour(cv) || (cv === "" && !isColour(colours[ck])))) {
            err("theme.colour", `Scheme ${id}: "${ck}" takes a colour such as #1a1a1a or rgba(0,0,0,0), not ${JSON.stringify(cv).slice(0, 40)}.`)
            continue
          }
          if (colours[ck] !== cv) {
            colours[ck] = cv
            changed.push(`color_schemes.${id}.${ck}`)
          }
        }
        out[id] = { ...scheme, settings: colours }
      }
      next.color_schemes = out
      continue
    }
    if (!plainIds.includes(k)) {
      err("theme.unknown", `The theme has no setting "${k}". Closest: ${nearestIds(k, plainIds).join(", ")}. list_pages with "theme": true lists every one.`)
      continue
    }
    const cur = values[k]
    if (cur !== null && cur !== "" && typeof v !== typeof cur) {
      err("theme.kind", `"${k}" is a ${typeof cur} (now ${JSON.stringify(cur).slice(0, 40)}), so it cannot be ${JSON.stringify(v).slice(0, 40)}.`)
      continue
    }
    if (isColour(cur) && !isColour(v)) {
      err("theme.kind", `"${k}" is a colour (now ${String(cur)}), so it takes a colour such as #1a1a1a.`)
      continue
    }
    if (isFontHandle(cur) && !isFontHandle(v)) {
      err("theme.kind", `"${k}" is a font, written as a handle like ${String(cur)}: the family in lowercase with underscores, then _n or _i (normal or italic) and the weight's first digit, e.g. inter_n4, playfair_display_i7.`)
      continue
    }
    if (typeof v === "string" && (v.length > 2_000 || /<\s*(script|iframe|style|link)\b|javascript:|\bon[a-z]+\s*=/i.test(v))) {
      err("theme.kind", `"${k}" cannot hold a script, a frame, a style tag or more than 2000 characters.`)
      continue
    }
    if (cur !== v) {
      next[k] = v
      changed.push(k)
    }
  }
  return changed.length ? { values: next, changed, issues } : { changed, issues }
}

export const MAX_FILE_BYTES = 64 * 1024
/** What read_file hands back at most. A component file is far smaller. */
const MAX_READ_CHARS = 60_000
const CHROME_GROUPS = new Set(["header", "footer"])

export const NO_CAPABILITIES: RuntimeCapabilities = {
  store: { name: "", currency: "USD", brandImage: null, tagline: null },
  products: [],
  collections: [],
  communities: [],
  forms: [],
  pages: [],
  menus: [],
  blog: { posts: 0 },
  reviews: { count: 0, average: null },
  links: { creatorPage: null, social: [] },
  features: [],
}

/** An event without its number and time: the loop stamps those. */
export type EventDraft = AgentEvent extends infer E ? (E extends AgentEvent ? Omit<E, "seq" | "at"> : never) : never

export interface ToolContext {
  job: AgentJobInput
  deps: AgentDeps
  cp: LoopCheckpoint
  emit: (event: EventDraft) => void
  /** The loop answers finish (verify phase). */
  onFinish: (input: AgentToolInputs["finish"]) => Promise<AgentToolOutputs["finish"]>
  setPhase: (phase: AgentPhase, label: string) => void
  /**
   * Round P (P1): money a tool spent outside a model call (a picture), added to the job's spend and
   * reported as a spend event; and the USD left under the job's cap. Absent (a bare tool set in a test): not counted.
   */
  spend?: (usd: number) => void
  spendLeft?: () => number
}

/** Pictures per job when neither the budget nor the environment says. */
export const DEFAULT_MAX_IMAGES = 16

/**
 * The model's own concept, in the shape pictures were once steered by.
 * Changed on purpose (round 84): no longer sent with a picture request at all. The description the model writes for
 * a picture is the whole request (lib/storelib-ai/images/prompt.ts); kept for callers that read it.
 */
export function imageDirectionOf(cp: Pick<LoopCheckpoint, "concept">): ImageDirection | undefined {
  const c = cp.concept
  const imagery = c?.imagery?.direction
  if (!c) return undefined
  const palette = c ? [c.palette.background, c.palette.accent, c.palette.text, c.palette.surface].filter((x): x is string => typeof x === "string" && !!x) : []
  return {
    ...(imagery ? { imagery } : {}),
    ...(c?.mood?.length ? { mood: c.mood } : {}),
    ...(palette.length ? { palette } : {}),
    ...(c?.palette?.mode ? { mode: c.palette.mode } : {}),
    ...(c?.imagery?.avoid?.length ? { avoid: c.imagery.avoid } : {}),
  }
}

const SCHEMA_BLOCK = /<schema>[\s\S]*?<\/schema>/

/**
 * The file with the manifest written in as its <schema>. A schema already in the content is merged, not
 * replaced (round P): its presets (the filled items a placement starts with) and keys the manifest does not
 * describe are kept (manifest.ts mergeManifest).
 */
export function withManifest(content: string, manifest: ComponentManifest): string {
  const merged = SCHEMA_BLOCK.test(content) ? mergeManifest(content, manifest) : null
  if (merged) return merged
  const schema = `<schema>\n${JSON.stringify(manifestToSchema(manifest), null, 2)}\n</schema>`
  return SCHEMA_BLOCK.test(content) ? content.replace(SCHEMA_BLOCK, schema) : `${content.trimEnd()}\n\n${schema}\n`
}

export function createToolSet(ctx: ToolContext): ToolSet {
  const { deps, job, cp } = ctx
  const store = deps.store

  /* ── shared reads ──────────────────────────────────────────────────── */

  async function sources(): Promise<Record<string, string>> {
    const out: Record<string, string> = {}
    for (const f of await store.listFiles()) if (f.text.trim()) out[f.path] = f.text
    return out
  }

  /** A Materia site whose store's menus this job can reach: page links go there (./site-menus.ts). */
  async function onMateria(): Promise<boolean> {
    return !!store.readStoreMenus && !!store.writeStoreMenus && isMateriaInstall(await sources())
  }

  async function caps(): Promise<RuntimeCapabilities> {
    if (cp.caps === undefined) cp.caps = (await deps.capabilities().catch(() => null)) ?? null
    return cp.caps ?? NO_CAPABILITIES
  }

  /*
    A NEW website is planned before it is changed: the pages it will have and their sections, in the model's own
    words. Changed on purpose (round 83): no visual concept is required or judged any more, and the plan is only
    read (./site-plan.ts readSitePlan), never held to a number of sections or a house running order.
  */
  const needsPlan = () => !job.edit && !job.redesign && !cp.sitePlan
  const planFirst = "Nothing was changed yet: a new website starts with your plan. Call report_progress with phase \"plan\", \"pages\" (the pages and templates the finished site will have, e.g. [{ \"key\": \"home\", \"sections\": [\"one line per section, in order\"] }, { \"key\": \"about\", \"sections\": [...] }]) and \"tasks\" (your steps). Then send this call again."
  /** Why a write must wait, or null when it may go ahead. */
  const blocked = (): { code: string; message: string } | null => (needsPlan() ? { code: "plan.site_missing", message: planFirst } : null)

  function instancesOf(type: string, pages: StoredPage[]): SectionInstance[] {
    return pages.flatMap((p) => p.sections.filter((s) => s.type === type))
  }

  /* ── pictures (round P, P1) ──────────────────────────────────────────── */

  /* Pictures started in this slice and not yet answered: they hold their place under the limit while several run side by side. */
  let picturesInFlight = 0
  let placeQueue: Promise<{ placed?: string; not_placed?: string }> = Promise.resolve({})
  const pictureLimit = () => Math.max(0, deps.images?.maxImages ?? job.budget.maxImages ?? DEFAULT_MAX_IMAGES)

  /** The pictures an image setting can take by id: the store's own, then the ones this job made or found. */
  function pictureCatalogue(c: RuntimeCapabilities): StorePicture[] {
    const made: StorePicture[] = (cp.images?.list ?? []).map((m) => ({ id: m.id, url: m.url, kind: "made" as const, alt: m.alt, width: m.width, height: m.height, ...(shapeOf(m.width, m.height) ? { shape: shapeOf(m.width, m.height) } : {}) }))
    const seen = new Set(made.map((m) => m.url))
    return [...(c.pictures ?? []).filter((p) => !seen.has(p.url)), ...made]
  }

  /** What was asked for and not made, kept for the summary: the creator is told plainly which pictures are missing and why. */
  function skip(st: NonNullable<LoopCheckpoint["images"]>, what: string | undefined, why: string) {
    const entry = { what: (what || "a picture").slice(0, 60), why: why.replace(/\s+/g, " ").replace(/ ?Design (this|the remaining) spots? without (a picture|one|pictures)\.?/i, "").trim().slice(0, 160) }
    st.skipped = [...(st.skipped ?? []), entry].slice(-24)
  }

  /** The made picture written into the slot the model named, with its alt text. Says where it went, or why it did not go. */
  async function placePicture(place: unknown, url: string, alt: string): Promise<{ placed?: string; not_placed?: string }> {
    const pl = (place ?? null) as Partial<PicturePlace> | null
    if (!pl || typeof pl !== "object") return {}
    if (typeof pl.page !== "string" || typeof pl.sectionId !== "string" || typeof pl.setting !== "string") return { not_placed: "place needs page, sectionId and setting (and blockId for an item). The picture was made: put its url in the setting yourself." }
    const blockId = typeof pl.blockId === "string" && pl.blockId ? pl.blockId : undefined
    const setting = pl.setting
    const r = await updateSection(
      pl.page,
      pl.sectionId,
      (s, info) => {
        const field = info.settings.find((f) => f.id === setting)
        if (!field || (field.type !== "image_picker" && field.type !== "image")) {
          const pictures = info.settings.filter((f) => f.type === "image_picker" || f.type === "image").map((f) => f.id)
          return { issues: [{ severity: "error", code: "image.place", message: `${s.type} has no picture setting "${setting}".${pictures.length ? ` Its picture settings: ${pictures.join(", ")}.` : " It has no picture setting."}` }] }
        }
        const altId = altSettingFor(setting, info.settings.map((f) => f.id))
        return { settings: { [setting]: url, ...(altId ? { [altId]: alt } : {}) }, issues: [] }
      },
      blockId,
    )
    if (r.ok) return { placed: `${pl.page} › ${pl.sectionId}${blockId ? ` item ${blockId}` : ""} › ${setting}` }
    return { not_placed: `${(r.issues ?? []).map((i) => i.message).join(" ").slice(0, 400) || "The slot could not be written."} The picture was made: its url is in this answer.` }
  }

  async function picture(kind: "generate" | "find", input: { text: string; aspect?: unknown; purpose?: unknown; alt?: unknown; decorative?: unknown; text_over?: unknown; place?: unknown }): Promise<AgentImageOutput> {
    const service = deps.images
    const st = (cp.images ??= { made: 0, failed: 0, usd: 0, urls: [] })
    const purpose = typeof input.purpose === "string" ? input.purpose.slice(0, 60) : undefined
    if (!service) {
      skip(st, purpose, "no picture service is set up")
      return { ok: false, reason: "No picture service is set up here. Use one of the store's own pictures (list_capabilities \"pictures\"), or design this spot so it draws well with no picture: no empty frame, no placeholder words." }
    }
    const limit = pictureLimit()
    const left = () => Math.max(0, limit - st.made - picturesInFlight)
    if (left() <= 0) {
      skip(st, purpose, `the site's limit of ${limit} pictures was reached`)
      return { ok: false, reason: `This site has used its ${limit} pictures. Use one of the store's own, or design this spot without a picture.`, left: 0 }
    }
    /* Tries that keep failing stop too: a refused prompt rewritten forever is not a plan. */
    if (st.failed >= limit) {
      skip(st, purpose, "too many pictures were refused or failed")
      return { ok: false, reason: "Too many pictures were refused or failed in this job. Design the remaining spots without pictures.", left: left() }
    }
    const aspect: ImageAspect = isImageAspect(input.aspect) ? input.aspect : "landscape"
    const room = ctx.spendLeft?.() ?? Infinity
    if (kind === "generate" && room < service.ceiling(aspect)) {
      skip(st, purpose, "the job's spending limit was reached")
      return { ok: false, reason: "Not enough of this job's spending is left for a picture. Design this spot without one.", left: left() }
    }
    const decorative = input.decorative === true
    const alt = decorative ? undefined : typeof input.alt === "string" ? input.alt.slice(0, 200) : undefined
    picturesInFlight += 1
    ctx.emit({ kind: "note", text: makingWords(purpose ?? (kind === "find" ? "stock" : undefined)) })
    let out: ImageOutcome
    try {
      out =
        kind === "generate"
          ? await service.generate({ prompt: input.text, aspect, purpose, alt, ...(input.text_over === true ? { textOver: true } : {}), maxUsd: room })
          : await service.find({ query: input.text, aspect, purpose, alt })
    } catch {
      out = { ok: false, code: "failed", reason: "The picture service failed. Design this spot without a picture.", usd: 0 }
    } finally {
      picturesInFlight -= 1
    }
    const usd = out.usd > 0 ? out.usd : 0
    if (usd > 0) {
      st.usd = Math.round((st.usd + usd) * 1e6) / 1e6
      ctx.spend?.(usd)
    }
    if (out.ok === false) {
      st.failed += 1
      skip(st, purpose, out.reason)
      return { ok: false, reason: out.reason, left: left() }
    }
    st.made += 1
    st.urls = [...st.urls, out.url].slice(-40)
    /* A decorative picture carries no alt text: the page marks it as decoration. */
    const finalAlt = decorative ? "" : out.alt
    const url = out.url
    const id = pictureId(url)
    /* One placement at a time: pictures of a set finish side by side, and each write reads the page it changes. */
    const placing = (placeQueue = placeQueue.then(() => placePicture(input.place, url, finalAlt)).catch(() => ({ not_placed: "The slot could not be written. The picture was made: its url is in this answer." })))
    const where = await placing
    st.list = [...(st.list ?? []), { id, url: out.url, alt: finalAlt, width: out.width, height: out.height, aspect, asked: input.text.replace(/\s+/g, " ").trim().slice(0, 240), source: out.source, ...("placed" in where && where.placed ? { placed: where.placed } : {}) }].slice(-60)
    return {
      ok: true,
      id,
      url: out.url,
      alt: finalAlt,
      width: out.width,
      height: out.height,
      mediaId: out.mediaId,
      source: out.source,
      ...(out.credit ? { credit: `Photo by ${out.credit.photographer} on Pexels` } : {}),
      ...where,
      left: left(),
    }
  }

  /** generate_image: one picture, or (round 84) a set asked in one call, made side by side, each from `shared` plus its own description. */
  async function generate(input: AgentToolInputs["generate_image"]): Promise<AgentImageOutput> {
    const set = Array.isArray(input.set) ? input.set.filter((x) => x && typeof x === "object" && typeof (x as { prompt?: unknown }).prompt === "string").slice(0, 12) : []
    if (!set.length) return picture("generate", { text: String(input.prompt ?? ""), aspect: input.aspect, purpose: input.purpose, alt: input.alt, decorative: input.decorative, text_over: input.text_over, place: input.place })
    const shared = typeof input.shared === "string" ? input.shared.replace(/\s+/g, " ").trim().slice(0, 500) : ""
    /* Three at a time, like several picture calls in one turn (./loop.ts PICTURE_CONCURRENCY), answered in the order asked. */
    const pictures: AgentImageOutput[] = new Array(set.length)
    let next = 0
    const worker = async () => {
      while (next < set.length) {
        const at = next++
        const one = set[at] as PictureAsk & { prompt: string }
        pictures[at] = await picture("generate", {
          text: [shared.replace(/\.$/, ""), one.prompt.trim()].filter(Boolean).join(". "),
          aspect: one.aspect ?? input.aspect,
          purpose: one.purpose ?? input.purpose,
          alt: one.alt,
          decorative: one.decorative,
          text_over: one.text_over ?? input.text_over,
          place: one.place,
        })
      }
    }
    await Promise.all(Array.from({ length: Math.min(3, set.length) }, worker))
    const any = pictures.some((p) => p.ok)
    const last = pictures[pictures.length - 1] as { left?: number }
    return { ok: any, pictures, ...(typeof last?.left === "number" ? { left: last.left } : {}), ...(any ? {} : { reason: (pictures[0] as { reason?: string }).reason ?? "No picture was made." }) }
  }

  /* ── files ─────────────────────────────────────────────────────────── */

  async function commitFile(path: string, content: string): Promise<FileWriteResult & { warnings?: ValidationIssue[]; message?: string }> {
    if (!WRITABLE_PATH.test(path)) return { ok: false, path, reason: "forbidden_path", issues: [{ severity: "error", code: "path.forbidden", message: `You may write only sections/ai_<slug>.storelib, blocks/ai_<slug>.storelib or snippets/ai_<slug>.storelib. ${path} is read only.`, path }] }
    const wait = blocked()
    if (wait) return { ok: false, path, reason: "invalid", issues: [{ severity: "error", code: wait.code, message: wait.message, path }] }
    const attempts = cp.repairs[path] ?? 0
    if (attempts >= job.budget.maxRepairsPerFile) return { ok: false, path, reason: "invalid", issues: [{ severity: "error", code: "repair.exhausted", message: outOfAttempts(path), path }] }
    if (Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) return { ok: false, path, reason: "too_large", issues: [{ severity: "error", code: "file.too_large", message: `A component file is at most ${MAX_FILE_BYTES / 1024} KB. Split it into a section and blocks.`, path }] }

    const current = await store.readFile(path)
    const currentVersion = current ? versionOf(current.text) : null
    if (current && cp.known[path] !== currentVersion) {
      return { ok: false, path, reason: "conflict", issues: [{ severity: "error", code: "file.conflict", message: cp.known[path] ? `${path} changed since you read it (the creator edited it). Read it again and redo your change on what is there now.` : `${path} already exists. Read it before you change it.`, path }] }
    }
    const [all, pages, theme, c] = await Promise.all([sources(), store.listPages(), store.readSettings(), caps()])
    const issues = validateFile(path, content, {
      caps: c,
      instances: instancesOf(typeOfPath(path), pages),
      theme,
      sources: all,
      before: current?.text ?? null,
      lenient: attempts >= 2,
      formPicker: formPickerOn(deps),
      brief: job.prompt,
      ...(job.edit ? { slop: false } : {}),
    })
    const errors = errorsOf(issues)
    if (errors.length) {
      cp.repairs[path] = attempts + 1
      ctx.emit({ kind: "repair", path, attempt: attempts + 1 })
      const left = job.budget.maxRepairsPerFile - attempts - 1
      return { ok: false, path, reason: "invalid", issues: errors, message: `Not saved. ${left > 0 ? `Fix exactly these and send the file again (${left} attempt${left === 1 ? "" : "s"} left for this file).` : outOfAttempts(path)}` }
    }
    const saved = await store.writeFile(path, content, { expectedVersion: currentVersion, author: "ai", jobId: job.jobId })
    if (saved.ok === false) {
      if (saved.conflict) return { ok: false, path, reason: "conflict", issues: [{ severity: "error", code: "file.conflict", message: `${path} changed while you were writing it. Read it again.`, path }] }
      return { ok: false, path, reason: "invalid", issues: [{ severity: "error", code: "file.save", message: `${path} could not be saved: ${saved.error.slice(0, 200)}`, path }] }
    }
    const version = versionOf(content)
    cp.known[path] = version
    cp.filesTouched = addUnique(cp.filesTouched, path)
    if (saved.created) cp.created = addUnique(cp.created, path)
    ctx.emit({ kind: "file", path, action: current ? "updated" : "created", bytes: Buffer.byteLength(content, "utf8") })
    const warnings = issues.filter((i) => i.severity === "warning").slice(0, 6)
    return { ok: true, path, version, ...(warnings.length ? { warnings } : {}) }
  }

  /* ── pages ─────────────────────────────────────────────────────────── */

  async function pageMap(): Promise<Map<string, SectionInstance[]>> {
    return new Map((await store.listPages()).map((p) => [p.key, p.sections]))
  }

  const isChrome = (s: SectionInstance) => CHROME_GROUPS.has(String(s.group ?? "")) || s.type === "header" || s.type === "footer"

  function mintId(type: string): string {
    cp.ids += 1
    return `${type.slice(0, 40)}-${job.jobId.replace(/[^a-z0-9]/gi, "").slice(0, 8).toLowerCase()}-${cp.ids}`
  }

  /** Settings kept to the ids the schema has; binding values checked against real data. */
  function cleanSettings(type: string, given: Record<string, unknown> | undefined, fields: { id: string; type: string; options?: string[] }[], c: RuntimeCapabilities, pageKeys: string[], menus: string[], where: string): { settings: Record<string, unknown>; issues: ValidationIssue[] } {
    const issues: ValidationIssue[] = []
    const settings: Record<string, unknown> = {}
    const byId = new Map(fields.map((f) => [f.id, f]))
    for (const [k, v] of Object.entries(given ?? {})) {
      const field = byId.get(k)
      const control = field?.type
      if (!field || !control) {
        /* Round 83: a wrong id names the right ones, so the next call can be correct instead of a guess. */
        const near = nearestIds(k, fields.map((f) => f.id))
        issues.push({ severity: "warning", code: "settings.unknown", message: `${where}: ${type} has no setting "${k}", so it was left out.${near.length ? ` Its settings include: ${near.join(", ")}.` : " It has no settings."}` })
        continue
      }
      /* A choice outside the ones the schema offers is ignored by the renderer, so it would look saved and do nothing. */
      if (field.options?.length && (typeof v === "string" || typeof v === "number") && !field.options.includes(String(v))) {
        issues.push({ severity: "error", code: "settings.option", message: `${where}: "${k}" cannot be "${String(v).slice(0, 60)}". It takes one of: ${field.options.slice(0, 20).join(", ")}.` })
        continue
      }
      if (control === "form_picker" && !formPickerOn(deps)) {
        issues.push({ severity: "error", code: "binding.form_unavailable", message: `${where}: forms cannot be bound yet. Link to the form's page instead.` })
        continue
      }
      /*
        Round 84: A PICTURE BY ITS ID. "pic_…" (list_capabilities "pictures", or a picture this job made) becomes the
        picture's address, and the alt setting beside it is filled from the picture's own alt text when the call
        sends none. A value that cannot be a picture's address is refused here, not drawn as a broken picture.
      */
      if ((control === "image_picker" || control === "image") && typeof v === "string" && v.trim()) {
        const value = v.trim()
        if (isPictureId(value)) {
          const found = pictureCatalogue(c).find((p) => p.id === value)
          if (!found) {
            issues.push({ severity: "error", code: "image.unknown_id", message: `${where}: "${k}" names the picture ${value}, which this store does not have. list_capabilities "pictures" lists the ids.` })
            continue
          }
          settings[k] = found.url
          const altId = altSettingFor(k, fields.map((f) => f.id))
          if (altId && found.alt && (given ?? {})[altId] === undefined) settings[altId] = found.alt
          continue
        }
        if (/\s/.test(value) || !/[./:]/.test(value)) {
          issues.push({ severity: "error", code: "image.address", message: `${where}: "${k}" is a picture setting and cannot hold "${value.slice(0, 60)}". It takes a picture's id ("pic_…" from list_capabilities), the url generate_image or find_photo answered, or "" for none.` })
          continue
        }
      }
      const bad = unknownBindingIds(control, v, c, pageKeys, menus)
      if (bad.length) {
        issues.push({ severity: "error", code: "binding.unknown_id", message: `${where}: "${k}" names ${bad.join(", ")}, which this store does not have. Use ids from list_capabilities.` })
        continue
      }
      settings[k] = v
    }
    return { settings, issues }
  }

  /** The page written, and site-wide chrome mirrored to every page as the editor keeps it. */
  async function savePages(changed: Map<string, SectionInstance[]>, all: Map<string, SectionInstance[]>, chromeChanged: boolean) {
    const files = (await store.listFiles()).map((f) => ({ path: f.path, draft_content: f.text }))
    const own = ownSectionFields(files)
    const out: StoredPage[] = []
    if (chromeChanged) {
      const home = changed.get("home") ?? all.get("home") ?? []
      const chrome = home.filter((s) => CHROME_GROUPS.has(String(s.group ?? "")))
      for (const [key, sections] of all) {
        if (key === "home") continue
        const base = changed.get(key) ?? sections
        const body = base.filter((s) => !CHROME_GROUPS.has(String(s.group ?? "")))
        changed.set(key, [...chrome.filter((s) => s.group === "header"), ...body, ...chrome.filter((s) => s.group === "footer")])
      }
    }
    for (const [key, sections] of changed) out.push({ key, sections: sanitizeSections(sections, own) })
    await store.writePages(out)
  }

  async function placeSections(input: AgentToolInputs["set_page_sections"]): Promise<AgentToolOutputs["set_page_sections"]> {
    const wait = blocked()
    if (wait) return { ok: false, ids: [], issues: [{ severity: "error", code: wait.code, message: wait.message }] }
    const all = await pageMap()
    /*
      A TEMPLATE IS A PAGE THE AGENT DESIGNS (round N, N3): product, collection, the shop, search, cart, 404,
      contact and the blog's two are placed on by key even before they are stored; the first placement makes
      the row, with home's header and footer as add_page does. They are not added to the menu: a visitor reaches
      them through a product, a collection, the cart button, a search.
    */
    const homeChrome = (all.get("home") ?? []).filter((s) => CHROME_GROUPS.has(String(s.group ?? "")))
    const newTemplate = !all.has(input.page) && isTemplateKey(input.page)
    const current = all.get(input.page) ?? (newTemplate ? [...homeChrome.filter((s) => s.group === "header"), ...homeChrome.filter((s) => s.group === "footer")] : undefined)
    if (!current) return { ok: false, ids: [], issues: [{ severity: "error", code: "page.missing", message: `There is no page "${input.page}". Add it with add_page first (templates such as product or collection need no add_page).` }] }
    const [src, c, settings] = await Promise.all([sources(), caps(), store.readSettings()])
    const pageKeys = [...all.keys()]
    const menus = Object.keys((settings.menus as Record<string, unknown>) ?? {})
    const issues: ValidationIssue[] = []
    const existing = new Map<string, SectionInstance>()
    for (const sections of all.values()) for (const s of sections) existing.set(s.id, s)
    const body: SectionInstance[] = []
    const chrome: SectionInstance[] = []
    const ids: string[] = []
    const seen = new Set<string>()
    for (const [i, raw] of (input.sections ?? []).entries()) {
      let p = raw as PlacedSectionInput
      const where = `${input.page} #${i + 1}`
      if (!p || typeof p.type !== "string") {
        issues.push({ severity: "error", code: "page.section", message: `${where}: a section needs a type.` })
        continue
      }
      if (job.mode === "blank" && !isAiComponentType(p.type)) {
        issues.push({ severity: "error", code: "chrome.builtin", message: `${where}: "${p.type}" is a built-in theme section. A blank website is made of your own ai_ components.` })
        continue
      }
      let info = schemaInfo(p.type, src)
      /*
        Round 26: a theme section's type written another way (hero_image1 for Materia's hero-image1, its display
        name, another case) is the section the site has: repaired and said. An ai_ type is never guessed at: an
        unwritten component is written first.
      */
      if (!info && !isAiComponentType(p.type)) {
        const types = Object.keys(src).map((k) => /^sections\/([A-Za-z0-9_-]+)\.storelib$/.exec(k)?.[1]).filter((t): t is string => !!t && !isAiComponentType(t))
        const r = resolveSectionType(p.type, types)
        const repairedInfo = r ? schemaInfo(r.type, src) : null
        if (r && repairedInfo) {
          issues.push({ severity: "warning", code: "page.type_repaired", message: `${where}: "${p.type}" read as ${r.type}, the section this site has.` })
          p = { ...p, type: r.type }
          info = repairedInfo
        } else {
          const near = closestTypes(p.type, types)
          issues.push({ severity: "error", code: "page.unknown_type", message: `${where}: there is no section "${p.type}".${near.length ? ` This site has ${near.join(", ")}.` : ""}` })
          continue
        }
      }
      if (!info) {
        issues.push({ severity: "error", code: "page.unknown_type", message: `${where}: there is no section "${p.type}". Write sections/${p.type}.storelib first.` })
        continue
      }
      const group = p.group && ["header", "footer", "overlay"].includes(p.group) ? p.group : undefined
      if (group && group !== "overlay" && info.kind !== group && !(info.groups ?? []).includes(group)) {
        issues.push({ severity: "error", code: "chrome.kind", message: `${where}: ${p.type} is not a ${group}. Its schema needs "kind": "${group}" and "enabled_on": { "groups": ["${group}"] }.` })
        continue
      }
      const keep = p.id && existing.get(p.id)?.type === p.type ? existing.get(p.id)! : null
      const id = keep && !seen.has(keep.id) ? keep.id : mintId(p.type)
      seen.add(id)
      const cleaned = cleanSettings(p.type, p.settings, info.settings, c, pageKeys, menus, where)
      issues.push(...cleaned.issues)
      /*
        The component's own scheme, saved on the instance. A section with no saved scheme is drawn in the
        theme's default one whatever its schema's default says (lib/storelib-theme/render.ts, on purpose for
        theme sections), so a footer written for `site_inverse` and placed without settings drew light
        (found by tests/ai-builder-journey.test.ts). A new placement keeps what its author asked for.
      */
      if (!keep) {
        const scheme = (info.settings as { id: string; type: string; default?: unknown }[]).find((f) => f.type === "color_scheme")
        if (scheme && cleaned.settings[scheme.id] === undefined && typeof scheme.default === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(scheme.default)) cleaned.settings[scheme.id] = scheme.default
      }
      const blocks: BlockInstance[] = []
      for (const b of p.blocks ?? []) {
        const fields = info.blocks[b.type]
        if (!fields) {
          issues.push({ severity: "error", code: "page.block", message: `${where}: ${p.type} has no block type "${b.type}".` })
          continue
        }
        const bc = cleanSettings(`${p.type} block ${b.type}`, b.settings, fields, c, pageKeys, menus, where)
        issues.push(...bc.issues)
        const prior = keep?.blocks?.find((x) => x.id === b.id && x.type === b.type)
        blocks.push({ id: prior?.id ?? mintId(b.type), type: b.type, settings: bc.settings })
      }
      const name = (() => {
        const text = src[`sections/${p.type}.storelib`]
        const compiled = text ? compileSection(text, { file: `sections/${p.type}.storelib` }) : null
        return compiled && compiled.ok ? compiled.value.schema.name : keep?.name ?? pageTitleFromKey(p.type.replace(/_/g, "-"))
      })()
      /*
        ROUND P (P5): A NEW PLACEMENT THAT SENDS NO BLOCKS STARTS FROM THE SCHEMA'S FIRST PRESET, as Add section does
        for a person (lib/website-builder/ai-placement.ts instanceFromSchema). It used to start with none: a section
        placed without its items drew its heading and nothing else (Andrew's "Who it is for and not for" with one
        block, others empty). Blocks the agent sends are its own and are kept as sent; `blocks: []` means none.
      */
      let placedBlocks = p.blocks === undefined && keep ? keep.blocks ?? [] : blocks
      let placedSettings = p.settings === undefined && keep ? keep.settings : cleaned.settings
      if (!keep && p.blocks === undefined) {
        const preset = presetParts(p.type, src, mintId)
        if (preset) {
          placedBlocks = preset.blocks
          placedSettings = { ...preset.settings, ...placedSettings }
          issues.push({ severity: "warning", code: "blocks.from_preset", message: `${where}: ${p.type} was placed with its preset's ${preset.blocks.length} item${preset.blocks.length === 1 ? "" : "s"}. Send blocks to give this placement its own.` })
        }
      }
      const section: SectionInstance = {
        id,
        type: p.type,
        name,
        settings: placedSettings,
        blocks: placedBlocks,
        ...(group ? { group } : {}),
        ...(p.hidden ? { hidden: true } : {}),
      }
      ;(group && group !== "overlay" ? chrome : body).push(section)
      ids.push(id)
    }
    if (errorsOf(issues).length) return { ok: false, ids: [], issues }
    /* A Materia site's header group holds its announcement bar and its header together: there, one of each type. */
    const frameOf = (g: string) => chrome.filter((s) => s.group === g)
    const twice = (g: string) => (isMateriaInstall(src) ? new Set(frameOf(g).map((s) => s.type)).size < frameOf(g).length : frameOf(g).length > 1)
    for (const g of ["header", "footer"]) if (twice(g)) return { ok: false, ids: [], issues: [{ severity: "error", code: "chrome.two", message: `Only one ${g} per site.` }] }

    const changed = new Map<string, SectionInstance[]>()
    const groupsSent = new Set(chrome.map((s) => String(s.group)))
    const headerOf = (list: SectionInstance[]) => list.filter((s) => isChrome(s) && (s.group === "header" || (!s.group && s.type === "header")))
    const footerOf = (list: SectionInstance[]) => list.filter((s) => isChrome(s) && (s.group === "footer" || (!s.group && s.type === "footer")))
    /*
      Chrome is site-wide and lives on home (universal-chrome.ts reads it
      there). A component sent for a group replaces that group's component;
      a built-in header/footer it replaces is hidden, never deleted
      (section-groups.ts: one of each drawn).
    */
    let home = all.get("home") ?? []
    if (chrome.length) home = home.filter((s) => !(s.group && groupsSent.has(String(s.group)))).map((s) => (!s.group && groupsSent.has(s.type) ? { ...s, hidden: true } : s))
    if (input.page === "home") {
      changed.set("home", [...headerOf(home), ...chrome.filter((s) => s.group === "header"), ...body, ...footerOf(home), ...chrome.filter((s) => s.group === "footer")])
    } else {
      if (chrome.length) changed.set("home", [...headerOf(home), ...chrome.filter((s) => s.group === "header"), ...home.filter((s) => !isChrome(s)), ...footerOf(home), ...chrome.filter((s) => s.group === "footer")])
      changed.set(input.page, [...headerOf(current), ...body, ...footerOf(current)])
    }
    await savePages(changed, all, chrome.length > 0)
    cp.pagesTouched = addUnique(cp.pagesTouched, input.page)
    if (chrome.length) cp.pagesTouched = addUnique(cp.pagesTouched, "home")
    ctx.emit({ kind: "page", page: input.page, title: pageTitleFromKey(input.page), action: newTemplate ? "created" : "updated", sections: body.length })
    const warnings = issues.filter((i) => i.severity === "warning")
    return { ok: true, ids, ...(warnings.length ? { issues: warnings } : {}) }
  }

  async function findSection(page: string, sectionId: string) {
    const all = await pageMap()
    const sections = all.get(page)
    if (!sections) return { error: `There is no page "${page}".` as const }
    const index = sections.findIndex((s) => s.id === sectionId)
    if (index < 0) return { error: `The page ${page} has no section ${sectionId}. list_pages shows the ids.` as const }
    return { all, sections, index, section: sections[index] }
  }

  /**
   * One placed section's settings changed, or (round P, P5: `blockId`) one of its items' settings: a starting
   * template's picture slot or a per-row product binding lives on a block. The patch sees the block as the
   * thing to change (its settings and its type's fields).
   */
  async function updateSection(page: string, sectionId: string, patch: (s: SectionInstance, info: NonNullable<ReturnType<typeof schemaInfo>>, c: RuntimeCapabilities, pageKeys: string[], menus: string[]) => { settings?: Record<string, unknown>; issues: ValidationIssue[] }, blockId?: string): Promise<{ ok: boolean; issues?: ValidationIssue[] }> {
    const wait = blocked()
    if (wait) return { ok: false, issues: [{ severity: "error", code: wait.code, message: wait.message }] }
    const found = await findSection(page, sectionId)
    if ("error" in found) return { ok: false, issues: [{ severity: "error", code: "page.section_missing", message: found.error ?? "" }] }
    const [src, c, settings] = await Promise.all([sources(), caps(), store.readSettings()])
    const info = schemaInfo(found.section.type, src)
    if (!info) return { ok: false, issues: [{ severity: "error", code: "page.unknown_type", message: `${found.section.type} has no schema.` }] }
    const block = blockId ? (found.section.blocks ?? []).find((b) => b.id === blockId) : undefined
    if (blockId && !block) return { ok: false, issues: [{ severity: "error", code: "page.block_missing", message: `${page} › ${sectionId} has no item ${blockId}. list_pages shows the section; its items are in its blocks.` }] }
    const target = block ? ({ ...found.section, type: `${found.section.type} block ${block.type}`, settings: block.settings } as SectionInstance) : found.section
    const fields = block ? { ...info, settings: info.blocks[block.type] ?? [] } : info
    const r = patch(target, fields, c, [...found.all.keys()], Object.keys((settings.menus as Record<string, unknown>) ?? {}))
    if (errorsOf(r.issues).length || !r.settings) return { ok: false, issues: r.issues }
    const next = [...found.sections]
    next[found.index] = block
      ? { ...found.section, blocks: (found.section.blocks ?? []).map((b) => (b.id === block.id ? { ...b, settings: { ...b.settings, ...r.settings } } : b)) }
      : { ...found.section, settings: { ...found.section.settings, ...r.settings } }
    const changed = new Map([[page, next]])
    await savePages(changed, found.all, page === "home" && CHROME_GROUPS.has(String(found.section.group ?? "")))
    cp.pagesTouched = addUnique(cp.pagesTouched, page)
    ctx.emit({ kind: "page", page, title: pageTitleFromKey(page), action: "updated", sections: next.length })
    const warnings = r.issues.filter((i) => i.severity === "warning")
    return { ok: true, ...(warnings.length ? { issues: warnings } : {}) }
  }

  /** Menus sent by the model, written where the site's header draws them. A menu with any bad link is not written, and says why. */
  async function menusWrite(raw: unknown, current: Record<string, unknown>): Promise<{ changed: string[]; issues: ValidationIssue[]; settingsMenus?: Menus }> {
    const issues: ValidationIssue[] = []
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { changed: [], issues: [{ severity: "error", code: "menu.shape", message: 'menus is an object by menu handle: { "main-menu": [{ "title": "Shop", "url": "/products" }] }.' }] }
    const [pages, c, src] = await Promise.all([store.listPages(), caps(), sources()])
    const keys = pages.map((p) => p.key)
    const materia = isMateriaInstall(src)
    const inStore = materia && !!store.readStoreMenus && !!store.writeStoreMenus
    const routes = siteAddresses(keys, c, materia)
    const base: Menus = { ...(inStore ? materiaMenusToStart(await store.readStoreMenus!().catch(() => null), keys) : ((current.menus as Menus) ?? {})) }
    const changed: string[] = []
    for (const [handle, links] of Object.entries(raw as Record<string, unknown>)) {
      if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(handle)) {
        issues.push({ severity: "error", code: "menu.handle", message: `"${handle}" is not a menu handle. This site's menus: ${Object.keys(base).join(", ") || "main-menu"}.` })
        continue
      }
      const r = readMenuLinks(links, (url) => brokenRoute(url, routes), handle)
      if (r.problems.length) {
        issues.push({ severity: "error", code: "menu.link", message: `The menu ${handle} was not changed: ${r.problems.slice(0, 10).join(" ")} Addresses this site has: ${[...routes].filter((x) => !/^\/(account|wishlist)/.test(x)).slice(0, 50).join(", ")}.` })
        continue
      }
      base[handle] = { title: base[handle]?.title ?? (handle === "main-menu" ? "Main menu" : pageTitleFromKey(handle)), links: r.links }
      changed.push(handle)
    }
    if (!changed.length) return { changed, issues }
    if (inStore) {
      const ok = await store.writeStoreMenus!(base).catch(() => false)
      if (!ok) return { changed: [], issues: [...issues, { severity: "error", code: "menu.save", message: "The store's menus could not be saved. Try again." }] }
      return { changed, issues }
    }
    return { changed, issues, settingsMenus: base }
  }

  /* ── the tools ─────────────────────────────────────────────────────── */

  return {
    async list_files({ prefix }) {
      const files = await store.listFiles()
      return { files: files.filter((f) => !prefix || f.path.startsWith(prefix)).map((f) => ({ path: f.path, updatedAt: f.updatedAt })) }
    },

    async read_file({ path }) {
      if (typeof path !== "string" || path.includes("..")) return { path: String(path), missing: true }
      const f = await store.readFile(path)
      if (f) {
        const version = versionOf(f.text)
        cp.known[path] = version
        return { path, content: f.text.slice(0, MAX_READ_CHARS), version }
      }
      const theme = (DEFAULT_THEME_SOURCES as Record<string, string>)[path]
      if (theme) return { path, content: theme.slice(0, MAX_READ_CHARS), version: versionOf(theme) }
      return { path, missing: true }
    },

    async write_file({ path, content, manifest }) {
      if (typeof content !== "string") return { ok: false, path, reason: "invalid", issues: [{ severity: "error", code: "file.content", message: "content must be the whole file as text." }] }
      if (manifest) {
        if (manifest.type !== typeOfPath(path)) return { ok: false, path, reason: "invalid", issues: [{ severity: "error", code: "manifest.type", message: `manifest.type is "${manifest.type}" but the path is ${path}.` }] }
        try {
          content = withManifest(content, manifest)
        } catch {
          return { ok: false, path, reason: "invalid", issues: [{ severity: "error", code: "manifest.shape", message: "The manifest could not be read: props need kind, id and label." }] }
        }
      }
      return commitFile(path, content)
    },

    async edit_file({ path, old, new: replacement }) {
      const f = await store.readFile(path)
      if (!f) return { ok: false, path, reason: "invalid", issues: [{ severity: "error", code: "file.missing", message: `${path} does not exist. Use write_file to create it.` }] }
      if (!cp.known[path]) return { ok: false, path, reason: "conflict", issues: [{ severity: "error", code: "file.unread", message: `Read ${path} before you edit it.` }] }
      if (typeof old !== "string" || !old) return { ok: false, path, reason: "invalid", issues: [{ severity: "error", code: "edit.old", message: "old must be the exact text to replace." }] }
      const count = f.text.split(old).length - 1
      if (count !== 1) return { ok: false, path, reason: "invalid", issues: [{ severity: "error", code: count ? "edit.ambiguous" : "edit.not_found", message: count ? `That text occurs ${count} times in ${path}. Include more around it so it is unique.` : `That text is not in ${path}. Read the file again and copy it exactly.` }] }
      return commitFile(path, f.text.replace(old, String(replacement ?? "")))
    },

    async delete_file({ path }) {
      /* A refusal says why (round M): a bare { ok: false } left the model guessing and retrying. */
      if (!WRITABLE_PATH.test(path)) return { ok: false, reason: `${path} is not one of your files: only sections/ai_*, blocks/ai_* and snippets/ai_* .storelib files can be deleted.` }
      const wait = blocked()
      if (wait) return { ok: false, reason: wait.message }
      const type = typeOfPath(path)
      const pages = await store.listPages()
      const placed = path.startsWith("sections/") ? pages.filter((p) => p.sections.some((s) => s.type === type)).map((p) => p.key) : []
      if (placed.length) return { ok: false, reason: `${path} is placed on ${placed.join(", ")}. Take it off those pages with set_page_sections first.` }
      const r = await store.deleteFile(path, { author: "ai", jobId: job.jobId })
      if (!r.ok) return { ok: false, reason: `${path} could not be deleted${r.error ? `: ${String(r.error).slice(0, 200)}` : ""}.` }
      delete cp.known[path]
      cp.filesTouched = cp.filesTouched.filter((p) => p !== path)
      ctx.emit({ kind: "file", path, action: "deleted", bytes: 0 })
      return { ok: true }
    },

    async list_pages(input) {
      const [pages, settings, c] = await Promise.all([store.listPages(), store.readSettings(), caps()])
      const ask = (input ?? {}) as { page?: unknown; theme?: unknown }
      /*
        Round 83: THE AGENT CAN SEE WHAT IT IS ABOUT TO CHANGE. Before, a placed section came back as an id and a
        type: its current words, its items' ids and the settings its schema allows were visible nowhere, so a model
        adapting a template had to guess setting ids and could not address an item at all. With `page`, one page
        comes back in full; with `theme`, the theme's own settings on a template site.
      */
      if (ask.theme === true) {
        const values = themeValues(settings)
        if (!values) return { pages: [], theme: null, note: "This site has no theme settings of that kind. Its look is set with set_tokens tokens." } as never
        const plain: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(values)) if (v === null || typeof v !== "object") plain[k] = typeof v === "string" && v.length > 200 ? `${v.slice(0, 200)}…` : v
        const schemes: Record<string, unknown> = {}
        const cs = values.color_schemes
        if (cs && typeof cs === "object" && !Array.isArray(cs)) for (const [id, s] of Object.entries(cs as Record<string, { settings?: unknown }>)) schemes[id] = s?.settings ?? {}
        return { pages: [], theme: { settings: plain, color_schemes: schemes }, note: "Change these with set_tokens \"theme\": { \"<id>\": value, \"color_schemes\": { \"<scheme id>\": { \"<colour key>\": \"#hex\" } } }. A value keeps the kind it has now (a number stays a number, a colour a colour, a font its handle form)." } as never
      }
      if (typeof ask.page === "string" && ask.page) {
        const key = ask.page.toLowerCase()
        const p = pages.find((x) => x.key === key)
        if (!p) return { pages: [], error: `There is no page "${key}". Pages: ${pages.map((x) => x.key).join(", ")}.` } as never
        const src = await sources()
        const fieldsText = (fields: { id: string; type: string; options?: string[] }[]) => fields.slice(0, 80).map((f) => (f.options?.length ? `${f.id}=${f.options.slice(0, 12).join("|")}` : `${f.id}:${f.type}`)).join(", ")
        const clipValues = (values: Record<string, unknown> | undefined) => {
          const out: Record<string, unknown> = {}
          for (const [k, v] of Object.entries(values ?? {})) out[k] = typeof v === "string" && v.length > 600 ? `${v.slice(0, 600)}…` : v
          return out
        }
        const list = key === "home" ? p.sections : p.sections.filter((s) => !s.group)
        const seenTypes = new Set<string>()
        /* Round 84: the picture in each slot, by its id, with what it shows and its size when known, so the next picture asked for can sit with its neighbours. */
        const known = new Map(pictureCatalogue(c).map((x) => [x.url, x]))
        const picturesIn = (values: Record<string, unknown> | undefined, fields: { id: string; type: string }[] | undefined, item?: string) =>
          (fields ?? [])
            .filter((f) => (f.type === "image_picker" || f.type === "image") && typeof values?.[f.id] === "string" && known.has(String(values[f.id]).trim()))
            .map((f) => {
              const pic = known.get(String(values![f.id]).trim())!
              return { setting: f.id, ...(item ? { item } : {}), id: pic.id, kind: pic.kind, ...(pic.of ? { of: pic.of } : {}), ...(pic.alt ? { shows: pic.alt } : {}), ...(pic.width && pic.height ? { size: `${pic.width}x${pic.height}` } : {}) }
            })
        const sections = list.map((s) => {
          const info = schemaInfo(s.type, src)
          const first = !seenTypes.has(s.type)
          seenTypes.add(s.type)
          return {
            id: s.id,
            type: s.type,
            ...(s.group ? { group: s.group } : {}),
            ...(s.hidden ? { hidden: true } : {}),
            settings: clipValues(s.settings),
            blocks: (s.blocks ?? []).slice(0, 40).map((b) => ({ id: b.id, type: b.type, settings: clipValues(b.settings) })),
            ...((() => {
              const pics = [...picturesIn(s.settings, info?.settings), ...(s.blocks ?? []).slice(0, 40).flatMap((b) => picturesIn(b.settings, info?.blocks[b.type], b.id))]
              return pics.length ? { pictures: pics } : {}
            })()),
            /* The schema once per type on the page: what may be set, and what each item type may hold. */
            ...(info && first ? { can_set: fieldsText(info.settings) || "(no settings)", ...(Object.keys(info.blocks).length ? { block_types: Object.fromEntries(Object.entries(info.blocks).slice(0, 16).map(([t, f]) => [t, fieldsText(f) || "(no settings)"])) } : {}) } : {}),
          }
        })
        const text = JSON.stringify(sections)
        /* Kept inside what one answer can hold: the longest values shorten first. */
        const fit = text.length > 60_000 ? sections.map((s) => ({ ...s, settings: Object.fromEntries(Object.entries(s.settings).map(([k, v]) => [k, typeof v === "string" && v.length > 160 ? `${v.slice(0, 160)}…` : v])) })) : sections
        return { pages: [{ key: p.key, title: pageTitleFromKey(p.key), sections: fit }], ...(key !== "home" && list.length < p.sections.length ? { note: "The header and footer are the site's, shown on home." } : {}) } as never
      }
      const seo = (settings.page_seo ?? {}) as Record<string, { title?: string }>
      /* The templates too, stored or not (round N): each says where a visitor meets it and what its sections can read. */
      const templates = new Map(templatesFor(c).map((t) => [t.key, t]))
      const listed = pages.map((p) => {
        const t = templates.get(p.key)
        return { key: p.key, title: t?.title ?? (seo[p.key]?.title || pageTitleFromKey(p.key)), sections: p.sections.map((s) => ({ id: s.id, type: s.type, ...(s.group ? { group: s.group } : {}) })), ...(t ? { template: true, stored: true, url: t.url, reads: t.reads } : {}) }
      })
      const have = new Set(pages.map((p) => p.key))
      for (const t of templates.values()) if (!have.has(t.key)) listed.push({ key: t.key, title: t.title, sections: [], template: true, stored: false, url: t.url, reads: t.reads })
      return { pages: listed }
    },

    async add_page({ key, title, seo }) {
      const wait = blocked()
      if (wait) return { ok: false, key, error: wait.message }
      const k = String(key ?? "").toLowerCase()
      if (isTemplateKey(k)) return { ok: false, key: k, error: `"${k}" is a template the site already has (list_pages). Design it with set_page_sections page "${k}"; it needs no add_page.` }
      if (!isPageKey(k) || RESERVED_PAGE_KEYS.has(k)) return { ok: false, key: k, error: `"${k}" cannot be a page: use lowercase letters, digits and dashes, and not a name the platform serves (${[...RESERVED_PAGE_KEYS].slice(0, 8).join(", ")}...).` }
      const all = await pageMap()
      if (all.has(k)) return { ok: false, key: k, error: `The page ${k} already exists.` }
      const name = String(title ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || pageTitleFromKey(k)
      const homeChrome = (all.get("home") ?? []).filter((s) => CHROME_GROUPS.has(String(s.group ?? "")))
      await store.writePages([{ key: k, sections: [...homeChrome.filter((s) => s.group === "header"), ...homeChrome.filter((s) => s.group === "footer")] }])
      const settings = await store.readSettings()
      const pageSeo = { ...((settings.page_seo as Record<string, unknown>) ?? {}) }
      pageSeo[k] = { title: (seo?.title ?? name).slice(0, 70), ...(seo?.description ? { description: String(seo.description).slice(0, 160) } : {}) }
      /*
        ROUND 26: THE LINK GOES IN THE MENU THE HEADER DRAWS (./site-menus.ts). A Materia site's header and footer
        draw the STORE's menus, at /pages/<key>; anything else draws the theme's own settings.menus, at /<key>.
      */
      if (await onMateria()) {
        await store.writeSettings({ page_seo: pageSeo })
        const url = materiaPagePath(k)
        let menu: "store" | "none" = "none"
        try {
          const start = materiaMenusToStart(await store.readStoreMenus!(), [...all.keys(), k])
          if (await store.writeStoreMenus!(withPageLink(start, "main-menu", name, url))) menu = "store"
        } catch {
          /* The page is made whatever happens to its link; the answer says so. */
        }
        cp.pagesTouched = addUnique(cp.pagesTouched, k)
        ctx.emit({ kind: "page", page: k, title: name, action: "created", sections: 0 })
        return { ok: true, key: k, menu, url, ...(menu === "none" ? { error: "The page was made, but its link could not be added to the store's Main menu. Link it from a section, or try again." } : {}) }
      }
      const menus = withPageLink(((settings.menus as Menus) ?? {}) as Menus, "main-menu", name, pagePath(k))
      await store.writeSettings({ page_seo: pageSeo, menus })
      cp.pagesTouched = addUnique(cp.pagesTouched, k)
      ctx.emit({ kind: "page", page: k, title: name, action: "created", sections: 0 })
      return { ok: true, key: k, menu: "theme", url: pagePath(k) }
    },

    /*
      ROUND 26: A PAGE TAKEN OFF, AND EVERY LINK TO IT (./site-menus.ts): from the store's menus on a Materia site,
      from the theme's otherwise. Never home or a template; never in a one-component edit.
    */
    async remove_page({ key }) {
      const wait = blocked()
      if (wait) return { ok: false, key: String(key ?? ""), error: wait.message }
      const k = String(key ?? "").toLowerCase()
      if (job.edit) return { ok: false, key: k, error: "An edit of one component does not remove pages." }
      if (k === "home" || isTemplateKey(k)) return { ok: false, key: k, error: `"${k}" cannot be removed: it is ${k === "home" ? "the home page" : "a template the site needs"}.` }
      const all = await pageMap()
      if (!all.has(k)) return { ok: false, key: k, error: `There is no page "${k}" (list_pages).` }
      if (!store.deletePage) return { ok: false, key: k, error: "Pages cannot be removed here." }
      const gone = await store.deletePage(k)
      if (!gone.ok) return { ok: false, key: k, error: gone.error ?? "The page could not be removed." }
      let unlinked = 0
      const settings = await store.readSettings()
      const theme = withoutPageLinks(((settings.menus as Menus) ?? {}) as Menus, pageAddresses(k))
      const seo = { ...((settings.page_seo as Record<string, unknown>) ?? {}) }
      delete seo[k]
      await store.writeSettings({ page_seo: seo, ...(theme.removed ? { menus: theme.menus } : {}) })
      unlinked += theme.removed
      if (await onMateria()) {
        try {
          const stored = await store.readStoreMenus!()
          if (stored) {
            const out = withoutPageLinks(stored, pageAddresses(k))
            if (out.removed && (await store.writeStoreMenus!(out.menus))) unlinked += out.removed
          }
        } catch {
          /* The page is gone whatever happens to the menu; the count says what was unlinked. */
        }
      }
      cp.pagesTouched = cp.pagesTouched.filter((p) => p !== k)
      ctx.emit({ kind: "page", page: k, title: pageTitleFromKey(k), action: "removed", sections: 0 })
      return { ok: true, key: k, unlinked }
    },

    set_page_sections: placeSections,

    async set_section_settings({ page, sectionId, settings, blockId }) {
      return updateSection(
        page,
        sectionId,
        (s, info, c, pageKeys, menus) => {
          const r = cleanSettings(s.type, settings, info.settings, c, pageKeys, menus, `${page} › ${sectionId}`)
          /* Every setting left out (none of them is the section's) is a refusal, not ok with warnings: nothing changed. */
          if (!Object.keys(r.settings).length) return { issues: [...r.issues, { severity: "error", code: "settings.nothing", message: `${page} › ${sectionId}: nothing was changed, because none of the ids sent is a setting of ${s.type}. Its settings are: ${info.settings.map((f) => (f.options?.length ? `${f.id}=${f.options.slice(0, 8).join("|")}` : `${f.id}:${f.type}`)).slice(0, 60).join(", ") || "(none)"}.${blockId ? "" : ` Words that belong to one of its items are set with blockId (list_pages with "page": "${page}" shows the items and their ids).`}` }] }
          return r
        },
        typeof blockId === "string" && blockId ? blockId : undefined,
      )
    },

    /*
      THE SITE'S SHARED SETTINGS. Changed on purpose (round 83):
        - gone: the refusal of a heading font from a list of "overused" faces, and the DESIGN.md contract written
          from a validated concept. A font is the model's choice. Kept: what the creator changed in Theme settings
          stays theirs (protectOverrides), and a DESIGN.md a site already has follows the settings.
        - new, `theme`: a site built on a Storelib template keeps its look in the theme's own settings (fonts,
          colour schemes, buttons, spacing), which no tool could reach, so such a site kept the template's look
          whatever the model decided. Only ids the theme has, each value the kind it holds now.
        - new, `menus`: the menus the header and footer draw. A template arrives with sample links (to its sample
          collections and pages) that nothing could change. Every address is checked against the site's real ones.
    */
    async set_tokens(input) {
      const { settings } = input
      let { tokens } = input
      const more = input as { theme?: unknown; menus?: unknown }
      const wait = blocked()
      if (wait) return { ok: false, changed: [], issues: [{ severity: "error", code: wait.code, message: wait.message }] }
      const current = await store.readSettings()
      const issues: ValidationIssue[] = []
      const changed: string[] = []
      const write: Record<string, unknown> = {}
      const themeNow = themeValues(current)
      const hasTokens = !!tokens && typeof tokens === "object" && Object.keys(tokens).length > 0
      if (!hasTokens) tokens = {} as typeof tokens
      /* Tokens the creator changed since the AI last set them are theirs: kept unless the request asks for that kind of change. Their edit wins. */
      const guarded = hasTokens ? protectOverrides(tokens as never, current, job.prompt) : { tokens, kept: [] as string[] }
      if (guarded.kept.length) {
        tokens = guarded.tokens as typeof tokens
        issues.push({ severity: "warning", code: "token.user_override", message: `Kept what the creator set in Theme settings: ${guarded.kept.join(", ")}. Change these only when the request asks for it.` })
      }
      if (hasTokens || settings !== undefined) {
        const mapped = (deps.tokensToSettings ?? tokensToThemeSettings)(tokens ?? {}, current)
        /* The site's own Theme settings (round N, N5, lib/ai-builder/site-settings.ts), read against the tokens this call sets. */
        const declared = settings === undefined ? null : designSettingsWrite(settings, { ...current, ...mapped.settings })
        Object.assign(write, mapped.settings, declared?.settings ?? {})
        issues.push(...mapped.issues, ...(declared?.issues ?? []))
        changed.push(...Object.keys(write).filter((k) => JSON.stringify(current[k]) !== JSON.stringify(write[k])))
        if (themeNow && hasTokens && more.theme === undefined) issues.push({ severity: "warning", code: "token.theme_site", message: "This site stands on a Storelib template: its sections read the theme's own settings, not these tokens (tokens reach only your own ai_ components). To change its fonts, colours, buttons or spacing send \"theme\" (list_pages with \"theme\": true shows the ids)." })
      }
      if (more.theme !== undefined) {
        const r = themeWrite(more.theme, themeNow)
        issues.push(...r.issues)
        if (r.changed.length && r.values) {
          write.shopify = r.values
          changed.push(...r.changed.map((k) => `theme.${k}`))
        }
      }
      if (more.menus !== undefined) {
        const r = await menusWrite(more.menus, current)
        issues.push(...r.issues)
        if (r.settingsMenus) write.menus = r.settingsMenus
        changed.push(...r.changed.map((h) => `menu.${h}`))
      }
      if (Object.keys(write).length && changed.length) {
        /* The contract's metadata records what the AI set, so a later change by the creator reads as theirs; a DESIGN.md the site already has follows the new settings. */
        const after = { ...current, ...write }
        await store.writeSettings({ ...write, [DESIGN_CONTRACT_SETTING]: recordAiTokens(after, readContractMeta(current)) })
        try {
          const file = await store.readFile(DESIGN_MD_PATH)
          const next = file ? designMdFromSettings(file.text, after) : null
          if (file && next !== null && next !== file.text) await store.writeFile(DESIGN_MD_PATH, next, { expectedVersion: versionOf(file.text), author: "ai", jobId: job.jobId })
          /* A site of the AI's own components gets the file the first time its tokens are set: the values only, so Theme settings and the code editor show one thing. */
          if (!file && hasTokens) await store.writeFile(DESIGN_MD_PATH, designMdOfSettings(after, "Site"), { expectedVersion: null, author: "ai", jobId: job.jobId })
        } catch {
          /* the file follows on the next settings save */
        }
      }
      if (changed.length) ctx.emit({ kind: "tokens", changed })
      /* Nothing set is not ok, whatever the reason (round M): every value refused, or nothing sent. */
      if (!changed.length) return { ok: false, changed: [], issues: issues.length ? issues.map((i) => ({ ...i, severity: "error" as const })) : [{ severity: "error", code: "token.none", message: "Nothing was set. Send tokens (colors, fonts, radius, spacing, motion, typeScale, shadow, custom), settings, theme (a template site's own theme settings) or menus." }] }
      return { ok: true, changed, ...(issues.length ? { issues } : {}) }
    },

    async list_capabilities() {
      const [c, pages, settings, src] = await Promise.all([caps(), store.listPages(), store.readSettings(), sources()])
      const seo = (settings.page_seo ?? {}) as Record<string, { title?: string }>
      const materia = isMateriaInstall(src)
      /* Round 83: the menus with their links, from where the header really draws them, and each page at its real address. */
      const drawn = (materia && store.readStoreMenus ? materiaMenusToStart(await store.readStoreMenus().catch(() => null), pages.map((p) => p.key)) : ((settings.menus as Menus) ?? {})) as Menus
      const menus = Object.entries(drawn ?? {}).map(([handle, m]) => ({ handle, title: m?.title ?? handle, links: m?.links ?? [] }))
      return {
        ...c,
        forms: formPickerOn(deps) ? c.forms : [],
        pages: pages.map((p) => ({ key: p.key, title: seo[p.key]?.title || pageTitleFromKey(p.key), url: materia && p.key !== "home" && !isTemplateKey(p.key) ? materiaPagePath(p.key) : pagePath(p.key) })),
        menus,
        /* Round 84: every picture an image setting can take by id: the store's own, and the ones this job made, each with what it was asked to show and where it went. */
        pictures: pictureCatalogue(c),
        ...(cp.images?.list?.length ? { made_in_this_job: cp.images.list.map((m) => ({ id: m.id, shows: m.alt || "(decoration)", asked: m.asked, size: `${m.width}x${m.height}`, source: m.source, ...(m.placed ? { placed: m.placed } : {}) })) } : {}),
      }
    },

    async bind_data({ page, sectionId, prop, kind, ids, blockId }) {
      const control = BINDING_CONTROL[kind as DataBindingKind]
      if (!control) return { ok: false, issues: [{ severity: "error", code: "binding.kind", message: `Unknown binding kind "${kind}".` }] }
      if (kind === "form" && !formPickerOn(deps)) return { ok: false, issues: [{ severity: "error", code: "binding.form_unavailable", message: "Forms cannot be bound yet: the editor has no form picker. Link to the form's page with a url setting." }] }
      const list = Array.isArray(ids) ? ids.filter((x) => typeof x === "string") : []
      const single = !kind.endsWith("s")
      if (!list.length || (single && list.length !== 1)) return { ok: false, issues: [{ severity: "error", code: "binding.ids", message: single ? "Give exactly one id." : "Give at least one id." }] }
      return updateSection(page, sectionId, (s, info, c, pageKeys, menus) => {
        const field = info.settings.find((f) => f.id === prop)
        const same = info.settings.filter((f) => f.type === control).map((f) => f.id)
        if (!field) return { issues: [{ severity: "error", code: "binding.prop", message: `${s.type} has no setting "${prop}". ${same.length ? `Its ${control} settings: ${same.join(", ")}.` : `It has no ${control} setting, so it cannot be bound to a ${kind}; its settings are ${info.settings.map((f) => `${f.id}:${f.type}`).slice(0, 30).join(", ") || "(none)"}.`}` }] }
        if (field.type !== control) return { issues: [{ severity: "error", code: "binding.control", message: `"${prop}" is a ${field.type}, not a ${control}. A ${kind} binding needs a ${control} setting${same.length ? `: ${same.join(", ")}` : `, and ${s.type} has none`}.` }] }
        const bad = unknownBindingIds(control, list, c, pageKeys, menus)
        if (bad.length) {
          const real = kind.startsWith("product") ? c.products.map((p) => `${p.id} (${p.title})`) : kind.startsWith("collection") ? c.collections.map((x) => `${x.id} (${x.title})`) : kind === "community" ? c.communities.map((x) => `${x.id} (${x.name})`) : kind === "form" ? c.forms.map((f) => `${f.id} (${f.title})`) : kind === "page" ? pageKeys : menus
          /* Round 31: a refused product binding is remembered until it is made good; finish is refused while the setting is still empty (./store-check.ts). */
          if (kind === "product" || kind === "products") cp.refusedBindings = [...new Set([...(cp.refusedBindings ?? []), `${page}:${sectionId}:${prop}`])]
          return { issues: [{ severity: "error", code: "binding.unknown_id", message: `${bad.join(", ")} ${bad.length === 1 ? "is" : "are"} not in this store. ${real.length ? `The real ones: ${real.slice(0, 30).join(", ")}.` : `The store has no ${kind.replace(/s$/, "")} to bind, so leave this setting empty.`}` }] }
        }
        if (cp.refusedBindings?.length) cp.refusedBindings = cp.refusedBindings.filter((k) => k !== `${page}:${sectionId}:${prop}`)
        return { settings: { [prop]: single ? list[0] : list }, issues: [] }
      }, typeof blockId === "string" && blockId ? blockId : undefined)
    },

    /* Changed on purpose (round 83): starting templates are a design reference, so the tool is no longer offered (./tool-specs.ts TOOL_LIST) and answers nothing. */
    async list_templates() {
      return { ok: false, reason: "There are no starting templates to browse. Build from the request, the store's data and the site as it is." } as never
    },

    /* Changed on purpose (round 83): how Storelib works (lib/storelib-ai/knowledge.ts), not a design library. */
    async search_knowledge({ query, limit }) {
      const search = deps.knowledge ?? platformKnowledge()
      const entries = await search({ query: String(query ?? "").slice(0, 300), limit: Math.min(8, Math.max(1, Number(limit) || 4)) }).catch(() => [])
      return { entries: entries.map((e) => ({ id: e.id, kind: e.kind, title: e.title, body: e.body.slice(0, 9_000) })) }
    },

    async validate({ path }) {
      const issues = await validateAll(ctx, path ? { path } : {})
      ctx.emit({ kind: "validation", ...(path ? { path } : {}), errors: errorsOf(issues).length, warnings: issues.length - errorsOf(issues).length })
      return { ok: errorsOf(issues).length === 0, issues: issues.slice(0, 40) }
    },

    async render_check({ page }) {
      const r = await renderPage(ctx, page)
      return { ok: r.ok, issues: r.issues.slice(0, 30), htmlBytes: r.htmlBytes }
    },

    /*
      THE PLAN, AND PROGRESS. Changed on purpose (round 83): this used to refuse a plan until a visual concept
      passed a validator (required fields, a contrast rule, a check against a chosen art direction and a list of
      cliches), and until home listed ten sections with each one citing a theme section. None of that is judged
      now. The model's notes on the look are kept as it wrote them (`design`, or an old-style `concept` in any
      shape), the plan's pages are only read, and the task list is what finish holds the job to.
    */
    async report_progress(input) {
      const { phase, label, tasks, pages } = input
      const more = input as { design?: unknown; concept?: unknown }
      const words = String(label ?? "").slice(0, 120)
      if (Array.isArray(tasks)) cp.openTasks = tasks.filter((t) => typeof t === "string" && t.trim()).map((t) => t.trim().slice(0, 160)).slice(0, 30)
      const notes: string[] = []
      const design = typeof more.design === "string" ? more.design : more.concept === undefined || more.concept === null ? "" : typeof more.concept === "string" ? more.concept : JSON.stringify(more.concept)
      if (design.trim()) {
        cp.design = design.trim().slice(0, 4_000)
        const shaped = readConcept(more.concept)
        if (shaped.ok === true) cp.concept = shaped.concept
        notes.push("Your notes on the look are kept, and are shown to you again whenever this job resumes.")
      }
      if (pages !== undefined && !job.edit) {
        const read = readSitePlan(pages, await caps())
        if (read.ok === false) {
          if (needsPlan()) ctx.setPhase("plan", words)
          return {
            ok: false,
            reason: `The plan's pages could not be read${cp.sitePlan ? " (your earlier plan stays)" : ""}. Fix each item below and send "pages" again with report_progress phase "plan".`,
            issues: read.missing.slice(0, 30).map((m) => ({ severity: "error" as const, code: "plan.site_invalid", message: m.slice(0, 400) })),
          }
        }
        cp.sitePlan = read.plan
        notes.push(`Your plan is kept:\n${describeSitePlan(read.plan)}`)
      }
      if (Array.isArray(tasks)) notes.push(cp.openTasks.length ? `${cp.openTasks.length} step${cp.openTasks.length === 1 ? "" : "s"} open. Send "tasks" again as they are done, with only what is still open.` : "No steps open.")
      if (needsPlan()) {
        ctx.setPhase("plan", words)
        if (phase !== "plan") return { ok: false, reason: planFirst, issues: [{ severity: "error", code: "plan.site_missing", message: planFirst }] }
        return { ok: true, note: `${notes.length ? `${notes.join("\n\n")}\n\n` : ""}The site can be changed once the plan's "pages" are in: report_progress phase "plan" with pages, e.g. [{ "key": "home", "sections": ["..."] }].` }
      }
      if (pages !== undefined && !job.edit && phase === "plan") {
        ctx.setPhase("build", "Building the site")
        return { ok: true, note: `${notes.join("\n\n")}\n\nThe site is open to change. Build all of the plan.` }
      }
      ctx.setPhase(phase === "finish" || phase === "verify" ? cp.phase : phase, words)
      return { ok: true, ...(notes.length ? { note: notes.join("\n\n") } : {}) }
    },

    finish: (input) => ctx.onFinish(input),

    generate_image: (input) => generate(input ?? ({} as AgentToolInputs["generate_image"])),
    find_photo: ({ query, aspect, purpose, alt, decorative, place }) => picture("find", { text: String(query ?? ""), aspect, purpose, alt, decorative, place }),
  }
}

/* ── shared by the validate tool and the verify phase ─────────────────── */

/**
 * Every file this job touched (or one) and the site. An edit job checks only
 * what it touched: the rest of the site is the creator's and is not its
 * business to judge, let alone change.
 */
export async function validateAll(ctx: Pick<ToolContext, "job" | "deps" | "cp">, opts: { path?: string } = {}): Promise<ValidationIssue[]> {
  const { deps, job, cp } = ctx
  const store = deps.store
  const [files, pages, theme] = await Promise.all([store.listFiles(), store.listPages(), store.readSettings()])
  const src: Record<string, string> = {}
  for (const f of files) if (f.text.trim()) src[f.path] = f.text
  const issues: ValidationIssue[] = []
  if (cp.caps === undefined) cp.caps = (await deps.capabilities().catch(() => null)) ?? null
  const paths = opts.path ? [opts.path] : cp.filesTouched
  for (const path of paths) {
    const text = src[path]
    if (text === undefined) {
      if (opts.path) issues.push({ severity: "error", code: "file.missing", message: `${path} does not exist.`, path })
      continue
    }
    const type = typeOfPath(path)
    issues.push(...validateFile(path, text, { instances: pages.flatMap((p) => p.sections.filter((s) => s.type === type)), theme, sources: src, lenient: (cp.repairs[path] ?? 0) >= 2, formPicker: formPickerOn(deps), brief: job.prompt, caps: cp.caps ?? null, ...(job.edit ? { slop: false } : {}) }))
  }
  if (!opts.path) {
    issues.push(...validateSite({ pages, sources: src, settings: theme, caps: cp.caps ?? null, mode: job.mode, ...(job.edit || job.redesign === "changes" ? { only: new Set(cp.pagesTouched) } : {}) }))
  }
  return issues
}

/** One page drawn and checked, with the runtime errors the editor reported for it. */
export async function renderPage(ctx: Pick<ToolContext, "deps" | "cp">, page: string): Promise<{ ok: boolean; issues: ValidationIssue[]; htmlBytes: number; drawn?: { html: string; css: string } }> {
  const { deps, cp } = ctx
  const [files, pages, settings] = await Promise.all([deps.store.listFiles(), deps.store.listPages(), deps.store.readSettings()])
  const p = pages.find((x) => x.key === page)
  if (!p) return { ok: false, issues: [{ severity: "error", code: "page.missing", message: `There is no page "${page}".` }], htmlBytes: 0 }
  const src: Record<string, string> = {}
  for (const f of files) if (f.text.trim()) src[f.path] = f.text
  if (cp.caps === undefined) cp.caps = (await deps.capabilities().catch(() => null)) ?? null
  const routes = siteRoutes(pages.map((x) => x.key), cp.caps ?? null)
  const r = await (deps.renderCheck ?? renderCheckPage)({ page, sections: p.sections, settings, sources: src, routes, capabilities: cp.caps ? { ...cp.caps, pages: pages.map((x) => ({ key: x.key, title: x.key, url: pagePath(x.key) })) } : null })
  const runtime = (await deps.previewErrors?.().catch(() => []))?.filter((e) => e.page === page) ?? []
  const issues = [...r.issues, ...runtime.slice(0, 10).map((e) => ({ severity: "error" as const, code: "runtime.preview", message: `The editor's preview hit an error in section ${e.sectionId}: ${e.message.slice(0, 200)}`, sectionId: e.sectionId }))]
  return { ok: r.ok && !runtime.length, issues, htmlBytes: r.htmlBytes, ...(r.drawn ? { drawn: r.drawn } : {}) }
}
