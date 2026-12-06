/**
 * ===========================================================================
 *  THE THEME MARKETPLACE: WHAT A LISTING IS, AND HOW A LIST IS NARROWED
 * ===========================================================================
 * One listing is one theme a creator can add: a name, who made it, a
 * category, a price (free, a price, or Pro plan only), a cover and its
 * screenshots. No description, by the owner's choice: the pictures and the
 * live preview say what a theme is.
 *
 * Listings live in `theme_marketplace_listings` (supabase/sql/run-now/
 * 252_theme_marketplace_and_plan_overrides.sql), written from /admin/themes.
 * Storelib's own templates are listed from code as well (CODE_TEMPLATES), so
 * the library and the marketplace have them on a fresh deploy, before that
 * SQL has run and with nothing uploaded. A row with a template's address in
 * the table only changes how it is shown.
 *
 * THE TEMPLATES (templates rounds 16 to 18). Eleven starting websites made
 * from one theme, Materia: its files once (theme-packages/materia/base) and a small
 * overlay per template (theme-packages/materia/templates/<template>). Add
 * composes the two on the server and hands the result to the import every
 * theme zip goes through (lib/themes/template-packages.ts). The native
 * Storelib Default (theme-registry.ts) is no longer listed: its code still
 * draws the websites made with it.
 *
 * Pure and client safe: the library cards, the marketplace page and the
 * admin form all read this file.
 */
import { THEME_INDUSTRIES } from "@/lib/website-builder/theme-registry"
import { versionedPreviewUrl } from "./template-preview-version"

export type ThemeTier = "free" | "paid" | "pro"
export const THEME_TIERS: readonly ThemeTier[] = ["free", "paid", "pro"]

export type ThemeSort = "featured" | "newest" | "name" | "price"
export const THEME_SORTS: readonly { id: ThemeSort; label: string }[] = [
  { id: "featured", label: "Featured" },
  { id: "newest", label: "Newest" },
  { id: "name", label: "Name" },
  { id: "price", label: "Price" },
]

/**
 * The categories a theme is filed under: the industries the registry already
 * names, and two the marketplace has that no native theme does (templates
 * round 16: a clothing store and a fitness coach are neither "General" nor
 * "Coaching and consultants"). Round 18 removed the skincare template and
 * with it "Beauty", which nothing else was filed under.
 */
export const THEME_CATEGORIES: readonly { key: string; label: string }[] = [
  ...THEME_INDUSTRIES.map((i) => ({ key: i.key, label: i.label })),
  { key: "fashion", label: "Fashion" },
  { key: "fitness", label: "Fitness" },
]

export function categoryLabel(key: string | null | undefined): string {
  return THEME_CATEGORIES.find((c) => c.key === key)?.label ?? "General"
}

/** What kind of zip a listing carries, as the import pipeline reads it. */
export type ThemePackageKind = "storelib" | "shopify" | "export"

export interface ThemeListing {
  id: string
  slug: string
  name: string
  author: string
  authorAvatar: string | null
  category: string
  tier: ThemeTier
  /** Cents, for a paid theme. 0 otherwise. */
  priceCents: number
  /** The card's picture. A tall full page screenshot pans on hover; null draws the theme from its definition. */
  cover: string | null
  screenshots: string[]
  /** A sentence or two under the name on its marketplace page, written in /admin/themes (RUN_THEME_RELEASES.sql). */
  description?: string | null
  /** The cover at a phone's width, when one was uploaded; also screenshots[1]. */
  phoneCover?: string | null
  /** A registry theme (lib/website-builder/theme-registry.ts) this listing adds, for Storelib's own. */
  builtinThemeId: string | null
  /**
   * A template that ships with Storelib's code, as "<package>/<template>"
   * (theme-packages/<package>/templates/<template>). Add composes it on the
   * server and imports it; there is no stored zip and no table row to need.
   */
  codePackage: string | null
  /** True when there is a zip for it, stored or shipped with the code, which Add imports. */
  hasPackage: boolean
  packageKind: ThemePackageKind | null
  /** A live store made with it, shown in the preview frame when the theme cannot be drawn here. */
  demoUrl: string | null
  published: boolean
  sortOrder: number
  createdAt: string
}

