/**
 * ===========================================================================
 *  THE PICTURES ON A FINISHED SITE, AS FACTS (round 84)
 * ===========================================================================
 * Nothing here asks how a picture looks. Each check is something a visitor
 * can see is wrong, or something untrue, whatever the site's design:
 *
 *   demoPictureIssues    a picture the template arrived with is still on a
 *                        page: somebody else's photograph (template.demo_picture)
 *   repeatedPictureIssues the same picture in two different spots (image.repeated)
 *   inventedProofIssues  a made or stock face beside a person's name in a
 *                        testimonial, review or team item: an invented person
 *                        shown as a real one (truth.invented_person); and a made
 *                        or stock picture standing in for a product the store
 *                        sells (truth.product_stand_in)
 *   addressIssues        a picture setting holding something that is not a
 *                        picture's address (image.address)
 *   altIssues            a picture with an alt setting left empty (image.alt_missing)
 *
 * `pictureUses` is the list they all read: every picture setting of every
 * placed section and item that holds a value, found through the section's own
 * schema (./validate.ts schemaInfo: an ai_ component's or the theme's).
 *
 * Pure: handed the pages and the files.
 */
import { aiImagePathOf } from "@/lib/storelib-ai/images/paths"
import { isPictureAddress } from "@/lib/storelib-ai/images/store-pictures"
import type { BlockInstance } from "@/lib/website-builder/types"
import type { ValidationIssue } from "../types"
import { isMainPage } from "./site-plan"
import { schemaInfo } from "./validate"

interface Placed {
  id: string
  type: string
  settings?: Record<string, unknown>
  blocks?: BlockInstance[]
  hidden?: boolean
  group?: string
}
export interface PicturePage {
  key: string
  sections: Placed[]
}

export interface PictureUse {
  page: string
  sectionId: string
  type: string
  group?: string
  /** "section", or the item's id. */
  at: string
  /** The item's type when `at` is an item. */
  blockType?: string
  setting: string
  value: string
  /** Every setting of the section or item that holds the picture: the words printed beside it. */
  beside: Record<string, unknown>
  /** The ids and types of the holder's settings, when its schema could be read. */
  fields: { id: string; type: string }[]
}

const IMAGE_TYPES = new Set(["image_picker", "image"])
const LOOKS_LIKE_PICTURE = /(?:^|_)(?:image|picture|photo|poster|avatar|portrait|cover|logo|background_image|bg_image)(?:_|$)/i
const NOT_A_PICTURE = /(?:_alt$|^alt$|ratio|size|width|height|position|fit|shape|layout|style|show_|enable_|_link$|_url$)/i

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")

function walkBlocks(blocks: BlockInstance[] | undefined, visit: (b: BlockInstance) => void) {
  for (const b of blocks ?? []) {
    if (b.hidden) continue
    visit(b)
    const inner = (b as { blocks?: BlockInstance[] }).blocks
    if (Array.isArray(inner)) walkBlocks(inner, visit)
  }
}

/** Every picture setting that holds something, on visible sections. Header and footer sections are read once, on home. */
export function pictureUses(pages: readonly PicturePage[], sources: Record<string, string>): PictureUse[] {
  const out: PictureUse[] = []
  for (const page of pages) {
    for (const s of page.sections) {
      if (s.hidden || (s.group && page.key !== "home")) continue
      const info = schemaInfo(s.type, sources)
      const scan = (values: Record<string, unknown> | undefined, fields: { id: string; type: string }[] | undefined, at: string, blockType?: string) => {
        const known = fields ?? []
        const ids = known.length
          ? known.filter((f) => IMAGE_TYPES.has(f.type)).map((f) => f.id)
          : Object.keys(values ?? {}).filter((k) => LOOKS_LIKE_PICTURE.test(k) && !NOT_A_PICTURE.test(k))
        for (const id of ids) {
          const value = str(values?.[id])
          if (!value) continue
          out.push({ page: page.key, sectionId: s.id, type: s.type, ...(s.group ? { group: s.group } : {}), at, ...(blockType ? { blockType } : {}), setting: id, value, beside: values ?? {}, fields: known })
        }
      }
      scan(s.settings, info?.settings, "section")
      walkBlocks(s.blocks, (b) => scan(b.settings, info?.blocks[b.type], b.id, b.type))
    }
  }
  return out
}

