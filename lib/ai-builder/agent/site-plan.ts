/**
 * ===========================================================================
 *  THE WHOLE SITE: EVERY PAGE AND EVERY TEMPLATE, PLANNED AND THEN CHECKED
 * ===========================================================================
 * Round N (N3) made the templates (product, collection, the shop, search,
 * the cart, 404, contact, the blog's two) pages the agent designs like any
 * other, planned before the first write and checked at finish.
 *
 * Changed on purpose (round 83): the plan and the finish check used to carry
 * taste as numbers (ten sections on home, six of them different, six on every
 * other page, a refusal of a "generic" running order). The owner asked for
 * the model's own judgement, so those are gone. What is left is what is true
 * of any site, however it looks:
 *
 *   PLAN    report_progress phase "plan" carries `pages`: the pages and
 *           templates the site will have, each with its sections in the
 *           model's own words. readSitePlan checks only that it can be read
 *           (real page keys, nothing listed twice, home is there).
 *
 *   FINISH  completenessIssues: every page the plan promised exists; the
 *           product page does not draw the product twice; a blank site (which
 *           draws no built-in frame) has a header and a footer; every page is
 *           linked from the frame. A template nobody designed keeps the
 *           platform's working layout, so none is required.
 *           Round 84: and the whole site this store needs (./site-whole.ts):
 *           every kind it sells can be bought, the header has the bag and
 *           search, pages have search titles, templates are decided.
 *
 * Pure: everything it reads is handed to it.
 */
import { pagePath, isPageKey, RESERVED_PAGE_KEYS } from "@/lib/website-builder/site-pages"
import { POLICY_PAGE_KEYS } from "@/lib/website-builder/policy-pages"
import { compileSection } from "@/lib/storelib-theme/storelib/compile"
import { drawsTheProduct } from "@/lib/website-builder/storelib-runtime"
import type { SectionInstance } from "@/lib/website-builder/types"
import { PAGE_TEMPLATES, type PageTemplateInfo } from "@/lib/storelib-ai/knowledge"
import type { RuntimeCapabilities } from "../runtime-contract"
import { isAiComponentType, type GenerationMode, type ValidationIssue } from "../types"
import { wholeSiteIssues, type LeftOut, type StartState } from "./site-whole"
import type { Menus } from "./site-menus"

/** A reason is a sentence, not a word. */
const MIN_REASON = 12

/**
 * The templates the agent may design: stored under these page keys and drawn
 * by the live routes. The list itself is the platform knowledge's
 * (lib/storelib-ai/knowledge.ts PAGE_TEMPLATES), so the prompt and the checks
 * read one registry.
 */
export type TemplateInfo = PageTemplateInfo

const TEMPLATES: readonly TemplateInfo[] = PAGE_TEMPLATES

const TEMPLATE_KEYS = new Set(TEMPLATES.map((t) => t.key))

export function isTemplateKey(key: string): boolean {
  return TEMPLATE_KEYS.has(key)
}

/** Whether the store sells. */
export function storeSells(caps: RuntimeCapabilities | null): boolean {
  return (caps?.products?.length ?? 0) > 0
}

function hasBlog(caps: RuntimeCapabilities | null): boolean {
  return (caps?.blog?.posts ?? 0) > 0 || (caps?.features ?? []).includes("blog")
}

/** The templates this site has: the blog's two only with a blog; `required` only when the store sells. */
export function templatesFor(caps: RuntimeCapabilities | null): TemplateInfo[] {
  const sells = storeSells(caps)
  return TEMPLATES.filter((t) => hasBlog(caps) || (t.key !== "blogs" && t.key !== "article")).map((t) => ({ ...t, required: t.required && sells }))
}

/** A main page: one a visitor navigates to, that is not home, a template or a policy page. */
export function isMainPage(key: string): boolean {
  return key !== "home" && !isTemplateKey(key) && !POLICY_PAGE_KEYS.includes(key) && !RESERVED_PAGE_KEYS.has(key)
}

/* ── the plan ─────────────────────────────────────────────────────────── */

