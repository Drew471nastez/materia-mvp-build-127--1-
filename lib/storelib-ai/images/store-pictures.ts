/**
 * ===========================================================================
 *  THE PICTURES A STORE ALREADY HAS, LISTED FOR THE SITE'S MODEL (round 84)
 * ===========================================================================
 * Before this, the model building a site saw one address per product and
 * the profile picture, and nothing of the creator's uploads, collection
 * covers or post covers. With a picture service it made new pictures for a
 * store that had real ones; without one it left the spots empty.
 *
 * `storePictures` makes one list of what exists: the logo, each product's
 * pictures, collection covers, post covers, and the media library's uploads,
 * each with an id the model can place (`pic_…`), its address, what it is of
 * when that is known (a product's title, a post's title, the alt text the
 * creator wrote), and its width and height when the file's name carries them
 * (lib/images/size-in-name.ts).
 *
 * The id is a short hash of the address: the same picture has the same id on
 * every call and every resume, and no table is needed to look one up.
 *
 * Pure. Public shop data only.
 */
import { sizeInAddress } from "@/lib/images/size-in-name"

export type StorePictureKind = "logo" | "product" | "collection" | "post" | "upload" | "made"

export interface StorePicture {
  /** What an image setting takes in place of the address: "pic_1x8k2f". */
  id: string
  url: string
  kind: StorePictureKind
  /** What it is a picture of, when known: the product, collection or post it belongs to. */
  of?: string
  /** The alt text already written for it (the creator's, or the one it was made with). */
  alt?: string
  width?: number
  height?: number
  /** From the width and height: which slots it fits without a hard crop. */
  shape?: "landscape" | "portrait" | "square"
}

export const STORE_PICTURE_LIMITS = { perProduct: 3, products: 60, collections: 20, posts: 12, uploads: 40, total: 160 } as const

/** A short stable id for an address. */
export function pictureId(url: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < url.length; i++) {
    h ^= url.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return `pic_${(h >>> 0).toString(36).padStart(7, "0")}`
}

export function isPictureId(value: unknown): value is string {
  return typeof value === "string" && /^pic_[a-z0-9]{7}$/.test(value.trim())
}

/** Whether a value can be drawn as a picture at all: an https address, a site path, or a theme's own picture name. */
export function isPictureAddress(value: unknown): value is string {
  return typeof value === "string" && /^(https:\/\/[^\s"'<>]+|\/(?!\/)[^\s"'<>]*|shopify:\/\/shop_images\/[^\s"'<>]+)$/.test(value.trim())
}

export function shapeOf(width: number | undefined, height: number | undefined): StorePicture["shape"] | undefined {
  if (!width || !height) return undefined
  const r = width / height
  return r > 1.15 ? "landscape" : r < 0.87 ? "portrait" : "square"
}

const clip = (s: unknown, n: number) => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, n)

export interface StorePictureInput {
  logo?: string | null
  products?: { title?: string; image?: string; images?: string[] }[]
  collections?: { title?: string; image?: string; ownImage?: boolean }[]
  posts?: { title?: string; image?: string; alt?: string }[]
  /** The media library, newest first. `made` marks a picture an earlier AI job made or found. */
  uploads?: { url: string; alt?: string | null; name?: string; made?: boolean }[]
}

/** Every picture the store has, each once, the store's own first. */
export function storePictures(input: StorePictureInput): StorePicture[] {
  const L = STORE_PICTURE_LIMITS
  const out: StorePicture[] = []
  const seen = new Set<string>()
  const add = (url: unknown, kind: StorePictureKind, of?: string, alt?: string | null) => {
    if (typeof url !== "string") return
    const u = url.trim()
    if (!/^(https:\/\/|\/(?!\/))/.test(u) || u.length > 600 || seen.has(u) || out.length >= L.total) return
    seen.add(u)
    const size = sizeInAddress(u)
    const shape = shapeOf(size?.width, size?.height)
    out.push({
      id: pictureId(u),
      url: u,
      kind,
      ...(of ? { of: clip(of, 100) } : {}),
      ...(alt && clip(alt, 200) ? { alt: clip(alt, 200) } : {}),
      ...(size ? { width: size.width, height: size.height } : {}),
      ...(shape ? { shape } : {}),
    })
  }
  if (input.logo) add(input.logo, "logo")
  for (const p of (input.products ?? []).slice(0, L.products)) {
    const all = [p.image, ...(p.images ?? [])].filter((x): x is string => typeof x === "string" && !!x)
    for (const u of [...new Set(all)].slice(0, L.perProduct)) add(u, "product", p.title)
  }
  /* A collection with no picture of its own shows its first product's: that one is already listed as the product's. */
  for (const c of (input.collections ?? []).slice(0, L.collections)) if (c.image && c.ownImage !== false) add(c.image, "collection", c.title)
  for (const p of (input.posts ?? []).slice(0, L.posts)) add(p.image, "post", p.title, p.alt)
  for (const f of (input.uploads ?? []).slice(0, L.uploads)) add(f.url, f.made ? "made" : "upload", undefined, f.alt)
  return out
}

/** One line per picture for the model: id, what it is, its size and shape when known. */
export function pictureLine(p: StorePicture): string {
  const size = p.width && p.height ? `${p.width}x${p.height} ${p.shape}` : "size not recorded"
  const what = p.kind === "logo" ? "the store's logo or profile picture" : p.kind === "made" ? "made or found by an earlier AI run" : p.kind === "upload" ? "uploaded by the creator" : `${p.kind} picture`
  return `- ${p.id} [${what}${p.of ? ` of "${p.of}"` : ""}; ${size}]${p.alt ? ` shows: ${p.alt}` : ""}`
}

/** The block of the brief that lists them. Empty when the store has none. */
export function storePicturesBrief(pictures: readonly StorePicture[] | undefined, max = 40): string {
  if (!pictures?.length) return "THE STORE'S OWN PICTURES: none. It has no logo, product picture or upload yet."
  const shown = pictures.slice(0, max)
  return [
    `THE STORE'S OWN PICTURES (${pictures.length}${pictures.length > shown.length ? `, the first ${shown.length} here; list_capabilities has all` : ""}). Real pictures of this business. Put one in any picture setting by its id (a setting value of "pic_…" is replaced by the picture's address, and its alt setting is filled when the picture has alt text). Where nothing says what a picture shows, only its file is known: do not describe it as something you cannot see.`,
    ...shown.map(pictureLine),
  ].join("\n")
}
