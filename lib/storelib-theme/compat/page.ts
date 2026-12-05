/**
 * ===========================================================================
 *  ONE PAGE OF AN IMPORTED THEME, THE SAME EVERYWHERE
 * ===========================================================================
 * The published site, the preview and the builder's canvas all draw a page
 * through `drawPage`, from the same files, the same settings and the same
 * sections, so the three cannot disagree. What differs is only what each
 * asks for: the builder's canvas carries its own small script for selecting
 * and editing (./canvas-bridge.ts) and marks the page as design mode, as
 * Shopify's theme editor does.
 */
import type { Ctx } from "./runtime"
import { renderTree, trackPersonalReads } from "./runtime"
import { parseCompat } from "./parser"
import { CompatTheme, compatMarkupOf, isCompatSource, type CompatBlockInstance, type CompatPage, type CompatSectionInstance, type CompatThemeOptions } from "./theme"
import { compatOf, compatValues, engineFiles, templateOfPage } from "./install"
import { overrideCss } from "./overrides"
import { SEALED_NOTE, sealMarkup } from "./seal"
import { withShopifyModules } from "./shims"
import { withStorelibReviewsSection } from "./storelib-reviews"
import { withNewTabAnchors } from "@/lib/website-builder/new-tab"
import { hasLiquidAsset, withUsedFontLinks } from "./font-use"

/** A section as a page row stores it. */
export interface StoredSection {
  id: string
  type: string
  name?: string
  group?: unknown
  hidden?: boolean
  settings?: Record<string, unknown>
  blocks?: StoredBlock[]
  /** In the Overlay group: the theme's group file it is drawn in. */
  slot?: string
}
export interface StoredBlock {
  id: string
  type: string
  settings?: Record<string, unknown>
  static?: boolean
  hidden?: boolean
  blocks?: StoredBlock[]
}

function block(b: StoredBlock): CompatBlockInstance {
  return { id: b.id, type: b.type, settings: b.settings ?? {}, static: b.static === true, hidden: b.hidden === true, blocks: (b.blocks ?? []).map(block) }
}

export function instanceOf(s: StoredSection): CompatSectionInstance {
  return { id: s.id, type: s.type, settings: s.settings ?? {}, hidden: s.hidden === true, blocks: (s.blocks ?? []).map(block), ...(typeof s.slot === "string" ? { slot: s.slot } : {}) }
}

/** A page row's sections in their parts. */
export function pageParts(sections: readonly StoredSection[]): { header: StoredSection[]; template: StoredSection[]; footer: StoredSection[]; overlay: StoredSection[] } {
  const out = { header: [] as StoredSection[], template: [] as StoredSection[], footer: [] as StoredSection[], overlay: [] as StoredSection[] }
  for (const s of sections) {
    if (s.group === "header") out.header.push(s)
    else if (s.group === "footer") out.footer.push(s)
    else if (s.group === "overlay") out.overlay.push(s)
    else out.template.push(s)
  }
  return out
}

/**
 * A section's place as the page draws it, from 0: among the shown sections
 * of its own part (the template's, the header group's, the footer group's,
 * its overlay group file's). `section.index` is that place plus one, and a
 * theme draws by it (`if section.index == 1`: the hero's picture first, a
 * header made transparent over it). Drawn again in the builder at its place
 * in the whole page, the first section of a page was the fourth: a change to
 * one value redrew it as another section would be.
 */
export function sectionIndexIn(list: readonly StoredSection[], section: StoredSection): number {
  const chrome = (g: unknown) => g === "header" || g === "footer" || g === "overlay"
  const same = list.filter((s) => !s.hidden && (chrome(section.group) ? s.group === section.group && (section.group !== "overlay" || (s.slot ?? "") === (section.slot ?? "")) : !chrome(s.group)))
  return Math.max(0, same.indexOf(section))
}

/*
  The engine's files for an install's files, once per files object: the
  builder's canvas makes a theme for every value a theme setting passes under
  a finger (compat-canvas.tsx), and the same files object also lets the
  theme read its locale and settings schema once (theme.ts, filesRead).
*/
const engineHeld = new WeakMap<object, Record<string, string>>()

/** The theme an install's files and settings make. */
export function themeOfInstall(rows: Record<string, string>, settings: unknown, opts: Omit<CompatThemeOptions, "renamed" | "themeName">): CompatTheme {
  const compat = compatOf(settings)
  /* With Storelib Reviews' own section, unless the theme has one by that name (./storelib-reviews.ts). */
  let files = engineHeld.get(rows)
  if (!files) engineHeld.set(rows, (files = withStorelibReviewsSection(engineFiles(rows))))
  return new CompatTheme(files, compatValues(settings), { ...opts, renamed: compat?.renamed, themeName: compat?.theme, slots: compat?.slots, chromeGroups: compat?.chrome_groups })
}

