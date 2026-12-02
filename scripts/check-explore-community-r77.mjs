/**
 * ===========================================================================
 *  EXPLORE AND A COMMUNITY'S PUBLIC PAGE, MEASURED IN A REAL BROWSER (round 77)
 * ===========================================================================
 * The owner: Explore and the community pages fast, smooth and clean, nothing
 * reloading, nothing jumping. This opens them in headless Chromium as a
 * stranger and reports numbers, not opinions:
 *
 * WEIGHT   the HTML as sent (raw and brotli), the RSC payload inside it, and
 *          how much of that payload is product descriptions the cards never
 *          draw (they are only searched in the browser).
 * PICTURES which covers are fetched eagerly or preloaded, and whether any of
 *          those sit below the first screen (a preload for a picture nobody
 *          can see yet shares the line with the one they can).
 * MOTION   layout shift (CLS) over the load and a scroll, LCP, any React
 *          hydration error in the console (a mismatch redraws the tree, which
 *          is a flicker), and whether a skeleton was ever painted.
 * MOVES    a category pill and a product card pressed: a full document load
 *          instead of a client side move is counted as a reload.
 * CDN      each public answer asked twice: what x-vercel-cache says the
 *          second time, and the Cache-Control it carries.
 *
 *   BASE=https://storelib.com node scripts/check-explore-community-r77.mjs [--json FILE]
 *
 * BASE defaults to storelib.com, so the first run measures what is live. A
 * local `next start` works too (BASE=http://127.0.0.1:3000), without the CDN
 * part, which only Vercel answers.
 */
import { createRequire } from "node:module"
import { writeFileSync } from "node:fs"
import { brotliCompressSync } from "node:zlib"

const require = createRequire(import.meta.url)
const { chromium } = require("playwright")

const BASE = (process.env.BASE || "https://storelib.com").replace(/\/+$/, "")
const jsonAt = process.argv.indexOf("--json")
const JSON_OUT = jsonAt > 0 ? process.argv[jsonAt + 1] : null
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }
/* A phone on a middling 4G line with a 4x slower CPU (Lighthouse's own mobile numbers), where a flash lasts long enough to see. */
const SLOW = { latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8, cpu: 4 }
/* ONLY=explore,category,exploreCommunities,community limits the browser part to those pages. */
const on = (name) => !process.env.ONLY || process.env.ONLY.split(",").includes(name)
const DEVICES = (process.env.DEVICES || "phone,desktop,phone4g").split(",")

const out = { base: BASE, at: new Date().toISOString(), pages: {}, cdn: {} }

async function fetchHead(path) {
  const res = await fetch(BASE + path, { headers: { "accept-encoding": "identity" }, redirect: "manual" })
  const body = await res.text()
  return { status: res.status, cache: res.headers.get("x-vercel-cache"), cacheControl: res.headers.get("cache-control"), body }
}

/** The RSC payload a page carries inline, and the part of it that is product descriptions. */
function weigh(html) {
  const flight = [...html.matchAll(/<script>self\.__next_f\.push\((.*?)\)<\/script>/gs)]
    .map((m) => {
      try {
        const a = JSON.parse(m[1])
        return typeof a[1] === "string" ? a[1] : ""
      } catch {
        return ""
      }
    })
    .join("")
  /* Text rows (id:T<hex length>,<text>) hold long strings; a description that is one is referenced as "$<id>". */
  const textRows = new Map()
  for (const m of flight.matchAll(/([0-9a-f]+):T([0-9a-f]+),/g)) {
    const len = parseInt(m[2], 16)
    textRows.set(m[1], Buffer.from(flight.slice(m.index + m[0].length)).subarray(0, len).length)
  }
  let descriptionBytes = 0
  let descriptionsWithMarkup = 0
  for (const m of flight.matchAll(/"description":"((?:[^"\\]|\\.)*)"/g)) {
    const v = m[1]
    if (/^\$[0-9a-f]+$/.test(v)) {
      descriptionBytes += textRows.get(v.slice(1)) ?? 0
      descriptionsWithMarkup++
    } else {
      descriptionBytes += Buffer.byteLength(v)
      if (/<\w/.test(v)) descriptionsWithMarkup++
    }
  }
  return {
    htmlBytes: Buffer.byteLength(html),
    htmlBrotli: brotliCompressSync(Buffer.from(html)).length,
    flightBytes: Buffer.byteLength(flight),
    descriptionBytes,
    descriptionsWithMarkup,
  }
}

