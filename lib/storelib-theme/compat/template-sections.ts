/**
 * ===========================================================================
 *  WHICH TEMPLATE A SECTION BELONGS TO (round 71)
 * ===========================================================================
 * Every Storelib template is the same Materia theme with its own pages, so
 * every website made from one has all of Materia's section files, the sound
 * pack table and the XP windows among them. Add section listed them all: a
 * running coach's site offered "XP desktop and taskbar" and "Sound table".
 *
 * The owner: a template's own sections are offered only on that template's
 * websites. This is that, written down as data:
 *
 *   TEMPLATE_SECTIONS  each template's own sections. Read from the templates'
 *                      own JSON (which pages place which section) and the
 *                      file names (`xpshop-window` is XP shop's), checked
 *                      against both by tests/section-library-r71.test.ts so a
 *                      new template section cannot be missed.
 *   SHARED             a few sections more than one template is about: the
 *                      two sample pack templates share theirs, a section a
 *                      second template places is that template's too, and
 *                      the clothing rails belong to the clothing templates.
 *   RETIRED            sections no longer offered anywhere (Discount price).
 *
 * Every other section is universal and stays in every library.
 *
 * A website that already placed a section keeps it: its file stays in the
 * install, so it draws and edits as before, and Add section still offers it
 * there (`placed`). Only a retired one is never offered again.
 *
 * Pure and small: read by the editor's Add section (client) and by the AI's
 * catalogue and section tools (server). It never reads the catalogue.
 */
import { CODE_TEMPLATES } from "@/lib/themes/marketplace-shared"

/** No longer offered anywhere. Sites that placed one keep drawing it from the install's own file. */
export const RETIRED_SECTION_TYPES: ReadonlySet<string> = new Set(["dynamic-pricing"])

/** The two sample and sound pack stores. */
const SOUND = ["samples", "soundpacks"] as const
/** The clothing stores, which a garment rail is for (and the base theme's size guide and store pages, lib/themes/template-packages.ts). */
export const CLOTHING_TEMPLATES = ["capstees", "clothing", "merch", "outerwear", "podshop", "rail", "space", "streetwear"] as const
const CLOTHING = CLOTHING_TEMPLATES

/** Each template's own sections, by the template's folder (CODE_TEMPLATES `template`). */
export const TEMPLATE_SECTIONS: Readonly<Record<string, readonly string[]>> = {
  artbooks: ["artbooks-diptych", "artbooks-editorial", "artbooks-spreads"],
  course2: ["course2-contact", "course2-cta", "course2-curriculum", "course2-offer", "course2-teacher"],
  creator: ["creator-hello", "creator-help", "creator-letter", "creator-shelf", "creator-story"],
  /* Templates round 31: Link in bio. */
  linkbio: ["linkbio-profile"],
  merch: ["merch-categories", "merch-features", "merch-gallery", "merch-hero", "merch-image-text", "merch-look", "merch-offer-bar", "merch-reviews"],
  newleaf: ["newleaf-action", "newleaf-buy-band", "newleaf-hero", "newleaf-inside", "newleaf-intro", "newleaf-product-band", "newleaf-shelf", "newleaf-steps", "newleaf-wordmark"],
  notionpage: ["notionpage-cards", "notionpage-hero"],
  notionsite: ["notionsite-hero"],
  /* Templates round 31: Self paced course. */
  plainwork: ["plainwork-hero", "plainwork-syllabus"],
  podshop: ["podshop-reviews"],
  posters: ["posters-faq", "posters-image-links", "posters-wave-band"],
  renaissance: ["renaissance-bonuses", "renaissance-curriculum"],
  retro: ["retro-desktop", "retro-dialog", "retro-help", "retro-shop", "retro-statusbar", "retro-tiles", "retro-window"],
  samples: ["samples-audio-tracks", "samples-creator", "samples-journal", "samples-pack-cards", "samples-pack-contents", "samples-release-hero", "samples-reviews", "samples-ticker"],
  soundpacks: ["soundpacks-contents", "soundpacks-cover-hero", "soundpacks-hero", "soundpacks-pack-row", "soundpacks-track-table"],
  space: ["space-clock", "space-product-grid", "space-starfield"],
  /* Templates round 31: Cohort course. */
  takeone: ["takeone-hero", "takeone-weeks"],
  vsl: ["vsl-cards", "vsl-cta", "vsl-faq", "vsl-fit", "vsl-footer", "vsl-header", "vsl-hero", "vsl-logos", "vsl-offer", "vsl-reviews", "vsl-split", "vsl-stats"],
  vslfunnel: ["vslfunnel-video"],
  /* Templates round 31: High ticket VSL. */
  vslhigh: ["vslhigh-player", "vslhigh-stack", "vslhigh-sticky"],
  workspace: ["workspace-creator", "workspace-hero", "workspace-reviews", "workspace-tour"],
  xpshop: ["xpshop-desktop", "xpshop-footer", "xpshop-help", "xpshop-reviews", "xpshop-shop", "xpshop-tiles", "xpshop-window"],
}

