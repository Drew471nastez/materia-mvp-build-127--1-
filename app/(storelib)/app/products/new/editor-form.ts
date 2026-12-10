/**
 * ===========================================================================
 *  THE PRODUCT FORM'S FIRST FRAME
 * ===========================================================================
 * The editor used to open empty and fill itself in: it waited 300ms on
 * purpose, then asked Supabase who was signed in, then for the creator, the
 * profile, the product, its files and its variants, one after another, and
 * set each field as its answer came back. The page's frame appeared first
 * and the product arrived into it, pictures last.
 *
 * Now the server page reads all of that in one parallel round
 * (app/app/products/load-editor.ts) and hands the rows to the editor, and
 * this turns them into the form's starting values before anything is drawn.
 * Pure, so the same rows always make the same form, and a test can say so.
 */

import { fieldRows, type CustomField } from "@/lib/products/custom-fields"
import { readPersonalization, type PersonalizationField } from "@/lib/products/personalization"
import { isPosterName, isVideoUrl, videoPosterUrl } from "@/lib/media/video"
import { tt, msg } from "@/lib/i18n/text"
import { asSet, num, richText, stableKey } from "@/lib/forms/dirty"

export interface UploadedFile {
  id?: string
  file_name: string
  file_path: string
  file_size: number
  mime_type?: string
  /**
   * The file check's verdict when the editor opened (lib/security/uploads).
   * Only "blocked" (or the older "infected" and "quarantined") changes the
   * row: it says the file was not accepted. Nothing else is ever shown.
   */
  scan_status?: string | null
}

export interface MediaItem {
  id: string
  /** `video`: a video file uploaded here or picked from Files, kept in gallery_urls in its place among the photos (lib/media/video.ts). */
  type: "image" | "youtube" | "video"
  url: string
  thumbnailUrl?: string
  /**
   * Round AK: a download's or course's cover is stored twice. `url` is the 1280x720 copy with light grey padding the
   * shop's cards use; `original` is the picture as uploaded, saved as products.cover_original_url (SQL part 377) for
   * the OnePage, the product page and the checkout. Only when the picture was padded.
   */
  original?: string
}

export interface ProductVariant {
  id: string
  name: string
  description: string
  price: string // FINAL price for this variant (not additional)
  compareAtPrice: string // Compare-at price for showing sale/discount
  maxPurchases: string
  isExpanded: boolean
  assignedFiles: string[] // IDs of assigned digital files
  payWhatYouWant: boolean
  pwywMinPrice: string
  pwywSuggestedPrice: string
}

export interface FAQItem {
  id: string
  question: string
  answer: string
  isDefault?: boolean
}

/** What a new product starts with: 3 defaults, up to 8 in all. */
export const DEFAULT_WHATS_INCLUDED = [msg("Instant download access"), msg("All included files"), msg("Lifetime access")]

/* A product that ships starts with what a buyer of one asks: when it arrives and what if it doesn't fit. */
export const PHYSICAL_WHATS_INCLUDED: string[] = []

export const PHYSICAL_FAQS: FAQItem[] = [
  { id: "physical-1", get question() { return tt("When will my order arrive?") }, get answer() { return tt("You'll see delivery options and times at checkout, and you'll get an email with tracking when it ships.") }, isDefault: true },
  { id: "physical-2", get question() { return tt("Can I return it?") }, get answer() { return tt("Returns are set by the shop. You can ask for one from your order page.") }, isDefault: true },
]

export const DEFAULT_FAQS: FAQItem[] = [
  { id: "default-1", get question() { return tt("How do I access my purchase?") }, get answer() { return tt("After checkout, download immediately on the download page. You'll also receive an email with the download link.") }, isDefault: true },
  { id: "default-2", get question() { return tt("Is there a refund policy?") }, get answer() { return tt("Refund policies are set by individual creators. Check product info or contact the seller for details.") }, isDefault: true },
  { id: "default-3", get question() { return tt("How long do I have access?") }, get answer() { return tt("You have lifetime access to all purchased content. Once you buy, it's yours forever.") }, isDefault: true },
]

