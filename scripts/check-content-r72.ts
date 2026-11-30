/**
 * ===========================================================================
 *  ROUND 72: EVERY NEW SECTION OF THE OWNER'S EXPORT DRAWS ON STORELIB
 * ===========================================================================
 *   npx tsx scripts/check-content-r72.ts
 *     TEMPLATES=default,rail     which Materia templates (default: creator, rail, soundpacks, newleaf)
 *     TYPES=a,b                  which section types (default: every section the export added, the two
 *                                Journal blog sections, and the content sections whose conflicts round 72 resolved)
 *     OUT=<file>                 the result as JSON
 *
 * For each section and each of its presets (one draw when it has none), as
 * Add section makes it (previewSectionFor): drawn by the compat engine on a
 * page of the template, once as the live site draws it and once as the
 * builder's canvas does (design mode), and its Liquid errors counted. A
 * section with no presets is drawn with its schema's defaults. The page
 * templates the export added (page.size-guide, page.stores,
 * page.shipping-returns) are drawn whole, live and in the canvas, on the
 * templates that take them (lib/themes/template-packages.ts BASE_PAGES_FOR).
 *
 * SERVED=1 also answers, on a local port as the website does, every
 * alternate template the export added (product.<name> and collection.<name>
 * through ?view=<name>, the only way Storelib reaches one today), the footer
 * pages, the wishlist and the blog, and counts the status and the errors.
 *
 * JOURNAL=1 draws the base theme's Blog and Post pages (the owner's new blog
 * design, sections main-blog-journal and main-article-journal) and a
 * template's own (main-blog and main-article, every template's today), with
 * three live posts, and checks each post's title and words are on the page.
 *
 * Exits 1 when anything has a Liquid error.
 */
import { readFileSync, writeFileSync } from "node:fs"
import { importTemplate, serve, siteFor } from "./theme-templates/site"
import { SAMPLE_SHOPS } from "./theme-templates/shops"
import { baseFileFor } from "../lib/themes/template-packages"
import { join } from "node:path"
import { drawPage, themeOfInstall, type StoredSection } from "../lib/storelib-theme/compat/page"
import { assetAddresses, templateOfPage } from "../lib/storelib-theme/compat/install"
import type { CompatPage, CompatTheme } from "../lib/storelib-theme/compat/theme"
import { previewSectionFor } from "../components/website-builder/compat/compat-section-preview"
import type { SectionSchema } from "../lib/website-builder/types"
import { shopImageName } from "../lib/website-builder/picture-address"

const TEMPLATES = (process.env.TEMPLATES ?? "creator,rail,soundpacks,newleaf").split(",")
const NEW = readFileSync("scripts/content-r72-sections.txt", "utf8").split("\n").map((s) => s.trim()).filter(Boolean)
const TYPES = process.env.TYPES ? process.env.TYPES.split(",") : NEW
const PAGES = ["size-guide", "stores", "shipping-returns"]

function pageOf(key: string, designMode: boolean): CompatPage {
  const { template, suffix } = templateOfPage(key)
  return {
    template,
    suffix,
    path: key === "home" ? "/" : `/pages/${key}`,
    designMode,
    themeDesignMode: designMode,
    host: "",
    products: [],
    collections: [],
    menus: {},
    shop: { name: "My store", currency: "USD", moneyFormat: "${{amount}}" },
    product: null,
    collection: null,
    search: null,
    pageObject: key === "home" ? null : { title: key, content: "", handle: key, url: `/pages/${key}` },
    groups: { header: [], footer: [] },
  } as unknown as CompatPage
}