const where = (u: PictureUse) => `${u.page} › ${u.type} [${u.sectionId}]${u.at === "section" ? "" : ` item ${u.at}`} › ${u.setting}`
const target = (u: PictureUse) => ({ path: `sections/${u.type}.storelib`, sectionId: u.sectionId })
const howToChange = (u: PictureUse) => `set_section_settings { page: "${u.page}", sectionId: "${u.sectionId}"${u.at === "section" ? "" : `, blockId: "${u.at}"`}, settings: { "${u.setting}": … } }`

/* ── a template's own pictures ────────────────────────────────────────── */

export interface DemoPictures {
  name: string
  /** Hashes of the picture addresses the site held when the job started. */
  samples: string[]
}

function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(36)
}

/** A picture a theme brings with it, by its address alone. */
export const THEME_PICTURE = /^shopify:\/\/shop_images\/|\/themes\/[a-z0-9-]+\/|\/theme-assets\//i

export const MAX_DEMO_PICTURES = 600

/** The pictures a template site arrives with: every picture setting's address, hashed. `keep` are addresses that are the store's own (never demo). */
export function demoPictureState(name: string, pages: readonly PicturePage[], sources: Record<string, string>, keep: ReadonlySet<string> = new Set()): DemoPictures {
  const all = pictureUses(pages.map((p) => ({ ...p, sections: p.sections.map((s) => ({ ...s, hidden: false })) })), sources)
  return { name, samples: [...new Set(all.filter((u) => !keep.has(u.value)).map((u) => hash(u.value)))].slice(0, MAX_DEMO_PICTURES) }
}

/** Art a theme draws for any business: an icon, a payment mark, a texture. Not somebody else's photograph. */
const GENERIC_ART = /(?:^|_)(?:icon|texture|pattern|badge|overlay|payment|flag|divider|shape)(?:_|$)/i

/** The template's pictures a visitor would still see. */
export function demoPicturesLeft(state: DemoPictures | undefined, pages: readonly PicturePage[], sources: Record<string, string>): PictureUse[] {
  if (!state) return []
  const samples = new Set(state.samples)
  return pictureUses(pages, sources).filter((u) => !GENERIC_ART.test(u.setting) && (samples.has(hash(u.value)) || THEME_PICTURE.test(u.value)))
}

export function demoPictureIssues(state: DemoPictures | undefined, pages: readonly PicturePage[], sources: Record<string, string>): ValidationIssue[] {
  const left = demoPicturesLeft(state, pages, sources)
  if (!left.length) return []
  const own = left.filter((u) => u.page === "home" || isMainPage(u.page))
  const other = left.filter((u) => !own.includes(u))
  const out: ValidationIssue[] = []
  if (own.length) {
    out.push({
      severity: "error",
      code: "template.demo_picture",
      message: `${own.length} picture${own.length === 1 ? "" : "s"} on the site ${own.length === 1 ? "is" : "are"} still the ${state?.name ?? "template"}'s own, a photograph of another business: ${own.slice(0, 20).map(where).join("; ")}${own.length > 20 ? `; and ${own.length - 20} more` : ""}. For each: put one of the store's own pictures there by its id (list_capabilities "pictures"), or a picture you make or find for this business, or set it to "" and make sure the section draws well without it (a different layout setting, or take the section off the page). Example: ${howToChange(own[0])}.`,
      ...target(own[0]),
    })
  }
  if (other.length) out.push({ severity: "warning", code: "template.demo_picture_template", message: `The template's own pictures are still on the platform's templates: ${other.slice(0, 10).map(where).join("; ")}${other.length > 10 ? ` and ${other.length - 10} more` : ""}. Replace or clear each one a visitor would see.` })
  return out
}

/* ── one picture, one spot ────────────────────────────────────────────── */

/** A picture meant to repeat: a logo or mark, a texture, or the phone or hover copy of the same slot. */
const MAY_REPEAT = /(?:^|_)(?:logo|icon|favicon|badge|mark|texture|pattern|overlay|mobile|phone|hover|fallback|thumb|thumbnail)(?:_|$)/i

