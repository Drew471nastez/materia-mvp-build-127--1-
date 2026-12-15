/**
 * ===========================================================================
 *  INTEGRATIONS: BACK WHILE SCROLLING, MEDIA WITH THE PAGE, CONNECTING (r36)
 * ===========================================================================
 * The real Integrations page in the /app shell (scripts/render-apps-r58.tsx),
 * in headless Chromium at 1440 and 390 wide, the API answered at the network
 * edge by a small in-memory store (a PUT changes what the next GET reads),
 * nothing fetched from outside. Pictures and YouTube thumbnails are answered
 * after MEDIA_MS (250ms), as a real network would, so "with the page" is a
 * measurement and not a cache hit.
 *
 *   B   every integration's page in the directory: its floating Back is
 *       hidden at the top and shown, opaque and on screen, at a quarter, a
 *       half and the foot of the page (the owner: "as I scroll down in the
 *       sub page of an integration"). Courier tracking, with nothing to
 *       install, never brought it in before round 36.
 *   M   media with the page: the first frame's thumbnail or picture is asked
 *       for no later than the page is drawn, at high priority, painted
 *       within MEDIA_MS + 150ms of the page, with no layout shift; each
 *       picture is fetched once, at one width; no YouTube player is fetched
 *       until Play is pressed, and the press brings youtube-nocookie's,
 *       playing.
 *   C   connecting without a reload: a pixel ID typed in the install sheet
 *       and saved turns the sheet to its success state, Done closes it and
 *       the page is the installed page; Disconnect takes it back to the
 *       listing. The same with a Printful token through the provider card.
 *       The document is the same one throughout (a mark set on window stays).
 *
 *   SHOTS_DIR=... LABEL=after ONLY=B,M,C IDS=printful,mailchimp node scripts/check-integrations-r36.mjs
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { appCss, interFaces } from "./probe-css.mjs"

const root = process.cwd()
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium"
const stubs = join(root, ".integrations-r36-probe")
const shots = process.env.SHOTS_DIR || join(root, ".integrations-r36-shots")
const LABEL = process.env.LABEL || "after"
mkdirSync(shots, { recursive: true })
mkdirSync(stubs, { recursive: true })
const ORIGIN = "https://storelib.com"
const MEDIA_MS = Number(process.env.MEDIA_MS || 250)
const PARTS = process.env.ONLY ? process.env.ONLY.split(",") : ["B", "M", "C"]
const IDS = process.env.IDS ? process.env.IDS.split(",") : null
let broken = 0
const results = {}
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${what}${got === undefined ? "" : `   (${JSON.stringify(got).slice(0, 400)})`}`)
  if (!ok) broken++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/* The store, per page: what the stubbed API reads back, changed by what the page sends. */