/*
  A COURSE IS NOT A DOWNLOAD. A new course used to open with the digital
  product's lines ("Instant download access", "download immediately on the
  download page"), which are not true of lessons that play in the library.
  So a course starts with its own, and a switch between the two kinds swaps
  them while they are still the untouched defaults (swapDefaults).
*/
export const COURSE_WHATS_INCLUDED = [msg("Every lesson, to watch at your own pace"), msg("Your place kept in each lesson"), msg("Lifetime access")]

export const COURSE_FAQS: FAQItem[] = [
  { id: "default-1", get question() { return tt("How do I watch the course?") }, get answer() { return tt("After checkout the course is in your library. Lessons play in your browser and in the Storelib app, and each one picks up where you left off.") }, isDefault: true },
  DEFAULT_FAQS[1],
  { id: "default-3", get question() { return tt("How long do I have access?") }, get answer() { return tt("For good. Every lesson stays in your library, including the ones added later.") }, isDefault: true },
]

/** The default lines in the dashboard's language: a new product is written in its creator's. */
const said = (lines: readonly string[]): string[] => {
  const out = lines.map((line) => tt(line))
  /* In English the words are the list's own, so the list itself is kept (callers compare the defaults by identity). */
  return out.every((line, i) => line === lines[i]) ? (lines as string[]) : out
}

function sameList<T>(a: T[], b: T[], key: (x: T) => string): boolean {
  return a.length === b.length && a.every((x, i) => key(x) === key(b[i]))
}

/** The new product's lists for a kind; for a switch of kind, the other kind's defaults become this one's, and anything the creator wrote stays. */
export function swapDefaults(kind: "digital" | "course", whatsIncluded: string[], faqs: FAQItem[]): { whatsIncluded: string[]; faqs: FAQItem[] } {
  const [from, fromFaqs, to, toFaqs] = kind === "course" ? [said(DEFAULT_WHATS_INCLUDED), DEFAULT_FAQS, said(COURSE_WHATS_INCLUDED), COURSE_FAQS] : [said(COURSE_WHATS_INCLUDED), COURSE_FAQS, said(DEFAULT_WHATS_INCLUDED), DEFAULT_FAQS]
  const faqKey = (f: FAQItem) => `${f.question}\n${f.answer}`
  return {
    whatsIncluded: sameList(whatsIncluded, from, (x) => x) ? to : whatsIncluded,
    faqs: sameList(faqs, fromFaqs, faqKey) ? toFaqs : faqs,
  }
}

/* ── The rows the server reads ─────────────────────────────────────────── */

export interface EditorProductRow {
  id: string
  creator_id?: string
  title?: string | null
  description?: string | null
  price_cents?: number | null
  compare_at_cents?: number | null
  slug?: string | null
  type?: string | null
  status?: string | null
  show_sales_badge?: boolean | null
  refund_policy_enabled?: boolean | null
  refund_policy_type?: string | null
  seo_title?: string | null
  seo_description?: string | null
  call_to_action?: string | null
  category?: string | null
  pay_what_you_want?: boolean | null
  pwyw_min_price_cents?: number | null
  pwyw_suggested_price_cents?: number | null
  video_url?: string | null
  thumbnail_url?: string | null
  /** The cover as uploaded, unpadded (SQL part 377); absent before that part has run. */
  cover_original_url?: string | null
  gallery_urls?: string[] | null
  whats_included?: unknown
  faqs?: unknown
  custom_fields?: unknown
  /** What a buyer is asked when buying a product that ships (SQL part 307). */
  personalization?: unknown
}

export interface EditorAssetRow {
  id: string
  file_name: string
  file_path: string
  file_size: number
  mime_type?: string | null
  scan_status?: string | null
}

export interface EditorVariantRow {
  id: string
  name: string
  description?: string | null
  price_cents?: number | null
  compare_at_price_cents?: number | null
  max_purchases?: number | null
  position?: number | null
  pay_what_you_want?: boolean | null
  pwyw_min_price_cents?: number | null
  pwyw_suggested_price_cents?: number | null
  product_variant_files?: { digital_asset_id: string }[] | null
}

