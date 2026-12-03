/* Round 81: the sticky bar's Add to cart against the page's own, per template and width (TEMPLATES=, WIDTHS=, JOBS=, OUT=). Exits 1 when a bar's button looks different. Run from the repository root: npx tsx scripts/check-sticky-atc-r81.mjs */
import puppeteer from "puppeteer-core"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
const W = process.cwd()
const { importTemplate, serve } = await import(join(W, "scripts/theme-templates/site.ts"))
const { auditSite } = await import(join(W, "scripts/theme-templates/fixtures.ts"))
const { CODE_TEMPLATES } = await import(join(W, "lib/themes/marketplace-shared.ts"))
const { readierFirstLoad } = await import(join(W, "lib/storelib-theme/compat/first-load.ts"))
const { withSizedMedia } = await import(join(W, "lib/storelib-theme/compat/sized-media.ts"))
const { withLcpHint } = await import(join(W, "lib/storelib-theme/compat/lcp-hint.ts"))
const { calmerScripts } = await import(join(W, "lib/storelib-theme/compat/script-order.ts"))
const asLive = (html) => calmerScripts(withLcpHint(withSizedMedia(readierFirstLoad(html).html).html).html).html
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const WIDTHS = (process.env.WIDTHS ?? "390,1280").split(",").map(Number)
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const TEMPLATES = slugs.map((s) => CODE_TEMPLATES.find((t) => t.slug === s)).filter((t) => t && (!asked.length || asked.includes(t.slug) || asked.includes(t.template)))

function look() {
  const P = ["color", "backgroundColor", "backgroundImage", "borderTopWidth", "borderTopStyle", "borderTopColor", "borderTopLeftRadius", "boxShadow", "fontFamily", "fontWeight", "textTransform", "outlineStyle", "outlineColor", "textShadow"]
  const of = (b) => { if (!b) return null; const s = getComputedStyle(b); return Object.fromEntries(P.map((p) => [p, s[p]])) }
  const page = document.querySelector('main#MainContent .product-detail__buy-buttons button[name="add"]') ?? document.querySelector('main#MainContent button[name="add"]')
  const bar = document.querySelector('sticky-add-cart :is(button[name="add"], .product-form__submit)')
  return { page: of(page), sticky: of(bar), stickyInBody: !!bar && bar.closest("sticky-add-cart")?.parentElement === document.body }
}

const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const out = {}
try {
  const queue = [...TEMPLATES]
  await Promise.all(Array.from({ length: Number(process.env.JOBS ?? 3) }, async () => {
    while (queue.length) {
      const t = queue.shift()
      try {
        const built = auditSite(await importTemplate(`materia/${t.template}`), t.template, false, { own: true })
        const product = built.site.products[0]
        const { base, server } = await serve(built, join("scripts", "theme-templates", "products", t.template), { post: asLive })
        try {
          for (const width of WIDTHS) {
            const page = await browser.newPage()
            await page.setViewport(width < 600 ? { width, height: 844, isMobile: true, hasTouch: true } : { width, height: 800 })
            await page.evaluateOnNewDocument("window.__name = function (f) { return f }")
            await page.goto(`${base}/products/${product.settings.slug}`, { waitUntil: "load", timeout: 60000 })
            await sleep(800)
            await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 50)) } })
            await sleep(600)
            out[`${t.slug} ${width}`] = await page.evaluate(look)
            await page.close()
          }
        } finally { server.close() }
        console.log("done", t.slug)
      } catch (e) { out[t.slug] = { error: String(e).slice(0, 300) }; console.log("FAIL", t.slug, String(e).slice(0, 200)) }
    }
  }))
} finally { await browser.close() }
writeFileSync(process.env.OUT ?? "sticky.json", JSON.stringify(out, null, 1))
let differs = 0
for (const [k, v] of Object.entries(out)) {
  if (!v.page || !v.sticky) { console.log(k, "missing", !!v.page, !!v.sticky); continue }
  const diff = Object.keys(v.page).filter((p) => v.page[p] !== v.sticky[p])
  if (diff.length) differs++
  console.log(k.padEnd(28), v.stickyInBody ? "bar in body" : "bar in place", diff.length ? "DIFFERS: " + diff.join(",") : "same")
}
process.exit(differs ? 1 : 0)
