"use client"

/**
 * ===========================================================================
 *  THE CANVAS OF A WEBSITE WHOSE THEME WAS IMPORTED FROM SHOPIFY
 * ===========================================================================
 * The page is drawn by the same function the live site uses
 * (lib/storelib-theme/compat/page.ts, drawPage), from the same files, the
 * same theme settings and the same sections, so what the builder shows is
 * what the website serves. It is drawn into a frame:
 *
 *   SANDBOXED, WITH NO ORIGIN. `sandbox="allow-scripts allow-forms"` and no
 *   allow-same-origin: the theme's own scripts run (its sliders, menus,
 *   drawers, variant pickers, exactly as on the website), and they can reach
 *   nothing of the builder, the session or the account. The builder talks to
 *   the page by postMessage only (./canvas-bridge.ts).
 *
 *   DRAWN ONCE, THEN CHANGED IN PLACE. A setting changed in the sidebar
 *   draws that one section again and swaps it in, with the events Shopify's
 *   own editor sends, so the page keeps its scroll and the rest of it is
 *   untouched. A change to the page's shape (a section added, moved,
 *   removed, hidden) or to the theme's settings draws the page again, where
 *   it was scrolled to.
 *
 *   THE THEME MOVES AS ON THE WEBSITE. The page is drawn for the builder
 *   (`designMode`: sample reviews, links to pages not yet saved, Storelib's
 *   own Buy it now and forms held back), but the theme is told what the
 *   website tells it (`themeDesignMode: false`: request.design_mode and
 *   Shopify.designMode false). Told it was in Shopify's theme editor, a
 *   theme turned its own motion off: AOS.init({ disable:
 *   Shopify.designMode }), a reveal class left out under
 *   `{% unless request.design_mode %}`, Dawn's sections marked still on
 *   every edit. Nothing in the canvas rose or faded in as it was scrolled
 *   to, while the website played all of it (measured in
 *   scripts/check-canvas-scroll-motion.ts). Selecting, outlining and
 *   drawing sections again are the bridge's (canvas-bridge.ts), which sends
 *   the editor's events itself and keeps what the theme's scripts did to a
 *   section it swaps; none of it needs the theme to think it is in an
 *   editor. A section's still preview (compat-section-preview.tsx) keeps
 *   design mode: it is a picture, not a page.
 */
import { REVEAL_EVENT } from "@/lib/website-builder/canvas-scroll"
import { CANVAS_PRESS_EVENT, PREVIEW_ORDER_EVENT, type PreviewOrder } from "@/lib/website-builder/live-order"
import { HOLD_VIEW_EVENT } from "@/lib/website-builder/canvas-switch"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { CANVAS_BRIDGE, CANVAS_HEAD } from "@/lib/storelib-theme/compat/canvas-bridge"
import { deferredOnce } from "@/lib/storelib-theme/compat/script-order"
import { ownSitePath } from "@/lib/website-builder/canvas-links"
import { useCanvasReviews } from "@/components/website-builder/use-canvas-reviews"
import { useCanvasBlog } from "./use-canvas-blog"
import { canvasBlogPage, canvasBlogSource, wantsCanvasBlog } from "@/lib/storelib-theme/compat/canvas-blog"
import { REVIEW_WIDGET_SECTION_TYPE, REVIEWS_SECTION_TYPE, isReviewsAppBlock } from "@/lib/storelib-theme/compat/storelib-reviews"
import { answerInCanvas, canvasPages, type CanvasCart } from "@/lib/storelib-theme/compat/canvas-cart"
import { CANVAS_SHOWN, canvasInsets } from "@/lib/storelib-theme/compat/canvas-network"
import { CANVAS_SHEET_GUARD, SHEET_WAIT_MS } from "@/lib/storelib-theme/compat/sheet-guard"
import { linkedSheets } from "@/lib/storelib-theme/compat/preview-styles"
import { fixThemeCss } from "@/lib/storelib-theme/compat/css-fixes"
import { canvasAccountPage, cartLines, CANVAS_ACCOUNT_PATHS, isWishlistPath, themeWishlistTemplate, type CartPricing, type SiteData } from "@/lib/storelib-theme/compat/site"
import type { CartOffers } from "@/lib/storelib-theme/compat/objects"
import { assetAddresses, compatOf, compatValues, templateOfPage } from "@/lib/storelib-theme/compat/install"
import { overrideCss } from "@/lib/storelib-theme/compat/overrides"
import { drawLayoutStyles, drawPage, drawPageInTasks, drawSection, type DrawnPage, type DrawOptions, pageContextFor, sectionIndexIn, themeOfInstall, type StoredSection } from "@/lib/storelib-theme/compat/page"
import { compatMarkupOf, isCompatSource, type CompatPage, type CompatTheme } from "@/lib/storelib-theme/compat/theme"
import { layoutPathIn, onlyInCss, probeValues, sameButStyles, settingAt, settingUses, styleEdits, type SettingUses } from "@/lib/storelib-theme/compat/theme-css"
import { cutBetween, editBetween, fillTemplate, learning, oneChange, placeEdits, placesOf, templateCut, withLeaf, type LeafPath, type LiveTemplate, type Place } from "@/lib/storelib-theme/compat/live-draw"
import type { CollectionLike, MenuLinkLike, SiteI18n } from "@/lib/storelib-theme/compat/objects"
import type { ProductCard } from "@/lib/website-builder/shop-products"
import { setShownCompatPage } from "@/lib/website-builder/compat-shown-page"
import type { SectionInstance, ThemeSettingsValues } from "@/lib/website-builder/types"
import { isLive, liveSectionNow, liveThemeNow, onLiveChange, useLiveSections, useLiveTheme } from "@/lib/website-builder/live-settings"
import { canvasScrolling, noteCanvasScroll, whenCanvasRests } from "@/lib/website-builder/scroll-rest"
import { reportLoadProblem, reportSealed } from "@/lib/website-builder/load-guard"
import { siteCommerce } from "@/lib/website-builder/site-commerce"
import { withPageFacts, type PageFacts } from "@/lib/storelib-theme/compat/product-facts"
import { CanvasProblem, PageOutline } from "@/components/website-builder/canvas-problem"
import { draftAssetPassOf, draftAssetVersion, forgetCompatFiles, loadCompatFiles, scriptVersionOf } from "./compat-files"
import { textVersion } from "@/lib/storelib-theme/compat/script-version"
import { CANVAS_ORIGIN, canvasFrameUrl } from "@/lib/website-builder/canvas-origin"
import { editorSpares } from "@/lib/nav/prefetch-policy"
import { shopImageName } from "@/lib/website-builder/picture-address"
import { compatCardIn, compatCollectionIn, compatFields, compatThemeWords, compatUiWords } from "@/lib/markets/compat-fields"
import { moneyFormatFor } from "@/lib/markets/pricing"
import { SHOP_CURRENCY } from "@/lib/store/shop-money"
import { localizeMenus, localizeOptions, localizeSections, type TranslationMap } from "@/lib/markets/translate"
import { localePrefix } from "@/lib/markets/locales"
import { compatPrices, compatShop, shownCents, type ThemeCountry } from "@/lib/markets/compat-prices"
import { minorUnits } from "@/lib/markets/money"
import { cardOptions, withOffersShown } from "@/lib/storelib-theme/compat/offers-app-block"
import type { Pricing } from "@/lib/markets/pricing"

/**
 * The Bundles and upsells app block's figures on the canvas
 * (lib/storelib-theme/compat/offers-app-block.ts), at the store's own prices
 * as the live page works them out. A market previewed has its cards already
 * converted, so the block there keeps to the live site's figures and the
 * canvas shows its quiet line.
 */
function offersOnCanvas(id: string, settings: Record<string, unknown>, currency: string | undefined, converted: boolean): Record<string, unknown> {
  if (converted || !currency) return settings
  return withOffersShown({ id, settings }, cardOptions({ id, settings }, currency, minorUnits), { charge: null, currency, locale: "en" })
}

export interface CompatCanvasProps {
  installId: string
  /** Raised when the theme's own files changed elsewhere (a push to its GitHub repository): read again, the page shown meanwhile. */
  filesVersion?: number
  /**
   * Raised when a push or an agent rewrote the page. The new page is drawn
   * once behind the one on screen and takes its place, instead of swapping
   * sections in place (that restarts the theme's code on top of itself and
   * the editor stutters until it is reloaded).
   */
  replaceDocument?: number
  /** The install's .storelib files (the editor's storelibSources). */
  sources: Record<string, string>
  /** The theme settings, `compat` and `shopify` among them. */
  theme: Record<string, unknown>
  pageKey: string
  sections: StoredSection[]
  products: ProductCard[]
  /** Every product a picker may name (memberships and tiers included), for a featured product picked in the sidebar. */
  catalog?: ProductCard[]
  /** The product a product page shows: the one picked in Pages or followed from a link. The shop's first when none. */
  productId?: string | null
  collections: CollectionLike[]
  menus: Record<string, { title?: string; links: MenuLinkLike[] }>
  /** Every page the install has, by key: a link to a page it has none of is drawn going where the live site sends it (lib/storelib-theme/compat/links.ts). */
  pageKeys?: readonly string[]
  shopName: string
  selectedSectionId: string | null
  /** The selected block's path key (lib/website-builder/block-tree.ts): its last part is the block. */
  selectedBlockId: string | null
  inspectorEnabled: boolean
  onSelect: (sectionId: string, blockPath: string[]) => void
  /** The strip between two sections pressed (canvas-bridge.ts, ADD A SECTION HERE): the sections either side of that place, by id. */
  onAddSectionAt?: (place: { before: string | null; after: string | null }) => void
  /** Round 12: the levels of each section that take another block, by section id ("" for the section's own, a block path inside it); the frame offers Add block between two blocks of these. */
  blockLevels?: Record<string, string[]> | null
  /** The strip between two blocks pressed: where, and the strip's box in the editor's own page (to open the block library beside it). */
  onAddBlockAt?: (place: { sectionId: string; parent: string[]; before: string; after: string }, box: { top: number; left: number; width: number; height: number }) => void
  /** A link pressed in the page: its address, and whether it is in the header or the footer. True when another page is opening because of it. */
  onNavigate?: (href: string, chrome: boolean) => boolean | void
  /** The pointer rests on a link (or a finger landed on one): the page it goes to can be read ahead. */
  onIntent?: (href: string) => void
  /** The page on screen has changed: `${pageKey}|${productId}`, the moment the new one is drawn in front (the sections panel swaps its list at this). */
  onPageShown?: (page: string) => void
  /**
   * Another page could not be drawn (round 74): the page on screen stays, and the editor is told which one failed
   * (`${pageKey}|${productId}`), so its sections list goes back to agreeing with the canvas and it can say so.
   */
  onPageFailed?: (page: string) => void
  /** The website's own address (https://name.storelib.com or its domain): what a link shows under the pointer. */
  siteUrl?: string
  /** Something pressed in the page that only the live site does (checkout, Buy it now, signing in): the builder says so. */
  onLiveOnly?: (what: "checkout" | "account") => void
  /** The theme's first page has painted: the editor's loader over the canvas can go (editor page.tsx, compatFirstPaint). */
  onPainted?: () => void
  /**
   * False while the install's .storelib files (its layout and its sections)
   * are still being read. The page is drawn from them, so it is not drawn
   * before: drawn from the theme's other files alone it was a white page,
   * shown, and then the real page loaded again over it.
   */
  sourcesReady?: boolean
  /**
   * False while the shop's product cards are still on their way: the first
   * page waits for them (DATA_WAIT_MS at most) rather than being drawn with
   * stand-ins and its product sections drawn again a moment after it lands.
   */
  dataReady?: boolean
  /**
   * A page the pointer is resting on a link to (a row of the page list, a
   * link in the canvas), with the sections it would open with: drawn now,
   * out of sight, so a press on it shows a page already loaded (KEPT PAGES,
   * below).
   */
  warm?: { pageKey: string; sections: StoredSection[] } | null
  /**
   * The language the builder previews the website in (use-preview-language.ts):
   * its approved translations laid over the sections, menus and products, and
   * the theme's own words for it, as /fr draws it on the website. Absent, the
   * website's own language.
   */
  language?: { locale: string; defaultLanguage: string; languages: string[]; map: TranslationMap | null } | null
  /**
   * The store's languages and markets as the website reads them
   * (use-preview-market.ts): what the theme's own language and country
   * selectors list, and the market the canvas shows prices in, converted
   * as lib/markets/compat.ts converts them on the website. Absent: one
   * language and the store's prices, as before.
   */
  markets?: CompatMarkets | null
  /** The store's own currency as Settings › Languages & Currency saved it; empty until read, when the cards' is used. */
  storeCurrency?: string
}

/** The website's languages and countries, and the market previewed, for an imported theme's canvas. */
export interface CompatMarkets {
  /** The store saved Markets and languages: its default language is the website's. Not saved: the theme's own, alone. */
  saved: boolean
  defaultLanguage: string
  /** The languages the theme's selector lists: the published ones, the website's own first (and one previewed before it is published). */
  languages: string[]
  countries: ThemeCountry[]
  country?: ThemeCountry
  /** The market's prices; null, the store's own. */
  pricing: Pricing | null
  /** The theme's selector, in the canvas: a language or a country chosen changes the preview, never the address. */
  pick: (choice: { language?: string; country?: string }) => void
}

/*
  THE CART AND THE STORAGE OF THE CANVAS, per install, for as long as the
  builder is open: an add on the product page is in the drawer on the home
  page, and a heart pressed on one page is still pressed on the next. Never
  written anywhere; a reload of the builder starts both empty.
*/
const canvasCarts = new Map<string, CanvasCart>()
const canvasStorage = new Map<string, Record<string, Record<string, string>>>()
/* The store's offers on the canvas cart, as last priced: the page drawn next shows them (cart.items[].line_level_discount_allocations, the totals after them). */
const canvasOffers = new Map<string, CartOffers | null>()

