/**
 * ===========================================================================
 *  THE HEADER'S FIVE MEGA MENUS, MEASURED IN CHROMIUM (round 70)
 * ===========================================================================
 *   node <scratchpad>/r65/m4/run-some.mjs scripts/check-mega-menu-r70.ts
 *     TEMPLATES=newleaf,rail,clothing   templates to draw (default those three)
 *     SHOTS_DIR=<folder>                screenshots at deviceScaleFactor 2
 *     DUMP=1                            print the drawn panels' markup only
 *
 * Each template's header gets the five mega menu blocks (Banner, Product
 * list, Collections, Blog posts, Custom HTML: scripts/theme-templates/
 * mega-fixture.ts) on its imported copy, and the page is drawn by the compat
 * engine's own answer() with the audit shop's products, collections and blog.
 */
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import puppeteer, { type Page } from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { importWithMegaMenus, megaMenu } from "./theme-templates/mega-fixture"
import { answer } from "../lib/storelib-theme/compat/site"

const TEMPLATES = (process.env.TEMPLATES ?? "newleaf,rail,clothing").split(",")
const SHOTS = process.env.SHOTS_DIR ?? ""
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (label: string, ok: boolean, detail?: unknown) => {
  if (!ok) failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}${detail === undefined ? "" : `  (${JSON.stringify(detail).slice(0, 500)})`}`)
}

export async function megaSite(template: string) {
  const imported = await importWithMegaMenus(template)
  const built = auditSite(imported, template, false)
  built.site.menus = { ...built.site.menus, "main-menu": { title: "Main menu", links: megaMenu() } } as typeof built.site.menus
  return built
}

async function dump(template: string) {
  const built = await megaSite(template)
  const out = await answer(built.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })
  const html = String(out.body)
  const i = Math.max(html.indexOf('class="mm '), 0)
  console.log("Lookbook:", html.includes("Lookbook"), "mm-orphan:", (html.match(/data-mm-orphan/g) ?? []).length, "level0:", (html.match(/class="level0/g) ?? []).length)
  const j = html.indexOf("Lookbook"); console.log(html.slice(j - 1500, j + 300))
  console.log(template, out.status, "mm panels:", (html.match(/class="mm mm--/g) ?? []).length, "css:", html.includes("mega-menu.css"))
  console.log(html.slice(i - 400, i + 6000))
}

const DESKTOP = ".navigation.horizontal:not(.mobile)"
type Sample = { t: number; o: Record<string, number> }

/* Every frame: each mega menu panel's opacity (the panel and its parents), from the page's own clock. */
const FILM = () => {
  const w = window as unknown as { __mm: { on: boolean; frames: { t: number; o: Record<string, number> }[]; cls: number } }
  w.__mm = { on: false, frames: [], cls: 0 }
  try { new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__mm.cls += e.value }).observe({ type: "layout-shift", buffered: true }) } catch { /* no layout shift entries */ }
  const tick = () => {
    if (w.__mm.on) {
      const o: Record<string, number> = {}
      for (const li of document.querySelectorAll<HTMLElement>(".navigation.horizontal:not(.mobile) li[data-mm-blocks]")) {
        const sub = li.querySelector<HTMLElement>(":scope > .submenu")
        if (!sub) continue
        const cs = getComputedStyle(sub)
        o[li.dataset.mmBlocks ?? "?"] = cs.visibility === "hidden" ? 0 : parseFloat(cs.opacity)
      }
      w.__mm.frames.push({ t: performance.now(), o })
    }
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

const film = (page: Page, on: boolean) => page.evaluate((v) => { const w = window as unknown as { __mm: { on: boolean; frames: unknown[] } }; w.__mm.on = v; if (v) w.__mm.frames = [] }, on)
const frames = (page: Page) => page.evaluate(() => (window as unknown as { __mm: { frames: Sample[] } }).__mm.frames)
const now = (page: Page) => page.evaluate(() => performance.now())
async function linkBox(page: Page, id: string) {
  return page.evaluate((sel) => { const a = document.querySelector<HTMLElement>(sel); if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }, `${DESKTOP} li[data-mm-blocks="${id}"] > menu-item > a`)
}
/* The pointer comes to rest on a link the way a hand moves it: a few steps, then still. */
async function hover(page: Page, id: string) {
  const b = await linkBox(page, id)
  if (!b) throw new Error(`no link for ${id}`)
  await page.mouse.move(b.x, b.y, { steps: 6 })
  return now(page)
}
const firstAt = (fs: Sample[], id: string, from: number, test: (o: number) => boolean) => fs.find((f) => f.t >= from && test(f.o[id] ?? 0))?.t

async function desktop(page: Page, base: string, template: string, newIn: number) {
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 })
  await page.goto(base + "/", { waitUntil: "networkidle0", timeout: 90000 }).catch(() => {})
  await page.mouse.move(720, 860)
  await sleep(400)
  if (process.env.DEBUG) { console.log(await page.evaluate((D) => [...document.querySelectorAll<HTMLElement>(`${D} .horizontal-list > li`)].map((li) => `${li.dataset.mmBlocks ?? li.className.slice(0, 40)} ${JSON.stringify(li.getBoundingClientRect().toJSON())} ${getComputedStyle(li).display}`), DESKTOP)); await page.screenshot({ path: join(SHOTS || ".", "debug.png") }) }
  /* A link the header has no room for folds into More (snippets/header-menu-fit): its panel is not drawn on a computer, More lists its link. */
  const shown = await page.evaluate((D) => [...document.querySelectorAll<HTMLElement>(`${D} .horizontal-list > li[data-mm-blocks]`)].filter((li) => li.getClientRects().length).map((li) => li.dataset.mmBlocks!), DESKTOP)
  const folded = ["mm-products", "mm-collections", "mm-blog", "mm-banner", "mm-html"].filter((id) => !shown.includes(id))
  if (folded.length) {
    const more = await page.evaluate((D) => [...document.querySelectorAll<HTMLElement>(`${D} .horizontal-list li a`)].filter((a) => a.closest("[class*='more'], [data-more], .header-menu-more")).map((a) => a.textContent?.trim()), DESKTOP)
    console.log(`  ${template}: folded into More at 1440px: ${folded.join(", ")}  (More lists: ${JSON.stringify(more)})`)
  }
  const content = await page.evaluate((D) => {
    const li = (id: string) => document.querySelector(`${D} li[data-mm-blocks="${id}"]`)
    const q = (id: string, s: string) => li(id)?.querySelectorAll(s).length ?? -1
    const text = (id: string, s: string) => [...(li(id)?.querySelectorAll<HTMLElement>(s) ?? [])].map((e) => e.textContent?.trim())
    const html = li("mm-html")?.querySelector(".mm-html")
    return {
      banners: q("mm-banner", ".mm-banner"), bannerLinks: q("mm-banner", ".mm__links .menu-link"), bannerHeads: text("mm-banner", ".mm-banner__heading"),
      products: q("mm-products", ".mm__grid--products .product-item"), productPrices: q("mm-products", ".mm__grid--products .price, .mm__grid--products [class*='price']"), productTitles: text("mm-products", ".mm__grid--products .product-item__name, .mm__grid--products .product__name, .mm__grid--products h3, .mm__grid--products [class*='title'] a").slice(0, 4),
      productLinks: q("mm-products", ".mm__links .menu-link"), viewAll: li("mm-products")?.querySelector<HTMLAnchorElement>(".mm__all")?.getAttribute("href"),
      collections: text("mm-collections", ".mm-tile__title"), counts: text("mm-collections", ".mm-tile__count"),
      posts: text("mm-blog", ".mm-post__title"), postDates: text("mm-blog", ".mm-post__meta"), postsAll: li("mm-blog")?.querySelector<HTMLAnchorElement>(".mm__all")?.getAttribute("href"),
      blogScheme: li("mm-blog")?.querySelector(":scope > .submenu")?.className.match(/color-[\w-]+/)?.[0] ?? null,
      blogBg: getComputedStyle(li("mm-blog")!.querySelector(":scope > .submenu")!).backgroundColor, schemeBg: (() => { const d = document.createElement("div"); d.className = (li("mm-blog")?.querySelector(":scope > .submenu")?.className.match(/color-[\w-]+/)?.[0] ?? "") + " gradient"; document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c })(),
      html: html?.innerHTML ?? null, scripts: html?.querySelectorAll("script, [onerror], [onclick]").length ?? -1, pwned: (window as unknown as { __mmPwned?: number }).__mmPwned ?? null,
      sheet: !!document.querySelector('link[href*="mega-menu"]'),
    }
  }, DESKTOP)
  check(`${template}: Banner draws its two pictures with their headings beside the link's own menu links`, content.banners === 2 && content.bannerLinks === 3 && content.bannerHeads.join("|") === "The spring edit|Best sellers", content)
  check(`${template}: Product list draws the collection's first ${Math.min(4, newIn)} products with Materia's product card, a View all to the collection`, content.products === Math.min(4, newIn) && content.productPrices >= content.products && content.viewAll === "/collections/new-in", { products: content.products, prices: content.productPrices, titles: content.productTitles, viewAll: content.viewAll })
  check(`${template}: Collections draws the three chosen collections with their product counts`, content.collections.join("|") === "Gifts|New in|Best sellers" && content.counts.length === 3, { titles: content.collections, counts: content.counts })
  check(`${template}: Blog posts draws the blog's latest three posts with dates, and links to the blog`, content.posts.length === 3 && content.postDates.length === 3 && content.postsAll === "/blogs/news", { posts: content.posts, dates: content.postDates })
  check(`${template}: Blog posts wears its own colour scheme, the panel painted in its background`, !!content.blogScheme && content.blogBg === content.schemeBg, [content.blogScheme, content.blogBg, content.schemeBg])
  check(`${template}: Custom HTML keeps the markup and loses the script and the onerror`, !!content.html && /<strong>/.test(content.html) && content.scripts === 0 && content.pwned === null && !/script|onerror/i.test(content.html), content.html)

  /* Open on hover, close on leave, every frame watched. */
  const header = () => page.evaluate(() => Math.round((document.querySelector("header") as HTMLElement).getBoundingClientRect().height))
  const h0 = await header()
  await page.evaluate(() => { (window as unknown as { __mm: { cls: number } }).__mm.cls = 0 })
  await film(page, true)
  const t0 = await hover(page, "mm-products")
  await sleep(900)
  const tLeave = await now(page)
  await page.mouse.move(720, 895, { steps: 4 })
  await sleep(900)
  let fs = await frames(page)
  const openStart = firstAt(fs, "mm-products", t0, (o) => o > 0.01)
  const openFull = firstAt(fs, "mm-products", t0, (o) => o >= 0.99)
  const closeStart = firstAt(fs, "mm-products", tLeave, (o) => o < 0.99)
  const closed = firstAt(fs, "mm-products", tLeave, (o) => o === 0)
  const timing = { openStartsMs: openStart && Math.round(openStart - t0), openFullMs: openFull && Math.round(openFull - t0), closeStartsMs: closeStart && Math.round(closeStart - tLeave), closedMs: closed && Math.round(closed - tLeave) }
  console.log(`  ${template} hover timing`, JSON.stringify(timing))
  check(`${template}: a hover opens the panel after the pointer settles (under 300ms) and it is whole within 700ms`, !!openStart && openStart - t0 < 300 && !!openFull && openFull - t0 < 700, timing)
  check(`${template}: leaving closes it after a short grace (over 120ms, gone within 800ms)`, !!closeStart && closeStart - tLeave > 120 && !!closed && closed - tLeave < 800, timing)

  /* Moving from one open panel to the next: never two at once. */
  await film(page, true)
  await hover(page, "mm-products")
  await sleep(700)
  const tSwitch = await hover(page, "mm-collections")
  await sleep(700)
  fs = await frames(page)
  const after = fs.filter((f) => f.t >= tSwitch)
  const both = after.filter((f) => (f.o["mm-products"] ?? 0) > 0.05 && (f.o["mm-collections"] ?? 0) > 0.05).length
  const swapped = firstAt(fs, "mm-collections", tSwitch, (o) => o >= 0.99)
  check(`${template}: moving to the next link swaps the panels with no frame showing both, the new one whole within 300ms`, both === 0 && !!swapped && swapped - tSwitch < 300, { framesWithBoth: both, of: after.length, wholeMs: swapped && Math.round(swapped - tSwitch) })
  await film(page, false)

  /* Pictures in place, nothing moved. */
  const picId = shown.includes("mm-banner") ? "mm-banner" : null
  if (picId) await hover(page, picId)
  await sleep(700)
  const pics = await page.evaluate((D) => [...document.querySelectorAll<HTMLImageElement>(`${D} li[data-mm-blocks="mm-banner"] .mm__img`)].map((i) => ({ w: i.naturalWidth, box: Math.round(i.getBoundingClientRect().height) })), DESKTOP)
  if (picId) check(`${template}: the banner pictures are loaded when the panel is open`, pics.length === 2 && pics.every((p) => p.w > 0 && p.box > 100), pics)
  if (SHOTS) for (const id of shown) {
    await hover(page, id)
    await sleep(700)
    const bottom = await page.evaluate((sel) => Math.ceil((document.querySelector(sel) as HTMLElement).getBoundingClientRect().bottom), `${DESKTOP} li[data-mm-blocks="${id}"] > .submenu`)
    await page.screenshot({ path: join(SHOTS, `${template}-1440-${id.replace("mm-", "")}.webp`), type: "webp", quality: 78, clip: { x: 0, y: 0, width: 1440, height: Math.min(900, bottom + 24) } })
  }
  await page.mouse.move(720, 895, { steps: 4 })
  await sleep(700)
  const cls = await page.evaluate(() => (window as unknown as { __mm: { cls: number } }).__mm.cls)
  check(`${template}: no layout shift while the panels open, switch and close, and the header keeps its height`, cls === 0 && (await header()) === h0, { cls, header: [h0, await header()] })

  /* Keyboard: Tab to Shop opens it, Tab goes into it, Escape closes it and gives Shop the focus back. */
  /* Sequential focus starts at the top of the page. */
  await page.evaluate(() => { window.scrollTo(0, 0); const s = document.createElement("span"); s.tabIndex = -1; document.body.prepend(s); s.focus(); s.remove() })
  let reached = false
  const trail: string[] = []
  for (let i = 0; i < 120 && !reached; i++) {
    await page.keyboard.press("Tab")
    reached = await page.evaluate((sel) => document.activeElement === document.querySelector(sel), `${DESKTOP} li[data-mm-blocks="mm-products"] > menu-item > a`)
    trail.push(await page.evaluate(() => { const a = document.activeElement as HTMLElement; return `${a?.tagName}.${(a?.className || "").toString().slice(0, 30)}:${a?.textContent?.trim().slice(0, 15)}` }))
  }
  if (!reached) console.log("  tab trail", trail.slice(0, 30).join(" | "))
  await sleep(500)
  const kOpen = await page.evaluate((sel) => { const li = document.querySelector(sel)!; return { visible: li.classList.contains("visible"), expanded: li.querySelector(":scope > menu-item > a")?.getAttribute("aria-expanded") } }, `${DESKTOP} li[data-mm-blocks="mm-products"]`)
  await page.keyboard.press("Tab")
  await sleep(100)
  const kInside = await page.evaluate((sel) => { const sub = document.querySelector(sel)!; const a = document.activeElement as HTMLElement; return { inside: sub.contains(a), what: a?.textContent?.trim().slice(0, 30) } }, `${DESKTOP} li[data-mm-blocks="mm-products"] > .submenu`)
  await page.keyboard.press("Escape")
  await sleep(500)
  const kClosed = await page.evaluate((sel) => { const li = document.querySelector(sel)!; return { visible: li.classList.contains("visible"), focusOnLink: document.activeElement === li.querySelector(":scope > menu-item > a"), opacity: getComputedStyle(li.querySelector(":scope > .submenu")!).opacity } }, `${DESKTOP} li[data-mm-blocks="mm-products"]`)
  check(`${template}: keyboard: Tab to the link opens its panel (aria-expanded true), Tab moves into it, Escape closes it with the focus back on the link`, reached && kOpen.visible && kOpen.expanded === "true" && kInside.inside && !kClosed.visible && kClosed.focusOnLink && kClosed.opacity === "0", { reached, kOpen, kInside, kClosed })
  /* Escape also closes a panel the pointer opened. */
  await hover(page, "mm-blog")
  await sleep(600)
  await page.keyboard.press("Escape")
  await sleep(600)
  const escHover = await page.evaluate((sel) => document.querySelector(sel)!.classList.contains("visible"), `${DESKTOP} li[data-mm-blocks="mm-blog"]`)
  check(`${template}: Escape closes a panel the pointer opened`, !escHover)
  await page.mouse.move(720, 895)
}

