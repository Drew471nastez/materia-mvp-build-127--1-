/**
 * ===========================================================================
 *  A WHOLE SITE: WHAT THIS STORE'S SITE NEEDS, AND WHETHER IT IS ALL THERE
 * ===========================================================================
 * Round 84. The owner: the AI must make "a site with all its pages, all the
 * sections necessary, the design settings, the searches and drawers and
 * functionality". Round 83 left a finish check that asked four things (the
 * plan's pages exist, the product is drawn once, a blank site has a frame,
 * every page is linked). A build could end "complete" with a course nobody
 * can buy, a header with no bag, a template site still in the template's
 * fonts, and no search title on any page.
 *
 * This file is the list of what a complete site consists of, derived from
 * the store's real data, and the check of each as a FACT. Nothing here asks
 * how anything looks.
 *
 *   storeFacts      what the store sells and has, counted
 *   siteNeeds       the parts THIS store's site needs, each with why
 *   needsBrief      the same as text, for the first turn, before the plan
 *   wholeSiteIssues what is missing at finish, each with the exact tool call
 *   wiringIssues    the drawn page: add to cart, the bag, search, menu links
 *   startState      how a template site arrived, to tell what was never touched
 *
 * A need is the model's to meet OR to leave out on purpose, with a reason the
 * creator is shown (report_progress "skip"): a one page site for one ebook
 * may well have no search. What is BROKEN (a search form with no field, a
 * product page with no way to buy, a menu link to nowhere) is never
 * skippable.
 *
 * Pure: everything it reads is handed to it.
 */
import { createHash } from "node:crypto"
import { pagePath } from "@/lib/website-builder/site-pages"
import { POLICY_PAGE_KEYS } from "@/lib/website-builder/policy-pages"
import { SEARCH_FROM } from "./store-check"
import { drawsTheProduct } from "@/lib/website-builder/storelib-runtime"
import type { SectionInstance } from "@/lib/website-builder/types"
import type { RuntimeCapabilities } from "../runtime-contract"
import { isAiComponentType, type GenerationMode, type ValidationIssue } from "../types"
import { schemaInfo } from "./validate"
import type { Menus } from "./site-menus"

type Page = { key: string; sections: SectionInstance[] }
type Product = RuntimeCapabilities["products"][number]

/* ── what the store has ───────────────────────────────────────────────── */

/** Kinds the shop's own list (/products) leaves out: they are bought from their own page or a section bound to them. */
const NOT_IN_SHOP_LIST = new Set(["membership", "community"])
/** Kinds a buyer signs in to use after paying. */
const NEEDS_ACCOUNT = new Set(["digital", "course", "membership", "community", "bundle"])

export interface StoreFacts {
  /** Each product kind the store has published, with how many. */
  kinds: { kind: string; count: number; products: Product[] }[]
  products: number
  collections: number
  bookingForms: number
  forms: number
  communities: number
  posts: number
  /** Nothing to sell, book or join yet. */
  empty: boolean
}

export function storeFacts(caps: RuntimeCapabilities | null): StoreFacts {
  const byKind = new Map<string, Product[]>()
  for (const p of caps?.products ?? []) byKind.set(p.kind || "digital", [...(byKind.get(p.kind || "digital") ?? []), p])
  const forms = caps?.forms ?? []
  const products = caps?.products?.length ?? 0
  const communities = caps?.communities?.length ?? 0
  const bookingForms = forms.filter((f) => f.booking).length
  return {
    kinds: [...byKind].map(([kind, list]) => ({ kind, count: list.length, products: list })),
    products,
    collections: caps?.collections?.length ?? 0,
    bookingForms,
    forms: forms.length - bookingForms,
    communities,
    posts: caps?.blog?.posts ?? 0,
    empty: products === 0 && communities === 0 && bookingForms === 0,
  }
}

/* ── what its site needs ──────────────────────────────────────────────── */

export interface SiteNeed {
  /** What report_progress "skip" names it by. */
  id: string
  /** The part, in plain words. */
  what: string
  /** Why this store's site needs it: the fact in its data. */
  why: string
}