/** The default template's address. It was the native theme's; the template took its place. */
export const DEFAULT_LISTING_SLUG = "storelib-default"

/** The theme package the templates are made from (theme-packages/<package>). */
export const CODE_THEME_PACKAGE = "materia"

/**
 * THE DEFAULT (r63). The template every new website starts from: the Storelib
 * Default Browse themes shows, the Sundry sample shop
 * (theme-packages/materia/templates/default), never the native registry theme
 * of the same name (lib/website-builder/theme-registry.ts STORELIB_DEFAULT_ID),
 * which is retired. A first visit (lib/website-builder/starter-website.ts),
 * Start from blank (lib/website-builder/create-website.ts) and the AI
 * builder's fallback (lib/storelib-ai/materia/reference.ts) all read this.
 */
export const DEFAULT_CODE_TEMPLATE = "default"
/** Its marketplace listing's id and package, as builtinListings() writes them. */
export const DEFAULT_TEMPLATE_LISTING_ID = `template-${CODE_THEME_PACKAGE}-${DEFAULT_CODE_TEMPLATE}`
export const DEFAULT_TEMPLATE_PACKAGE = `${CODE_THEME_PACKAGE}/${DEFAULT_CODE_TEMPLATE}`
/** The name a starter website is given: the listing's own. */
export const DEFAULT_TEMPLATE_NAME = "Storelib Default"

/** One starting website: its address, its overlay folder, its name and where it is filed. */
export interface CodeTemplate {
  slug: string
  template: string
  name: string
  category: string
}

