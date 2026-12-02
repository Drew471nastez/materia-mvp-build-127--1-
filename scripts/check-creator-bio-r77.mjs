/**
 * ===========================================================================
 *  A CREATOR PAGE AND A LINK IN BIO PAGE, OPENED IN A REAL BROWSER (round 77)
 * ===========================================================================
 * The owner asked for creator pages and link in bio pages that open fast and
 * never reload, stutter or jump. This opens them in headless Chromium
 * against this checkout's production build, reading the Supabase stub with
 * the local fixture (satori, three products, a published OnePage) plus a
 * picture on every product and an avatar, and measures:
 *
 *   - the document: status, bytes, Cache-Control and the CDN rule;
 *   - JavaScript the page loads before it is interactive (bytes on the wire);
 *   - layout shift (CLS, from the browser's own layout-shift entries);
 *   - every <img>: width and height or a sized box, lazy or eager, and
 *     whether its box changed size once the picture arrived;
 *   - an empty loading screen ([aria-busy]) shown at any point;
 *   - requests the page makes after it loads (a client refetch that can
 *     redraw what is already on screen), and React hydration errors;
 *   - a full document reload or router.refresh on landing;
 *   - creator page -> product page -> back: whether each move is a client
 *     move (no new document), how long until the new page's heading shows,
 *     and whether going back asks the server again.
 *
 * Build pointed at the stub first, as scripts/load/local-bench.mjs says:
 *
 *   node scripts/load/local-bench.mjs --stub --stub-port 54477 &
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54477 <CLAUDE.md placeholders> pnpm build
 *   STUB_PORT=54477 node scripts/check-creator-bio-r77.mjs [--json FILE]
 *
 * (stop the --stub server first: this starts its own on STUB_PORT).
 * INITIATOR=1 prints the call stack behind every RSC request, LIST_JS=1 the
 * bytes of every script, VERBOSE=1 the classes of a picture with no size.
 * Exits 1 when a page fails to answer, reloads itself, shows a hydration
 * error, or shifts its layout by more than 0.02.
 */
import { spawn } from "node:child_process"
import { createRequire } from "node:module"
import { writeFileSync } from "node:fs"
import { gzipSync } from "node:zlib"
import { serveSupabaseStub } from "./supabase-stub-server.mjs"
import { fixtureTables, HANDLE, USER, products } from "./load/local-fixture.mjs"

const DIR = process.env.DIR || "."
const PORT = Number(process.env.PORT || 3377)
const STUB_PORT = Number(process.env.STUB_PORT || 54477)
const BASE = `http://localhost:${PORT}`
const STORAGE = `http://127.0.0.1:${STUB_PORT}/storage/v1/object/public`
const jsonAt = process.argv.indexOf("--json")
const JSON_OUT = jsonAt > 0 ? process.argv[jsonAt + 1] : null
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/* A 1x1 PNG: the picture's own size does not matter, its box does. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")
const T = fixtureTables()
T.products.forEach((p, i) => { p.thumbnail_url = `${STORAGE}/thumbs/p${i + 1}.png` })
T.profiles[0].avatar_url = `${STORAGE}/avatars/satori.png`
T.profiles_public = T.profiles.map(({ email: _e, ...row }) => row)
for (const t of ["wishlist_items", "subscribers", "team_members", "membership_plans", "product_sales_status", "store_localization"]) T[t] = T[t] ?? []
const files = { "avatars/satori.png": { type: "image/png", body: PNG } }
T.products.forEach((_, i) => { files[`thumbs/p${i + 1}.png`] = { type: "image/png", body: PNG } })

const at = "2026-10-01T10:00:00.000Z"
const owner = { id: USER, aud: "authenticated", role: "authenticated", email: "hi@satori.studio", email_confirmed_at: at, app_metadata: { provider: "email" }, user_metadata: {}, created_at: at, updated_at: at }
const stub = await serveSupabaseStub({ port: STUB_PORT, tables: T, users: [owner], files })
const env = { ...process.env, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${STUB_PORT}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "placeholder", SUPABASE_SERVICE_ROLE_KEY: "placeholder", STRIPE_SECRET_KEY: "sk_test_placeholder", RESEND_API_KEY: "re_placeholder" }
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT), "-H", "localhost"], { cwd: DIR, env, stdio: process.env.DEBUG ? "inherit" : "ignore" })
process.on("exit", () => { next.kill(); stub.server.close() })
for (let i = 0; i < 300; i++) { try { await fetch(`${BASE}/robots.txt`); break } catch { await sleep(200) } }

let failed = 0
const check = (name, ok, detail) => { console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${ok || detail === undefined ? "" : `   ${JSON.stringify(detail).slice(0, 400)}`}`); if (!ok) failed++ }
const report = {}

/* ── 1. The documents, as a CDN sees them ── */
console.log("\nThe documents (warm, a stranger)")
const P1 = products[0]
const docs = {
  creator: { path: `/${HANDLE}`, host: "localhost" },
  product: { path: `/${HANDLE}/${P1.slug}`, host: "localhost" },
  bio: { path: `/${HANDLE}`, host: "storelib.me" },
  "bio (native app route)": { path: `/${HANDLE}/links`, host: "localhost", ua: "Mozilla/5.0 (iPhone) StorelibApp/1.0" },
  "instagram bio steps": { path: `/instagram-bio/${HANDLE}`, host: "localhost" },
}
for (const [name, d] of Object.entries(docs)) {
  const go = () => new Promise((resolve, reject) => {
    import("node:http").then(({ request }) => {
      const req = request({ host: "127.0.0.1", port: PORT, path: d.path, headers: { host: d.host, accept: "text/html", "user-agent": d.ua || "Mozilla/5.0 Chrome/130" } }, (res) => {
        const chunks = []
        res.on("data", (c) => chunks.push(c))
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
      })
      req.on("error", reject)
      req.end()
    })
  })
  await go()
  const t0 = performance.now()
  const r = await go()
  const ms = Math.round(performance.now() - t0)
  const html = r.body.toString("utf8")
  const row = {
    status: r.status,
    location: r.headers.location ?? null,
    htmlBytes: r.body.length,
    htmlGzip: gzipSync(r.body).length,
    flightBytes: [...html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)].reduce((n, m) => n + m[1].length, 0),
    scripts: (html.match(/<script[^>]+src=/g) || []).length,
    ms,
    cacheControl: r.headers["cache-control"] ?? "",
    cdn: r.headers["vercel-cdn-cache-control"] ?? "",
    tag: r.headers["vercel-cache-tag"] ?? "",
    setsCookie: !!r.headers["set-cookie"],
  }
  report[`doc ${name}`] = row
  console.log(`  ${name.padEnd(24)} ${row.status}${row.location ? ` -> ${row.location}` : ""}  ${row.htmlBytes} B (${row.htmlGzip} gz, RSC ${row.flightBytes})  ${row.scripts} scripts  ${ms} ms  CC "${row.cacheControl}"  CDN "${row.cdn}" ${row.tag}`)
  check(`  ${name}: answers 200`, row.status === 200, row)
}