export interface NeedContext {
  mode: GenerationMode
  /** The site stands on a Storelib template: its header, footer, cart, search and templates are the theme's. */
  materia: boolean
  /** Page keys the site has (policy pages, if any, are linked). */
  pageKeys?: readonly string[]
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`

/** The parts this store's site needs, from its real data. A store with nothing needs only what every site needs. */
export function siteNeeds(caps: RuntimeCapabilities | null, ctx: NeedContext): SiteNeed[] {
  const f = storeFacts(caps)
  const needs: SiteNeed[] = []
  const own = !ctx.materia && ctx.mode === "blank"
  for (const k of f.kinds) needs.push({ id: `sell:${k.kind}`, what: `a place a visitor can buy the ${k.kind} product${k.count === 1 ? "" : "s"}`, why: `the store has ${plural(k.count, `published ${k.kind} product`)}${NOT_IN_SHOP_LIST.has(k.kind) ? ", and the shop's list at /products does not show this kind" : ""}` })
  if (f.bookingForms) needs.push({ id: "book", what: "a place a visitor can book", why: `the store has ${plural(f.bookingForms, "published booking form")}` })
  if (f.communities) needs.push({ id: "community", what: "a way into the community", why: `the store has ${plural(f.communities, "public community")}` })
  if (f.posts) needs.push({ id: "blog", what: "a link to the blog", why: `the blog has ${plural(f.posts, "post")}` })
  if (own && f.products) needs.push({ id: "cart", what: "a bag in the header", why: "the store sells, and a blank site draws no built-in header" })
  /* From SEARCH_FROM things to find (round 31's measure): below it the menu and the shop page do. */
  if (own && f.products + f.posts >= SEARCH_FROM) needs.push({ id: "search", what: "search in the header or footer", why: `there are ${plural(f.products, "product")}${f.posts ? ` and ${plural(f.posts, "post")}` : ""} to find` })
  if (own && f.kinds.some((k) => NEEDS_ACCOUNT.has(k.kind))) needs.push({ id: "account", what: "a link to the customer's account", why: "buyers sign in to reach what they bought (downloads, lessons, their membership)" })
  if (own) needs.push({ id: "mobile-menu", what: "a menu that opens on a phone", why: "a blank site draws no built-in header or menu drawer" })
  if (own && f.products && (ctx.pageKeys ?? []).some((k) => POLICY_PAGE_KEYS.includes(k))) needs.push({ id: "policies", what: "links to the policy pages", why: "the site has policy pages and sells" })
  if (ctx.materia) needs.push({ id: "theme", what: "the theme's own settings set for this business", why: "the template arrives in its sample fonts and colours" })
  return needs
}

/** How to meet each need: the exact thing to do, named by tool. */
function fixFor(id: string, caps: RuntimeCapabilities | null, ctx: NeedContext): string {
  const f = storeFacts(caps)
  const kind = id.startsWith("sell:") ? id.slice(5) : ""
  if (kind) {
    const list = f.kinds.find((k) => k.kind === kind)?.products ?? []
    const named = list.slice(0, 4).map((p) => `${p.id} (${p.title}, ${p.url})`).join(", ")
    const shop = NOT_IN_SHOP_LIST.has(kind) ? "" : ctx.materia ? ' or link the shop from a menu (set_menu handle "main-menu" with a link to /collections/all)' : " or link the shop (/products) from the header's menu or a button"
    return `Bind a product setting of a placed section to one of them with bind_data (ids: ${named}${list.length > 4 ? ", ..." : ""}), or link its address from a button or a menu${shop}.`
  }
  if (id === "book") return `Bind a form_picker setting to a booking form with bind_data (ids: ${(caps?.forms ?? []).filter((x) => x.booking).slice(0, 4).map((x) => `${x.id} (${x.title})`).join(", ")}), or link its address (${(caps?.forms ?? []).find((x) => x.booking)?.url ?? "the form's url"}).`
  if (id === "community") return `Bind a community_picker setting with bind_data (ids: ${(caps?.communities ?? []).slice(0, 4).map((x) => `${x.id} (${x.name})`).join(", ")}), or link its address (${(caps?.communities ?? []).find((x) => x.url)?.url ?? "the community's url"}).`
  if (id === "blog") return `Link /blogs from a menu (set_menu) or a button, or place a section that reads blog.recent.`
  if (id === "cart") return `In your header component add <button type="button" data-storelib-cart aria-label="Cart"><span data-storelib-icon="bag" aria-hidden="true"></span><span data-storelib-cart-count></span></button> (edit_file). With no panel of your own it opens the built-in cart drawer.`
  if (id === "search") return `In your header component add <button type="button" data-storelib-search aria-label="Search"><span data-storelib-icon="search" aria-hidden="true"></span></button> (edit_file), or a <form action="/search" method="get"> with <input type="search" name="q">. With no panel of your own the button opens the built-in search window; results are the "search" template at /search.`
  if (id === "account") return `In your header or footer component add <a href="{{ routes.account_url | url }}">Account</a> (edit_file). Sign in, orders, downloads and lessons are the platform's pages.`
  if (id === "mobile-menu") return `In your header component add <button type="button" data-storelib-menu="{{ settings.menu.handle }}" aria-label="Menu"> (it opens the built-in menu drawer), or a drawer of your own marked data-storelib-menu-panel with a data-storelib-menu-close button (edit_file).`
  if (id === "policies") return `Link each policy page from the footer's menu: set_menu handle "footer" with links to ${(ctx.pageKeys ?? []).filter((k) => POLICY_PAGE_KEYS.includes(k)).map(pagePath).join(", ")}, and have the footer read that menu through a link_list setting.`
  if (id === "theme") return `Read them with list_pages "theme": true, then set_tokens "theme": { "<setting id>": value, "color_schemes": { "<scheme id>": { "<colour key>": "#hex" } } } with the fonts, colours and buttons you decided for this business.`
  return ""
}