/** In the order the library shows them; the first is the default. */
export const CODE_TEMPLATES: readonly CodeTemplate[] = [
  { slug: DEFAULT_LISTING_SLUG, template: DEFAULT_CODE_TEMPLATE, name: DEFAULT_TEMPLATE_NAME, category: "general" },
  { slug: "clothing", template: "clothing", name: "Clothing", category: "fashion" },
  { slug: "merch", template: "merch", name: "Merch", category: "creators" },
  { slug: "digital-products", template: "digital", name: "Digital products", category: "digital" },
  /* Templates round 19: digital art books, a diptych hero, subjects and a look inside, after the owner's Echoes reference. */
  { slug: "art-books", template: "artbooks", name: "Art books", category: "ebooks" },
  /* Templates round 22: remade as a traditional foods cookbook shop, broths, offal, ferments and meal plans in print and as ebooks, built from the theme's own sections. */
  { slug: "ebooks", template: "ebooks", name: "Cookbook", category: "ebooks" },
  { slug: "fitness", template: "fitness", name: "Fitness", category: "fitness" },
  /* Templates round 18: remade as a course school, a flagship course with smaller ones beside it. */
  { slug: "landing-page", template: "landing", name: "Course", category: "courses" },
  /* Templates round 18: a creator's personal home page, after the owner's reference. */
  { slug: "creator-landing", template: "creator", name: "Creator Landing", category: "courses" },
  /* Templates round 17: narrower ones, for the shops that are opening now (round 18 removed Skincare, round 20 Tour merch). */
  { slug: "streetwear", template: "streetwear", name: "Lifestyle label", category: "fashion" },
  { slug: "sample-packs", template: "samples", name: "Sample packs", category: "music" },
  { slug: "templates-shop", template: "workspace", name: "Notion templates", category: "design" },
  /* Templates round 19: a clothing shop on a night sky, products floating with a glow, after the owner's reference. */
  { slug: "space-clothing", template: "space", name: "Night shop", category: "fashion" },
  /* Templates round 19: a pastel poster shop with wavy bands and framed prints, after the owner's reference. */
  { slug: "posters", template: "posters", name: "Poster shop", category: "design" },
  /* Templates round 20: a life and business coach, an arched portrait, ways to work together with prices and a free first call, after the owner's reference. Round 22: now a running coach, built from the theme's own sections. */
  { slug: "coach", template: "coach", name: "Running coach", category: "coaching" },
  /* Templates round 20: one course sold by a video sales letter on a starry black page, then a call to book, after the owner's reference. */
  { slug: "vsl-course", template: "vsl", name: "Video sales letter", category: "courses" },
  /* Templates round 20: a one page course site, outlined labels and accent words, a curriculum that opens and a form card, after the owner's onepage reference. */
  { slug: "online-course", template: "course2", name: "Online course", category: "courses" },
  /* Templates round 20: a one offer course sales page, after the owner's reference. Round 25: Arch Pilates, a six week online reformer Pilates course in clay on white, with a split hero; the offer is the course product itself (the theme's featured product) in place of price cards. */
  { slug: "course-landing", template: "courselanding", name: "Course landing", category: "courses" },
  /* Templates round 20: a merch shop on an old desktop, product windows, a taskbar with a Start menu, quick view and added to cart dialogs. */
  { slug: "retro-merch", template: "retro", name: "Retro desktop", category: "creators" },
  /* Templates round 21: an author's book landing page. Round 23: remade as one ebook's sales page after the owner's reference (Hold the Room, a public speaking playbook): a dark hero with the book, open spreads, reader quotes on an orange band, the six parts of a talk, who it is for and the author. Round 25: Keep Them Alive, a houseplant care ebook, with a drawn cover around a real leaf and a Windowsill logo. */
  { slug: "author-book", template: "authorbook", name: "Ebook", category: "ebooks" },
  /* Templates round 21: a content creator teaching online business, a hero with her photo and floating video and podcast cards, start here steps, videos, courses, a newsletter band, the podcast and where to follow. */
  { slug: "content-creator", template: "creatorpro", name: "Content creator", category: "creators" },
  /* Templates round 21: a coach and creator's personal brand site, a dark hero with the person, the show, programmes as wide panels, a free worksheet and client stories, after the owner's reference. */
  { slug: "coach-creator", template: "coachpro", name: "Coach creator", category: "coaching" },
  /* Templates round 25: Mateo Ruiz, a personal strength coach in Valencia and online, on warm film photographs of one coach with his clients: a full bleed hero, the coach, three ways to work together, programs, how coaching works, the plan in the app, progress shown honestly, client quotes, questions and a weekly email, built from the theme's own sections. */
  { slug: "personal-trainer", template: "trainer", name: "Personal trainer", category: "coaching" },
  /* Templates round 21: Digital Renaissance, a dark course funnel for using AI in a business: offer, problem and fix, curriculum, bonuses, instructor, pricing, guarantee and questions, with a sign up window. */
  { slug: "digital-renaissance", template: "renaissance", name: "Digital Renaissance", category: "courses" },
  /* Templates round 21: a merch shop on a sunny XP style desktop, a hill under a blue sky, glossy blue windows, a green button of the shop's own and a taskbar, quick view and added to cart windows. */
  { slug: "xp-merch", template: "xpshop", name: "XP shop", category: "creators" },
  /* Templates round 22: a plain white caps and tees shop, a small logo, search and cart, four across on one light grey ground, a short brand statement, built from the theme's own sections. */
  { slug: "caps-tees", template: "capstees", name: "Caps and tees", category: "fashion" },
  /* Templates round 22: a print on demand apparel store after the owner's reference: a split sale hero, a gift guide, price tiles, new arrivals, a product highlight, big collection tiles, a shop visit banner, email signup and reviews, built from the theme's own sections. */
  { slug: "print-on-demand", template: "podshop", name: "Print on demand", category: "fashion" },
  /* Templates round 23: Strata, an outerwear label after the owner's streetwear reference: trending pieces under tabs, category banners, a list of collections, a story split, an Instagram strip and a big wordmark, built from the theme's own sections. Round 24: Materia's scrolling picture hero with three editorial photographs and a collection for every menu link. Round 25: the round 23 order again on Materia's own sections (product carousels beside a picture, a single big review). */
  { slug: "outerwear", template: "outerwear", name: "Outerwear label", category: "fashion" },
  /* Templates round 23: a second video sales letter, on a light page. Round 25: Paper Garden, an eight week course in loose watercolour florals, in deep teal instead of black. The free lesson plays in a large player with the teacher on its cover, then who it is for, the eight modules, the teacher, student quotes, the offer with a refund, questions and a book a call page, built from the theme's own sections. */
  { slug: "vsl-funnel", template: "vslfunnel", name: "VSL funnel", category: "courses" },
  /* Templates round 23: one Notion template's sales page after the owner's reference, by Northpaper; round 24: the product is Creator OS, a Notion system for content creators, with buyer photos. A hero with the workspace, the pages inside as screenshot cards, who it is for, the extras, the template itself as the offer (round 25: white sections, one card tone), a note from the maker, a wall of buyer notes, questions and a last call, built from the theme's own sections around one card grid (notionpage-cards). */
  { slug: "notion-sales-page", template: "notionpage", name: "Notion sales page", category: "digital" },
  /* Templates round 24, remade in round 25 (Sixth Ward) and in round 26: Redline, by Kurb Club, a streetwear label in red after a streetwear store the owner sent. The home page opens on Materia 1.3.2's Boutique Rail (hoodies and tees hang side on, turn to face you and lift into a focus view; Fleece and Jersey switch the rail), then Try the look (four fits on real models, a pin on each piece, the whole look to the bag), new arrival rows, collection rows, a red story banner, an image with icons, questions beside a photo, a red band and a journal, built from the theme's own sections. */
  { slug: "streetwear-drop", template: "rail", name: "Redline", category: "fashion" },
  /* Templates round 25: Margin, a Notion template creator's website by Nora Lind, after the owner's reference: her photo over a large heading, popular templates as cards, a featured template, how buying works, free templates, the creator, a wall of buyer notes, a newsletter, questions, a templates page with Premium, Free, On sale and Bundles, and a product page for every template, built from the theme's own sections around one hero (notionsite-hero). */
  { slug: "notion-creator", template: "notionsite", name: "Notion creator", category: "digital" },
  /* Templates round 25: Lowmoth, a sample label's dark store after the owner's sample pack reference: a centred hero with short previews floating round the heading, pack cards in rows with a play button on each cover and the preview's own waveform (soundpacks-pack-row), a table of demos with type, file name, BPM and key (soundpacks-track-table), bundles, why buy here, sample reviews with photos and a journal. Each pack page has a demo player, its sounds in the table, what is inside, the DAWs it works in and the licence. Pack art drawn for the template, demo loops synthesised for it. */
  { slug: "sound-packs", template: "soundpacks", name: "Sound packs", category: "digital" },
  /* Templates round 26: Offcut, a small design studio selling downloads of several kinds (fonts, Lightroom presets, Procreate brushes, paper textures, Figma and Canva templates, a pricing guide and a video course): a split hero with the products on a table, the featured font, the shop under tabs by kind, bundles, how buying works (pay, download, licence, updates), the maker, buyer notes, questions and a licence page, built from the theme's own sections. Product pictures are mockups drawn for it. */
  { slug: "digital-studio", template: "digistudio", name: "Digital studio", category: "digital" },
  /* Templates round 29: a Notion template shop by Maya after the owner's cleanslatetemplates.com reference: a ruled paper hero with a fan of template pages that fly in, counts that count up, the study templates playing in a dark player, shelves by category, how buying works in three small working scenes, the maker, a newsletter and a huge wordmark in the footer. Round 30: renamed Octavo (was New Leaf), the opening chalkboard removed, ink blue on paper with Libre Baskerville and Karla, and real looking Notion pages for every picture. */
  { slug: "notion-template-shop", template: "newleaf", name: "Octavo", category: "digital" },
  /* Templates round 68: Coldframe, a shop of LUT packs and video editing assets by one colourist, dark like a grading suite: a log frame against Teal Hour under a line you drag, the packs, where a LUT goes in Premiere Pro, DaVinci Resolve, Final Cut Pro and CapCut, three more before and afters, transitions, overlays and sound effects, what is inside a pack, bundles, the maker, reviews and questions, with a licence page. Every picture is a real Unsplash frame, graded with the pack's own look. */
  { slug: "lut-shop", template: "lutshop", name: "LUT shop", category: "digital" },
  /* Templates round 68: Letterday, a five day challenge funnel for a newsletter course: a sales page with a video, the problem, what you learn, the five days, bonuses, the host, past writers, everything in one price, a refund and questions; an opt-in page with a free lesson; an order step with an order bump; a one time offer with a no thanks link; and a thank you page with next steps. Ivory, sage and deep green in Fraunces and DM Sans, every colour from the theme's colour schemes. Round 70: the same funnel sells Hold the Line, five days of Stoic practice, near black in Instrument Serif and Geist, with a man teaching on a dark stage. Round 72: plaster and ink with one oxblood accent in Cormorant Garamond and Instrument Sans, square corners, and no photographs of people: a sculpture gallery, temples and the sea, graded to one stone tone. */
  { slug: "challenge-funnel", template: "challenge", name: "Challenge funnel", category: "courses" },
  /* Templates round 31: Take One, a six week live cohort for publishing your first YouTube videos, taught by Idris Lund: a black opening with a very large heading and the teacher in a round spotlight, a yellow band of words, who it is for, the six weeks as a rail of cards you scroll sideways (takeone-weeks), how a week runs, four free lessons, the teacher, sample quotes, two ways to join, a refund through week two and questions. White, yellow and black in Syne and Work Sans. */
  { slug: "cohort-course", template: "takeone", name: "Cohort course", category: "courses" },
  /* Templates round 31: Plainwork, a self paced course on freelancing. Wave 20, after the owner said it looked made by AI: Loop to Track, a course on arranging in Ableton Live by Callum Reid, laid out like a Teachable or Podia course page: the course in a drawn arrangement window beside its facts, who it is for, before and after, the syllabus with every lesson and its length (plainwork-syllabus), a whole free lesson, the teacher in his studio, student notes, the course as the offer, a 30 day refund, questions on software and access, and the 128 bar map by email. Paper, ink and one orange in Archivo and IBM Plex Sans. */
  { slug: "self-paced-course", template: "plainwork", name: "Self paced course", category: "courses" },
  /* Templates round 31 (FUNNEL): a high ticket VSL. Wave 20, after the owner said it looked made by AI: Shelf Ready, a 12 week wholesale program for small product brands by Dana Whitlock, built like a coaching application funnel: a talk with chapters on a slide, what you have by week 12, the twelve weeks, who should and should not apply, a case study with numbers, results, the program on one sheet, a stockist promise, the founder, questions on price, time and refunds, and every button to an application. Paper, ink, bottle green and a highlighter yellow in Libre Caslon Text and Hanken Grotesk. */
  { slug: "high-ticket-vsl", template: "vslhigh", name: "High ticket VSL", category: "coaching" },
  /* Templates round 31 (FUNNEL): a link in bio page. Wave 20, after the owner said it looked made by AI: Theo Marsh, a producer and DJ from Leeds, on one column like a musician's link page (linkbio-profile, Stack): a studio photograph, the name and one line, icons to follow, the new single with Pre-save and Bandcamp, a drum kit, three shows, the record, mixing, the radio show and the mailing list. Near black and sodium orange in Anton and Instrument Sans. */
  { slug: "link-in-bio", template: "linkbio", name: "Link in bio", category: "creators" },
]

