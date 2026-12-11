/**
 * ===========================================================================
 *  A THEME IN THE COMPATIBLE PROFILE, DRAWN BY STORELIB
 * ===========================================================================
 * The files of a theme imported from Shopify (see lib/storelib-theme/shopify/
 * convert.ts), kept in their own folders:
 *
 *   layout/theme.storelib        the page shell: <head>, the header and
 *                                footer groups, {{ content_for_layout }}
 *   sections/<type>.storelib     a section: its markup, and its schema twice,
 *                                once as Storelib's editor reads it and once
 *                                as the theme wrote it ("shopify")
 *   blocks/<type>.storelib       a theme block, the same way
 *   snippets/<name>.storelib     a snippet, markup only
 *   templates/<page>.json        a page's sections, as Shopify writes them
 *   sections/<group>.json        the header and footer groups
 *   config/settings_schema.json  the theme's settings, and the values in the
 *                                theme's Storelib settings under `shopify`
 *   locales/*.json               the words, for `| t`
 *   assets/*                     stylesheets, scripts, SVGs, pictures, fonts
 *
 * Drawing is the same on the server (a published page, a preview) and in
 * the browser (the builder's canvas): this module has no Node or DOM in it.
 * What differs is only what the builder leaves out on purpose: the theme's
 * own scripts, which run on the website's own address and never in the
 * builder, where they could act for the person signed in.
 */
import { markupLooksEmpty } from "@/lib/website-builder/preview-markup"
import { compatFilter, escapeHtml } from "./filters"
import { WRITING_SPOT_TYPE, writingSpotHtml } from "./writing-spot"
import { CompatSyntaxError } from "./lexer"
import { parseCompat, type Node, type Parsed } from "./parser"
import { Ctx, OUTPUT, evaluate, renderString, renderTree, toList, toOutput, type Env, type PersonalReads } from "./runtime"
import { parseOutput } from "./expression"
import {
  SHOPIFY_ROUTES,
  routesFor,
  publishedLocales,
  type SiteI18n,
  blockAttributes,
  cartObject,
  collectionByHandle,
  collectionObject,
  currencySymbol,
  fontLinks,
  fontObject,
  isUnsizedImage,
  linklistObject,
  linkTarget,
  localizationObject,
  productObject,
  productRatingFrom,
  productById,
  reviewMetafields,
  storelibReviewSummary,
  requestObject,
  localeRoot,
  schemesObject,
  typedSettings,
  type CardLike,
  type CartLineLike,
  type CartDiscount,
  type CartOffers,
  type CollectionLike,
  type MenuLinkLike,
  type DynamicResolver,
  type Resources,
  type ShopifySetting,
} from "./objects"
import { formatMoney, type CompatRegisters } from "./filters"
import { pageUrlOf, shopifyBootstrap, withoutShopifyCdn } from "./shims"
import { fixInlineStyles, fixThemeCss } from "./css-fixes"
import { assetNameOf, inlineSpriteFiles } from "./icons"
import { blocksIntoDetails, contentForStatics } from "@/lib/website-builder/product-details-rule"
import { REVIEWS_WIDGET_LIQUID, isReviewsAppBlock, ratingOfProduct, reviewAppBlockKind, reviewStarsHtml, reviewsBlockSettings, storelibReviewWidgetFilter } from "./storelib-reviews"
import { REVIEWS_LIST_BLOCK, REVIEW_STARS_BLOCK } from "./review-app-blocks"
import { ESTIMATED_DELIVERY_BLOCK, STOCK_STATUS_BLOCK, estimatedDeliveryHtml, isStorelibProductAppBlock, stockStatusHtml } from "./product-app-blocks"
import { formIdOf, isFormAppBlock, siteFormEmbedHtml, storelibFormFilterOf } from "./storelib-form"
import { OFFERS_APP_BLOCK, offersBlockHtml, type OffersShown } from "./offers-app-block"
import { shopWords } from "@/lib/markets/ui-words"
import { faqsOf, withFaqTab, themeReadsFaqs, withFaqUnderDescription, type Faq } from "./product-faq"

/** The product objects whose questions a page has drawn already, so they are drawn once (./product-faq.ts). */
const FAQ_SHOWN = new WeakSet<object>()
import { PERSONALIZATION_SCRIPT, PERSONALIZATION_SNIPPET, PERSONALIZATION_SNIPPET_NAME, holdsPersonalizationBlock, isPersonalizationAppBlock, personalizationFieldsOf, personalizationHtml, themeReadsPersonalization, withPersonalizationFields } from "./personalization"
import { SIZE_CHART_APP_BLOCK as SIZE_CHART_APP_BLOCK_TYPE, SIZE_CHART_SNIPPET, SIZE_CHART_SNIPPET_NAME, holdsSizeChartBlock, isSizeChartAppBlock, sizeChartBlockHtml, sizeChartOf, sizeChartUid, themeReadsSizeChart, withSizeGuide } from "./size-chart"
/** The product objects whose size chart a page has drawn already: a second link points at the first chart (./size-chart.ts). */
const SIZE_CHART_SHOWN = new WeakSet<object>()
/** The product objects whose personalization fields a page has drawn already, so they are drawn once (./personalization.ts). */
const PERSONALIZATION_SHOWN = new WeakSet<object>()
/** The pages that carry Storelib's personalization script already. */
const PERSONALIZATION_SCRIPTED = new WeakSet<object>()
import { sampleStorefrontReviews } from "@/lib/reviews/storefront"
import type { SizeChart } from "@/lib/size-charts/model"

/** Every product's published rating from the page's Storelib Reviews, by product id; none for sample reviews or the app off. */
/**
 * THE PATH A PAGE'S canonical_url NAMES, which the theme prints as its one
 * `<link rel="canonical">` and its og:url. Two things the page's own path
 * got wrong:
 *
 *   /collections/<c>/products/<p> is the product's page reached from a
 *     collection, the same page as /products/<p>, which is the one the
 *     sitemap lists (as Shopify's canonical_url does);
 *   a page in another of the website's languages (/fr/about) is drawn
 *     with the path under the language (/about), so its canonical named
 *     the default language's page while its hreflang named itself. Each
 *     language is its own canonical, as on a Storelib theme.
 */
/**
 * `?page=N` on the canonical of a list's page past the first (round 45), as
 * Shopify's canonical_url carries it: a collection's page 2 shows products
 * page 1 does not. A sort or a filter in the address still names page 1 of
 * the clean list (lib/website-builder/tab-title.ts canonicalPageOf).
 */
const PAGED_TEMPLATES = new Set(["collection", "list-collections", "blog"])
export function pagedCanonical(page: { template: string; query?: Record<string, string> }): string {
  return PAGED_TEMPLATES.has(page.template) ? pageQuery(canonicalPageOf(page.query)) : ""
}

export function canonicalPath(path: string, i18n?: SiteI18n): string {
  const own = path.replace(/^\/collections\/[^/]+(?=\/products\/[^/]+\/?$)/, "")
  const root = localeRoot(i18n)
  return root ? (own === "/" || own === "" ? root : `${root}${own}`) : own
}

function pageRatings(reviews: unknown): Resources["ratings"] {
  const r = reviews as { enabled?: unknown; sample?: unknown; ratings?: unknown } | null | undefined
  if (!r || r.enabled !== true || r.sample === true || !r.ratings || typeof r.ratings !== "object") return undefined
  return r.ratings as Resources["ratings"]
}
import { readReviewsApp } from "@/lib/reviews/app-settings"
import { linkFactsOf, siteLink } from "./links"
import type { PublicPost, PublicPostCard, SiteBlogSettings } from "@/lib/site-blog/types"
import { compileSection } from "../storelib/compile"
import { nativeThemeFromShopifySchemes } from "./native-schemes"
import { renderSection as renderNativeSection } from "../render"
import type { CompiledSection, SectionInstanceData } from "../types"
import { themeVars } from "@/lib/website-builder/theme-css"
import { canonicalPageOf, pageQuery } from "@/lib/website-builder/tab-title"
import { MISSING_IMAGE_HEAD } from "@/lib/media/missing-image"
import { COVER_TRIM_HEAD } from "@/lib/images/cover-trim"
import { BUSY_BUTTON_FIX } from "./busy-buttons"
import { SHOP_CALM_HEAD, headerWishlistOn } from "./shop-calm"
import { SHOP_ROWS_HEAD } from "./shop-rows"
import { THEME_MOTION_FIX_HEAD } from "./theme-motion-fix"
import { THEME_STABILITY_FIX_HEAD } from "./theme-stability-fix"
import { NAVIGATION_FIX_HEAD } from "./navigation-fix"
import { COLLECTION_FIX_HEAD } from "./collection-fix"
import { withSheetCopiesFix } from "./sheet-copies"
import { THEME_BLOCKS_FIX_HEAD } from "./theme-blocks-fix"
import { RAIL_TURN_FIX_HEAD } from "./rail-turn-fix"
/* What follows is one run, in this order, that a live page swaps for two cached files (./fix-head.ts STORELIB_FIX_HEAD, ./shared-head.ts, round 76). */
import { FOCUS_RING_FIX } from "./fix-head"
import { withHeaderLogoFix } from "./header-logo-fix"
import { fixButtonLabels } from "./button-label"
import { SEALED_NOTE, sealMarkup } from "./seal"
import { hideAsked, poweredByLink } from "./powered-by"

/** One resolver per page drawn, each address worked out once: a menu is read by the header, its drawer and the footer. */
const linksOfPage = new WeakMap<object, (url: string) => string>()
function pageLinks(page: CompatPage): (url: string) => string {
  const hit = linksOfPage.get(page)
  if (hit) return hit
  /* A website with a blog keeps its links to it, whether or not the theme has a blog template (./links.ts). */
  const facts = linkFactsOf(page.siteBlog ? { ...page, blog: { handle: String(page.siteBlog.handle) } } : page)
  const seen = new Map<string, string>()
  const link = (url: string) => {
    let to = seen.get(url)
    if (to === undefined) {
      to = siteLink(url, facts)
      seen.set(url, to)
    }
    return to
  }
  linksOfPage.set(page, link)
  return link
}

type O = Record<string, unknown>

// ── Files ────────────────────────────────────────────────────────────────────

/** `<template compat="shopify">` … `</template>`: the markup of a compatible file. */
export const COMPAT_ATTR = /^\s*<template\s+compat="shopify"\s*>/

export function isCompatSource(source: string | null | undefined): boolean {
  return !!source && COMPAT_ATTR.test(source)
}

/** A native Storelib section file (`<template>` … `<schema>`), not one of the imported theme's Liquid files. */
export function isNativeSectionSource(source: string | null | undefined): source is string {
  return !!source && !COMPAT_ATTR.test(source) && /^\s*<template(\s[^>]*)?>/m.test(source) && /^\s*<schema>/m.test(source)
}