export interface LoadedProduct {
  product: EditorProductRow
  assets: EditorAssetRow[]
  variants: EditorVariantRow[]
  /** The variants could not be read: none are shown, and a save keeps the saved ones rather than deleting them. */
  variantsUnread?: boolean
  /** Limit sales (SQL part 150): the saved limit, copies sold from the paid orders, and whether the column is missing. */
  sales?: { limit: number | null; sold: number | null; missing: boolean }
}

export interface EditorCreator {
  id: string
  slug: string | null
  username: string | null
  stripe_account_id?: string | null
  stripe_onboarding_status?: string | null
  /** Checkout can take money for this creator (lib/home/progress paymentsReadyFrom). */
  payments_ready?: boolean
  /** The store's currency for every price field, "USD" or "RON" (lib/store/currency.ts); missing reads as US dollars. */
  currency?: string
  /** Round 41: set when a team member edits the store's product: the store owner's account, whose folder a video goes into. Missing for the owner. */
  team_owner?: string | null
}

/* ── Rows to fields ───────────────────────────────────────────────────── */

const dollars = (cents: number | null | undefined, empty = ""): string => (cents ? (cents / 100).toString() : empty)

/**
 * The search engine description the editor writes from the description
 * while nobody has typed one: its text, at most 155 characters. Also how a
 * saved product tells its own written one from one the editor wrote.
 */
export function seoDescriptionFrom(description: string | null | undefined): string {
  const plain = (description ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
  return plain.length > 155 ? plain.substring(0, 152) + "..." : plain
}

/**
 * FREE WITH A PRICED OPTION (round 86). Free saved the product at 0 and kept
 * its options' prices. The shop, the product page and checkout price a
 * product by its options (lib/pricing/variant-price), so a buyer was shown
 * and charged the option's price while the editor and Products said Free.
 * Save refuses it: free means every option is free too.
 */
export function freeWithPricedOptions(mode: string, variants: ReadonlyArray<Pick<ProductVariant, "price"> & Partial<Pick<ProductVariant, "payWhatYouWant">>>): boolean {
  if (mode !== "free") return false
  return variants.some((v) => !!v.payWhatYouWant || (Number.parseFloat(v.price || "0") || 0) > 0)
}

/** A YouTube address's video id, or null. */
export const parseYouTubeUrl = (url: string): string | null => {
  const patterns = [/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/, /^([a-zA-Z0-9_-]{11})$/]
  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match) return match[1]
  }
  return null
}

const isYouTubeThumbnail = (url: string | null | undefined) => !!url && (url.includes("img.youtube.com") || url.includes("i.ytimg.com"))

/** The picture YouTube keeps for a video: the cover when the video is first in the list. */
export const youTubeThumbnailUrl = (videoUrl: string): string | null => {
  const videoId = parseYouTubeUrl(videoUrl)
  return videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : null
}

/**
 * A product holds one YouTube video: `video_url` is a single column, and the
 * product page plays that one. The editor offered five and saved the first,
 * so the others went without a word on Save (round 86).
 */
export const MAX_YOUTUBE_VIDEOS = 1

/**
 * WHAT THE MEDIA LIST IS SAVED AS: the cover (the first item's picture), the
 * photos and video files in their order, and the YouTube video. The cover is
 * whatever is first, as the creator dragged it: a YouTube video first gives
 * its own thumbnail, a video file its first frame (or the first photo).
 */
export function mediaColumns(mediaItems: MediaItem[]): { thumbnail_url: string | null; gallery_urls: string[] | null; video_url: string | null } {
  /*
    Round 65: a photo after the first is kept as it was uploaded (`original`), never the grey padded copy: only the
    cover (the first, thumbnail_url) is the shop's 16:9 copy.
  */
  const photoUrls = mediaItems.filter((m) => m.type === "image" || m.type === "video").map((m) => (m !== mediaItems[0] && m.type === "image" && m.original ? m.original : m.url))
  const youtube = mediaItems.find((m) => m.type === "youtube")
  const first = mediaItems[0]
  let cover: string | null = null
  if (first?.type === "youtube") cover = youTubeThumbnailUrl(first.url)
  else if (first?.type === "image") cover = first.url
  else if (first?.type === "video") cover = videoPosterUrl(first.url) ?? mediaItems.find((m) => m.type === "image")?.url ?? null
  return { thumbnail_url: cover, gallery_urls: photoUrls.length > 0 ? photoUrls : null, video_url: youtube?.url || null }
}