/** The needs as text for the first turn: what finish will hold the site to, and what an empty store means. */
export function needsBrief(caps: RuntimeCapabilities | null, ctx: NeedContext): string {
  const f = storeFacts(caps)
  const needs = siteNeeds(caps, ctx)
  const counts = [
    f.kinds.length ? `sells ${f.kinds.map((k) => `${k.count} ${k.kind}`).join(", ")}` : "sells nothing yet",
    `${plural(f.collections, "collection")}`,
    `${plural(f.posts, "blog post")}`,
    f.bookingForms ? plural(f.bookingForms, "booking form") : "",
    f.forms ? plural(f.forms, "other published form") : "",
    f.communities ? plural(f.communities, "community").replace("communitys", "communities") : "",
  ].filter(Boolean)
  const lines = [
    `WHAT THIS STORE'S SITE NEEDS TO BE WHOLE (from its data: ${counts.join("; ")})`,
    `Every site: a home page; a header and a footer with menus whose every link goes to an address the site has; every page linked from one of them; a search title and description on home and on each page you add (set_seo).`,
    ...needs.map((n) => `- ${n.what} [${n.id}]: ${n.why}.`),
    ctx.materia
      ? "The template's product, collection, shop, search, cart, 404, account and blog pages are installed and work with this store's real products as they are; design the ones you want to change."
      : ctx.mode === "blank" && f.products
        ? `Templates, by key: product (every product's page), collection or products (the lists), ${f.products > 1 ? "search (the results), " : ""}cart, 404. Put each in your plan: with its sections if you design it, or with no sections and a "reason" if it keeps the platform's plain working layout.`
        : "",
    f.empty
      ? `THE STORE IS EMPTY. Build the site so it works the day the creator publishes a product, and reads complete today: never type a product, a price or a review to fill a gap. A section that shows products reads them from the store (source "shop": {% for block in products %}) and draws nothing for a visitor while there are none ({% else %} with a note only behind page.in_editor). A product_picker, product_list or collection_picker setting is left empty. Pages that need no products carry the site now: who this is, what they do, how to reach them. ${ctx.mode === "blank" && !ctx.materia ? "The product, collection and search templates can still be designed: they are drawn with whatever the store has when a visitor opens them." : ""}`.trim()
      : "",
    needs.length ? `Finish checks each of these as a fact. One you decide this site should not have is left out on purpose: report_progress with "skip": [{ "need": "<the id in brackets>", "reason": "why" }]; the creator is told.` : "",
  ]
  return lines.filter(Boolean).join("\n")
}

/* ── how a template site arrived ──────────────────────────────────────── */

export interface StartState {
  /** Hash of the theme's own settings as installed. */
  theme: string | null
  /** Hash of each page's own sections (the frame once, on home) as installed. */
  pages: Record<string, string>
}

const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v) ?? "").digest("hex").slice(0, 16)
const ownOf = (p: Page) => p.sections.filter((s) => p.key === "home" || !s.group).map((s) => ({ type: s.type, settings: s.settings, blocks: s.blocks ?? [], hidden: !!s.hidden, group: s.group ?? "" }))

export function startState(pages: readonly Page[], settings: Record<string, unknown>): StartState {
  const theme = settings.shopify && typeof settings.shopify === "object" ? hash(settings.shopify) : null
  return { theme, pages: Object.fromEntries(pages.map((p) => [p.key, hash(ownOf(p))])) }
}

/* ── the check ────────────────────────────────────────────────────────── */

export interface LeftOut {
  need: string
  reason: string
}

export interface WholeSiteInput {
  pages: Page[]
  sources: Record<string, string>
  settings: Record<string, unknown>
  caps: RuntimeCapabilities | null
  mode: GenerationMode
  materia: boolean
  /** The plan's pages (their keys, their sections, a reason). */
  plan: { pages: { key: string; sections: string[]; reason?: string }[] } | null
  /** The menus the header and footer really draw (the store's on a template site). */
  menus?: Menus | null
  /** Needs the model left out on purpose, with why. */
  leftOut?: readonly LeftOut[]
  /** How a template site arrived (startState), when this job installed it. */
  start?: StartState | null
  isMainPage: (key: string) => boolean
  isTemplateKey: (key: string) => boolean
}

