/**
 * ===========================================================================
 *  THE EDITOR'S OPEN, SEVERAL TIMES, AS MEDIANS (round 73)
 * ===========================================================================
 * scripts/check-editor-open-r68.mjs opens the real editor on the real
 * Materia template in headless Chromium (CPU slowed 4x, the server's reads
 * at MBPS) once. This machine is shared, so one open is not a measurement:
 * this runs it RUNS times (default 5) and prints each figure's median and
 * its spread, so a claim about the open is read from medians.
 *
 *   node scripts/check-editor-speed-r73.mjs                 (RUNS=5 CPU=4 MBPS=3)
 *   RUNS=3 MBPS=10 node scripts/check-editor-speed-r73.mjs
 *   EXPECT='{"shown":12000,"longest":2000,"blocking":6000}' node scripts/check-editor-speed-r73.mjs
 */
import { execFileSync } from "node:child_process"
import { createServer } from "node:http"
import { join } from "node:path"
import puppeteer from "puppeteer-core"

/*
  WHAT THE CANVAS'S FRAME KEEPS. The canvas draws the theme in a sandboxed srcdoc frame with no origin
  (compat-canvas.tsx). A script answered "cache for a year" is loaded three times by such a frame and by a plain
  one: Chromium serves the plain frame's second and third loads from its cache and asks the server again every
  time for the sandboxed one. So a theme file's address in the canvas buys no browser copy, and the editor's read
  need not hash a script's text to keep one (round 73, files-revision.ts rowVersion).
*/
{
  const hits = { sandboxed: 0, plain: 0 }
  const srv = createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x")
    if (u.pathname === "/a.js") {
      hits[u.searchParams.get("who")]++
      res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "private, max-age=31536000, immutable", "Access-Control-Allow-Origin": "*" })
      res.end("window.x = 1")
      return
    }
    const frame = (who) => `<script src='http://127.0.0.1:${srv.address().port}/a.js?who=${who}'></script>`
    res.writeHead(200, { "Content-Type": "text/html" })
    res.end(`<!doctype html><iframe sandbox="allow-scripts" srcdoc="${frame("sandboxed")}"></iframe><iframe srcdoc="${frame("plain")}"></iframe>`)
  })
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok))
  const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
  try {
    const page = await browser.newPage()
    for (let i = 0; i < 3; i++) {
      await page.goto(`http://127.0.0.1:${srv.address().port}/`)
      await new Promise((r) => setTimeout(r, 400))
    }
  } finally {
    await browser.close()
    srv.close()
  }
  console.log(`R73 frame cache: a script cached for a year, three loads: the sandboxed frame asked ${hits.sandboxed} times, a plain frame ${hits.plain}`)
}

const RUNS = Number(process.env.RUNS ?? 5)
const one = join(process.cwd(), "scripts/check-editor-open-r68.mjs")
const runs = []
for (let i = 0; i < RUNS; i++) {
  const text = execFileSync(process.execPath, [one], { env: { ...process.env, SETTLE_MS: process.env.SETTLE_MS ?? "4000", PROFILE: "", EXPECT: "" }, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
  const num = (re) => { const m = re.exec(text); return m ? Number(m[1]) : NaN }
  const reads = [...text.matchAll(/ (\d+) KB at /g)].reduce((s, m) => s + Number(m[1]), 0)
  const r = {
    shell: num(/shell (\d+) ms/),
    frame: num(/canvas card (\d+) ms/),
    paint: num(/first canvas paint (\d+) ms/),
    shown: num(/the page shown (\d+) ms/),
    longest: num(/longest task (\d+) ms/),
    blocking: num(/blocking (\d+) ms in all/),
    readKB: reads,
  }
  runs.push(r)
  console.log(`  run ${i + 1}: ${Object.entries(r).map(([k, v]) => `${k} ${v}`).join(", ")}`)
}
const median = (xs) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN }
const keys = Object.keys(runs[0] ?? {})
const med = Object.fromEntries(keys.map((k) => [k, median(runs.map((r) => r[k]))]))
console.log(`\nR73 open, median of ${RUNS} (CPU ${process.env.CPU ?? 4}x, ${process.env.MBPS ?? 3} MB/s): ${keys.map((k) => `${k} ${med[k]}${k === "readKB" ? " KB" : " ms"} (${Math.min(...runs.map((r) => r[k]))} to ${Math.max(...runs.map((r) => r[k]))})`).join(", ")}`)
let broken = 0
if (process.env.EXPECT) {
  const e = JSON.parse(process.env.EXPECT)
  for (const [k, limit] of Object.entries(e)) {
    const ok = med[k] <= limit
    if (!ok) broken++
    console.log(`  ${ok ? "ok  " : "FAIL"}  median ${k} ${med[k]} within ${limit}`)
  }
}
process.exit(broken ? 1 : 0)