/** Sections that belong to more than one template: these lists replace the single owner above. */
export const SHARED_SECTIONS: Readonly<Record<string, readonly string[]>> = {
  /* The sample pack and sound pack stores sell the same kind of thing, and Sound packs places two of Sample packs' own. */
  ...Object.fromEntries([...TEMPLATE_SECTIONS.samples, ...TEMPLATE_SECTIONS.soundpacks].map((t) => [t, SOUND])),
  /* Placed by a second template's own pages (templates/vslfunnel and templates/challenge). */
  "course2-curriculum": ["course2", "vslfunnel"],
  /* Templates round 31: Self paced course places it too (one whole free lesson). */
  "vslfunnel-video": ["challenge", "plainwork", "vslfunnel"],
  /* Redline's garment rails: for a shop that sells clothes. */
  "boutique-rail": CLOTHING,
  "hanging-rail": CLOTHING,
  "try-the-look": CLOTHING,
}

const OWNERS: ReadonlyMap<string, readonly string[]> = (() => {
  const m = new Map<string, readonly string[]>()
  for (const [template, types] of Object.entries(TEMPLATE_SECTIONS)) for (const t of types) m.set(t, [template])
  for (const [t, owners] of Object.entries(SHARED_SECTIONS)) m.set(t, owners)
  return m
})()

/** The templates a section belongs to, or null for a universal one. */
export function sectionOwners(type: string): readonly string[] | null {
  return OWNERS.get(type) ?? null
}

export const isTemplateSection = (type: string): boolean => OWNERS.has(type)

/**
 * What a website may be offered. `template` is the template it was made from (null when it is not known, or not
 * one of Storelib's); `placed` the section types it already has on any page.
 */
export interface SectionScope {
  template?: string | null
  placed?: ReadonlySet<string> | readonly string[]
}

/** Whether Add section, and the AI, may offer `type` on this website. */
export function sectionOffered(type: string, scope: SectionScope = {}): boolean {
  if (RETIRED_SECTION_TYPES.has(type)) return false
  const owners = OWNERS.get(type)
  if (!owners) return true
  if (scope.template && owners.includes(scope.template)) return true
  const placed = scope.placed
  return !!placed && (Array.isArray(placed) ? (placed as readonly string[]).includes(type) : (placed as ReadonlySet<string>).has(type))
}

/** `types` without what this website is not offered. Returns the same array when nothing is taken out. */
export function scopeSectionTypes<T extends string>(types: readonly T[], scope: SectionScope = {}): T[] {
  const out = types.filter((t) => sectionOffered(t, scope))
  return out.length === types.length ? (types as T[]) : out
}

/* ── which template a website was made from ─────────────────────────────── */

