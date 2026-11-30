/**
 * Round 73: Say It Plainly's hero book, measured in Chromium on the template's
 * prerendered preview (public/theme-previews/author-book, written by
 * `npx tsx scripts/build-template-previews.ts author-book`).
 *
 *   node scripts/check-authorbook-book-r73.mjs [outDir]
 *
 * At 1440 and 390 wide: the hero draws the 3D book (Hero Product 2's
 * media_style "book"), the cover is upright and inside its column, the spine
 * shows (projected width), the title and author on the spine are the
 * settings. Hover turns the book a few degrees; with reduced motion it stays
 * still. In the editor, switching the style to Picture puts the plain picture
 * back and switching to video hides the book. With an outDir, screenshots.
 */
import { createRequire } from "node:module"
import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { extname, join, resolve } from "node:path"

const req = createRequire(process.cwd() + "/package.json")
let chromium
try { ({ chromium } = req("playwright")) } catch { ({ chromium } = req("/opt/node22/lib/node_modules/playwright")) }
const OUT = process.argv[2]
const ROOT = resolve("public")
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" }
const server = createServer(async (rq, rs) => {
  let p = decodeURIComponent(rq.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"
  try { const body = await readFile(join(ROOT, p)); rs.writeHead(200, { "content-type": TYPES[extname(p)] ?? "application/octet-stream" }); rs.end(body) } catch { rs.writeHead(404); rs.end() }
})
await new Promise((r) => server.listen(0, r))
const URL = `http://127.0.0.1:${server.address().port}/theme-previews/author-book/index.html`
const b = await chromium.launch()
let failed = 0
const check = (label, ok, info) => { if (!ok) failed++; console.log(`${ok ? "ok  " : "FAIL"} ${label}${info === undefined ? "" : " " + JSON.stringify(info)}`) }
const measure = (p) => p.evaluate(() => {
  const m = document.querySelector(".hp2__media"), mb = m.getBoundingClientRect(), r = (el) => el.getBoundingClientRect()
  const cover = r(m.querySelector("picture")), spine = r(m.querySelector(".hp2__book-spine"))
  return { book: m.hasAttribute("data-hp2-book"), media: [Math.round(mb.width), Math.round(mb.height)], cover: [Math.round(cover.width), Math.round(cover.height)], inside: cover.left >= mb.left - 1 && cover.right <= mb.right + 1 && cover.top >= mb.top - 1 && cover.bottom <= mb.bottom + 1 && spine.left >= mb.left - 1, spine: Math.round(spine.width * 10) / 10, title: m.querySelector(".hp2__book-title").textContent, author: m.querySelector(".hp2__book-author").textContent, transform: getComputedStyle(m.querySelector(".hp2__book-body")).transform }
})
for (const [w, h] of [[1440, 900], [390, 844]]) {
  for (const reduce of [false, true]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, reducedMotion: reduce ? "reduce" : "no-preference" })
    const p = await ctx.newPage(); const errors = []; p.on("pageerror", (e) => errors.push(e.message))
    await p.goto(URL, { waitUntil: "networkidle" }); await p.waitForTimeout(600)
    const at = await measure(p), tag = `${w}${reduce ? " reduced motion" : ""}`
    if (!reduce) {
      check(`${tag}: the hero draws the 3D book`, at.book, at.media)
      check(`${tag}: the cover is upright, about 2:3, and inside its column`, at.inside && at.cover[1] / at.cover[0] > 1.5 && at.cover[1] / at.cover[0] < 2, at.cover)
      check(`${tag}: the spine shows`, at.spine >= (w > 700 ? 12 : 7), at.spine)
      check(`${tag}: title and author on the spine`, at.title === "Say it plainly." && at.author === "Hanna Reyes")
      check(`${tag}: no script errors`, errors.length === 0, errors)
      if (OUT) await p.screenshot({ path: join(OUT, `authorbook-${w}.png`) })
    }
    if (w > 700) {
      const box = await p.locator(".hp2__media").boundingBox()
      await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.waitForTimeout(1000)
      const hover = await measure(p)
      check(`${tag}: hover ${reduce ? "leaves the book still" : "turns the book a little"}`, reduce ? hover.transform === at.transform : hover.transform !== at.transform)
    }
    if (w > 700 && !reduce) {
      const change = async (patch) => { await p.evaluate((patch) => { const r = document.querySelector("[data-hero-product-two]"); r.dataset.hp2Settings = JSON.stringify({ ...JSON.parse(r.dataset.hp2Settings), ...patch }); window.dispatchEvent(new Event("resize")) }, patch); await p.waitForTimeout(400); return measure(p) }
      const pic = await change({ media_style: "image" })
      check("editor: Picture puts the plain picture back at full size", !pic.book && pic.cover[1] === pic.media[1], pic.cover)
      const again = await change({ media_style: "book", book_title: "Another title", book_author: "A. Writer" })
      check("editor: back to 3D book, the spine follows the settings", again.book && again.title === "Another title" && again.author === "A. Writer")
      const video = await change({ bg_type: "video" })
      check("editor: a video hides the book", !video.book)
    }
    await ctx.close()
  }
}
await b.close(); server.close()
console.log(failed ? `${failed} failed` : "all passed")
process.exitCode = failed ? 1 : 0