export interface DrawOptions {
  /** The theme's own scripts: on the website, and in the builder's canvas, which is a sandbox of its own. */
  scripts: boolean
  /** The page's content, drawn in the theme's layout instead of the page's own sections (a policy, the account pages). */
  content?: string
  extraHead?: string
  extraBodyEnd?: string
}

export interface DrawnPage {
  html: string
  /** Problems while drawing, by section id. */
  errors: Record<string, string[]>
  ctx: Ctx
  /** The sections that read `cart` or `customer` while drawn, and whether the layout did (./personal-fill.ts). */
  personal: { sections: string[]; layout: boolean }
}

/**
 * The page's context: the theme's settings, the shop, the products, and the
 * page's own header and footer groups.
 */
export function pageContextFor(theme: CompatTheme, page: CompatPage, sections: readonly StoredSection[]): Ctx {
  const parts = pageParts(sections)
  return theme.pageContext({ ...page, groups: { header: parts.header.map(instanceOf), footer: parts.footer.map(instanceOf), overlay: parts.overlay.map(instanceOf) } })
}

/**
 * A page being drawn (round 82): what drawPage does, kept so its template
 * sections can be drawn one stretch at a time (drawPageInTasks). `drawn`
 * fills in the order of `pending`, with the same context and the same
 * index each would have had in one pass.
 */
interface PageDraw {
  theme: CompatTheme
  page: CompatPage
  opts: DrawOptions
  ctx: Ctx
  reads: ReturnType<typeof trackPersonalReads>
  errors: Record<string, string[]>
  /** The content when it is not the template's sections one by one (a Liquid template, opts.content). */
  content: string | null
  pending: StoredSection[]
  drawn: string[]
}

function startDraw(theme: CompatTheme, page: CompatPage, sections: readonly StoredSection[], opts: DrawOptions): PageDraw {
  const ctx = pageContextFor(theme, page, sections)
  const reads = trackPersonalReads(ctx.registers)
  const errors: Record<string, string[]> = {}
  const parts = pageParts(sections)
  let content: string | null = null
  let pending: StoredSection[] = []
  const liquidTemplate = theme.files[`templates/${page.suffix ? `${page.template}.${page.suffix}` : page.template}.liquid`] ?? (page.suffix ? undefined : theme.files[`templates/${page.template}.liquid`])
  if (opts.content !== undefined) {
    content = opts.content
  } else if (liquidTemplate !== undefined && (parts.template.length === 0 || /\bcontent_for_index\b/.test(liquidTemplate))) {
    /* An older theme's index.liquid: its {{ content_for_index }} is the page's sections, drawn where it says. */
    if (parts.template.length) {
      ctx.globals.content_for_index = parts.template
        .filter((s) => !s.hidden)
        .map((s, i) => {
          const r = theme.renderSection(ctx, instanceOf(s), i)
          if (r.errors.length) errors[s.id] = r.errors
          return r.html
        })
        .join("")
    }
    /* A template written in Liquid (gift_card.liquid, an older theme's product.liquid) is the page's content itself. */
    try {
      content = renderTree(parseCompat(isCompatSource(liquidTemplate) ? compatMarkupOf(liquidTemplate) : liquidTemplate, { lax: true }), ctx)
    } catch (e) {
      errors.template = [(e as Error).message]
    }
  } else {
    pending = parts.template.filter((s) => !s.hidden)
  }
  return { theme, page, opts, ctx, reads, errors, content, pending, drawn: [] }
}

/** The next template section drawn; false when none is left. */
function drawNext(d: PageDraw): boolean {
  const i = d.drawn.length
  const s = d.pending[i]
  if (!s) return false
  const r = d.theme.renderSection(d.ctx, instanceOf(s), i)
  if (r.errors.length) d.errors[s.id] = r.errors
  d.drawn.push(r.html)
  return true
}

/** The whole document. */
export function drawPage(theme: CompatTheme, page: CompatPage, sections: readonly StoredSection[], opts: DrawOptions): DrawnPage {
  const d = startDraw(theme, page, sections, opts)
  while (drawNext(d));
  return finishDraw(d)
}

/**
 * ===========================================================================
 *  THE SAME DOCUMENT, DRAWN IN STRETCHES (round 82)
 * ===========================================================================
 * The canvas's first draw of a page was one task: on the Materia clothing
 * home page 1.2 s, beside the commit it followed (scripts/check-editor-
 * stress-r82.mjs PROFILE=1). Here the template's sections are drawn a
 * stretch of `sliceMs` at a time, and `between` runs after each stretch:
 * it waits (the next task, a scroll at rest) and says whether to go on.
 * Null when it said stop. The document is the one drawPage draws: the
 * same steps with the same context, in the same order.
 */