/** Where a template's pictures live: its home page whole at 1440 wide, and at a phone's width (scripts/build-theme-template-covers.ts takes both). */
export const templateCoverPath = (template: string) => `/themes/${CODE_THEME_PACKAGE}/${template}.webp`
export const templatePhonePath = (template: string) => `/themes/${CODE_THEME_PACKAGE}/${template}-phone.webp`
/**
 * Where a template's website is, prerendered: its pages, styles, scripts and
 * pictures as static files the CDN serves (scripts/build-template-previews.ts
 * writes them). The marketplace's Preview frames <root>/<slug>/index.html.
 */
export const TEMPLATE_PREVIEW_ROOT = "/theme-previews"
/**
 * WHERE THE FRAME LOADS A TEMPLATE'S WEBSITE FROM (round 28).
 *
 * A frame sandboxed without allow-same-origin has no origin, and Chromium
 * keeps no file for a frame with no origin: every page of the website asked
 * again for the 100 or so stylesheets, scripts and fonts the last one had
 * (measured: 96 of 104 on Clothing's second page,
 * scripts/check-template-preview-speed.mjs), which is why moving between
 * its pages was slow. The fix is an origin of its own, and it cannot be
 * storelib.com's: the website's scripts would then read the visitor's
 * Storelib session.
 *
 * So on storelib.com the website is framed from www.storelib.com, which
 * serves the same static files (the proxy redirects every page on www to
 * storelib.com, but leaves /theme-previews alone, so www holds nothing
 * else), sandboxed with allow-scripts and allow-same-origin: a real origin,
 * so its files are kept between pages and between templates, and not
 * storelib.com's, so it reads nothing of Storelib's (the session's cookies
 * are __Host- and never go to www). The page's shim keeps storage and
 * cookies in memory there as before (scripts/build-template-previews.ts),
 * and next.config.mjs lets only storelib.com and www frame it from that
 * host. Anywhere else (a preview deployment, a developer's machine) the
 * frame is as it was: the same address, no origin.
 */