async function measurePage(browser, name, path, device, { press } = {}) {
  const { slow, ...options } = device
  const ctx = await browser.newContext({ ...options, ignoreHTTPSErrors: true })
  const page = await ctx.newPage()
  if (slow) {
    const cdp = await ctx.newCDPSession(page)
    await cdp.send("Network.enable")
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: slow.latency, downloadThroughput: slow.downloadThroughput, uploadThroughput: slow.uploadThroughput })
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: slow.cpu })
  }
  const errors = []
  page.on("console", (m) => {
    const t = m.text()
    if (m.type() === "error" && /hydrat|did not match|Minified React error #(418|423|425)/i.test(t)) errors.push(t.slice(0, 200))
  })
  page.on("pageerror", (e) => {
    if (/hydrat|#418|#423|#425/i.test(String(e))) errors.push(String(e).slice(0, 200))
  })
  await page.addInitScript(() => {
    window.__r77 = { cls: 0, lcp: 0, skeleton: false, documents: 0 }
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (!e.hadRecentInput) window.__r77.cls += e.value
    }).observe({ type: "layout-shift", buffered: true })
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        window.__r77.lcp = e.startTime
        const el = e.element
        window.__r77.lcpElement = el ? `${el.tagName.toLowerCase()} ${(el.getAttribute("alt") || el.textContent || "").slice(0, 40)} ${e.url ? decodeURIComponent(e.url).slice(-60) : ""}`.trim() : null
      }
    }).observe({ type: "largest-contentful-paint", buffered: true })
    /*
      A loading screen in the document is fine while its parts are the page's own (hero, pills); what is a flash is
      grey cards painted and then replaced. Recorded: when the loading screen was first painted, when it left, and
      for how long any of its placeholder cards could be seen.
    */
    let last = 0
    const look = () => {
      const now = performance.now()
      const sk = document.querySelector('[data-explore-skeleton], [data-category-skeleton], [data-skeleton], .animate-pulse, [aria-busy="true"]')
      const shown = sk && sk.getBoundingClientRect().height > 0 && getComputedStyle(sk).visibility !== "hidden"
      if (shown && !window.__r77.skeleton) window.__r77.skeleton = `${Math.round(now)}ms ${sk.tagName.toLowerCase()}.${String(sk.className).slice(0, 60)}`
      if (!shown && window.__r77.skeleton && !window.__r77.skeletonGoneMs) window.__r77.skeletonGoneMs = Math.round(now)
      const cards = sk ? [...sk.querySelectorAll(".skeleton-deferred, .animate-pulse, [data-skeleton-card]")] : []
      if (cards.some((c) => Number(getComputedStyle(c).opacity) > 0.05 && c.getBoundingClientRect().height > 0)) window.__r77.greyCardsMs = (window.__r77.greyCardsMs || 0) + (last ? now - last : 0)
      last = now
      if (now < 6000) requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  const docs = []
  page.on("request", (r) => {
    if (r.resourceType() === "document" && r.frame() === page.mainFrame()) docs.push(r.url())
  })
  const t0 = Date.now()
  await page.goto(BASE + path, { waitUntil: "load", timeout: 120000 })
  await page.waitForTimeout(1500)
  const loadMs = Date.now() - t0
  const pictures = await page.evaluate(() => {
    const fold = innerHeight
    const preloads = [...document.querySelectorAll('link[rel="preload"][as="image"]')].map((l) => l.getAttribute("imagesrcset") || l.getAttribute("href") || "")
    const imgs = [...document.querySelectorAll("img")].map((img) => {
      const r = img.getBoundingClientRect()
      return {
        top: r.top + scrollY,
        h: r.height,
        lazy: img.loading === "lazy",
        high: img.getAttribute("fetchpriority") === "high",
        src: img.currentSrc || img.src,
        set: img.getAttribute("srcset") || "",
        visible: r.width > 0 && r.height > 0,
      }
    })
    const covers = imgs.filter((i) => i.visible && i.h >= 80)
    const preloadedBelowFold = covers.filter((i) => i.top >= fold && preloads.some((p) => p && i.set && p.split(",")[0].trim().split(" ")[0] === i.set.split(",")[0].trim().split(" ")[0])).length
    return {
      covers: covers.length,
      eagerBelowFold: covers.filter((i) => i.top >= fold && !i.lazy).length,
      preloads: preloads.length,
      preloadedBelowFold,
      aboveFold: covers.filter((i) => i.top < fold).length,
      aboveFoldLowPriority: covers.filter((i) => i.top < fold && i.lazy).length,
    }
  })
  /* A slow scroll to the bottom and back, so shifts below the fold are counted too. */
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
      scrollTo(0, y)
      await new Promise((r) => setTimeout(r, 120))
    }
    scrollTo(0, 0)
  })
  await page.waitForTimeout(600)
  const vitals = await page.evaluate(() => window.__r77)
  const result = { loadMs, cls: Number(vitals.cls.toFixed(4)), lcpMs: Math.round(vitals.lcp), lcpElement: vitals.lcpElement ?? null, skeletonPainted: vitals.skeleton, skeletonGoneMs: vitals.skeletonGoneMs ?? null, greyCardsMs: Math.round(vitals.greyCardsMs || 0), hydrationErrors: errors.length, hydrationSample: errors[0] ?? null, pictures }

  if (press) {
    const before = docs.length
    const moved = await press(page)
    await page.waitForTimeout(2500)
    result.pressed = moved
    result.fullReloads = docs.length - before
  }
  await ctx.close()
  return result
}