async function phone(page: Page, base: string, template: string) {
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  await page.goto(base + "/", { waitUntil: "networkidle0", timeout: 90000 }).catch(() => {})
  await sleep(400)
  const toggle = await page.evaluateHandle(() => [...document.querySelectorAll<HTMLElement>('.nav-toggle, [data-action="toggle-nav"]')].find((t) => t.getClientRects().length && t.getBoundingClientRect().width > 0))
  await (toggle as unknown as { tap: () => Promise<void> }).tap()
  await sleep(500)
  const levels: Record<string, unknown> = {}
  for (const id of ["mm-products", "mm-banner", "mm-blog", "mm-collections"]) {
    const sel = `.navigation.mobile li[data-mm-blocks="${id}"]`
    await page.evaluate((s) => { const t = document.querySelector<HTMLElement>(`${s} > menu-item > open-children-toggle`); t?.click() }, sel)
    await sleep(500)
    levels[id] = await page.evaluate((s) => {
      const li = document.querySelector(s)!
      const sub = li.querySelector<HTMLElement>(":scope > .submenu")!
      const r = sub.getBoundingClientRect()
      const grid = sub.querySelector<HTMLElement>(".mm__grid")
      const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : 0
      const items = grid ? [...grid.children].map((c) => Math.round(c.getBoundingClientRect().width)) : []
      return { inView: Math.round(r.left) === 0 && Math.round(r.width) === innerWidth, links: sub.querySelectorAll(".mm__links .menu-link").length, cols, items, overflow: sub.scrollWidth - sub.clientWidth, schemeOff: !/\bcolor-/.test(sub.className), bg: getComputedStyle(sub).backgroundColor }
    }, sel)
    if (SHOTS && (id === "mm-products" || id === "mm-banner")) await page.screenshot({ path: join(SHOTS, `${template}-390-drawer-${id.replace("mm-", "")}.webp`), type: "webp", quality: 78 })
    await page.evaluate((s) => document.querySelector<HTMLElement>(`${s} > .submenu back-menu`)?.click(), sel)
    await sleep(450)
  }
  const L = levels as Record<string, { inView: boolean; links: number; cols: number; items: number[]; overflow: number; schemeOff: boolean }>
  check(`${template} phone: Shop's level shows its menu links, then the products two to a row`, L["mm-products"].inView && L["mm-products"].links === 3 && L["mm-products"].cols === 2, L["mm-products"])
  check(`${template} phone: Lookbook's banners stack one under the other at the drawer's width`, L["mm-banner"].inView && L["mm-banner"].cols === 1 && L["mm-banner"].items.every((w) => w >= 300), L["mm-banner"])
  check(`${template} phone: Blog posts are rows, and the drawer keeps its own colours (no scheme class)`, L["mm-blog"].inView && L["mm-blog"].cols === 1 && L["mm-blog"].schemeOff, L["mm-blog"])
  check(`${template} phone: no level scrolls sideways`, Object.values(L).every((l) => l.overflow <= 0), Object.fromEntries(Object.entries(L).map(([k, l]) => [k, l.overflow])))
}