export const TEMPLATE_PREVIEW_MAIN_HOST = "storelib.com"
/*
  Round 73: the address carries ?v=, the hash of the template's pages
  (lib/themes/template-preview-version.ts), and next.config.mjs keeps such
  an address a year: a frame opened on a page the card's hover already
  fetched (lib/themes/warm-template-preview.ts) takes it from the browser
  without asking the CDN again, and so does a second open of the same one.
*/
export function templatePreviewFrame(
  path: string,
  at: Pick<Location, "hostname" | "host" | "protocol"> | null = typeof window !== "undefined" ? window.location : null,
): { src: string; sandbox: string } {
  const src = path.startsWith(`${TEMPLATE_PREVIEW_ROOT}/`) ? versionedPreviewUrl(path) : path
  if (at && at.hostname.toLowerCase() === TEMPLATE_PREVIEW_MAIN_HOST && path.startsWith(`${TEMPLATE_PREVIEW_ROOT}/`)) return { src: `${at.protocol}//www.${at.host}${src}`, sandbox: "allow-scripts allow-same-origin" }
  return { src, sandbox: "allow-scripts" }
}
/**
 * WHAT THE WEBSITE HAS SAVED, FROM ONE OF ITS FRAMES TO THE NEXT (round 70).
 *
 * The preview's shim keeps the website's storage (the wishlist, the cart,
 * a popup already closed) in its frame's window.name, which lasts while one
 * frame goes from page to page. The marketplace draws each next page in a
 * new frame (GOING TO ANOTHER PAGE in theme-preview.tsx), and a new frame
 * starts with an empty name: a heart pressed on one page was gone on the
 * Wishlist page, which showed 0. So the page on show tells the marketplace
 * its saved state whenever it changes, and each new frame is given it as
 * its name (an iframe's name attribute is its window.name); a frame drawn
 * ahead is sent it as it changes. Only the shim's own shape is taken.
 */
