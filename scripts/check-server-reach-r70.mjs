/**
 * ===========================================================================
 *  ROUND 70: "CANNOT REACH THE SERVER", MEASURED IN CHROMIUM
 * ===========================================================================
 * The real components/native-auth-gate.tsx, bundled with esbuild (React,
 * lib/net/reconnect, lib/auth/*), with next/navigation and the Supabase
 * browser client stubbed, in headless Chromium. The network is stubbed in
 * the page: getSession (a renewal that fails, hangs or answers), GET
 * /api/auth/state (503, offline, signed in), navigator.onLine with its
 * online event, the tab hidden and shown, /auth/sync-session landing back.
 *
 *   dropped        one renewal request fails, the next works
 *   slow           the first renewal takes 18s (weak network)
 *   auth503        Supabase answers 503 for 10s
 *   offlineOnline  offline for 12s, then online
 *   hiddenVisible  Supabase down 20s, the tab hidden from 2s to 25s
 *   softRefresh    a router.refresh answered "could not tell" for 8s
 *   longOutage     five minutes down (Playwright's clock), then up
 *
 * For each: when the full screen showed (null: never), when the short
 * Reconnecting line showed, when the page was back, and the screen's report.
 *
 *   node scripts/check-server-reach-r70.mjs [scenario ...]
 *   GATE=<path to another copy of the gate's worktree> to measure that copy
 */
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createRequire } from "node:module"
const require = createRequire(import.meta.url)
const fs = { readFileSync, writeFileSync }
const { chromium } = require(process.env.PLAYWRIGHT || "playwright")
const esbuild = require("esbuild")
const ROOT = process.env.GATE || process.cwd()
const dir = mkdtempSync(join(tmpdir(), "reach-r70-"))
mkdirSync(join(dir, "stubs"))
writeFileSync(join(dir, "harness.tsx"), "import { createRoot } from \"react-dom/client\"\nimport { useEffect, useState } from \"react\"\nimport { NativeAuthGate } from \"@/components/native-auth-gate\"\nconst w = window as any\nfunction App() {\n  // __mode: \"recover\" (server could not tell: requireAuth) or \"ok\" (server answered: normal page)\n  // \"soft\": first draws ok, then a router.refresh answers \"could not tell\"\n  const [requireAuth, setRequireAuth] = useState(w.__mode === \"recover\")\n  const [ver, setVer] = useState(0)\n  useEffect(() => {\n    if (w.__mode !== \"soft\") return\n    w.__onRefresh = () => { const up = w.__serverUp(); w.__log(\"refresh-answer\", up ? \"ok\" : \"could not tell\"); setRequireAuth(!up); setVer((v: number) => v + 1) }\n    setTimeout(() => w.__router.refresh(), 500)\n  }, [])\n  return (\n    <NativeAuthGate requireAuth={requireAuth} loadingFallback={<div data-cold>Loading shell</div>}>\n      {requireAuth ? <div id=\"bare\">bare page</div> : <div id=\"page\">PAGE OK {ver}</div>}\n    </NativeAuthGate>\n  )\n}\ncreateRoot(document.getElementById(\"root\")!).render(<App />)\n")
writeFileSync(join(dir, "stubs/navigation.ts"), "const w = window as any\nexport function useRouter() {\n  return w.__router ??= {\n    replace: (p: string) => { w.__log(\"router.replace\", p); w.__replaced = p },\n    push: (p: string) => { w.__log(\"router.push\", p) },\n    refresh: () => { w.__log(\"router.refresh\"); w.__onRefresh?.() },\n    prefetch: () => {},\n    back: () => {},\n  }\n}\nexport function usePathname() { return location.pathname }\nexport function useSearchParams() { return new URLSearchParams(location.search) }\n")
writeFileSync(join(dir, "stubs/supabase-client.ts"), "export function createClient() {\n  return { auth: { getSession: () => (window as any).__getSession() } }\n}\nexport const isNativePlatform = () => false\n")
const built = await esbuild.build({
  entryPoints: [join(dir, "harness.tsx")], bundle: true, format: "iife", jsx: "automatic", write: false, logLevel: "error",
  define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_SUPABASE_URL": '"https://abcd.supabase.co"' },
  alias: { "next/navigation": join(dir, "stubs/navigation.ts"), "@/lib/supabase/client": join(dir, "stubs/supabase-client.ts"), "@": ROOT },
  nodePaths: [join(ROOT, "node_modules")],
})
const bundle = built.outputFiles[0].text
rmSync(dir, { recursive: true, force: true })
const SCEN = {
  dropped:        { firstMode: "recover", dropFirst: 1, serverUpAt: 0, watch: Number(process.env.W || 20000) },
  slow:           { firstMode: "recover", latency: [18000, 300], serverUpAt: 0, watch: 30000 },
  auth503:        { firstMode: "recover", authDownUntil: 10000, serverUpAt: 10000, status: 503, watch: 30000 },
  offlineOnline:  { firstMode: "recover", offline: [0, 12000], serverUpAt: 0, watch: 30000 },
  hiddenVisible:  { firstMode: "recover", authDownUntil: 20000, serverUpAt: 20000, hidden: [2000, 25000], watch: 45000 },
  softRefresh:    { firstMode: "soft", authDownUntil: 8000, serverUpAt: 8000, watch: 30000 },
  outageShot:     { firstMode: "recover", authDownUntil: 1e9, serverUpAt: 1e9, watch: 34000 },
  longOutage:     { firstMode: "recover", authDownUntil: 300000, serverUpAt: 300000, watch: 420000, fake: true },
}
const INIT = (cfg) => `(() => {
  const cfg = ${JSON.stringify(cfg)}
  if (!localStorage.getItem("__t0")) { localStorage.setItem("__t0", String(Date.now())); localStorage.setItem("__first", "1") } else localStorage.setItem("__first", "0")
  const t0 = Number(localStorage.getItem("__t0"))
  document.cookie = "sb-abcd-auth-token=base64-x; path=/"
  const t = () => Date.now() - t0
  const log = (k, v) => { const a = JSON.parse(localStorage.getItem("__log") || "[]"); a.push([Math.round(t()), k, v ?? null]); localStorage.setItem("__log", JSON.stringify(a)) }
  window.__log = log
  const offline = () => cfg.offline && t() >= cfg.offline[0] && t() < cfg.offline[1]
  const authDown = () => offline() || t() < (cfg.authDownUntil || 0)
  window.__serverUp = () => !offline() && t() >= (cfg.serverUpAt || 0)
  window.__mode = localStorage.getItem("__first") === "1" ? cfg.firstMode : (window.__serverUp() ? "ok" : "recover")
  log("document", window.__mode)
  Object.defineProperty(Navigator.prototype, "onLine", { get: () => !offline(), configurable: true })
  if (cfg.offline) { const end = cfg.offline[1] - t(); if (end > 0) setTimeout(() => { log("event", "online"); window.dispatchEvent(new Event("online")) }, end) }
  if (cfg.hidden) {
    const hid = () => t() >= cfg.hidden[0] && t() < cfg.hidden[1]
    Object.defineProperty(Document.prototype, "visibilityState", { get: () => hid() ? "hidden" : "visible", configurable: true })
    Object.defineProperty(Document.prototype, "hidden", { get: () => hid(), configurable: true })
    for (const at of cfg.hidden) { const d = at - t(); if (d > 0) setTimeout(() => { log("event", "visibility " + document.visibilityState); document.dispatchEvent(new Event("visibilitychange")) }, d) }
  }
  let calls = Number(localStorage.getItem("__calls") || "0")
  const session = { access_token: "a.b.c", refresh_token: "r1", expires_at: 9999999999, user: { id: "u1" } }
  window.__getSession = () => new Promise((res) => {
    const n = calls++; localStorage.setItem("__calls", String(calls))
    const lat = cfg.latency ? (n === 0 ? cfg.latency[0] : cfg.latency[1]) : 250
    setTimeout(() => {
      const fail = authDown() || (cfg.dropFirst && n < cfg.dropFirst)
      log("getSession", fail ? "network error" : "session")
      res(fail ? { data: { session: null }, error: { name: "AuthRetryableFetchError", status: cfg.status || 0, message: "Failed to fetch" } } : { data: { session }, error: null })
    }, lat)
  })
  const real = window.fetch
  window.fetch = (u, init) => {
    const url = String(u)
    if (url.includes("/api/client-errors")) { log("report", JSON.parse(init.body).message); return Promise.resolve(new Response(null, { status: 204 })) }
    if (url.includes("/api/auth/state")) return new Promise((res, rej) => setTimeout(() => {
      if (offline()) { log("auth/state", "offline"); return rej(new TypeError("Failed to fetch")) }
      const up = window.__serverUp(); log("auth/state", up ? "authenticated" : "503")
      res(up ? new Response(JSON.stringify({ state: "authenticated" }), { status: 200 }) : new Response("{}", { status: 503 }))
    }, 200))
    return real(u, init)
  }
  addEventListener("pagehide", () => log("unload"))
  const seen = {}
  const watch = () => {
    const now = {
      stuck: !!document.querySelector("[data-auth-stuck]"),
      notice: !!document.querySelector("[data-reconnecting]"),
      page: !!document.querySelector("#page"),
      bare: !!document.querySelector("#bare"),
      cold: !!document.querySelector("[data-cold]"),
    }
    for (const k in now) if (now[k] !== seen[k]) { seen[k] = now[k]; log(k, now[k]) }
  }
  new MutationObserver(watch).observe(document, { subtree: true, childList: true, attributes: true })
})()`
;(async () => {
  const browser = await chromium.launch()
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCEN)
  const out = {}
  for (const name of names) {
    const cfg = SCEN[name]
    const vw = Number(process.env.VW || 1280)
    const ctx = await browser.newContext({ viewport: { width: vw, height: vw < 500 ? 844 : 800 }, deviceScaleFactor: 2 })
    const page = await ctx.newPage()
    page.on("pageerror", (e) => console.log("pageerror", e.message.slice(0, 200)))
    if (cfg.fake) await page.clock.install()
    await page.addInitScript(INIT(cfg))
    await page.route("https://h.test/**", async (route) => {
      const req = route.request()
      if (req.url().includes("/auth/sync-session")) return route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html><body><div id=\"root\"></div><script src=\"/gate.js\"></script></body></html>" })
      if (req.url().endsWith("/gate.js")) return route.fulfill({ status: 200, contentType: "text/javascript", body: bundle })
      return route.fulfill({ status: 200, contentType: "text/html", body: '<!doctype html><html><body><div id="root"></div><script src="/gate.js"></script></body></html>' })
    })
    await page.goto("https://h.test/app")
    if (cfg.fake) {
      for (let s = 0; s < cfg.watch; s += 1000) {
        await page.clock.runFor(1000).catch(() => {}); await page.waitForTimeout(5)
        /* The fake clock starts over in a new document: the first document's end is the measurement. */
        const left = await page.evaluate(() => (localStorage.getItem("__log") || "").includes('"unload"')).catch(() => true)
        if (left) break
      }
    } else if (process.env.SHOT_AT) {
      await page.waitForTimeout(Number(process.env.SHOT_AT))
      await page.addStyleTag({ content: process.env.GATE_CSS ? fs.readFileSync(process.env.GATE_CSS, "utf8") : "" })
      await page.addStyleTag({ content: "body{margin:0;background:#f8f9fa;font:14px Inter,system-ui,sans-serif} #page{padding:24px;color:#1a1a2e}" }).catch(() => {})
      await page.screenshot({ path: process.env.SHOT })
    } else await page.waitForTimeout(cfg.watch)
    const log = await page.evaluate(() => JSON.parse(localStorage.getItem("__log") || "[]")).catch((e) => [["err", String(e)]])
    const first = (k, v = true) => (log.find((e) => e[1] === k && e[2] === v) || [null])[0]
    const stuckAt = first("stuck"), pageAt = log.filter((e) => e[1] === "page" && e[2] === true).map((e) => e[0])
    out[name] = { screenShownAt: stuckAt, reconnectingNoticeAt: first("notice"), pageAt, bareAt: first("bare"), leftAt: (log.find((e) => e[1] === "unload") || [null])[0], reports: log.filter((e) => e[1] === "report").map((e) => e[2]), documents: log.filter((e) => e[1] === "document").length, tries: log.filter((e) => e[1] === "auth/state" || e[1] === "getSession").length }
    if (process.env.VERBOSE) console.log(name, JSON.stringify(log))
    console.log(name.padEnd(14), JSON.stringify(out[name]))
    await ctx.close()
  }
  await browser.close()
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(out, null, 1))
})()