/*
  THE CANVAS CART, PRICED AS THE LIVE SITE'S IS. The store's quantity
  breaks, bundles and checkout offers come off each line by the website
  checkout's own quote (app/api/website-builder/cart-offers, the same
  pricing as the live site's /cart.js), so the drawer and the cart page in
  the builder show the numbers a buyer will see. A discount code and
  shipping rates are the live site's only: held, nothing taken off here.
*/
function canvasPricing(installId: string): CartPricing {
  return {
    discount: async (_cart, code) => ({ code, applicable: false, valueType: "percentage", value: 0, scope: "cart", lines: {}, total: 0, freeShipping: false }),
    shipping: async () => ({ ok: true, rates: [] }),
    offers: async (cart, shown) => {
      const res = await fetch("/api/website-builder/cart-offers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cart, shown }), cache: "no-store" })
      const offers = res.ok ? (((await res.json()) as { offers?: CartOffers | null }).offers ?? null) : null
      canvasOffers.set(installId, offers)
      return offers
    },
  }
}

/*
  ═══════════════════════════════════════════════════════════════════════
   THE FIRST PAGE IS SHOWN WITH ITS FIRST SCREEN IN
  ═══════════════════════════════════════════════════════════════════════
  The loader came off 250ms after the page said it was ready, before its
  pictures had arrived: the page landed and its pictures popped in one by
  one over it ("the images flash"). A picture in the canvas is never in the
  browser's cache (the frame has no origin of its own, so nothing it loads
  is kept for the next frame), so that was every time. Now the loader comes
  off when the page says its first screen is in ("loaded", canvas-network.ts:
  fonts, and the pictures on the first screen arrived and decoded), and
  never later than FIRST_PAINT_MS after it said it was ready.
*/
const FIRST_PAINT_MS = 1200
/** A page that said it was going and has not gone in this long (a download, an answer with no page) is shown again (A PAGE GOING ELSEWHERE). */
const GONE_CHECK_MS = 4_000
/** The longest the first page waits for the shop's product cards (dataReady) once everything else is in. */
const DATA_WAIT_MS = 1200
/**
  The page being left fades off the one arriving, this long. Short: the new
  page is already whole under it, so this is a hand over, not a wait.
*/
const HANDOVER_MS = 180

/*
  ═══════════════════════════════════════════════════════════════════════
   THE CANVAS NEVER WAITS FOREVER (lib/website-builder/load-guard.ts)
  ═══════════════════════════════════════════════════════════════════════
  The outline of a page stayed up for good when any one of these happened:
  the theme's files never answered (or answered an error, which was kept as
  "this theme has no files" for the rest of the visit, ./compat-files), the
  page could not be drawn, the frame's page never said it was ready (a
  script of the theme's that stalls the page, a message missed), or a first
  page was replaced by a newer one before it said so, which nothing then
  told the placeholder. Each now ends: in the page, or in words and Try again.
*/
/** A frame that has said nothing by now is shown as it is: what it has drawn is better than the outline. */
const FRAME_CAP_MS = 6_000
/** A page loading behind the one on screen comes forward by now, whatever it has said. */
const BEHIND_CAP_MS = 7_000
/** Nothing to show by now: the outline says it is taking a while, and offers to try again. */
const SLOW_MS = 15_000
/** A kept page that has been shown already: out of sight and drawing nothing until it is wanted again (KEPT PAGES). Never a page behind, which draws itself whole under the front. */
const KEPT_STYLE = { zIndex: 0, pointerEvents: "none", visibility: "hidden" } as const
/** How many pages are kept loaded out of sight (KEPT PAGES): a computer's, and a phone's. */
const KEEP_PAGES = 3
const KEEP_PAGES_PHONE = 2

/*
  WHAT A FRAME WAS DRAWN WITH, BESIDES ITS SECTIONS: the theme (its files and
  settings, one object per change), the shop's data, the product's stock and
  the site's address. A kept page drawn with other values is not the page a
  draw would give now, and is never shown again.
*/
const themeIds = new WeakMap<object, number>()
let themeCount = 0
const themeId = (t: object | null) => {
  if (!t) return 0
  let id = themeIds.get(t)
  if (!id) themeIds.set(t, (id = ++themeCount))
  return id
}

/*
  ═══════════════════════════════════════════════════════════════════════
   THE REST OF THE THEME ARRIVING IS NOT ANOTHER PAGE (round 74)
  ═══════════════════════════════════════════════════════════════════════
  Which files a page is drawn from is part of its document's key (docKey): a
  file the theme gains or loses loads the page again. It counted every file,
  and an imported theme's sections come in two reads (round 68: the page's
  part, then the other ~350 sections a few seconds later). So the page on
  screen was loaded again a few seconds after the editor opened, with nobody
  touching anything: its entrance played again, its pop-ups opened again, its
  sliders started over (scripts/check-editor-page-switch-r74.mjs, "the rest
  of the theme comes in": two documents loaded, now none). And every page
  kept loaded for going back to it had the old count in its key, so none of
  them was ever brought back.

  A section's file is drawn into the page only where the page shows that
  section, and a change to one is a change to that section's markup, which
  the page takes in place (planPatch). So only the files outside sections/
  (the layout, snippets, assets, locales: what every page is drawn with) are
  counted. The page's own sections are always in hand before it is drawn
  (sourcesCover, in the editor).
*/
export function pageFilesShape(files: Record<string, string>): number {
  let n = 0
  for (const k in files) if (!k.startsWith("sections/")) n++
  return n
}

/* Kept apart (./compat-files) so the editor can ask for the files before this canvas's code has arrived. */
export { loadCompatFiles }

/* A section as text, once per object: a page's sections are compared at every frame of a drag, and only the one moving is a new object. */
const jsons = new WeakMap<object, string>()
const jsonOf = (s: object) => {
  let j = jsons.get(s)
  if (j === undefined) jsons.set(s, (j = JSON.stringify(s)))
  return j
}
/* The settings a theme object was made from: what a page drawn with it was drawn with. */
const settingsOfTheme = new WeakMap<object, Record<string, unknown>>()
const pageIds = new WeakMap<object, number>()
let pageCount = 0
const pageIdOf = (p: object) => {
  let id = pageIds.get(p)
  if (!id) pageIds.set(p, (id = ++pageCount))
  return id
}

/* Where the theme's pictures are, read once per set of the install's files: a theme is made for every value a theme setting passes. */
const mediaHeld = new WeakMap<object, Record<string, string>>()

/*
  A THEME HOLDS NO PAGE (round 13). A theme object is kept for every set of
  settings it was made with (the WeakMap in CompatCanvas, `themes`), and the
  editor's undo steps keep those settings. Made inside the component, its
  address functions closed over the render they were made in, and with it
  that render's frames and every page drawn into them (each about 280KB on
  Materia): a heap snapshot's retainers showed the drawn pages held by
  theme.opts.imageUrl. Made here, a theme holds its files, its values and
  its install's id.
*/
function themeOfFiles(installId: string, files: Record<string, string>, values: Record<string, unknown>) {
  const media = mediaHeld.get(files) ?? assetAddresses(files)
  mediaHeld.set(files, media)
  return themeOfInstall(files, values, {
    /* By what the file holds (THEME CODE THAT CHANGED): a push that changes it is a new address in the page. */
    /* The draft with its pass (lib/storelib-theme/compat/draft-version.ts): the frame has no origin and sends no session, so the address carries it. */
    assetUrl: (name) => media[name] ?? `/api/site-theme/assets/${installId}/${draftAssetVersion(installId)}/${encodeURIComponent(name)}?v=${assetVersionIn(files, name, installId)}`,
    assetText: (name) => files[`shopify/assets/${name}`] ?? null,
    /* "shopify://shop_images/logo.png": the theme's own picture of that name where it brought one, as the live site draws it (lib/website-builder/compat-site.ts). */
    imageUrl: (v) => (/^https?:\/\//.test(v) || v.startsWith("/") ? v : media[shopImageName(v) ?? ""] ?? ""),
  })
}

/*
  ═══════════════════════════════════════════════════════════════════════
   THEME CODE THAT CHANGED (round 13)
  ═══════════════════════════════════════════════════════════════════════
  The owner: after a push to the theme's GitHub repository "something
  triggers in the editor that causes a lot of bugs, glitches, scroll
  issues, scatter ... I have to refresh the whole editor". The canvas named
  the theme's stylesheets and scripts by one address whatever they held
  (/edit/<name>), so a push that changed them drew the same page: the frame
  kept the old stylesheet and the old script, and only a reload of the
  editor showed the code just pushed (scripts/check-wb-stability-r13.mjs:
  0 of 10 pushes reached the canvas's stylesheet or script).

  Each address now carries what the file holds (`?v=`, a hash of its text),
  so a changed file is a changed address: a stylesheet is swapped where it
  stands (the new one loads, then the old one goes: canvas-bridge.ts), and a
  script that changed draws the page again behind the one on screen, where
  it was scrolled to (planPatch, scriptFileChanged). A theme's script is
  never run a second time over its first run in the same page: that left
  two of every slider, scroll listener and timer it starts.
*/
const assetVersions = new WeakMap<object, Map<string, string>>()
export function assetVersionIn(files: Record<string, string>, name: string, installId?: string): string {
  let byName = assetVersions.get(files)
  if (!byName) assetVersions.set(files, (byName = new Map()))
  let v = byName.get(name)
  if (v === undefined) {
    const text = files[`shopify/assets/${name}`] ?? files[`shopify/assets/${name}.liquid`]
    /* A script the editor's read handed by its version alone (round 68, script-version.ts): since round 73 its row's time (files-revision.ts rowVersion), which moves with every write to it. */
    v = text === undefined ? ((installId ? scriptVersionOf(installId, name) : undefined) ?? textVersion("")) : textVersion(text)
    byName.set(name, v)
  }
  return v
}
/** The next task: what input is waiting runs first (scheduler.yield where the browser has it). */
export function nextTask(): Promise<void> {
  const s = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler
  if (s?.yield) return s.yield()
  return new Promise((resolve) => setTimeout(resolve, 0))
}
/** The same script file at another version (`?v=` moved): the theme's code changed under the page. */
export function scriptFileChanged(from: readonly string[], to: readonly string[]): boolean {
  const base = (src: string) => src.replace(/[?&]v=[^&#]*/, "")
  const was = new Map(from.map((src) => [base(src), src]))
  return to.some((src) => was.has(base(src)) && was.get(base(src)) !== src)
}

/* The theme's reads of its settings (theme-css.ts settingUses), once per set of the install's files and page template. */
const usesHeld = new WeakMap<object, Map<string, SettingUses | null>>()
const usesOf = (rows: object, theme: CompatTheme, page: CompatPage, list: readonly StoredSection[]): SettingUses | null => {
  let byPage = usesHeld.get(rows)
  if (!byPage) usesHeld.set(rows, (byPage = new Map()))
  const name = page.suffix ? `${page.template}.${page.suffix}` : page.template
  /* The section files the page draws (a type the theme renamed is drawn from its own file). */
  const sections = new Set<string>()
  for (const s of list) for (const ext of [".storelib", ".liquid"]) sections.add(`sections/${theme.typeOf(s.type)}${ext}`)
  const key = `${name}|${[...sections].sort().join(",")}`
  if (byPage.has(key)) return byPage.get(key) ?? null
  const layout = layoutPathIn(theme.files, theme.templateLayout(page.template, page.suffix))
  const template = theme.files[`templates/${name}.liquid`] !== undefined ? `templates/${name}.liquid` : undefined
  const uses = layout ? settingUses(theme.files, layout, (s) => (isCompatSource(s) ? compatMarkupOf(s) : s), { template, sections }) : null
  byPage.set(key, uses)
  return uses
}

/**
 * EVERY <style> (AND META AND LINK) THE HEAD WAS DRAWN WITH, MARKED (round 1022). A change to the
 * theme's settings is sent to the frame as its head's stylesheets by
 * position (canvas-bridge.ts, patch), and the frame counted every <style>
 * in its head: one a theme's own script had added (a slider's, a popup's,
 * an app widget's) made the counts differ, and the page was loaded again
 * behind the one on screen and swapped in a few seconds later, back at its
 * top. The frame now counts only these, and changes the head's meta and
 * links (planPatch, headNodes) among these alone.
 */
export function markDrawnStyles(html: string): string {
  const end = html.search(/<\/head\s*>/i)
  if (end < 0) return html
  /* Never inside a script's text, which may write such a tag as a string. */
  return html.slice(0, end).split(/(<script\b[\s\S]*?<\/script\s*>)/i).map((part) => (/^<script\b/i.test(part) ? part : part.replace(/<(style|meta|link|title|base)(?=[\s>])/gi, "<$1 data-sl-d"))).join("") + html.slice(end)
}

/**
 * The theme's settings that differ between two drawings, said to the page
 * as `storelib:settings-change` (canvas-bridge.ts), with their new values.
 */
export function changedCompatSettings(before: Record<string, unknown>, after: Record<string, unknown>): Record<string, unknown> {
  const a = compatValues(before)
  const b = compatValues(after)
  const out: Record<string, unknown> = {}
  if (a === b) return out
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k] && JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = b[k]
  return out
}
/*
  ═════════════════════════════════════════════════════════════════════════
   THE CANVAS ON A SITE OF ITS OWN (lib/website-builder/canvas-origin.ts)
  ═════════════════════════════════════════════════════════════════════════
  Off unless NEXT_PUBLIC_CANVAS_ORIGIN is set. Then each frame loads the
  canvas shell from that origin (lib/storelib-theme/compat/canvas-shell.ts)
  instead of taking the page as srcdoc, is sent the page once it is there
  ("doc"), and is in a process of its own, off the editor's main thread.
  Every message to such a frame names its origin exactly, and only messages
  from that origin are heard from it. A srcdoc frame has no origin to name,
  so a message to one still goes to "*", to that one window, as before.
*/
const relayed = new WeakMap<Window, string>()
/** A message to a canvas frame, to its exact origin when it is on the canvas origin. */
function sendTo(win: Window | null | undefined, message: unknown): void {
  if (!win) return
  win.postMessage(message, relayed.get(win) ?? "*")
}
/** Whether a message from `source` may be heard: from a frame on the canvas origin, only when it comes from that origin. */
function heardFrom(source: MessageEventSource | null, origin: string): boolean {
  const want = source ? relayed.get(source as Window) : undefined
  return want === undefined || origin === want
}

function tellSettings(win: Window, before: Record<string, unknown>, after: Record<string, unknown>, live: boolean) {
  const settings = changedCompatSettings(before, after)
  if (Object.keys(settings).length) sendTo(win, { storelib: 1, type: "settings", settings, live })
}

/** The page's shape: which sections, in which order, shown or not. A change to it draws the page again. */
const shapeOf = (sections: StoredSection[]) => sections.map((s) => `${s.id}:${s.type}:${s.group ?? ""}:${s.hidden ? 1 : 0}`).join("|")

/** Whether a section's blocks hold a reviews app's block (Storelib Reviews' own, or one a theme kept from Shopify), at any depth. */
function holdsReviewsBlock(blocks: readonly { type: string; blocks?: unknown }[] | undefined): boolean {
  return (blocks ?? []).some((b) => isReviewsAppBlock(b.type) || holdsReviewsBlock(b.blocks as { type: string; blocks?: unknown }[] | undefined))
}

/** A product in the language previewed: its title, description, options and search engine title, by the function lib/markets/compat.ts lays them over with on the website. */
function inLanguage(card: ProductCard, map: TranslationMap): ProductCard {
  return compatCardIn(card as ProductCard & { descriptionHtml?: string }, map) as ProductCard
}

/** A link in the previewed language's page (/fr/products/x), as the builder names the page (/products/x). */
function withoutLanguage(href: string, lang: string): string {
  if (!lang) return href
  const prefix = `/${localePrefix(lang)}`
  if (!href.startsWith("/")) return href
  if (href === prefix) return "/"
  return href.startsWith(`${prefix}/`) || href.startsWith(`${prefix}?`) || href.startsWith(`${prefix}#`) ? href.slice(prefix.length) || "/" : href
}

export function CompatCanvas(props: CompatCanvasProps) {
  const { installId, sources, pageKey, shopName } = props
  /*
    A THEME SETTING UNDER A FINGER IS DRAWN TOO. A slider or a colour in
    Theme settings writes its values to the live layer while the finger is
    down (lib/website-builder/live-settings.ts), and only the Storelib canvas
    read them: on an imported theme the page did not move until the finger
    lifted, and then jumped. Measured on Dawn's page width
    (docs/audits/website-builder-engine-2026-10.md, C2): 11 values, the frame
    changed none of them, the first change 264ms after release.
  */
  const settings = useLiveTheme(props.theme as unknown as ThemeSettingsValues) as unknown as Record<string, unknown>
  /* A slider under a finger: its section is drawn again with each value, before the editor commits it (lib/website-builder/live-settings.ts). */
  const ownSections = useLiveSections(props.sections as unknown as SectionInstance[], { quietWhileLive: true }) as unknown as StoredSection[]
  const language = props.language ?? null
  const langCode = language?.locale ?? ""
  const box = useRef<HTMLDivElement | null>(null)
  const [compatFiles, setCompatFiles] = useState<Record<string, string> | null>(null)
  /*
    THE FRAME IS AS TALL AS THE CANVAS IT SITS IN, in the same layout: the
    canvas (#wb-preview-root) is a size container, so 100cqh is its height
    at every frame. This was a number kept in state from a ResizeObserver,
    a frame behind the card: while the editor's size switch grew the card,
    the frame ended short of it and the strip below showed through.
  */
  const height = "max(320px, 100cqh)"
  const scrollY = useRef(0)
  /* Whether the inspector is on, for a page drawn from now: it knows before its first paint (canvas-bridge.ts, window.__slInspect). */
  const inspecting = useRef(props.inspectorEnabled)
  inspecting.current = props.inspectorEnabled

  /* Try again: everything asked for again, from the theme's files on. */
  const [attempt, setAttempt] = useState(0)
  /* What stopped the page being shown, in a word: said over the outline with Try again. */
  const [failure, setFailure] = useState<"files" | "draw" | "slow" | null>(null)

  /* The theme's own files: templates, config, the default locale, its stylesheets and scripts. */
  const filesVersion = props.filesVersion ?? 0
  /* The version whose files are in state. A draw waits while a newer read is in flight, so it does not paint the old page and then the new one. */
  const loadedVersion = useRef(filesVersion)
  /* Bumped when a read lands, even when the text is the same object, so the waiting draw runs. */
  const [filesAt, setFilesAt] = useState(filesVersion)
  /* How many remote rewrites have been drawn as a fresh page (replaceDocument). */
  const appliedReplace = useRef(0)
  useEffect(() => {
    let live = true
    /* Changed elsewhere since they were read: asked for again (the version says so), and the page already drawn stays until they are here. */
    const got = (files?: Record<string, string>) => { if (!live) return; loadedVersion.current = filesVersion; if (files) setCompatFiles(files); else setFailure("files"); setFilesAt(filesVersion) }
    loadCompatFiles(installId).then(got, () => got())
    return () => { live = false }
  }, [installId, attempt, filesVersion])

  /* The theme's own words in the language previewed (its locales/fr.json), for `| t`: read once per language. */
  const [langFiles, setLangFiles] = useState<{ lang: string; version: number; files: Record<string, string> } | null>(null)
  useEffect(() => {
    if (!langCode || (langFiles?.lang === langCode && langFiles.version === filesVersion)) return
    let live = true
    fetch(`/api/website-builder/themes/${installId}/files?compat-locale=${encodeURIComponent(langCode)}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ files?: Record<string, string> }>) : { files: {} }))
      .then((d) => { if (live) setLangFiles({ lang: langCode, version: filesVersion, files: d.files ?? {} }) })
      .catch(() => { if (live) setLangFiles({ lang: langCode, version: filesVersion, files: {} }) })
    return () => { live = false }
  }, [installId, langCode, langFiles?.lang, langFiles?.version, filesVersion])
  const wordsFiles = langCode && langFiles?.lang === langCode ? langFiles.files : null

  /* Not before the install's own .storelib files are in (sourcesReady): the page is drawn from them. */
  const sourcesReady = props.sourcesReady !== false
  const rows = useMemo(() => (compatFiles && sourcesReady ? { ...sources, ...compatFiles, ...(wordsFiles ?? {}) } : null), [sources, compatFiles, sourcesReady, wordsFiles])
  /* The theme for a set of settings, from the install's files (themeOfFiles, outside the component: A THEME HOLDS NO PAGE). */
  const themeWith = (files: Record<string, string>, values: Record<string, unknown>) => themeOfFiles(installId, files, values)
  /*
    A THEME VALUE WRITTEN FROM THE PAGE'S TEMPLATE (round 35, below at
    applyLiveTheme) holds the page drawn with the settings it was drawn
    with: the value moving is written into the frame where the page prints
    it, and the page is not drawn again for it until the finger lifts.
  */
  const [held, setHeld] = useState<Record<string, unknown> | null>(null)
  /* The committed theme when the hold began: the hold ends when the release's commit arrives, so the page is drawn once, with the value it was left on (drawn from the live layer before, it could be a value the finger had already passed). */
  const heldFor = useRef<unknown>(null)
  const drawSettings = held ?? settings
  /* One theme per settings object: going back to the settings a page was drawn with is going back to the same theme, and nothing is drawn again for it. */
  const themes = useRef<{ rows: object | null; by: WeakMap<object, ReturnType<typeof themeOfInstall> | null> }>({ rows: null, by: new WeakMap() })
  const compatTheme = useMemo(() => {
    if (!rows) return null
    if (themes.current.rows !== rows) themes.current = { rows, by: new WeakMap() }
    const known = themes.current.by.get(drawSettings)
    if (known !== undefined) return known
    /* A theme that cannot be read is said (failure "draw", below), never a canvas that throws the editor away. */
    let made: ReturnType<typeof themeOfInstall> | null = null
    try {
      made = themeWith(rows, drawSettings)
    } catch (e) {
      console.error("[compat-canvas] the theme could not be read", e)
      reportLoadProblem("compat-canvas", e)
    }
    themes.current.by.set(drawSettings, made)
    if (made) settingsOfTheme.set(made, drawSettings)
    return made
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, drawSettings, installId])
  const themeUnreadable = !!rows && !compatTheme

  /*
    IN THE LANGUAGE PREVIEWED: the same overlay the website draws /fr with
    (lib/markets/compat.ts localizeCompatSite), read with the theme's own
    schemas. What has no approved translation stays as written.
  */
  const map = language?.map ?? null
  const fields = useMemo(() => (compatTheme && map ? compatFields(compatTheme) : null), [compatTheme, map])
  const sections = useMemo(
    () => (fields && map ? (localizeSections(ownSections as unknown as SectionInstance[], map, fields.fieldsOf, fields.blockFieldsOf, { approvedOnly: true, fresh: true }) as unknown as StoredSection[]) : ownSections),
    [ownSections, fields, map],
  )
  /*
    IN THE MARKET PREVIEWED: every product's prices and its variants' in the
    market's currency, and the shop's money format, by the functions the
    website converts with (lib/markets/compat-prices.ts). The cart, the
    drawer and the theme's money filter all read these.
  */
  const markets = props.markets ?? null
  const pricing = markets?.pricing ?? null
  const inPreview = useMemo(() => {
    if (!map && !pricing) return null
    return (c: ProductCard): ProductCard => {
      const card = map ? inLanguage(c, map) : c
      return pricing ? ({ ...card, ...("price_cents" in card ? { price_cents: shownCents(card.price_cents, pricing) } : {}), settings: compatPrices(card.settings as unknown as Record<string, unknown>, pricing) } as unknown as ProductCard) : card
    }
  }, [map, pricing])
  const products = useMemo(() => (inPreview ? props.products.map(inPreview) : props.products), [props.products, inPreview])
  const catalog = useMemo(() => (inPreview && props.catalog ? props.catalog.map(inPreview) : props.catalog), [props.catalog, inPreview])
  /* Each collection's own title and description, and its products as the cards above, in a language with no currency change too (as the website: compat.ts). */
  const collections = useMemo(
    () => (inPreview ? props.collections.map((c) => {
      const words = map ? compatCollectionIn(c, map) : c
      return c.products ? { ...words, products: (c.products as unknown as ProductCard[]).map(inPreview) } : words
    }) as CollectionLike[] : props.collections),
    [props.collections, map, inPreview],
  )
  const menus = useMemo(() => (map ? localizeMenus(props.menus as never, map, { approvedOnly: true }) as CompatCanvasProps["menus"] : props.menus), [props.menus, map])
  /*
    THE THEME'S LANGUAGE AND COUNTRY SELECTORS list what the website's do
    (lib/markets/compat.ts localizeCompatSite): every published language,
    and every country with the currency it sees prices in. A store that
    never saved Markets and languages: the theme's own language, alone.
  */
  const ownLanguage = compatTheme?.language ?? "en"
  const i18nKey = JSON.stringify([language?.locale, language?.defaultLanguage, language?.languages, markets?.saved, markets?.defaultLanguage, markets?.languages, markets?.country, markets?.countries.length, markets?.countries.map((c) => c.currency).join(""), ownLanguage])
  /* The theme's own words (`| t`) as the store translated them (tw:<key>), as the website hands them over (compat.ts). By what they say, so a theme setting changed under a finger does not draw the page again. */
  const themeWords = useMemo(() => (compatTheme && map ? compatThemeWords(compatTheme.defaultWords(), map) : {}), [compatTheme, map])
  const uiWords = useMemo(() => compatUiWords(map), [map])
  const themeWordsKey = JSON.stringify([themeWords, uiWords])
  const i18n = useMemo((): SiteI18n | undefined => {
    const where = markets ? { countries: markets.countries, ...(markets.country ? { country: markets.country } : {}) } : {}
    if (markets && !markets.saved) return { locale: ownLanguage, defaultLanguage: ownLanguage, languages: [ownLanguage], ...where }
    /* And Storelib's own words (Translate › Shop words), for Storelib Reviews' section, blocks and widgets, as the website hands them (compat-fields.ts compatUiWords). */
    const translated = { ...(Object.keys(themeWords).length ? { words: themeWords } : {}), ...(Object.keys(uiWords).length ? { uiWords } : {}) }
    if (markets) return { locale: language?.locale ?? markets.defaultLanguage, defaultLanguage: markets.defaultLanguage, languages: markets.languages.length ? markets.languages : [markets.defaultLanguage], ...where, ...translated }
    return language ? { locale: language.locale, defaultLanguage: language.defaultLanguage, languages: language.languages, ...translated } : undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i18nKey, themeWordsKey])
  /* Money written the market's way in the page's language, as the website writes it. */
  /* The store's own currency, which its cards are priced in (lib/website-builder/shop-products), as the live site says it (compat-site); a market converts from it. */
  const storeCurrency = pricing?.base || props.storeCurrency || (props.products[0] ?? props.catalog?.[0])?.settings.currency || SHOP_CURRENCY
  const shop = useMemo(() => compatShop({ name: shopName, currency: storeCurrency, moneyFormat: moneyFormatFor(storeCurrency, i18n?.locale ?? ownLanguage) }, pricing, i18n?.locale ?? ownLanguage), [shopName, storeCurrency, pricing, i18n?.locale, ownLanguage])

  /*
    BY WHAT THEY HOLD, NOT BY WHICH OBJECT. The editor makes its menus again
    from the page on every edit, and a new object here drew the whole page
    again for every letter typed into a heading: the frame reloaded under the
    person typing, and the last letter went to the page being thrown away.
  */
  const productId = props.productId ?? null
  const pageKeys = props.pageKeys
  /*
    A REVIEWS WIDGET ON THE PAGE draws the store's own reviews and the saved
    look it names (lib/reviews/widgets), as the Storelib canvas does
    (use-canvas-reviews.ts); without one the canvas keeps its sample reviews.
    So does a product page (the theme's own rating block and Storelib
    Reviews' blocks read the product's real stars, lib/storelib-theme/
    compat/theme.ts), the Storelib Reviews section, and a page holding a
    reviews app's block anywhere.
  */
  /*
    The product the page is drawn about (pageFor below): the one picked, else
    the shop's first. Round BC: the reviews were asked for the picked one
    only, so a product page opened before any product was picked read the
    shop's reviews with no product in them, and Star rating said "No reviews
    yet" over a product that has some.
  */
  const reviewsProductId = templateOfPage(pageKey).template === "product" ? (productId ?? products[0]?.id ?? null) : null
  const wantsReviews = reviewsProductId !== null || props.sections.some((s) => s.type === REVIEW_WIDGET_SECTION_TYPE || s.type === REVIEWS_SECTION_TYPE || holdsReviewsBlock(s.blocks))
  const canvasReviews = useCanvasReviews(wantsReviews, reviewsProductId)
  const reviewsRef = useRef(canvasReviews)
  reviewsRef.current = canvasReviews
  /*
    THE WEBSITE'S BLOG (lib/site-blog), on the Blog and Post templates and on
    a page with a featured blog section: its real posts, or Storelib's sample
    posts while it has none (lib/storelib-theme/compat/canvas-blog.ts).
  */
  const sectionTypesKey = props.sections.map((s) => s.type).join(",")
  const blogWanted = useMemo(() => {
    const types = compatTheme
      ? props.sections.flatMap((s) => {
          const list = (compatTheme.schemaOf("sections", s.type) as { settings?: unknown }).settings
          return Array.isArray(list) ? list.map((x) => String((x as { type?: unknown } | null)?.type ?? "")) : []
        })
      : []
    return wantsCanvasBlog(templateOfPage(pageKey).template, types)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compatTheme, pageKey, sectionTypesKey])
  const canvasBlog = useCanvasBlog(installId, blogWanted)
  const blogKey = canvasBlog ? `${canvasBlog.settings.handle}:${canvasBlog.listing.posts.map((p) => `${p.id}@${p.updatedAt}`).join(",")}:${canvasBlog.post?.id ?? ""}` : ""
  const blogRef = useRef(canvasBlog)
  blogRef.current = canvasBlog
  const dataKey = JSON.stringify([products, catalog, collections, menus, shop, pageKeys])
  const dataRef = useRef({ products, catalog, collections, menus, shopName, pageKeys, shop })
  dataRef.current = { products, catalog, collections, menus, shopName, pageKeys, shop }
  /*
    THE PRODUCT PAGE'S VARIANTS, AS THE LIVE SITE DRAWS THEM. The cards are
    the shop's list copy; what is true now about each variant (on sale or
    archived, its option values, sold out, how many are left, Limit sales,
    a download's sales limit, Continue selling, the SKU, where it can be
    picked up) is read for the product the page shows by the very read the
    live site's loader makes (lib/storelib-theme/compat/product-facts-
    server.ts, through app/api/website-builder/products ?facts=1), and read
    again when the builder comes back into view, after a change in
    Products. "Only 3 left" follows Website settings › Commerce, as on the
    live site.
  */
  const showLeft = siteCommerce(settings).showStockLeft
  const [stock, setStock] = useState<{ id: string; facts: PageFacts; offers?: unknown } | null>(null)
  useEffect(() => {
    if (pageKey !== "product") return
    const { products, catalog } = dataRef.current
    const card = (productId ? products.find((p) => p.id === productId) ?? catalog?.find((p) => p.id === productId) : null) ?? products[0] ?? null
    if (!card) return
    let alive = true
    const read = () =>
      fetch(`/api/website-builder/products?id=${encodeURIComponent(card.id)}&facts=1`, { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<{ facts?: PageFacts | null; offers?: unknown }>) : null))
        .then((d) => {
          if (!alive || !d?.facts) return
          /* With what the page offers with the product, as the live page has it (product.metafields.storelib.offers). */
          const next = { id: card.id, facts: d.facts, ...(d.offers && typeof d.offers === "object" ? { offers: d.offers } : {}) }
          setStock((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
        })
        .catch(() => {})
    void read()
    const again = () => {
      if (document.visibilityState === "visible") void read()
    }
    document.addEventListener("visibilitychange", again)
    window.addEventListener("focus", again)
    return () => {
      alive = false
      document.removeEventListener("visibilitychange", again)
      window.removeEventListener("focus", again)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey, productId, dataKey])
  /* And the blog's posts (useCanvasBlog): a page is drawn again when they arrive or change. */
  const stockKey = `${stock ? `${JSON.stringify(stock)}:${showLeft}` : ""}${blogKey ? `|blog:${blogKey}` : ""}`
  /* The page a key draws, as the canvas draws it: the one in front (`page`), or one drawn ahead out of sight (KEPT PAGES). */
  const pageFor = (pageKey: string, productId: string | null): CompatPage => {
    const { products, catalog, collections, menus, pageKeys, shop } = dataRef.current
    const { template, suffix } = templateOfPage(pageKey)
    const picked = productId ? products.find((p) => p.id === productId) ?? catalog?.find((p) => p.id === productId) : null
    const found = picked ?? products[0] ?? null
    const factsOnly = found && stock && stock.id === found.id ? (withPageFacts(found as unknown as { id: string; settings: Record<string, unknown> }, { ...stock.facts, showLeft }) as unknown as ProductCard) : found
    /* product.metafields.storelib.offers, the same JSON as the live product page's (lib/offers/offers-public.ts). */
    const facted = factsOnly && stock?.offers && stock.id === factsOnly.id ? ({ ...factsOnly, settings: offersOnCanvas(factsOnly.id, { ...factsOnly.settings, storelib_offers: stock.offers } as unknown as Record<string, unknown>, shop.currency, !!pricing) } as unknown as ProductCard) : factsOnly
    /* The facts carry each variant's option values as saved: put in the language previewed again, as the live page's product is after its facts (compat.ts card). */
    const sample = facted && facted !== found && map ? ({ ...facted, settings: localizeOptions(facted.settings, map, { approvedOnly: true, fresh: true }) } as ProductCard) : facted
    const firstCollection = collections[0] ?? null
    const blogPart = canvasBlogPage(blogRef.current, template)
    const path = blogPart.path ?? (pageKey === "home" ? "/" : pageKey === "product" ? (sample ? String(sample.settings.url) : "/products/sample") : pageKey === "collection" ? `/collections/${firstCollection?.handle ?? "all"}` : `/pages/${pageKey}`)
    return {
      template,
      suffix,
      path,
      designMode: true,
      /* The theme is told it is on the website, so its own motion plays as there (THE THEME MOVES AS ON THE WEBSITE, at the top of this file). */
      themeDesignMode: false,
      host: "",
      /* The page's canonical is the website's (round 25): a theme resolving its own same page links against <link rel="canonical"> (Materia's section links) read the builder's address from it in a frame with no origin. */
      ...canonicalOf(props.siteUrl),
      products,
      pickable: catalog,
      collections,
      menus,
      pageKeys: pageKeys ? [...pageKeys] : undefined,
      shop,
      i18n,
      /* The builder's own cart (canvasCarts), so the cart page and a drawer drawn again show what was added. */
      cart: cartLines({ products }, canvasCarts.get(installId)?.cart ?? []),
      cartOffers: (canvasCarts.get(installId)?.cart.length ?? 0) > 0 ? (canvasOffers.get(installId) ?? null) : null,
      /* A product page is drawn about the product opened, a collection page about the first collection, as Shopify's editor does. */
      product: template === "product" ? sample : null,
      collection: template === "collection" ? firstCollection ?? { id: "all", title: "Products", handle: "all", url: "/collections/all", products, products_count: products.length } : null,
      ...(reviewsRef.current ? { reviews: reviewsRef.current } : {}),
      search: template === "search" ? { terms: sample ? String(sample.settings.title).split(" ")[0] : "", results: products.slice(0, 8), performed: true } : null,
      pageObject: template === "page" ? { title: pageKey.replace(/-/g, " ").replace(/^./, (x) => x.toUpperCase()), content: "", handle: pageKey, url: `/pages/${pageKey}` } : null,
      ...(blogPart.siteBlog ? { siteBlog: blogPart.siteBlog } : {}),
      ...(blogPart.blogData ? { blogData: blogPart.blogData, title: template === "article" ? String(blogPart.blogData.article?.title ?? "") || undefined : String(blogPart.blogData.blog.title ?? "") || undefined } : {}),
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const page = useMemo((): CompatPage => pageFor(pageKey, productId), [pageKey, dataKey, productId, stockKey, i18n, canvasReviews])
  const pageRef = useRef(page)
  pageRef.current = page
  useEffect(() => {
    setShownCompatPage(page)
  }, [page])

  /*
    THE ACCOUNT PAGES, IN THE CANVAS. The header's account link opens
    /account/login (or /account, /account/register) here, drawn by the theme
    as the website draws it (site.ts canvasAccountPage), so it can be seen
    and styled. They are not pages of the builder's own: this page stays the
    one being edited, and any other link, or another page picked, leaves.
    Sending a form on them says sign in works on the live site.
  */
  const [accountPath, setAccountPath] = useState<string | null>(null)
  const accountRef = useRef(accountPath)
  accountRef.current = accountPath
  useEffect(() => setAccountPath(null), [pageKey, productId])

  /*
    ═══════════════════════════════════════════════════════════════════════
     DRAWN ONCE, THEN CHANGED IN PLACE, AND NEVER BLANK
    ═══════════════════════════════════════════════════════════════════════
    Every change to the theme's settings, the shop's data or the page's
    shape (a section added, moved, removed, hidden) draws the page again
    here, as text, and compares it with the page on screen (docShape). What
    differs is sent to the page and changed there: the theme's inline
    styles, the attributes on <html> and <body>, sections swapped, added,
    taken away or moved. The frame does not load again, so it keeps its
    scroll, its open menus and its pictures.

    Only a page whose skeleton changed (a different stylesheet, the layout
    drawn otherwise), or another page, is loaded again, and then BEHIND the
    one on screen: the new frame loads under it, and takes the old one's
    place once it is drawn and its pictures are in. The canvas never shows
    an empty frame.
  */
  const shape = shapeOf(sections)
  const sectionsRef = useRef(sections)
  sectionsRef.current = sections
  /* Which page is drawn, in which files: a different one is always loaded again. */
  /* Which page it is (the address a visitor would be on), then which files it is drawn from (a file added or taken away is loaded again). */
  const pageIdFor = (pageKey: string, productId: string | null, account: string | null) => `${installId}:${langCode}:${pageKey}:${pageKey === "product" ? productId ?? "" : ""}:${account ?? ""}`
  const docKeyFor = (pageKey: string, productId: string | null, account: string | null) => `${pageIdFor(pageKey, productId, account)}|${rows ? pageFilesShape(rows) : 0}:${sources === undefined ? "" : pageFilesShape(sources)}`
  const docKey = docKeyFor(pageKey, productId, accountPath)
  /* What a page drawn now is drawn with besides its sections (themeId, above). */
  const stamp = `${themeId(compatTheme)}|${dataKey}|${stockKey}|${props.siteUrl ?? ""}`
  const stampRef = useRef(stamp)
  stampRef.current = stamp
  const canvasSite = (): SiteData => {
    const { products, catalog, collections, menus } = dataRef.current
    const blog = canvasBlogSource(blogRef.current)
    const site: SiteData = { creatorId: "", theme: compatTheme!, pages: canvasPages(compatTheme!, pageKey, sectionsRef.current), products, pickable: catalog, collections, menus, shop: pageRef.current.shop, host: "", ...canonicalOf(props.siteUrl), designMode: true, themeDesignMode: false, i18n }
    return blog ? { ...site, blog } : site
  }
  /* What the canvas adds to a page it draws: its scroll put back, the site's address, the bridge. */
  const drawExtra = (ahead?: CompatPage): Pick<DrawOptions, "extraHead" | "extraBodyEnd"> => {
    const restore = `<script data-sl-own>(function(){var y=${ahead ? 0 : Math.round(scrollY.current)};if(y>0)addEventListener("load",function(){scrollTo(0,y)})})();</script>`
    let site = ""
    try {
      site = props.siteUrl ? new URL(props.siteUrl).origin : ""
    } catch {
      site = ""
    }
    return { extraHead: "<style data-storelib-gutter>html{scrollbar-gutter:stable}</style>", extraBodyEnd: `<script>window.__slSite=${JSON.stringify(site).replace(/</g, "\\u003c")};window.__slInspect=${inspecting.current ? "true" : "false"};${CANVAS_BRIDGE}</script>${restore}` }
  }
  /* `ahead`: a page drawn out of sight (KEPT PAGES): its own page, at its top, never an account page. `done`: the page already drawn with drawExtra() as it is now (prepareDraw). */
  const draw = (list: StoredSection[], ahead?: CompatPage, done?: DrawnPage) => {
    const drawnPage = ahead ?? page
    const extra = drawExtra(ahead)
    const account = !ahead && accountPath ? canvasAccountPage(canvasSite(), accountPath, extra) : null
    const drawn = account ?? done ?? drawPage(compatTheme!, drawnPage, list, { scripts: true, ...extra })
    /* A section that left a <template> or a <textarea> open is closed where it ends (lib/storelib-theme/compat/seal.ts), and said, so it is found from the log rather than from a blank footer. */
    if (!account) reportSealed("compat-canvas", (drawn as { errors?: Record<string, string[]> }).errors)
    /* Before anything of the theme's: its scripts read storage on their first line, and may ask for the cart as they start. CANVAS_SHOWN says when the page has painted its first screen. */
    const seed = `<script>window.__slPath=${JSON.stringify(account?.path ?? drawnPage.path).replace(/</g, "\\u003c")};window.__slSeed=${JSON.stringify(canvasStorage.get(installId) ?? {}).replace(/</g, "\\u003c")};</script>`
    /* No safe-area inset in the canvas: it reaches no edge of the phone (canvas-network.ts, canvasInsets). */
    /* CANVAS_SHEET_GUARD first of all (lib/storelib-theme/compat/sheet-guard.ts): a stylesheet of the theme's that does not answer holds the bridge at the end of the page for SHEET_WAIT_MS at most, never for good. */
    /* A deferred file a section writes, once however many copies of the section the page holds, as the live site runs it (round 82, script-order.ts deferredOnce). */
    return markDrawnStyles(canvasInsets(deferredOnce(drawn.html).html).replace(/<head\b[^>]*>/i, (m) => `${m}${CANVAS_SHEET_GUARD}${seed}${CANVAS_HEAD}${CANVAS_SHOWN}`))
  }

  /*
    `page`: which page of the builder it draws (`${pageKey}|${productId}`), said to the editor when it comes to the front.
    `stamp`: what it was drawn with besides its sections (above); `account`: an account page (never kept); `ahead`: drawn ahead, never yet shown.
  */
  type Slot = {
    n: number; key: string; page: string; html: string; shape: DocShape; drawnFrom: Map<string, string>; ready: boolean; loaded: boolean; stamp: string; account: boolean; ahead?: boolean
    /** A section's markup as Liquid last drew it alone (syncSlot), by id: what a template is checked against. */
    realHtml?: Map<string, string>
    /** A section shown from its template while a finger is down, by id: the version shown. */
    liveShown?: Map<string, string>
    /** Sections whose drawing the frame holds as shape.sections has it: a change to one is sent as a cut. */
    sent?: Set<string>
    /** A section last drawn from a template: which, for what value, and the drawing. */
    liveFill?: Map<string, { t: LiveTemplate; value: unknown; html: string }>
    /** The whole page as last sent to the frame (its first drawing when unset; null when not known): what a drawing while a finger is down is compared with. */
    lastHtml?: string | null
    /** How many documents the frame has loaded: a second is the page having left the canvas (A PAGE THAT LEFT, onFrameLoad). */
    loads?: number
    /** A link the theme's own script took (a page transition): where the page is about to go, said while it could still be heard. */
    taken?: { href: string; chrome: boolean; at: number }
    /** Sections swapped into this page since it loaded: each one started the theme's code for it again (A PAGE WORN BY EDITS). */
    swapped?: number
    /** Drawn again from nothing once the finger is up and the changes stop (A PAGE WORN BY EDITS). */
    freshDue?: boolean
  }
  const [slots, setSlots] = useState<Slot[]>([])
  /* The theme's first page has painted (its pictures in, or a moment after it is ready): the placeholder over it fades. */
  const [painted, setPainted] = useState(false)
  const paintedRef = useRef(painted)
  paintedRef.current = painted
  const onPainted = useRef(props.onPainted)
  onPainted.current = props.onPainted
  const shown = painted && slots.length > 0
  /* A failure is said over the canvas, so the editor's own loader steps aside for it as it does for a page. */
  const stuck = failure !== null || themeUnreadable
  /*
    One frame after the page has been told it is shown (below), so its
    entrance is back at its start under the loader before the loader starts
    to fade, never put back in view.
  */
  useEffect(() => {
    if (!shown && !stuck) return
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => onPainted.current?.()) })
    return () => cancelAnimationFrame(id)
  }, [shown, stuck])
  const slotsRef = useRef<Slot[]>([])
  slotsRef.current = slots
  const frames = useRef(new Map<number, HTMLIFrameElement>())
  const counter = useRef(0)
  /* THE CANVAS ON A SITE OF ITS OWN: each frame's shell address (null: srcdoc), fixed once per frame, the page it is to be sent, and whether it was. */
  const relayUrls = useRef(new Map<number, string | null>())
  const relayDocs = useRef(new Map<number, string>())
  const relayDelivered = useRef(new Set<number>())
  const relayFor = (n: number): string | null => {
    if (!relayUrls.current.has(n)) {
      const pass = CANVAS_ORIGIN ? draftAssetPassOf(installId) : undefined
      relayUrls.current.set(n, CANVAS_ORIGIN && pass && typeof window !== "undefined" ? canvasFrameUrl(CANVAS_ORIGIN, installId, pass, window.location.origin) : null)
    }
    return relayUrls.current.get(n) ?? null
  }
  /* The shell is there (it said so, or its frame loaded): the page is sent to it, once. */
  const deliverRelay = (n: number) => {
    if (relayDelivered.current.has(n)) return
    const win = frames.current.get(n)?.contentWindow
    const html = relayDocs.current.get(n)
    if (!win || html === undefined || !relayed.has(win)) return
    relayDelivered.current.add(n)
    relayDocs.current.delete(n)
    sendTo(win, { storelib: 1, type: "doc", html, base: document.baseURI })
  }
  const front = () => slotsRef.current[0] ?? null
  const frontWindow = () => { const f = front(); return f ? frames.current.get(f.n)?.contentWindow ?? null : null }
  /*
    A THEME SETTING THAT CHANGED, SAID TO THE PAGE ONCE IT IS IN FRONT AND
    STILL (round 27). Drawn again for a theme setting, the page shows what is
    on screen at once (canvas-network.ts, instant), so a change to how its
    sections arrive (Materia's Animations) was never seen in the canvas.
    Once the page in front is the one drawn with the change, nothing is
    loading behind it, no finger is down and the canvas rests, it is told
    which settings changed ("theme-changed", canvas-bridge.ts), and a theme
    that listens (storelib:theme-change) can show it. Changes that come
    together are said together; one that never settles is dropped after 8s.
  */
  const themeNews = useRef<{ settings: Record<string, unknown>; timer: number } | null>(null)
  const noteThemeChange = (before: Record<string, unknown> | undefined, after: Record<string, unknown> | undefined) => {
    if (!before || !after) return
    const changed = changedCompatSettings(before, after)
    if (!Object.keys(changed).length) return
    const held = themeNews.current
    if (held) window.clearTimeout(held.timer)
    const settings = { ...(held?.settings ?? {}), ...changed }
    const started = performance.now()
    const tick = () => {
      const slot = front()
      const win = slot ? frames.current.get(slot.n)?.contentWindow ?? null : null
      const waiting = !slot || !win || !slot.ready || !slot.loaded || !!slotsRef.current[1] || isLive()
      if (waiting && performance.now() - started < 8000) { themeNews.current = { settings, timer: window.setTimeout(tick, 120) }; return }
      themeNews.current = null
      if (!waiting) void whenCanvasRests().then(() => { if (front() === slot) sendTo(win, { storelib: 1, type: "theme-changed", settings }) })
    }
    themeNews.current = { settings, timer: window.setTimeout(tick, 160) }
  }
  useEffect(() => () => { if (themeNews.current) window.clearTimeout(themeNews.current.timer) }, [])

  /* A page loaded behind the one on screen. */
  /*
    ═══════════════════════════════════════════════════════════════════════
     A PUSH'S PAGE IS DRAWN IN ONE TASK AND COMPARED IN ANOTHER (push lag, round 2)
    ═══════════════════════════════════════════════════════════════════════
    When the theme's files change, the page is drawn by Liquid and parsed to
    be compared with the one on screen. On a store theme's long page (Dawn,
    36 sections, scripts/check-editor-push-lag.mjs BIG_THEME_ZIP) each was
    about 200ms at a quarter speed, and together they were one task: a wheel
    turned in it waited for both. Now the drawing is one task and the parse
    the next, and a scroll that starts between them is waited out, so
    nothing a finger does waits behind more than one of them. drawAndPatch
    then finds both ready (preparedHtml, shapeFor) for the same sections,
    theme and page, and draws nothing again.
  */
  const drawnFor = useRef<{ theme: unknown; files: number; replace: number }>({ theme: null, files: 0, replace: 0 })
  const prepared = useRef<{ list: StoredSection[]; theme: unknown; page: CompatPage; inspect: boolean; html: string; shape: DocShape | null } | null>(null)
  const prepareDraw = async (gone: () => boolean) => {
    prepared.current = null
    /*
      Round 82: a task of its own, then the template's sections a stretch
      at a time (drawPageInTasks). It ran on in the task of the commit that
      asked for it (whenCanvasRests answers at once while nothing scrolls),
      and the whole page in one go: on the Materia clothing home page that
      was one task of about 2 s at open (scripts/check-editor-stress-r82.mjs
      PROFILE=1). Any change meanwhile (the sections, the theme, the page,
      the scroll the page is drawn to) and the stretches stop: the draw that
      follows is made the way it always was, in one go, from what is there.
    */
    await nextTask()
    await whenCanvasRests()
    if (gone()) return
    if (!compatTheme || accountPath || (props.filesVersion ?? 0) !== loadedVersion.current) return
    const list = sectionsRef.current
    const extra = drawExtra()
    const same = () => !gone() && sectionsRef.current === list && JSON.stringify(drawExtra()) === JSON.stringify(extra)
    let html: string
    try {
      const done = await drawPageInTasks(compatTheme, page, list, { scripts: true, ...extra }, async () => {
        await nextTask()
        await whenCanvasRests()
        return same()
      })
      if (!done || !same()) return
      html = draw(list, undefined, done)
    } catch {
      return
    }
    const p = { list, theme: compatTheme, page, inspect: !!inspecting.current, html, shape: null as DocShape | null }
    prepared.current = p
    await nextTask()
    await whenCanvasRests()
    if (gone() || prepared.current !== p) return
    p.shape = docShape(html)
    await nextTask()
    await whenCanvasRests()
  }
  /** The page drawn ahead for these sections, when nothing it was drawn with has changed since. */
  const preparedHtml = (list: StoredSection[]): string | null => {
    const p = prepared.current
    if (!p || p.list !== list || p.theme !== compatTheme || p.page !== page || p.inspect !== !!inspecting.current || accountPath) return null
    return p.html
  }
  /** The shape of a drawing, from the parse done ahead when it is this drawing; each parse is handed out once, since the caller may change it. */
  const shapeFor = (html: string): DocShape => {
    const p = prepared.current
    if (p && p.html === html && p.shape) {
      const s = p.shape
      p.shape = null
      return s
    }
    return docShape(html)
  }
  /*
    ═══════════════════════════════════════════════════════════════════════
     A SAVED SECTION FILE DRAWS ITS OWN SECTIONS, NOT THE PAGE (push lag, round 2)
    ═══════════════════════════════════════════════════════════════════════
    An agent saving one section file (Storelib AI, MCP, the agent API) drew
    the whole page by Liquid and parsed it to find what differed: on a
    store theme's long page about 400ms of the main thread at a quarter
    speed, for every file. When nothing changed but section files, and the
    theme's stylesheet and script bundles are the same with them, only the
    sections of those types on the page are drawn, alone, and swapped in
    place: the way a section's own setting is (syncSlot). Anything else (a
    snippet, the layout, an asset, a setting, the page's sections, a
    product page, a page still loading or one behind it, many sections at
    once, a page worn by edits) is drawn whole as before.
  */
  const drawnRows = useRef<Record<string, string> | null>(null)
  /* Files saved while a page was loading behind: drawn into it once it is in front. */
  const behindStale = useRef(false)
  const syncFileChange = (): boolean => {
    const was = drawnWith.current
    const slot = front()
    const before = drawnRows.current
    const now = rowsRef.current
    const win = frontWindow()
    if (!compatTheme || !was || !slot || !before || !now || !win || was.theme === compatTheme) return false
    if (slot.key !== docKey || !slot.ready || slotsRef.current[1] || accountPath || isLive() || stale.current) return false
    /* A fresh document asked for (theme code, a page rewritten whole, a pile of files) is drawn whole, behind. */
    if ((props.filesVersion ?? 0) !== loadedVersion.current || (props.replaceDocument ?? 0) > appliedReplace.current) return false
    const list = sectionsRef.current
    if (was.list !== list || was.page !== page || page.product || (settingsOfTheme.get(compatTheme) ?? drawSettingsRef.current) !== was.settings) return false
    /* Which files changed: only section files, the same set of files. */
    const types = new Set<string>()
    let count = 0
    for (const k in now) {
      count++
      if (before[k] === now[k]) continue
      const m = /^sections\/([a-z0-9_-]+)\.storelib$/.exec(k)
      if (!m || before[k] === undefined) return false
      types.add(m[1])
    }
    if (count !== Object.keys(before).length || types.size === 0) return false
    const theme = was.theme as CompatTheme
    if (theme.stylesheetBundle() !== compatTheme.stylesheetBundle() || theme.javascriptBundle() !== compatTheme.javascriptBundle()) return false
    const drawnType = (s: StoredSection) => compatTheme.typeOf(s.type)
    const mine = list.filter((s) => types.has(drawnType(s)) || types.has(s.type))
    const order = slot.shape.order.length
    if (mine.length >= MASSIVE_SWAP_MIN && mine.length * 2 >= order) return false
    if ((slot.swapped ?? 0) + mine.length >= WORN_SWAPS) return false
    let ctx: ReturnType<typeof pageContextFor>
    try {
      ctx = pageContextFor(compatTheme, page, list)
    } catch {
      return false
    }
    const drawn: { id: string; html: string; prev: string | undefined }[] = []
    for (const s of mine) {
      const group = s.group === "header" || s.group === "footer" ? s.group : undefined
      try {
        drawn.push({ id: s.id, html: canvasInsets(drawSection(compatTheme, ctx, s, sectionIndexIn(list, s), group).html), prev: slot.shape.sections.get(s.id) })
      } catch {
        return false
      }
    }
    for (const d of drawn) {
      if (d.prev !== d.html) {
        sendTo(win, { storelib: 1, type: "section", id: d.id, html: d.html, prev: d.prev })
        ;(slot.sent ??= new Set()).add(d.id)
      }
      slot.shape.sections.set(d.id, d.html)
      slot.realHtml?.set(d.id, d.html)
      slot.liveShown?.delete(d.id)
      slot.liveFill?.delete(d.id)
    }
    slot.swapped = (slot.swapped ?? 0) + drawn.length
    /* The whole page as drawn is not known now: a value under a finger is drawn whole the next time. */
    slot.lastHtml = null
    slot.stamp = stampRef.current
    drawnWith.current = { ...was, theme: compatTheme }
    drawnRows.current = now
    /* Counted where a probe can read it (scripts/check-editor-section-file-sync.mjs): the page was not drawn for this. */
    try { performance.mark("sl-section-file-sync") } catch { /* no User Timing: nothing to count */ }
    return true
  }
  /* `shape`: this drawing's, when the caller has just parsed it and will not use it again (a second parse of a long page was 60ms at a quarter speed). */
  const loadBehind = (html: string, key: string, list: StoredSection[], shape?: DocShape) => {
    const slot: Slot = { n: ++counter.current, key, page: `${pageKey}|${productId ?? ""}`, html, shape: shape ?? shapeFor(html), drawnFrom: new Map(list.map((s) => [s.id, JSON.stringify(s)])), ready: false, loaded: false, stamp: stampRef.current, account: !!accountPath }
    setSlots((prev) => (prev.length === 0 ? [slot] : [prev[0], slot]))
    /* One that never says it has loaded (a stalled script of the theme's, a message missed) still comes forward. */
    window.setTimeout(() => promote(slot.n), BEHIND_CAP_MS)
  }

  /*
    ═══════════════════════════════════════════════════════════════════════
     KEPT PAGES: A PAGE ALREADY LOADED IS NOT LOADED AGAIN (round 25)
    ═══════════════════════════════════════════════════════════════════════
    "Navigating between pages in the editor takes too long." Every page
    switch loaded a new frame, and a frame with no origin of its own keeps
    nothing it loads: measured, every one of the theme's stylesheets and
    scripts was asked for again on every switch (25 of them for a theme with
    Dawn's count), from the server, before the page could be shown, and the
    page left was thrown away when the next came forward.

    So the page left is KEPT, loaded, out of sight (KEEP_PAGES of them, the
    oldest let go first), and a page the pointer rests on a link to is drawn
    AHEAD the same way (`warm`, from the editor). Going to a kept page takes
    no request and no load: it comes forward the way a page behind does
    (scrolled to its top, settled, then the page left fades off it).

    Only a page that is exactly what a draw would give now: the same page,
    the same sections, the same theme, shop and stock (`stamp`). Anything
    else is drawn and loaded as before. Kept pages hear nothing but the
    answers to their own requests, and are let go when the theme changes.
  */
  const [kept, setKept] = useState<Slot[]>([])
  const keptRef = useRef<Slot[]>([])
  keptRef.current = kept
  const keepMax = () => (typeof window !== "undefined" && window.innerWidth < 768 ? KEEP_PAGES_PHONE : KEEP_PAGES)
  const keep = (slot: Slot) => setKept((prev) => [...prev.filter((x) => x.n !== slot.n && x.key !== slot.key), slot].slice(-keepMax()))
  /** Whether a frame holds exactly these sections, in this order. */
  const holds = (slot: Slot, list: StoredSection[]) => {
    if (slot.drawnFrom.size !== list.length) return false
    const drawn = [...slot.drawnFrom]
    return list.every((s, i) => drawn[i][0] === s.id && drawn[i][1] === JSON.stringify(s))
  }
  /** A kept page that is this page as a draw would give it now, brought behind the front to come forward. */
  const bringKept = (key: string, list: StoredSection[]): boolean => {
    const hit = keptRef.current.find((x) => x.key === key && x.stamp === stampRef.current && holds(x, list))
    if (!hit) return false
    hit.ahead = false
    setKept((prev) => prev.filter((x) => x.n !== hit.n))
    setSlots((prev) => (prev.length === 0 ? [hit] : [prev[0], hit]))
    const win = frames.current.get(hit.n)?.contentWindow
    sendTo(win, { storelib: 1, type: "select", ...select.current, scroll: false })
    /* Loaded already: put at its top and settled, then forward ("settled" below). Not yet: its own "loaded" does that. */
    if (hit.loaded) sendTo(win, { storelib: 1, type: "scroll", top: 0, settle: true })
    window.setTimeout(() => promote(hit.n), BEHIND_CAP_MS)
    return true
  }
  /* The theme, the shop or the stock changed: no kept page is the page a draw would give any more. */
  useEffect(() => {
    setKept((prev) => (prev.some((x) => x.stamp !== stamp) ? prev.filter((x) => x.stamp === stamp) : prev))
  }, [stamp])
  /* A page the pointer rests on a link to, drawn ahead out of sight. Not before the first page is shown, never a product page or the page in front. */
  const warm = props.warm ?? null
  useEffect(() => {
    if (!warm || !compatTheme || !paintedRef.current || warm.pageKey === pageKey || warm.pageKey === "product") return
    const key = docKeyFor(warm.pageKey, null, null)
    if (slotsRef.current.some((x) => x.key === key)) return
    /* In the language previewed, as the page in front is (`sections`, above). */
    const list = fields && map ? (localizeSections(warm.sections as unknown as SectionInstance[], map, fields.fieldsOf, fields.blockFieldsOf, { approvedOnly: true, fresh: true }) as unknown as StoredSection[]) : warm.sections
    if (keptRef.current.some((x) => x.key === key && x.stamp === stampRef.current && holds(x, list))) return
    /*
      ON A SLOW CONNECTION OR WHEN THE BROWSER IS BUSY (round BC). Drawing a
      page ahead is a whole page of the theme drawn here and loaded out of
      sight, its scripts run in this process: on a connection that asks to
      save data, or a slow one, it is not done; otherwise it waits until the
      browser has a moment, never in the middle of a gesture.
    */
    /* Save-Data, 2g, 3g, or a small device: a hidden page runs the theme's scripts in this process, which is the canvas stuttering. The page is drawn when it is opened. */
    if (editorSpares()) return
    const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void }
    const ahead = () => {
      if (isLive() || slotsRef.current.some((x) => x.key === key)) return
      let html: string
      try {
        html = draw(list, pageFor(warm.pageKey, null))
      } catch {
        return
      }
      keep({ n: ++counter.current, key, page: `${warm.pageKey}|`, html, shape: docShape(html), drawnFrom: new Map(list.map((s) => [s.id, JSON.stringify(s)])), ready: false, loaded: false, stamp: stampRef.current, account: false, ahead: true })
    }
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(ahead, { timeout: 1500 })
      return () => w.cancelIdleCallback?.(id)
    }
    const t = window.setTimeout(ahead, 300)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warm, compatTheme])

  /*
    ═══════════════════════════════════════════════════════════════════════
     WHILE A FINGER IS DOWN, THE PAGE IS DRAWN AS OFTEN AS IT CAN BE, NOT MORE
    ═══════════════════════════════════════════════════════════════════════
    A theme setting draws the whole page again, and on a large theme that is
    tens of milliseconds of the builder's main thread (Horizon's home page,
    C1 in the audit). Asked once per value of a drag, the drawing queued
    behind itself and the thumb stuttered behind the finger. So during a
    gesture only the newest page is drawn, and the next draw waits for the
    next frame and for as long as the last one took: the page follows the
    finger at the rate the device can draw it, and a value overtaken before
    it was drawn is never drawn at all. Outside a gesture nothing waits.
  */
  const redraw = useRef<{ run: (() => void) | null; timer: number; frame: number; nextAt: number }>({ run: null, timer: 0, frame: 0, nextAt: 0 })
  const runRedraw = (run: () => void) => {
    const r = redraw.current
    const t0 = performance.now()
    try { run() } finally {
      const cost = performance.now() - t0
      r.nextAt = performance.now() + cost
    }
  }
  const cancelRedraw = () => {
    const r = redraw.current
    r.run = null
    if (r.timer) { clearTimeout(r.timer); r.timer = 0 }
    if (r.frame) { cancelAnimationFrame(r.frame); r.frame = 0 }
  }
  const scheduleRedraw = (run: () => void) => {
    const r = redraw.current
    r.run = run
    if (r.timer || r.frame) return
    const go = () => {
      r.frame = requestAnimationFrame(() => {
        r.frame = 0
        const next = r.run
        r.run = null
        if (next) runRedraw(next)
      })
    }
    const wait = r.nextAt - performance.now()
    if (wait > 1) r.timer = window.setTimeout(() => { r.timer = 0; go() }, wait)
    else go()
  }
  useEffect(() => () => cancelRedraw(), [])

  /*
    THE FIRST PAGE IS DRAWN ONCE, WITH THE SHOP IN IT. The product cards
    come from their own request, and a page drawn before they arrived was
    drawn again when they did: a second page loaded behind the first while
    it was still appearing, or its product sections swapped out a moment
    after it had landed. The first page waits for them (dataReady), never
    longer than DATA_WAIT_MS once the theme itself can be drawn.
  */
  const [dataWaitOver, setDataWaitOver] = useState(false)
  const holdForData = props.dataReady === false && !dataWaitOver && slots.length === 0
  useEffect(() => {
    if (!compatTheme || !holdForData) return
    const t = window.setTimeout(() => setDataWaitOver(true), DATA_WAIT_MS)
    return () => window.clearTimeout(t)
  }, [compatTheme, holdForData])

  useEffect(() => {
    if (!compatTheme || holdForData) return
    /* A theme value written from the page's template: the page is not drawn for it until the release's commit (applyLiveTheme). */
    if (held && isLive()) { cancelRedraw(); return }
    const run = () => drawAndPatch()
    if (isLive()) { scheduleRedraw(run); return }
    cancelRedraw()
    // Drawing Liquid and parsing a whole document are main-thread work. The
    // file request may finish after the editor's own scroll-rest check.
    let cancelled = false
    /* The theme's files changed (a push, an agent, Storelib AI): drawn and compared in tasks of their own (prepareDraw), not in one. */
    const fromFiles = drawnFor.current.theme !== compatTheme || drawnFor.current.files !== (props.filesVersion ?? 0) || drawnFor.current.replace !== (props.replaceDocument ?? 0)
    drawnFor.current = { theme: compatTheme, files: props.filesVersion ?? 0, replace: props.replaceDocument ?? 0 }
    void whenCanvasRests().then(async () => {
      if (cancelled) return
      /* One saved section file: its own sections drawn and swapped, the page not drawn (syncFileChange). */
      if (fromFiles && syncFileChange()) return
      /*
        A PAGE BEHIND THE ONE ON SCREEN (a stylesheet an agent saved, say),
        loading, or loaded and waiting for a scroll to rest before it comes
        forward, is not drawn again for each file saved meanwhile (push lag,
        round 2): every save threw it away and loaded another, so on a store
        theme the page behind never came forward while an agent kept
        writing. The files saved meanwhile are drawn into it once it has come
        forward (behindStale, below). A fresh document asked for again still
        is one.
      */
      if (fromFiles && slotsRef.current[1] && (props.replaceDocument ?? 0) <= appliedReplace.current && (props.filesVersion ?? 0) === loadedVersion.current) {
        behindStale.current = true
        return
      }
      if (fromFiles) await prepareDraw(() => cancelled)
      if (!cancelled) runRedraw(run)
      /* What was drawn ahead is let go once used, or not: it is a whole page of text. */
      prepared.current = null
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compatTheme, page, shape, docKey, accountPath, attempt, holdForData, props.replaceDocument, props.filesVersion, filesAt])

  /* A change arrived for the page in front while it was loading: drawn again and sent to it when it is ready. */
  const stale = useRef(false)
  /* A change to the theme's start-up scripts waiting for the changes to stop (A SETTING THE THEME'S JAVASCRIPT READS AT START, below). */
  const scriptsTimer = useRef(0)
  /* A page worn by edits waiting for them to stop (A PAGE WORN BY EDITS, below). */
  const freshTimer = useRef(0)
  useEffect(() => () => window.clearTimeout(freshTimer.current), [])
  const scriptsDue = useRef(false)
  /* The page drawn now and compared with the one on screen; what differs is sent to it. Reads everything it needs when it runs. */
  const drawAndPatch = (opts?: { fresh?: boolean }) => {
    if (!compatTheme) return
    /* A push's files are still on their way: the page on screen stays, and the draw that follows uses the files that arrived. */
    if ((props.filesVersion ?? 0) !== loadedVersion.current) return
    stale.current = false
    /* An account page wears only this page's header, footer and overlay: those are the sections it can take a change to. */
    const list = accountPath ? sectionsRef.current.filter((s) => s.group === "header" || s.group === "footer" || s.group === "overlay") : sectionsRef.current
    /* Another page opens at its top, as a page of the website does: not where the page it replaces was scrolled to. */
    /*
      Not when only its files changed (round 1022): a file the theme gained
      or lost (a push, an agent, a save that adds one) loads the same page
      again, where it was scrolled to. It was taken for another page, and
      the canvas came back at the top a few seconds after the change.
    */
    if (front() && front()!.key.split("|")[0] !== pageIdFor(pageKey, productId, accountPath)) scrollY.current = 0
    /* Another page, kept loaded as it would be drawn now: brought forward, nothing drawn or loaded (KEPT PAGES). */
    if (front() && front()!.key !== docKey && !accountPath && slotsRef.current[1]?.key !== docKey && bringKept(docKey, list)) return
    if (!isLive()) {
      const before = drawnWith.current?.settings
      if (commitShown(list)) {
        /* Released: the value the finger left, said once more as committed. */
        const w = frontWindow()
        if (w && before && drawnWith.current) {
          tellSettings(w, before, drawnWith.current.settings, false)
          noteThemeChange(before, drawnWith.current.settings)
        }
        return
      }
    }
    /* A page that cannot be drawn this time leaves the one on screen as it is: never a blank canvas. */
    let html: string
    try {
      html = preparedHtml(list) ?? draw(list)
    } catch (e) {
      console.error("[compat-canvas] the page could not be drawn", e)
      reportLoadProblem("compat-canvas", e)
      /* With nothing on screen yet, that is said, with Try again; otherwise the page on screen stays. */
      if (!front()) setFailure("draw")
      /* Another page than the one on screen: the editor is told, so nothing beside the canvas says it is there (round 74). */
      else if (front()!.key.split("|")[0] !== pageIdFor(pageKey, productId, accountPath)) props.onPageFailed?.(`${pageKey}|${productId ?? ""}`)
      return
    }
    /* What the page on screen is now drawn with: a theme value under a finger is written from here (applyLiveTheme). */
    const settingsBefore = drawnWith.current?.settings
    drawnWith.current = { settings: settingsOfTheme.get(compatTheme) ?? drawSettingsRef.current, theme: compatTheme, page, list }
    if (!isLive() && front()?.key === docKey) noteThemeChange(settingsBefore, drawnWith.current.settings)
    drawnRows.current = rowsRef.current
    /* Said to the theme's code once the page has it (storelib:settings-change), on the same page only: another page is loaded with its settings. */
    const shownNow = front()
    const tell = (win: Window | null, live: boolean) => { if (win && settingsBefore && shownNow?.key === docKey) tellSettings(win, settingsBefore, drawnWith.current!.settings, live) }
    liveThemeShown.current = null
    overridesShown.current = null
    const now = front()
    if (!now) { loadBehind(html, docKey, list); return }
    /* A page worn by edits, drawn fresh now that they have stopped (A PAGE WORN BY EDITS). */
    if (opts?.fresh && now.key === docKey) { loadBehind(html, docKey, list); return }
    /*
      A PUSH OR AN AGENT, ONCE. The new page is drawn behind this one and
      takes its place when it is ready, so the theme's code starts clean.
      Swapping each section in place started that code again on top of the
      last start, and a run of pushes left the editor stuttering until it
      was reloaded. Under a finger the page still changes where the finger
      is; the fresh page follows when the finger lifts.
    */
    if ((props.replaceDocument ?? 0) > appliedReplace.current && now.key === docKey && !isLive()) {
      appliedReplace.current = props.replaceDocument ?? 0
      loadBehind(html, docKey, list)
      return
    }
    /*
      WHILE A FINGER IS DOWN, a drawing that differs from the last one only
      inside one <style> or one tag is sent as that change (live-draw.ts
      editBetween), which the frame writes where it is: the whole page parsed
      and compared for it was as long again as drawing it (95ms on Dawn at
      full speed). The page's shape is left as it was; the release's drawing
      is compared with it, and the frame finds the change already made.
    */
    const last = now.lastHtml === undefined ? now.html : now.lastHtml
    const liveWin = frontWindow()
    if (isLive() && now.key === docKey && now.ready && liveWin && typeof last === "string") {
      const c = cutBetween(last, html)
      if (!c) return
      const e = editBetween(last, html, c)
      if (e) {
        sendTo(liveWin, { storelib: 1, type: "edits", edits: [e], key: "" })
        now.lastHtml = html
        tell(liveWin, true)
        return
      }
    }
    const next = shapeFor(html)
    const plan = now.key === docKey ? planPatch(now.shape, next) : null
    const win = frontWindow()
    /*
      THE SAME PAGE, NOT READY YET: CHANGED WHEN IT IS. A change that came in
      while the page on screen was still loading (the shop's cards, the
      store's name) loaded a whole second copy of the page behind it, which
      then replaced the first as it was appearing: every picture asked for
      again, the entrance played again. It is sent to this page in place as
      soon as it says it is ready ("ready" below), before it is shown.
    */
    if (plan && !now.ready) {
      stale.current = true
      return
    }
    if (!plan || !win) {
      loadBehind(html, docKey, list, next)
      return
    }
    /*
      A SETTING THE THEME'S JAVASCRIPT READS AT START (round BC). The owner:
      a Display style switched in Theme settings, and the canvas showed it
      only after a reload. The theme printed it in a script of its layout
      (window.theme = { settings: ... }) that its JavaScript reads once, when
      the page starts, so writing the page in place changed nothing a
      visitor sees. The page is drawn again behind the one on screen, where
      it was scrolled to, as a reload would show it. Meanwhile the rest is
      written in place as before, and the frame is remembered as holding the
      scripts it started with: the page is drawn again once the changes stop
      for a moment (words typed into such a setting draw it once, not once a
      key) and the finger is up.
    */
    /*
      ONE CHOICE, SHOWN AT ONCE (round 13). The owner: Variant swatches ›
      Swatch fill switched between colour and variant image, and the canvas
      did not follow in real time. A choice (a select, a radio, a checkbox)
      is one value, with no next key on its way: the 400ms wait for the
      changes to stop, and the bridge's 700ms before a section whose script
      reads a data- attribute is drawn again, were time the canvas stood
      showing the old fill. Such a change is drawn behind now, and its
      sections are started again on the next frame.
    */
    const told = settingsBefore && !isLive() ? oneChange(settingsBefore, drawnWith.current!.settings) : null
    const choice = !!told && DISCRETE_SETTINGS.has(String(settingAt(compatTheme.settingsSchema, told.path)?.type ?? ""))
    if (plan.scripts && !isLive() && (scriptsDue.current || choice)) {
      scriptsDue.current = false
      window.clearTimeout(scriptsTimer.current)
      /* Said to the page on screen too: a theme that applies the value itself (storelib:settings-change) shows it in this frame, before the page behind comes forward. */
      tell(win, false)
      loadBehind(html, docKey, list, next)
      return
    }
    /*
      ═════════════════════════════════════════════════════════════════════
       A CHANGE TO EVERY SECTION, AND A PAGE WORN BY EDITS (round 13)
      ═════════════════════════════════════════════════════════════════════
      Each section swapped in place is announced to the theme's code
      (shopify:section:load), which starts again for it, and most store
      themes never take down what the last start made: a theme colour that
      every section prints swapped all of them, and ten such changes left
      the canvas with 103 IntersectionObservers, 11 timers and 11 scroll
      listeners where a fresh page has 2, 1 and 0, its slider rebuilt over
      itself and its hero drawn out of place ("scatter": 71% of the canvas
      differed from the same page loaded fresh; scripts/check-wb-stability-
      r13.mjs). Only a reload of the editor put it right.

      So a change that swaps most of the page (MASSIVE_SWAP_MIN) draws it
      again behind the one on screen, where it was scrolled to, and the new
      page takes its place once it is drawn: one clean start of the theme's
      code, never a jump. And a page that has taken many swaps since it
      loaded (WORN_SWAPS: a long session of edits) is drawn fresh the same
      way once the edits stop for a moment, so nothing builds up however
      long the editor stays open. Under a finger the page is changed in
      place as before, and drawn fresh after it lifts.
    */
    const massive = plan.swaps.length >= MASSIVE_SWAP_MIN && plan.swaps.length * 2 >= next.order.length
    if (massive && !isLive()) {
      loadBehind(html, docKey, list, next)
      return
    }
    now.swapped = (now.swapped ?? 0) + plan.swaps.length
    if (massive || now.swapped >= WORN_SWAPS) {
      now.freshDue = true
      window.clearTimeout(freshTimer.current)
      const n = now.n
      const fresh = () => {
        const slot = front()
        if (!slot || slot.n !== n || !slot.freshDue) return
        if (isLive() || slotsRef.current[1]) { freshTimer.current = window.setTimeout(fresh, FRESH_SETTLE_MS); return }
        slot.freshDue = false
        drawAndPatchRef.current({ fresh: true })
      }
      freshTimer.current = window.setTimeout(fresh, FRESH_SETTLE_MS)
    }
    if (plan.scripts) {
      next.scripts = now.shape.scripts
      window.clearTimeout(scriptsTimer.current)
      const settle = () => {
        /* Still under a finger: asked again, never drawn for nothing while it moves. */
        if (isLive()) { scriptsTimer.current = window.setTimeout(settle, SCRIPTS_SETTLE_MS); return }
        scriptsDue.current = true
        drawAndPatchRef.current()
        scriptsDue.current = false
      }
      scriptsTimer.current = window.setTimeout(settle, SCRIPTS_SETTLE_MS)
    }
    now.stamp = stampRef.current
    now.lastHtml = html
    if (plan.empty) { now.shape = next; tell(win, isLive()); return }
    /* With the markup it was drawn from, so the page can change only what differs (canvas-bridge.ts, morph). */
    for (const sw of plan.swaps) sendTo(win, { storelib: 1, type: "section", id: sw.id, html: sw.html, prev: now.shape.sections.get(sw.id), ...(choice ? { now: true } : {}) })
    if (Object.keys(plan.message).length) {
      /* A section new to the page comes with the text of the stylesheets it links, so it is never drawn without them (preview-styles.ts linkedSheets). */
      const added = Array.isArray(plan.message.order) ? (plan.message.order as { html?: string }[]).flatMap((x) => (x.html ? [x.html] : [])) : []
      const sheets = added.length ? linkedSheets(added, rowsRef.current, fixThemeCss) : {}
      sendTo(win, { storelib: 1, type: "patch", ...plan.message, ...(Object.keys(sheets).length ? { sheets } : {}) })
    }
    tell(win, isLive())
    now.shape = next
    for (const s of list) now.drawnFrom.set(s.id, jsonOf(s))
    for (const id of [...now.drawnFrom.keys()]) if (!list.some((s) => s.id === id)) now.drawnFrom.delete(id)
    /* Drawn with the page: what Liquid draws for each section alone is known again once it is drawn alone. */
    now.realHtml?.clear()
    now.liveShown?.clear()
    now.sent?.clear()
    now.liveFill?.clear()
    /* A page that changed behind this one is out of date too: drawn again from now. */
    if (slotsRef.current[1]) loadBehind(html, docKey, list)
  }

  const drawAndPatchRef = useRef(drawAndPatch)
  drawAndPatchRef.current = drawAndPatch

  /*
    ═══════════════════════════════════════════════════════════════════════
     A THEME VALUE UNDER A FINGER, WRITTEN WHERE THE PAGE PRINTS IT
    ═══════════════════════════════════════════════════════════════════════
    The owner, round 35: "adjustments and changes still have a lot of lag
    in the canvas, in the theme". A theme setting drew the whole page again
    through Liquid for each value, then parsed it to compare with the page
    on screen: on Dawn, 95ms and another 95ms at full speed, two values a
    second (scripts/check-compat-live-edit.ts, "theme spacing"). The page's
    template for the setting (live-draw.ts, learning and placesOf) is learned
    in the background from the first value, one drawing a task; from then
    on every value is the few places that print it, written by the frame
    (canvas-bridge.ts "edits"), and the page is drawn again once, by Liquid,
    when the finger lifts. A setting the template cannot follow is drawn as
    before.
  */
  const drawnWith = useRef<{ settings: Record<string, unknown>; theme: unknown; page: CompatPage; list: StoredSection[] } | null>(null)
  /* The Hover and focus stylesheet as last written while a finger is down (applyLiveTheme); the page drawn again lets go of it. */
  const overridesShown = useRef<string | null>(null)
  const drawSettingsRef = useRef(drawSettings)
  drawSettingsRef.current = drawSettings
  const themeTemplates = useRef(new Map<string, { at: string; t: LiveTemplate | null; places: Place[] | null }>())
  const themeLearning = useRef(new Set<string>())
  const liveThemeShown = useRef<{ key: string; value: unknown } | null>(null)
  /*
    CHECKED WHEN THE FINGER PAUSES. A template is checked against the value
    it was learned at, so a theme that branches on the value between two
    values a finger passes (Dawn prints its phone spacing raw below 24px and
    reduced above) can draw one the theme would not. When the values stop
    for a moment the page is drawn by Liquid for the value shown, out of
    sight, and a template that disagrees is put aside: the page is drawn by
    Liquid from then on. The release draws it by Liquid in any case.
  */
  const themeCheck = useRef(0)
  /*
    PACED BY WHAT A CHECK COSTS (round BC). Each check draws the section or
    the page by Liquid, the very drawing the template saves: on a slow
    device a slow drag pauses after nearly every value, and every pause drew
    it (a header on Dawn, 100 to 400ms with the CPU slowed 4x), so the
    editor stalled as often as without a template. A template's next check
    waits three times as long as its last one took, and none comes sooner
    than eight times that (and 800ms) after the last. The release draws by
    Liquid whatever the checks said.
  */
  const checkPace = useRef(new Map<string, { at: number; cost: number }>())
  const checkDelay = (key: string): number | null => {
    const p = checkPace.current.get(key)
    if (!p) return 160
    if (performance.now() - p.at < Math.max(800, p.cost * 8)) return null
    return Math.max(160, p.cost * 3)
  }
  const paced = (key: string, run: () => void) => {
    const t0 = performance.now()
    try { run() } finally { checkPace.current.set(key, { at: performance.now(), cost: performance.now() - t0 }) }
  }
  const pagePure = (files: Record<string, string>, values: Record<string, unknown>, drawnPage: CompatPage, list: StoredSection[]) => canvasInsets(drawPage(themeWith(files, values), drawnPage, list, { scripts: true }).html)
  const propsThemeRef = useRef(props.theme)
  propsThemeRef.current = props.theme
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const learnTheme = (key: string, at: string, base: Record<string, unknown>, path: LeafPath, value: unknown, drawnPage: CompatPage, list: StoredSection[]) => {
    const files = rowsRef.current
    if (themeLearning.current.has(key) || !files) return
    themeLearning.current.add(key)
    /* The page alone, as Liquid draws it with these settings: none of the builder's own scripts, which carry the scroll. */
    const pageWith = (values: Record<string, unknown>) => pagePure(files, values, drawnPage, list)
    const done = (t: LiveTemplate | null, places: Place[] | null) => {
      themeTemplates.current.set(key, { at, t, places })
      themeLearning.current.delete(key)
    }
    let steps: ReturnType<typeof learning> | null = null
    let step: IteratorResult<unknown, LiveTemplate | null> | null = null
    const next = () => {
      try {
        if (!steps) {
          steps = learning({ value, html: pageWith(base) })
          step = steps.next()
        } else if (step && !step.done) {
          step = steps.next(pageWith(withLeaf(base, path, step.value)))
        }
      } catch {
        done(null, null)
        return
      }
      if (step && step.done) {
        const t = step.value
        done(t, t ? placesOf(t, value) : null)
        return
      }
      window.setTimeout(next, 0)
    }
    window.setTimeout(next, 0)
  }
  /*
    ═══════════════════════════════════════════════════════════════════════
     A THEME VALUE THAT ONLY CSS READS (round 36)
    ═══════════════════════════════════════════════════════════════════════
    A setting printed only in the layout's own <style> blocks (Dawn's
    section spacing, its button radius, a colour scheme's colours) is drawn
    for each value as the layout alone, no section and no content
    (page.ts drawLayoutStyles), and the styles that changed go to the frame,
    which writes them into the rules on the page (canvas-bridge.ts "edits").
    Which settings those are is read from the theme's files, or from the
    page drawn with values the setting could take, once per setting, one
    drawing a task (lib/storelib-theme/compat/theme-css.ts). The page is held
    as it was drawn until the release's commit draws it by Liquid, and that
    drawing's styles are the ones already on screen, so nothing moves then.
  */
  /** `files`: the theme's files say only the layout's CSS reads it; otherwise the page drawn with values it could take said so. `drawn`: the layout's styles as the page on screen was drawn (for `base`); `shown`: as the frame shows them now. */
  type CssPlan = { at: string; ok: boolean; files: boolean; base: object | null; drawn: string[]; shown: string[] }
  const cssPlans = useRef(new Map<string, CssPlan>())
  const cssLearning = useRef(new Set<string>())
  /* The last value written as styles, for the release's commit (drawAndPatch, A COMMIT ALREADY ON SCREEN). */
  const cssShown = useRef<{ plan: CssPlan; base: NonNullable<typeof drawnWith.current>; path: LeafPath; value: unknown } | null>(null)
  const layoutStylesWith = (files: Record<string, string>, values: Record<string, unknown>, drawnPage: CompatPage, list: StoredSection[]) => drawLayoutStyles(themeWith(files, values), drawnPage, list)?.map(canvasInsets) ?? null
  /* Read from the theme's files there and then (once per set of files and page); tried with values in the background, one drawing a task, when the files do not say. */
  const learnCss = (key: string, at: string, base: NonNullable<typeof drawnWith.current>, path: LeafPath, value: unknown): CssPlan | null => {
    const files = rowsRef.current
    const theme = base.theme as CompatTheme | null
    if (cssLearning.current.has(key) || !files || !theme) return null
    const plan = (ok: boolean, fromFiles: boolean): CssPlan => ({ at, ok, files: fromFiles, base: null, drawn: [], shown: [] })
    let uses: SettingUses | null = null
    try { uses = usesOf(files, theme, base.page, base.list) } catch { uses = null }
    if (uses && onlyInCss(uses, path)) {
      const known = plan(true, true)
      cssPlans.current.set(key, known)
      return known
    }
    const probes = probeValues(settingAt(theme.settingsSchema, path), value)
    if (!probes?.length) {
      cssPlans.current.set(key, plan(false, false))
      return null
    }
    cssLearning.current.add(key)
    const done = (ok: boolean) => {
      cssPlans.current.set(key, plan(ok, false))
      cssLearning.current.delete(key)
    }
    /* The page drawn whole with the value it has, then with each the setting could take: only the layout's styles may differ. */
    const ahead: { page: { html: string; styles: string[] } | null } = { page: null }
    const steps: (() => boolean | null)[] = [() => {
      const styles = layoutStylesWith(files, base.settings, base.page, base.list)
      if (!styles) return false
      ahead.page = { html: pagePure(files, base.settings, base.page, base.list), styles }
      return null
    }]
    for (const probe of probes) {
      steps.push(() => {
        const values = withLeaf(base.settings, path, probe)
        const styles = layoutStylesWith(files, values, base.page, base.list)
        if (!styles || !ahead.page) return false
        return sameButStyles(ahead.page, { html: pagePure(files, values, base.page, base.list), styles }) ? null : false
      })
    }
    const next = () => {
      let r: boolean | null
      try { r = steps.shift()!() } catch { r = false }
      if (r === null && steps.length) window.setTimeout(next, 0)
      else done(r === null)
    }
    window.setTimeout(next, 0)
    return null
  }
  /* A value of a setting only CSS reads, written as the layout's styles: false when it cannot be (the page is drawn as before). */
  const writeCss = (key: string, plan: CssPlan, base: NonNullable<typeof drawnWith.current>, path: LeafPath, value: unknown, win: Window): boolean => {
    const files = rowsRef.current
    if (!files) return false
    if (plan.base !== base) {
      /* What the frame holds: the layout's styles as the page on screen was drawn, every one of them found in its markup. */
      const onScreen = front()
      const html = onScreen ? (onScreen.lastHtml === undefined ? onScreen.html : onScreen.lastHtml) : null
      const shown = layoutStylesWith(files, base.settings, base.page, base.list)
      if (!shown || typeof html !== "string" || !shown.every((s) => html.includes(s))) { plan.ok = false; return false }
      plan.base = base
      plan.drawn = shown
      plan.shown = shown
    }
    const styles = layoutStylesWith(files, withLeaf(base.settings, path, value), base.page, base.list)
    const edits = styles ? styleEdits(plan.shown, styles) : null
    if (!styles || !edits) { plan.ok = false; return false }
    /* A drawing of an older value waiting for its turn would put that value back over this one. */
    cancelRedraw()
    if (edits.length) sendTo(win, { storelib: 1, type: "edits", edits, key })
    plan.shown = styles
    cssShown.current = { plan, base, path, value }
    liveThemeShown.current = null
    /* The page is not drawn again for this value, nor the next, until the finger lifts. */
    if (!held) {
      heldFor.current = propsThemeRef.current
      setHeld(base.settings)
    }
    return true
  }
  /*
    A COMMIT ALREADY ON SCREEN. The release's commit of a value written as
    styles drew the whole page by Liquid again (350ms with the CPU slowed 4x
    on Dawn) to find what the frame already shows. For a setting the theme's
    files say only the layout's CSS reads, the page drawn with the committed
    value is the page on screen with those styles in it, and that is what is
    kept as drawn. One the page's drawings vouched for is drawn by Liquid as
    before.
  */
  const commitShown = (list: StoredSection[]): boolean => {
    const shown = cssShown.current
    cssShown.current = null
    const now = front()
    const settingsNow = compatTheme ? settingsOfTheme.get(compatTheme) : undefined
    if (!shown || !shown.plan.ok || !shown.plan.files || !now || !settingsNow || !compatTheme) return false
    const { base } = shown
    if (drawnWith.current !== base || base.page !== page || now.key !== docKey || !now.ready || accountPath || slotsRef.current[1]) return false
    if (list.length !== base.list.length || list.some((s, i) => s !== base.list[i])) return false
    const change = oneChange(base.settings, settingsNow)
    if (!change || JSON.stringify(change.path) !== JSON.stringify(shown.path) || JSON.stringify(change.to) !== JSON.stringify(shown.value)) return false
    const { drawn, shown: styles } = shown.plan
    let html = now.lastHtml === undefined ? now.html : now.lastHtml
    if (typeof html !== "string" || drawn.length !== styles.length) return false
    const swap = new Map<string, string>()
    for (let i = 0; i < drawn.length; i++) {
      if (drawn[i] === styles[i]) continue
      if (!html.includes(drawn[i])) return false
      html = html.split(drawn[i]).join(styles[i])
      swap.set(drawn[i], styles[i])
    }
    now.lastHtml = html
    now.shape = { ...now.shape, styles: now.shape.styles.map((x) => swap.get(x) ?? x) }
    now.stamp = stampRef.current
    drawnWith.current = { settings: settingsNow, theme: compatTheme, page, list }
    liveThemeShown.current = null
    return true
  }
  /* A theme value moved: written from the template when there is one, else left to the page's own drawing. */
  const applyLiveTheme = (overlay: Record<string, unknown>) => {
    const base = drawnWith.current
    const win = frontWindow()
    if (!base || !win || !compatTheme) return
    const next = { ...(propsThemeRef.current as Record<string, unknown>), ...overlay }
    const change = oneChange(base.settings, next)
    if (!change || change.path.length < 2) return
    /* The value under the finger, said to the theme's code (storelib:settings-change, live) once the page shows it. */
    const sayLive = () => {
      const k = change.path[1]
      if (change.path[0] === "shopify" && typeof k === "string") sendTo(win, { storelib: 1, type: "settings", settings: { [k]: compatValues(next)[k] }, live: true })
    }
    /*
      STORELIB'S OWN HOVER AND FOCUS (lib/storelib-theme/compat/overrides.ts)
      is one stylesheet Storelib writes after the theme's: a value of it is
      that stylesheet written again, in place, never the page drawn by Liquid
      (a colour picked from empty has no template to learn: the page was
      drawn whole for each value, 2 of 41 shown, round 1022).
    */
    if (change.path[0] === "shopify" && typeof change.path[1] === "string" && change.path[1].startsWith("storelib_")) {
      const from = overridesShown.current ?? overrideCss(compatValues(base.settings))
      const to = overrideCss(compatValues(next))
      cancelRedraw()
      if (from !== to) sendTo(win, { storelib: 1, type: "edits", edits: [{ style: true, sel: "style[data-storelib-overrides]", from, to }], key: "storelib-overrides" })
      sayLive()
      overridesShown.current = to
      liveThemeShown.current = null
      if (!held) {
        heldFor.current = propsThemeRef.current
        setHeld(base.settings)
      }
      return
    }
    /* By the theme's files, not the theme object: a value drawn by Liquid while the template was being learned is a new theme object with the same files. */
    const key = `${themeId(rowsRef.current ?? {})}|${pageIdOf(base.page)}|${JSON.stringify(change.path)}`
    const at = JSON.stringify(withLeaf(next, change.path, null))
    /* Only CSS reads it: the layout's styles, drawn alone. Not known yet: learned meanwhile, the page drawn as before. */
    const cached = cssPlans.current.get(key)
    const plan = cached && cached.at === at ? cached : learnCss(key, at, base, change.path, change.from)
    if (!plan) { if (cssLearning.current.has(key)) return }
    else if (plan.ok && writeCss(key, plan, base, change.path, change.to, win)) { sayLive(); return }
    const known = themeTemplates.current.get(key)
    if (!known || known.at !== at) {
      learnTheme(key, at, base.settings, change.path, change.from, base.page, base.list)
      return
    }
    if (!known.t || !known.places) return
    const shown = liveThemeShown.current?.key === key ? liveThemeShown.current.value : change.from
    const edits = placeEdits(known.t, known.places, shown, change.to)
    if (!edits) return
    /* A drawing of an older value waiting for its turn would put that value back over this one. */
    cancelRedraw()
    if (edits.length) sendTo(win, { storelib: 1, type: "edits", edits, key })
    sayLive()
    liveThemeShown.current = { key, value: change.to }
    window.clearTimeout(themeCheck.current)
    const t = known.t, value = change.to, files = rowsRef.current
    const delay = checkDelay(key)
    if (delay !== null) themeCheck.current = window.setTimeout(() => {
      if (!isLive() || !files || liveThemeShown.current?.key !== key || liveThemeShown.current.value !== value) return
      let agrees = false
      paced(key, () => {
        try { agrees = pagePure(files, withLeaf(base.settings, change.path, value), base.page, base.list) === fillTemplate(t, value) } catch { agrees = false }
      })
      if (!agrees) themeFailedRef.current(key)
    }, delay)
    /* The page is not drawn again for this value, nor the next, until the finger lifts. */
    if (!held) {
      heldFor.current = propsThemeRef.current
      setHeld(base.settings)
    }
  }
  /* The frame could not find a place: the template is put aside, and the page drawn as before. */
  const themeFailed = (key: unknown) => {
    /* What the frame shows is no longer known for sure: the next drawing is compared with the page whole. */
    const f = slotsRef.current[0]
    if (f) f.lastHtml = null
    if (typeof key === "string" && key) {
      const known = themeTemplates.current.get(key)
      if (known) themeTemplates.current.set(key, { ...known, t: null, places: null })
      const plan = cssPlans.current.get(key)
      if (plan) plan.ok = false
    }
    liveThemeShown.current = null
    setHeld(null)
  }
  const themeFailedRef = useRef(themeFailed)
  themeFailedRef.current = themeFailed
  /*
    Once the finger is up and its commit is in, the page is drawn with the
    committed settings: held to them, not let go to the live layer's, until
    the live layer has let go too. The live layer's copy is the last value it
    finished drawing, which can be one the finger had passed: drawn with it,
    the page showed that older value for a moment after the release and then
    the committed one (round 36, a colour scheme dragged in the picker).
  */
  useEffect(() => {
    if (!held || isLive() || props.theme === heldFor.current) return
    if (held !== props.theme) setHeld(props.theme as Record<string, unknown>)
    else if (settings === (props.theme as unknown)) setHeld(null)
  })
  /*
    A section's settings or blocks changed: that section, drawn again and
    swapped in. Only into a page that is ready: a change made while the page
    is loading is sent when it says it is (the "ready" message below).

    WHILE A FINGER IS DOWN (round 35), a value is drawn from the section's
    template for the one setting it moves, once that is learned
    (lib/storelib-theme/compat/live-draw.ts). The change goes to the frame
    as a cut, and named (editBetween) when it is one the frame can write
    without parsing the section. When the finger lifts the section is drawn
    by Liquid as always, and the frame keeps that.
  */
  const templates = useRef(new Map<string, { at: string; t: LiveTemplate | null }>())
  const learningNow = useRef(new Set<string>())
  /* A section drawn from its template is drawn by Liquid when the finger pauses, and a template that disagrees is put aside (as the theme's, above). */
  const sectionChecks = useRef(new Map<string, number>())
  const checkSection = (slot: Slot, s: StoredSection, key: string, at: string, index: number, group: string | undefined) => {
    window.clearTimeout(sectionChecks.current.get(s.id))
    const theme = compatTheme
    const drawnPage = page
    /* Paced by what a check costs (PACED BY WHAT A CHECK COSTS, above). */
    const delay = checkDelay(key)
    if (delay === null) return
    sectionChecks.current.set(s.id, window.setTimeout(() => {
      sectionChecks.current.delete(s.id)
      const shown = slot.shape.sections.get(s.id)
      if (!isLive() || !theme || slot.liveShown?.get(s.id) !== jsonOf(s)) return
      let real: string | null = null
      paced(key, () => {
        try { real = canvasInsets(drawSection(theme, pageContextFor(theme, drawnPage, sectionsRef.current), s, index, group).html) } catch { real = null }
      })
      if (real === shown) return
      templates.current.set(key, { at, t: null })
      slot.liveShown?.delete(s.id)
      /* With what the finger has set laid over the page: this canvas does not render while it moves (quietWhileLive), so its own copy is the one from before the gesture. */
      sync.current(sectionsRef.current.map((x) => liveSectionNow(x as unknown as SectionInstance) as unknown as StoredSection))
    }, 160))
  }
  const learn = (key: string, at: string, s: StoredSection, path: LeafPath, base: { value: unknown; html: string }, list: StoredSection[], index: number, group: string | undefined) => {
    if (learningNow.current.has(key) || !compatTheme) return
    learningNow.current.add(key)
    const theme = compatTheme
    const drawnPage = page
    const steps = learning(base)
    let step = steps.next()
    /* One drawing a task: the values arriving meanwhile are drawn by Liquid, between them. */
    const next = () => {
      if (step.done) {
        templates.current.set(key, { at, t: step.value })
        learningNow.current.delete(key)
        return
      }
      try {
        /* A context of its own for each drawing, as each value's drawing below has: one drawing never sees what another kept (a product's questions placed once, the work budget). */
        step = steps.next(canvasInsets(drawSection(theme, pageContextFor(theme, drawnPage, list), withLeaf(s, path, step.value), index, group).html))
      } catch {
        templates.current.set(key, { at, t: null })
        learningNow.current.delete(key)
        return
      }
      window.setTimeout(next, 0)
    }
    window.setTimeout(next, 0)
  }
  /* A section's setting the theme's script applies itself, by `${section id}|${setting id}` (APPLIED BY THE THEME, below). */
  const appliedByTheme = useRef(new Set<string>())
  const syncSlot = (slot: Slot, list: StoredSection[] = sectionsRef.current) => {
    const win = frames.current.get(slot.n)?.contentWindow
    if (!compatTheme || !win || !slot.ready) return
    /*
      ONLY A PAGE OF THE PAGE BEING EDITED. While another page opens, the
      page being left is still in front, and the editor already holds the
      next page's sections: a section of the same id on both (a Shopify
      template's "main" is on every page) was drawn for the next page and
      swapped into the one being left, which showed it for as long as the
      next page took to load, and kept it (KEPT PAGES).
    */
    if (slot.key !== docKey) return
    const live = isLive()
    const changed = list.filter((s) => slot.drawnFrom.has(s.id) && slot.drawnFrom.get(s.id) !== jsonOf(s) && !(live && slot.liveShown?.get(s.id) === jsonOf(s)))
    if (!changed.length) return
    /* Read when a section is drawn by Liquid, not for one drawn from its template. */
    let ctx: ReturnType<typeof pageContextFor> | null = null
    for (const s of changed) {
      /* Its place among its own part's sections, as the page was drawn (section.index). */
      const at = sectionIndexIn(list, s)
      const group = s.group === "header" || s.group === "footer" ? s.group : undefined
      const prev = slot.shape.sections.get(s.id)
      let html: string | null = null
      let fromTemplate = false
      let usedTemplate: LiveTemplate | null = null
      let change: ReturnType<typeof oneChange> = null
      let checkLater: (() => void) | null = null
      const real = slot.realHtml?.get(s.id)
      if (live && real !== undefined) {
        const was = JSON.parse(slot.drawnFrom.get(s.id)!) as StoredSection
        change = oneChange(was, s)
        /* One setting of the section or of one of its blocks: never its id, type or place. */
        if (change && change.path.length > 1) {
          const key = `${themeId(compatTheme)}|${pageIdOf(page)}|${s.id}|${JSON.stringify(change.path)}`
          const without = JSON.stringify(withLeaf(s, change.path, null))
          const known = templates.current.get(key)
          if (known && known.at === without) {
            html = known.t ? fillTemplate(known.t, change.to) : null
            fromTemplate = html !== null
            usedTemplate = known.t
            if (fromTemplate) checkLater = () => checkSection(slot, s, key, without, at, group)
          } else learn(key, without, was, change.path, { value: change.from, html: real }, list, at, group)
        }
      }
      /*
        A SECTION'S OWN SETTING IS SAID TO THE THEME'S CODE TOO, as a theme
        setting is (storelib:settings-change, with the section's id). A theme
        that applies a value itself (the owner's header writes its height
        to a variable in the next frame) follows the thumb without waiting
        for the section's markup; it was only told about theme settings, so
        its own fast path never ran in the builder. Said on every value
        while the finger moves, on the release, and on an undo, so a value
        the script wrote is never left behind.
      */
      let told = change
      if (!told) {
        try { told = oneChange(JSON.parse(slot.drawnFrom.get(s.id)!), s) } catch { told = null }
      }
      if (told && told.path.length === 2 && told.path[0] === "settings" && typeof told.path[1] === "string") {
        sendTo(win, { storelib: 1, type: "settings", settings: { [told.path[1]]: told.to }, live, section: s.id })
        /*
          APPLIED BY THE THEME (round BC). A theme's listener that writes the
          value itself and calls event.preventDefault() has said so
          (canvas-bridge.ts "settings-applied"): while the finger moves, the
          section is not drawn by Liquid nor sent for each value, only told.
          The release draws it by Liquid once, as before (drawnFrom still
          names what Liquid last drew), so whatever else the value changes
          in its markup arrives then.
        */
        if (live && appliedByTheme.current.has(`${s.id}|${told.path[1]}`)) continue
      }
      if (html === null) {
        try {
          ctx ??= pageContextFor(compatTheme, page, list)
        } catch (e) {
          console.error("[compat-canvas] the page could not be read", e)
          return
        }
        try {
          html = canvasInsets(drawSection(compatTheme, ctx, s, at, group).html)
        } catch (e) {
          /* This section stays as it was drawn; the others still change. */
          console.error("[compat-canvas] a section could not be drawn", e)
          continue
        }
      }
      /* Once the frame holds this section's drawing, only the cut from it goes (live-draw.ts cutBetween), and the change itself when it is one the frame can write in place. A drawing from the template after one from the same template: the cut is where its numbers are, without reading the markup. */
      const filled = slot.liveFill?.get(s.id)
      const cut = typeof prev === "string" && slot.sent?.has(s.id)
        ? (filled && fromTemplate && filled.t === usedTemplate && filled.html === prev ? templateCut(filled.t, filled.value, change!.to) : null) ?? cutBetween(prev, html)
        : null
      if (cut) {
        const edit = editBetween(prev!, html, cut)
        sendTo(win, { storelib: 1, type: "section", id: s.id, cut, ...(edit ? { edit } : {}) })
      } else if (prev !== html) {
        sendTo(win, { storelib: 1, type: "section", id: s.id, html, prev })
        ;(slot.sent ??= new Set()).add(s.id)
      }
      slot.shape.sections.set(s.id, html)
      if (fromTemplate) {
        /* Shown, not drawn: the release draws it by Liquid (drawnFrom still names what Liquid last drew). */
        ;(slot.liveShown ??= new Map()).set(s.id, jsonOf(s))
        ;(slot.liveFill ??= new Map()).set(s.id, { t: usedTemplate!, value: change!.to, html })
        ;(checkLater as (() => void) | null)?.()
        continue
      }
      slot.liveShown?.delete(s.id)
      slot.liveFill?.delete(s.id)
      slot.drawnFrom.set(s.id, jsonOf(s))
      ;(slot.realHtml ??= new Map()).set(s.id, html)
    }
  }
  const sync = useRef<(list?: StoredSection[]) => void>(() => {})
  sync.current = (list) => { for (const slot of slotsRef.current) syncSlot(slot, list) }
  /*
    A VALUE UNDER A FINGER IS SENT IN THE FRAME IT ARRIVED IN. Drawn from a
    render, it went: the value, a render of this canvas, its effect after
    the next paint, a frame for the sync, and the frame's own task: two or
    three frames behind the thumb whatever the drawing cost. The live layer
    says when a value is set (lib/website-builder/live-settings.ts
    onLiveChange), and the sections with it laid over are drawn there and
    then; this canvas does not render for them until the finger lifts
    (useLiveSections, quietWhileLive). With a language previewed its words
    are already laid over the sections: a value moving is a setting.
  */
  const applyLiveThemeRef = useRef(applyLiveTheme)
  applyLiveThemeRef.current = applyLiveTheme
  useEffect(() => onLiveChange(() => {
    if (!isLive()) return
    const overlay = liveThemeNow()
    if (overlay) applyLiveThemeRef.current(overlay)
    const was = sectionsRef.current
    const list = was.map((s) => liveSectionNow(s as unknown as SectionInstance) as unknown as StoredSection)
    if (list.every((s, i) => s === was[i])) return
    sync.current(list)
  }), [])
  /*
    AT MOST ONCE A FRAME. A slider under a finger renders this with every
    value it passes, several between two frames, and each one drew the
    section through the theme's Liquid again on the editor's main thread.
    The values in between are never seen; the last one in the frame is.
  */
  const syncFrame = useRef(0)
  useEffect(() => {
    if (syncFrame.current) return
    syncFrame.current = requestAnimationFrame(() => {
      syncFrame.current = 0
      sync.current()
    })
  }, [sections, compatTheme, page])
  useEffect(() => () => { if (syncFrame.current) cancelAnimationFrame(syncFrame.current) }, [])

  /* The selection, outlined in the page and announced to the theme. */
  const selectedBlock = props.selectedBlockId ? props.selectedBlockId.split(/[/>]/).pop() ?? null : null
  const select = useRef<{ sectionId: string | null; blockId: string | null; inspect: boolean; levels?: Record<string, string[]> | null }>({ sectionId: props.selectedSectionId, blockId: selectedBlock, inspect: props.inspectorEnabled })
  select.current = { sectionId: props.inspectorEnabled ? props.selectedSectionId : null, blockId: props.inspectorEnabled ? selectedBlock : null, inspect: props.inspectorEnabled, levels: props.blockLevels ?? null }
  /* The levels change with the page's blocks: told to every page with the selection (round 12, Add block between two blocks). */
  const levelsKey = JSON.stringify(props.blockLevels ?? null)
  /*
    EVERY PAGE HEARS IT, NOT ONLY THE ONE IN FRONT. A page loading behind the
    one on screen that had already said it was ready kept the inspector as it
    was when it said so, and came forward outlining sections with the
    inspector off. And only a new selection scrolls to itself: switching the
    inspector back on leaves the page where it is.
  */
  const lastPicked = useRef<string>("")
  useEffect(() => {
    const picked = `${select.current.sectionId ?? ""}|${select.current.blockId ?? ""}`
    const scroll = select.current.inspect && picked !== lastPicked.current && lastPicked.current !== ""
    if (select.current.inspect) lastPicked.current = picked
    slotsRef.current.forEach((slot, i) => {
      if (!slot.ready) return
      sendTo(frames.current.get(slot.n)?.contentWindow, { storelib: 1, type: "select", ...select.current, scroll: i === 0 && scroll })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selectedSectionId, selectedBlock, props.inspectorEnabled, levelsKey])

  /* Round AH: a section added, pasted or written by the AI is glided to inside the frame, where the editor's own scroll cannot reach (lib/website-builder/canvas-scroll.ts REVEAL_EVENT). */
  useEffect(() => {
    const onReveal = (e: Event) => {
      const detail = (e as CustomEvent<{ id?: string; since?: number; arrival?: boolean }>).detail
      const id = detail?.id
      if (!id) return
      const slot = slotsRef.current[0]
      if (!slot?.ready) return
      /* `since`: not if the person has moved the page themselves since then (the end of a run they scrolled away during). */
      sendTo(frames.current.get(slot.n)?.contentWindow, { storelib: 1, type: "reveal", id, ...(typeof detail?.since === "number" ? { since: detail.since } : {}), ...(detail?.arrival ? { arrival: true } : {}) })
    }
    window.addEventListener(REVEAL_EVENT, onReveal)
    return () => window.removeEventListener(REVEAL_EVENT, onReveal)
  }, [])

  /* Round BC: a section dragged in the sidebar, shown in its new place inside the frame while the finger is down (lib/website-builder/live-order.ts, canvas-bridge.ts preview-order). */
  useEffect(() => {
    const onOrder = (e: Event) => {
      const d = (e as CustomEvent<PreviewOrder>).detail
      if (!d) return
      const msg = { storelib: 1, type: "preview-order", ids: d.ids, lifted: d.lifted ?? null, end: d.end ?? null }
      /*
        The end goes to every page held, whatever it is doing, and after the
        commit it arrives in: a drop is told in the commit that saves the new
        order, while this canvas is drawn again for it and its frames are
        between their refs, so the map is empty for that moment. A page left
        holding its slides would show them for good.
      */
      if (d.ids === null) {
        queueMicrotask(() => frames.current.forEach((f) => sendTo(f?.contentWindow, msg)))
        return
      }
      const slot = slotsRef.current[0]
      if (!slot?.ready) return
      sendTo(frames.current.get(slot.n)?.contentWindow, msg)
    }
    window.addEventListener(PREVIEW_ORDER_EVENT, onOrder)
    return () => window.removeEventListener(PREVIEW_ORDER_EVENT, onOrder)
  }, [])

  /*
    THE EDITOR'S SIZE SWITCH, INSIDE THE FRAME. The frame is resized with the
    card, and what the person was looking at in the theme's page is held under
    their eye by the page itself (canvas-bridge.ts, hold-view): the editor's
    hand cannot reach into the frame (lib/website-builder/canvas-switch.ts,
    HOLD_VIEW_EVENT).
  */
  useEffect(() => {
    const onHold = (e: Event) => {
      const on = !!(e as CustomEvent<{ on?: boolean }>).detail?.on
      const slot = slotsRef.current[0]
      if (!slot?.ready) return
      sendTo(frames.current.get(slot.n)?.contentWindow, { storelib: 1, type: "hold-view", on })
    }
    window.addEventListener(HOLD_VIEW_EVENT, onHold)
    return () => window.removeEventListener(HOLD_VIEW_EVENT, onHold)
  }, [])

  /*
    THE TOOLBAR OVER THE CANVAS finds a section by its element in the editor's
    page (wb-section-<id>), and an imported theme's sections are inside the
    frame. The frame says where the selected one is; an empty box of that
    size stands there, and the toolbar points at it like any other section.
  */
  const [ghost, setGhost] = useState<{ id: string; top: number; left: number; width: number; height: number } | null>(null)
  /* The toolbar reads the box's top, left and width; a box only growing under a slider does not move it, and the scroll event told everything listening on the editor to measure again, for every value (round 35). */
  const ghostPlace = ghost ? `${ghost.id}|${ghost.top}|${ghost.left}|${ghost.width}` : ""
  useEffect(() => {
    document.getElementById("wb-preview-root")?.dispatchEvent(new Event("scroll"))
  }, [ghostPlace])
  /*
    MOVED BY HAND WHILE THE PAGE SCROLLS (round 14). The frame tells the box
    of the selected section every frame it moves (a scroll), and each one was
    state here: this whole component rendered again a frame, on the thread
    the scroll runs on. The same section moving is now written straight onto
    its box; only a section coming, going or changing is a render.
  */
  const ghostNow = useRef<(NonNullable<typeof ghost> & { moving?: boolean }) | null>(null)
  const ghostEl = useRef<HTMLDivElement | null>(null)
  const ghostTold = useRef(0)
  const placeGhost = (el: HTMLDivElement | null) => {
    ghostEl.current = el
    const g = ghostNow.current
    if (el && g) {
      /* Moving (the page scrolls): out of the way, so the toolbar steps aside until the section stands still. */
      el.style.display = g.moving ? "none" : ""
      if (!g.moving) { el.style.top = `${g.top}px`; el.style.left = `${g.left}px`; el.style.width = `${g.width}px`; el.style.height = `${g.height}px` }
    }
  }
  const onSelect = useRef(props.onSelect)
  onSelect.current = props.onSelect
  const onNavigate = useRef(props.onNavigate)
  onNavigate.current = props.onNavigate
  const onAddAt = useRef(props.onAddSectionAt)
  onAddAt.current = props.onAddSectionAt
  const onAddBlockAt = useRef(props.onAddBlockAt)
  onAddBlockAt.current = props.onAddBlockAt
  /* The language previewed: its links carry /fr, and the builder's pages are named without it. */
  const langRef = useRef(langCode)
  langRef.current = langCode
  const onLiveOnly = useRef(props.onLiveOnly)
  onLiveOnly.current = props.onLiveOnly
  const onIntent = useRef(props.onIntent)
  onIntent.current = props.onIntent
  /*
    A REQUEST FROM THE THEME'S SCRIPTS (Add to cart, the drawer drawn again,
    a product's data), answered as the website answers it, from this page,
    the shop and the builder's cart (lib/storelib-theme/compat/canvas-cart.ts).
  */
  const answerRequest = (win: Window, m: { id?: unknown; method?: unknown; url?: unknown; body?: unknown; ajax?: unknown }) => {
    if (!compatTheme || typeof m.id !== "number" || typeof m.url !== "string") return
    /*
      THE THEME'S LANGUAGE AND COUNTRY SELECTOR (form 'localization'): on the
      website it opens the page in the language chosen and remembers the
      country (lib/storelib-theme/compat/site.ts). Here it changes what the
      canvas previews, the language and the market's prices, and the page
      stays where it is. A language or a country the website does not list
      changes nothing, as there.
    */
    const asked = (() => { try { return new URL(m.url, "https://canvas.invalid").pathname.replace(/\/+$/, "") } catch { return "" } })()
    if (String(m.method ?? "GET").toUpperCase() === "POST" && /^(\/[a-z]{2,3}(-[a-z0-9]{2,8})*)?\/localization$/i.test(asked) && props.markets) {
      const body = m.body && typeof m.body === "object" ? (m.body as Record<string, unknown>) : {}
      const lang = typeof body.language_code === "string" ? i18n?.languages.find((l) => l.toLowerCase() === String(body.language_code).toLowerCase()) : undefined
      const country = typeof body.country_code === "string" ? i18n?.countries?.find((c) => c.code === String(body.country_code).toUpperCase())?.code : undefined
      if (lang || country) props.markets.pick({ ...(lang ? { language: lang } : {}), ...(country ? { country } : {}) })
      sendTo(win, { storelib: 1, type: "response", id: m.id, status: 200, contentType: "text/html; charset=utf-8", body: "" })
      return
    }
    const { products, catalog, collections, menus, pageKeys } = dataRef.current
    const current = pageRef.current
    const site: SiteData = {
      creatorId: "",
      theme: compatTheme,
      pages: canvasPages(compatTheme, pageKey, sectionsRef.current),
      pageKeys: pageKeys ? [...pageKeys] : undefined,
      products,
      pickable: catalog,
      collections,
      menus,
      shop: current.shop,
      host: "",
      ...canonicalOf(props.siteUrl),
      designMode: true,
      themeDesignMode: false,
      ...(canvasBlogSource(blogRef.current) ? { blog: canvasBlogSource(blogRef.current) } : {}),
      pricing: canvasPricing(installId),
      i18n,
      /* The product the page shows, with what is true now about its variants: a section drawn again on a choice (`?option_values=`, `?variant=`) says the same stock as the page did. */
      product: async (handle) => {
        const p = current.product
        return p && (String(p.settings.slug ?? "") === handle || p.id === handle) ? p : null
      },
    }
    const id = m.id
    const state = canvasCarts.get(installId) ?? { cart: [], note: "" }
    const body = m.body && typeof m.body === "object" ? (m.body as Record<string, unknown>) : null
    answerInCanvas(site, state, { method: typeof m.method === "string" ? m.method : "GET", url: m.url, body, ajax: m.ajax === true }, accountRef.current ?? current.path)
      .then(({ answer, state: next }) => {
        canvasCarts.set(installId, next)
        const { type: contentType, ...rest } = answer
        sendTo(win, { storelib: 1, type: "response", id, contentType, ...rest })
      })
      .catch((e) => {
        console.error("[compat-canvas] a request from the page could not be answered", e)
        sendTo(win, { storelib: 1, type: "response", id, status: 500, contentType: "application/json", body: JSON.stringify({ status: 500, message: "Something went wrong" }) })
      })
  }
  const answerRequestRef = useRef(answerRequest)
  answerRequestRef.current = answerRequest
  /*
    ═══════════════════════════════════════════════════════════════════════
     THE PAGE BEHIND COMES FORWARD WHOLE, AND ARRIVES AS THE WEBSITE'S DOES
    ═══════════════════════════════════════════════════════════════════════
    Another page opened from a link in the canvas or from the page list was
    shown four ways at once (filmed in scripts/check-canvas20.ts, About to
    Home on the Posturex fixture): the editor dimmed the page being left the
    moment the new page's sections arrived; the new page's frame waited
    behind with `visibility: hidden`, where the browser does not draw it and
    runs none of its animation frames, so it came forward unpainted.

    So the page behind is drawn UNDER the one in front, visible to the
    browser and covered by the front: it lays itself out, its fonts load,
    the pictures on its first screen arrive and decode, its scripts start.
    It says when its first screen is in (canvas-network.ts, CANVAS_SHOWN),
    it is put where it should be scrolled to and says it is there
    ("settled"), and then it comes forward.

    It used to come forward as a cut, with its entrance already finished
    for it out of sight: the page landed flat, "too direct", nothing of the
    theme's own arrival (the hero fading up, the sections rising) that the
    live site plays. Now the page being left fades off it (HANDOVER_MS, the
    page under it already whole, so nothing white and nothing half drawn
    shows through), and the page arriving is told it is shown ("shown"),
    which plays its first screen's entrance from the beginning where it can
    be seen, as the website does when the page opens.
  */
  /* The page being left, over the one that came forward, while it fades off it. */
  const [handover, setHandover] = useState<Slot | null>(null)
  const pendingPromotion = useRef(new Set<number>())
  const promote = (n: number) => {
    /*
      The page that comes forward is drawn: the outline goes with it. A first
      page replaced by a newer one before it had said it was ready left the
      outline up over a page that was there all along.
    */
    const list = slotsRef.current
    const at = list.findIndex((x) => x.n === n)
    if (at <= 0) return
    // The page behind may have loaded while the person kept scrolling the
    // front. Keep the front alive through that gesture, then restore the
    // latest offset before exposing its replacement.
    if (canvasScrolling()) {
      if (!pendingPromotion.current.has(n)) {
        pendingPromotion.current.add(n)
        void whenCanvasRests().then(() => {
          pendingPromotion.current.delete(n)
          const current = slotsRef.current
          const next = current.find((slot) => slot.n === n)
          if (!next || current[0]?.n === n) return
          const same = current[0]?.page === next.page
          sendTo(frames.current.get(n)?.contentWindow, { storelib: 1, type: "scroll", top: same ? scrollY.current : 0, settle: true })
          // The bridge acknowledges the restored offset with `settled`.
          // Its normal handler promotes the frame after that acknowledgement.
        })
      }
      return
    }
    /* Another page: the one being left fades off it. The same page drawn again (an edit) is a cut: it looks as the one it replaces does. */
    const otherPage = list[0].key.split("|")[0] !== list[at].key.split("|")[0]
    if (paintedRef.current && otherPage && !(typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) setHandover(list[0])
    setPainted(true)
    /* Another page: the one being left is kept, loaded, for going back to it (KEPT PAGES), as it now stands. */
    if (otherPage && !list[0].account && list[0].ready) {
      list[0].stamp = stampRef.current
      keep(list[0])
    }
    setSlots((prev) => {
      const i = prev.findIndex((x) => x.n === n)
      return i <= 0 ? prev : prev.slice(i)
    })
  }
  /* Fades the page being left off the one under it, then lets it go. */
  useLayoutEffect(() => {
    if (!handover) return
    const el = frames.current.get(handover.n)
    const done = () => setHandover((h) => (h === handover ? null : h))
    if (!el || typeof el.animate !== "function") return done()
    const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: HANDOVER_MS, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" })
    a.finished.then(done, done)
    return () => a.cancel()
  }, [handover])
  /* The page in front changed: the editor's sections panel swaps its list in the same frame. */
  const onPageShown = useRef(props.onPageShown)
  onPageShown.current = props.onPageShown
  const frontPage = slots[0]?.page ?? null
  const frontN = slots[0]?.n ?? 0
  useEffect(() => { if (frontPage) onPageShown.current?.(frontPage) }, [frontPage, frontN])
  /* The page that loaded behind is in front: the files saved while it loaded are drawn into it now (behindStale, above). */
  useEffect(() => {
    if (!behindStale.current || !frontN) return
    let gone = false
    void whenCanvasRests().then(() => {
      if (gone || !behindStale.current) return
      /* Another page loading behind this one comes forward too, and takes them then. */
      if (slotsRef.current[1]) return
      behindStale.current = false
      if (!syncFileChange()) drawAndPatchRef.current()
    })
    return () => { gone = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frontN])
  /*
    THE PAGE IN FRONT IS TOLD WHEN IT CAN BE SEEN: the first page as the
    loader comes off it, a page that came forward as it does. Its first
    screen's entrance plays from the beginning there (canvas-network.ts).
  */
  useEffect(() => {
    if (!shown || !frontN) return
    const win = frames.current.get(frontN)?.contentWindow
    sendTo(win, { storelib: 1, type: "shown" })
    /*
      AND A HOLD IT HAS FROM ITS FIRST PAINT IS LOOKED AT NOW (round 1023,
      part 2): a cookie banner's consent hold, a drawer that opened itself, a
      preloader's class. The page is let go here if nothing on screen holds
      it, before anybody's first wheel (canvas-bridge.ts, "heal").
    */
    sendTo(win, { storelib: 1, type: "heal" })
  }, [shown, frontN])
  /*
    A LINK PRESSED TO ANOTHER PAGE LEAVES THE PAGE IN FRONT STILL. Until the
    next page is drawn, the page being left takes no pointer: on the video a
    pointer passing over Shop on its way off the header opened the theme's
    product menu over About while Home was loading, and that menu was the
    "products section" that flashed before Home.
  */
  const [leavingFrom, setLeavingFrom] = useState<number | null>(null)
  useEffect(() => {
    if (leavingFrom === null) return
    const t = setTimeout(() => setLeavingFrom(null), 4000)
    return () => clearTimeout(t)
  }, [leavingFrom])
  useEffect(() => { if (leavingFrom !== null && slots[0]?.n !== leavingFrom) setLeavingFrom(null) }, [slots, leavingFrom])
  /*
    ═════════════════════════════════════════════════════════════════════
     A PAGE GOING ELSEWHERE IS HIDDEN AS IT GOES (round 66)
    ═════════════════════════════════════════════════════════════════════
    A theme's script that opens an address itself (location.href) sends the
    frame to the builder's own host or to the live website, and both refuse
    to be framed: the canvas showed "storelib.com refused to connect" until
    the page had been drawn again behind it, and for good when it was not.
    The page says it is going before it goes (canvas-bridge.ts, unloading),
    and its frame's second load says it went (A PAGE THAT LEFT THE CANVAS):
    either hides the frame at once, and the page drawn again behind it is
    what is seen. Going nowhere after all (a download, a 204), it is shown
    again.
  */
  const [goneFrom, setGoneFrom] = useState<number | null>(null)
  const goneTimer = useRef(0)
  const hideGone = (n: number, settled: boolean) => {
    window.clearTimeout(goneTimer.current)
    setGoneFrom(n)
    if (!settled) {
      const loadsAt = slotsRef.current.find((x) => x.n === n)?.loads ?? 0
      goneTimer.current = window.setTimeout(() => {
        const slot = slotsRef.current.find((x) => x.n === n)
        if (slot && (slot.loads ?? 0) === loadsAt) setGoneFrom((g) => (g === n ? null : g))
      }, GONE_CHECK_MS)
    }
  }
  useEffect(() => { if (goneFrom !== null && slots[0]?.n !== goneFrom) setGoneFrom(null) }, [slots, goneFrom])
  useEffect(() => () => window.clearTimeout(goneTimer.current), [])
  /* A link followed from the page: an account page drawn here, or the editor asked to open the page it goes to. True when another page is opening. */
  const navigateFrom = (n: number, givenHref: string, chrome: boolean): boolean => {
    /* A link written in full on the website's own host is that page here (lib/website-builder/canvas-links.ts). */
    const rawHref = ownSitePath(givenHref, siteUrlRef.current) ?? givenHref
    const href = withoutLanguage(rawHref, langRef.current)
    const to = href.split(/[?#]/)[0].replace(/\/+$/, "") || "/"
    /* The wishlist: the theme's own Wishlist page drawn here, as the account pages are, when the theme has one (round 67). */
    if ((CANVAS_ACCOUNT_PATHS as readonly string[]).includes(to) || (isWishlistPath(to) && compatTheme && themeWishlistTemplate(compatTheme) !== null)) {
      /* As any link in the page: from the header and footer always, from the page itself while the inspector is off. */
      if (chrome || !inspecting.current) { setAccountPath(to); return true }
      return false
    }
    /* Leaving an account page: the page being edited again, then wherever the link goes. */
    if (accountRef.current) setAccountPath(null)
    if (onNavigate.current?.(href, chrome) === true) { setLeavingFrom(n); return true }
    return false
  }
  const siteUrlRef = useRef(props.siteUrl)
  siteUrlRef.current = props.siteUrl
  const navigateFromRef = useRef(navigateFrom)
  navigateFromRef.current = navigateFrom
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!heardFrom(e.source, e.origin)) return
      const slot = slotsRef.current.find((x) => frames.current.get(x.n)?.contentWindow === e.source)
      const m = e.data as { storelib?: number; type?: string; sectionId?: string; blockPath?: string[]; scrollY?: number }
      /* A page of ours that went on without a stylesheet that did not answer (sheet-guard.ts), or a change that took too long (canvas-bridge.ts, bounded): said to the error log, so production tells us. */
      if (m && m.storelib === 1 && (m.type === "slow-sheets" || m.type === "slow-step") && (slot || keptRef.current.some((x) => frames.current.get(x.n)?.contentWindow === e.source))) {
        const said = m as { names?: unknown; what?: unknown }
        if (m.type === "slow-sheets") reportLoadProblem("compat-canvas", `stylesheets did not answer in ${SHEET_WAIT_MS / 1000}s; drawn without waiting: ${Array.isArray(said.names) ? said.names.slice(0, 6).join(", ") : ""}`)
        else reportLoadProblem("compat-canvas", `a change to the page took too long; the next went on: ${typeof said.what === "string" ? said.what.slice(0, 40) : ""}`)
        return
      }
      if (!slot) {
        /* A kept page (KEPT PAGES): what it says about itself is noted, its requests answered, and nothing else of it is heard. */
        const away = keptRef.current.find((x) => frames.current.get(x.n)?.contentWindow === e.source)
        if (!away || !m || m.storelib !== 1) return
        if (m.type === "ready") {
          away.ready = true
          sendTo(e.source as Window, { storelib: 1, type: "select", ...select.current, scroll: false })
        } else if (m.type === "loaded") away.loaded = true
        else if (m.type === "request") answerRequestRef.current(e.source as Window, m as never)
        return
      }
      if (!m || m.storelib !== 1) return
      const win = e.source as Window
      const isFront = slot === slotsRef.current[0]
      if (m.type === "ready") {
        slot.ready = true
        /*
          READY IS DRAWABLE. The bridge says so at the end of the page's
          markup, after the theme's stylesheets (a script waits for the
          stylesheets above it), so the page can paint now; its pictures
          arrive as they do on any website. It waited 900ms here for them,
          which was most of what the placeholder cost on a quick load.
        */
        if (isFront) setTimeout(() => setPainted(true), FIRST_PAINT_MS)
        /* A change that came in while it loaded, sent now, before it is shown. */
        if (isFront && stale.current) drawAndPatchRef.current()
        syncSlot(slot)
        sendTo(win, { storelib: 1, type: "select", ...select.current, scroll: false })
        /* A page behind that never says it has loaded still comes forward. */
        if (!isFront) setTimeout(() => promote(slot.n), 2500)
      } else if (m.type === "loaded") {
        slot.loaded = true
        if (isFront) setPainted(true)
        /* Where it should stand (the same page drawn again stays where it was; another page opens at its top), and told to say when it is drawn there. */
        if (!isFront) {
          /* The same page, whatever files it is drawn from (pageIdFor). */
          const same = slot.key.split("|")[0] === slotsRef.current[0]?.key.split("|")[0]
          /* The same page drawn again (an edit): settled where it ends before it replaces the one in front (canvas-network.ts, instant). */
          if (same) sendTo(win, { storelib: 1, type: "shown", instant: true })
          sendTo(win, { storelib: 1, type: "scroll", top: same ? scrollY.current : 0, settle: true })
        }
      } else if (m.type === "settled") {
        if (!isFront && slot.loaded) promote(slot.n)
      } else if (m.type === "reload") {
        /* The page could not take a change in place: drawn again, behind it. */
        if (isFront && compatTheme) {
          try {
            loadBehind(draw(sectionsRef.current), slot.key, sectionsRef.current)
          } catch (e) {
            console.error("[compat-canvas] the page could not be drawn", e)
          }
        }
      } else if (m.type === "request") {
        answerRequestRef.current(win, m as never)
      } else if (m.type === "live-only" && isFront) {
        onLiveOnly.current?.((m as { what?: unknown }).what === "account" ? "account" : "checkout")
      } else if (m.type === "unloading" && isFront) {
        hideGone(slot.n, false)
      } else if (m.type === "leaving" && isFront && slot.ready) {
        /* A script opened another address in the frame (location.href = "/checkout"): the page is drawn again in its place. */
        if ((m as { checkout?: boolean }).checkout === true) onLiveOnly.current?.("checkout")
        if (compatTheme) {
          try {
            loadBehind(draw(sectionsRef.current), slot.key, sectionsRef.current)
          } catch (err) {
            console.error("[compat-canvas] the page could not be drawn", err)
          }
        }
      } else if (m.type === "storage") {
        const st = m as { area?: unknown; items?: unknown }
        if ((st.area === "localStorage" || st.area === "sessionStorage" || st.area === "cookie") && st.items && typeof st.items === "object") {
          canvasStorage.set(installId, { ...(canvasStorage.get(installId) ?? {}), [st.area]: st.items as Record<string, string> })
        }
      } else if (m.type === "navigate" && isFront) {
        const n = m as { href?: string; chrome?: boolean }
        if (typeof n.href !== "string") return
        navigateFromRef.current(slot.n, n.href, n.chrome === true)
      } else if (m.type === "taken" && isFront) {
        const n = m as { href?: unknown; chrome?: unknown }
        if (typeof n.href === "string") slot.taken = { href: n.href, chrome: n.chrome === true, at: Date.now() }
      } else if (m.type === "intent" && isFront) {
        const h = (m as { href?: unknown }).href
        if (typeof h === "string") onIntent.current?.(withoutLanguage(h, langRef.current))
      } else if (m.type === "edits-failed") {
        themeFailedRef.current((m as { key?: unknown }).key)
      } else if (m.type === "settings-applied" && isFront) {
        /* The theme's script wrote a section's value itself and said so (APPLIED BY THE THEME, syncSlot). */
        const a = m as { section?: unknown; keys?: unknown }
        if (typeof a.section === "string" && Array.isArray(a.keys)) for (const k of a.keys) if (typeof k === "string") appliedByTheme.current.add(`${a.section}|${k}`)
      } else if (m.type === "resend") {
        /* The frame did not hold the drawing a cut was read against: the section whole, as it is now. */
        const id = (m as { id?: unknown }).id
        const html = typeof id === "string" ? slot.shape.sections.get(id) : undefined
        if (typeof id === "string" && typeof html === "string") sendTo(win, { storelib: 1, type: "section", id, html })
      } else if (m.type === "box" && isFront) {
        const b = m as { id?: string | null; top?: number; left?: number; width?: number; height?: number; moving?: boolean }
        const was = ghostNow.current
        /* Moving: where it last stood is kept, and the box set aside (placeGhost). */
        const next: typeof ghostNow.current = typeof b.id === "string" ? (b.moving === true ? (was && was.id === b.id ? { ...was, moving: true } : null) : { id: b.id, top: b.top ?? 0, left: b.left ?? 0, width: b.width ?? 0, height: b.height ?? 0 }) : null
        if (b.moving === true && !next) return
        if (was && next && was.id === next.id && was.top === next.top && was.left === next.left && was.width === next.width && was.height === next.height && !!was.moving === !!next.moving) return
        ghostNow.current = next
        if (was && next && was.id === next.id && ghostEl.current) {
          placeGhost(ghostEl.current)
          /* The toolbar and the rest measure on the canvas's scroll event, once a frame however many boxes came in it. */
          if ((was.top !== next.top || was.left !== next.left || was.width !== next.width || !!was.moving !== !!next.moving) && !ghostTold.current) {
            ghostTold.current = requestAnimationFrame(() => { ghostTold.current = 0; document.getElementById("wb-preview-root")?.dispatchEvent(new Event("scroll")) })
          }
        } else setGhost(next)
      } else if (m.type === "scrolling" && isFront) {
        if (typeof m.scrollY === "number") scrollY.current = m.scrollY
        noteCanvasScroll()
        /* CANVAS_INPUT_EVENT: somebody is scrolling the canvas, and the editor's work done ahead waits (compat-section-preview.tsx watchInput). */
        window.dispatchEvent(new Event("storelib:canvas-input"))
      } else if (m.type === "scrolled" && typeof m.scrollY === "number") {
        if (isFront) { scrollY.current = m.scrollY; noteCanvasScroll() }
        if (isFront) window.dispatchEvent(new Event("storelib:canvas-input"))
      } else if ((m.type === "press" || m.type === "escape") && isFront) {
        /* Round BC: a press or Escape inside the page, for what the builder has open over it (publish-panel.tsx CANVAS_PRESS_EVENT). */
        window.dispatchEvent(new CustomEvent(CANVAS_PRESS_EVENT, { detail: m.type }))
        window.dispatchEvent(new Event("storelib:canvas-input"))
      } else if (m.type === "clip-key" && isFront) {
        /* Cmd/Ctrl+C or V pressed inside the page: the editor copies or pastes the open section (editor page, clip keys). */
        const key = (m as { key?: unknown }).key
        if (key === "copy" || key === "paste") window.dispatchEvent(new CustomEvent("storelib:clip-key", { detail: key }))
      } else if (m.type === "add-section" && inspecting.current && isFront) {
        const a = m as { before?: unknown; after?: unknown }
        onAddAt.current?.({ before: typeof a.before === "string" ? a.before : null, after: typeof a.after === "string" ? a.after : null })
      } else if (m.type === "add-block" && inspecting.current && isFront) {
        /* Round 12: Add block between two blocks, pressed in the page. Its box is the frame's, moved into the editor's page. */
        const a = m as { sectionId?: unknown; parent?: unknown; before?: unknown; after?: unknown; top?: unknown; left?: unknown; width?: unknown; height?: unknown }
        const frame = frames.current.get(slot.n)?.getBoundingClientRect()
        const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0)
        if (typeof a.sectionId === "string" && typeof a.before === "string" && typeof a.after === "string" && frame) {
          onAddBlockAt.current?.(
            { sectionId: a.sectionId, parent: Array.isArray(a.parent) ? a.parent.filter((x): x is string => typeof x === "string") : [], before: a.before, after: a.after },
            { top: frame.top + n(a.top), left: frame.left + n(a.left), width: n(a.width), height: n(a.height) },
          )
        }
      } else if (m.type === "pick" && typeof m.sectionId === "string" && inspecting.current && isFront) {
        onSelect.current(m.sectionId, Array.isArray(m.blockPath) ? m.blockPath.filter((x): x is string => typeof x === "string") : [])
      }
    }
    window.addEventListener("message", onMessage)
    return () => window.removeEventListener("message", onMessage)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compatTheme])

  /*
    THE FRAME'S OWN LOAD EVENT, WHATEVER THE PAGE SAID. The page's messages
    are how the canvas knows it has drawn, and a message can be missed (sent
    before anything listened, or a theme script that stops the bridge). The
    frame element's load event is the browser's, so it is heard whatever
    order things happened in: a page that has loaded is asked again whether
    it is ready ("hello", canvas-bridge.ts), and is shown.
  */
  /* A shell on the canvas origin: "shell-ready" sends it its page, and "frame-load" is the page's own load event (heard as onFrameLoad below). */
  const onFrameLoadRef = useRef<(n: number) => void>(() => {})
  const deliverRelayRef = useRef(deliverRelay)
  deliverRelayRef.current = deliverRelay
  useEffect(() => {
    const onShell = (e: MessageEvent) => {
      const from = e.source as Window | null
      const origin = from ? relayed.get(from) : undefined
      if (origin === undefined || e.origin !== origin) return
      const m = e.data as { storelib?: number; type?: string } | null
      if (!m || m.storelib !== 1 || (m.type !== "shell-ready" && m.type !== "frame-load")) return
      let n = -1
      frames.current.forEach((f, k) => { if (f.contentWindow === from) n = k })
      if (n < 0) return
      if (m.type === "shell-ready") deliverRelayRef.current(n)
      else onFrameLoadRef.current(n)
    }
    window.addEventListener("message", onShell)
    return () => window.removeEventListener("message", onShell)
  }, [])
  const onFrameLoad = (n: number) => {
    const at = slotsRef.current.findIndex((x) => x.n === n)
    /*
      ═════════════════════════════════════════════════════════════════════
       A PAGE THAT LEFT THE CANVAS IS DRAWN AGAIN (round 1023)
      ═════════════════════════════════════════════════════════════════════
      A theme that plays its own page transition opens the next page itself
      (location.href, once its overlay has played), and the frame goes to an
      address that is no canvas at all: the builder's own host, a page with
      no sections, nothing of this one's scripts. The page said so as it went
      ("leaving" and "navigate" at pagehide), but a message sent while its
      document is being unloaded comes from a window that is no longer the
      frame's (e.source matches no frame, measured in Chromium), so neither
      was ever heard: the canvas was left on that dead page, which neither
      scrolls nor selects (scripts/check-canvas-freeze.mjs, a page
      transition link pressed). The frame's own load event is the
      browser's, and a frame drawn from markup loads once: a second load is
      the page having left. The link the theme took is opened as the
      editor would open it ("taken", said as the theme took it), and
      otherwise the page is drawn again where it was.
    */
    if (at >= 0) {
      const slot = slotsRef.current[at]
      slot.loads = (slot.loads ?? 0) + 1
      if (slot.loads > 1) {
        slot.ready = false
        if (at === 0) hideGone(n, true)
        const taken = slot.taken && Date.now() - slot.taken.at < 8000 ? slot.taken : null
        slot.taken = undefined
        if (at === 0 && taken && navigateFromRef.current(n, taken.href, taken.chrome)) return
        if (compatTheme) {
          try {
            loadBehind(draw(sectionsRef.current), slot.key, sectionsRef.current)
          } catch (e) {
            console.error("[compat-canvas] the page could not be drawn", e)
          }
        }
        return
      }
    }
    if (at < 0) {
      const away = keptRef.current.find((x) => x.n === n)
      /* A kept page that went elsewhere is not that page any more: never brought back. */
      if (away) {
        away.loads = (away.loads ?? 0) + 1
        if (away.loads > 1) { setKept((prev) => prev.filter((x) => x.n !== n)); return }
      }
      if (away && !away.ready) sendTo(frames.current.get(n)?.contentWindow, { storelib: 1, type: "hello" })
      return
    }
    const slot = slotsRef.current[at]
    if (!slot.ready) sendTo(frames.current.get(n)?.contentWindow, { storelib: 1, type: "hello" })
    /*
      In front: shown once it says its first screen is in ("loaded"), or
      FIRST_PAINT_MS after it said it was ready. A page that has said
      neither by its load event is shown a moment after it. The load event
      itself is not the first screen: a picture the theme loads lazily is
      not waited for by it, and the page landed with its hero still empty.
    */
    if (at === 0) {
      if (!slot.ready) window.setTimeout(() => setPainted(true), 400)
    } else {
      /* Behind: its own "loaded" brings it forward in a frame; this is for a page whose message never comes. */
      window.setTimeout(() => { if (!slot.loaded) promote(n) }, 400)
    }
  }

  onFrameLoadRef.current = onFrameLoad
  /* A frame gone is forgotten (THE CANVAS ON A SITE OF ITS OWN), so no page it was to be sent is held on to. */
  useEffect(() => {
    const live = new Set<number>([...slots.map((x) => x.n), ...kept.map((x) => x.n), ...(handover ? [handover.n] : [])])
    for (const n of [...relayUrls.current.keys()]) {
      if (live.has(n)) continue
      relayUrls.current.delete(n)
      relayDocs.current.delete(n)
      relayDelivered.current.delete(n)
    }
  }, [slots, kept, handover])

  /*
    A FRAME THAT SAYS NOTHING IS SHOWN AS IT IS after FRAME_CAP_MS, and a
    canvas with nothing to show after SLOW_MS says so and offers Try again.
    Both are said to the error log once.
  */
  const hasSlot = slots.length > 0
  const blocked = failure === "files" || failure === "draw" || themeUnreadable
  useEffect(() => {
    if (shown || blocked) return
    const t = window.setTimeout(() => {
      if (slotsRef.current.length > 0) {
        setPainted(true)
        reportLoadProblem("compat-canvas", "the page never said it had drawn; shown as it is")
      }
    }, FRAME_CAP_MS)
    return () => window.clearTimeout(t)
  }, [shown, blocked, hasSlot, attempt])
  useEffect(() => {
    if (shown || stuck) return
    const t = window.setTimeout(() => {
      setFailure((f) => f ?? "slow")
      reportLoadProblem("compat-canvas", `nothing to show after ${SLOW_MS / 1000}s`)
    }, SLOW_MS)
    return () => window.clearTimeout(t)
  }, [shown, stuck, attempt])
  /* The page arrived after all: whatever was said about it goes. */
  useEffect(() => { if (shown && failure === "slow") setFailure(null) }, [shown, failure])

  const retry = () => {
    /* Anything but a slow wait asks for the theme's files afresh: an answer that could not be read is not read again. */
    if (failure !== "slow") {
      forgetCompatFiles(installId)
      setCompatFiles(null)
    }
    setFailure(null)
    setPainted(false)
    setSlots([])
    setKept([])
    setAttempt((n) => n + 1)
  }

  /*
    THE THEME'S FILES ASKED AGAIN BY THEMSELVES (round 68). A read that failed every try (compat-files.ts) waited for
    Try again, under words about the connection, when most often the server had been slow a moment: right after a
    Publish its database is busy for a while. It is asked again after FILES_AGAIN_MS, and at once when the browser is
    back online, and said as a slow wait meanwhile. Only after the last is it said as a failure, with Try again.
  */
  const [filesAgain, setFilesAgain] = useState(0)
  const retryRef = useRef(retry)
  retryRef.current = retry
  const againLeft = failure === "files" && filesAgain < FILES_AGAIN_MS.length
  useEffect(() => {
    if (!againLeft) return
    const go = () => {
      setFilesAgain((n) => n + 1)
      retryRef.current()
    }
    const t = window.setTimeout(go, FILES_AGAIN_MS[filesAgain])
    window.addEventListener("online", go)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener("online", go)
    }
  }, [againLeft, filesAgain])
  useEffect(() => { if (shown) setFilesAgain(0) }, [shown])
  const problem = themeUnreadable ? "draw" : failure === "files" && againLeft ? "slow" : failure

  const compat = compatOf(settings)
  return (
    <div ref={box} className="relative w-full" style={{ height }} data-compat-canvas={compat?.theme ?? ""}>
      {/* Until the theme's first page has painted: the shape of a page, still, never a blank sheet or a line of text. */}
      <CanvasPlaceholder hidden={shown} label={`Loading ${compat?.theme ?? "the theme"}`} />
      {!shown && problem ? <CanvasProblem kind={problem} {...PROBLEM_WORDS[problem]} onRetry={retry} /> : null}
      {slots.length === 0 ? null : (
        <div className="sticky top-0 h-full w-full" style={{ height }}>
          {/*
            IN THE ORDER THEY WERE MADE, NEVER MOVED. Which page is in front is
            the slot order (slots[0]); the frames themselves stay where they
            were put in the page. Rendered in the slot order, a page coming
            forward reordered them, React moved the page being left in the
            document, and a frame that is moved loads its page again. That
            page then said it was ready, was taken for a page behind, and was
            brought forward over the one just opened: a header link showed
            the new page for a moment and went back, or the two swapped back
            and forth (measured in scripts/check-builder-nav19.ts: after a
            second link the canvas was left on its grey outline).
          */}
          {/*
            THE PAGE BEHIND IS UNDER THE FRONT, NOT HIDDEN. `visibility:
            hidden` kept the browser from drawing it at all (and from running
            its animation frames), so it was only drawn once it was already in
            front. Under the front frame (opaque, white) it is drawn exactly
            as it will be seen and is covered until the front is taken away.
          */}
          {/*
            THE PAGE BEING LEFT, while it fades off the page that came forward
            (handover): over it, taking no pointer, still the same frame in the
            same place, so nothing about it loads again.
          */}
          {/*
            KEPT PAGES are frames like the others, in the same order, so a page
            going from kept to behind to front is never moved either. One drawn
            ahead lies under the front like a page behind, drawing itself whole;
            one that has been shown already is out of sight until it is wanted
            again, so its slideshows and animations cost nothing meanwhile.
          */}
          {[...(handover && !slots.some((x) => x.n === handover.n) ? [...slots, handover] : [...slots]), ...kept.filter((k) => !slots.some((x) => x.n === k.n) && k.n !== handover?.n)].sort((a, b) => a.n - b.n).map((slot) => {
            const i = slots.indexOf(slot)
            const role = i === 0 ? "front" : i > 0 ? "behind" : slot === handover ? "leaving" : slot.ahead ? "ahead" : "kept"
            /* THE CANVAS ON A SITE OF ITS OWN: the shell's address, its page sent once it is there; a shell may hold its own origin, the page in it never does (canvas-shell.ts). */
            const relay = relayFor(slot.n)
            if (relay && !relayDelivered.current.has(slot.n)) relayDocs.current.set(slot.n, slot.html)
            return (
              <iframe
                key={slot.n}
                ref={(el) => {
                  if (el) {
                    frames.current.set(slot.n, el)
                    if (relay && CANVAS_ORIGIN && el.contentWindow) relayed.set(el.contentWindow, CANVAS_ORIGIN)
                  } else frames.current.delete(slot.n)
                }}
                title={`${compat?.theme ?? "Theme"} preview`}
                {...(relay ? { src: relay } : { srcDoc: slot.html })}
                onLoad={() => (relay ? deliverRelay(slot.n) : onFrameLoad(slot.n))}
                sandbox={relay ? "allow-scripts allow-same-origin allow-forms allow-popups" : "allow-scripts allow-forms allow-popups"}
                data-compat-frame={role}
                aria-hidden={i === 0 ? undefined : true}
                tabIndex={i === 0 ? undefined : -1}
                className="absolute inset-0 block h-full w-full border-0 bg-white"
                style={role === "front" ? { zIndex: 1, pointerEvents: leavingFrom === slot.n || goneFrom === slot.n ? "none" : undefined, ...(goneFrom === slot.n ? { visibility: "hidden" as const } : {}) } : role === "leaving" ? { zIndex: 2, pointerEvents: "none" } : role === "kept" ? KEPT_STYLE : { zIndex: 0, pointerEvents: "none" }}
              />
            )
          })}
          {ghost && props.inspectorEnabled && props.selectedSectionId === ghost.id && (
            <div ref={placeGhost} aria-hidden id={`wb-section-${ghost.id}`} className="pointer-events-none absolute" style={{ top: ghost.top, left: ghost.left, width: ghost.width, height: ghost.height }} />
          )}
        </div>
      )}
    </div>
  )
}

/** The website's own host, for the page's canonical (canonical_url), when the builder knows the address. */
function canonicalOf(siteUrl: string | undefined): { canonicalHost?: string } {
  if (!siteUrl) return {}
  try {
    return { canonicalHost: new URL(siteUrl).host }
  } catch {
    return {}
  }
}

/*
  WHAT THE CANVAS SHOWS BEFORE THE THEME HAS PAINTED. An imported theme's
  first page takes a moment: its files are read, the page is drawn, its
  stylesheets and pictures load in the frame. That moment was a line of grey
  text and then a white sheet. Now it is the outline of a page (a header, a
  large picture, a row of cards) in the builder's lightest grey, not pulsing,
  and it fades once the page under it has painted.
*/
function CanvasPlaceholder({ hidden, label }: { hidden: boolean; label: string }) {
  return (
    <div
      aria-hidden={hidden || undefined}
      aria-busy={!hidden || undefined}
      aria-label={hidden ? undefined : label}
      data-canvas-placeholder={hidden ? "gone" : "up"}
      className="pointer-events-none absolute inset-0 z-[1] overflow-hidden bg-white transition-opacity duration-[220ms] ease-out"
      style={{ opacity: hidden ? 0 : 1, visibility: hidden ? "hidden" : "visible", transitionProperty: "opacity, visibility" }}
    >
      <PageOutline />
    </div>
  )
}

/* How long the changes to a theme's start-up scripts must stop before the page is drawn again for them. */
const SCRIPTS_SETTLE_MS = 400
/* A theme setting whose change is one value, never a run of them (ONE CHOICE, SHOWN AT ONCE). */
const DISCRETE_SETTINGS = new Set(["select", "radio", "checkbox", "color_scheme", "font_picker", "text_alignment"])
/* A PAGE WORN BY EDITS (drawAndPatch): a change that swaps at least this many sections, and half the page or more, draws the page again behind it. */
const MASSIVE_SWAP_MIN = 3
/* Sections swapped into one page since it loaded before it is drawn fresh, once the edits stop for FRESH_SETTLE_MS. */
const WORN_SWAPS = 40
const FRESH_SETTLE_MS = 1_500

/* The theme's files asked again by themselves after a failed read, after each of these (round 68). */
const FILES_AGAIN_MS = [3_000, 10_000, 30_000]

/* "slow" is not a failure yet: the page is still being asked for, and comes in under this if it arrives. */
const PROBLEM_WORDS = {
  slow: { title: "This is taking longer than usual", body: "Your theme is still loading." },
  files: { title: "Your theme didn't load", body: "Check your connection and try again." },
  draw: { title: "This page couldn't be shown", body: "Try again. If it keeps happening, reload the editor." },
} as const

/* ── What a drawn page is, to compare one with the next ───────────────────── */

export interface DocShape {
  /** The head's scripts, by address: a change here is a different page. */
  head: string
  /**
   * The rest of the head (meta, link, title), each as drawn, by position: a
   * theme that prints a setting there (`<meta name="theme-color">`, a font's
   * preload) has it changed in place, never the page loaded again.
   */
  headNodes: string[]
  styles: string[]
  /** The <style>s the layout draws in the body, around the sections, by position. */
  bodyStyles: string[]
  fonts: string[]
  htmlAttrs: Record<string, string>
  bodyAttrs: Record<string, string>
  /** <body> with every section, script and style taken out: what the layout draws around the sections. */
  skeleton: string
  /** Every section, in the order drawn, by id: its markup. */
  sections: Map<string, string>
  order: { id: string; group: string }[]
  /**
   * The head as the page holds what was drawn of it (every node the canvas
   * marked drawn, and every script as a mark with its address), each as
   * markup, in order: what the frame changes in place when a stylesheet, a
   * meta or a script comes or goes (round 1023, part 2, THE MARKS below).
   */
  headLayout?: string[]
  /** <body> with each section, script and noscript as a mark in its place: the layout around the sections, to change in place. */
  bodyLayout?: string
  /**
   * The theme's own inline scripts outside every section, as their type and
   * text, in order (round BC). A theme prints settings for its JavaScript
   * there (`window.theme = { settings: ... }`, a JSON block), and its
   * JavaScript reads them once, when the page starts: written into the page
   * they change nothing, so a change here draws the page again (planPatch,
   * `scripts`). Storelib's own scripts are not among them.
   */
  scripts?: string[]
  /** Every script's address in the page, sections' included (round 13: a theme script whose file changed, THEME CODE THAT CHANGED). */
  srcs?: string[]
}

/*
  THE MARKS A LAYOUT IS WRITTEN WITH (round 1023, part 2). A section, a
  script and a noscript stand in a layout as an empty <template> carrying
  which one it is: the frame finds the section by its id and never moves
  or re-runs any of them; a script added to the head by a setting is the
  one thing it starts (canvas-bridge.ts, relayout).
*/
const LAYOUT_SECTION = "data-sl-sec"
const LAYOUT_SCRIPT = "data-sl-js"
const LAYOUT_NOSCRIPT = "data-sl-ns"
const markOf = (doc: Document, attr: string, value: string) => {
  const t = doc.createElement("template")
  t.setAttribute(attr, value)
  return t
}

const attrsOf = (el: Element): Record<string, string> => Object.fromEntries(Array.from(el.attributes).map((a) => [a.name, a.value]))
/* A script the canvas or Storelib's runtime adds (marked, or reading the canvas's own globals): drawn differently each time (where the page was scrolled to, what is in storage), never the theme's. */
const ownScript = (el: Element) => Array.from(el.attributes).some((a) => a.name.startsWith("data-sl") || a.name.startsWith("data-storelib")) || /__sl[A-Z]|storelib:\s*1\b/.test(el.textContent ?? "")

export function docShape(html: string): DocShape {
  const doc = new DOMParser().parseFromString(html, "text/html")
  const styles: string[] = []
  const fonts: string[] = []
  const head: string[] = []
  const headNodes: string[] = []
  for (const el of Array.from(doc.head.children)) {
    if (el.tagName === "STYLE") { styles.push(el.textContent ?? ""); continue }
    if (el.tagName === "LINK" && el.hasAttribute("data-storelib-font")) { fonts.push(el.getAttribute("href") ?? ""); continue }
    if (el.tagName === "SCRIPT") { head.push(`<script ${el.getAttribute("src") ?? ""}>`); continue }
    /* Read as text by a page that runs scripts and as markup here: never compared. */
    if (el.tagName === "NOSCRIPT" || el.tagName === "TEMPLATE") continue
    headNodes.push(el.outerHTML)
  }
  const sections = new Map<string, string>()
  const order: { id: string; group: string }[] = []
  for (const el of Array.from(doc.body.querySelectorAll(".shopify-section[data-section-id]"))) {
    const id = el.getAttribute("data-section-id") ?? ""
    sections.set(id, el.outerHTML)
    order.push({ id, group: /shopify-section-group-([a-z0-9_-]+)/i.exec(el.className)?.[1] ?? "" })
  }
  const headLayout = Array.from(doc.head.children)
    .filter((el) => el.tagName === "SCRIPT" || el.hasAttribute("data-sl-d"))
    .map((el) => (el.tagName === "SCRIPT" ? markOf(doc, LAYOUT_SCRIPT, el.getAttribute("src") ?? "").outerHTML : el.outerHTML))
  /* What is read from the whole document first: the body is changed in place below, the document being this function's own. */
  const scripts = Array.from(doc.querySelectorAll("script:not([src])"))
    .filter((el) => !el.closest(".shopify-section[data-section-id]") && !ownScript(el))
    .map((el) => `${el.getAttribute("type") ?? ""}|${el.textContent ?? ""}`)
  const srcs = Array.from(doc.querySelectorAll("script[src]")).map((el) => el.getAttribute("src") ?? "")
  const htmlAttrs = attrsOf(doc.documentElement)
  const bodyAttrs = attrsOf(doc.body)
  const laid = doc.body.cloneNode(true) as HTMLElement
  laid.querySelectorAll(".shopify-section[data-section-id]").forEach((el) => el.replaceWith(markOf(doc, LAYOUT_SECTION, el.getAttribute("data-section-id") ?? "")))
  laid.querySelectorAll("script").forEach((el) => el.replaceWith(markOf(doc, LAYOUT_SCRIPT, el.getAttribute("src") ?? "")))
  laid.querySelectorAll("noscript").forEach((el) => el.replaceWith(markOf(doc, LAYOUT_NOSCRIPT, "")))
  /*
    The skeleton from the parsed body itself, not a second deep copy of it
    (push lag, round 2): on a long page of a store theme the two copies were
    a fifth of what comparing a drawing cost.
  */
  const body = doc.body
  body.querySelectorAll(".shopify-section[data-section-id], script").forEach((el) => el.remove())
  const bodyStyles: string[] = []
  body.querySelectorAll("style").forEach((el) => {
    bodyStyles.push(el.textContent ?? "")
    el.remove()
  })
  return { head: head.join("\n"), headNodes, styles, bodyStyles, fonts, htmlAttrs, bodyAttrs, skeleton: body.innerHTML, sections, order, headLayout, bodyLayout: laid.innerHTML, scripts, srcs }
}

const sameRecord = (a: Record<string, string>, b: Record<string, string>) => {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k])
}
const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i])

/**
 * What to send a page drawn as `from` so it reads as `to`, or null when the
 * page has to be loaded again. A stylesheet's text, the head's meta and
 * links and the body's own styles are changed in place (round 1022: a theme
 * printing its accent in `<meta name="theme-color">` had the page loaded
 * again for every value of a colour dragged, 36 times).
 *
 * THE LAYOUT AROUND THE SECTIONS IS CHANGED IN PLACE TOO (round 1023, part
 * 2). A theme setting the layout prints outside every section loaded the
 * whole page again, and the owner saw the canvas refresh and then freeze
 * (scripts/check-theme-settings-live.mjs, on the Materia store): a cookie
 * banner's words or its switch, a back to top button, a <style> there only
 * while Shadow is on, a script in the head only while Search suggestions
 * is on, a custom tag in the head. Each comes as `layout`, the layout's
 * marked markup before and after (DocShape headLayout, bodyLayout), which
 * the frame compares and changes node by node where it stands
 * (canvas-bridge.ts, relayout), keeping the sections, the scripts that ran
 * and whatever the theme's scripts added. Only a page drawn without those
 * marks, or one whose layout the frame cannot match, is loaded again.
 *
 * `<html>`'s and `<body>`'s attributes go with what they were drawn as
 * (htmlFrom, bodyFrom), so a class the theme's script added (js, loaded)
 * stays where a setting changes another.
 */
export function planPatch(from: DocShape, to: DocShape): { empty: boolean; message: Record<string, unknown>; swaps: { id: string; html: string }[]; scripts?: boolean } | null {
  /* A theme script whose file changed (a push, the code editor): a new page, never the new script run over the old one (THEME CODE THAT CHANGED). */
  if (from.srcs && to.srcs && scriptFileChanged(from.srcs, to.srcs)) return null
  const headMoved = from.head !== to.head || from.styles.length !== to.styles.length || from.headNodes.length !== to.headNodes.length
  const bodyMoved = from.skeleton !== to.skeleton || from.bodyStyles.length !== to.bodyStyles.length
  if (headMoved && !(from.headLayout && to.headLayout)) return null
  if (bodyMoved && !(from.bodyLayout !== undefined && to.bodyLayout !== undefined)) return null
  const message: Record<string, unknown> = {}
  const layout: { head?: [string[], string[]]; body?: [string, string] } = {}
  if (headMoved) layout.head = [from.headLayout!, to.headLayout!]
  else {
    if (from.styles.some((x, i) => x !== to.styles[i])) message.styles = to.styles
    if (!sameList(from.headNodes, to.headNodes)) message.headNodes = to.headNodes
    if (from.fonts.join("\n") !== to.fonts.join("\n")) message.fonts = to.fonts
  }
  if (bodyMoved) layout.body = [from.bodyLayout!, to.bodyLayout!]
  else if (from.bodyStyles.some((x, i) => x !== to.bodyStyles[i])) message.bodyStyles = to.bodyStyles
  if (layout.head || layout.body) message.layout = layout
  if (!sameRecord(from.htmlAttrs, to.htmlAttrs)) { message.htmlAttrs = to.htmlAttrs; message.htmlFrom = from.htmlAttrs }
  if (!sameRecord(from.bodyAttrs, to.bodyAttrs)) { message.bodyAttrs = to.bodyAttrs; message.bodyFrom = from.bodyAttrs }
  const remove = from.order.filter((x) => !to.sections.has(x.id)).map((x) => x.id)
  if (remove.length) message.remove = remove
  /* A section whose markup changed is swapped in its place (canvas-bridge.ts, swap); one added is put where it goes; one only moved is moved. */
  const swaps = to.order.filter((x) => from.sections.has(x.id) && from.sections.get(x.id) !== to.sections.get(x.id)).map((x) => ({ id: x.id, html: to.sections.get(x.id)! }))
  const kept = from.order.filter((x) => to.sections.has(x.id)).map((x) => x.id)
  const moved = kept.join("|") !== to.order.filter((x) => from.sections.has(x.id)).map((x) => x.id).join("|")
  const added = to.order.some((x) => !from.sections.has(x.id))
  if (moved || added) message.order = to.order.map((x) => ({ ...x, html: from.sections.has(x.id) ? undefined : to.sections.get(x.id) }))
  /* A theme's script outside the sections drawn with another setting (DocShape scripts): the page is drawn again for its JavaScript to start with it. */
  const scripts = !!from.scripts && !!to.scripts && !sameList(from.scripts, to.scripts)
  return { empty: Object.keys(message).length === 0 && swaps.length === 0 && !scripts, message, swaps, ...(scripts ? { scripts } : {}) }
}