export interface SitePlanPage {
  key: string
  /** One short line per section, in order, in the model's own words. */
  sections: string[]
  /** A note on the page (why it is short, why a template keeps the platform's layout). */
  reason?: string
}

export interface SitePlan {
  pages: SitePlanPage[]
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v)

/**
 * The plan as given, or what stops it being read. Pure.
 *
 * Changed on purpose (round 83): no minimum number of sections, no required templates, no check of the running
 * order against a house story. The plan is the model's; this only makes sure it names real pages. `_brief` is
 * kept so callers written for the old check still compile.
 */
export function readSitePlan(raw: unknown, _caps?: RuntimeCapabilities | null, _brief?: unknown): { ok: true; plan: SitePlan } | { ok: false; missing: string[] } {
  if (!Array.isArray(raw)) return { ok: false, missing: ['pages: a list of the pages and templates the site will have, each { "key": "home", "sections": ["one line per section, in order"] }'] }
  const missing: string[] = []
  const pages: SitePlanPage[] = []
  const seen = new Set<string>()
  for (const [i, p] of raw.slice(0, 40).entries()) {
    if (!isObj(p) || typeof p.key !== "string") {
      missing.push(`pages[${i}]: needs a key, e.g. { "key": "about", "sections": ["..."] }`)
      continue
    }
    const key = p.key.trim().toLowerCase().replace(/^\/+|\/+$/g, "").replace(/^pages\//, "") || "home"
    if (key !== "home" && !isTemplateKey(key) && (!isPageKey(key) || RESERVED_PAGE_KEYS.has(key))) {
      missing.push(`pages[${i}]: "${key}" cannot be a page. Use "home", a template (${TEMPLATES.map((t) => t.key).join(", ")}) or a key of lowercase letters, digits and dashes that the platform does not already serve.`)
      continue
    }
    if (seen.has(key)) {
      missing.push(`pages: "${key}" is listed twice. List each page once.`)
      continue
    }
    seen.add(key)
    const sections = Array.isArray(p.sections) ? p.sections.filter((s): s is string => typeof s === "string" && s.trim() !== "").map((s) => s.trim().slice(0, 200)).slice(0, 40) : []
    const reason = typeof p.reason === "string" && p.reason.trim().length >= MIN_REASON ? p.reason.trim().slice(0, 300) : undefined
    pages.push({ key, sections, ...(reason ? { reason } : {}) })
  }
  if (!pages.some((p) => p.key === "home")) missing.push('home: list it, e.g. { "key": "home", "sections": ["..."] }')
  if (missing.length) return { ok: false, missing }
  return { ok: true, plan: { pages } }
}

/** The plan as lines for the model and the progress view. */
export function describeSitePlan(plan: SitePlan): string {
  return plan.pages.map((p) => `${p.key}: ${p.sections.length ? p.sections.join(" | ") : `(no sections of its own${p.reason ? `: ${p.reason}` : ""})`}`).join("\n")
}

/* ── finish: is the whole site there ──────────────────────────────────── */

export interface CompletenessInput {
  pages: { key: string; sections: SectionInstance[] }[]
  sources: Record<string, string>
  settings: Record<string, unknown>
  caps: RuntimeCapabilities | null
  mode: GenerationMode
  plan: SitePlan | null
  /**
   * Round 26: the website is one of Storelib's templates on Materia. Its product, collection, shop and search
   * pages are the template's (they draw the store's real products); its header and footer are the template's; its
   * pages are reached through the store's menus (/pages/<key>), not settings.menus.
   */
  materia?: boolean
  /** Round 84 (./site-whole.ts): the menus the frame really draws (the store's on a template site). */
  menus?: Menus | null
  /** Round 84: needs the model left out on purpose, with why (report_progress "skip"). */
  leftOut?: readonly LeftOut[]
  /** Round 84: how a template site arrived, when this job installed it. */
  start?: StartState | null
}

const CHROME = new Set(["header", "footer", "overlay"])
const body = (sections: SectionInstance[]) => sections.filter((s) => !s.hidden && !CHROME.has(String(s.group ?? "")) && s.type !== "header" && s.type !== "footer")
const own = (sections: SectionInstance[]) => body(sections).filter((s) => isAiComponentType(s.type))

function templateOf(type: string, sources: Record<string, string>): string {
  const text = sources[`sections/${type}.storelib`] ?? ""
  return /<template>([\s\S]*?)<\/template>/.exec(text)?.[1] ?? ""
}

/** A section of a collection or shop template that lists the real products. */
export function listsProducts(type: string, sources: Record<string, string>): boolean {
  return /\{%-?\s*for\s+\w+\s+in\s+(?:products|collection\.products)\b/.test(templateOf(type, sources))
}

/** Every internal address the header and footer link to: their menus, their url settings, the links typed in their templates. */
export function chromeLinks(home: SectionInstance[], sources: Record<string, string>, settings: Record<string, unknown>): Set<string> {
  const out = new Set<string>()
  const add = (href: unknown) => {
    if (typeof href !== "string") return
    const h = href.trim()
    if (!h.startsWith("/") || h.startsWith("//")) return
    out.add(h.split(/[?#]/)[0].replace(/\/+$/, "") || "/")
  }
  const menus = isObj(settings.menus) ? (settings.menus as Record<string, { links?: { url?: string; links?: unknown[] }[] }>) : {}
  const walk = (links: { url?: string; links?: unknown[] }[] | undefined) => {
    for (const l of links ?? []) {
      add(l?.url)
      walk(l?.links as never)
    }
  }
  for (const s of home) {
    const group = String(s.group ?? "")
    if (group !== "header" && group !== "footer" && s.type !== "header" && s.type !== "footer") continue
    if (s.hidden) continue
    const text = sources[`sections/${s.type}.storelib`]
    const compiled = text ? compileSection(text, { file: `sections/${s.type}.storelib` }) : null
    const schema = compiled && compiled.ok ? (compiled.value.schema as unknown as { settings?: { id?: string; type?: string; default?: unknown }[]; blocks?: { type?: string; settings?: { id?: string; type?: string; default?: unknown }[] }[] }) : null
    const read = (fields: { id?: string; type?: string; default?: unknown }[] | undefined, values: Record<string, unknown> | undefined) => {
      for (const f of fields ?? []) {
        if (!f?.id) continue
        const v = values?.[f.id] ?? f.default
        if (f.type === "link_list" && typeof v === "string") walk(menus[v]?.links)
        else if (f.type === "url") add(v)
      }
    }
    if (schema) {
      read(schema.settings, s.settings)
      for (const b of s.blocks ?? []) read(schema.blocks?.find((d) => d.type === b.type)?.settings, b.settings)
    } else {
      /* A built-in header or footer (theme mode): its menu settings and the main and footer menus it draws. */
      for (const v of Object.values(s.settings ?? {})) if (typeof v === "string" && menus[v]) walk(menus[v].links)
      if (s.type === "header") walk(menus["main-menu"]?.links)
      if (s.type === "footer") walk(menus.footer?.links)
    }
    for (const m of templateOf(s.type, sources).matchAll(/href\s*=\s*["'](\/[^"'{}\s]*)["']/g)) add(m[1])
  }
  return out
}

/**
 * What is still missing from a new website, each with what to do about it.
 * Errors (they block finish). Code `site.*`. Facts only: none of these asks how many sections a page has
 * or what they look like.
 */
export function completenessIssues(input: CompletenessInput): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const err = (code: string, message: string) => issues.push({ severity: "error", code, message })
  const byKey = new Map(input.pages.map((p) => [p.key, p.sections]))

  /* Pages the plan promised. */
  for (const p of input.plan?.pages ?? []) {
    if (p.key === "home" || isTemplateKey(p.key)) continue
    if (!byKey.has(p.key)) err("site.plan_page_missing", `Your plan has a page "${p.key}" that does not exist yet. Make it with add_page and place its sections with set_page_sections, or send the plan again without it (report_progress phase "plan" with pages).`)
  }
  /* Templates the plan gave sections to, on a site whose templates are not already the theme's. */
  if (!input.materia) {
    for (const p of input.plan?.pages ?? []) {
      if (!isTemplateKey(p.key) || !p.sections.length) continue
      if (!body(byKey.get(p.key) ?? []).length) err("site.template_missing", `Your plan gives the ${p.key} template sections, but nothing is placed on it. Place them with set_page_sections page "${p.key}", or send the plan again without them.`)
    }
  }

  /* The product page draws the product once. */
  const product = byKey.get("product") ?? []
  if (own(product).some((s) => drawsTheProduct(s.type, input.sources)) && product.some((s) => s.type === "product" && !s.hidden)) err("site.product_twice", `The product page draws the product twice: your own product section and Storelib's built-in one (type "product"). Take the built-in one off page "product" with set_page_sections, keeping yours.`)

  /*
    Round 84: THE WHOLE SITE (./site-whole.ts). What this store's site needs, from its data: every kind it sells can
    be bought, bookings and the blog are reachable, a blank site's header has the bag, search, the account and a phone
    menu, pages have search titles, the templates are decided and do their job, a template site's theme and pages
    were made this business's. Each is a fact with the tool call that fixes it.
  */
  issues.push(...wholeSiteIssues({ pages: input.pages, sources: input.sources, settings: input.settings, caps: input.caps, mode: input.mode, materia: !!input.materia, plan: input.plan, menus: input.menus ?? null, leftOut: input.leftOut ?? [], start: input.start ?? null, isMainPage, isTemplateKey }))

  if (input.materia) return issues

  const home = byKey.get("home") ?? []
  /* A blank site draws no built-in frame, so without these a visitor has no way around the site. */
  if (input.mode === "blank") {
    const has = (g: "header" | "footer") => home.some((s) => !s.hidden && s.group === g && isAiComponentType(s.type))
    if (!has("header")) err("site.header_own", "A blank site draws no built-in header, so this one has none. Write one (schema \"kind\": \"header\", \"enabled_on\": { \"groups\": [\"header\"] }, a link_list setting for the menu) and place it on home with group \"header\".")
    if (!has("footer")) err("site.footer_own", "A blank site draws no built-in footer, so this one has none. Write one (schema \"kind\": \"footer\", \"enabled_on\": { \"groups\": [\"footer\"] }) and place it on home with group \"footer\".")
  }

  /* Reachable: every main page linked from the header or the footer. */
  const links = chromeLinks(home, input.sources, input.settings)
  for (const p of input.pages) {
    if (!isMainPage(p.key)) continue
    if (!links.has(pagePath(p.key))) err("site.unreachable", `${p.key} (${pagePath(p.key)}) is not linked from the header or the footer, so a visitor cannot get to it. Link it from the menu your header or footer reads, or from a link in either; or remove the page with remove_page.`)
  }
  return issues
}

/* ── the agent's instructions for pages and templates ─────────────────── */

/** The block of the system prompt about pages and templates. Platform facts; the registry is PAGE_TEMPLATES. */
export const PAGES_AND_TEMPLATES = `PAGES AND TEMPLATES
- Templates are pages you design with set_page_sections, by key, with no add_page: ${TEMPLATES.map((t) => t.key).join(", ")}. list_pages shows each with what it can read. One you leave alone keeps a plain working layout in the site's colours and fonts.
- On the product template a component reads the product the visitor opened: {{ product.title }}, {{ product.price }}, {{ product.compare_price }}, {{ product.description_html | raw }}, {% for image in product.images %}, {% for v in page.product.settings.variants %} (v.id, v.name, v.price, v.available), an add to cart button data-storelib-add-to-cart="{{ product.id }}" (data-variant-id="{{ v.id }}" for an option), Buy now = {{ page.product.settings.checkout_url }}, and its offers with <div data-storelib-island data-storelib-offers="{{ product.id }}" data-title="{{ product.title }}" data-url="{{ product.url }}"></div>. The collection, shop and search templates loop {% for product in products %} (product.id, product.settings.title, .price, .url, .image); search shows {{ page.query }}.
- A component of yours that draws the product replaces the built-in "product" section on that page: never both.`