async function canvas(page: Page, base: string, template: string) {
  /* The builder's canvas (the page drawn in design mode): selecting a mega menu block opens its panel on a computer and holds it open; deselecting closes it. */
  await page.setViewport({ width: 1440, height: 900 })
  await page.goto(base + "/", { waitUntil: "networkidle0", timeout: 90000 }).catch(() => {})
  await sleep(300)
  const shown = await page.evaluate((D) => [...document.querySelectorAll<HTMLElement>(`${D} .horizontal-list > li[data-mm-blocks]`)].filter((li) => li.getClientRects().length).map((li) => li.dataset.mmBlocks!), DESKTOP)
  const id = shown.includes("mm-blog") ? "mm-blog" : shown[0]
  const r = await page.evaluate((D, id) => {
    const li = document.querySelector<HTMLElement>(`${D} li[data-mm-blocks="${id}"]`)!
    const design = !!(window as unknown as { Shopify?: { designMode?: boolean } }).Shopify?.designMode || document.documentElement.classList.contains("shopify-design-mode")
    li.dispatchEvent(new CustomEvent("shopify:block:select", { bubbles: true, detail: { blockId: id } }))
    return new Promise<{ design: boolean; open: boolean; held: boolean; closed: boolean }>((res) => setTimeout(() => {
      const open = li.classList.contains("visible")
      setTimeout(() => {
        const held = li.classList.contains("visible")
        li.dispatchEvent(new CustomEvent("shopify:block:deselect", { bubbles: true, detail: { blockId: id } }))
        setTimeout(() => res({ design, open, held, closed: !li.classList.contains("visible") }), 500)
      }, 1200)
    }, 500))
  }, DESKTOP, id)
  check(`${template} canvas: selecting the ${id} block opens its panel and holds it while selected; deselecting closes it`, r.design && r.open && r.held && r.closed, r)
}