/**
 * The media list as it was saved. The YouTube video's place is not stored,
 * only whether it was the cover: it opens first when the cover is its
 * thumbnail (or there is no other), and second otherwise.
 *
 * It always opened first, so a product saved with a photo first and the
 * video after it opened with the video first, and the next Save, of
 * anything, made the YouTube thumbnail the shop's cover (round 86).
 */
export function mediaOf(product: EditorProductRow): MediaItem[] {
  const media: MediaItem[] = []
  /* A video first in the list leaves its first frame as the thumbnail: that frame is the video's, not a photo of its own. */
  if (product.thumbnail_url && !isYouTubeThumbnail(product.thumbnail_url) && !isPosterName(product.thumbnail_url) && !isVideoUrl(product.thumbnail_url)) {
    const original = typeof product.cover_original_url === "string" && product.cover_original_url ? product.cover_original_url : null
    media.push({ id: "image-0", type: "image", url: product.thumbnail_url, ...(original ? { original } : {}) })
  }
  if (Array.isArray(product.gallery_urls)) {
    product.gallery_urls.forEach((url, idx) => {
      if (url === product.thumbnail_url || isYouTubeThumbnail(url)) return
      media.push({ id: `${isVideoUrl(url) ? "video" : "image"}-${idx + 1}`, type: isVideoUrl(url) ? "video" : "image", url })
    })
  }
  const videoId = product.video_url ? parseYouTubeUrl(product.video_url) : null
  if (product.video_url && videoId) {
    const youtube: MediaItem = { id: `youtube-${videoId}`, type: "youtube", url: product.video_url }
    const coverIsVideo = !product.thumbnail_url || isYouTubeThumbnail(product.thumbnail_url)
    media.splice(coverIsVideo || media.length === 0 ? 0 : 1, 0, youtube)
  }
  return media
}

/** Each variant once, in position order, even if the table holds a duplicate. */
export function variantsOf(rows: EditorVariantRow[]): ProductVariant[] {
  const seen = new Set<string>()
  return [...rows]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .filter((v) => (seen.has(v.id) ? false : (seen.add(v.id), true)))
    .map((v) => ({
      id: v.id,
      name: v.name,
      description: v.description || "",
      price: dollars(v.price_cents, "0"),
      compareAtPrice: dollars(v.compare_at_price_cents),
      maxPurchases: v.max_purchases ? v.max_purchases.toString() : "",
      isExpanded: false,
      assignedFiles: v.product_variant_files?.map((f) => f.digital_asset_id) || [],
      payWhatYouWant: v.pay_what_you_want || false,
      pwywMinPrice: dollars(v.pwyw_min_price_cents),
      pwywSuggestedPrice: dollars(v.pwyw_suggested_price_cents),
    }))
}

export interface EditorForm {
  productId: string | null
  title: string
  description: string
  price: string
  compareAtPrice: string
  slug: string
  productType: "digital" | "course" | "physical"
  isPublished: boolean
  showSalesBadge: boolean
  refundPolicyEnabled: boolean
  refundPolicyType: string
  seoTitle: string
  seoDescription: string
  /** A saved SEO description is the creator's, and is not rewritten from the description. */
  seoEdited: boolean
  callToAction: string
  selectedCategory: string | null
  payWhatYouWant: boolean
  pwywMinPrice: string
  pwywSuggestedPrice: string
  mediaItems: MediaItem[]
  digitalFiles: UploadedFile[]
  variants: ProductVariant[]
  whatsIncluded: string[]
  faqs: FAQItem[]
  customFields: CustomField[]
  /** Personalization fields, for a product that ships (lib/products/personalization.ts). */
  personalization: PersonalizationField[]
  /** Limit sales for a download: on, and the number of copies as typed. */
  limitSalesEnabled: boolean
  salesLimit: string
}