const TEMPLATE_IDS: ReadonlySet<string> = new Set(CODE_TEMPLATES.map((t) => t.template))
const TEMPLATE_BY_LISTING: ReadonlyMap<string, string> = new Map(CODE_TEMPLATES.map((t) => [t.slug, t.template]))

export const isTemplateId = (id: unknown): id is string => typeof id === "string" && TEMPLATE_IDS.has(id)

/** The key in an install's `compat` settings that names its template (written by lib/themes/template-install.ts). */
export const TEMPLATE_SETTINGS_KEY = "template"

/** The template an install's settings name: its own note, else the marketplace listing it was added from. */
export function templateOfSettings(settings: unknown): string | null {
  const s = settings && typeof settings === "object" ? (settings as Record<string, unknown>) : null
  const compat = s?.compat && typeof s.compat === "object" ? (s.compat as Record<string, unknown>) : null
  if (!compat) return null
  if (isTemplateId(compat[TEMPLATE_SETTINGS_KEY])) return compat[TEMPLATE_SETTINGS_KEY] as string
  const listing = typeof compat.listing === "string" ? TEMPLATE_BY_LISTING.get(compat.listing) : undefined
  return listing ?? null
}

type PageLike = { sections?: unknown; draft_sections?: unknown }

const sectionsOfPage = (p: PageLike): unknown[] => [
  ...(Array.isArray(p.draft_sections) ? p.draft_sections : []),
  ...(Array.isArray(p.sections) ? p.sections : []),
]

/** Every section type a website has placed, on any page, live or in its draft. */
export function placedSectionTypes(pages: readonly PageLike[] | undefined | null): Set<string> {
  const out = new Set<string>()
  for (const p of pages ?? []) {
    for (const s of sectionsOfPage(p)) {
      const type = s && typeof s === "object" ? (s as { type?: unknown }).type : undefined
      if (typeof type === "string" && type) out.add(type)
    }
  }
  return out
}

/* A template's own pictures are named after it (theme-packages/materia/templates/<t>/assets/<t>-hero.webp). */
const ASSET_NAME = /(?:^|[/"'\s(])([a-z0-9]+)-[a-z0-9_-]+\.(?:webp|avif|jpe?g|png|gif|svg|mp4|webm|mp3|wav)\b/g

/**
 * The template a website came from, for one that has no note of it (made before round 71): read from what it
 * placed. Each section only one template has is a strong sign of it, and each of a template's own pictures still on
 * its pages a weak one. Null when nothing points anywhere, or two templates point equally.
 */
export function inferSiteTemplate(pages: readonly PageLike[] | undefined | null): string | null {
  const score = new Map<string, number>()
  const add = (t: string, n: number) => score.set(t, (score.get(t) ?? 0) + n)
  for (const type of placedSectionTypes(pages)) {
    const owners = OWNERS.get(type)
    if (owners && owners.length === 1) add(owners[0], 5)
    else if (owners && owners.length <= 2) for (const o of owners) add(o, 2)
  }
  for (const p of pages ?? []) {
    let text = ""
    try {
      text = JSON.stringify(sectionsOfPage(p))
    } catch {
      continue
    }
    for (const m of text.matchAll(ASSET_NAME)) if (TEMPLATE_IDS.has(m[1])) add(m[1], 1)
  }
  let best: string | null = null
  let top = 0
  let tie = false
  for (const [t, n] of score) {
    if (n > top) {
      best = t
      top = n
      tie = false
    } else if (n === top) tie = true
  }
  return best && !tie ? best : null
}

/** A website's scope: the template its settings name, else the one its pages point to, and what it placed. */
export function siteSectionScope(input: { settings?: unknown; pages?: readonly PageLike[] | null }): { template: string | null; placed: Set<string> } {
  return { template: templateOfSettings(input.settings) ?? inferSiteTemplate(input.pages), placed: placedSectionTypes(input.pages) }
}