void (async () => {
  if (process.env.DUMP) { for (const t of TEMPLATES) await dump(t); return }
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
  try {
    for (const t of TEMPLATES) {
      const built = await megaSite(t)
      const { base, server } = await serve(built, join("scripts", "theme-templates", "products", t))
      try {
        console.log(`\n${t}`)
        const page = await browser.newPage()
        await page.evaluateOnNewDocument("window.__name = (f) => f")
        await page.evaluateOnNewDocument(FILM)
        await desktop(page, base, t, (built.site.collections as { handle: string; products: unknown[] }[]).find((c) => c.handle === "new-in")?.products.length ?? 0)
        await page.close()
        const p2 = await browser.newPage()
        await p2.evaluateOnNewDocument("window.__name = (f) => f")
        await phone(p2, base, t)
        await p2.close()
      } finally {
        server.close()
      }
      /* The same site in design mode, as the builder's canvas draws it. */
      const design = await serve({ ...built, site: { ...built.site, designMode: true } }, join("scripts", "theme-templates", "products", t))
      try {
        const p3 = await browser.newPage()
        await p3.evaluateOnNewDocument("window.__name = (f) => f")
        await canvas(p3, design.base, t)
        await p3.close()
      } finally {
        design.server.close()
      }
    }
  } finally {
    await browser.close()
  }
  console.log(failed ? `\n${failed} failed` : "\nall passed")
  process.exit(failed ? 1 : 0)
})()