/* ── 2. In the browser ── */
const { chromium } = createRequire(import.meta.url)("playwright")
const browser = await chromium.launch({ args: ["--no-sandbox", "--no-proxy-server", `--host-resolver-rules=MAP storelib.me 127.0.0.1`] })

/* Installed before any page script: layout shifts, empty loading screens, and how often the document itself was loaded. */
const OBSERVE = () => {
  window.__r77 = { cls: 0, shifts: [], busy: 0, busyMs: 0 }
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue
        window.__r77.cls += e.value
        window.__r77.shifts.push({ v: +e.value.toFixed(4), t: Math.round(e.startTime), nodes: (e.sources || []).map((s) => s.node && s.node.nodeName + (s.node.className && typeof s.node.className === "string" ? "." + s.node.className.split(" ").slice(0, 3).join(".") : "")).slice(0, 3) })
      }
    }).observe({ type: "layout-shift", buffered: true })
  } catch {}
  let since = 0
  const seen = () => {
    const on = !!document.querySelector('[aria-busy="true"][aria-label="Loading"]')
    if (on && !since) { since = performance.now(); window.__r77.busy++ }
    if (!on && since) { window.__r77.busyMs += performance.now() - since; since = 0 }
  }
  new MutationObserver(seen).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-busy"] })
}

const imageAudit = (page) => page.evaluate(() => [...document.images].filter((img) => img.getBoundingClientRect().width > 0).map((img) => ({
  src: (img.currentSrc || img.src).replace(location.origin, "").slice(0, 70),
  /*
    Sized before it arrives: the same element with no picture in it, put where it is, takes the same box. A size
    that only comes from the picture's own pixels is a jump on a slow connection, whatever its classes say.
  */
  sized: (() => {
    const was = img.getBoundingClientRect()
    const probe = img.cloneNode(false)
    probe.removeAttribute("src")
    probe.removeAttribute("srcset")
    probe.style.visibility = "hidden"
    img.after(probe)
    const r = probe.getBoundingClientRect()
    probe.remove()
    return Math.abs(r.width - was.width) <= 1 && Math.abs(r.height - was.height) <= 1
  })(),
  loading: img.loading,
  fetchPriority: img.fetchPriority,
  box: [Math.round(img.getBoundingClientRect().width), Math.round(img.getBoundingClientRect().height)],
  complete: img.complete && img.naturalWidth > 0,
  cls: (img.getAttribute("class") || "").slice(0, 90) + " < " + (img.parentElement?.getAttribute("class") || "").slice(0, 90),
})))

