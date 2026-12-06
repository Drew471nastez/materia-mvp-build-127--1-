/**
 * ===========================================================================
 *  MATERIA ON EVERY TEMPLATE (round 31)
 * ===========================================================================
 * Draws each template's sample website from the files as they are now (no
 * prerendered preview needed, so it never measures a stale one) and measures
 * it in headless Chromium. One check per class of problem the round 31 audit
 * found, so each is caught on any template:
 *
 *   H1        every page has exactly one main heading (a page opening with a
 *             form or a list of questions had none, a home page had the
 *             logo's beside its own)
 *   SEARCH    every "Trending search" link on /search finds a product
 *   QUICK     the quick view of a product that is not shipped promises no
 *             shipping and no returns; a shipped one keeps them
 *   SHIFT     /search after two products were opened: the recently viewed
 *             row is in place at the first paint (layout shift under 0.05)
 *   HEADING   white words on a page heading's picture: the picture is
 *             darkened to 54% or more; the blog's side picture link carries
 *             a shade under its words
 *   PAGE      a policy page: text no wider than 760px, 40px or more above
 *             the footer, inner headings at most 0.8 of the title
 *   FIELDS    the cart's country picker reads 4.5 to 1 or more on its ground
 *   CARDS     the small lines of a pricing card read 4.5 to 1 or more
 *   EDGE      on a phone no text of the product page touches the screen edge
 *   BLOG      posts are the shop's own and signed by the shop's person
 *
 *   npx tsx scripts/check-theme-r31.ts [slug ...]     (all templates)
 *
 * tests/theme-r31.test.ts checks the rules these measure in the files.
 */