/** An id as a CSS attribute value: quotes and backslashes escaped. */
function cssIdent(id: string): string {
  return id.replace(/["\\]/g, "\\$&")
}

/* The theme tokens a native section reads, set so it sits in an imported theme: its font and text colour, no page colour of its own. */
let blendVars: string | null = null
export function nativeBlendVars(): string {
  if (blendVars) return blendVars
  const vars: Record<string, string> = {
    ...themeVars({} as never),
    /*
      Round AK: the imported theme's own type and width, through the CSS
      variables Shopify's themes publish (Dawn and its family: --font-*-family,
      --page-width; Horizon: --font-*--family, --page-width). Nothing set there
      is the inherited font and Storelib's width, as before.
    */
    "--theme-font-body": "var(--font-body-family, var(--font-body--family, inherit))",
    "--theme-font-heading": "var(--font-heading-family, var(--font-heading--family, inherit))",
    "--theme-font-accent": "var(--font-heading-family, var(--font-heading--family, inherit))",
    "--theme-page-width": "var(--page-width, 1200px)",
    "--theme-text": "currentColor",
    "--theme-bg": "transparent",
    "--theme-primary": "#111827",
    "--theme-primary-hover": "#000000",
    "--theme-link": "currentColor",
  }
  blendVars = Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")
  return blendVars
}

export { nativeThemeFromShopifySchemes } from "./native-schemes"

/** A line of the theme's markup that is only `</template>` (an HTML template element) is guarded, so the file's own block does not end there. */
const GUARD = "{% comment %}{% endcomment %}"

export function wrapCompatTemplate(markup: string): string {
  const safe = markup.replace(/^([ \t]*<\/(?:template|style|script|schema)>[ \t]*)$/gm, `${GUARD}$1`)
  return `<template compat="shopify">\n${safe}\n</template>`
}

/**
 * ===========================================================================
 *  WHAT DOES NOT CHANGE WITH THE SETTINGS IS READ ONCE, FOR EVERY THEME OBJECT
 * ===========================================================================
 * A CompatTheme is made again for every change to the theme's settings: in
 * the builder for every value a colour or a slider passes through, on the
 * live site for every settings change it is sent. Each new one read every
 * file again (split, lexed, parsed) and built its stylesheet bundle again,
 * though none of that depends on a setting. Measured on Horizon's home page
 * (docs/audits/website-builder-engine-2026-10.md, C1): a page drawn by a new
 * theme object took 450 to 750ms, by the one before it 240ms, and 110ms of
 * every draw, new or not, was the bundle's CSS fixes run again.
 *
 * So the three are held here by the text they come from: a file's markup and
 * schema text by its source, a parsed tree by its markup, the fixed bundle by
 * the CSS it was fixed from. The same text is the same answer, so nothing
 * can be stale; a file that changes is a new key. Parsed trees are only read
 * while drawing (runtime.ts writes to the context, never to a node), so one
 * tree serves every theme object. Each map is bounded and forgets its oldest
 * entry first.
 */
function boundedCache<V>(limit: number) {
  const m = new Map<string, V>()
  return {
    get(k: string): V | undefined {
      const v = m.get(k)
      if (v !== undefined) { m.delete(k); m.set(k, v) }
      return v
    },
    set(k: string, v: V): void {
      if (m.size >= limit && !m.has(k)) m.delete(m.keys().next().value as string)
      m.set(k, v)
    },
  }
}
/* 1,500 (push lag, round 2): room for a store theme's files three or four times over. At 4,000, each push of a store theme kept its files' text and trees beside the last ones until 4,000 were held: about 1MB more a push on Dawn, a hundred pushes long. */
const splitHeld = boundedCache<Split>(1500)
const treesHeld = boundedCache<{ tree: Parsed | null; warning: string | null }>(1500)
const bundlesHeld = boundedCache<string>(16)

/*
  WHERE A COMPATIBLE FILE'S OWN <template> ENDS (1 Nov 2026, andrewrullz).
  A theme's markup may hold an HTML <template> of its own whose `</template>`
  stands alone on its line: Materia's snippets/faq-live-accordion.storelib
  keeps its icons in `<template data-faq-icons>`. A file Storelib writes
  guards such a line (wrapCompatTemplate); a file written by hand on GitHub
  may not. Read as "the first line that is only `</template>`", the snippet
  ended inside its icons' <template>: the FAQ's questions were cut off, and
  the page was left with a <template> open that took every section after it
  (the footer, the phone's tab bar) and the canvas bridge out of the page.
  So the file's own block ends at the first such line followed only by blank
  lines and the file's `<schema>`; at the first such line at all when none
  is, as before.
*/
const TEMPLATE_END = /^\s*<\/template>\s*$/

/** The line a compatible file's own `<template compat="shopify">`, opened on line `start`, ends on, or -1. */
export function compatTemplateEnd(lines: readonly string[], start: number): number {
  let first = -1
  for (let i = start + 1; i < lines.length; i++) {
    if (!TEMPLATE_END.test(lines[i])) continue
    if (first < 0) first = i
    let j = i + 1
    while (j < lines.length && lines[j].trim() === "") j++
    if (j >= lines.length || /^\s*<schema>/.test(lines[j])) return i
  }
  return first
}

/*
  The file's markup, and what follows it (round 73): the schema's text is found only when a caller asks for the schema.
  Found with every split, it was a lazy expression run over each section's whole schema on every first draw (124 ms of
  the editor's open on Materia at a quarter speed, scripts/check-editor-open-r68.mjs PROFILE=1), for callers that
  wanted only the markup (compatMarkupOf).
*/
type Split = { markup: string; rest: string; schemaText?: string | null }

/** The markup and the schema of a compatible file. The schema is a new object on every call. */
function splitOf(source: string): Split | null {
  let hit = splitHeld.get(source)
  if (!hit) {
    const lines = source.split("\n")
    const start = lines.findIndex((l) => COMPAT_ATTR.test(l))
    if (start < 0) return null
    const found = compatTemplateEnd(lines, start)
    const end = found < 0 ? lines.length : found
    const markup = lines.slice(start + 1, end).join("\n").split(GUARD).join("")
    /* lines.slice(end + 1).join("\n"), without joining them again. */
    let offset = 0
    for (let k = 0; k <= end && k < lines.length; k++) offset += lines[k].length + 1
    hit = { markup, rest: source.slice(offset) }
    splitHeld.set(source, hit)
  }
  return hit
}

/** The text inside the first `<schema>` … `</schema>` after the markup, trimmed: what /<schema>\s*([\s\S]*?)\s*<\/schema>/ captured. */
export function schemaTextAfter(rest: string): string | null {
  const open = rest.indexOf("<schema>")
  if (open < 0) return null
  const close = rest.indexOf("</schema>", open + 8)
  if (close < 0) return null
  return rest.slice(open + 8, close).trim()
}

function schemaTextOf(hit: Split): string | null {
  if (hit.schemaText === undefined) hit.schemaText = schemaTextAfter(hit.rest)
  return hit.schemaText
}

/**
 * Only the markup of a compatible file, without reading its schema
 * (push lag, round 2): every caller that wanted the markup parsed the
 * schema's JSON as well, once per file per draw, about a fifth of what
 * taking an agent's one saved file cost the editor on a store theme.
 */
export function compatMarkupOf(source: string): string {
  return splitOf(source)?.markup ?? ""
}

export function splitCompatFile(source: string): { markup: string; schema: O | null } {
  const hit = splitOf(source)
  if (!hit) return { markup: "", schema: null }
  let schema: O | null = null
  const schemaText = schemaTextOf(hit)
  if (schemaText !== null) {
    try { schema = JSON.parse(schemaText) as O } catch { schema = null }
  }
  return { markup: hit.markup, schema }
}

/** Whether a file's text could hold a {% name %} tag at all: one that does not name it anywhere holds none (round 68, stylesheetBundle). */
export function mayHoldTag(text: string | undefined, name: "stylesheet" | "javascript"): boolean {
  if (typeof text !== "string" || !text.includes(name)) return false
  /* As a tag ({% stylesheet %}, {%- stylesheet -%}), or as a line of a {% liquid %} tag. */
  return (name === "stylesheet" ? /\{%-?\s*stylesheet\b|^\s*stylesheet\s*$/m : /\{%-?\s*javascript\b|^\s*javascript\s*$/m).test(text)
}

/** A file's markup parsed, strictly, or as Shopify's lenient parser reads it when that fails; with the warning to say so. */
function parsedMarkup(markup: string): { tree: Parsed | null; warning: string | null } {
  const held = treesHeld.get(markup)
  if (held) return held
  let out: { tree: Parsed | null; warning: string | null }
  try {
    out = { tree: parseCompat(markup), warning: null }
  } catch (e) {
    const line = e instanceof CompatSyntaxError ? ` line ${e.line}` : ""
    const warning = `${line}: ${(e as Error).message}`
    /* Read again as Shopify's lenient parser reads it: one bad tag in the layout no longer takes the header, the footer and the CSS with it. */
    try {
      out = { tree: parseCompat(markup, { lax: true }), warning }
    } catch {
      out = { tree: null, warning }
    }
  }
  treesHeld.set(markup, out)
  return out
}

/** A theme file's Shopify schema: the original, kept under "shopify", or the schema itself. */
export function shopifySchemaOf(schema: O | null): O {
  if (!schema) return {}
  const own = schema.shopify
  return own && typeof own === "object" ? (own as O) : schema
}

// ── Pages ────────────────────────────────────────────────────────────────────

/** A section on a page, as Storelib stores it. */
export interface CompatSectionInstance {
  id: string
  type: string
  settings?: Record<string, unknown>
  blocks?: CompatBlockInstance[]
  hidden?: boolean
  disabled?: boolean
  /** For a section of the Overlay group: the theme's group file it is drawn in (overlay-group). */
  slot?: string
}
export interface CompatBlockInstance {
  id: string
  type: string
  settings?: Record<string, unknown>
  blocks?: CompatBlockInstance[]
  static?: boolean
  hidden?: boolean
  disabled?: boolean
}

/** A policy of the shop: its address is /policies/<handle>, as on Shopify. */
export interface ShopPolicy {
  handle: string
  title: string
  body: string
}

const policyObjects = (list: ShopPolicy[] | undefined): O[] =>
  (list ?? []).map((p) => ({ id: p.handle, handle: p.handle, title: p.title, body: p.body, url: `/policies/${p.handle}` }))

/** Everything one page of the site is drawn with. */
export interface CompatPage {
  /** The header and footer groups' sections, as the page row stores them. Absent: the theme's group files. */
  groups?: { header?: CompatSectionInstance[]; footer?: CompatSectionInstance[]; overlay?: CompatSectionInstance[] }
  /** Shopify's template name: index, product, collection, list-collections, search, cart, page, 404, password. */
  template: string
  /** A page's suffix, for templates/page.contact.json: "contact". */
  suffix?: string
  path: string
  query?: Record<string, string>
  /**
   * The address's query as it was asked, every value of a key (round 90):
   * `query` keeps one value a key, so a collection filtered by Size S and M
   * drew its page links with M only. Absent on a page drawn without one.
   */
  queryPairs?: [string, string][]
  /** Drawn for the builder (its canvas, a section's preview): Storelib's own sample reviews, links and site scripts go by this. */
  designMode: boolean
  /**
   * What the THEME is told: `request.design_mode` in its Liquid and
   * `Shopify.designMode` in its scripts. Absent, the same as designMode.
   * The canvas sets it false (components/website-builder/compat/
   * compat-canvas.tsx): a theme that is told it is in Shopify's theme
   * editor turns its own motion off there (AOS.init({ disable:
   * Shopify.designMode }), a reveal class left out under
   * `{% unless request.design_mode %}`, Dawn's sections marked still), so
   * nothing in the canvas rose or faded in as it was scrolled to, while the
   * website played all of it. Told the website's value, the theme moves
   * in the canvas as it does there; the builder's own editing (selection,
   * sections drawn again in place, the editor's events) is the bridge's
   * (canvas-bridge.ts) and does not depend on it.
   */
  themeDesignMode?: boolean
  /**
   * `request.visual_preview_mode`: true where Shopify sets it, the section
   * picker's preview of one section (Add a section's cards, compat-section-
   * preview.tsx). No script runs there, so a theme that reads it shows what
   * its scripts would reveal (Materia's `mt-preview`). Absent: false.
   */
  visualPreview?: boolean
  host?: string
  /** The website's own address, for its canonical (SiteData canonicalHost). */
  canonicalHost?: string
  title?: string
  description?: string
  products: CardLike[]
  /** Every product a picker may name (Resources.catalog); the shop's list when absent. */
  pickable?: CardLike[]
  collections: CollectionLike[]
  menus: Record<string, { title?: string; links: MenuLinkLike[] }>
  product?: CardLike & { descriptionHtml?: string } | null
  selectedVariantId?: string | null
  /** The option values a theme's picker asked for (`?option_values=`), which may make no variant (lib/storelib-theme/compat/site.ts optionValuesAsked). */
  selectedValues?: (string | null)[] | null
  collection?: CollectionLike | null
  cart?: CartLineLike[]
  /** The cart's note and attributes (`cart.note`, `cart.attributes` in Liquid): a theme's order notes and gift message fields read them back. */
  cartNote?: string
  cartAttributes?: Record<string, string>
  /** The cart's discount code as the website's checkout prices it (objects.ts CartDiscount): `cart.discount_applications`, each line's allocations and the totals after it. */
  cartDiscount?: CartDiscount | null
  /** The store's offers on the cart as the checkout prices them (objects.ts CartOffers): each line's automatic discounts and the totals after them. */
  cartOffers?: CartOffers | null
  /** `taxesIncluded`: the store's prices include tax (Settings › Taxes), Shopify's `cart.taxes_included`: a theme's cart then says "Taxes included" rather than "Taxes calculated at checkout". */
  shop: { name: string; description?: string; url?: string; email?: string; currency?: string; moneyFormat?: string; policies?: ShopPolicy[]; id?: string; taxesIncluded?: boolean }
  customer?: O | null
  /** Why a form on this page did not go through, by form type (`customer_login`, `customer`, `contact`): what its `form.errors` says. */
  formErrors?: Record<string, string> | null
  /** The website's languages and this page's (lib/markets): an imported theme's language selector, request.locale and routes. */
  i18n?: SiteI18n
  /** The password page's "Log in here": Storelib's owner sign in for this website (app/api/site-password/owner), never Shopify's admin. */
  ownerUrl?: string
  /** Whether the page says "Powered by Storelib" (./powered-by.ts poweredByShown, the server's decision). Absent: the theme setting decides (the builder's canvas). */
  poweredBy?: boolean
  search?: { terms: string; results: CardLike[]; performed: boolean } | null
  /** `page` on a page template: its title and its body. */
  pageObject?: { title: string; content: string; handle: string; url: string } | null
  /** The site's page keys, so a link to a page it has none of goes somewhere that is (./links.ts). Absent: pages are not checked. */
  pageKeys?: readonly string[]
  /** Products like the one a recommendations request names (/recommendations/products). */
  recommendations?: { products: CardLike[]; intent?: string } | null
  /** What the search box has found so far (/search/suggest). */
  predictive?: { terms: string; products: CardLike[]; collections: CollectionLike[]; queries?: string[] } | null
  /** The filters, sort and pages a collection or the search draws: lib/products/catalog-filters.ts. */
  catalog?: { filters?: O[]; sortBy?: string; pagination?: O } | null
  /** Storelib Reviews for this page (lib/reviews/storefront.ts), as `storelib_reviews`: ./storelib-reviews.ts. */
  reviews?: O | null
  /**
   * The store's size charts by product id (lib/size-charts/storefront.ts
   * sizeChartsForStore), read for the creator whose site this is: a featured
   * product and a card carry the same product.metafields.storelib.size_chart
   * as the product's own page.
   */
  sizeCharts?: Record<string, SizeChart>
  /**
   * THE WEBSITE'S BLOG ON THIS PAGE (lib/site-blog, made Shopify's objects
   * in ./objects.ts blogObject, articleObject): `blog` as this address
   * narrows it (a tag, a category), the post on a post's page, and the tag
   * the address names (`current_tags`). Absent: the theme's blog with no
   * posts, as before (emptyBlog).
   */
  blogData?: {
    blog: O
    article?: O | null
    tags?: string[]
    /** What the page's search facts are made from (lib/website-builder/compat-search.ts): never handed to the theme. */
    settings?: SiteBlogSettings
    /** The posts the blog page lists (all its pages), newest first. */
    cards?: PublicPostCard[]
    /** The post on a post's page. */
    post?: PublicPost
  }
  /** The whole blog, on every page of a website that has one: `blogs[handle]`, `articles`, and a featured blog section's `blog` setting. */
  siteBlog?: O | null
  /** The page's canonical address when it names another (a post's own canonical, from its SEO). */
  canonicalUrl?: string
}

export interface CompatThemeOptions {
  /** A file in assets/ by name, as an address. */
  assetUrl: (name: string) => string | null
  /** A text file in assets/ (an SVG, a stylesheet) by name. */
  assetText?: (name: string) => string | null
  /** A picture setting's stored value as an address: "shopify://shop_images/x.jpg" is not one Storelib can reach. */
  imageUrl?: (value: string) => string
  /** A picture setting's own width and height, where the engine can read its file (./image-size.ts); else the image object says 1600 by 1600. */
  imageSize?: (value: string) => { width: number; height: number } | null
  /** Section names the theme used that Storelib keeps for its own: header → theme-header. */
  renamed?: Record<string, string>
  /** The theme's name, for window.Shopify.theme. */
  themeName?: string
  /** Section groups besides the header and footer whose sections the page holds (install.ts, CompatSettings.slots). */
  slots?: string[]
  /** A header or footer group under a name of the theme's own (install.ts, CompatSettings.chrome_groups). */
  chromeGroups?: Record<string, "header" | "footer">
}

export interface RenderedSection {
  html: string
  /** Problems while drawing, for the builder to show beside the section. */
  errors: string[]
}

// ── A section's Custom CSS ───────────────────────────────────────────────────

/** Where a section keeps the Custom CSS Shopify's editor gave it (templates/*.json `custom_css`). */
export const SECTION_CSS_KEY = "storelib_custom_css"

/*
  A SECTION'S CUSTOM CSS, as Shopify's editor applies it: to that section
  and nothing else. Every rule is nested under the section's own element,
  so `h2 { color: red }` is that section's headings. Only CSS: a < cannot
  close the <style>, a backslash cannot spell a word past this, and
  @import, expression() and javascript: are taken out.
*/
export function sectionCss(id: string, raw: unknown): string {
  if (typeof raw !== "string" || !raw.trim()) return ""
  const css = raw.slice(0, 20000).replace(/[<\\]/g, "").replace(/@import[^;]*;?/gi, "").replace(/expression\s*\(|javascript:|-moz-binding|behaviou?r\s*:/gi, "")
  const target = /^[A-Za-z0-9_-]+$/.test(id) ? `#shopify-section-${id}` : `[id="shopify-section-${id.replace(/["\]\[]/g, "")}"]`
  return `<style data-shopify>${target}{${css}}</style>`
}

// ── The theme ────────────────────────────────────────────────────────────────

/** A dotted key in a locale file ("products.product.add_to_cart"), or null. */
function lookUp(words: O | null, key: string): unknown {
  let cur: unknown = words
  for (const part of key.split(".")) {
    if (!cur || typeof cur !== "object") return null
    cur = (cur as O)[part]
  }
  return cur ?? null
}

/*
  THE THEME'S OWN LANGUAGE. `| t` reads the locale the theme marks as its
  default: locales/en.default.json for most, and de.default.json for a theme
  written in German, whose words are German and which has no English
  default at all. English is read first when there is one, as the import
  does (shopify/convert.ts defaultLocale).
*/
function defaultLocalePath(files: Record<string, string>, schema: boolean): string | null {
  const suffix = schema ? ".default.schema.json" : ".default.json"
  if (files[`locales/en${suffix}`] !== undefined) return `locales/en${suffix}`
  for (const p of Object.keys(files).sort()) if (/^locales\/[^/]+$/.test(p) && p.endsWith(suffix) && (schema || !p.endsWith(".schema.json"))) return p
  return null
}

/* See renderDocument: a container the page focused itself shows no focus ring (./fix-head.ts, with the run it starts). */
export { FOCUS_RING_FIX }

/* A theme's default locale, its schema's locale and its settings schema, by the files object they were read from (CompatTheme's constructor). */
const filesRead = new WeakMap<object, { locale: O | null; lang: string; schemaLocale: O | null; settingsSchema: O[] }>()

export class CompatTheme {
  private parsed = new Map<string, Parsed | null>()
  private schemas = new Map<string, O>()
  private staticCache = new Map<string, { type: string; id: string }[]>()
  private locale: O | null
  /** The language of that locale's words ("de" for de.default.json): request.locale. */
  private lang: string
  /** The language the theme's own default locale file is in (locales/<lang>.default.json). */
  get language(): string {
    return this.lang
  }
  /**
   * Every word of the theme's default locale file, by its dotted key
   * ("products.product.add_to_cart", "cart.item_count.one"): what the
   * website's Translate lists as Theme words, for a language the theme does
   * not ship. Only text a visitor reads; nothing from the editor's schema.
   */
  private wordsListed: { key: string; value: string }[] | null = null
  defaultWords(): { key: string; value: string }[] {
    if (this.wordsListed) return this.wordsListed
    const out: { key: string; value: string }[] = []
    const walk = (node: unknown, path: string) => {
      if (typeof node === "string") {
        if (node.trim() && out.length < 2000) out.push({ key: path, value: node })
        return
      }
      if (node && typeof node === "object" && !Array.isArray(node)) for (const [k, v] of Object.entries(node as O)) walk(v, path ? `${path}.${k}` : k)
    }
    walk(this.locale, "")
    this.wordsListed = out
    return out
  }
  private schemaLocale: O | null
  readonly settingsSchema: O[]
  readonly warnings: string[] = []
  /** What a page drew without: Shopify's own scripts, sections the theme does not have. Each once. */
  readonly diagnostics = new Set<string>()

  constructor(public readonly files: Record<string, string>, public readonly settingsValues: O, private opts: CompatThemeOptions) {
    /* Read once per files object: only ever read, never written (the builder makes a theme per value a slider passes). */
    let read = filesRead.get(files)
    if (!read) {
      const localePath = defaultLocalePath(files, false)
      const ss = parseJsonLoose(files["config/settings_schema.json"])
      read = {
        locale: parseJsonLoose(files[localePath ?? ""]) as O | null,
        lang: localePath?.match(/^locales\/([^.]+)\./)?.[1] ?? "en",
        schemaLocale: parseJsonLoose(files[defaultLocalePath(files, true) ?? ""]) as O | null,
        settingsSchema: Array.isArray(ss) ? (ss as O[]) : [],
      }
      filesRead.set(files, read)
    }
    this.locale = read.locale
    this.lang = read.lang
    this.schemaLocale = read.schemaLocale
    this.settingsSchema = read.settingsSchema
  }

  // ── Reading files ──

  private tree(path: string): Parsed | null {
    if (this.parsed.has(path)) return this.parsed.get(path)!
    const src = this.files[path]
    let out: Parsed | null = null
    if (src !== undefined) {
      const markup = isCompatSource(src) ? compatMarkupOf(src) : src
      /* Parsed once for every theme object (parsedMarkup above); the warning is still this theme's to report. */
      const read = parsedMarkup(markup)
      if (read.warning !== null) this.warnings.push(`${path}${read.warning}`)
      out = read.tree
    }
    this.parsed.set(path, out)
    return out
  }

  private fileFor(folder: "sections" | "blocks" | "snippets" | "layout", name: string): string | null {
    for (const ext of [".storelib", ".liquid"]) {
      const p = `${folder}/${name}${ext}`
      if (this.files[p] !== undefined) return p
    }
    return null
  }

/** The static blocks a section's file places, read once. */
  private staticsOf(path: string): { type: string; id: string }[] {
    const key = `statics:${path}`
    const hit = this.staticCache.get(key)
    if (hit) return hit
    const list = contentForStatics(this.files[path] ?? "")
    this.staticCache.set(key, list)
    return list
  }

  /** Whether a block of `owner`'s type can hold a block of `type`: named in its schema, or a public theme block where it takes "@theme". */
  private blockTakes = (owner: string, type: string): boolean => {
    const schema = this.schemaOf("blocks", owner)
    const named = (Array.isArray(schema.blocks) ? (schema.blocks as O[]) : []).map((b) => String(b.type ?? ""))
    if (named.includes(type)) return true
    if (/^shopify:\/\/apps\//.test(type)) return named.includes("@app")
    return !type.startsWith("_") && named.includes("@theme") && this.fileFor("blocks", type) !== null
  }

  schemaOf(folder: "sections" | "blocks", type: string): O {
    const key = `${folder}/${type}`
    const hit = this.schemas.get(key)
    if (hit) return hit
    const path = this.fileFor(folder, type)
    let schema: O = {}
    if (path) {
      const src = this.files[path]
      const native = folder === "sections" ? this.nativeSection(path) : null
      if (native) schema = native.schema as unknown as O
      else if (isCompatSource(src)) schema = shopifySchemaOf(splitCompatFile(src).schema)
      else {
        const t = this.tree(path)
        if (t?.schema) schema = (parseJsonLoose(t.schema) as O) ?? {}
      }
    }
    schema = this.schemaWords(schema)
    this.schemas.set(key, schema)
    return schema
  }

  /** A schema label written as a `t:` key ("t:sections.header.settings.text.label"), in the theme's own words; any other text as it is. */
  schemaLabel(v: unknown): string {
    if (typeof v !== "string") return ""
    if (!v.startsWith("t:")) return v
    let cur: unknown = this.schemaLocale
    for (const part of v.slice(2).split(".")) cur = cur && typeof cur === "object" ? (cur as O)[part] : undefined
    return typeof cur === "string" ? cur : v.slice(2).split(".").slice(-2, -1)[0]?.replace(/_/g, " ") ?? ""
  }

  /** A schema's defaults written as `t:` keys, as the words in the theme's schema locale (Shopify does the same). */
  private schemaWords(schema: O): O {
    const word = (v: unknown): unknown => {
      if (typeof v !== "string" || !v.startsWith("t:")) return v
      let cur: unknown = this.schemaLocale
      for (const part of v.slice(2).split(".")) cur = cur && typeof cur === "object" ? (cur as O)[part] : undefined
      if (typeof cur === "string") return cur
      const t = this.translate(v.slice(2))
      return typeof t === "string" ? t : ""
    }
    const settings = (list: unknown): unknown =>
      Array.isArray(list) ? list.map((s) => (s && typeof s === "object" && "default" in s ? { ...(s as O), default: word((s as O).default) } : s)) : list
    const out: O = { ...schema, settings: settings(schema.settings) }
    if (!Array.isArray(schema.settings)) delete out.settings
    if (Array.isArray(schema.blocks)) out.blocks = (schema.blocks as O[]).map((b) => (b && typeof b === "object" && Array.isArray(b.settings) ? { ...b, settings: settings(b.settings) } : b))
    return out
  }

  /** The CSS of every section, block and snippet's {% stylesheet %}, once each, as Shopify bundles it. */
  /* The {% stylesheet %} of every file depends on the files alone: built once per theme object, and fixed once per distinct text (bundlesHeld). */
  private cssBundle: string | null = null
  stylesheetBundle(): string {
    if (this.cssBundle !== null) return this.cssBundle
    const parts: string[] = []
    for (const path of Object.keys(this.files).sort()) {
      if (!/^(sections|blocks|snippets)\/[^/]+\.(storelib|liquid)$/.test(path)) continue
      /* Round 68: a file with no {% stylesheet %} in it adds nothing, and is not parsed for it: 2 of Materia's 673 have one, and parsing the rest was 1.3s of the canvas's first draw at a quarter speed. */
      if (!mayHoldTag(this.files[path], "stylesheet")) continue
      const t = this.tree(path)
      /* A <style> tag written inside {% stylesheet %} would end the bundle's own. */
      const css = t?.stylesheet.replace(/<\/?style\b[^>]*>/gi, "").trim()
      if (css) parts.push(`/* ${path} */\n${css}`)
    }
    const raw = parts.join("\n")
    let fixed = bundlesHeld.get(raw)
    if (fixed === undefined) {
      fixed = fixThemeCss(raw)
      bundlesHeld.set(raw, fixed)
    }
    this.cssBundle = fixed
    return fixed
  }

  /**
   * The script of every {% javascript %}, once each. Drawn on the website only.
   *
   * ONE FILE'S MISTAKE IS ITS OWN. Every section's script shares one
   * <script>, so a syntax error in any of them (a `<script>` tag written
   * inside {% javascript %}, as themes do) stopped every other section's
   * script on every page: the cart drawer, the variant picker, add to cart.
   * The tags around a script are taken off, a script that still does not
   * read is left out and named in the diagnostics, and each one runs in its
   * own try, so one that throws as it starts stops only itself.
   */
  private jsBundle: string | null = null
  javascriptBundle(): string {
    if (this.jsBundle !== null) return this.jsBundle
    const parts: string[] = []
    for (const path of Object.keys(this.files).sort()) {
      if (!/^(sections|blocks|snippets)\/[^/]+\.(storelib|liquid)$/.test(path)) continue
      if (!mayHoldTag(this.files[path], "javascript")) continue
      const t = this.tree(path)
      const code = t?.javascript.replace(/<\/?script\b[^>]*>/gi, "").trim()
      if (!code) continue
      if (!readsAsScript(code)) {
        this.diagnostics.add(`The script in ${path} does not read as JavaScript and was left out`)
        continue
      }
      parts.push(`/* ${path} */\ntry{(function(){\n${code}\n})();}catch(e){console.error(${JSON.stringify(path)},e)}`)
    }
    this.jsBundle = parts.join("\n")
    return this.jsBundle
  }

  // ── The context ──

  private translate = (key: string): unknown => lookUp(this.locale, key)

  /*
    THE THEME'S WORDS IN ANOTHER LANGUAGE. A Shopify theme ships its words
    in every language it was translated to (locales/fr.json, de.json,
    pt-BR.json): a page in French reads fr.json, then the base language's
    file (pt.json for pt-BR), then the theme's default for any word those
    lack, so nothing ever shows as a key.
  */
  private wordsHeld = new Map<string, O | null>()
  private translateIn(lang: string, words?: Record<string, string>): (key: string) => unknown {
    const fromFiles = this.translateInFiles(lang)
    if (!words || Object.keys(words).length === 0) return fromFiles
    /* The store's own translation first (it can correct the theme's), then the theme's file, then its default. A plural ("cart.item_count") is the object its forms make. */
    return (key: string) => {
      if (typeof words[key] === "string") return words[key]
      const prefix = `${key}.`
      const forms = Object.keys(words).filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes("."))
      if (forms.length === 0) return fromFiles(key)
      const base = fromFiles(key)
      const merged: O = base && typeof base === "object" ? { ...(base as O) } : {}
      for (const k of forms) merged[k.slice(prefix.length)] = words[k]
      return merged
    }
  }

  private translateInFiles(lang: string): (key: string) => unknown {
    const files = [`locales/${lang}.json`, `locales/${lang.toLowerCase()}.json`, `locales/${lang.split("-")[0].toLowerCase()}.json`]
    const found: O[] = []
    for (const f of files) {
      if (!this.wordsHeld.has(f)) this.wordsHeld.set(f, this.files[f] !== undefined ? (parseJsonLoose(this.files[f]) as O | null) : null)
      const w = this.wordsHeld.get(f)
      if (w && !found.includes(w)) found.push(w)
    }
    if (found.length === 0) return this.translate
    return (key: string) => {
      for (const w of found) {
        const v = lookUp(w, key)
        if (v !== null) return v
      }
      return this.translate(key)
    }
  }

  private resources(page: CompatPage, schemes: Record<string, O>): Resources {
    return {
      products: page.products,
      catalog: page.pickable,
      collections: page.collections,
      menus: page.menus,
      schemes,
      imageUrl: (v) => (this.opts.imageUrl ? this.opts.imageUrl(v) : /^https?:\/\//.test(v) || v.startsWith("/") ? v : ""),
      ...(this.opts.imageSize ? { imageSize: this.opts.imageSize } : {}),
      currentPath: page.path,
      current: page.product ?? null,
      link: pageLinks(page),
      sizeCharts: page.sizeCharts,
      ratings: pageRatings(page.reviews),
      ...(page.siteBlog ? { blog: page.siteBlog } : {}),
      ...(this.demoPicturesOff() ? { hideThemePictures: true } : {}),
    }
  }

  /**
   * "Show demo pictures" turned off in Theme settings (round 61): only a
   * theme whose settings schema has `show_demo_pictures`, and only when the
   * stored value is false. Missing means on, so an install made before the
   * setting existed draws exactly as it did.
   */
  private demoPicturesOff(): boolean {
    if (this.settingsValues?.show_demo_pictures !== false) return false
    return this.settingsSchema.some((g) => Array.isArray(g.settings) && (g.settings as O[]).some((s) => s && s.id === "show_demo_pictures"))
  }

  /** The whole context of a page, made once and shared by every section drawn on it. */
  pageContext(page: CompatPage): Ctx {
    const schemeSetting = this.settingsSchema.flatMap((g) => (Array.isArray(g.settings) ? (g.settings as O[]) : [])).find((s) => s.type === "color_scheme_group") as { id?: string; definition?: ShopifySetting[] } | undefined
    const schemes = schemesObject(schemeSetting, schemeSetting?.id ? this.settingsValues[schemeSetting.id] : undefined)
    const res = this.resources(page, schemes)
    const allSettings = this.settingsSchema.flatMap((g) => (Array.isArray(g.settings) ? (g.settings as ShopifySetting[]) : []))
    /* The theme's own settings may name each other ("{{ settings.color_palette.color3 }}"): read once the page's context exists. */
    let pageCtx: Ctx | null = null
    /* The theme's own settings name a product exactly or none (a gift wrap of the store it came from is not the shop's first product). */
    /* The theme's own pictures (its logo, its favicon) are never demo pictures: only sections and blocks read hideThemePictures. */
    const themeRes = res.hideThemePictures ? { ...res, hideThemePictures: false } : res
    const settings = typedSettings(allSettings, this.settingsValues, themeRes, resolverFor(() => pageCtx), { exactProducts: true })
    if (schemeSetting?.id) settings[schemeSetting.id] = schemes
    /*
      NO WISHLIST HEART ON A STORE WITHOUT A WISHLIST (round 66). Materia draws a heart on every card from Theme
      settings > Product cards > Show wishlist heart, on by default, while the header's wishlist icon is the
      store's only way to its wishlist: a store whose header has none showed hearts that led nowhere
      (liam-bailey.storelib.com). The header says: with its wishlist icon off, every theme setting that turns
      a wishlist on reads off, and the page is marked so a section's own heart is hidden too (./shop-calm.ts).
    */
    const wishlistOff = this.wishlistOff(page)
    if (wishlistOff) for (const d of allSettings) if (d && typeof d.id === "string" && d.type === "checkbox" && /wishlist/i.test(d.id)) settings[d.id] = false
    const currency = page.shop.currency ?? "USD"
    const moneyFormat = page.shop.moneyFormat ?? "${{amount}}"

    const pageCard = page.product && page.product.settings.size_chart === undefined && page.sizeCharts?.[page.product.id] ? { ...page.product, settings: { ...page.product.settings, size_chart: page.sizeCharts[page.product.id] } } : page.product
    const productObj = pageCard ? productObject(pageCard, { descriptionHtml: page.product?.descriptionHtml, selectedVariantId: page.selectedVariantId, selectedValues: page.selectedValues }) : null
    /*
      THE PRODUCT PAGE'S OWN STARS. The card a product page is drawn from
      carries its rating only while "Stars on product cards" is on
      (lib/website-builder/shop-products.ts withRatings); the page's own
      reviews (lib/reviews/storefront.ts) are what its Storelib Reviews
      section shows. The theme's rating block, its review block and
      structured data read Shopify's review metafields, so on the product's
      own page those are the page's reviews: the same numbers as the section
      under them, whatever the cards show. Sample reviews never count.
    */
    if (productObj) {
      const rated = productRatingFrom(page.reviews, String(productObj.id ?? ""))
      if (rated) {
        ;(productObj.metafields as O).reviews = reviewMetafields(rated)
        const summary = storelibReviewSummary(rated)
        if (summary) ((productObj.metafields as O).storelib as O).reviews = { [OUTPUT]: String(summary.count), value: summary, key: "reviews", namespace: "storelib", type: "json" }
      }
    }
    const collections: O = {}
    for (const c of page.collections) collections[c.handle] = collectionByHandle(res, c.handle)
    const allCard: CollectionLike = { id: "all", title: "Products", handle: "all", url: "/collections/all", products: page.products, products_count: page.products.length }
    collections.all = collectionByHandle(res, "all") ?? collectionObject(allCard)
    const collection = page.collection ? collectionObject(page.collection, undefined, page.catalog ? { filters: page.catalog.filters ?? [], sort_by: page.catalog.sortBy ?? "" } : {}) : page.template === "collection" ? collections.all as O : null

    const linklists: O = {}
    const link = pageLinks(page)
    const target = linkTarget(res)
    for (const [handle, m] of Object.entries(page.menus)) linklists[handle] = linklistObject(handle, m.title ?? handle, m.links, page.path, link, target)
    const all_products: O = {}
    for (const p of page.products) {
      const handle = String(p.settings.slug ?? "")
      /* Round 13: through the catalogue, as a collection's products are, so `all_products[h]` carries the product's questions and size chart. */
      if (handle) Object.defineProperty(all_products, handle, { enumerable: true, get: () => productById(res, p.id) ?? productObject(p) })
    }
    const cart = cartObject(page.cart ?? [], currency, page.cartNote ?? "", page.cartAttributes ?? {}, page.cartDiscount ?? null, page.shop.taxesIncluded === true, page.cartOffers ?? null)
    const search = page.search
      ? { performed: page.search.performed, terms: page.search.terms, results: page.search.results.map((p) => ({ ...productObject(p), object_type: "product" })), results_count: page.search.results.length, types: ["product"], filters: page.catalog?.filters ?? [], sort_by: page.catalog?.sortBy ?? "", sort_options: [], default_sort_by: "relevance", url: `/search?q=${encodeURIComponent(page.search.terms)}` }
      : { performed: false, terms: "", results: [], results_count: 0, types: ["product"], filters: [], sort_options: [] }
    const shop = {
      [OUTPUT]: page.shop.name,
      name: page.shop.name,
      description: page.shop.description ?? "",
      /* The site's own address, as Shopify's shop.url is the store's: a theme's share links and gift card page write it in front of a path. */
      url: page.shop.url ?? (page.host ? `https://${page.host}` : ""),
      secure_url: page.shop.url ?? (page.host ? `https://${page.host}` : ""),
      domain: page.host ?? "",
      permanent_domain: page.host ?? "",
      email: page.shop.email ?? "",
      currency,
      money_format: moneyFormat,
      money_with_currency_format: `${moneyFormat} ${currency}`,
      enabled_currencies: [{ iso_code: currency, symbol: currencySymbol(currency), name: currency }],
      /* What Storelib's checkout takes (Stripe): cards and the two wallets. No PayPal, which it does not take. */
      enabled_payment_types: ["visa", "master", "american_express", "apple_pay", "google_pay"],
      locale: page.i18n?.locale ?? this.lang,
      published_locales: publishedLocales(page.i18n, this.lang),
      /* The creator's own policies (Website settings), as Shopify's shop.policies and shop.<name>_policy: a footer's policy links read these. */
      policies: policyObjects(page.shop.policies),
      ...Object.fromEntries(policyObjects(page.shop.policies).map((p) => [String(p.handle).replace(/-/g, "_"), p])),
      brand: { logo: null, square_logo: null, colors: {}, slogan: "", short_description: page.shop.description ?? "" },
      metafields: {},
      customer_accounts_enabled: true,
      customer_accounts_optional: true,
      accepts_gift_cards: false,
      products_count: page.products.length,
      collections_count: page.collections.length,
      types: [],
      vendors: [],
    }
    /* customers/login is `template.name` "login" in the "customers" directory, as Shopify writes it. */
    const [templateDir, templateName] = page.template.includes("/") ? [page.template.split("/")[0], page.template.split("/").slice(1).join("/")] : [null, page.template]
    const template = { [OUTPUT]: page.suffix ? `${page.template}.${page.suffix}` : page.template, name: templateName, suffix: page.suffix ?? null, directory: templateDir }

    const globals: O = {
      settings,
      shop,
      cart,
      /* In another of the website's languages: its prefix on every route, its language as request.locale and in the selector (lib/markets). */
      routes: page.i18n ? routesFor(page.i18n) : SHOPIFY_ROUTES,
      request: requestObject(page.template, page.path, page.themeDesignMode ?? page.designMode, page.host, this.lang, page.i18n, page.visualPreview === true),
      localization: localizationObject(currency, page.i18n, this.lang),
      template,
      page_title: page.title ?? defaultPageTitle(page),
      page_description: page.description ?? defaultPageDescription(page),
      /* The website's own address, as its built pages name it, whatever host this page was reached at. */
      canonical_url: page.canonicalHost ?? page.host ? `https://${page.canonicalHost ?? page.host}${canonicalPath(page.path, page.i18n)}${pagedCanonical(page)}` : page.path,
      handle: page.product ? productObj?.handle : page.collection?.handle ?? "",
      content_for_header: shopifyBootstrap({ shopName: page.shop.name, host: page.host, currency, designMode: page.themeDesignMode ?? page.designMode, inBuilder: page.designMode, themeName: this.opts.themeName, storeId: page.shop.id, signedIn: !!page.customer, cartCount: Number((cart as { item_count?: unknown }).item_count) || 0, pageUrl: pageUrlOf(page.host, page.path, page.query) }),
      collections,
      all_products,
      linklists,
      product: productObj,
      collection,
      search,
      customer: page.customer ?? null,
      /* Storelib's own words in the page's language (Translate › Shop words): Storelib Reviews' section and blocks (./storelib-reviews.ts). */
      storelib_words: shopWords(page.i18n?.uiWords),
      /* Drawn for the builder (its canvas, a card): Storelib's own sections draw an overlay open, in the page (./storelib-newsletter.ts). Not request.design_mode, which the canvas sets false. */
      storelib_in_builder: page.designMode === true,
      /* Storelib Reviews (./storelib-reviews.ts): the page's, or in the builder before any arrive, sample ones. */
      storelib_reviews: page.reviews ?? (page.designMode ? { ...sampleStorefrontReviews(readReviewsApp({ enabled: true }), "", page.product ? { id: page.product.id, title: String(page.product.settings?.title ?? "") } : null), enabled: true } : null),
      page: page.pageObject ? { [OUTPUT]: page.pageObject.title, ...page.pageObject, id: page.pageObject.handle, template_suffix: page.suffix ?? null, metafields: {} } : null,
      /* The website's blog (lib/site-blog) where it has one; else a blog page draws the theme's blog with its title and no posts, never a white page with nothing in it. */
      blog: page.blogData?.blog ?? (page.template === "blog" || page.template === "article" ? emptyBlog(page.path) : null),
      article: page.blogData?.article ?? null,
      /* A post's page shares its cover, as Shopify's page_image is the article's picture. */
      ...(page.blogData?.article?.image ? { page_image: page.blogData.article.image } : {}),
      blogs: page.siteBlog ? { [String(page.siteBlog.handle)]: page.siteBlog } : {},
      articles: page.siteBlog ? articlesByAddress(page.siteBlog) : {},
      pages: {},
      images: {},
      metaobjects: {},
      /* "Powered by Storelib": what the server decided for this page (./powered-by.ts), else, in the builder's canvas, the creator's setting. */
      powered_by_link: (page.poweredBy ?? !hideAsked(this.settingsValues)) ? poweredByLink() : "",
      current_page: Number(page.query?.page ?? 1) || 1,
      /* Nil unless a collection or blog is narrowed by tag, as on Shopify: Dawn's <title> writes ` – tagged "…"` whenever it is anything else, and an empty list is not nothing in Liquid. */
      current_tags: page.blogData?.tags?.length ? [...page.blogData.tags] : null,
      additional_checkout_buttons: false,
      content_for_additional_checkout_buttons: "",
      recommendations: page.recommendations
        ? { performed: true, products: page.recommendations.products.map((p) => productObject(p)), products_count: page.recommendations.products.length, intent: page.recommendations.intent ?? "related" }
        : {
            performed: false, products: [], products_count: 0, intent: "related",
            prerendered_products: page.template === "product" && page.product ? productsBeside(page.product, page.products, page.collections).map((p) => productObject(p)) : [],
            /* Round 64: true where the list above is the shop's whole answer (a product page), so an empty one means nothing else to show: the section draws nothing, not a heading over grey cards. */
            prerendered: page.template === "product" && !!page.product,
          },
      predictive_search: page.predictive
        ? {
            performed: true,
            terms: page.predictive.terms,
            resources: {
              products: page.predictive.products.map((p) => productObject(p)),
              collections: page.predictive.collections.map((c) => collectionByHandle(res, c.handle) ?? collectionObject(c)),
              pages: [],
              articles: [],
              queries: (page.predictive.queries ?? []).map((q) => ({ [OUTPUT]: q, text: q, styled_text: escapeHtml(q), url: `/search?q=${encodeURIComponent(q)}` })),
            },
            types: ["product", "collection", "query"],
          }
        : { performed: false, terms: "", resources: { products: [], collections: [], pages: [], articles: [], queries: [] }, types: [] },
      scripts: [],
      checkout: null,
      gift_card: null,
      order: null,
    }
    /* A blog post's own canonical (its SEO), when its writer named another address. */
    if (page.canonicalUrl) globals.canonical_url = page.canonicalUrl
    const registers: CompatRegisters = {
      assetUrl: (name) => this.opts.assetUrl(name),
      /* A file from Shopify's Files page never comes in the zip: the theme's own asset or media file by that name. */
      fileUrl: (name) => this.opts.assetUrl(name) ?? "",
      assetText: (name) => this.opts.assetText?.(name) ?? null,
      moneyFormat,
      moneyWithCurrencyFormat: `${moneyFormat} ${currency}`,
      currency,
      /* The theme's own words in the page's language (locales/fr.json), its default ones for anything that file lacks. */
      /* And the store's translations of them (page.i18n.words), for a language the theme does not ship or words it should say otherwise. */
      translate: page.i18n && (page.i18n.locale.toLowerCase() !== this.lang.toLowerCase() || page.i18n.words) ? this.translateIn(page.i18n.locale, page.i18n.words) : this.translate,
    }
    const ctx = new Ctx(globals, this.env(page))
    pageCtx = ctx
    ctx.registers.compat = registers
    ctx.registers.page = page
    ctx.registers.res = res
    if (wishlistOff) ctx.registers.slWishlistOff = true
    return ctx
  }

  /** The header has a wishlist icon setting and it is off on every header section (./shop-calm.ts headerWishlistOn). */
  private wishlistOff(page: CompatPage): boolean {
    const group = Object.entries(this.opts.chromeGroups ?? {}).find(([, k]) => k === "header")?.[0] ?? "header-group"
    const listed = page.groups?.header
    const headers = listed && listed.length ? listed : groupSections(this.files[`sections/${group}.json`])
    const on = headerWishlistOn(headers.map((h) => ({ settings: h.settings as Record<string, unknown>, disabled: h.disabled, hidden: h.hidden, schema: this.schemaOf("sections", this.typeOf(h.type)) as { settings?: unknown } })))
    return on === false
  }

  private env(page: CompatPage): Env {
    return {
      snippet: (name) => {
        const p = this.fileFor("snippets", name)
        if (p) return this.tree(p)
        /* Storelib's own snippet for a theme's code to call: the product's size chart (./size-chart.ts). The theme's own file of that name wins. */
        return name === SIZE_CHART_SNIPPET_NAME ? parsedMarkup(SIZE_CHART_SNIPPET).tree : name === PERSONALIZATION_SNIPPET_NAME ? parsedMarkup(PERSONALIZATION_SNIPPET).tree : null
      },
      /* Storelib Reviews widgets (./storelib-reviews.ts) and the size chart (./size-chart.ts): Storelib's own filters, beside the theme's. */
      filter: (name) => (name === "storelib_review_widget" ? storelibReviewWidgetFilter : name === "storelib_size_chart" ? this.sizeChartFilter : name === "storelib_personalization" ? this.personalizationFilter : name === "storelib_form" ? storelibFormFilter : compatFilter(name)),
      section: (ctx, name) => this.renderStaticSection(ctx, name),
      sections: (ctx, group) => this.renderGroup(ctx, group),
      contentFor: (ctx, what, args) => this.contentFor(ctx, what, args),
      appBlock: (ctx, block) => {
        const type = String(block.app_type ?? block.type ?? "")
        if (isSizeChartAppBlock(type)) return this.sizeChartBlock(ctx, { id: String(block.id ?? ""), type, settings: (block.__instance as CompatBlockInstance | undefined)?.settings ?? {} }, ctx.registers.closest as O | undefined)
        if (isPersonalizationAppBlock(type)) return this.personalizationBlock(ctx, { id: String(block.id ?? ""), type, settings: (block.__instance as CompatBlockInstance | undefined)?.settings ?? {} }, ctx.registers.closest as O | undefined)
        if (isStorelibProductAppBlock(type)) return this.productAppBlock(ctx, { id: String(block.id ?? ""), type, settings: (block.__instance as CompatBlockInstance | undefined)?.settings ?? {} }, ctx.registers.closest as O | undefined)
        if (isFormAppBlock(type)) return formAppBlock(ctx, { id: String(block.id ?? ""), settings: (block.__instance as CompatBlockInstance | undefined)?.settings ?? {} })
        if (!isReviewsAppBlock(type)) return null
        const own = (block.__instance as CompatBlockInstance | undefined)?.settings
        return this.reviewsBlock(ctx, { id: String(block.id ?? ""), type, settings: own ?? {} }, ctx.registers.closest as O | undefined)
      },
      /*
        A LOGO'S SHAPE, ONLY WHEN IT IS KNOWN (round 86). Materia's header
        works its logo box out of the logo's shape (snippets/logo-ratio, read
        into --hs-logo-ratio by sections/header and header-layout.css): the
        box is as wide as the logo drawn at the bar's height allows. A picture
        uploaded in the builder's field, or stored by the import, has a name
        that says no size, and its image object is 1600 by 1600 as a stand in
        (./objects.ts UNSIZED): read as a square, an 800 by 200 wordmark was
        drawn 56 by 14 in a 70px bar whatever Logo width said
        (scripts/check-logo-shape-r86.mjs). Its shape is said as unknown
        instead, the snippet's own answer for an SVG with no viewBox, and the
        header keeps Logo width. An SVG, or a picture of known size, is the
        snippet's as before.
      */
      snippetInstead: (name, args) => (name === "logo-ratio" && isUnsizedImage(args.img) && !String(args.svg ?? "").trim() ? "" : null),
      placedBlock: (ctx, name, args, content) => this.placedBlock(ctx, name, args, content),
      form: (ctx, type, obj, args) => formMarkup(ctx, type, obj, args),
      paginate: (ctx, list, by) => paginateList(ctx, list, by, page),
    }
  }

  // ── Sections ──

  /** One section, as Shopify draws it: wrapped in its shopify-section element. */
  renderSection(ctx: Ctx, instance: CompatSectionInstance, index = 0, group?: string): RenderedSection {
    const r = this.renderSectionRaw(ctx, instance, index, group)
    return { html: this.finish(r.html), errors: r.errors }
  }

  /** The page with Shopify's CDN taken out of it, each address it named kept in the diagnostics. */
  finish(html: string): string {
    /* And a button's label never painted a box of its own (./css-fixes.ts). */
    const out = fixInlineStyles(withoutShopifyCdn(html, (url) => this.diagnostics.add(`A script or stylesheet from the old store's servers was left out: ${url}`)))
    /* An icon from one of the theme's own sprite files, drawn in place (./icons.ts). */
    return inlineSpriteFiles(out, (url) => {
      const name = assetNameOf(url)
      if (!name || (this.opts.assetUrl(name) ?? "").split("?")[0] !== url.split("?")[0]) return null
      return this.opts.assetText?.(name) ?? null
    })
  }

  /** The type a section is stored under: Shopify's `header` is Storelib's `theme-header`. */
  typeOf(type: string): string {
    return this.opts.renamed?.[type] ?? type
  }

  private renderSectionRaw(ctx: Ctx, instance: CompatSectionInstance, index = 0, group?: string): RenderedSection {
    /* A read of `cart` or `customer` while this section is drawn is this section's (runtime.ts PersonalReads), whichever way it is drawn: in the template, in a group, by {% section %}. */
    const reads = ctx.registers.personalReads as PersonalReads | undefined
    if (!reads) return this.renderSectionDrawn(ctx, instance, index, group)
    const before = reads.current
    reads.current = instance.id
    try {
      return this.renderSectionDrawn(ctx, instance, index, group)
    } finally {
      reads.current = before
    }
  }

  private renderSectionDrawn(ctx: Ctx, instance: CompatSectionInstance, index = 0, group?: string): RenderedSection {
    /* The spot Storelib AI is writing a section into, held in the canvas until the section takes its place (./writing-spot.ts). */
    if (instance.type === WRITING_SPOT_TYPE) return { html: writingSpotHtml(instance.id, typeof instance.settings?.prompt === "string" ? instance.settings.prompt : ""), errors: [] }
    const path = this.fileFor("sections", instance.type)
    /* A Storelib section in this imported theme (one the AI wrote, or added from Storelib's own): drawn by Storelib's renderer, never read as Liquid. */
    const native = path ? this.nativeSection(path) : null
    if (native) return this.renderNative(ctx, native, instance, group)
    const tree = path ? this.tree(path) : null
    if (!tree && instance.type === "rich_text" && group === undefined) {
      const drawn = this.renderAsThemePage(ctx, instance, index)
      if (drawn) return drawn
    }
    if (!tree) {
      this.diagnostics.add(`A page names the section "${instance.type}", which this theme does not have`)
      return { html: "", errors: [`There is no section called ${instance.type}`] }
    }
    /* A product section's blocks are drawn in its Details column, never under the product (lib/website-builder/product-details-rule.ts). */
    const homed = blocksIntoDetails(instance.type, instance.blocks, this.blockTakes, this.staticsOf(path!))
    if (homed) instance = { ...instance, blocks: homed }
    /* The product's own questions, in an empty FAQ tab of the theme's, or under the description (./product-faq.ts). */
    /* Round 13: on any page, a section that features a product (a Featured product) does the same for its product. */
    const featured = group === undefined ? this.featuredProduct(ctx, instance) : null
    const faqProduct = (featured ?? ctx.globals.product) as object | null | undefined
    const faqs = group === undefined && faqProduct && !FAQ_SHOWN.has(faqProduct) ? (featured ? this.productFaqs(featured) : this.pageFaqs(ctx)) : []
    const tabbed = faqs.length ? withFaqTab(instance.blocks, faqs) : null
    if (tabbed) {
      instance = { ...instance, blocks: tabbed }
      FAQ_SHOWN.add(faqProduct as object)
    }
    ;(ctx.registers.drawnIds as Set<string> | undefined)?.add(instance.id)
    const schema = this.schemaOf("sections", instance.type)
    const res = ctx.registers.res as Resources
    let holder: Ctx | null = null
    const section = this.sectionObject(instance, schema, res, index, group, resolverFor(() => holder))
    /* On a product page a section's `closest.product` is that product; on a collection page, its collection. */
    const closest: O = {}
    for (const k of ["product", "collection", "article", "blog", "page"]) if (ctx.globals[k]) closest[k] = ctx.globals[k]
    const child = ctx.child({ section, closest })
    holder = child
    child.registers.section = section
    child.registers.sectionInstance = instance
    child.registers.closest = closest
    const errors: string[] = []
    let html = ""
    /* Each section has the page's markup budget of its own: one long listing no longer blanks every section after it, the footer included. */
    const charsBefore = child.out.chars
    const said = Array.isArray(child.registers.liquidErrors) ? (child.registers.liquidErrors as string[]) : (child.registers.liquidErrors = [] as string[])
    const from = said.length
    try {
      html = renderTree(tree, child)
    } catch (e) {
      errors.push((e as Error).message)
    }
    /*
      Round 71: AN ADDED SECTION IS NEVER EMPTY ON THE CANVAS. The canvas
      tells the theme it is the website (themeDesignMode false), so its
      motion plays. But a theme draws an unfilled section's placeholders only
      in the editor (`if request.design_mode or block.settings.collection !=
      blank`): Collection Circles, a countdown, a blog list added to a page
      drew nothing at all, a gap the creator could not see or select. Drawn
      for the builder and empty, the section is drawn again told it is in
      the editor, and that is kept when it has something to show. The live
      site never draws for the builder, so it is untouched.
    */
    if (!errors.length && ctx.globals.storelib_in_builder === true && markupLooksEmpty(html)) {
      const request = ctx.globals.request as O | undefined
      if (request && request.design_mode === false) {
        const again = ctx.child({ section, closest, request: { ...request, design_mode: true } })
        holder = again
        again.registers.section = section
        again.registers.sectionInstance = instance
        again.registers.closest = closest
        const at = said.length
        try {
          const drawn = renderTree(tree, again)
          if (!markupLooksEmpty(drawn)) html = drawn
        } catch {
          /* The first drawing stands. */
        }
        said.length = at
        again.out.chars = charsBefore
      }
    }
    errors.push(...said.slice(from, from + 5))
    child.out.chars = charsBefore
    /* What the section left open is closed where it ends: an open <template> or <textarea> took every section after it, and the canvas bridge, out of the page (./seal.ts). */
    const sealed = sealMarkup(html)
    if (sealed.closed.length) {
      html = sealed.html
      errors.push(`${SEALED_NOTE} ${sealed.closed.join(", ")}`)
      this.diagnostics.add(`The section "${instance.type}" left ${sealed.closed.join(", ")} open; it was closed where the section ends`)
    }
    if (faqs.length && !FAQ_SHOWN.has(faqProduct as object)) {
      const placed = withFaqUnderDescription(html, String((faqProduct as O).description ?? ""), faqs)
      if (placed !== null) {
        html = placed
        FAQ_SHOWN.add(faqProduct as object)
      }
    }
    /* The product's size chart, beside the size option, when nothing else on the page has drawn it (./size-chart.ts); a Featured product's beside its own. */
    if (group === undefined && !holdsSizeChartBlock(instance.blocks)) {
      const placed = this.sizeGuideIn(ctx, html, featured)
      if (placed !== null) html = placed
    }
    /* The product's personalization fields, inside its product form, when nothing else on the page has drawn them (./personalization.ts). */
    if (group === undefined && !holdsPersonalizationBlock(instance.blocks)) {
      const placed = this.personalizationIn(ctx, html)
      if (placed !== null) html = placed
    }
    /* The theme's own personalization markup anywhere (a featured product, a quick add): Storelib's script once per page, for its uploads and its held Add to cart. */
    html = this.personalizationScriptFor(ctx, html)
    html = `${sectionCss(instance.id, instance.settings?.[SECTION_CSS_KEY])}${html}`
    const cls = typeof schema.class === "string" ? ` ${escapeHtml(schema.class)}` : ""
    const tag = typeof schema.tag === "string" && /^(div|section|article|aside|header|footer|main|nav)$/.test(schema.tag) ? schema.tag : "div"
    return { html: `<${tag} id="shopify-section-${escapeHtml(instance.id)}" class="shopify-section${group ? ` shopify-section-group-${escapeHtml(/-group$/.test(group) ? group : `${group}-group`)}` : ""}${cls}" data-section-id="${escapeHtml(instance.id)}" data-section-type="${escapeHtml(instance.type)}">${html}</${tag}>`, errors }
  }

  /*
    ROUND AH: A STORELIB SECTION INSIDE AN IMPORTED THEME. An imported theme's
    sections are Liquid, kept in the compatible profile (`<template
    compat="shopify">`). A section the builder's AI writes, or one added from
    Storelib's own library, is a native .storelib file: `<template>`,
    `<style>`, `<schema>`. Read as Liquid, its template stayed inert inside a
    <template> element, its styles leaked onto the page and its schema printed
    as text: the "pieces of code" a creator saw instead of their new section.
    Such a file is compiled by the same compiler the writer checks it with and
    drawn by Storelib's own renderer, wrapped like any of the theme's sections.
    Its theme tokens are scoped to it and made to blend in: the theme's own
    font and text colour, no background of its own unless it sets one. A
    section's script needs Storelib's sandbox host, which an imported theme's
    page does not run, so it is left out; the writer keeps motion in CSS for
    these themes (lib/website-builder/agent/write-section.ts).
  */
  private nativeCache = new Map<string, CompiledSection | null>()
  private nativeSection(path: string): CompiledSection | null {
    if (this.nativeCache.has(path)) return this.nativeCache.get(path) ?? null
    const src = this.files[path]
    let out: CompiledSection | null = null
    if (isNativeSectionSource(src)) {
      const compiled = compileSection(src, { file: path })
      if (compiled.ok) out = compiled.value
    }
    this.nativeCache.set(path, out)
    return out
  }

  private nativeThemeMemo: Record<string, unknown> | null = null
  /** The theme's schemes for Storelib's sections drawn in it, read once per theme object (nativeThemeFromShopifySchemes). */
  private nativeTheme(): Record<string, unknown> {
    if (this.nativeThemeMemo) return this.nativeThemeMemo
    const schemeSetting = this.settingsSchema.flatMap((g) => (Array.isArray(g.settings) ? (g.settings as O[]) : [])).find((s) => s.type === "color_scheme_group") as { id?: string } | undefined
    this.nativeThemeMemo = nativeThemeFromShopifySchemes(schemeSetting?.id ? this.settingsValues[schemeSetting.id] : undefined)
    return this.nativeThemeMemo
  }

  private renderNative(ctx: Ctx, compiled: CompiledSection, instance: CompatSectionInstance, group?: string): RenderedSection {
    ;(ctx.registers.drawnIds as Set<string> | undefined)?.add(instance.id)
    const res = ctx.registers.res as Resources
    const page = ctx.registers.page as CompatPage | undefined
    const blocks = (instance.blocks ?? []).filter((b) => !b.disabled)
    const data: SectionInstanceData = {
      type: instance.type,
      settings: instance.settings ?? {},
      blocks: Object.fromEntries(blocks.map((b) => [b.id, { type: b.type, settings: b.settings ?? {}, ...(b.hidden ? { hidden: true } : {}) }])),
      block_order: blocks.map((b) => b.id),
    }
    const catalog = (res?.catalog ?? res?.products ?? []) as { id: string; settings: Record<string, unknown> }[]
    try {
      const r = renderNativeSection({
        compiled,
        id: instance.id,
        instance: data,
        /* Round AK: the theme's own colour schemes, so the section's Colour scheme setting draws the scheme it names. */
        theme: this.nativeTheme(),
        page: { template: page?.template ?? "index", path: page?.path ?? "", in_editor: page?.designMode === true },
        products: (res?.products ?? []).map((c) => ({ id: c.id, type: "product", settings: c.settings })),
        data: { catalog },
      })
      const scope = `[data-section-id="${cssIdent(instance.id)}"]`
      const html = `<style>${scope}{${nativeBlendVars()}}${r.css}</style>${r.html}`
      return { html: `<div id="shopify-section-${escapeHtml(instance.id)}" class="shopify-section storelib-native-section${group ? ` shopify-section-group-${escapeHtml(group)}` : ""}" data-section-id="${escapeHtml(instance.id)}" data-section-type="${escapeHtml(instance.type)}">${html}</div>`, errors: [] }
    } catch (e) {
      return { html: "", errors: [(e as Error).message] }
    }
  }

  private readsSizeChart: boolean | null = null
  /** On a product page, the main product section with the product's size chart link beside its size option, or null (./size-chart.ts withSizeGuide). */
  private sizeGuideIn(ctx: Ctx, html: string, featured: O | null = null): string | null {
    const product = featured ?? ctx.globals.product
    if (!product || typeof product !== "object" || (!featured && (ctx.globals.request as O | undefined)?.page_type !== "product")) return null
    if (SIZE_CHART_SHOWN.has(product)) return null
    const chart = sizeChartOf(product)
    if (!chart) return null
    if (this.readsSizeChart === null) this.readsSizeChart = themeReadsSizeChart(Object.values(this.files))
    if (this.readsSizeChart) return null
    const page = (ctx.registers.page ?? {}) as CompatPage
    const words = shopWords(page.i18n?.uiWords)
    /* This product's own section: its id or one of its variants' is in the markup, never only another product's quick add form. */
    const ids = [(product as O).id, ...(Array.isArray((product as O).variants) ? ((product as O).variants as O[]).map((v) => v?.id) : [])].map((v) => (v === undefined || v === null ? "" : String(v))).filter(Boolean)
    if (!ids.some((id) => html.includes(id))) return null
    const names = Array.isArray((product as O).options) ? ((product as O).options as unknown[]).map((n) => toOutput(n)) : []
    const placed = withSizeGuide(html, names, chart, { uid: sizeChartUid(product), label: words.size_guide, closeLabel: words.close })
    if (placed !== null) SIZE_CHART_SHOWN.add(product)
    return placed
  }

  private readsPersonalization: boolean | null = null
  /** On a product page, the main product section with the product's personalization fields inside its product form, or null (./personalization.ts). */
  private personalizationIn(ctx: Ctx, html: string): string | null {
    const product = ctx.globals.product
    if (!product || typeof product !== "object" || (ctx.globals.request as O | undefined)?.page_type !== "product") return null
    if (PERSONALIZATION_SHOWN.has(product)) return null
    const fields = personalizationFieldsOf(product)
    if (!fields.length) return null
    if (this.readsPersonalization === null) this.readsPersonalization = themeReadsPersonalization(Object.values(this.files))
    /* The theme draws the fields itself: only Storelib's script goes with them (personalizationScriptFor). */
    if (this.readsPersonalization) return null
    const id = String((product as O).id ?? "")
    const variantIds = Array.isArray((product as O).variants) ? ((product as O).variants as O[]).map((v) => String(v?.id ?? "")).filter(Boolean) : []
    if (![id, ...variantIds].some((x) => x && html.includes(x))) return null
    const page = (ctx.registers.page ?? {}) as CompatPage
    const placed = withPersonalizationFields(html, personalizationHtml(fields, id, shopWords(page.i18n?.uiWords), { inEditor: page.designMode === true }))
    if (placed !== null) PERSONALIZATION_SHOWN.add(product)
    return placed
  }

  /** The script after a section holding personalization fields that Storelib did not draw itself, once per page. */
  private personalizationScriptFor(ctx: Ctx, html: string): string {
    const page = ctx.registers.page as object | undefined
    if (!page || PERSONALIZATION_SCRIPTED.has(page) || (page as CompatPage).designMode === true) return html
    if (!/data-storelib-personalization[\s>=]/.test(html)) return html
    PERSONALIZATION_SCRIPTED.add(page)
    return /data-storelib-personalization-js/.test(html) ? html : `${html}${PERSONALIZATION_SCRIPT}`
  }

  /** Storelib's Personalization app block (or one kept from a product options app): the fields of the product in scope. */
  private personalizationBlock(ctx: Ctx, b: { id: string; type: string; settings?: unknown }, closest?: O): string {
    const product = (closest?.product as O | undefined) ?? (ctx.lookup("product") as O | undefined)
    if (!product || typeof product !== "object") return ""
    const fields = personalizationFieldsOf(product)
    const page = (ctx.registers.page ?? {}) as CompatPage
    if (!fields.length) return page.designMode === true ? `<div class="shopify-app-block" ${blockAttributes(b.id)}><p style="margin:0;font-size:13px;opacity:.6">Shows the fields set in Products › Personalization</p></div>` : ""
    const own = b.settings && typeof b.settings === "object" ? (b.settings as O) : {}
    PERSONALIZATION_SHOWN.add(product)
    const html = personalizationHtml(fields, String(product.id ?? ""), shopWords(page.i18n?.uiWords), { heading: toOutput(own.heading).trim() || undefined, inEditor: page.designMode === true })
    return `<div class="shopify-app-block" ${blockAttributes(b.id)}>${html}</div>`
  }

  /** `{{ product | storelib_personalization }}`: the fields for a theme's own code, `heading:` its own words. */
  private personalizationFilter = (input: unknown, _args: unknown[], kw: Record<string, unknown>, ctx: Ctx): string => {
    const product = (input && typeof input === "object" ? input : ctx.lookup("product")) as O | undefined
    if (!product || typeof product !== "object") return ""
    const fields = personalizationFieldsOf(product)
    if (!fields.length) return ""
    const page = (ctx.registers.page ?? {}) as CompatPage
    PERSONALIZATION_SHOWN.add(product)
    return personalizationHtml(fields, String(product.id ?? ""), shopWords(page.i18n?.uiWords), { heading: toOutput(kw.heading).trim() || undefined, inEditor: page.designMode === true })
  }

  /** A size chart app block (Storelib's own, or one kept from a size chart app on Shopify): the chart of the product in scope. */
  private sizeChartBlock(ctx: Ctx, b: { id: string; type: string; settings?: unknown }, closest?: O): string {
    const product = (closest?.product as O | undefined) ?? (ctx.lookup("product") as O | undefined)
    const page = (ctx.registers.page ?? {}) as CompatPage
    const words = shopWords(page.i18n?.uiWords)
    const own = b.type === SIZE_CHART_APP_BLOCK_TYPE && b.settings && typeof b.settings === "object" ? (b.settings as O) : {}
    const first = !!product && typeof product === "object" && !SIZE_CHART_SHOWN.has(product)
    const html = sizeChartBlockHtml(product, own, { sizeGuide: words.size_guide, close: words.close }, { inEditor: page.designMode === true, withCss: first, dialog: first })
    if (html && product && typeof product === "object" && sizeChartOf(product)) SIZE_CHART_SHOWN.add(product)
    return html ? `<div class="shopify-app-block" ${blockAttributes(b.id)}>${html}</div>` : ""
  }

  /** `{{ product | storelib_size_chart }}`: the link and the chart for a theme's own code, `label:` and `style:` its own words and look. */
  private sizeChartFilter = (input: unknown, _args: unknown[], kw: Record<string, unknown>, ctx: Ctx): string => {
    const product = (input && typeof input === "object" ? input : ctx.lookup("product")) as O | undefined
    if (!product || typeof product !== "object") return ""
    const page = (ctx.registers.page ?? {}) as CompatPage
    const words = shopWords(page.i18n?.uiWords)
    const first = !SIZE_CHART_SHOWN.has(product)
    const html = sizeChartBlockHtml(product, { label: toOutput(kw.label), style: toOutput(kw.style), show_icon: kw.icon === undefined ? true : kw.icon !== false }, { sizeGuide: words.size_guide, close: words.close }, { inEditor: false, withCss: first, dialog: first })
    if (html && sizeChartOf(product)) SIZE_CHART_SHOWN.add(product)
    return html
  }

  private readsFaqs: boolean | null = null
  /** On a product page, the product's questions this theme leaves to Storelib to draw: none when its own code reads them. */
  private pageFaqs(ctx: Ctx): Faq[] {
    const product = ctx.globals.product
    if (!product || typeof product !== "object" || (ctx.globals.request as O | undefined)?.page_type !== "product") return []
    return this.productFaqs(product as O)
  }

  /** A product's questions this theme leaves to Storelib to draw: none when its own code reads them. */
  private productFaqs(product: O): Faq[] {
    const faqs = faqsOf(product)
    if (!faqs.length) return []
    if (this.readsFaqs === null) this.readsFaqs = themeReadsFaqs(Object.values(this.files))
    return this.readsFaqs ? [] : faqs
  }

  /**
   * Round 13: the product a section features by its own Product setting (a
   * theme's Featured product), or null: a section with no such setting, one
   * left empty, or the product the page is about already.
   */
  private featuredProduct(ctx: Ctx, instance: CompatSectionInstance): O | null {
    const schema = this.schemaOf("sections", instance.type)
    const settings = (Array.isArray(schema.settings) ? schema.settings : []) as ShopifySetting[]
    const field = settings.find((f) => f && f.type === "product")
    const raw = field ? (instance.settings as O | undefined)?.[String(field.id)] : undefined
    if (typeof raw !== "string" || !raw) return null
    const res = ctx.registers.res as Resources | undefined
    const product = res ? productById(res, raw) : null
    if (!product) return null
    const page = ctx.globals.product as O | null | undefined
    return page && page.id === product.id ? null : product
  }

  private sectionObject(instance: CompatSectionInstance, schema: O, pageRes: Resources, index: number, group: string | undefined, dyn: DynamicResolver): O {
    /* Show demo pictures off hides a page's pictures, not the header's or footer's (a footer logo, a desktop wallpaper): those are the site's frame. */
    const res = group && pageRes.hideThemePictures ? { ...pageRes, hideThemePictures: false } : pageRes
    const settingsSchema = (Array.isArray(schema.settings) ? schema.settings : []) as ShopifySetting[]
    const localBlocks = (Array.isArray(schema.blocks) ? schema.blocks : []) as O[]
    const blocks = (instance.blocks ?? []).filter((b) => !b.disabled && !b.hidden).map((b) => this.blockObject(b, localBlocks, res, dyn))
    return {
      [OUTPUT]: instance.id,
      id: instance.id,
      type: instance.type,
      settings: typedSettings(settingsSchema, instance.settings, res, dyn),
      blocks,
      block_order: blocks.map((b) => b.id),
      /* Nil when drawn alone for the Section Rendering API (index -1), as on Shopify: Horizon's header fills its mega menu only then. */
      index: index < 0 ? null : index + 1,
      index0: index < 0 ? null : index,
      /* Shopify's own words: header, footer, aside, custom.<name>, or template. */
      location: !group ? "template" : this.opts.chromeGroups?.[group] ?? (/^(header|footer|aside)(-group)?$/.test(group) ? group.replace(/-group$/, "") : `custom.${group.replace(/-group$/, "")}`),
      __instance: instance,
    }
  }

  private blockObject(b: CompatBlockInstance, localDefs: O[], res: Resources, dyn: DynamicResolver): O {
    const local = localDefs.find((d) => d.type === b.type && Array.isArray(d.settings))
    const schema = local ?? this.schemaOf("blocks", b.type)
    const settingsSchema = (Array.isArray(schema.settings) ? schema.settings : []) as ShopifySetting[]
    const children = (b.blocks ?? []).filter((c) => !c.disabled && !c.hidden)
    /* An app block reads as Shopify gives it to a theme: `block.type` is "@app" (Dawn's `when '@app'` then renders it), its own type kept beside it. */
    const app = /^shopify:\/\/apps\//.test(b.type)
    return {
      [OUTPUT]: b.id,
      id: b.id,
      type: app ? "@app" : b.type,
      ...(app ? { app_type: b.type } : {}),
      settings: typedSettings(settingsSchema, b.settings, res, dyn),
      shopify_attributes: blockAttributes(b.id),
      blocks: children.map((c) => this.blockObject(c, [], res, dyn)),
      __instance: b,
      __local: !!local,
    }
  }

  /**
   * A reviews app's block, drawn as Storelib Reviews in its place
   * (./storelib-reviews.ts): Storelib Reviews' own Star rating and Reviews
   * (./review-app-blocks.ts) with their settings, or a block a theme kept
   * from another app on Shopify, whose settings are that app's and mean
   * nothing here, drawn as what it was: its stars or its reviews.
   *
   * The stars are the product's in scope, as a theme's own rating block
   * reads them: the block's `closest.product` (Horizon), else the `product`
   * the section is drawing (Dawn's main and featured product, a card), its
   * review metafields (./objects.ts), which a product page fills from the
   * page's own reviews. With no product, the shop's.
   */
  private reviewsBlock(ctx: Ctx, b: { id: string; type: string; settings?: unknown }, closest?: O): string {
    const ours = b.type === REVIEW_STARS_BLOCK || b.type === REVIEWS_LIST_BLOCK
    const settings = ours && b.settings && typeof b.settings === "object" ? (b.settings as O) : {}
    const reviews = ctx.lookup("storelib_reviews") as O | null | undefined
    const page = (ctx.registers.page ?? {}) as CompatPage
    try {
      if (reviewAppBlockKind(b.type) === "stars") {
        /* A page that read no reviews (a collection, the search) still has its cards' stars, which are there only while the app is on. */
        if (reviews && reviews.enabled !== true) return ""
        const product = (closest?.product as O | undefined) ?? (ctx.lookup("product") as O | undefined)
        const pageProduct = ctx.globals.product as O | null | undefined
        let rating = product && typeof product === "object" ? ratingOfProduct(product) : null
        /* Round BC: a product that is not the page's own (a featured product, a card) carries stars only while "Stars on product cards" is on; the block was placed for its stars, so it reads them from the shop's reviews either way. */
        if (!rating && product && typeof product === "object" && reviews && reviews.sample !== true) {
          const own = (reviews.ratings as Record<string, { count?: unknown; average?: unknown }> | undefined)?.[String(product.id ?? "")]
          if (own && Number(own.count) > 0 && Number(own.average) > 0) rating = { average: Number(own.average), count: Number(own.count), color: "" }
        }
        let href: string | null = null
        if (product && typeof product === "object") {
          href = pageProduct && product.id === pageProduct.id ? "#reviews" : `${toOutput(product.url) || ""}#reviews`
        } else if (reviews) {
          const shop = reviews.sample === true ? null : ((reviews.all as O | undefined)?.summary as O | undefined)
          rating = shop && Number(shop.count) > 0 ? { average: Number(shop.average), count: Number(shop.count), color: "" } : null
          href = typeof reviews.page_url === "string" ? reviews.page_url : null
        }
        const html = reviewStarsHtml({ average: rating?.average ?? 0, count: rating?.count ?? 0, settings, starColor: String(reviews?.star_color ?? "") || rating?.color || "", words: shopWords(page.i18n?.uiWords), href, inEditor: page.designMode === true })
        return html ? `<div class="shopify-app-block" ${blockAttributes(b.id)}>${html}</div>` : ""
      }
      return `<div class="shopify-app-block" ${blockAttributes(b.id)}>${renderString(REVIEWS_WIDGET_LIQUID, ctx.child({ rv: reviewsBlockSettings(settings) }))}</div>`
    } catch (e) {
      this.warnings.push(`Storelib Reviews: ${(e as Error).message}`)
      return ""
    }
  }

  /**
   * Storelib's Stock status and Estimated delivery (./product-app-blocks.ts),
   * about the product in scope as Star rating reads it: the block's
   * `closest.product`, else the `product` the section draws. Its options'
   * stock is what the theme itself is told (./objects.ts stockOf), so the
   * block and the theme's own inventory line never disagree.
   */
  private productAppBlock(ctx: Ctx, b: { id: string; type: string; settings?: unknown }, closest?: O): string {
    const settings = b.settings && typeof b.settings === "object" ? (b.settings as O) : {}
    const page = (ctx.registers.page ?? {}) as CompatPage
    const product = (closest?.product as O | undefined) ?? (ctx.lookup("product") as O | undefined)
    const words = shopWords(page.i18n?.uiWords) as unknown as Record<string, string>
    const inEditor = page.designMode === true
    try {
      let html = ""
      const real = product && typeof product === "object" ? product : null
      if (b.type === STOCK_STATUS_BLOCK) {
        const variants = real && Array.isArray(real.variants) ? (real.variants as O[]) : []
        const selected = real ? (real.selected_or_first_available_variant as O | null | undefined) : null
        html = stockStatusHtml({
          variants: variants.map((v) => ({ id: String(v.id ?? ""), available: v.available !== false, management: typeof v.inventory_management === "string" ? v.inventory_management : null, quantity: Number(v.inventory_quantity) || 0, policy: String(v.inventory_policy ?? "deny") })),
          selectedId: selected ? String(selected.id ?? "") : null,
          settings,
          words,
          inEditor,
          blockId: b.id,
        })
      } else if (b.type === ESTIMATED_DELIVERY_BLOCK) {
        const days = real ? (real.__delivery as { minDays?: number | null; maxDays?: number | null } | undefined) : undefined
        const ships = !!real && (String(real.kind ?? "") === "physical" || (Array.isArray(real.variants) && (real.variants as O[]).some((v) => v.requires_shipping === true)))
        html = estimatedDeliveryHtml({ ships: real ? ships : inEditor, days: days ? { minDays: days.minDays ?? null, maxDays: days.maxDays ?? null } : null, settings, words, locale: page.i18n?.locale ?? "en", inEditor })
      } else if (b.type === OFFERS_APP_BLOCK) {
        /* The figures the server worked out for this product (./offers-app-block.ts), at the option the page opens on. */
        const selected = real ? (real.selected_or_first_available_variant as O | null | undefined) : null
        html = offersBlockHtml({ shown: real ? ((real.__offers_shown as OffersShown | undefined) ?? null) : null, selectedId: selected ? String(selected.id ?? "") : real ? String(real.id ?? "") : null, settings, words, inEditor })
      }
      return html ? `<div class="shopify-app-block" ${blockAttributes(b.id)}>${html}</div>` : ""
    } catch (e) {
      this.warnings.push(`Storelib block: ${(e as Error).message}`)
      return ""
    }
  }

  /** `{% content_for 'blocks' %}` and `{% content_for 'block', type:, id: %}`: theme blocks, in order, each drawn by its own file. */
  private contentFor(ctx: Ctx, what: string, args: O): string {
    if (what !== "blocks" && what !== "block") return ""
    const owner = (ctx.registers.block as O | undefined) ?? (ctx.registers.section as O | undefined)
    if (!owner) return ""
    const instance = owner.__instance as CompatSectionInstance | CompatBlockInstance
    const children = (instance.blocks ?? []).filter((c) => !c.disabled && !c.hidden)
    const res = ctx.registers.res as Resources
    /* What a block's caller hands it: `closest.product: product` and the rest. */
    const closest = { ...((ctx.registers.closest as O | undefined) ?? {}) }
    const extra: O = {}
    for (const [k, v] of Object.entries(args)) {
      if (k.startsWith("closest.")) closest[k.slice(8)] = v
      else if (k !== "type" && k !== "id") extra[k] = v
    }
    const draw = (b: CompatBlockInstance) => {
      const path = this.fileFor("blocks", b.type)
      const tree = path ? this.tree(path) : null
      if (!tree) return isReviewsAppBlock(b.type) ? this.reviewsBlock(ctx, b, closest) : isStorelibProductAppBlock(b.type) ? this.productAppBlock(ctx, b, closest) : isSizeChartAppBlock(b.type) ? this.sizeChartBlock(ctx, b, closest) : isPersonalizationAppBlock(b.type) ? this.personalizationBlock(ctx, b, closest) : isFormAppBlock(b.type) ? formAppBlock(ctx, b) : ""
      let holder: Ctx | null = null
      const block = this.blockObject(b, [], res, resolverFor(() => holder))
      const c = ctx.child({ block, closest, ...extra })
      holder = c
      c.registers.block = block
      c.registers.closest = closest
      return renderTree(tree, c)
    }
    if (what === "blocks") return children.filter((b) => !b.static).map(draw).join("")
    const type = toOutput(args.type)
    const id = toOutput(args.id)
    if ((instance.blocks ?? []).some((c) => c.id === id && (c.hidden || c.disabled))) return ""
    const found = children.find((b) => b.id === id) ?? { id, type, settings: {}, static: true }
    return draw(found)
  }

  /**
   * ===========================================================================
   *  ONE BLOCK, DRAWN ALONE: THE BLOCK LIBRARY'S PREVIEW
   * ===========================================================================
   * Add block showed each block by drawing the whole section it goes in (a
   * main product section, gallery and all) and cropping to the block. Now
   * the block is drawn from its own markup, with its sample settings and the
   * page's product (the shop's first on a page that has none), inside a
   * minimal section wrapper so the theme's CSS still applies:
   *
   *   a theme block           blocks/<type>.storelib, as {% content_for %}
   *                           draws it
   *   a Storelib app block    drawn in place as on the page (stars,
   *                           reviews, stock, delivery, size chart)
   *   a section's own block   its `{% when '<type>' %}` branch of the
   *                           section's `case block.type`, drawn with that
   *                           block as `block`
   *
   * Null when the block has no markup of its own to draw (the section draws
   * it inline in a way that cannot be found, or it draws nothing): the
   * library then shows the block's icon.
   */
  renderBlockAlone(ctx: Ctx, sectionType: string, block: CompatBlockInstance): string | null {
    const res = ctx.registers.res as Resources | undefined
    if (!res) return null
    const schema = this.schemaOf("sections", sectionType)
    const instance: CompatSectionInstance = { id: "storelib-block-preview", type: sectionType, settings: {}, blocks: [block] }
    let holder: Ctx | null = null
    const section = this.sectionObject(instance, schema, res, 0, undefined, resolverFor(() => holder))
    const product = (ctx.globals.product as O | null | undefined) ?? (res.products[0] ? productObject(res.products[0]) : null)
    const closest: O = product ? { product } : {}
    for (const k of ["collection", "article", "blog", "page"]) if (ctx.globals[k]) closest[k] = ctx.globals[k]
    const child = ctx.child({ section, closest, ...(product && !ctx.globals.product ? { product } : {}) })
    holder = child
    child.registers.section = section
    child.registers.sectionInstance = instance
    child.registers.closest = closest
    let html = ""
    try {
      const path = this.fileFor("blocks", block.type)
      const tree = path ? this.tree(path) : null
      if (tree) {
        let inner: Ctx | null = null
        const obj = this.blockObject(block, [], res, resolverFor(() => inner))
        const c = child.child({ block: obj, closest })
        inner = c
        c.registers.block = obj
        c.registers.closest = closest
        html = renderTree(tree, c)
      } else if (isReviewsAppBlock(block.type)) html = this.reviewsBlock(child, block, closest)
      else if (isStorelibProductAppBlock(block.type)) html = this.productAppBlock(child, block, closest)
      else if (isSizeChartAppBlock(block.type)) html = this.sizeChartBlock(child, block, closest)
      else if (isFormAppBlock(block.type)) html = formAppBlock(child, block)
      else {
        const sectionPath = this.fileFor("sections", sectionType)
        const sectionTree = sectionPath ? this.tree(sectionPath) : null
        const branch = sectionTree ? blockBranch(sectionTree.nodes, block.type) : null
        if (!branch) return null
        const obj = (section.blocks as O[])[0]
        if (!obj) return null
        const c = child.child({ block: obj, forloop: { index: 1, index0: 0, first: true, last: true, length: 1 } })
        c.registers.block = obj
        html = renderTree(branch, c)
      }
    } catch {
      return null
    }
    if (!html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<!--[\s\S]*?-->/gi, "").replace(/<(?!img|svg|video|iframe|input|button|select|textarea|picture)[^>]*>/gi, "").trim()) return null
    const cls = typeof schema.class === "string" ? ` ${escapeHtml(schema.class)}` : ""
    return this.finish(`<div id="shopify-section-storelib-block-preview" class="shopify-section${cls}" data-section-type="${escapeHtml(sectionType)}" data-storelib-block-alone><div class="storelib-block-alone">${html}</div></div>`)
  }

  /**
   * `{% block 'header', tag: 'div' %}…{% endblock %}`: Shopify's newest
   * themes (Skeleton) place their header, footer and each page's parts this
   * way, in the layout and the templates, with no section around them. The
   * block is drawn by blocks/<name>, from its schema's defaults or the
   * values settings_data.json keeps for it by name, with the tag's own
   * arguments as variables and what stood between the tags as `content`.
   * A name the theme has no file for draws only that content.
   */
  private placedBlock(ctx: Ctx, name: string, args: O, content: string): string {
    const path = this.fileFor("blocks", name)
    const tree = path ? this.tree(path) : null
    if (!tree) return content
    const res = ctx.registers.res as Resources
    const stored = (this.settingsValues.blocks as Record<string, O> | undefined)?.[name]
    const instance: CompatBlockInstance = { id: name, type: name, settings: (stored?.settings as O | undefined) ?? {}, blocks: [] }
    let holder: Ctx | null = null
    const block = this.blockObject(instance, [], res, resolverFor(() => holder))
    const c = ctx.child({ ...args, block, content })
    holder = c
    c.registers.block = block
    try {
      return renderTree(tree, c)
    } catch (e) {
      this.warnings.push(`blocks/${name}: ${(e as Error).message}`)
      return content
    }
  }

  /**
   * STORELIB'S OWN TEXT SECTION ON AN IMPORTED THEME'S PAGE. The refund,
   * privacy, terms and shipping pages every site is given hold their words
   * in a `rich_text` section, which an imported theme does not have, so the
   * page drew as nothing between the header and the footer. It is drawn as
   * the theme draws a page: the main section of templates/page.json (or the
   * theme's page section), with `page.title` and `page.content` the
   * section's heading and words, under the section's own id so it is
   * selected in the builder as itself.
   */
  private renderAsThemePage(ctx: Ctx, instance: CompatSectionInstance, index: number): RenderedSection | null {
    const settings = (instance.settings ?? {}) as O
    const body = typeof settings.body === "string" ? settings.body : ""
    const title = typeof settings.heading === "string" ? settings.heading : ""
    const fromTemplate = groupSections(this.files["templates/page.json"]).find((s) => !s.disabled && this.fileFor("sections", this.typeOf(s.type)))
    const fallback = ["main-page", "page-default", "page"].find((t) => this.fileFor("sections", t))
    const main: CompatSectionInstance | null = fromTemplate ? { ...fromTemplate, type: this.typeOf(fromTemplate.type) } : fallback ? { id: "main", type: fallback, settings: {} } : null
    if (!main) return null
    const handle = String((ctx.registers.page as CompatPage | undefined)?.path ?? "").replace(/^\/+/, "") || "page"
    const page = { [OUTPUT]: title, title, content: body, handle, id: handle, url: `/${handle}`, template_suffix: null, metafields: {} }
    const drawn = this.renderSectionRaw(ctx.child({ page }), { ...main, id: instance.id }, index)
    return drawn.html ? drawn : null
  }

  /** `{% section 'x' %}` in a layout: a section with no instance on a page, drawn from its defaults. */
  private renderStaticSection(ctx: Ctx, name: string): string {
    /* The page's own copy first: an older theme's header, imported into the Header group under its name so it can be edited. */
    const groups = (ctx.registers.page as CompatPage | undefined)?.groups
    const placed = [...(groups?.header ?? []), ...(groups?.footer ?? []), ...(groups?.overlay ?? [])].find((s) => s.id === name)
    if (placed) return placed.hidden || placed.disabled ? "" : this.renderSectionRaw(ctx, { ...placed, type: this.typeOf(placed.type) }).html
    /* settings_data.json keeps a static section's values under `sections`, by its name. */
    const stored = (this.settingsValues.sections as Record<string, O> | undefined)?.[name]
    const instance = stored && typeof stored === "object" ? instanceFromJson(name, stored) : { id: name, type: name, settings: {} }
    return this.renderSectionRaw(ctx, { ...instance, type: this.typeOf(instance.type) }).html
  }

  /** `{% sections 'header-group' %}`: the group's sections, from the page's own copy when it has one. */
  private renderGroup(ctx: Ctx, group: string): string {
    const page = ctx.registers.page as CompatPage
    const key = this.opts.chromeGroups?.[group] ?? group.replace(/-group$/, "")
    /* Another group the page holds (an overlay, an aside): its sections are the Overlay group's that name it. */
    /* A group is the page's when the import said so (slots) or when the page holds its sections (an install whose Overlay group was filled in later). */
    const isSlot = this.opts.slots?.includes(group) || (page.groups?.overlay ?? []).some((s) => s.slot === group)
    const listed = key === "header" || key === "footer" ? page.groups?.[key] : isSlot ? (page.groups?.overlay ?? []).filter((s) => s.slot === group) : undefined
    /*
      A HEADER OR FOOTER GROUP THE PAGE HOLDS NOTHING OF is the theme's own
      group file, not an empty group. The builder never deletes the header or
      the footer (it hides them: lib/website-builder/pinned-sections.ts), so a
      page row with no footer section is a row stored without its chrome (a
      home page saved before the groups were, a draft, a row a migration
      touched), and every page of the site lost its footer with it.
    */
    const own = (key === "header" || key === "footer") && listed && listed.length === 0 && this.files[`sections/${group}.json`] !== undefined ? undefined : listed
    const list: CompatSectionInstance[] = own ?? groupSections(this.files[`sections/${group}.json`]).map((s) => ({ ...s, type: this.typeOf(s.type) }))
    return list.filter((s) => !s.disabled && !s.hidden).map((s, i) => this.renderSectionRaw(ctx, s, i, group).html).join("")
  }

  // ── The layout ──

  /*
    THE LAYOUT A JSON TEMPLATE NAMES. templates/password.json says
    `"layout": "password"` (Dawn, Horizon): the password page is drawn in
    layout/password.liquid, with no header or footer of the shop, as on
    Shopify, not in theme.liquid. `"layout": false` is no layout at all.
    Undefined when the template names none, or the theme has no such file.
  */
  private templateLayouts = new Map<string, string | undefined>()
  templateLayout(template: string, suffix?: string): string | undefined {
    const name = suffix ? `${template}.${suffix}` : template
    if (this.templateLayouts.has(name)) return this.templateLayouts.get(name)
    const json = parseJsonLoose(this.files[`templates/${name}.json`]) as O | null
    const raw = json && typeof json === "object" ? json.layout : undefined
    const out = raw === false ? "none" : typeof raw === "string" && raw && raw !== "theme" && this.fileFor("layout", raw) ? raw : undefined
    this.templateLayouts.set(name, out)
    return out
  }

  /** The whole document of a page: the layout, with the page's sections where it says. */
  renderDocument(ctx: Ctx, content: string, head: { extraHead?: string; extraBodyEnd?: string; layout?: string } = {}): string {
    /* `{% layout 'alternate' %}` in a template: that layout when the theme has it, the theme's own otherwise. */
    const path = (head.layout && head.layout !== "theme" ? this.fileFor("layout", head.layout) : null) ?? this.fileFor("layout", "theme")
    const tree = path ? this.tree(path) : null
    if (!tree) return `<!doctype html><html><head><meta charset="utf-8">${MISSING_IMAGE_HEAD}${BUSY_BUTTON_FIX}${COVER_TRIM_HEAD}${SHOP_CALM_HEAD}${SHOP_ROWS_HEAD}${THEME_MOTION_FIX_HEAD}${THEME_STABILITY_FIX_HEAD}${head.extraHead ?? ""}</head><body>${content}${head.extraBodyEnd ?? ""}</body></html>`
    ctx.globals.content_for_layout = content
    const drawnIds = new Set<string>()
    ctx.registers.drawnIds = drawnIds
    let drawn: string
    try {
      drawn = renderTree(tree, ctx)
    } catch (e) {
      /* Past the page's budget: the page's own content still shows, never a server error. */
      this.diagnostics.add(`The layout could not be drawn: ${(e as Error).message}`)
      drawn = `<!doctype html><html><head><meta charset="utf-8"></head><body>${content}</body></html>`
    }
    /*
      THE OVERLAY GROUP'S OTHER SECTIONS. A section added to the Overlay
      group in the builder (a phone tab bar, a popup, a back to top button)
      names no group file of the theme's, so no {% sections %} in the layout
      draws it. Every one the layout did not draw goes at the end of the
      body, where a fixed bar or a popup sits anyway.
    */
    const overlay = ((ctx.registers.page as CompatPage | undefined)?.groups?.overlay ?? []).filter((s) => !s.hidden && !s.disabled && !drawnIds.has(s.id))
    if (overlay.length) {
      const rest = overlay.map((s, i) => this.renderSectionRaw(ctx, { ...s, type: this.typeOf(s.type) }, i, s.slot || "overlay-group").html).join("")
      drawn = /<\/body>/i.test(drawn) ? drawn.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${rest}</body>`) : `${drawn}${rest}`
    }
    let html = this.finish(drawn)
    /*
      NO BLUE RING ON A BOX THE PAGE FOCUSED ITSELF. A theme's popup, drawer
      or modal moves focus to its own container (tabindex="-1") as it opens,
      and a section link focuses the section it lands on. Before the visitor
      has clicked anything the browser counts that as keyboard focus and
      draws its blue ring round the whole box until the next click. A box
      nobody can tab to has no use for it; links, buttons and fields keep
      their own rings untouched.
    */
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${FOCUS_RING_FIX}</head>`) : `${FOCUS_RING_FIX}${html}`
    /* Add to cart while it works shows the theme's spinner and never its icon beside it (./busy-buttons.ts, round 11). */
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${BUSY_BUTTON_FIX}</head>`) : `${BUSY_BUTTON_FIX}${html}`
    /*
      A PICTURE THAT IS NOT THERE IS A GREY BOX WITH A CAMERA (round 39,
      lib/media/missing-image.ts): a product photo since deleted, a cart
      drawer's thumbnail with no address. In the head, so it is listening
      before the body's first picture can fail; live and on the canvas alike.
    */
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${MISSING_IMAGE_HEAD}</head>`) : `${MISSING_IMAGE_HEAD}${html}`
    /* A product's padded 16:9 copy shows its picture without the grey bars, as on Storelib's own pages (lib/images/cover-trim, round AL). */
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${COVER_TRIM_HEAD}</head>`) : `${COVER_TRIM_HEAD}${html}`
    /* Cards a sensible size, a product picture that fits the window, nothing that moves under the pointer, a logo in its own shape (./shop-calm.ts, round 66). */
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${SHOP_CALM_HEAD}${SHOP_ROWS_HEAD}</head>`) : `${SHOP_CALM_HEAD}${SHOP_ROWS_HEAD}${html}`
    /* Round 67's theme fixes for the theme files a store already has: the header menu never held unseen, the verified badge's check stands out, a popup fades to its own opacity (./theme-motion-fix.ts). */
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${THEME_MOTION_FIX_HEAD}</head>`) : `${THEME_MOTION_FIX_HEAD}${html}`
    /* Round 70's: a product gallery drawn again lets go of its old sliders (./theme-stability-fix.ts). */
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${THEME_STABILITY_FIX_HEAD}</head>`) : `${THEME_STABILITY_FIX_HEAD}${html}`
    /* Round 74's: the first section laid out at its height as the page arrives, and a header link with a list opens it when pressed (./navigation-fix.ts). */
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${NAVIGATION_FIX_HEAD}</head>`) : `${NAVIGATION_FIX_HEAD}${html}`
    /* Round 75's: a collection's filter row, and any section's own layers, stay under the header's dropdowns (./collection-fix.ts). */
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${COLLECTION_FIX_HEAD}</head>`) : `${COLLECTION_FIX_HEAD}${html}`
    /* Round 75's: a section's setting that drew it past the window's sides, on the theme files a store already has (./theme-blocks-fix.ts). */
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${THEME_BLOCKS_FIX_HEAD}</head>`) : `${THEME_BLOCKS_FIX_HEAD}${html}`
    /* A Redline garment turns back as smoothly as it turns, on the rail files a store already has (./rail-turn-fix.ts, round 70). */
    html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${RAIL_TURN_FIX_HEAD}</head>`) : `${RAIL_TURN_FIX_HEAD}${html}`
    /* The header at its normal height with the logo fitted in it, never moved sideways, on the header files a store already has (./header-logo-fix.ts, rounds 71 and 72). */
    html = withHeaderLogoFix(html)
    /* Round 75's: Materia's one-live-copy stylesheet script, as whichever round the store installed it, put back as one that never leaves a section drawn again without its stylesheet (./sheet-copies.ts). */
    html = withSheetCopiesFix(html)
    /* A filled button's label reads on its fill: a template's old orange with a dark label becomes its new pair, a label under 4.5:1 is fixed (./button-label.ts, round 68). */
    html = fixButtonLabels(html)
    if (ctx.registers.slWishlistOff) html = html.replace(/<html\b/i, '<html data-sl-wishlist="off"')
    /* A layout without a </head> (or without a </body>) still gets what goes there: at the top of the body, at the end of the page. */
    if (head.extraHead) html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${head.extraHead}</head>`) : /<body\b[^>]*>/i.test(html) ? html.replace(/<body\b[^>]*>/i, (m) => `${m}${head.extraHead}`) : `${head.extraHead}${html}`
    if (head.extraBodyEnd) html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${head.extraBodyEnd}</body>`) : `${html}${head.extraBodyEnd}`
    return html
  }

  /**
   * The layout, for the builder's canvas, which draws the sections itself:
   * what the head holds (its styles, the font links, the variables written
   * from the theme's settings), the attributes of <html> and <body>, and the
   * elements the header group, the page and the footer group sit inside.
   */
  layoutShell(ctx: Ctx): LayoutShell {
    const MARK = (n: string) => `\u0000SL:${n}\u0000`
    const path = this.fileFor("layout", "theme")
    const tree = path ? this.tree(path) : null
    if (!tree) return { headStyles: [], headLinks: [], htmlAttrs: "", bodyAttrs: "", wrappers: { header: [], content: [], footer: [] } }
    const c = ctx.child({ content_for_layout: MARK("content") })
    const env = { ...c.env, sections: (_x: Ctx, group: string) => MARK(group.replace(/-group$/, "")) }
    const cc = new Ctx(c.globals, env, { registers: c.registers, steps: c.steps, out: c.out })
    let html = ""
    try { html = renderTree(tree, cc) } catch (e) { this.warnings.push(`layout: ${(e as Error).message}`) }
    const head = html.match(/<head[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? ""
    const headStyles = [...head.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1])
    const headLinks = [...head.matchAll(/<link\b[^>]*rel=["']?stylesheet["']?[^>]*>/gi)].map((m) => m[0].match(/href=["']([^"']+)["']/i)?.[1] ?? "").filter(Boolean)
    const htmlAttrs = html.match(/<html\b([^>]*)>/i)?.[1] ?? ""
    const bodyAttrs = html.match(/<body\b([^>]*)>/i)?.[1] ?? ""
    const body = html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? ""
    return { headStyles, headLinks, htmlAttrs, bodyAttrs, wrappers: { header: ancestorsOf(body, MARK("header")), content: ancestorsOf(body, MARK("content")), footer: ancestorsOf(body, MARK("footer")) } }
  }

  /**
   * The layout drawn without its sections and without the page's content:
   * what it prints of its own (its <style> blocks of variables and colour
   * schemes among it), as renderDocument draws it, before finish(). The
   * builder's canvas writes these styles while a theme setting moves under a
   * finger (compat-canvas.tsx, A THEME VALUE THAT ONLY CSS READS); null when
   * the layout cannot be read.
   */
  layoutAlone(ctx: Ctx, layout?: string, slot = ""): string | null {
    const path = (layout && layout !== "theme" ? this.fileFor("layout", layout) : null) ?? this.fileFor("layout", "theme")
    const tree = path ? this.tree(path) : null
    if (!tree) return null
    /* `slot`: what stands where the page's content and each section group would be (./personal-fill.ts SLOT_MARK); nothing by default. */
    const c = ctx.child({ content_for_layout: slot })
    const env = { ...c.env, sections: () => slot, section: () => slot }
    const cc = new Ctx(c.globals, env, { registers: c.registers, steps: c.steps, out: c.out })
    cc.registers.drawnIds = new Set<string>()
    try {
      return this.finish(renderTree(tree, cc))
    } catch {
      return null
    }
  }

  /** The font stylesheets the theme's font settings need. */
  fontStylesheets(ctx: Ctx): string[] {
    const fonts = Object.values((ctx.globals.settings ?? {}) as O).filter((v) => v && typeof v === "object" && typeof (v as O).family === "string" && "fallback_families" in (v as O)) as O[]
    return fontLinks(fonts)
  }
}

/** Dynamic sources read in a context that exists by the time a value is read. */
/** The body of a section's `{% when '<type>' %}` inside a `case block.type`, at any depth, or null. */
function blockBranch(nodes: readonly Node[], type: string): Node[] | null {
  for (const n of nodes) {
    if (n.k === "case") {
      const s = n.subject
      const isBlockType = s.t === "path" && s.root === "block" && s.segs.length === 1 && s.segs[0].k === "name" && s.segs[0].v === "type"
      if (isBlockType) {
        const hit = n.whens.find((w) => w.values.some((v) => v.t === "lit" && v.v === type))
        if (hit) return hit.body
      }
    }
    const kids: Node[][] = []
    if (n.k === "if") kids.push(...n.branches.map((b) => b.body), ...(n.else ? [n.else] : []))
    else if (n.k === "case") kids.push(...n.whens.map((w) => w.body), ...(n.else ? [n.else] : []))
    else if (n.k === "for" || n.k === "tablerow" || n.k === "capture" || n.k === "ifchanged" || n.k === "form" || n.k === "paginate" || n.k === "style" || n.k === "block" || n.k === "partial") kids.push(n.body)
    if (n.k === "for" && n.else) kids.push(n.else)
    for (const k of kids) {
      const found = blockBranch(k, type)
      if (found) return found
    }
  }
  return null
}

function resolverFor(get: () => Ctx | null): DynamicResolver {
  return {
    value: (expr) => {
      const c = get()
      if (!c) return null
      try { return evaluate(parseOutput(expr, 0), c) } catch { return null }
    },
    text: (src) => {
      const c = get()
      if (!c) return src
      try { return renderString(src, c) } catch { return src }
    },
  }
}

/** Whether a script parses. Only a syntax error says no: where eval is not allowed (a page's policy), every script is taken as it is. */
function readsAsScript(code: string): boolean {
  try {
    new Function(code)
    return true
  } catch (e) {
    return !(e instanceof SyntaxError)
  }
}

export interface LayoutShell {
  /** The text of each <style> in the head, in order: the theme's variables, its colour schemes. */
  headStyles: string[]
  /** The stylesheets the head links to. */
  headLinks: string[]
  htmlAttrs: string
  bodyAttrs: string
  /** The open elements each part sits inside, outermost first: `<main id="MainContent" …>`. */
  wrappers: { header: { tag: string; attrs: string }[]; content: { tag: string; attrs: string }[]; footer: { tag: string; attrs: string }[] }
}

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"])

/** The elements still open where `mark` sits in `html`, outermost first. */
function ancestorsOf(html: string, mark: string): { tag: string; attrs: string }[] {
  const at = html.indexOf(mark)
  if (at < 0) return []
  const stack: { tag: string; attrs: string }[] = []
  const re = /<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1>|<\/?([a-zA-Z][\w-]*)([^>]*)>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) && m.index < at) {
    if (!m[2]) continue
    const tag = m[2].toLowerCase()
    if (m[0].startsWith("</")) {
      const i = stack.map((s) => s.tag).lastIndexOf(tag)
      if (i >= 0) stack.length = i
    } else if (!VOID.has(tag) && !m[0].endsWith("/>")) {
      stack.push({ tag, attrs: m[3] })
    }
  }
  return stack
}

/** A group file's sections, in order. */
export function groupSections(json: string | undefined): CompatSectionInstance[] {
  const g = parseJsonLoose(json) as { sections?: Record<string, O>; order?: string[] } | null
  if (!g?.sections) return []
  const order = Array.isArray(g.order) ? g.order : Object.keys(g.sections)
  return order.filter((id) => g.sections![id]).map((id) => instanceFromJson(id, g.sections![id]))
}

/** Shopify's `articles['news/first-post']`: every post of the blog by its blog and its handle. */
function articlesByAddress(blog: O): O {
  const out: O = {}
  for (const a of (blog.articles as O[] | undefined) ?? []) out[`${String(blog.handle)}/${String(a.handle)}`] = a
  return out
}

/** A blog of no posts, named by its address (/blogs/news is News). */
function emptyBlog(path: string): Record<string, unknown> {
  const handle = path.match(/^\/blogs\/([^/?#]+)/)?.[1] ?? "news"
  const title = handle.replace(/[-_]+/g, " ").replace(/^./, (x) => x.toUpperCase())
  return { [OUTPUT]: title, id: handle, handle, title, url: `/blogs/${handle}`, articles: [], articles_count: 0, tags: [], all_tags: [], comments_enabled: false, moderated: false, metafields: {} }
}

/**
 * `page_title` where the caller named none, as Shopify names it per page:
 * the builder's canvas draws a cart or a product without a title, and a
 * theme's breadcrumb read the shop's name there ("Home > My store").
 */
/*
  WHAT A PAGE TELLS A SEARCH ENGINE when Website settings say nothing, as
  Shopify's page_description: a product's or a collection's own words, else
  the shop's description, else nil, so a theme's
  `{% if page_description %}<meta name="description">` writes no empty tag.
*/
export function defaultPageDescription(page: CompatPage): string | null {
  const plain = (v: unknown) => String(v ?? "").replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<\/?(p|div|br|li|ul|ol|h[1-6]|tr|td|th|table|section|blockquote)\b[^>]*>/gi, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 320)
  const own = page.template === "product" ? plain(page.product?.descriptionHtml || page.product?.settings?.description) : page.template === "collection" ? plain(page.collection?.description) : ""
  return own || page.shop.description || null
}

export function defaultPageTitle(page: CompatPage): string {
  switch (page.template) {
    case "product": return String(page.product?.settings?.title ?? "") || page.shop.name
    case "collection": return page.collection?.title ?? "Products"
    case "page": return page.pageObject?.title ?? page.shop.name
    case "cart": return "Your Shopping Cart"
    case "list-collections": return "Collections"
    case "search": return page.search?.performed ? `Search: ${page.search.results.length} results found for "${page.search.terms}"` : "Search"
    case "404": return "404 Not Found"
    case "blog": return "Blog"
    case "article": return "Article"
    case "customers/account": return "Account"
    default: return page.shop.name
  }
}

/** A section as a Shopify template JSON holds it, as the instance Storelib stores. */
export function instanceFromJson(id: string, s: O): CompatSectionInstance {
  return { id, type: String(s.type ?? ""), settings: (s.settings as O) ?? {}, blocks: blocksFromJson(s.blocks as O | undefined, s.block_order as string[] | undefined), disabled: s.disabled === true }
}

function blocksFromJson(blocks: O | undefined, order: string[] | undefined): CompatBlockInstance[] {
  if (!blocks) return []
  const ids = Array.isArray(order) ? [...order, ...Object.keys(blocks).filter((k) => !order.includes(k))] : Object.keys(blocks)
  return ids.filter((id) => blocks[id]).map((id) => {
    const b = blocks[id] as O
    return { id, type: String(b.type ?? ""), settings: (b.settings as O) ?? {}, blocks: blocksFromJson(b.blocks as O | undefined, b.block_order as string[] | undefined), static: b.static === true, disabled: b.disabled === true }
  })
}

export function parseJsonLoose(text: string | undefined | null): unknown {
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    try {
      return JSON.parse(text.replace(/^﻿/, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, ""))
    } catch {
      return null
    }
  }
}

// ── Forms ────────────────────────────────────────────────────────────────────

let formSeq = 0

/**
 * Shopify's forms, posted to Storelib: a product form adds to the site's own
 * cart (/cart/add), the cart form updates it or goes to checkout (/cart), a
 * contact form and a newsletter form reach the creator's inbox and
 * Subscribers (/contact), a sign in form is the site's account sign in.
 */
/** The sign in forms: on Storelib each is "email me a code" (lib/site-accounts), so each shows why the last try stopped. */
const SIGN_IN_FORMS = new Set(["customer_login", "create_customer", "recover_customer_password", "guest_login"])

/**
 * `form.errors` as Shopify gives it: a list of field names (here only
 * "form", a drop that is a list by `__list__`), with `messages` and
 * `translated_fields` by name, so a theme's
 * `{% for field in form.errors %}`, `form.errors.messages.form` and
 * `form.errors | default_errors` all read one sentence.
 */
function formErrorsObject(message: string): O {
  /* Under "email" too: a newsletter form (Horizon's) prints form.errors.messages.email. */
  return { __list__: ["form"], messages: { form: message, email: message }, translated_fields: { form: "", email: "" } }
}

/**
 * A sign in or sign up form without its password field. Storelib's website
 * accounts have no passwords (an emailed code proves the email), so a
 * password typed into a theme's Create account form would be read by
 * nothing: the field, its label and its now empty wrapper go.
 */
export function withoutPasswordFields(html: string): string {
  const ids: string[] = []
  let out = html.replace(/<input\b[^>]*\btype\s*=\s*["']?password\b["']?[^>]*>/gi, (tag) => {
    const id = tag.match(/\bid\s*=\s*["']?([^"'\s>]+)/i)?.[1]
    if (id) ids.push(id)
    return ""
  })
  for (const id of ids) {
    const safe = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    out = out.replace(new RegExp(`<label\\b[^>]*\\bfor\\s*=\\s*["']?${safe}["']?[^>]*>[\\s\\S]*?<\\/label>`, "gi"), "")
  }
  if (ids.length) out = out.replace(/<(div|p)\b[^>]*\bclass\s*=\s*["'][^"']*\b(?:field|form-group|form-field|password)\b[^"']*["'][^>]*>\s*<\/\1>/gi, "")
  /* "Forgot your password?" inside the form: there is no password to forget (the recover form, sent anyway, emails a sign in code). */
  out = out.replace(/<a\b[^>]*\bhref\s*=\s*["']#recover["'][^>]*>[\s\S]*?<\/a>/gi, "")
  return out
}

/*
  THE ID AND CLASS SHOPIFY GIVES A FORM the theme gave none: the same on
  every draw, so a section drawn again (Section Rendering) has the form a
  script found before, and a theme's CSS or an older script that finds
  `#customer_login` or `.shopify-product-form` finds it here too.
*/
const FORM_CLASS: Record<string, string> = {
  product: "shopify-product-form",
  contact: "contact-form",
  customer: "contact-form",
  localization: "shopify-localization-form",
  currency: "shopify-currency-form",
  storefront_password: "storefront-password-form",
  new_comment: "comment-form",
}
function shopifyFormId(type: string, obj: unknown): string | null {
  const objId = obj && typeof obj === "object" ? toOutput((obj as O).id) : ""
  switch (type) {
    case "product": return objId ? `product_form_${objId}` : null
    case "contact":
    case "customer": return "contact_form"
    case "customer_login": return "customer_login"
    case "create_customer": return "create_customer"
    case "recover_customer_password": return "recover_customer_password"
    case "localization": return "localization_form"
    case "currency": return "currency_form"
    case "storefront_password": return "login_form"
    case "new_comment": return "comment_form"
    case "customer_address": return objId ? `address_form_${objId}` : "address_form_new"
    default: return null
  }
}

function formMarkup(ctx: Ctx, type: string, obj: unknown, args: O): { open: string; close: string; form: O; body?: (html: string) => string } {
  const section = ctx.registers.section as O | undefined
  const id = typeof args.id === "string" && args.id ? args.id : shopifyFormId(type, obj) ?? `${type.replace(/_/g, "-")}-${toOutput(section?.id ?? "x")}-${++formSeq}`
  const action: Record<string, string> = {
    product: "/cart/add",
    cart: "/cart",
    contact: "/contact",
    customer: "/contact#contact_form",
    customer_login: "/account/login",
    create_customer: "/account",
    recover_customer_password: "/account/recover",
    reset_customer_password: "/account/login",
    activate_customer_password: "/account/login",
    customer_address: "/account/addresses",
    localization: "/localization",
    new_comment: "#",
    guest_login: "/account/login",
    /* The website's own password check (app/api/site-password), which sets the pass and goes back to the page asked for. */
    storefront_password: "/api/site-password",
    currency: "/cart/update",
  }
  /* A contact or newsletter form posts to /contact#<its id>, as on Shopify: the page it comes back to opens at the form and its thank you. */
  const to = type === "contact" || type === "customer" ? `/contact#${encodeURIComponent(id)}` : action[type] ?? "#"
  const attrs: string[] = [`method="post"`, `action="${escapeHtml(to)}"`, `id="${escapeHtml(id)}"`, `accept-charset="UTF-8"`]
  for (const [k, v] of Object.entries(args)) {
    if (k === "id" || k === "return_to" || v === null || v === undefined || v === false) continue
    if (/^on/i.test(k) || !/^[a-zA-Z_:][-\w:.]*$/.test(k)) continue
    attrs.push(v === true ? k.replace(/_/g, "-") : `${k.replace(/_/g, "-")}="${escapeHtml(toOutput(v))}"`)
  }
  if (args.class === undefined && FORM_CLASS[type]) attrs.push(`class="${FORM_CLASS[type]}"`)
  if (type === "product") attrs.push(`enctype="multipart/form-data"`, `data-type="add-to-cart-form"`)
  if (type === "contact" || type === "customer") attrs.push(`data-storelib-form="${type === "customer" ? "subscribe" : "contact"}"`)
  const hidden = [`<input type="hidden" name="form_type" value="${escapeHtml(type)}">`, `<input type="hidden" name="utf8" value="✓">`]
  /* A newsletter form says whether it is the footer's or a section's, so the sign up is recorded as the box it came from (site.ts formSubmit). */
  /* Storelib's own Newsletter names its look itself (bar, popup or in the page, ./storelib-newsletter.ts). */
  const instanceType = toOutput((ctx.registers.sectionInstance as O | undefined)?.type ?? "")
  if (type === "customer" && instanceType !== "storelib-newsletter") hidden.push(`<input type="hidden" name="storelib_placement" value="${/footer/i.test(`${instanceType} ${toOutput(section?.id ?? "")}`) ? "footer" : "newsletter"}">`)
  if (type === "product" && obj && typeof obj === "object") {
    const variant = (obj as O).selected_or_first_available_variant as O | undefined
    if (variant?.id) hidden.push(`<input type="hidden" name="product-id" value="${escapeHtml(toOutput((obj as O).id))}">`)
  }
  /* The country the selector shows, so the answer can tell a country chosen from one only posted back with a language (site.ts /localization). */
  if (type === "localization") {
    const shown = ((ctx.globals.localization as O | undefined)?.country as O | undefined)?.iso_code
    if (typeof shown === "string" && /^[A-Z]{2}$/.test(shown)) hidden.push(`<input type="hidden" name="storelib_country" value="${shown}">`)
  }
  if (typeof args.return_to === "string") hidden.push(`<input type="hidden" name="return_to" value="${escapeHtml(args.return_to)}">`)
  /*
    THE PAGE THE SELECTOR IS ON (round 90), as Shopify's localization form
    carries it: Materia's switchers, like Dawn's, write no return_to of
    their own, so choosing a language or a country on a product sent the
    visitor to the home page.
  */
  const page = ctx.registers.page as CompatPage | undefined
  if (typeof args.return_to !== "string" && type === "localization" && page && !page.designMode) hidden.push(`<input type="hidden" name="return_to" value="${escapeHtml(pageAddress(page))}">`)
  /* The page the visitor asked for, to go back to once the password is right (checked again on the server, lib/site-password/gate passReturnPath). */
  if (type === "storefront_password" && typeof page?.query?.return === "string") hidden.push(`<input type="hidden" name="return" value="${escapeHtml(page.query.return)}">`)
  const errorText = page?.formErrors?.[SIGN_IN_FORMS.has(type) ? "customer_login" : type]
  return {
    open: `<form ${attrs.join(" ")}>${hidden.join("")}`,
    close: `</form>`,
    /* A contact or newsletter form's `form.id` is the id the theme gave it, blank when none, as on Shopify: Horizon shows its thank you only `if form.posted_successfully? and form.id == blank`. */
    form: { id: (type === "customer" || type === "contact") && !(typeof args.id === "string" && args.id) ? "" : id, posted_successfully: !errorText && page?.query?.[`${type}_posted`] === "true", errors: errorText ? formErrorsObject(errorText) : null, email: "", body: "", name: "", phone: "", password_needed: false },
    ...(SIGN_IN_FORMS.has(type) ? { body: withoutPasswordFields } : {}),
  }
}

// ── Pagination ───────────────────────────────────────────────────────────────

/** What a request carries that is not part of the page's address: a section asked alone, the shared copy's own asks, the cart's clearing flag. */
const NOT_AN_ADDRESS = new Set(["section_id", "sections", "sl_personal", "sl_fresh", "sl_cart"])

/** The page's own address in its language, with the query it was asked with (a collection's filters and sort, a product's variant). */
export function pageAddress(page: CompatPage): string {
  const pairs = page.queryPairs ?? Object.entries(page.query ?? {})
  const q = new URLSearchParams(pairs.filter(([k]) => !NOT_AN_ADDRESS.has(k))).toString()
  const root = localeRoot(page.i18n)
  const path = root && page.path === "/" ? root : `${root}${page.path}`
  return `${path || "/"}${q ? `?${q}` : ""}`
}

function paginateList(ctx: Ctx, list: unknown, by: number, page: CompatPage): { page: unknown; paginate: O } {
  const items = toList(list)
  const pages = Math.max(1, Math.ceil(items.length / by))
  const current = Math.min(pages, Math.max(1, Number(page.query?.page ?? 1) || 1))
  const url = (n: number) => {
    /* Round 90: every value of a filter ticked twice (Size S and M), not the last one only. */
    const q = page.queryPairs ? new URLSearchParams(page.queryPairs.filter(([k]) => k !== "page" && !NOT_AN_ADDRESS.has(k))) : new URLSearchParams(page.query ?? {})
    q.set("page", String(n))
    return `${page.path}?${q.toString()}`
  }
  /* One page has no parts, as on Shopify: a theme draws its page numbers `if paginate.parts.size > 0`, and a lone "1" under a short list was this. */
  const parts: O[] = []
  for (let n = 1; pages > 1 && n <= pages; n++) {
    if (pages > 7 && n !== 1 && n !== pages && Math.abs(n - current) > 2) {
      if (parts[parts.length - 1]?.title !== "…") parts.push({ title: "…", is_link: false })
      continue
    }
    parts.push(n === current ? { title: String(n), is_link: false } : { title: String(n), url: url(n), is_link: true })
  }
  void ctx
  return {
    page: items.slice((current - 1) * by, current * by),
    paginate: {
      current_page: current,
      current_offset: (current - 1) * by,
      items: items.length,
      page_size: by,
      pages,
      parts,
      previous: current > 1 ? { title: "« Previous", url: url(current - 1), is_link: true } : null,
      next: current < pages ? { title: "Next »", url: url(current + 1), is_link: true } : null,
      page_param: "page",
    },
  }
}

/** Money, formatted the shop's way, for code outside a template (the cart endpoints). */
export function shopMoney(cents: number, format = "${{amount}}"): string {
  return formatMoney(cents, format)
}

/** A setting value's font, for code outside a template. */
export { fontObject }

/* ── A Storelib form (./storelib-form.ts) ─────────────────────────────────── */

/** Drawn for the builder's canvas, where the form is a still card. */
const formInEditor = (ctx: unknown) => ((ctx as Ctx).registers?.page as CompatPage | undefined)?.designMode === true
const storelibFormFilter = storelibFormFilterOf(formInEditor)

/** The "Storelib form" app block: the form its picker names, framed from the website's host. */
function formAppBlock(ctx: Ctx, b: { id: string; settings?: unknown }): string {
  const settings = b.settings && typeof b.settings === "object" ? (b.settings as O) : {}
  const html = siteFormEmbedHtml({ formId: formIdOf(settings.form), title: typeof settings.title === "string" ? settings.title : "", inEditor: formInEditor(ctx) })
  return html ? `<div class="shopify-app-block" ${blockAttributes(b.id)}>${html}</div>` : ""
}

/*
  WHAT A PRODUCT PAGE RECOMMENDS, WITH THE PAGE. A theme asks for its
  "You may also like" / "Wear it with" row after the page has loaded
  (/recommendations/products), and drew grey cards until then. Where nothing
  answered that request (the marketplace's static previews, a frame whose
  requests went elsewhere) the grey cards stayed for good. The same products
  that request returns are now on the page itself as
  recommendations.prerendered_products, for the section to draw at once
  (base sections/related-products.liquid); `performed` stays false, so
  every other reader of `recommendations` sees the page as Shopify draws it.
  Products sharing a collection with this one come first, then the rest of
  the shop from just after this product, so neighbouring pages differ.
*/
/** The most a "You may also like" row draws: the section's Products to show goes up to 12. Changed on purpose (r64): was 10. */
export const RECOMMEND_MAX = 12

export function productsBeside(current: CardLike, products: CardLike[] | undefined, collections: CollectionLike[] | undefined, limit = RECOMMEND_MAX): CardLike[] {
  const all = products ?? []
  const ok = (p: CardLike) => p.id !== current.id && p.settings?.available !== false
  const out: CardLike[] = []
  const seen = new Set<string>()
  const add = (p: CardLike | undefined) => { if (p && ok(p) && !seen.has(p.id) && out.length < limit) { seen.add(p.id); out.push(p) } }
  for (const c of collections ?? []) {
    if (c.handle === "all" || !c.products?.some((p) => p.id === current.id)) continue
    for (const p of c.products) add(all.find((x) => x.id === p.id) ?? p)
    break
  }
  const at = all.findIndex((p) => p.id === current.id)
  for (let i = 1; i <= all.length; i++) add(all[(Math.max(0, at) + i) % all.length])
  return out
}