async function land(name, url, { width, mobile = false, signedIn = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 3 : 1 })
  if (signedIn) {
    const c = stub.sessionCookie(USER)
    await ctx.addCookies([{ name: c.name, value: c.value, url: BASE }])
  }
  await ctx.addInitScript(OBSERVE)
  const page = await ctx.newPage()
  if (process.env.INITIATOR) {
    /* Who asked for each RSC request, from Chromium's own record of the call stack. */
    const cdp = await ctx.newCDPSession(page)
    await cdp.send("Network.enable")
    cdp.on("Network.requestWillBeSent", (e) => {
      if (!/_rsc=/.test(e.request.url)) return
      const frames = (e.initiator.stack?.callFrames ?? []).concat(e.initiator.stack?.parent?.callFrames ?? []).slice(0, 14)
      console.log(`    [initiator] ${e.request.url.replace(/^https?:\/\/[^/]+/, "")} prefetch=${!!e.request.headers["Next-Router-Prefetch"] || !!e.request.headers["next-router-prefetch"]} ${frames.map((f) => `${f.functionName || "?"}@${f.url.split("/").pop()}:${f.lineNumber}:${f.columnNumber}`).join(" < ")}`)
    })
  }
  const docLoads = []
  const after = []
  const rsc = []
  const errors = []
  let loaded = false
  let jsBytes = 0
  page.on("console", (m) => { if (m.type() === "error" && /hydrat|did not match|Minified React error #4(18|19|21|22|23|25)/i.test(m.text())) errors.push(m.text().slice(0, 200)) })
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
  page.on("request", (req) => {
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) docLoads.push(req.url())
    const h = req.headers()
    if (h.rsc) rsc.push({ url: req.url().replace(/^https?:\/\/[^/]+/, ""), prefetch: !!h["next-router-prefetch"] })
    else if (loaded && ["fetch", "xhr"].includes(req.resourceType())) after.push(req.url().replace(/^https?:\/\/[^/]+/, "").slice(0, 80))
  })
  /* Bytes on the wire (compressed) for every script that finished before the load event. */
  const scripts = []
  page.on("requestfinished", (req) => {
    if (req.resourceType() !== "script" || loaded) return
    scripts.push(req.sizes().then((s) => { if (process.env.LIST_JS) console.log(`    [js] ${s.responseBodySize} ${req.url().split("/").pop()}`); return s.responseBodySize }).catch(() => 0))
  })
  const t0 = Date.now()
  await page.goto(url, { waitUntil: "load" })
  const loadMs = Date.now() - t0
  jsBytes = (await Promise.all(scripts)).reduce((n, b) => n + b, 0)
  const before = await imageAudit(page)
  loaded = true
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await page.waitForTimeout(1200)
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(1500)
  const afterImgs = await imageAudit(page)
  const seen = await page.evaluate(() => window.__r77)
  const jumped = afterImgs.filter((img, i) => before[i] && before[i].src === img.src && (before[i].box[0] !== img.box[0] || before[i].box[1] !== img.box[1]))
  const row = {
    loadMs,
    jsKB: Math.round(jsBytes / 1024),
    documents: docLoads.length,
    cls: +seen.cls.toFixed(4),
    shifts: seen.shifts,
    emptyLoadingScreens: seen.busy,
    imgs: afterImgs.length,
    unsized: afterImgs.filter((i) => !i.sized).map((i) => process.env.VERBOSE ? `${i.src} ${i.box} ${i.cls}` : i.src),
    eager: afterImgs.filter((i) => i.loading !== "lazy").length,
    jumped: jumped.map((i) => i.src),
    requestsAfterLoad: after,
    rscOnLanding: rsc.filter((r) => !r.prefetch).map((r) => r.url),
    hydrationErrors: errors,
  }
  report[`${name} @${width}`] = row
  console.log(`\n${name} @${width}: load ${row.loadMs} ms, JS ${row.jsKB} KB, CLS ${row.cls}, ${row.imgs} images (${row.eager} eager), ${row.requestsAfterLoad.length} requests after load`)
  if (row.shifts.length) console.log(`    shifts ${JSON.stringify(row.shifts).slice(0, 300)}`)
  if (row.requestsAfterLoad.length) console.log(`    after load: ${row.requestsAfterLoad.join(", ")}`)
  check("one document load, no reload", row.documents === 1, docLoads)
  check("no router.refresh (an RSC request that is not a prefetch) on landing", row.rscOnLanding.length === 0, row.rscOnLanding)
  check("no hydration errors", row.hydrationErrors.length === 0, row.hydrationErrors)
  check(`layout shift ${row.cls} <= 0.02`, row.cls <= 0.02, row.shifts)
  check("every picture has a size before it arrives", row.unsized.length === 0, row.unsized)
  check("no picture's box changed once it arrived", row.jumped.length === 0, row.jumped)
  check("no empty loading screen on landing", row.emptyLoadingScreens === 0, seen.busy)
  return { ctx, page, rsc, docLoads }
}

/* Creator page -> product page -> back, as a visitor taps through. */
const ownerControls = () => !!document.querySelector('[aria-label="Edit profile"]') || /Edit profile/.test(document.body.innerText)
async function walk(width, mobile, signedIn = false) {
  const { ctx, page, rsc, docLoads } = await land(signedIn ? "creator page, its owner" : "creator page", `${BASE}/${HANDLE}`, { width, mobile, signedIn })
  if (signedIn) await page.waitForFunction(ownerControls, null, { timeout: 10000 }).catch(() => {})
  const link = page.locator(`a[href$="/${HANDLE}/${P1.slug}"]`).first()
  check("the creator page links to its product", (await link.count()) > 0)
  if (!(await link.count())) { await ctx.close(); return }
  await link.scrollIntoViewIfNeeded()
  await link.hover().catch(() => {})
  await page.waitForTimeout(600)
  const prefetched = rsc.filter((r) => r.prefetch && r.url.includes(P1.slug)).length
  const docsBefore = docLoads.length
  const rscBefore = rsc.length
  await page.evaluate(() => { window.__r77.busy = 0; window.__r77.marker = true })
  const t0 = Date.now()
  await link.click()
  await page.waitForURL(`**/${HANDLE}/${P1.slug}`)
  await page.waitForFunction((title) => [...document.querySelectorAll("h1")].some((h) => h.textContent.includes(title) && h.getBoundingClientRect().height > 0), P1.title, { timeout: 15000 })
  const toProduct = Date.now() - t0
  const fwd = await page.evaluate(() => ({ marker: !!window.__r77.marker, busy: window.__r77.busy }))
  const rscForward = rsc.slice(rscBefore).filter((r) => !r.prefetch).length
  await page.waitForTimeout(800)
  /* The pointer leaves for the Back control, as a person's does: a pointer still over the card would ask for it again on intent. */
  await page.mouse.move(4, 4)
  const rscBack0 = rsc.length
  const t1 = Date.now()
  await page.goBack()
  await page.waitForURL(`**/${HANDLE}`)
  await page.waitForFunction(() => [...document.querySelectorAll("h1")].some((h) => h.getBoundingClientRect().height > 0 && /Satori/.test(h.textContent)), null, { timeout: 15000 })
  const back = Date.now() - t1
  const bk = await page.evaluate(() => ({ marker: !!window.__r77.marker, busy: window.__r77.busy }))
  /* The owner's Edit profile at the first frame the page is back: drawn at once, or popping in after a request. */
  const ownerAtOnce = signedIn ? await page.evaluate(ownerControls) : null
  await page.waitForTimeout(500)
  /* Only the page gone back to counts: the router warming the cards it shows again for the next tap is a prefetch of another page. */
  const rscBack = rsc.slice(rscBack0).filter((r) => !r.prefetch && new URL(r.url, BASE).pathname === `/${HANDLE}`).length
  const row = { rscBackUrls: rsc.slice(rscBack0).filter((r) => !r.prefetch).map((r) => r.url), ownerControlsAtOnceOnBack: ownerAtOnce, prefetchedBeforeTap: prefetched, toProductMs: toProduct, rscOnForward: rscForward, backMs: back, rscOnBack: rscBack, fullLoads: docLoads.length - docsBefore, loadingScreens: fwd.busy + bk.busy }
  report[`walk${signedIn ? " owner" : ""} @${width}`] = row
  console.log(`\ncreator -> product -> back @${width}: ${JSON.stringify(row)}`)
  check("to the product: a client move, no new document", fwd.marker && docLoads.length === docsBefore, row)
  check("back: a client move, no new document", bk.marker && docLoads.length === docsBefore, row)
  check("the product route was prefetched before the tap", prefetched > 0, row)
  check("back draws the creator page from the router, without asking the server for it again", rscBack === 0, row)
  if (signedIn) check("the owner's Edit profile is there the moment the page is back (no pop in)", ownerAtOnce === true, row)
  await ctx.close()
}

await walk(1440, false)
await walk(390, true)
await walk(390, true, true)
for (const [name, url] of [["link in bio (storelib.me)", `http://storelib.me:${PORT}/${HANDLE}`], ["instagram bio steps", `${BASE}/instagram-bio/${HANDLE}`]]) {
  for (const [width, mobile] of [[390, true], [1440, false]]) {
    const { ctx } = await land(name, url, { width, mobile })
    await ctx.close()
  }
}

await browser.close()
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(report, null, 2))
console.log(failed ? `\n${failed} failed` : "\nall passed")
process.exit(failed ? 1 : 0)
