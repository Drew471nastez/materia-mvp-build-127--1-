import puppeteer from "puppeteer-core"
import { join } from "node:path"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { liveNavigationEnd, liveNavigationMarkup } from "../lib/website-builder/live-navigation.ts"
/*
  Round 82: Back to a page the browser did not keep whole loads it again, and
  the browser puts it back at its scroll. On a phone the sticky header read
  that jump as the shopper scrolling down and slid away (13 of 37 templates
  in scripts/check-live-navigation-sweep-r82.mjs, every one a Forward the
  back/forward cache missed). Here the cache is off, so every Back loads
  again: the header must be on screen after it, and still hide once the
  shopper scrolls down.

    npx tsx scripts/check-header-back-r82.mjs        T=clothing,merch,posters
*/
let bad = 0
for (const T of (process.env.T ?? "clothing,merch,posters").split(",")) {
  const built = auditSite(await importTemplate(`materia/${T}`), T, false, { own: true })
  built.site.extraHead = liveNavigationMarkup(); built.site.extraBodyEnd = liveNavigationEnd()
  const { base, server } = await serve(built, join("scripts", "theme-templates", "products", T), {})
  const browser = await puppeteer.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--disable-features=BackForwardCache"] })
  const p = await browser.newPage()
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
  await p.evaluateOnNewDocument("window.__name = function (f) { return f }")
  const prod = built.site.products[0].settings.slug
  await p.goto(base + "/products/" + prod, { waitUntil: "load" })
  await new Promise((r) => setTimeout(r, 1500))
  /* The shopper scrolls down a little, then back up a bit (the bar shows), and follows a link. */
  await p.evaluate(() => window.scrollTo(0, 900)); await new Promise((r) => setTimeout(r, 500))
  await p.evaluate(() => window.scrollTo(0, 700)); await new Promise((r) => setTimeout(r, 800))
  const left = await p.evaluate(() => ({ y: scrollY, hidden: document.documentElement.hasAttribute("data-header-hidden") }))
  await p.goto(base + "/collections/all", { waitUntil: "load" })
  await new Promise((r) => setTimeout(r, 1000))
  await p.goBack({ waitUntil: "load" })
  await new Promise((r) => setTimeout(r, 2500))
  const back = await p.evaluate(() => { const h = document.querySelector("header.header[data-sticky]"); const r = h && h.getBoundingClientRect(); return { y: Math.round(scrollY), nav: performance.getEntriesByType("navigation")[0].type, hidden: document.documentElement.hasAttribute("data-header-hidden"), headerTop: r ? Math.round(r.top) : null, headerBottom: r ? Math.round(r.bottom) : null, mode: h && h.dataset.sticky } })
  /* Then the shopper scrolls down with the wheel: the bar hides as it always did. */
  await p.mouse.move(200, 400); await p.mouse.wheel({ deltaY: 300 }); await new Promise((r) => setTimeout(r, 300)); await p.mouse.wheel({ deltaY: 300 }); await new Promise((r) => setTimeout(r, 1200))
  back.afterWheel = await p.evaluate(() => ({ y: Math.round(scrollY), hidden: document.documentElement.hasAttribute("data-header-hidden") }))
  console.log(T, "left at", JSON.stringify(left), "| after Back:", JSON.stringify(back), back.hidden ? "HEADER HIDDEN" : "header shown", back.afterWheel.hidden ? "| hides on the shopper's scroll" : "| DID NOT HIDE on the shopper's scroll")
  if (back.hidden || !back.afterWheel.hidden) bad++
  await browser.close(); server.close()
}
if (bad) process.exit(1)