function newStore() {
  return { tracking: {}, integrations: [] }
}
function answer(store, url, method, body) {
  const p = new URL(url).pathname
  if (p === "/api/store/integrations" && method === "PUT") {
    const { id, value } = body ?? {}
    if (value) store.tracking[id] = value
    else delete store.tracking[id]
    return { tracking: { ...store.tracking } }
  }
  if (p.startsWith("/api/physical/integrations/") && method === "PUT") {
    const provider = p.split("/")[4]
    store.integrations = store.integrations.filter((s) => s.provider !== provider)
    if (!body?.disconnect) store.integrations.push({ provider, status: "connected", url: null, keyHint: "...9f2c", secretHint: null, lastSyncAt: null, lastError: null, account: "Sample store", verifiedAt: new Date().toISOString(), webhooks: "on", ordersSent: 0 })
    return { integrations: store.integrations }
  }
  if (p === "/api/store/integrations/installed") return { installed: [] }
  if (p === "/api/store/integrations") return { tracking: { ...store.tracking }, ready: true, ga: null }
  if (p === "/api/physical/integrations") return { integrations: store.integrations }
  if (p === "/api/store/integrations/marketing") return { marketing: [] }
  if (p === "/api/store/integrations/apps") return { states: { "storelib-reviews": "on", "courier-tracking": "on" }, hrefs: {} }
  if (p === "/api/store/integrations/catalog") return { overrides: [] }
  if (p === "/api/onepage/integrations") return { integrations: [] }
  if (p === "/api/notifications") return { unread: 0, items: [] }
  /* Storelib Reviews' own reads, as scripts/check-apps-media-r60.mjs answers them. */
  if (p === "/api/app/reviews/overview") return { ready: true, app: { enabled: true, ready: true }, summary: { total: 36, published: 31, pending: 2, hidden: 3, reported: 0, unanswered: 4, verifiedPublished: 27, distribution: [{ stars: 5, count: 22 }, { stars: 4, count: 6 }, { stars: 3, count: 2 }, { stars: 2, count: 1 }, { stars: 1, count: 0 }], average: 4.6, photos: 5 }, funnel: { sent: 40, delivered: 39, opened: 25, clicked: 14, submitted: 12, scheduled: 3, responseRate: 30 }, recent: [{ id: "r1", rating: 5, title: "Lovely print", excerpt: "The colours are exactly as shown and it arrived quickly.", name: "Ana P.", created_at: "2026-11-20T10:00:00Z", status: "published", verified: true, product: "Harbour print" }] }
  if (p === "/api/store/reviews-app") return { ready: true, counts: { pending: 2, published: 31, asked: 12 }, settings: { enabled: true, enabledAt: "2026-09-01T10:00:00Z", publish: "auto", minStars: 1, photos: true, who: "verified", request: { enabled: true, digitalDays: 7, physicalDays: 7, physicalFrom: "delivered", reminder: true, reminderDays: 7 }, display: { starColor: "#f5a524", showVerified: true, showDate: true, showPhotos: true, showCardRating: true, productPage: true, sort: "featured", perPage: 6 }, editDays: 30 } }
  return {}
}