const sameFile = (value: string) => value.split(/[?#]/)[0]

/** The same picture drawn in two different spots. Header and footer art and logos are left out. */
export function repeatedPictures(pages: readonly PicturePage[], sources: Record<string, string>): PictureUse[][] {
  const by = new Map<string, PictureUse[]>()
  for (const u of pictureUses(pages, sources)) {
    if (u.group || MAY_REPEAT.test(u.setting)) continue
    const key = sameFile(u.value)
    by.set(key, [...(by.get(key) ?? []), u])
  }
  return [...by.values()].filter((list) => new Set(list.map((u) => `${u.page}|${u.sectionId}|${u.at}`)).size > 1)
}

export function repeatedPictureIssues(pages: readonly PicturePage[], sources: Record<string, string>, severity: "error" | "warning" = "error"): ValidationIssue[] {
  return repeatedPictures(pages, sources)
    .slice(0, 8)
    .map((list) => ({
      severity,
      code: "image.repeated",
      message: `The same picture is in ${list.length} spots: ${list.slice(0, 6).map(where).join("; ")}. A visitor sees one photograph twice. Keep it in one and give the others a different picture (one of the store's own, or one you make), or clear them where the section draws well without. Example: ${howToChange(list[1])}.`,
      ...target(list[1]),
    }))
}

/* ── invented proof ───────────────────────────────────────────────────── */

/** Made or found by the AI (lib/storelib-ai/images: both live in the store's ai-images folder). */
export const isMadePicture = (value: string) => aiImagePathOf(/^https?:\/\//.test(value) ? value : `https://x${value.startsWith("/") ? "" : "/"}${value}`) !== null

const PERSON_SPOT = /testimonial|review|quote|customer|client|team|member|staff|founder|author|people|person|coach|instructor|speaker|trainer/i
const NAME_SETTING = /(?:^|_)(?:name|author|person|customer|client|member|by|reviewer|founder)(?:_|$)/i
const PRICE_SETTING = /(?:^|_)(?:price|cost|amount)(?:_|$)/i
const PRODUCT_BINDINGS = new Set(["product_picker", "product", "product_list", "collection_picker", "collection", "collection_list"])

const words = (v: unknown) => str(v).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()

/**
 * A made or stock picture presented as proof it is not: a face beside a person's name in a testimonial, review or
 * team item, or a picture standing in for a product. The site's own uploads and product pictures are never flagged:
 * only pictures the AI made or found.
 */
export function inventedProofIssues(pages: readonly PicturePage[], sources: Record<string, string>): ValidationIssue[] {
  const out: ValidationIssue[] = []
  for (const u of pictureUses(pages, sources)) {
    if (!isMadePicture(u.value) || MAY_REPEAT.test(u.setting)) continue
    const spot = `${u.type} ${u.blockType ?? ""} ${u.setting}`
    const named = Object.entries(u.beside).find(([k, v]) => NAME_SETTING.test(k) && !/^(?:image|photo|picture)/i.test(k) && words(v).length >= 2 && words(v).length <= 80)
    if (PERSON_SPOT.test(spot) && named) {
      out.push({
        severity: "error",
        code: "truth.invented_person",
        message: `${where(u)} is a made or stock picture beside the name "${words(named[1]).slice(0, 60)}". A visitor reads that as this person's photograph, and it is not. Clear the picture (${howToChange(u)} with ""), or use a photograph of the person from the store's own pictures. If the name is invented too, remove the item: the site shows no testimonial or team member the business did not give.`,
        ...target(u),
      })
      continue
    }
    const bound = u.fields.find((f) => PRODUCT_BINDINGS.has(f.type) && (Array.isArray(u.beside[f.id]) ? (u.beside[f.id] as unknown[]).length > 0 : !!str(u.beside[f.id])))
    const priced = Object.entries(u.beside).find(([k, v]) => PRICE_SETTING.test(k) && /\d/.test(words(v)))
    if (bound || priced) {
      out.push({
        /* Beside a typed price it is an invented product: an error. On a bound item the real picture may be printed too, so it is said, not refused. */
        severity: priced && !bound ? "error" : "warning",
        code: "truth.product_stand_in",
        message: bound
          ? `${where(u)} is a made or stock picture on an item bound to the store's ${bound.type.startsWith("collection") ? "collection" : "product"} (${bound.id}). If a visitor would take it for the ${bound.type.startsWith("collection") ? "collection" : "product"} itself, clear it: the real picture comes through the binding.`
          : `${where(u)} is a made or stock picture beside a typed price ("${words(priced![1]).slice(0, 30)}"): a product shown with a picture that is not of it. Show the store's products through a product binding (bind_data), which brings each one's real picture, name and price; or remove the item.`,
        ...target(u),
      })
    }
  }
  return out.slice(0, 12)
}

/* ── addresses and alt text ───────────────────────────────────────────── */

export function addressIssues(pages: readonly PicturePage[], sources: Record<string, string>): ValidationIssue[] {
  return pictureUses(pages, sources)
    .filter((u) => u.fields.length > 0 && !isPictureAddress(u.value))
    .slice(0, 10)
    .map((u) => ({
      severity: "error" as const,
      code: "image.address",
      message: `${where(u)} holds "${u.value.slice(0, 80)}", which is not a picture's address, so it draws as a broken picture. A picture setting takes the url generate_image or find_photo answered, a store picture's id ("pic_…" from list_capabilities), or "" for none.`,
      ...target(u),
    }))
}

/** The alt setting that goes with a picture setting, if the holder has one. */
export function altSettingFor(setting: string, ids: readonly string[]): string | null {
  const base = setting.replace(/_(?:image|picture|photo)$/i, "")
  const candidates = [`${setting}_alt`, `${setting}_alt_text`, `${base}_alt`, setting === "image" ? "image_alt" : "", "alt", "alt_text", "image_alt"].filter(Boolean)
  return candidates.find((c) => c !== setting && ids.includes(c)) ?? null
}

/** A setting that says the picture is decoration: its alt is empty on purpose. */
const DECORATIVE = /(?:^|_)decorative(?:_|$)/i

export function altIssues(pages: readonly PicturePage[], sources: Record<string, string>): ValidationIssue[] {
  const missing = pictureUses(pages, sources).filter((u) => {
    if (u.group || MAY_REPEAT.test(u.setting) || /background|bg_/i.test(u.setting)) return false
    const alt = altSettingFor(u.setting, u.fields.map((f) => f.id))
    if (!alt) return false
    if (Object.entries(u.beside).some(([k, v]) => DECORATIVE.test(k) && v === true)) return false
    return !words(u.beside[alt])
  })
  if (!missing.length) return []
  return [
    {
      severity: "warning",
      code: "image.alt_missing",
      message: `${missing.length} picture${missing.length === 1 ? " has" : "s have"} an alt setting left empty: ${missing.slice(0, 12).map(where).join("; ")}. Write what each picture shows, in the site's language, in its alt setting; leave it empty only for a picture that is decoration.`,
      ...target(missing[0]),
    },
  ]
}

/** Every picture fact of a finished site. `scoped`: an edit, which answers with warnings for what was already there. */
export function pictureIssues(input: { pages: readonly PicturePage[]; sources: Record<string, string>; demo?: DemoPictures; scoped?: boolean }): ValidationIssue[] {
  const { pages, sources } = input
  return [
    ...(input.scoped ? [] : demoPictureIssues(input.demo, pages, sources)),
    ...repeatedPictureIssues(pages, sources, input.scoped ? "warning" : "error"),
    ...inventedProofIssues(pages, sources),
    ...addressIssues(pages, sources),
    ...altIssues(pages, sources),
  ]
}

/** For the finish summary: which pictures were asked for and not made, and why. Empty when every one was made. */
export function skippedPicturesNote(images: { skipped?: { what: string; why: string }[] } | undefined): string {
  const skipped = images?.skipped ?? []
  if (!skipped.length) return ""
  const by = new Map<string, string[]>()
  for (const s of skipped) by.set(s.why, [...new Set([...(by.get(s.why) ?? []), s.what])])
  const parts = [...by.entries()].slice(0, 4).map(([why, what]) => `${what.slice(0, 6).join(", ")}${what.length > 6 ? ` and ${what.length - 6} more` : ""} (${why.replace(/\.$/, "")})`)
  return ` ${skipped.length === 1 ? "One picture was" : `${skipped.length} pictures were`} not made: ${parts.join("; ")}. Those spots were built to read without a picture; you can add your own in the editor.`
}