function themeFor(rows: Record<string, string>, settings: unknown): CompatTheme {
  const media = assetAddresses(rows)
  return themeOfInstall(rows, settings, {
    assetUrl: (name) => media[name] ?? `/api/site-theme/assets/probe/probe/${encodeURIComponent(name)}`,
    assetText: (name) => rows[`shopify/assets/${name}`] ?? null,
    imageUrl: (v) => (/^https?:\/\//.test(v) || v.startsWith("/") ? v : media[shopImageName(v) ?? ""] ?? ""),
  })
}

/** An error the engine wrote into the page rather than reported ("Liquid error: ...", a missing snippet). */
function printedErrors(html: string): string[] {
  return [...html.matchAll(/Liquid (?:syntax )?error[^<]{0,160}|Could not find (?:asset|snippet)[^<]{0,120}/gi)].map((m) => m[0])
}

type Row = { template: string; type: string; preset: number; mode: "live" | "canvas"; errors: string[]; bytes: number }
const rows: Row[] = []
const served: { template: string; path: string; status: number; errors: string[]; bytes: number; view: boolean }[] = []
const pageRows: { template: string; page: string; mode: string; errors: string[]; sections: number; bytes: number }[] = []

const journalRows: { which: string; path: string; status: number; errors: string[]; found: string; ok: boolean }[] = []
const NOW = Date.now()
const POSTS = [1, 2, 3].map((i) => ({
  id: `id-${i}`,
  slug: `post-${i}`,
  path: `/blogs/news/post-${i}`,
  title: `Field notes ${i}`,
  excerpt: `What we learned in week ${i}`,
  summaryHtml: `<p>What we learned in week ${i}</p>`,
  coverImageUrl: "",
  coverAlt: "",
  category: null,
  tags: ["News"],
  author: { id: "a1", slug: "ana", name: "Ana Lopez", role: "", bio: "", avatarUrl: "", links: [] },
  publishedAt: new Date(NOW - i * 86_400_000).toISOString(),
  updatedAt: new Date(NOW - i * 86_400_000).toISOString(),
  readingMinutes: 3,
  featured: i === 1,
}))
const fullPost = (c: (typeof POSTS)[number]) => ({ ...c, blocks: [], html: `<p>The body of ${c.title}.</p>`, wordCount: 200, seo: { title: "", description: "", canonicalUrl: "", ogTitle: "", ogDescription: "", ogImageUrl: "", noindex: false } })

/** The Blog and Post pages with three live posts: the base theme's (the owner's Journal design) and a template's own. */
async function journal() {
  const id = TEMPLATES[0]
  for (const which of ["base", "template"] as const) {
    const t = await importTemplate(`materia/${id}`, (files) => {
      if (which !== "base") return
      for (const f of ["templates/article.json", "templates/blog.json", "templates/page.shipping-returns.json"]) files.set(f, readFileSync(`theme-packages/materia/base/${f}`))
    })
    const shop = SAMPLE_SHOPS[id] ?? { name: "My store", products: [] }
    const built = siteFor(t, { name: shop.name, products: shop.products })
    built.site.blog = {
      settings: { handle: "news", previousHandles: [], title: "News", description: "", postsPerPage: 9, seoTitle: "", seoDescription: "", ogImageUrl: "" },
      cards: POSTS,
      post: async (slug: string) => {
        const c = POSTS.find((p) => p.slug === slug)
        return c ? fullPost(c) : null
      },
      preview: async () => null,
      redirect: async () => null,
    } as never
    const { base, server } = await serve(built, join("scripts", "theme-templates", "products", id))
    if (which === "base") {
      /* The base theme's shipping and returns page, which no template takes today, drawn as the plain theme would. */
      const r = await fetch(base + "/pages/shipping-returns")
      const html = await r.text()
      const ok = html.includes("contact-bar") || html.includes("ms-contact")
      journalRows.push({ which: "base (page.shipping-returns)", path: "/pages/shipping-returns", status: r.status, errors: printedErrors(html), found: ok ? "its sections there" : "its sections missing", ok })
    }
    for (const path of ["/blogs/news", "/blogs/news/post-2"]) {
      const r = await fetch(base + path)
      const html = await r.text()
      const want = path === "/blogs/news" ? POSTS.map((p) => p.title) : ["Field notes 2", "The body of Field notes 2."]
      const missing = want.filter((w) => !html.includes(w))
      const main = which === "base" ? (path === "/blogs/news" ? "main-blog-journal" : "main-article-journal") : path === "/blogs/news" ? "main-blog" : "main-article"
      journalRows.push({ which: `${which} (${main})`, path, status: r.status, errors: printedErrors(html), found: missing.length ? `missing ${missing.join(", ")}` : "every title and word there", ok: missing.length === 0 })
    }
    server.close()
  }
}

async function main() {
  for (const id of TEMPLATES) {
    const t = await importTemplate(id.includes("/") ? id : `materia/${id}`)
    const theme = themeFor(t.files, t.theme.settings)
    for (const own of TYPES) {
      /* The import gives a few files a name of its own (Faq1 is faq1, footer is the theme's footer type). */
      const type = theme.typeOf(own)
      const schema = theme.schemaOf("sections", type) as unknown as (SectionSchema & { presets?: unknown[] }) | null
      if (!schema) {
        rows.push({ template: id, type, preset: -1, mode: "live", errors: ["no such section in the install"], bytes: 0 })
        continue
      }
      const n = Math.max(1, (schema.presets ?? []).length)
      for (let i = 0; i < n; i++) {
        const section: StoredSection = previewSectionFor(type, i, schema)
        for (const mode of ["live", "canvas"] as const) {
          let errors: string[] = []
          let bytes = 0
          try {
            const out = drawPage(theme, pageOf("home", mode === "canvas"), [section], { scripts: true })
            errors = [...Object.values(out.errors ?? {}).flat(), ...printedErrors(out.html ?? "")]
            bytes = (out.html ?? "").length
          } catch (e) {
            errors = [(e as Error).message]
          }
          rows.push({ template: id, type, preset: i, mode, errors, bytes })
        }
      }
    }
    if (process.env.SERVED === "1") {
      const shop = SAMPLE_SHOPS[id] ?? { name: "My store", products: [] }
      const built = siteFor(t, { name: shop.name, products: shop.products })
      const { base, server } = await serve(built, join("scripts", "theme-templates", "products", id))
      const first = (built.site.products[0] as unknown as { settings?: { slug?: string } } | undefined)?.settings?.slug ?? "sample"
      const alternates = Object.keys(t.files)
        .map((f) => f.match(/^(?:shopify\/)?templates\/(product|collection)\.([a-z0-9_-]+)\.json$/))
        .filter((m): m is RegExpMatchArray => !!m)
      const paths = [
        ...alternates.map((m) => (m[1] === "product" ? `/products/${first}?view=${m[2]}` : `/collections/all?view=${m[2]}`)),
        ...PAGES.filter((k) => t.theme.pages.some((p) => p.page_key === k)).map((k) => `/pages/${k}`),
        "/pages/wishlist",
        "/blogs/news",
      ]
      for (const path of paths) {
        try {
          const r = await fetch(base + path)
          const html = await r.text()
          /* Whether the alternate's own sections were drawn: its first section's type is on the page. */
          const m = path.match(/view=([a-z0-9_-]+)/)
          let view = true
          if (m) {
            const kind = path.startsWith("/products") ? "product" : "collection"
            const own = t.files[`shopify/templates/${kind}.${m[1]}.json`] ?? t.files[`templates/${kind}.${m[1]}.json`] ?? ""
            const firstType = own.match(/"type"\s*:\s*"([^"]+)"/)?.[1]
            view = !!firstType && html.includes(`section-${firstType}`) || html.includes(`data-section-type="${firstType}"`) || html.includes(firstType ?? "\u0000")
          }
          served.push({ template: id, path, status: r.status, errors: printedErrors(html), bytes: html.length, view })
        } catch (e) {
          served.push({ template: id, path, status: 0, errors: [(e as Error).message], bytes: 0, view: false })
        }
      }
      server.close()
    }
    for (const key of PAGES) {
      const page = t.theme.pages.find((p) => p.page_key === key)
      for (const mode of ["live", "canvas"] as const) {
        if (!page) {
          /* The base theme's size guide and store pages reach only the clothing templates (BASE_PAGES_FOR). */
          const meant = baseFileFor(`templates/page.${key}.json`, id)
          pageRows.push({ template: id, page: key, mode, errors: meant ? ["no such page in the install"] : [], sections: 0, bytes: 0 })
          continue
        }
        let errors: string[] = []
        let bytes = 0
        try {
          const out = drawPage(theme, pageOf(key, mode === "canvas"), page.sections as unknown as StoredSection[], { scripts: true })
          errors = [...Object.values(out.errors ?? {}).flat(), ...printedErrors(out.html ?? "")]
          bytes = (out.html ?? "").length
        } catch (e) {
          errors = [(e as Error).message]
        }
        pageRows.push({ template: id, page: key, mode, errors, sections: page.sections.length, bytes })
      }
    }
  }
  if (process.env.JOURNAL === "1") await journal()
  const failing = rows.filter((r) => r.errors.length)
  const failingPages = pageRows.filter((r) => r.errors.length)
  const summary = {
    templates: TEMPLATES,
    sections: TYPES.length,
    draws: rows.length,
    failingDraws: failing.length,
    failing: failing.map((r) => `${r.template} ${r.type}#${r.preset} ${r.mode}: ${r.errors.slice(0, 2).join(" | ").slice(0, 300)}`),
    pages: pageRows.map((r) => `${r.template} ${r.page} ${r.mode}: ${r.sections} sections, ${r.bytes} bytes, ${r.errors.length} errors`),
    failingPages: failingPages.map((r) => `${r.template} ${r.page} ${r.mode}: ${r.errors.slice(0, 2).join(" | ").slice(0, 300)}`),
    served: served.map((r) => `${r.template} ${r.path}: ${r.status}, ${r.bytes} bytes, ${r.errors.length} errors${r.view ? "" : ", alternate not drawn"}`),
    failingServed: served.filter((r) => r.status !== 200 || r.errors.length).map((r) => `${r.template} ${r.path}: ${r.status} ${r.errors.slice(0, 2).join(" | ").slice(0, 300)}`),
    journal: journalRows.map((r) => `${r.which} ${r.path}: ${r.status}, ${r.errors.length} errors, ${r.found}`),
    empty: rows.filter((r) => !r.errors.length && r.bytes < 200).map((r) => `${r.template} ${r.type}#${r.preset} ${r.mode}: ${r.bytes} bytes`),
  }
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ summary, rows, pageRows }, null, 2))
  console.log(JSON.stringify(summary, null, 2))
  process.exit(failing.length || failingPages.length || journalRows.some((r) => r.status !== 200 || r.errors.length || !r.ok) || served.some((r) => r.status !== 200 || r.errors.length) ? 1 : 0)
}
main().catch((e) => {
  console.error(e)
  process.exit(2)
})