const WIDTHS = [
  { width: 1440, height: 900, deviceScaleFactor: 2 },
  { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
].filter((w) => !process.env.WIDTHS || process.env.WIDTHS.split(",").includes(String(w.width)))

try {
  writeFileSync(join(stubs, "navigation.js"), `import { useMemo, useSyncExternalStore } from "react"
const subs = new Set()
const ping = () => { for (const f of [...subs]) f() }
const sub = (f) => { subs.add(f); return () => subs.delete(f) }
for (const name of ["pushState", "replaceState"]) {
  const orig = history[name].bind(history)
  history[name] = (...a) => { orig(...a); ping() }
}
addEventListener("popstate", () => setTimeout(ping, 0))
export const usePathname = () => useSyncExternalStore(sub, () => location.pathname)
export const useSearchParams = () => { const s = useSyncExternalStore(sub, () => location.search); return useMemo(() => new URLSearchParams(s), [s]) }
const router = { push(href) { history.pushState(null, "", href) }, replace(href) { history.replaceState(null, "", href) }, prefetch() {}, back() { history.back() }, refresh() {} }
export const useRouter = () => router
export const useParams = () => ({})
export const redirect = () => {}
export const notFound = () => {}
`)
  writeFileSync(join(stubs, "link.jsx"), `import React from "react"
import { useRouter } from "next/navigation"
export default React.forwardRef(function Link({ href, children, prefetch, scroll, replace, unstable_dynamicOnHover, ...rest }, ref) {
  const router = useRouter()
  return React.createElement("a", { href, ref, ...rest, onClick: (e) => { rest.onClick && rest.onClick(e); if (e.defaultPrevented) return; e.preventDefault(); router.push(href) } }, children)
})
export const useLinkStatus = () => ({ pending: false })
`)
  writeFileSync(join(stubs, "image.jsx"), `import React from "react"
export default function Image({ src, alt, fill, sizes, priority, ...rest }) { return React.createElement("img", { src, alt, ...rest }) }
`)
  writeFileSync(join(stubs, "supabase-client.js"), `export function createClient() {
  const q = { select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: null, error: null }), single: async () => ({ data: null, error: null }), then: (r) => r({ data: [], error: null }) }
  return {
    channel() { const ch = { on() { return ch }, subscribe() { return ch } }; return ch },
    removeChannel() {},
    auth: { getSession: async () => ({ data: { session: null } }), getUser: async () => ({ data: { user: null }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), signOut: async () => ({ error: null }) },
    from() { return q },
  }
}
export const isNativePlatform = () => false
`)
  const { build } = await import("esbuild")
  const nav = join(stubs, "navigation.js")
  await build({
    bundle: true,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    alias: { "@": ".", "next/navigation": "./.integrations-r36-probe/navigation.js", "next/link": "./.integrations-r36-probe/link.jsx", "next/image": "./.integrations-r36-probe/image.jsx" },
    plugins: [{ name: "supabase-stub", setup(b) { b.onResolve({ filter: /lib\/supabase\/client$/ }, () => ({ path: join(stubs, "supabase-client.js") })); b.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: nav })) } }],
    loader: { ".css": "empty", ".svg": "dataurl", ".png": "dataurl" },
    logLevel: "error",
    absWorkingDir: root,
    nodePaths: [join(root, "node_modules")],
    entryPoints: [join(root, "scripts/render-apps-r58.tsx")],
    format: "iife",
    outfile: join(stubs, "page.js"),
    banner: { js: "var process={env:{NODE_ENV:'production',NEXT_PUBLIC_SUPABASE_URL:'https://placeholder.supabase.co',NEXT_PUBLIC_SUPABASE_ANON_KEY:'placeholder'}};" },
  })
  const css = await appCss(root)
  const fonts = interFaces(root)
  const js = readFileSync(join(stubs, "page.js"), "utf8")
  const watch = `<script>window.__shifts=[];try{new PerformanceObserver(l=>{for(const e of l.getEntries()){if(!e.hadRecentInput)window.__shifts.push({v:e.value,t:Math.round(e.startTime)})}}).observe({type:'layout-shift',buffered:true})}catch{};window.__pageAt=null;window.__loads={};new MutationObserver(()=>{if(window.__pageAt===null&&document.querySelector('[data-integration-page]'))window.__pageAt=performance.now()}).observe(document,{subtree:true,childList:true});document.addEventListener('load',e=>{const t=e.target;if(t&&t.tagName==='IMG'){const k=t.currentSrc||t.src;if(!(k in window.__loads))window.__loads[k]=performance.now()}},true)</script>`
  const page = (sheet) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">${watch}<style>${fonts}${sheet}</style><style>body{margin:0;font-family:Inter,system-ui,sans-serif}</style></head><body><div id="app"></div><script>${js.replace(/<\/script/gi, "<\\/script")}</script></body></html>`
  const mouseCss = css.replace(/\(hover: hover\) and \(pointer: fine\)/g, "all").replace(/\(hover: hover\)/g, "all").replace(/\(hover: none\)/g, "not all")
  const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--font-render-hinting=none"], protocolTimeout: 60_000 })
  const sample = readFileSync(join(root, "public/integrations/shots/printful-orders-640.webp"))

  async function open(path, vp) {
    const p = await browser.newPage()
    await p.setViewport(vp)
    const store = newStore()
    const errors = []
    const asked = []
    p.on("pageerror", (e) => errors.push(String(e).slice(0, 300)))
    p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 300)) })
    /* Each request's priority, as Chromium chose it. */
    const cdp = await p.createCDPSession()
    const priority = {}
    cdp.on("Network.requestWillBeSent", (e) => { if (!(e.request.url in priority)) priority[e.request.url] = e.request.initialPriority })
    await cdp.send("Network.enable")
    await p.setRequestInterception(true)
    p.on("request", (r) => {
      const url = r.url()
      if (url.startsWith("data:")) return r.continue()
      asked.push({ url, type: r.resourceType() })
      if (url.startsWith(`${ORIGIN}/api/`)) {
        let body = null
        try { body = r.postData() ? JSON.parse(r.postData()) : null } catch {}
        return void setTimeout(() => r.respond({ status: 200, contentType: "application/json", body: JSON.stringify(answer(store, url, r.method(), body)) }).catch(() => {}), 80)
      }
      if (url.startsWith(`${ORIGIN}/integrations/`) || url.startsWith(`${ORIGIN}/apps/`)) {
        const file = join(root, "public", decodeURIComponent(new URL(url).pathname))
        const type = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", webp: "image/webp" }[file.split(".").pop()] ?? "application/octet-stream"
        const slow = /\/shots\//.test(url) ? MEDIA_MS : 0
        let bytes = null
        try { bytes = readFileSync(file) } catch {}
        return void setTimeout(() => r.respond(bytes ? { status: 200, contentType: type, body: bytes } : { status: 404, body: "" }).catch(() => {}), slow)
      }
      if (url.startsWith("https://i.ytimg.com/")) return void setTimeout(() => r.respond({ status: 200, contentType: "image/webp", body: sample }).catch(() => {}), MEDIA_MS)
      if (url.startsWith(`${ORIGIN}/`)) return r.respond({ status: 200, contentType: "text/html", body: vp.width < 768 ? page(css) : page(mouseCss) })
      return r.respond({ status: 204, body: "" })
    })
    await p.goto(`${ORIGIN}${path}`, { waitUntil: "load" })
    await p.evaluate(() => document.fonts.ready)
    await sleep(900)
    return { p, errors, asked, priority, store }
  }

  /* The directory's integrations, in its own order, read off the list. */
  const listed = await (async () => {
    const { p } = await open("/app/integrations", WIDTHS[0])
    const ids = await p.evaluate(() => [...new Set([...document.querySelectorAll("button[data-integration-card]")].map((e) => e.getAttribute("data-integration-card")))])
    await p.close()
    return ids
  })()

  /* ---- B: the floating Back on every integration's page ---- */
  if (PARTS.includes("B")) {
    const ids = listed.filter((i) => !IDS || IDS.includes(i))
    console.log(`\nB: the floating Back on ${ids.length} pages`)
    for (const vp of WIDTHS) {
      const bad = []
      for (const id of ids) {
        const { p, errors } = await open(`/app/integrations?integration=${id}`, vp)
        const r = await p.evaluate(async () => {
          const box = document.querySelector("[data-integrations-scroll]")
          const fb = () => document.querySelector("[data-integration-float-back]")
          const read = () => {
            const b = fb()
            const btn = b && b.querySelector("button")
            if (!btn) return { st: "none" }
            const rr = btn.getBoundingClientRect()
            const sb = box.getBoundingClientRect()
            return { st: b.getAttribute("data-integration-float-back"), op: Number(getComputedStyle(b).opacity), top: Math.round(rr.top - sb.top), on: rr.top >= sb.top && rr.bottom <= sb.bottom }
          }
          const at0 = read()
          const max = box.scrollHeight - box.clientHeight
          const pts = []
          for (const f of [0.25, 0.5, 1]) {
            box.scrollTop = Math.round(max * f)
            /* Its 220ms fade, with room for a busy machine: read again until it settles, up to a second. */
            let got = null
            for (let i = 0; i < 10; i++) {
              await new Promise((r) => setTimeout(r, 100))
              got = read()
              if (i >= 2 && (got.st !== "shown" || got.op === 1)) break
            }
            pts.push({ s: box.scrollTop, ...got })
          }
          return { at0, max, pts }
        })
        /* Past 300px the page's own Back is long gone: the floating one must be in. */
        const ok = r.at0.st === "hidden" && r.pts.filter((x) => x.s > 300).every((x) => x.st === "shown" && x.op === 1 && x.on) && errors.length === 0
        results[`B-${id}-${vp.width}`] = r
        if (!ok) bad.push({ id, r, errors })
        await p.close()
      }
      expect(bad.length === 0, `B at ${vp.width}: every page brings its floating Back in once scrolled, and it stays on screen to the foot`, bad.map((b) => ({ id: b.id, at0: b.r.at0.st, pts: b.r.pts.map((x) => x.st), errors: b.errors.slice(0, 1) })))
    }
  }

  /* ---- M: media with the page ---- */
  if (PARTS.includes("M")) {
    for (const id of ["printful", "mailchimp", "meta-pixel"].filter((i) => !IDS || IDS.includes(i))) {
      for (const vp of WIDTHS) {
        console.log(`\nM: ${id} at ${vp.width}`)
        const { p, errors, asked, priority } = await open(`/app/integrations?integration=${id}`, vp)
        /* Its arrival, and its 200ms fade over the tint if it was not in the cache when the page drew. */
        await sleep(MEDIA_MS + 900)
        const m = await p.evaluate(() => {
          const row = innerWidth < 1024
          const frame = row ? document.querySelector("[data-app-gallery-row] > div") : document.querySelector("[data-app-gallery-main]")
          const img = frame && frame.querySelector("img")
          const key = img && (img.currentSrc || img.src)
          const res = key ? performance.getEntriesByName(key)[0] : null
          return {
            pageAt: Math.round(window.__pageAt),
            first: key,
            askedAt: res ? Math.round(res.startTime) : null,
            arrivedAt: res ? Math.round(res.responseEnd) : null,
            all: performance.getEntriesByType("resource").filter((e) => !/\/api\//.test(e.name)).map((e) => [e.name.split("/").slice(-2).join("/").slice(0, 40), Math.round(e.startTime), Math.round(e.responseEnd)]),
            loadedAt: key && key in window.__loads ? Math.round(window.__loads[key]) : null,
            complete: !!img && img.complete && img.naturalWidth > 0,
            opacity: img ? Number(getComputedStyle(img).opacity) : null,
            frames: document.querySelectorAll("iframe").length,
            play: !!(frame && frame.querySelector("[data-app-video-play]")),
            shifts: window.__shifts,
            ratio: frame ? +(frame.getBoundingClientRect().width / frame.getBoundingClientRect().height).toFixed(3) : null,
          }
        })
        results[`M-${id}-${vp.width}`] = { ...m, priority: m.first ? priority[m.first] : null }
        console.log("   ", JSON.stringify({ pageAt: m.pageAt, askedAt: m.askedAt, arrivedAt: m.arrivedAt, loadedAt: m.loadedAt, priority: m.first ? priority[m.first] : null }))
        if (process.env.DEBUG) console.log(JSON.stringify(m.all))
        expect(errors.length === 0, "no page errors", errors)
        expect(!!m.first && m.askedAt !== null && m.askedAt <= m.pageAt + 30, "M the first frame's media is asked for no later than the page is drawn", { pageAt: m.pageAt, askedAt: m.askedAt })
        expect(!!m.first && (priority[m.first] === "High" || priority[m.first] === "VeryHigh"), "M ... at high priority", m.first ? priority[m.first] : null)
        /* The harness's own interception adds a varying delay to every response (logos with no delay of their own arrive late too), so what is held to a number is the page's part: painted the moment it arrives, fully. */
        expect(m.complete && m.loadedAt !== null && m.arrivedAt !== null && m.loadedAt - m.arrivedAt <= 250 && m.opacity === 1, "M ... and painted, fully, as soon as it arrives", { arrivedToPainted: m.loadedAt - m.arrivedAt, opacity: m.opacity })
        expect(m.shifts.length === 0, "M no layout shift while it comes", m.shifts)
        expect(m.ratio !== null && Math.abs(m.ratio - 16 / 9) < 0.01, "M the frame holds its 16:9 box", m.ratio)
        const shotUrls = asked.filter((a) => /\/shots\//.test(a.url)).map((a) => a.url)
        const perShot = {}
        for (const u of shotUrls) { const k = u.replace(/-\d+\.webp$/, ""); (perShot[k] ||= new Set()).add(u) }
        /* A picture is drawn in two places at most (its frame and its tile beside it from 1024px); the layout that is not shown asks for none of its own. */
        expect(Object.values(perShot).every((s) => s.size <= (vp.width >= 1024 ? 2 : 1)) && new Set(shotUrls).size === shotUrls.length, "M each picture fetched once per width it is drawn at", shotUrls.map((u) => u.split("/").pop()))
        const yt = asked.filter((a) => /youtube/.test(a.url))
        expect(m.frames === 0 && yt.length === 0, "M no YouTube player fetched before Play", yt.map((a) => a.url))
        await p.screenshot({ path: join(shots, `${LABEL}-m-${id}-${vp.width}-cover.png`) })
        if (m.play) {
          const sel = vp.width < 1024 ? "[data-app-gallery-row] [data-app-video-play]" : "[data-app-gallery-main] [data-app-video-play]"
          await p.click(sel)
          await sleep(300)
          const src = await p.evaluate(() => [...document.querySelectorAll("iframe")].map((f) => f.getAttribute("src")))
          expect(src.length === 1 && src[0].startsWith("https://www.youtube-nocookie.com/embed/") && /autoplay=1/.test(src[0]), "M Play puts YouTube's own player in, playing", src)
          const yt2 = asked.filter((a) => /youtube/.test(a.url) && !/youtube-nocookie\.com\/embed\//.test(a.url) && a.type === "document")
          expect(yt2.length === 0, "M ... from youtube-nocookie only", yt2)
        } else expect(false, "M the first frame is a video with a Play")
        await p.close()
      }
    }
  }

  /* ---- C: connecting and disconnecting, no reload ---- */
  if (PARTS.includes("C")) {
    /* The panel's own button that saves what was typed: the enabled one that does not take anything away. */
    const press = (p) => p.evaluate(() => { const b = [...document.querySelectorAll("[data-install-sheet] [data-install-panel] button")].filter((x) => !x.disabled && !/remove|disconnect|test/i.test(x.textContent)).pop(); if (b) b.click(); return b ? b.textContent.trim() : null })
    const flows = [
      { id: "meta-pixel", fill: async (p) => { await p.type("[data-install-sheet] [data-tracker-install] input", "123456789012345"); return press(p) } },
      { id: "printful", fill: async (p) => { await p.type("[data-install-sheet] [data-integration-key]", "pf_sample_token_0000000000000"); return press(p) } },
    ].filter((f) => !IDS || IDS.includes(f.id))
    for (const f of flows) {
      for (const vp of WIDTHS) {
        console.log(`\nC: ${f.id} at ${vp.width}`)
        const { p, errors, store } = await open(`/app/integrations?integration=${f.id}`, vp)
        await p.evaluate(() => { window.__same = "kept" })
        await p.click("[data-app-install]")
        await sleep(450)
        expect(!!(await p.$("[data-install-sheet]")), "C Install opens the sheet with the integration's own fields")
        const pressed = await f.fill(p)
        await sleep(900)
        const done = await p.$("[data-install-success]")
        expect(!!done, "C the sheet says it is installed", { pressed, store })
        if (done) await p.click("[data-install-done]")
        await sleep(600)
        const after = await p.evaluate(() => ({ same: window.__same, listing: !!document.querySelector("[data-app-listing]"), header: !!document.querySelector("[data-integration-header]"), installed: document.querySelector("[data-integration-installed]")?.textContent ?? null, sheet: !!document.querySelector("[data-install-sheet]"), url: location.pathname + location.search }))
        expect(after.same === "kept" && !after.sheet && after.header && !after.listing && !!after.installed, "C Done closes it and the page is the installed page, in the same document", after)
        /* Disconnect, from the header (a computer) or the card at the foot (a phone), then its confirm. */
        const off = await p.evaluate(() => { const b = [...document.querySelectorAll("[data-integration-uninstall], [data-integration-remove] button")].find((x) => x.offsetParent !== null); if (b) { b.click(); return true } return false })
        await sleep(450)
        const confirmed = await p.evaluate(() => { const b = document.querySelector("[data-integration-uninstall-confirm]"); if (b) { b.click(); return true } return false })
        await sleep(900)
        const back = await p.evaluate(() => ({ same: window.__same, listing: !!document.querySelector("[data-app-listing]"), notice: document.querySelector("[data-integration-notice]")?.textContent ?? null }))
        expect(off && confirmed && back.same === "kept" && back.listing, "C Disconnect, confirmed, takes it back to the listing without a reload", { off, confirmed, ...back, store })
        expect(errors.length === 0, "no page errors", errors)
        await p.close()
      }
    }
  }
  await browser.close()
} finally {
  rmSync(stubs, { recursive: true, force: true })
}
writeFileSync(join(shots, `${LABEL}-results.json`), JSON.stringify(results, null, 1))
console.log(broken ? `\n${broken} check(s) failed` : "\nall checks passed")
process.exit(broken ? 1 : 0)
