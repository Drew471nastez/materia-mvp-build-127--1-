/**
 * ===========================================================================
 *  START WITH AI, FROM THE WEBSITE PAGE (round 84)
 * ===========================================================================
 * The real Website page (WebsiteBuilderClient through
 * scripts/render-theme-popup-probe.tsx, ?create=1) at 1280 and at 390 (a
 * touch screen), with the create route answered here: the first press is
 * refused after 1.5 s, the second makes the website after 0.8 s.
 *
 * Measured:
 *   LAYOUT   nothing wider than the page, every control of the Start with AI
 *            door inside its card, 44 px targets on a phone
 *   TYPING   the size the box's text is drawn at on a phone (under 16 px a
 *            phone's browser zooms the page when the box is focused)
 *   EXAMPLE  an example over the person's own words asks first, and how far
 *            that question moves what is under it
 *   CREATE   ms from the press to the editor's frame being drawn over the
 *            page, and where the focus is while it is up
 *   REFUSED  the frame goes, the words are still in the box, and the focus
 *            is back in it
 *   MADE     the frame stays up until the editor is opened
 *
 *   node scripts/check-start-screen-r84.mjs      SHOTS=<dir>  JSON=<file>  BUDGET=0 (report only)
 */
import { execFileSync } from "node:child_process"
import { createServer } from "node:http"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { appCss, interFaces } from "./probe-css.mjs"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const root = process.cwd()
const SHOTS = process.env.SHOTS || ""
const BUDGET = process.env.BUDGET !== "0"
if (!existsSync(CHROMIUM)) {
  console.error(`No browser at ${CHROMIUM}. Set CHROMIUM=/path/to/chromium.`)
  process.exit(1)
}
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
let broken = 0
const report = {}
const expect = (ok, what, got) => {
  console.log(`  ${ok ? "ok  " : BUDGET ? "FAIL" : "note"}  ${what}${got === undefined ? "" : `   (${typeof got === "string" ? got : JSON.stringify(got).slice(0, 300)})`}`)
  if (!ok) broken++
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const css = (await appCss(root, join(root, "app/globals.css"))) + "\n" + interFaces(root)
const stubs = join(root, ".wb-probe", "start-screen")
mkdirSync(stubs, { recursive: true })
writeFileSync(join(stubs, "link.jsx"), `import React from "react"
export default function Link({ href, children, prefetch, replace, scroll, ...rest }) {
  return React.createElement("a", { href: String(href), ...rest }, children)
}
export const useLinkStatus = () => ({ pending: false })
`)
writeFileSync(join(stubs, "navigation.js"), `export const usePathname = () => window.location.pathname
export const useRouter = () => ({ push(href) { (window.__pushed = window.__pushed || []).push({ href: String(href), t: performance.now() }) }, replace() {}, refresh() {}, prefetch() {} })
export const useSearchParams = () => new URLSearchParams(window.location.search)
`)
writeFileSync(join(stubs, "toast.js"), `export const useToast = () => ({ toast(t) { (window.__toasts = window.__toasts || []).push(t.title) } })
`)
writeFileSync(join(stubs, "navbar.js"), `export const startNavigationLoading = () => {}
export const NavigationLoadingBar = () => null
`)
const js = join(stubs, "live.js")
execFileSync(
  "npx",
  ["--no-install", "esbuild", join(root, "scripts/render-theme-popup-probe.tsx"), "--bundle", "--format=iife", "--platform=browser", "--jsx=automatic", "--log-level=error", `--outfile=${js}`,
    '--banner:js=var process=globalThis.process||{env:{NODE_ENV:"production"},browser:true,versions:{},platform:"browser",cwd:function(){return "/"},nextTick:function(f){setTimeout(f,0)}};globalThis.process=process;',
    '--define:process.env.NODE_ENV="production"', "--loader:.css=empty", "--loader:.svg=dataurl", "--loader:.png=dataurl",
    `--alias:next/link=${join(stubs, "link.jsx")}`, `--alias:next/navigation=${join(stubs, "navigation.js")}`, `--alias:@/hooks/use-toast=${join(stubs, "toast.js")}`, `--alias:@/components/app/navigation-loading-bar=${join(stubs, "navbar.js")}`, `--alias:@=${root}`],
  { stdio: ["ignore", "ignore", "inherit"] },
)
const script = readFileSync(js)

const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>${css}</style><style>*{box-sizing:border-box}html,body{height:100%;margin:0;overflow:hidden}body{background:#f8f9fa;font-family:Inter,system-ui,sans-serif}#root{height:100dvh}</style>`
let creates = 0
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x")
  if (url.pathname === "/live.js") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end(script) }
  if (url.pathname === "/api/website-builder/themes/create") {
    creates++
    const refuse = creates === 1
    await sleep(refuse ? 1500 : 800)
    res.writeHead(refuse ? 503 : 200, { "content-type": "application/json" })
    return res.end(refuse ? JSON.stringify({ error: "The AI is busy. Try again in a moment." }) : JSON.stringify({ install: { id: "new-1" }, job: { id: "job-1" } }))
  }
  if (url.pathname.startsWith("/api/")) { res.writeHead(404, { "content-type": "application/json" }); return res.end("{}") }
  if (/\.(svg|webp|png|jpg)$/.test(url.pathname) || url.pathname === "/_next/image") { res.writeHead(200, { "content-type": "image/svg+xml" }); return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>') }
  res.writeHead(200, { "content-type": "text/html" })
  res.end(`<!doctype html><html><head>${head}</head><body><div id="root"></div><script src="/live.js"></script></body></html>`)
})
await new Promise((r) => server.listen(0, "127.0.0.1", r))
const origin = `http://127.0.0.1:${server.address().port}`
const browser = await puppeteer.launch({ executablePath: CHROMIUM, headless: true, args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars"] })

const WATCH = String.raw`
(function () {
  var S = window.__start = { press: 0, shell: 0, shellGone: 0, shifts: [] }
  document.addEventListener("click", function (e) { if (e.target && e.target.closest && e.target.closest("[data-start-create]")) { S.press = performance.now(); S.shell = 0; S.shellGone = 0 } }, true)
  new MutationObserver(function () {
    var up = !!document.querySelector("[data-starting-shell]")
    if (up && S.press && !S.shell) S.shell = performance.now() - S.press
    if (!up && S.shell && !S.shellGone) S.shellGone = performance.now() - S.press
  }).observe(document, { childList: true, subtree: true })
  try {
    new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { if (!e.hadRecentInput) S.shifts.push({ t: Math.round(e.startTime), v: e.value }) }) }).observe({ type: "layout-shift" })
  } catch (e) {}
})()
`

try {
  for (const W of [1280, 390]) {
    creates = 0
    const phone = W < 768
    const out = (report[W] = {})
    console.log(`\nTHE START SCREEN at ${W}`)
    const p = await browser.newPage()
    const errors = []
    p.on("pageerror", (e) => errors.push(String(e).slice(0, 200)))
    await p.setViewport({ width: W, height: phone ? 844 : 800, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone })
    await p.evaluateOnNewDocument(WATCH)
    /* A MOUSE. Headless Chromium says it has no fine pointer; at a computer's width the page is told it has one. */
    if (!phone) await p.evaluateOnNewDocument(() => {
      const real = window.matchMedia.bind(window)
      window.matchMedia = (q) => (q === "(pointer: fine)" ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : real(q))
    })
    await p.goto(`${origin}/?create=1`, { waitUntil: "networkidle0", timeout: 60_000 })
    await p.waitForSelector("[data-start-door='ai']")
    await sleep(300)
    const press = (sel) => (phone ? p.tap(sel) : p.click(sel))
    const shot = async (name) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, `start-${W}-${name}.png`) }) }

    const layout = await p.evaluate(() => {
      const door = document.querySelector("[data-start-door='ai']")
      const card = door.parentElement.getBoundingClientRect()
      const inside = (el) => { const r = el.getBoundingClientRect(); return r.left >= card.left - 0.5 && r.right <= card.right + 0.5 }
      const controls = [...door.querySelectorAll("button, textarea")]
      const field = document.getElementById("start-ai-prompt")
      return {
        sideways: document.documentElement.scrollWidth - window.innerWidth,
        outside: controls.filter((c) => !inside(c)).map((c) => (c.textContent || c.id).trim().slice(0, 30)),
        small: controls.filter((c) => c.tagName === "BUTTON" && c.getBoundingClientRect().height < 43.5).map((c) => `${(c.textContent || "").trim().slice(0, 24)} ${Math.round(c.getBoundingClientRect().height)}`),
        font: parseFloat(getComputedStyle(field).fontSize),
        focused: document.activeElement === field,
        top: Math.round(door.getBoundingClientRect().top),
        createVisible: document.querySelector("[data-start-create]").getBoundingClientRect().bottom <= window.innerHeight,
      }
    })
    out.layout = layout
    await shot("1-open")
    expect(layout.sideways <= 0, "nothing is wider than the page", layout.sideways)
    expect(layout.outside.length === 0, "every control of Start with AI is inside its card", layout.outside)
    if (phone) expect(layout.small.length === 0, "every button is a 44 px target on a phone", layout.small)
    if (phone) expect(layout.font >= 16, "the box's text is 16 px on a phone, so focusing it does not zoom the page", layout.font)
    expect(layout.createVisible, "Create is on the first screen", layout.top)

    await press("#start-ai-prompt")
    await p.type("#start-ai-prompt", "A site for my pottery studio in Leeds")
    await sleep(150)
    const before = await p.evaluate(() => ({ at: performance.now(), next: document.querySelector("[data-start-generation]").getBoundingClientRect().top }))
    await press("[data-start-example]")
    await sleep(350)
    const asked = await p.evaluate((b) => ({
      asking: !!document.querySelector("[data-start-ask]"),
      words: document.getElementById("start-ai-prompt").value,
      moved: Math.round(document.querySelector("[data-start-generation]").getBoundingClientRect().top - b.next),
      shift: Math.round(window.__start.shifts.filter((s) => s.t >= b.at).reduce((a, s) => a + s.v, 0) * 10000) / 10000,
    }), before)
    out.example = asked
    await shot("2-example-asks")
    expect(asked.asking && /pottery/.test(asked.words), "an example over the person's own words asks first and keeps them", asked)
    await press("[data-start-ask-keep]")
    await sleep(200)

    await press("[data-start-create]")
    await sleep(400)
    const up = await p.evaluate(() => {
      const shell = document.querySelector("[data-starting-shell]")
      return { ms: Math.round(window.__start.shell), shell: !!shell, focusInShell: !!shell && shell.contains(document.activeElement), active: document.activeElement?.tagName ?? null, step: shell?.querySelector("[data-building-step]")?.textContent ?? null }
    })
    out.create = up
    await shot("3-creating")
    expect(up.shell && up.ms > 0 && up.ms <= 100, "the editor's frame is drawn within 100 ms of the press", up)
    expect(up.focusInShell, "the focus is in the frame while it is up, not on the page under it", up.active)

    await sleep(1700)
    const refused = await p.evaluate(() => {
      const field = document.getElementById("start-ai-prompt")
      return { shell: !!document.querySelector("[data-starting-shell]"), words: field.value, focused: document.activeElement === field, onCreate: !!document.activeElement?.closest?.("[data-start-create]"), active: document.activeElement?.tagName ?? null, toasts: window.__toasts ?? [], create: !document.querySelector("[data-start-create]").disabled }
    })
    out.refused = refused
    await shot("4-refused")
    expect(!refused.shell && /pottery/.test(refused.words), "refused: the frame goes and the words are still in the box", refused)
    expect(refused.toasts.length === 1 && /busy/i.test(refused.toasts[0] ?? ""), "it says why, in the route's words", refused.toasts)
    expect(phone ? refused.onCreate : refused.focused, phone ? "and the focus is back on Create (the box would raise the keyboard over the reason)" : "and the focus is back in the box", refused.active)
    expect(refused.create, "Create can be pressed again")

    await press("[data-start-create]")
    await sleep(2200)
    const made = await p.evaluate(() => ({ shell: !!document.querySelector("[data-starting-shell]"), pushed: (window.__pushed ?? []).map((x) => x.href), ms: Math.round(window.__start.shell) }))
    out.made = made
    expect(made.pushed.length === 1 && /job=job-1/.test(made.pushed[0]), "made: the editor is opened on the new website and its job", made.pushed)
    expect(made.shell, "and the frame stays up until it is there", made.shell)
    expect(errors.length === 0, "nothing thrown", errors)
    await p.close()
  }
} finally {
  await browser.close()
  server.close()
}
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify(report, null, 2))
console.log(broken ? `\n${broken} not as it should be` : "\neverything as it should be")
process.exit(broken && BUDGET ? 1 : 0)