export const TEMPLATE_PREVIEW_STATE = "storelib:template-preview-state"
export const TEMPLATE_PREVIEW_STATE_MAX = 400_000
export function templatePreviewState(data: unknown): string | null {
  const name = data && typeof data === "object" ? (data as { type?: unknown; name?: unknown }) : null
  if (!name || name.type !== TEMPLATE_PREVIEW_STATE || typeof name.name !== "string") return null
  if (!name.name || name.name.length >= TEMPLATE_PREVIEW_STATE_MAX) return null
  try {
    const v = JSON.parse(name.name) as unknown
    return v && typeof v === "object" && !Array.isArray(v) && (v as { slpv?: unknown }).slpv && typeof (v as { slpv?: unknown }).slpv === "object" ? name.name : null
  } catch {
    return null
  }
}
/** The home page of a code template's prerendered website, or null for a listing that is not one. */
export function templatePreviewPath(l: Pick<ThemeListing, "codePackage">): string | null {
  const t = l.codePackage ? CODE_TEMPLATES.find((c) => `${CODE_THEME_PACKAGE}/${c.template}` === l.codePackage) : null
  return t ? `${TEMPLATE_PREVIEW_ROOT}/${t.slug}/index.html` : null
}
/** The default template's cover. */
export const DEFAULT_LISTING_COVER = templateCoverPath("default")

