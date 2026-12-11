/**
 * ===========================================================================
 *  ROUND 90: A LIVE WEBSITE'S SHOP, USED AS A VISITOR USES IT
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-live-shop-r90.mjs
 *     T=merch   the Materia template (merch by default)
 *     W=390     the window width
 *
 * The template drawn as the live route draws it, with a real cart behind
 * /cart/add and the theme's own /localization form, driven by hand:
 *
 *   language   Francais chosen in the footer of a filtered collection goes
 *              to that collection in French, its filters kept
 *   page 2     two sizes ticked, the link to page 2 keeps both, and page 2
 *              counts what page 1 counted
 *
 * tests/live-sites-r90.test.ts pins the same through the engine.
 */
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { answer } from "../lib/storelib-theme/compat/site.ts"
import { formFields } from "../lib/storelib-theme/compat/form-fields.ts"
import { cartHintCookie, withPersonalFill } from "../lib/storelib-theme/compat/personal-fill.ts"
import { asLiveDocument } from "./theme-templates/live-pipeline.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const T = process.env.T ?? "merch"
const W = Number(process.env.W ?? 390)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const imported = await importTemplate(`materia/${T}`)
const built = auditSite(imported, T, false, { own: false })
built.site.extraHead = liveNavigationMarkup()
built.site.extraBodyEnd = liveNavigationEnd()
let cart = []
const posts = []
const route = (url, req, res) => {
  if (url.pathname === "/api/public/site-release") { res.writeHead(200, { "Content-Type": "application/json" }); res.end("{}"); return true }
  if (req.method !== "POST") return false
  const chunks = []
  req.on("data", (c) => chunks.push(c))
  req.on("end", async () => {
    try {
      const raw = Buffer.concat(chunks)
      const type = String(req.headers["content-type"] ?? "")
      let body = null
      if (type.includes("json")) body = JSON.parse(raw.toString("utf8") || "{}")
      else if (type.includes("form")) body = formFields([...(await new Request("http://x/", { method: "POST", headers: { "content-type": type }, body: raw }).formData()).entries()])
      const ajax = req.headers["x-requested-with"] === "XMLHttpRequest" || type.includes("json") || String(req.headers.accept ?? "").includes("application/json")
      const ref = req.headers.referer ? new URL(req.headers.referer) : null
      const out = await answer(built.site, { method: "POST", path: url.pathname, query: url.searchParams, body, cart, ajax, referer: ref ? ref.pathname + ref.search : undefined })
      if (out.cart) cart = out.cart
      posts.push({ path: url.pathname, status: out.status, body: JSON.stringify(body).slice(0, 200), to: out.headers?.Location ?? null })
      res.writeHead(out.status, { ...(out.headers ?? {}), "Content-Type": out.type, "Set-Cookie": ["__cart=1; Path=/", cartHintCookie(cart.reduce((n, l) => n + (Number(l.q) || 0), 0), false), ...(out.cookies ?? [])] })
      res.end(out.body)
    } catch (e) { res.writeHead(500); res.end(String(e)) }
  })
  return true
}
const post = (html, out) => asLiveDocument(withPersonalFill(html, out.personal ?? { sections: [], layout: false }))
const { base, server, missing } = await serve(built, join("scripts", "theme-templates", "products", T), { post, route, cart: () => cart })
const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const page = await browser.newPage()
const phone = W < 600
await page.setViewport(phone ? { width: W, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { width: W, height: 900 })
await page.evaluateOnNewDocument("window.__name = function (f) { return f }")
const errors = []
page.on("pageerror", (e) => errors.push(`page error: ${String(e.message ?? e).slice(0, 200)}`))
page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text().slice(0, 200)}`) })
page.on("response", (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url().slice(0, 140)}`) })
let failed = 0
const check = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? "  ok  " : "  FAIL"}  ${name}${ok ? "" : `  ${JSON.stringify(detail)}`}`) }
try {
  /* language */
  await page.goto(`${base}/collections/all?filter.v.option.size=M`, { waitUntil: "load" }); await sleep(2000)
  const opener = await page.evaluateHandle(() => [...document.querySelectorAll("button.button-localization")].filter((b) => b.getBoundingClientRect().left >= 0 && b.getBoundingClientRect().width > 0 && /English/.test(b.textContent)).pop())
  await opener.asElement().evaluate((e) => e.scrollIntoView({ block: "center" })); await sleep(300)
  await opener.asElement().click(); await sleep(700)
  const fr = await page.evaluateHandle(() => [...document.querySelectorAll("[data-value]")].find((e) => e.dataset.value === "fr" && e.getBoundingClientRect().left >= 0 && e.getBoundingClientRect().height > 0))
  await Promise.all([page.waitForNavigation({ timeout: 8000 }).catch(() => null), fr.asElement().click()]); await sleep(800)
  const sent = posts.find((p) => p.path === "/localization")
  check("Francais on a filtered collection goes to it in French", sent?.to === "/fr/collections/all?filter.v.option.size=M", sent)

  /* page 2 */
  const count = () => page.evaluate(() => (document.body.innerText.match(/(\d+) products?/i) || [])[1] ?? null)
  built.site.products = Array.from({ length: 60 }, (_, i) => {
    const p = JSON.parse(JSON.stringify(built.site.products[i % built.site.products.length]))
    const size = ["S", "M", "L"][i % 3]
    p.id = `00000000-0000-4000-8000-${String(900000 + i).padStart(12, "0")}`
    Object.assign(p.settings, { title: `Tee ${i}`, slug: `tee-${i}`, url: `/products/tee-${i}`, options: [{ name: "Size", values: [size] }] })
    p.settings.variants = [{ id: `00000000-0000-4000-8000-${String(950000 + i).padStart(12, "0")}`, name: size, options: [size], price: "$20.00", compare_price: "", available: true, image: "" }]
    return p
  })
  await page.goto(`${base}/collections/all?filter.v.option.size=S&filter.v.option.size=M`, { waitUntil: "load" }); await sleep(2000)
  const one = await count()
  const next = await page.evaluateHandle(() => [...document.querySelectorAll("a[href*='page=2']")].find((a) => a.getBoundingClientRect().height > 0))
  await next.asElement().evaluate((e) => e.scrollIntoView({ block: "center" })); await sleep(300)
  await Promise.all([page.waitForNavigation({ timeout: 8000 }).catch(() => null), next.asElement().click()]); await sleep(1500)
  const url = new URL(page.url())
  check("page 2 keeps both sizes", url.searchParams.getAll("filter.v.option.size").sort().join(",") === "M,S" && url.searchParams.get("page") === "2", url.search)
  check("  and counts what page 1 counted", one === "40" && (await count()) === one, { one, two: await count() })
} catch (e) { failed++; console.log("STEP ERROR", e) }
check("no page error", !errors.some((e) => /page error/.test(e)), errors.slice(0, 5))
await browser.close(); server.close()
process.exit(failed ? 1 : 0)