async function pressFirst(page, selector) {
  const el = page.locator(selector).first()
  if (!(await el.count())) return null
  const href = await el.getAttribute("href").catch(() => null)
  await el.click({ timeout: 5000 }).catch(() => {})
  return href ?? selector
}

const browser = await chromium.launch({ headless: true, ...(proxy && /^https:/.test(BASE) ? { proxy: { server: proxy } } : {}), args: ["--ignore-certificate-errors"] })
try {
  /* A real community to open: the first that Explore lists. */
  let slug = process.env.SLUG || null
  try {
    const j = await (await fetch(`${BASE}/api/explore/communities?limit=1`)).json()
    slug = slug || j?.items?.[0]?.slug || null
  } catch {}

  const paths = {
    explore: "/explore",
    exploreCommunities: "/explore?type=communities",
    category: "/explore/design",
    ...(slug ? { community: `/community/${slug}`, communityAbout: `/community/${slug}/about` } : {}),
  }

  for (const [name, path] of Object.entries(paths)) {
    await fetchHead(path).catch(() => null)
    const second = await fetchHead(path)
    out.pages[name] = { path, status: second.status, cdn: second.cache, ...weigh(second.body) }
  }
  for (const path of ["/api/explore/communities", "/api/explore/communities?sort=trending", "/api/explore/communities?c=design"]) {
    await fetchHead(path).catch(() => null)
    const second = await fetchHead(path)
    out.cdn[path] = { status: second.status, cache: second.cache, cacheControl: second.cacheControl }
  }

  for (const [label, device] of [["phone", PHONE], ["desktop", DESKTOP], ["phone4g", { ...PHONE, slow: SLOW }]].filter(([l]) => DEVICES.includes(l))) {
    if (on("explore")) out.pages.explore[label] = await measurePage(browser, "explore", paths.explore, device, {
      press: (p) => pressFirst(p, "[data-product-card] a[href]"),
    })
    if (on("category")) out.pages.category[label] = await measurePage(browser, "category", paths.category, device)
    if (on("exploreCommunities")) out.pages.exploreCommunities[label] = await measurePage(browser, "exploreCommunities", paths.exploreCommunities, device, {
      press: (p) => pressFirst(p, 'a[href^="/community/"]'),
    })
    if (paths.community && on("community")) out.pages.community[label] = await measurePage(browser, "community", paths.community, device)
  }
} finally {
  await browser.close()
}

console.log(JSON.stringify(out, null, 2))
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(out, null, 2))