export function builtinListings(): ThemeListing[] {
  return CODE_TEMPLATES.map((t, i) => ({
    id: `template-${CODE_THEME_PACKAGE}-${t.template}`,
    slug: t.slug,
    name: t.name,
    author: "Storelib",
    authorAvatar: null,
    category: t.category,
    tier: "free" as const,
    priceCents: 0,
    cover: templateCoverPath(t.template),
    screenshots: [templateCoverPath(t.template), templatePhonePath(t.template)],
    builtinThemeId: null,
    codePackage: `${CODE_THEME_PACKAGE}/${t.template}`,
    hasPackage: true,
    /* Null on purpose: the kind is only a label for an uploaded zip, and a code template's is never sent to the page (the owner: no vendor named anywhere). */
    packageKind: null,
    demoUrl: null,
    published: true,
    sortOrder: i - CODE_TEMPLATES.length,
    createdAt: "2026-11-21T00:00:00.000Z",
  }))
}

/**
 * The code listings with the table's rows over them. A row with a template's
 * address replaces the code listing of it (a new cover, another order,
 * hidden), so there is only ever one card for a template; it still adds the
 * template the code ships unless the row carries a zip of its own.
 *
 * A row that names a native registry theme (the old Storelib Default) is
 * retired: it is on no list a creator sees and Add refuses it. The admin's
 * list still shows it, hidden, so it can be removed.
 */
export function mergeListings(rows: ThemeListing[], opts: { includeHidden?: boolean } = {}): ThemeListing[] {
  const code = builtinListings()
  const live = rows.filter((r) => !r.builtinThemeId)
  const retired = opts.includeHidden ? rows.filter((r) => r.builtinThemeId).map((r) => ({ ...r, published: false })) : []
  const builtins = code.filter((b) => !live.some((r) => r.slug === b.slug))
  /* A row for a template keeps the code's pictures until it has its own. */
  const dressed = live.map((r) => {
    const b = code.find((c) => c.slug === r.slug)
    if (!b) return r
    const own = r.hasPackage
    return { ...r, codePackage: own ? null : b.codePackage, hasPackage: true, packageKind: own ? r.packageKind : b.packageKind, cover: r.cover ?? b.cover, screenshots: r.screenshots.length ? r.screenshots : b.screenshots, authorAvatar: r.authorAvatar ?? b.authorAvatar }
  })
  const all = [...builtins, ...dressed, ...retired].filter((l) => opts.includeHidden || l.published)
  return sortListings(all, "featured")
}

export interface ThemeFilter {
  q?: string
  tier?: ThemeTier | "all"
  category?: string | "all"
  sort?: ThemeSort
}

export function sortListings(list: ThemeListing[], sort: ThemeSort): ThemeListing[] {
  const out = [...list]
  const byOrder = (a: ThemeListing, b: ThemeListing) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
  if (sort === "newest") out.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || byOrder(a, b))
  else if (sort === "name") out.sort((a, b) => a.name.localeCompare(b.name))
  else if (sort === "price") out.sort((a, b) => priceRank(a) - priceRank(b) || byOrder(a, b))
  else out.sort(byOrder)
  return out
}

/** Free first, then Pro (it comes with a plan), then paid by price. */
function priceRank(l: ThemeListing): number {
  if (l.tier === "free") return 0
  if (l.tier === "pro") return 1
  return 2 + l.priceCents
}

export function filterListings(list: ThemeListing[], f: ThemeFilter): ThemeListing[] {
  const q = (f.q ?? "").trim().toLowerCase()
  const narrowed = list.filter((l) => {
    if (f.tier && f.tier !== "all" && l.tier !== f.tier) return false
    if (f.category && f.category !== "all" && l.category !== f.category) return false
    if (q && !`${l.name} ${l.author} ${categoryLabel(l.category)}`.toLowerCase().includes(q)) return false
    return true
  })
  return sortListings(narrowed, f.sort ?? "featured")
}