export function initialForm(loaded: LoadedProduct | null, startAs: "digital" | "course" | "physical" = "digital"): EditorForm {
  if (!loaded) {
    const course = startAs === "course"
    return {
      productId: null,
      title: "",
      description: "",
      price: "",
      compareAtPrice: "",
      slug: "",
      productType: startAs,
      isPublished: false,
      showSalesBadge: true,
      refundPolicyEnabled: false,
      refundPolicyType: "7_day",
      seoTitle: "",
      seoDescription: "",
      seoEdited: false,
      callToAction: "",
      selectedCategory: null,
      payWhatYouWant: false,
      pwywMinPrice: "",
      pwywSuggestedPrice: "",
      mediaItems: [],
      digitalFiles: [],
      variants: [],
      whatsIncluded: course ? said(COURSE_WHATS_INCLUDED) : startAs === "physical" ? PHYSICAL_WHATS_INCLUDED : said(DEFAULT_WHATS_INCLUDED),
      faqs: course ? COURSE_FAQS : startAs === "physical" ? PHYSICAL_FAQS : DEFAULT_FAQS,
      customFields: [],
      personalization: [],
      limitSalesEnabled: false,
      salesLimit: "",
    }
  }
  const { product, assets, variants } = loaded
  const faqs = Array.isArray(product.faqs)
    ? (product.faqs as { question?: string; answer?: string }[]).map((faq, idx) => ({
        id: `loaded-${idx}`,
        question: faq?.question || "",
        answer: faq?.answer || "",
        isDefault: false,
      }))
    : DEFAULT_FAQS
  return {
    productId: product.id,
    title: product.title || "",
    description: product.description || "",
    price: dollars(product.price_cents),
    compareAtPrice: dollars(product.compare_at_cents),
    slug: product.slug || "",
    /* A physical product stays physical: saving it as "digital" would put a shipped item on the download checkout. */
    productType: product.type === "course" ? "course" : product.type === "physical" ? "physical" : "digital",
    isPublished: product.status === "published",
    showSalesBadge: product.show_sales_badge !== false,
    refundPolicyEnabled: product.refund_policy_enabled || false,
    refundPolicyType: product.refund_policy_type || "7_day",
    seoTitle: product.seo_title || "",
    seoDescription: product.seo_description || "",
    /* Typed by the creator: kept. Written by the editor from the description (every save writes one): it follows the description again, instead of staying at the first save's words. */
    seoEdited: !!product.seo_description?.trim() && product.seo_description.trim() !== seoDescriptionFrom(product.description),
    callToAction: product.call_to_action || "",
    selectedCategory: product.category || null,
    payWhatYouWant: product.pay_what_you_want || false,
    pwywMinPrice: dollars(product.pwyw_min_price_cents),
    pwywSuggestedPrice: dollars(product.pwyw_suggested_price_cents),
    mediaItems: mediaOf(product),
    digitalFiles: assets.map((a) => ({
      id: a.id,
      file_name: a.file_name,
      file_path: a.file_path,
      file_size: a.file_size,
      mime_type: a.mime_type ?? undefined,
      ...(a.scan_status ? { scan_status: a.scan_status } : {}),
    })),
    variants: variantsOf(variants),
    whatsIncluded: Array.isArray(product.whats_included) ? (product.whats_included as string[]) : said(DEFAULT_WHATS_INCLUDED),
    faqs,
    customFields: fieldRows(product.custom_fields),
    personalization: readPersonalization(product.personalization),
    limitSalesEnabled: typeof loaded.sales?.limit === "number",
    salesLimit: typeof loaded.sales?.limit === "number" ? String(loaded.sales.limit) : "",
  }
}