/** Page keys a converted theme carries that are its templates, beyond the platform's own template keys. */
const THEME_TEMPLATE_KEYS = new Set(["page", "blog", "article", "password", "list-collections", "collections", "cart", "404"])
const CHROME = new Set(["header", "footer", "overlay"])
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)
const normPath = (href: string) => href.trim().split(/[?#]/)[0].replace(/\/+$/, "") || "/"
const templateText = (type: string, sources: Record<string, string>) => /<template>([\s\S]*?)<\/template>/.exec(sources[`sections/${type}.storelib`] ?? "")?.[1] ?? sources[`sections/${type}.storelib`] ?? ""
const isFrame = (s: SectionInstance) => CHROME.has(String(s.group ?? "")) || s.type === "header" || s.type === "footer"
const bodyOf = (sections: SectionInstance[]) => sections.filter((s) => !s.hidden && !isFrame(s))

const PRODUCT_FIELD = new Set(["product_picker", "product_list", "product"])
const COLLECTION_FIELD = new Set(["collection_picker", "collection_list", "collection"])

/** Everything the site points a visitor at: internal addresses, bound ids, and what its sections' markup holds. */
export function siteReach(input: Pick<WholeSiteInput, "pages" | "sources" | "settings" | "menus">): {
  links: Set<string>
  frameLinks: Set<string>
  products: Set<string>
  collections: Set<string>
  forms: Set<string>
  communities: Set<string>
  /** A visible section loops the store's products (the shop's own list). */
  listsShop: boolean
  /** A visible theme section has a product or collection setting left empty: it shows the store's own products. */
  openBinding: boolean
  readsBlog: boolean
  frameMarkup: string
  headerMarkup: string
} {
  const links = new Set<string>()
  const frameLinks = new Set<string>()
  const products = new Set<string>()
  const collections = new Set<string>()
  const forms = new Set<string>()
  const communities = new Set<string>()
  let listsShop = false
  let openBinding = false
  let readsBlog = false
  let frameMarkup = ""
  let headerMarkup = ""
  const add = (href: unknown, frame: boolean) => {
    if (typeof href !== "string") return
    const h = href.trim()
    if (!h.startsWith("/") || h.startsWith("//")) return
    links.add(normPath(h))
    if (frame) frameLinks.add(normPath(h))
  }
  const menus = { ...(isObj(input.settings.menus) ? (input.settings.menus as Menus) : {}), ...(input.menus ?? {}) }
  const walk = (list: { url?: string; links?: unknown[] }[] | undefined, frame: boolean) => {
    for (const l of list ?? []) {
      add(l?.url, frame)
      walk(l?.links as never, frame)
    }
  }
  /* A template site's header and footer draw the store's menus whatever a setting names. */
  if (input.menus) for (const m of Object.values(input.menus)) walk(m?.links, true)
  const ids = (v: unknown) => (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string" && x.trim() !== "")
  const seen = new Set<string>()
  for (const p of input.pages) {
    for (const s of p.sections) {
      if (s.hidden || seen.has(s.id)) continue
      seen.add(s.id)
      const frame = isFrame(s)
      const info = schemaInfo(s.type, input.sources)
      const markup = templateText(s.type, input.sources)
      if (frame) frameMarkup += `\n${markup}`
      if (frame && (s.group === "header" || s.type === "header")) headerMarkup += `\n${markup}`
      if (isAiComponentType(s.type)) {
        for (const m of markup.matchAll(/(?:href|action)\s*=\s*["'](\/[^"'{}\s]*)["']/g)) add(m[1], frame)
        if (/\{%-?\s*for\s+\w+\s+in\s+products\b/.test(markup)) listsShop = true
        if (/\bblog\.(?:recent|featured|articles|categories)\b/.test(markup)) readsBlog = true
        if (/routes\.account_url/.test(markup)) add("/account", frame)
        if (/routes\.cart_url/.test(markup)) add("/cart", frame)
        if (/routes\.search_url/.test(markup)) add("/search", frame)
      }
      const read = (fields: { id: string; type: string }[] | undefined, values: Record<string, unknown> | undefined, defaults: Record<string, unknown>) => {
        for (const f of fields ?? []) {
          const v = values?.[f.id] ?? defaults[f.id]
          if (f.type === "url" || f.type === "link") add(v, frame)
          else if (f.type === "link_list" || f.type === "theme_link_list") {
            if (typeof v === "string") walk(menus[v]?.links, frame)
          } else if (PRODUCT_FIELD.has(f.type)) {
            ids(v).forEach((x) => products.add(x))
            if (info?.theme && !ids(v).length) openBinding = true
          } else if (COLLECTION_FIELD.has(f.type)) {
            ids(v).forEach((x) => collections.add(String(x).toLowerCase()))
            if (info?.theme && !ids(v).length) openBinding = true
          } else if (f.type === "form_picker") ids(v).forEach((x) => forms.add(x.toLowerCase()))
          else if (f.type === "community_picker") ids(v).forEach((x) => communities.add(x.toLowerCase()))
          else if (typeof v === "string" && /^(richtext|inline_richtext|html|textarea|text)$/.test(f.type)) for (const m of v.matchAll(/href\s*=\s*["'](\/[^"'\s]*)["']/g)) add(m[1], frame)
        }
      }
      const defaults = schemaDefaults(s.type, input.sources)
      read(info?.settings, s.settings, defaults.settings)
      for (const b of s.blocks ?? []) read(info?.blocks[b.type], b.settings, defaults.blocks[b.type] ?? {})
    }
  }
  return { links, frameLinks, products, collections, forms, communities, listsShop, openBinding, readsBlog, frameMarkup, headerMarkup }
}

const defaultsHeld = new Map<string, { settings: Record<string, unknown>; blocks: Record<string, Record<string, unknown>> }>()

/** A component's schema defaults (a setting left out takes them), read from its <schema> JSON. */
function schemaDefaults(type: string, sources: Record<string, string>): { settings: Record<string, unknown>; blocks: Record<string, Record<string, unknown>> } {
  const text = sources[`sections/${type}.storelib`] ?? ""
  const held = defaultsHeld.get(text)
  if (held) return held
  const out = { settings: {} as Record<string, unknown>, blocks: {} as Record<string, Record<string, unknown>> }
  try {
    const raw = /<schema>([\s\S]*?)<\/schema>/.exec(text)?.[1]
    const schema = raw ? (JSON.parse(raw) as { settings?: { id?: string; default?: unknown }[]; blocks?: { type?: string; settings?: { id?: string; default?: unknown }[] }[] }) : null
    for (const f of schema?.settings ?? []) if (f?.id && f.default !== undefined) out.settings[f.id] = f.default
    for (const b of schema?.blocks ?? []) {
      if (!b?.type) continue
      out.blocks[b.type] = {}
      for (const f of b.settings ?? []) if (f?.id && f.default !== undefined) out.blocks[b.type][f.id] = f.default
    }
  } catch {
    /* a schema that does not parse has no defaults to read; the compiler says so elsewhere */
  }
  if (defaultsHeld.size > 600) defaultsHeld.clear()
  defaultsHeld.set(text, out)
  return out
}

const slugOf = (url: string | undefined) => normPath(String(url ?? "")).split("/").pop() ?? ""

/**
 * What is still missing from the whole site, each with what to do about it. Errors, code `site.*`. Facts only.
 * A need the model left out on purpose (leftOut) is not an error.
 */
export function wholeSiteIssues(input: WholeSiteInput): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const err = (code: string, message: string) => issues.push({ severity: "error", code, message })
  const ctx: NeedContext = { mode: input.mode, materia: input.materia, pageKeys: input.pages.map((p) => p.key) }
  const facts = storeFacts(input.caps)
  const reach = siteReach(input)
  /* A template's generic page layout and its blog index come over under their theme names ("page", "blog"): they are the theme's templates, not pages a visitor is sent to by key. Found on round 31's four templates, each refused for them. */
  const mainPage = (key: string) => input.isMainPage(key) && !(input.materia && THEME_TEMPLATE_KEYS.has(key))
  const left = new Set((input.leftOut ?? []).map((l) => l.need))
  const byKey = new Map(input.pages.map((p) => [p.key, p.sections]))
  const skipNote = (id: string) => ` If this site should not have it, say so: report_progress with "skip": [{ "need": "${id}", "reason": "why" }].`
  const has = (re: RegExp, text: string) => re.test(text)
  const shopLinked = ["/products", "/collections", "/collections/all"].some((p) => reach.links.has(p)) || [...reach.links].some((l) => l.startsWith("/collections/")) || reach.collections.size > 0 || reach.listsShop || reach.openBinding

  for (const need of siteNeeds(input.caps, ctx)) {
    if (left.has(need.id)) continue
    let met = true
    if (need.id.startsWith("sell:")) {
      const kind = need.id.slice(5)
      const list = facts.kinds.find((k) => k.kind === kind)?.products ?? []
      const direct = list.some((p) => reach.products.has(p.id) || reach.products.has(slugOf(p.url)) || reach.links.has(normPath(p.url)))
      met = direct || (!NOT_IN_SHOP_LIST.has(kind) && shopLinked)
    } else if (need.id === "book") {
      const forms = (input.caps?.forms ?? []).filter((x) => x.booking)
      met = forms.some((x) => reach.forms.has(x.id.toLowerCase()) || (x.url ? reach.links.has(normPath(x.url)) : false))
    } else if (need.id === "community") {
      met = (input.caps?.communities ?? []).some((x) => reach.communities.has(String(x.id).toLowerCase()) || (x.url ? reach.links.has(normPath(x.url)) : false))
    } else if (need.id === "blog") {
      met = reach.readsBlog || [...reach.links].some((l) => l === "/blogs" || l.startsWith("/blogs/")) || bodyOf(byKey.get("home") ?? []).some((s) => /blog/i.test(s.type))
    } else if (need.id === "cart") {
      met = has(/data-storelib-cart(?![-\w])|routes\.cart_url/, reach.frameMarkup) || reach.frameLinks.has("/cart")
    } else if (need.id === "search") {
      met = has(/data-storelib-search(?![-\w])|routes\.search_url|action\s*=\s*["']\/search(?:["'/?#])/, reach.frameMarkup) || reach.frameLinks.has("/search")
    } else if (need.id === "account") {
      met = [...reach.links].some((l) => l === "/account" || l.startsWith("/account/"))
    } else if (need.id === "mobile-menu") {
      /* Only a header that draws a menu can leave a phone without one. No header at all is site.header_own's. */
      met = !reach.headerMarkup.trim() || !/\.links\b/.test(reach.headerMarkup) || has(/data-storelib-menu(?![-\w])|data-storelib-menu-panel|<details\b|popovertarget/, reach.headerMarkup)
    } else if (need.id === "policies") {
      const keys = input.pages.map((p) => p.key).filter((k) => POLICY_PAGE_KEYS.includes(k))
      met = keys.every((k) => reach.frameLinks.has(pagePath(k)))
    } else if (need.id === "theme") {
      const now = input.settings.shopify && typeof input.settings.shopify === "object" ? hash(input.settings.shopify) : null
      met = !input.start || input.start.theme === null || input.start.theme !== now
    }
    if (!met) err(`site.need_${need.id.replace(/[^a-z0-9]+/g, "_")}`, `Missing: ${need.what}. Why it is needed: ${need.why}. ${fixFor(need.id, input.caps, ctx)}${skipNote(need.id)}`)
  }

  /* Search titles and descriptions: home's are the site's own, each added page has its own. */
  {
    const seo = isObj(input.settings.page_seo) ? (input.settings.page_seo as Record<string, { title?: unknown; description?: unknown }>) : {}
    const text = (v: unknown) => typeof v === "string" && v.trim().length > 0
    const missing: string[] = []
    if (!text(input.settings.seo_title) || !text(input.settings.seo_description)) missing.push("home")
    for (const p of input.pages) if (mainPage(p.key) && bodyOf(p.sections).length && !(text(seo[p.key]?.title) && text(seo[p.key]?.description))) missing.push(p.key)
    if (missing.length) err("site.seo_missing", `${missing.length === 1 ? "This page has" : "These pages have"} no search title and description, so a search result and a shared link show a bare name: ${missing.join(", ")}. For each: set_seo { "page": "<key>", "title": "under 70 characters", "description": "under 160 characters" }, in this business's own words.`)
  }

  /* The plan promised more sections on a page than the page holds. */
  for (const p of input.plan?.pages ?? []) {
    if (input.materia && input.isTemplateKey(p.key)) continue
    const placed = byKey.get(p.key)
    if (!placed || !p.sections.length) continue
    const n = bodyOf(placed).length
    if (n > 0 && n < p.sections.length) err("site.plan_sections_short", `Your plan gives ${p.key} ${p.sections.length} sections (${p.sections.slice(0, 8).map((s) => s.slice(0, 40)).join(" | ")}) and the page holds ${n}. Place the missing ones with set_page_sections page "${p.key}" (send the kept ones with their ids), or send the plan again as the page now is (report_progress phase "plan" with pages).`)
  }

  /* A site of its own components that sells: each template is decided, and a designed one does its job. */
  if (!input.materia && input.mode === "blank" && facts.products > 0) {
    const planned = new Map((input.plan?.pages ?? []).map((p) => [p.key, p]))
    const decided = (key: string) => bodyOf(byKey.get(key) ?? []).length > 0 || (planned.has(key) && (planned.get(key)!.sections.length > 0 || !!planned.get(key)!.reason))
    const undecided = [decided("product") ? "" : "product", decided("collection") || decided("products") ? "" : "products", facts.products > 1 && !decided("search") && !left.has("search") ? "search" : ""].filter(Boolean)
    if (input.plan && undecided.length) err("site.template_undecided", `The store sells, and your plan does not say what ${undecided.map((k) => `the ${k} template`).join(" and ")} will be. Design ${undecided.length === 1 ? "it" : "each"} with set_page_sections page "${undecided[0]}" (no add_page) and list it in the plan with its sections; or, to keep the platform's plain working layout there, list it in the plan with no sections and a reason: report_progress phase "plan" with pages [..., { "key": "${undecided[0]}", "sections": [], "reason": "keeps the platform's layout because ..." }].`)
    const product = bodyOf(byKey.get("product") ?? [])
    const ownProduct = product.filter((s) => isAiComponentType(s.type))
    if (ownProduct.length && !product.some((s) => drawsTheProduct(s.type, input.sources))) err("site.product_template_no_product", `The product template has sections, and none of them reads the product a visitor opened, so every product's page shows the same thing and nothing to buy. In one of its components read {{ product.title }}, {{ product.price }}, {% for image in product.images %} and add <button type="button" data-storelib-add-to-cart="{{ product.id }}"> (write_file or edit_file), or take your sections off page "product" to keep the platform's layout.`)
    for (const s of ownProduct) {
      if (!drawsTheProduct(s.type, input.sources)) continue
      const markup = templateText(s.type, input.sources)
      if (!/data-storelib-add-to-cart|checkout_url|data-storelib-offers/.test(markup) && !ownProduct.some((o) => o !== s && /data-storelib-add-to-cart|checkout_url/.test(templateText(o.type, input.sources)))) {
        err("site.product_no_buy", `The product template draws the product (sections/${s.type}.storelib) with no way to buy it. Add <button type="button" data-storelib-add-to-cart="{{ product.id }}" data-title="{{ product.title }}" data-price="{{ product.price }}" data-url="{{ product.url }}"> behind {% if page.product.settings.available %}, or a Buy now link <a href="{{ page.product.settings.checkout_url | url }}"> (edit_file).`)
        break
      }
    }
    for (const key of ["collection", "products", "search"]) {
      const own = bodyOf(byKey.get(key) ?? []).filter((s) => isAiComponentType(s.type))
      if (own.length && own.length === bodyOf(byKey.get(key) ?? []).length && !own.some((s) => /\{%-?\s*for\s+\w+\s+in\s+(?:products|collection\.products)\b/.test(templateText(s.type, input.sources)))) err("site.list_no_products", `The ${key} template has sections and none of them lists the products, so ${key === "search" ? "a search shows no results" : "the list page shows no products"}. In one of its components loop {% for block in products %} and print block.settings.title, block.settings.price, block.settings.image and a link to block.settings.url${key === "search" ? ", with {{ page.query }} above it" : ""} (write_file or edit_file); or take your sections off page "${key}" to keep the platform's layout.`)
    }
  }

  /* A template site: a page that is exactly as the template installed it, and a page nobody can reach. */
  if (input.materia) {
    if (input.start) {
      const same = input.pages.filter((p) => (p.key === "home" || mainPage(p.key)) && input.start!.pages[p.key] !== undefined && input.start!.pages[p.key] === hash(ownOf(p)))
      if (same.length) err("site.page_untouched", `${same.length === 1 ? "This page is" : "These pages are"} exactly as the template installed ${same.length === 1 ? "it" : "them"}, sample words and all: ${same.map((p) => p.key).join(", ")}. For each: read it with list_pages "page": "<key>" and rewrite it for this business (set_section_settings, set_section_blocks, set_page_sections), or take it off the site with remove_page.`)
    }
    /* A template site's header draws the STORE's menus. When they could not be read, what a visitor can reach is not known, and nothing is claimed. */
    for (const p of input.menus ? input.pages : []) {
      if (!mainPage(p.key) || !bodyOf(p.sections).length) continue
      if (!reach.links.has(`/pages/${p.key}`) && !reach.links.has(pagePath(p.key))) err("site.unreachable", `${p.key} (/pages/${p.key}) is not linked from a menu or from any button, so a visitor cannot get to it. Link it: set_menu { "handle": "main-menu", "add": [{ "title": "...", "url": "/pages/${p.key}" }] }; or remove the page with remove_page.`)
    }
  }
  return issues
}

/* ── the drawn page: is it wired ──────────────────────────────────────── */

export interface WiringInput {
  page: string
  /** The page as drawn by the template engine, frame included. */
  html: string
  caps: RuntimeCapabilities | null
  materia: boolean
  mode: GenerationMode
  /** An address the site does not have, or null (./validate.ts brokenRoute over the site's routes). */
  broken: (href: string) => string | null
  leftOut?: readonly LeftOut[]
}

const attr = (tag: string, name: string) => new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1]

/**
 * The behaviour a visitor depends on, read from the drawn markup. Errors, code `wiring.*`, never skippable: each is
 * something present and not working, or a store that sells with no way to buy on the page that sells.
 */
export function wiringIssues(input: WiringInput): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const err = (code: string, message: string) => issues.push({ severity: "error", code, message: `${input.page}: ${message}` })
  const html = input.html
  if (!html) return issues
  const facts = storeFacts(input.caps)
  const left = new Set((input.leftOut ?? []).map((l) => l.need))

  /* A search form submits to the results page, with the field the results page reads. */
  for (const m of html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)) {
    const open = /<form\b[^>]*>/i.exec(m[0])?.[0] ?? ""
    const action = attr(open, "action") ?? ""
    const isSearch = /(^|\/)search\/?(\?|$)/.test(action) || /role\s*=\s*["']search["']/i.test(open)
    if (!isSearch) continue
    if (!/(^|\/)search\/?(\?|$)/.test(action)) err("wiring.search_action", `A search form does not submit to the results page (its action is "${action || "(none)"}"). Give it action="/search" and method="get".`)
    if (/method\s*=\s*["']post["']/i.test(open)) err("wiring.search_action", `A search form posts. The results page reads the address, so the form needs method="get".`)
    if (!/<input\b[^>]*\bname\s*=\s*["']q["']/i.test(m[0])) err("wiring.search_field", `A search form has no field named q, so /search opens with nothing searched. Give its input name="q".`)
  }
  /* A panel of the site's own is complete enough to work. */
  const panel = (name: string, parts: [string, string][], opener: RegExp, openerWords: string) => {
    const at = html.search(new RegExp(`data-storelib-${name}-panel\\b`))
    if (at < 0) return
    for (const [mark, words] of parts) if (!new RegExp(`${mark}(?![-\\w])`).test(html)) err(`wiring.${name}_panel`, `The ${name} panel has no ${words} (${mark}), so it ${name === "cart" ? "cannot show or sell what is in the bag" : "cannot be used"}. Add it inside the element marked data-storelib-${name}-panel.`)
    if (!opener.test(html)) err(`wiring.${name}_panel`, `The ${name} panel is on the page and nothing opens it. Add ${openerWords} to the header.`)
  }
  panel("cart", [["data-storelib-cart-lines", "list of lines"], ["data-storelib-cart-line", "line pattern"], ["data-storelib-checkout", "checkout button"], ["data-storelib-cart-close", "close button"]], /data-storelib-cart(?![-\w])/, '<button type="button" data-storelib-cart>')
  panel("search", [["data-storelib-search-input", "search field"], ["data-storelib-search-results", "list of results"], ["data-storelib-search-result", "result pattern"], ["data-storelib-search-close", "close button"]], /data-storelib-search(?![-\w])/, '<button type="button" data-storelib-search>')
  panel("menu", [["data-storelib-menu-close", "close button"]], /data-storelib-menu(?![-\w])/, '<button type="button" data-storelib-menu="{{ settings.menu.handle }}">')

  /* The frame, read on home: the bag opens, search is there, every menu link goes somewhere. */
  if (input.page === "home") {
    const frame = [...html.matchAll(/<(header|nav|footer)\b[\s\S]*?<\/\1>/gi)].map((m) => m[0]).join("\n")
    const cartOpener = /data-storelib-cart(?![-\w])|href\s*=\s*["'][^"']*\/cart\/?["']|<cart-(?:drawer|icon|count)\b|data-cart-(?:toggle|open|drawer)/i
    /* A site of its own components is held to the bag by site.need_cart (read from its header's file); here only a template's drawn header is, so the gap is refused once. */
    if (facts.products > 0 && !left.has("cart") && input.materia && frame && !cartOpener.test(html)) {
      err("wiring.cart_opener", input.materia ? `The drawn header has no cart button or link to /cart, and the store sells. list_pages "page": "home" shows the header's settings: switch its cart on with set_section_settings.` : `The drawn header has no cart button, and the store sells. In your header component add <button type="button" data-storelib-cart aria-label="Cart"><span data-storelib-cart-count></span></button> (edit_file).`)
    }
    const bad = new Map<string, string>()
    for (const a of frame.matchAll(/<a\b[^>]*>/gi)) {
      const href = attr(a[0], "href")
      if (href === undefined) continue
      /* A template's demo product and collection addresses are sent to this store's own by the platform. */
      if (input.materia && /^\/(products|collections|blogs|policies|account|cart|search)(\/|$)/.test(href)) continue
      const gone = input.broken(href)
      if (gone) bad.set(gone, href)
    }
    if (bad.size) err("wiring.menu_link", `${bad.size} link${bad.size === 1 ? "" : "s"} in the drawn header or footer ${bad.size === 1 ? "goes" : "go"} to an address this site does not have: ${[...bad.keys()].slice(0, 12).join(", ")}. Send the menu again with set_menu (each url a page that exists, a product or collection address, /products, /collections, /cart, /search, /account), or fix the link's url setting.`)
  }
  /* The page that sells draws a way to buy. */
  if (input.page === "product" && facts.products > 0) {
    const buy = /data-storelib-add-to-cart\s*=\s*["'][^"']+["']|<form\b[^>]*action\s*=\s*["'][^"']*\/cart\/add|href\s*=\s*["'][^"']*\/checkout\/|data-storelib-buy-now|<product-form\b|name\s*=\s*["']add["']/i
    if (!buy.test(html)) err("wiring.add_to_cart", `The drawn product page has no add to cart button, buy form or Buy now link, so nothing on it can be bought. ${input.materia ? `list_pages "page": "product" shows its sections: keep the theme's main product section on it, with its buy buttons block.` : `In the product component add <button type="button" data-storelib-add-to-cart="{{ product.id }}"> or <a href="{{ page.product.settings.checkout_url | url }}"> (edit_file).`}`)
    const unbound = /data-storelib-add-to-cart\s*=\s*["']\s*["']/.test(html)
    if (unbound) err("wiring.add_to_cart", `An add to cart button names no product (its value drew empty). Print the product's id: data-storelib-add-to-cart="{{ product.id }}".`)
  }
  return issues
}