export function formatThemePrice(cents: number): string {
  const d = cents / 100
  return `$${cents % 100 === 0 ? d.toFixed(0) : d.toFixed(2)}`
}

/** "Free", "$49" or "Grow" (included from Grow up), the one word the card and the badge show. */
export function tierLabel(l: Pick<ThemeListing, "tier" | "priceCents">): string {
  if (l.tier === "pro") return "Grow"
  if (l.tier === "paid") return formatThemePrice(l.priceCents)
  return "Free"
}

/** A slug the address can hold: lower case letters, digits and single dashes. */
export const LISTING_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "")
}

/** The library shows eight themes and a ninth card to the marketplace. */
export const LIBRARY_THEME_CARDS = 8

/** The marketplace's own address, and a theme's page in it. */
export const MARKETPLACE_PATH = "/themes"
export const listingPath = (slug: string) => `${MARKETPLACE_PATH}/${encodeURIComponent(slug)}`
/** The page the live preview frame holds. */
export const listingPreviewPath = (slug: string) => `/theme-preview/${encodeURIComponent(slug)}?embedded=1`

/**
 * Whether a listing can be drawn in Storelib's own preview frame: a built-in
 * theme, or a Storelib package or export. A theme in the compatible profile
 * (packageKind "shopify", which the templates are) is drawn by the compatible
 * engine from an install's files, so its preview is its demo store when it
 * has one, and its screenshots when it does not.
 */
export function hasLivePreview(l: Pick<ThemeListing, "builtinThemeId" | "packageKind" | "hasPackage">): boolean {
  return !!l.builtinThemeId || (l.hasPackage && (l.packageKind === "storelib" || l.packageKind === "export"))
}

/** The settings key a website made from a listing carries when it is not in the compatible profile (which keeps it in `compat.listing`). */
export const LISTING_SETTINGS_KEY = "marketplace_listing"

/** The listing a website was added from, read from its settings (written by /api/themes/marketplace/add), or null. */
export function listingSlugOfSettings(settings: unknown): string | null {
  if (!settings || typeof settings !== "object") return null
  const s = settings as Record<string, unknown>
  const compat = s.compat && typeof s.compat === "object" ? (s.compat as Record<string, unknown>).listing : undefined
  const slug = typeof compat === "string" ? compat : s[LISTING_SETTINGS_KEY]
  return typeof slug === "string" && LISTING_SLUG_RE.test(slug) ? slug : null
}

/**
 * Which listings are already in a library, by address: every website that
 * was added from one remembers it in its settings, so "In library" holds on
 * the next visit too. `installs` is the library as the Website page loads it
 * (each with its `settings`).
 */
export function installedListingSlugs(installs: readonly { settings?: unknown }[]): Set<string> {
  const out = new Set<string>()
  for (const i of installs) {
    const slug = listingSlugOfSettings(i.settings)
    if (slug) out.add(slug)
  }
  return out
}

/** What Add does for a listing, decided the same way on the card, the page and the server. */
export type AddVerdict = { ok: true } | { ok: false; reason: "paid_soon" | "needs_pro" | "no_package" }

export function addVerdict(l: Pick<ThemeListing, "tier" | "builtinThemeId" | "hasPackage">, creatorIsPro: boolean): AddVerdict {
  if (l.tier === "paid") return { ok: false, reason: "paid_soon" }
  if (l.tier === "pro" && !creatorIsPro) return { ok: false, reason: "needs_pro" }
  if (!l.builtinThemeId && !l.hasPackage) return { ok: false, reason: "no_package" }
  return { ok: true }
}

export const ADD_REFUSALS: Record<"paid_soon" | "needs_pro" | "no_package", string> = {
  paid_soon: "Paid themes open soon.",
  needs_pro: "This theme comes with the Grow and Pro plans.",
  no_package: "This theme is not ready to add yet.",
}

/** The cache tag every listing read carries, so an admin change shows at once. */
export const MARKETPLACE_TAG = "theme-marketplace"