export async function drawPageInTasks(
  theme: CompatTheme,
  page: CompatPage,
  sections: readonly StoredSection[],
  opts: DrawOptions,
  between: () => Promise<boolean>,
  sliceMs = 40,
): Promise<DrawnPage | null> {
  const d = startDraw(theme, page, sections, opts)
  if (!(await between())) return null
  while (d.drawn.length < d.pending.length) {
    const from = performance.now()
    while (drawNext(d) && performance.now() - from < sliceMs);
    if (!(await between())) return null
  }
  return finishDraw(d)
}

function finishDraw(d: PageDraw): DrawnPage {
  const { theme, page, opts, ctx, reads, errors } = d
  const personal = () => ({ sections: [...reads.sections], layout: reads.layout })
  let content = d.content ?? d.drawn.join("")
  /* Each section is closed off where it ends (./seal.ts); the content as a whole too, a Liquid template's or a page's own, so what the layout prints after it (the footer group, the builder's bridge) stays in the page. */
  const sealed = sealMarkup(content)
  if (sealed.closed.length) {
    content = sealed.html
    errors.template = [...(errors.template ?? []), `${SEALED_NOTE} ${sealed.closed.join(", ")}`]
  }
  /* The fonts the theme's settings name, from a public font library (font_face draws no rule of its own). */
  const fonts = theme.fontStylesheets(ctx).map((href) => `<link rel="stylesheet" href="${href.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" data-storelib-font>`).join("")
  const head = `${fonts ? `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>${fonts}` : ""}<style data-storelib-bundle>${theme.stylesheetBundle()}</style>${opts.extraHead ?? ""}<style data-storelib-overrides>${overrideCss(theme.settingsValues)}</style>`
  /*
    `{% layout none %}`: the template is the whole answer, as an older
    theme's ajax views are (`/cart?view=drawer`, `/search?view=json`). No
    layout, no head, nothing added: a script reads it as markup or JSON.
  */
  const layout = typeof ctx.registers.layout === "string" ? ctx.registers.layout : opts.content === undefined ? theme.templateLayout(page.template, page.suffix) : undefined
  if (layout === "none" && opts.content === undefined) return { html: withNewTabAnchors(withoutVendorTraces(theme.finish(content))), errors, ctx, personal: personal() }
  const js = opts.scripts ? theme.javascriptBundle() : ""
  const tail = `${js ? `<script data-storelib-bundle>${js.replace(/<\/script/gi, "<\\/script")}</script>` : ""}${opts.extraBodyEnd ?? ""}`
  let html = theme.renderDocument(ctx, content, { extraHead: head, extraBodyEnd: tail, layout })
  /* A theme preloads its font files by font_url; a font library's address is a stylesheet, which the head above already loads. */
  html = html.replace(/<link\b[^>]*rel=["']?preload["']?[^>]*as=["']?font["']?[^>]*href=["']https:\/\/fonts\.googleapis\.com[^>]*>|<link\b[^>]*href=["']https:\/\/fonts\.googleapis\.com[^"']*["'][^>]*rel=["']?preload["']?[^>]*>/gi, "")
  /* Round 71: a font picker the page never uses links no stylesheet, outside the builder (./font-use.ts). */
  if (fonts && ctx.globals.storelib_in_builder !== true && !hasLiquidAsset(theme.files)) html = withUsedFontLinks(html).html
  if (!opts.scripts) html = withoutScripts(html)
  else html = withShopifyModules(html)
  /* A menu link (or any link) set to open in a new tab prints its address with the mark; here it becomes a real target="_blank" link, live and in the canvas (lib/website-builder/new-tab.ts). */
  return { html: withNewTabAnchors(withoutVendorTraces(html)), errors, ctx, personal: personal() }
}

/**
 * NOTHING ON THE PAGE NAMES THE PLATFORM THE THEME CAME FROM. A theme's
 * own source carries notes for its developers ("<!-- BEGIN app block:
 * shopify://… -->", a stylesheet's "keep in sync with header.liquid"), a
 * head that warms a connection to Shopify's font host, now and then a
 * generator tag. A visitor who opens the page's source sees none of them:
 * those notes and links are left out of what is served. The theme's own
 * class names and scripts stay as they are, since its styles and code
 * read them.
 */
const VENDOR = /shopify|liquid/i
export function withoutVendorTraces(html: string): string {
  if (!VENDOR.test(html)) return html
  /*
    Read as a browser reads it. A `<!--` inside a tag's attributes is not a
    comment: the tag ends at its own `>` and nothing after it is hidden. A
    theme section that writes one there (Materia's products grid: `<a
    class="…" <!-- Added transition classes -->`) has no `-->` of its own
    that a browser would look for, so read as a comment it ran on to the
    next `-->` on the page, in a later section, and everything between was
    taken out with it: the sections after it lost their wrappers and were
    drawn inside it. So every other tag is matched whole, last, and left as
    it is; only a `<!--` that starts outside a tag is a comment.
  */
  return html.replace(/<(script|style|textarea)\b([^>]*)>([\s\S]*?)<\/\1\s*>|<!--([\s\S]*?)-->|<link\b[^>]*>|<meta\b[^>]*>|<\/?[a-zA-Z](?:"[^"]*"|'[^']*'|[^'">])*>/gi, (m, tag: string | undefined, attrs: string | undefined, body: string | undefined, comment: string | undefined) => {
    if (comment !== undefined) return VENDOR.test(comment) && !/^(storelib|sl-)/.test(comment) ? "" : m
    if (!tag) {
      /* Any other tag, matched only so a `<!--` among its attributes is not read as a comment. */
      if (!/^<(link|meta)\b/i.test(m)) return m
      /* A connection warmed to Shopify's hosts, or a generator tag naming it. */
      if (/^<link/i.test(m)) return /\brel=["']?(preconnect|dns-prefetch)\b/i.test(m) && /href=["'][^"']*shopify/i.test(m) ? "" : m
      return /\bname=["']?generator\b/i.test(m) && VENDOR.test(m) ? "" : m
    }
    if (!body || !VENDOR.test(body)) return m
    const t = tag.toLowerCase()
    if (t === "style") return `<style${attrs}>${body.replace(/\/\*[\s\S]*?\*\//g, (c) => (VENDOR.test(c) ? "" : c))}</style>`
    /* A script's own notes, only where a note is plainly one: a whole line. Its strings and code are never touched. */
    if (t === "script" && !/type=["']?(application\/(ld\+)?json|text\/template)/i.test(attrs ?? "")) {
      const cleaned = body
        .replace(/^([ \t]*)\/\*[\s\S]*?\*\/[ \t]*$/gm, (c) => (VENDOR.test(c) ? "" : c))
        .replace(/^[ \t]*\/\/.*$/gm, (c) => (VENDOR.test(c) ? "" : c))
      return `<script${attrs}>${cleaned}</script>`
    }
    return m
  })
}

/**
 * The text of each <style> the page's layout prints by itself (its sections
 * and the page's content left out), as drawPage leaves it: what a theme
 * setting that only the layout's CSS reads changes (compat-canvas.tsx, A
 * THEME VALUE THAT ONLY CSS READS). Null when the layout cannot be drawn.
 */
export function drawLayoutStyles(theme: CompatTheme, page: CompatPage, sections: readonly StoredSection[]): string[] | null {
  const layout = theme.templateLayout(page.template, page.suffix)
  if (layout === "none") return null
  const html = theme.layoutAlone(pageContextFor(theme, page, sections), layout)
  if (html === null) return null
  return [...withoutVendorTraces(html).matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].map((m) => m[1])
}

/** One section, wrapped as on Shopify, for the section rendering API and for the builder's live edits. */
export function drawSection(theme: CompatTheme, ctx: Ctx, section: StoredSection, index = 0, group?: string): { html: string; errors: string[] } {
  /* An Overlay group section is drawn as a section of the theme's group it came from. */
  const r = theme.renderSection(ctx, instanceOf(section), index, section.group === "overlay" ? section.slot || "overlay-group" : group)
  return { ...r, html: withNewTabAnchors(withoutVendorTraces(r.html)) }
}

/**
 * A page with none of its scripts: for a surface that must not run the
 * theme's code. A stylesheet a theme loads late with `media="print"
 * onload="this.media='all'"` (Dawn's way) is loaded outright, since the
 * handler that would switch it on cannot run here, and every other inline
 * handler goes for the same reason.
 */
export function withoutScripts(html: string): string {
  return html
    .replace(/<script\b(?![^>]*type=["']?(?:application\/(?:ld\+)?json|text\/template)["']?)[^>]*>[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<link\b[^>]*rel=["']?modulepreload["']?[^>]*>/gi, "")
    .replace(/<link\b[^>]*\bonload\s*=\s*(["'])[^"']*this\.media\s*=[^>]*>/gi, (tag) => tag.replace(/\smedia\s*=\s*(["'])print\1/i, ' media="all"'))
    .replace(/<[a-z][a-z0-9-]*\b[^>]*\son[a-z]+\s*=[^>]*>/gi, (tag) => tag.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, ""))
}

/** The template and suffix a page key is drawn as. */
export { templateOfPage }