/*
  WHAT "UNSAVED" IS MEASURED AGAINST (lib/forms/dirty.ts). Every field of the
  form, compared with the value it had when it was last saved, as the save
  would write it: so a switch turned off and on again, or a price typed as 10
  and then 10.00, is no change, and every field that a save writes is one.

  Left out, each for its reason (tests/product-save-r12.test.ts holds this
  list to the form, so a new field must be added to one side or the other):
    productId     which product, not a value of it
    seoEdited     whether the SEO description follows the description; its
                  text is compared, which is what is saved
    isPublished   Publish and Unpublish (the more menu) save at once
  And digitalFiles counts its names only: a file is uploaded, and deleted,
  the moment it is added or removed, so only a rename waits for Save.
*/
export const NOT_SAVED_WITH_FORM = ["productId", "seoEdited", "isPublished"] as const
export type DirtyFields = Omit<EditorForm, (typeof NOT_SAVED_WITH_FORM)[number]>
export type DirtyField = keyof DirtyFields

/** The fields as the save writes them, for comparison: one comparable value per field. */
export function comparable(v: Partial<DirtyFields>): Partial<Record<DirtyField, unknown>> {
  const physical = v.productType === "physical"
  const out: Partial<Record<DirtyField, unknown>> = {
    title: v.title,
    description: v.description === undefined ? undefined : richText(v.description),
    price: v.price === undefined ? undefined : num(v.price),
    compareAtPrice: v.compareAtPrice === undefined ? undefined : num(v.compareAtPrice),
    slug: v.slug,
    productType: v.productType,
    /* A thing that ships saves none of these three (its button says Buy now, its returns are the store's). */
    showSalesBadge: physical ? undefined : v.showSalesBadge,
    refundPolicyEnabled: physical ? undefined : v.refundPolicyEnabled,
    /* The kind of refund is only saved while the refund policy is on. */
    refundPolicyType: physical || v.refundPolicyEnabled === false ? undefined : v.refundPolicyType,
    seoTitle: v.seoTitle,
    seoDescription: v.seoDescription,
    callToAction: physical ? undefined : v.callToAction,
    selectedCategory: v.selectedCategory,
    payWhatYouWant: v.payWhatYouWant,
    pwywMinPrice: v.payWhatYouWant === false || v.pwywMinPrice === undefined ? undefined : num(v.pwywMinPrice),
    pwywSuggestedPrice: v.payWhatYouWant === false || v.pwywSuggestedPrice === undefined ? undefined : num(v.pwywSuggestedPrice),
    /* The photos and videos in their order: the first is the cover. */
    mediaItems: v.mediaItems?.map((m) => ({ type: m.type, url: m.url })),
    digitalFiles: v.digitalFiles?.map((f) => ({ path: f.file_path, name: f.file_name })),
    variants: v.variants?.map(variantContent),
    /* Empty lines are not saved. */
    whatsIncluded: physical ? undefined : v.whatsIncluded?.filter((x) => x.trim()),
    faqs: v.faqs?.filter((f) => f.question.trim() || f.answer.trim()).map((f) => ({ question: f.question, answer: f.answer })),
    customFields: v.customFields?.filter((f) => f.key.trim() || f.value.trim()).map((f) => ({ key: f.key, value: f.value, type: f.type ?? "text", show: f.show === true })),
    personalization: physical ? v.personalization?.filter((f) => f.label.trim()).map((f) => ({ ...f, label: f.label.trim() })) : undefined,
    limitSalesEnabled: physical ? undefined : v.limitSalesEnabled,
    /* The number is only saved while the limit is on. */
    salesLimit: physical || v.limitSalesEnabled === false || v.salesLimit === undefined ? undefined : num(v.salesLimit),
  }
  return out
}

/**
 * The fields that differ from the saved form: none means nothing to save.
 * Files are compared by name only, for the files that are in both (an upload
 * or a delete is saved when it happens).
 */
export function changedFields(now: DirtyFields, saved: DirtyFields): DirtyField[] {
  const a = comparable(now)
  const b = comparable(saved)
  const out: DirtyField[] = []
  for (const key of Object.keys(a) as DirtyField[]) {
    if (key === "digitalFiles") {
      const names = new Map(saved.digitalFiles.map((f) => [f.file_path, f.file_name.trim()]))
      if (now.digitalFiles.some((f) => names.has(f.file_path) && names.get(f.file_path) !== f.file_name.trim())) out.push(key)
      continue
    }
    if (stableKey(a[key]) !== stableKey(b[key])) out.push(key)
  }
  return out
}

