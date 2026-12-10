/**
 * ===========================================================================
 *  ROUND 86: THE BUILDER'S CANVAS AND THE LIVE SITE, SECTION BY SECTION
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-editor-live-parity-r86.mjs
 *     TEMPLATES=merch,clothing   only these (slugs; merch,clothing,storelib-default by default)
 *     WIDTHS=1280,390            the window widths
 *     PATHS=/,product,/collections/all
 *     EDIT=<module>              a module whose default export changes the site's settings or sections first
 *
 * A creator changes a setting in the builder and sees it on its canvas; a
 * visitor sees the live site. The canvas draws the page in the browser with
 * the page's sections as the builder holds them (designMode, the theme told
 * it is on the website: components/website-builder/compat/compat-canvas.tsx);
 * the live site answers through the compat engine and then the live route's
 * own steps (the personal fill, sized media, shared head, shared theme
 * blocks...). The same site is drawn both ways here and each section is
 * measured in Chromium: its height, and for its first visible elements
 * their colour, background, font, size, weight, padding and whether they
 * show. A section that measures otherwise live than on the canvas is
 * something the creator set and the visitor does not get.
 */
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { CODE_THEME_PACKAGE, CODE_TEMPLATES } from "../lib/themes/marketplace-shared.ts"
import { drawPage } from "../lib/storelib-theme/compat/page.ts"
import { answer } from "../lib/storelib-theme/compat/site.ts"
import { canvasPages } from "../lib/storelib-theme/compat/canvas-cart.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withAheadPicturesAtLoad } from "../lib/storelib-theme/compat/ahead-pictures.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withEagerFirstCards } from "../lib/storelib-theme/compat/first-cards.ts"
import { withLcpHint } from "../lib/storelib-theme/compat/lcp-hint.ts"
import { calmerScripts, runsThirdPartyScripts } from "../lib/storelib-theme/compat/script-order.ts"
import { withDesktopPrerender } from "../lib/storelib-theme/compat/prerender.ts"
import { withTouchPrefetch } from "../lib/storelib-theme/compat/touch-prefetch.ts"
import { withSharedHead } from "../lib/storelib-theme/compat/shared-head.ts"
import { withSharedThemeBlocks } from "../lib/storelib-theme/compat/theme-blocks.ts"
import { withPersonalFill } from "../lib/storelib-theme/compat/personal-fill.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const WIDTHS = (process.env.WIDTHS ?? "1280,390").split(",").map(Number).filter(Boolean)
const asked = (process.env.TEMPLATES ?? "merch,clothing,storelib-default").split(",").filter(Boolean)
const TEMPLATES = CODE_TEMPLATES.filter((t) => asked.includes(t.slug) || asked.includes(t.template))
const PATHS = (process.env.PATHS ?? "/,product,/collections/all").split(",")
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function asLive(html, out, url) {
  const own = /^\/(?:cart|checkout|account|password)(?:[/?#.]|$)/.test(url.pathname)
  let h = own ? html : withPersonalFill(html, out.personal ?? { sections: [], layout: false })
  h = readierFirstLoad(h).html
  h = withAheadPicturesAtLoad(h).html
  h = withSizedMedia(h).html
  h = withEagerFirstCards(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const mine = !runsThirdPartyScripts(h)
  if (mine) h = withDesktopPrerender(h)
  h = withTouchPrefetch(h, { prerender: mine })
  h = withSharedHead(h).html
  return withSharedThemeBlocks(h).html
}

/* Every section's measure, after the page settled and was scrolled through. */
const MEASURE = () => {
  const out = {}
  const props = ["color", "backgroundColor", "fontFamily", "fontSize", "fontWeight", "paddingTop", "paddingBottom", "textAlign", "borderRadius"]
  for (const s of document.querySelectorAll("[id^=shopify-section-]")) {
    const id = s.id.replace("shopify-section-", "")
    const r = s.getBoundingClientRect()
    const els = [s, ...s.querySelectorAll("h1,h2,h3,h4,p,a,button,span,img,li,div")].filter((n) => { const b = n.getBoundingClientRect(); return b.width > 0 && b.height > 0 }).slice(0, 40)
    out[id] = {
      h: Math.round(r.height),
      shown: getComputedStyle(s).display !== "none" && r.height > 0,
      els: els.map((n) => { const c = getComputedStyle(n); return `${n.tagName.toLowerCase()}.${String(n.className || "").toString().split(/\s+/)[0]}|${props.map((p) => c[p]).join("|")}|${Math.round(n.getBoundingClientRect().width)}` }),
      text: (s.innerText || "").replace(/\s+/g, " ").trim().slice(0, 200),
    }
  }
  return out
}

const editFn = process.env.EDIT ? (await import(join(process.cwd(), process.env.EDIT))).default : null
const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const report = []
try {
  for (const t of TEMPLATES) {
    const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${t.template}`)
    const built = auditSite(imported, t.template, false, { own: true })
    if (editFn) editFn(built)
    const site = built.site
    /* The canvas: the builder's own drawing of the page's sections (compat-canvas.tsx pageFor and draw), through the same router for the page object, with designMode on and the theme told it is on the website. */
    const canvasSite = { ...site, designMode: true, themeDesignMode: false }
    const { base, server } = await serve(built, join("scripts", "theme-templates", "products", t.template), {
      route: (url, req, res) => {
        if (!url.searchParams.has("__canvas")) return false
        ;(async () => {
          const q = new URLSearchParams(url.searchParams)
          q.delete("__canvas")
          const key = url.pathname === "/" ? "home" : url.pathname.startsWith("/products/") ? "product" : url.pathname.startsWith("/collections/") ? "collection" : url.pathname.replace(/^\/pages\//, "")
          const sections = site.pages[key] ?? []
          const pages = canvasPages(site.theme, key, sections)
          const drawn = await answer({ ...canvasSite, pages: { ...site.pages, ...pages } }, { method: "GET", path: url.pathname, query: q, body: null, cart: [] })
          void drawPage
          res.writeHead(drawn.status, { "Content-Type": drawn.type })
          res.end(drawn.body)
        })().catch((e) => { res.writeHead(500); res.end(String(e)) })
        return true
      },
      post: (h, out, url) => asLive(h, out, url),
    })
    const tab = await browser.newPage()
    try {
      for (const w of WIDTHS) {
        await tab.setViewport({ width: w, height: 900 })
        for (const p of PATHS) {
          const path = p === "product" ? String(site.products[0]?.settings.url ?? "/products/x") : p
          const read = async (url) => {
            await tab.goto(url, { waitUntil: "load", timeout: 60000 })
            await sleep(600)
            await tab.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)) } scrollTo(0, 0) })
            await sleep(800)
            return tab.evaluate(MEASURE)
          }
          const live = await read(`${base}${path}`)
          const canvas = await read(`${base}${path}${path.includes("?") ? "&" : "?"}__canvas=1`)
          for (const id of new Set([...Object.keys(live), ...Object.keys(canvas)])) {
            const a = canvas[id], b = live[id]
            if (!a || !b) { report.push({ t: t.slug, w, path, id, what: !a ? "only live" : "only on canvas", canvas: a?.text?.slice(0, 80), live: b?.text?.slice(0, 80) }); continue }
            if (a.shown !== b.shown) report.push({ t: t.slug, w, path, id, what: "shown", canvas: a.shown, live: b.shown })
            if (Math.abs(a.h - b.h) > 8) report.push({ t: t.slug, w, path, id, what: "height", canvas: a.h, live: b.h })
            if (a.text !== b.text) report.push({ t: t.slug, w, path, id, what: "text", canvas: a.text.slice(0, 120), live: b.text.slice(0, 120) })
            const n = Math.min(a.els.length, b.els.length)
            let diffs = 0
            const first = []
            for (let i = 0; i < n; i++) if (a.els[i] !== b.els[i]) { diffs++; if (first.length < 2) first.push(`${a.els[i]}  !=  ${b.els[i]}`) }
            if (diffs || a.els.length !== b.els.length) report.push({ t: t.slug, w, path, id, what: `style (${diffs} of ${n}, ${a.els.length} vs ${b.els.length} elements)`, canvas: first[0] ?? "", live: first[1] ?? "" })
          }
        }
      }
    } finally {
      await tab.close()
      server.close()
    }
    console.error(`${t.slug} done`)
  }
} finally {
  await browser.close()
}
for (const r of report) console.log(JSON.stringify(r))
console.log(`${report.length} differences`)