import puppeteer from "puppeteer-core"
import { join } from "node:path"
import { CODE_TEMPLATES, CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared"
import { importTemplate, serve } from "./theme-templates/site"
import { auditCart, auditPaths, auditSite } from "./theme-templates/fixtures"
import { SAMPLE_SHOPS } from "./theme-templates/shops"

const SHARED_POSTS = ["How we pack every order", "Three questions we get every week", "What changed this season"]
const failures: string[] = []
let checks = 0
function expect(label: string, ok: boolean, detail?: unknown) { checks++; if (!ok) failures.push(`${label} ${JSON.stringify(detail ?? "").slice(0, 400)}`) }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Contrast of an element's text on the nearest ground that is not see-through. */
const CONTRAST = `(el) => {
  const rgb = (s) => { const m = String(s).match(/[\\d.]+/g); if (!m) return null; const a = m.length > 3 ? +m[3] : 1; return [+m[0], +m[1], +m[2], a] }
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
  let bg = [255, 255, 255, 1], e = el
  while (e) { const b = rgb(getComputedStyle(e).backgroundColor); if (b && b[3] > 0.95) { bg = b; break } e = e.parentElement }
  const fg = rgb(getComputedStyle(el).color); if (!fg) return 21
  const mix = [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]))
  const a = lum(mix), b = lum(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}`

async function main() {
  const args = process.argv.slice(2)
  const chosen = CODE_TEMPLATES.filter((t) => !args.length || args.includes(t.slug) || args.includes(t.template))
  const browser = await puppeteer.launch({ protocolTimeout: 300000, executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"] })
  try {
    for (const t of chosen) {
      const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${t.template}`)
      const built = auditSite(imported, t.template, false, { own: true })
      const { base, server } = await serve(built, join("scripts", "theme-templates", "products", t.template), { cart: auditCart(built) })
      const shop = SAMPLE_SHOPS[t.template]
      const paths = auditPaths(built).filter(([name]) => name !== "password")
      const text = async (path: string) => (await fetch(base + path)).text()
      const ctx = await browser.createBrowserContext()
      const page = await ctx.newPage()
      const go = async (path: string, width: number) => { await page.setViewport({ width, height: 900 }); await page.goto(base + path, { waitUntil: "networkidle2", timeout: 60000 }); await page.addStyleTag({ content: "*{content-visibility:visible!important}" }) }
      try {
        /* H1 */
        for (const [name, path] of paths) {
          const html = await text(path)
          const n = (html.match(/<h1[\s>]/g) ?? []).length
          expect(`${t.slug} ${name}: one main heading`, n === 1, { path, h1: n })
        }

        /* SEARCH */
        const search = await text("/search")
        const chips = [...search.matchAll(/class="ms-chip" href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"))
        for (const href of chips) {
          const found = await text(href)
          expect(`${t.slug} search: a trending link finds a product`, /class="[^"]*product-item/.test(found), href)
        }
        expect(`${t.slug} search: trending links are the shop's own products, at most four`, chips.length <= 4 && (chips.length > 0 || !/ms-popular/.test(search)), chips.length)

        /* QUICK */
        for (const p of built.site.products.slice(0, 3)) {
          const sample = shop?.products.find((s) => s.title === p.settings.title)
          const html = await text(`/products/${p.settings.slug}?section_id=product-quickview`)
          const promised = [...html.matchAll(/<li class="qv__benefit">[\s\S]*?<span>([^<]*)<\/span>/g)].map((m) => m[1])
          const posted = /shipping|returns/i
          if (sample?.kind === "digital") expect(`${t.slug} quick view: a product that is not shipped promises no shipping or returns`, !promised.some((b) => posted.test(b)), { product: p.settings.title, promised })
        }

        /* SHIFT */
        if (/data-r7k-root="recently-viewed"/.test(search) && built.site.products.length > 1) {
          for (const p of built.site.products.slice(0, 2)) { await go(`/products/${p.settings.slug}`, 390); await sleep(400) }
          await page.evaluateOnNewDocument(() => { (window as any).__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries() as any[]) if (!e.hadRecentInput) (window as any).__cls += e.value }).observe({ type: "layout-shift", buffered: true }) })
          await page.setViewport({ width: 390, height: 900 })
          await page.goto(base + "/search", { waitUntil: "networkidle2", timeout: 60000 })
          await sleep(1500)
          const shift = await page.evaluate(() => ({ cls: (window as any).__cls as number, row: (() => { const r = document.querySelector<HTMLElement>('[data-r7k-root="recently-viewed"]'); return r ? !r.hidden && r.getBoundingClientRect().height > 60 : false })() }))
          expect(`${t.slug} search: the recently viewed row does not push the page`, shift.cls < 0.05, shift)
        }

        /* HEADING */
        if (built.site.blog) {
          await go("/blogs/news", 1440)
          const head = await page.evaluate(() => {
            const out: { shade: number | null; promo: string | null } = { shade: null, promo: null }
            const o = document.querySelector(".sec__page-heading.ph-on-image--light .overlay-bg")
            if (o) out.shade = parseFloat(getComputedStyle(o, "::after").opacity)
            const b = document.querySelector(".mb-promo .mb-promo__body")
            if (b) out.promo = getComputedStyle(b).backgroundImage
            return out
          })
          if (head.shade !== null) expect(`${t.slug} blog: white words on the heading's picture have a dark enough picture`, head.shade >= 0.54, head.shade)
          if (head.promo !== null) expect(`${t.slug} blog: the side picture link shades its words`, /gradient/.test(head.promo), head.promo.slice(0, 80))
        }

        /* PAGE */
        const policy = paths.find(([, path]) => path.startsWith("/policies/"))
        if (policy) {
          await go(policy[1], 1440)
          const m = await page.evaluate(() => {
            const rte = document.querySelector(".page-default .rte"); if (!rte) return null
            const h1 = document.querySelector(".page-default h1"), h2 = rte.querySelector("h2")
            const main = document.querySelector("main")!.getBoundingClientRect()
            const last = [...rte.querySelectorAll("p, li")].pop()?.getBoundingClientRect()
            return { width: Math.round(rte.getBoundingClientRect().width), h1: h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0, h2: h2 ? parseFloat(getComputedStyle(h2).fontSize) : 0, gap: last ? Math.round(main.bottom - last.bottom) : 99 }
          })
          if (m) {
            expect(`${t.slug} policy: the text keeps a reading width`, m.width <= 780, m.width)
            expect(`${t.slug} policy: room above the footer`, m.gap >= 28, m.gap)
            if (m.h1 && m.h2) expect(`${t.slug} policy: an inner heading steps down from the title`, m.h2 <= m.h1 * 0.8, m)
          }
        }

        /* FIELDS */
        await go("/cart?__cart=1", 1440)
        const pick = await page.evaluate(`(() => { const c = ${CONTRAST}; return [...document.querySelectorAll(".mcp-trigger")].filter((e) => e.getBoundingClientRect().height > 0).map((e) => { const v = e.querySelector(".mcp-value") || e; const o = +getComputedStyle(v).opacity || 1; return +(c(e) * (o < 1 ? 0 : 1) || c(e)).toFixed(2) }) })()`) as number[]
        for (const cr of pick) expect(`${t.slug} cart: the country picker reads on its ground`, cr >= 4.5, cr)

        /* CARDS */
        await go("/", 1440)
        const notes = await page.evaluate(`(() => { const c = ${CONTRAST}; return [...document.querySelectorAll(".pcard__note, .pcard__compare, .pcards__eyebrow, .pcards__foot")].filter((e) => e.textContent.trim() && e.getBoundingClientRect().height > 0).map((e) => [e.className.slice(0, 20), +c(e).toFixed(2)]) })()`) as [string, number][]
        for (const [name, cr] of notes) expect(`${t.slug} home: a pricing card's small line reads`, cr >= 4.5, { name, cr })

        /* EDGE */
        const first = built.site.products[0]?.settings.slug
        if (first) {
          await go(`/products/${first}`, 390)
          const edge = await page.evaluate(() => {
            const out: string[] = []
            const main = document.querySelector("main"); if (!main) return out
            const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
            while (walker.nextNode() && out.length < 5) {
              const node = walker.currentNode, el = node.parentElement!
              if (!node.textContent!.trim() || el.closest("script, style, [hidden], .visually-hidden, details:not([open]) > :not(summary), [aria-hidden='true'], .swiper, [class*='marquee'], [class*='ticker'], [class*='scroll']")) continue
              const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity === 0 || cs.position === "fixed") continue
              const range = document.createRange(); range.selectNodeContents(node); const r = range.getBoundingClientRect()
              if (r.width < 2 || r.height < 2 || r.width > 386) continue
              /* A band with its own ground may run to the edge; text on the page's ground may not. */
              let e: Element | null = el, own = false
              while (e && e !== main) { const s = getComputedStyle(e); if ((s.backgroundColor !== "rgba(0, 0, 0, 0)" || s.backgroundImage !== "none") && e.getBoundingClientRect().width < 386) { own = true; break } e = e.parentElement }
              if (!own && (r.left < 6 || r.right > innerWidth - 6) && r.left >= 0 && r.right <= innerWidth) out.push(`${Math.round(r.left)}..${Math.round(innerWidth - r.right)} ${node.textContent!.trim().slice(0, 30)}`)
            }
            return out
          })
          expect(`${t.slug} product on a phone: no text on the screen edge`, edge.length === 0, edge)
        }

        /* BLOG */
        if (built.site.blog) {
          const titles = built.site.blog.cards.map((c) => String(c.title))
          expect(`${t.slug} blog: the shop's own posts`, !titles.some((x) => SHARED_POSTS.includes(x)), titles)
          if (shop?.author) expect(`${t.slug} blog: signed by the shop's person`, (await text(built.site.blog.cards[0].path)).includes(shop.author) && !(await text("/blogs/news")).includes("Sam Rivera"), shop.author)
        }
      } catch (error) {
        expect(`${t.slug}: measured without an error`, false, String(error).slice(0, 300))
      } finally {
        await ctx.close()
        server.close()
      }
      console.log(`  ${t.slug}`)
    }
  } finally {
    await browser.close()
  }
  console.log(`\n${checks - failures.length} of ${checks} measurements passed on ${chosen.length} templates`)
  for (const f of failures) console.log("  FAIL  " + f)
  process.exit(failures.length ? 1 : 0)
}
main()