/** The form's fields, without what is not saved with it. */
export function dirtyFieldsOf(form: EditorForm): DirtyFields {
  const { productId: _id, seoEdited: _seo, isPublished: _live, ...rest } = form
  return rest
}

/**
 * The fields the older tests and callers name. The rest of DirtyFields may be
 * given too, and each one given is compared.
 */
export type SnapshotFields = Pick<DirtyFields, "title" | "description" | "price" | "compareAtPrice" | "mediaItems" | "digitalFiles" | "variants" | "whatsIncluded" | "faqs" | "selectedCategory" | "limitSalesEnabled" | "salesLimit" | "callToAction" | "showSalesBadge" | "refundPolicyEnabled" | "refundPolicyType" | "payWhatYouWant" | "pwywMinPrice" | "pwywSuggestedPrice"> & Partial<DirtyFields>

/**
 * A variant as far as "unsaved" goes: what it says, not whether its card is
 * open or which id it has. Opening a variant used to count as a change, and
 * so did a new variant taking its saved id, so a product with a new variant
 * read "Unsaved changes" the moment it was saved. Its files are a set.
 */
function variantContent({ id: _id, isExpanded: _open, ...rest }: ProductVariant) {
  return {
    ...rest,
    price: num(rest.price),
    compareAtPrice: num(rest.compareAtPrice),
    maxPurchases: num(rest.maxPurchases),
    assignedFiles: asSet(rest.assignedFiles),
    pwywMinPrice: rest.payWhatYouWant ? num(rest.pwywMinPrice) : null,
    pwywSuggestedPrice: rest.payWhatYouWant ? num(rest.pwywSuggestedPrice) : null,
  }
}

/** One string for the fields given (lib/forms/dirty.ts): equal strings, nothing to save. */
export function snapshotOf(v: SnapshotFields): string {
  return stableKey(comparable(v))
}

/** The snapshot of a form as it opens: the saved product, its sales limit included, so it opens clean. */
export function snapshotOfForm(form: EditorForm): string {
  return snapshotOf(dirtyFieldsOf(form))
}

/*
  THE CARDS THAT HOLD THEIR OWN DRAFT (sales channels, a physical product's
  stock, shipping and variants, its limit per order): each says what it holds
  now and whether that is what it loaded (or read back after a save). The
  first word from a card is what it loaded. Undefined: the card is gone.
*/
export type CardDrafts = Record<string, { now: string; saved: string }>

export function reportCardDraft(cards: CardDrafts, key: string, value: unknown, saved: boolean): CardDrafts {
  if (value === undefined) {
    if (!(key in cards)) return cards
    const { [key]: _gone, ...rest } = cards
    return rest
  }
  const now = stableKey(value)
  const prev = cards[key]
  const nextSaved = saved || !prev ? now : prev.saved
  if (prev && prev.now === now && prev.saved === nextSaved) return cards
  return { ...cards, [key]: { now, saved: nextSaved } }
}

/**
 * After a save: what each card held when the save was sent is what it has
 * saved. Unless the card already said what it saved since then (its read
 * back, which the sales channels card gives with another tab's change in
 * it): that word is newer than the save's own and is kept.
 */
export function cardsSaved(cards: CardDrafts, sent: CardDrafts): CardDrafts {
  const next: CardDrafts = {}
  for (const [k, v] of Object.entries(cards)) {
    const toldSince = !!sent[k] && v.saved !== sent[k].saved
    next[k] = { now: v.now, saved: toldSince ? v.saved : (sent[k]?.now ?? v.saved) }
  }
  return next
}

/** The cards whose draft is not what they saved. */
export function changedCards(cards: CardDrafts): string[] {
  return Object.keys(cards).filter((k) => cards[k].now !== cards[k].saved)
}

/**
 * The cover as uploaded, for products.cover_original_url (SQL part 377): the first item's own unpadded picture when
 * the first item is a padded photo, otherwise null (the thumbnail is then the picture itself, or a video's frame).
 */
export function coverOriginalOf(media: readonly MediaItem[]): string | null {
  const first = media[0]
  return first && first.type === "image" && typeof first.original === "string" && first.original ? first.original : null
}
