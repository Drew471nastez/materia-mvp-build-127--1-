/**
 * ===========================================================================
 *  EVERY EMAIL STORELIB SENDS, OPENED AS AN INBOX WOULD
 * ===========================================================================
 * scripts/all-email-samples.ts writes every email (the /admin/emails gallery,
 * every notification type again with long values, every customer
 * notification in a community's or creator's name, and the emails sent
 * outside the engine). This reads each one's markup and opens it in Chromium
 * at a phone's width (375) and an email's usual one (600), in light and in
 * dark, and measures:
 *
 *   markup     tables with inline styles; no flex or grid in a style
 *              attribute (Outlook drops them); no script, event handler,
 *              external stylesheet or web font; a declared language, a
 *              charset and a colour scheme; a column of 600px at most;
 *              under Gmail's 102KB clip
 *   pictures   absolute https, alt text, a stated width or height
 *   links      absolute https, mailto or tel; none empty or "undefined"
 *   text part  there, not HTML, and no "undefined", "NaN" or "[object"
 *              anywhere a reader sees
 *   drawn      nothing wider than the screen at 375 or 600; nothing drawn
 *              past the right edge; every button at least 36px tall and its
 *              words readable on it (4.5:1) in both schemes; every picture
 *              loaded
 *
 * Screenshots of every email at 375 and 600 go to SHOTS_DIR (light), with
 * dark ones at 375.
 *
 *   node scripts/check-all-emails.mjs            all of them
 *   ONLY=long- node scripts/check-all-emails.mjs  the names that start so
 */
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import zlib from "node:zlib"
import puppeteer from "puppeteer-core"

const root = process.cwd()
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium"
if (!existsSync(CHROMIUM)) {
  console.error(`No browser at ${CHROMIUM}.`)
  process.exit(1)
}
const work = join(root, ".all-emails-probe")
const out = process.env.OUT_DIR || join(work, "out")
const shots = process.env.SHOTS_DIR || join(work, "shots")
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })
mkdirSync(shots, { recursive: true })

let broken = 0
let passed = 0
const failures = []
const expect = (name, ok, what, got) => {
  if (ok) {
    passed++
    return
  }
  broken++
  failures.push(`${name}: ${what}${got === undefined ? "" : `   (${JSON.stringify(got).slice(0, 300)})`}`)
}

/* One flat PNG for every picture an email asks for, so a broken image means a broken address, not a missing server. */
function png(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0
    for (let x = 0; x < w; x++) raw.set(rgb, y * (w * 3 + 1) + 1 + x * 3)
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(zlib.crc32(td) >>> 0)
    return Buffer.concat([len, td, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))])
}
const PICTURE = png(96, 96, [180, 140, 100])

writeFileSync(join(work, "server-only.js"), "")
execFileSync(
  "pnpm",
  ["exec", "esbuild", "scripts/all-email-samples.ts", "--bundle", "--platform=node", "--format=esm", "--alias:@=.", `--alias:server-only=${join(work, "server-only.js")}`, `--outfile=${join(work, "samples.mjs")}`, "--log-level=error",
    "--banner:js=import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);"],
  { cwd: root, stdio: "inherit" },
)
execFileSync("node", [join(work, "samples.mjs")], { cwd: root, stdio: "inherit", env: { ...process.env, OUT_DIR: out } })

const index = JSON.parse(readFileSync(join(out, "index.json"), "utf8")).filter((e) => !process.env.ONLY || e.name.startsWith(process.env.ONLY))
const visible = (html) => html.replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, " ")
const JUNK = /\bundefined\b|\bNaN\b|\[object |\{\{\s*[a-z_]+\s*\}\}/

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-gpu"] })
let count = 0
for (const { name } of index) {
  count++
  if (existsSync(join(out, `${name}.error`))) {
    expect(name, false, "the builder threw", readFileSync(join(out, `${name}.error`), "utf8").split("\n")[0])
    continue
  }
  const html = readFileSync(join(out, `${name}.html`), "utf8")
  const text = readFileSync(join(out, `${name}.txt`), "utf8")
  const meta = JSON.parse(readFileSync(join(out, `${name}.json`), "utf8"))

  /* ── The markup ── */
  expect(name, meta.subject && meta.subject.trim().length > 0 && !JUNK.test(meta.subject), "a subject with no undefined in it", meta.subject)
  expect(name, /<table\b/i.test(html), "drawn with tables")
  const inline = [...html.matchAll(/\sstyle="([^"]*)"/gi)].map((m) => m[1])
  const flexy = inline.filter((s) => /display\s*:\s*(inline-)?(flex|grid)\b|\bgrid-template|\bflex(-direction|-wrap)?\s*:/i.test(s))
  expect(name, flexy.length === 0, "no flex or grid in a style attribute (Outlook drops them)", flexy.slice(0, 2))
  expect(name, !/<script\b|\son[a-z]+\s*=\s*["']|javascript:|<link\b[^>]*stylesheet|@import|fonts\.googleapis/i.test(html), "no script, handler, external stylesheet or web font")
  expect(name, /<html[^>]*\slang="[a-z]{2}/i.test(html), "the html says its language")
  expect(name, /<meta[^>]*charset/i.test(html) || /<meta[^>]*content="text\/html; ?charset/i.test(html), "a charset")
  expect(name, /color-scheme/i.test(html), "a colour scheme for dark mode")
  /* The column's own width, in the style attributes (a media query's max-width is a breakpoint, not a width). */
  const widths = inline.flatMap((st) => [...st.matchAll(/(?:^|;)\s*max-width\s*:\s*(\d+)px/gi)].map((m) => Number(m[1])))
  expect(name, widths.length > 0 && Math.max(...widths) <= 600, "a column of 600px at most", widths.length ? Math.max(...widths) : null)
  expect(name, Buffer.byteLength(html) < 102 * 1024, "under Gmail's 102KB clip", Buffer.byteLength(html))
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]).filter((i) => !/\swidth="1"/.test(i))
  const badImgs = imgs.filter((i) => !/\salt="/i.test(i) || !/\ssrc="https:\/\//i.test(i) || !/\s(width|height)="\d+"/i.test(i))
  /* A stated size: a width, or for a store's logo of unknown shape its 40px height alone, which Outlook scales by (lib/emails/brand-mark.ts logoImg). */
  expect(name, badImgs.length === 0, "every picture: https, alt text, a stated size", badImgs.slice(0, 2))
  const hrefs = [...html.matchAll(/\shref="([^"]*)"/gi)].map((m) => m[1].replace(/&amp;/g, "&"))
  const badLinks = hrefs.filter((h) => !/^(https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/|$|\?|#)|mailto:|tel:)/i.test(h) || /undefined|null\b/.test(h))
  expect(name, badLinks.length === 0, "every link absolute https, mailto or tel", badLinks.slice(0, 3))
  expect(name, text.trim().length > 40 && !/<(p|div|table|td|a|br)\b/i.test(text), "a plain text part, not HTML", text.length)
  expect(name, !JUNK.test(text) && !JUNK.test(visible(html)), "nothing reads undefined, NaN or an unfilled field", (text.match(JUNK) || visible(html).match(JUNK) || [])[0])

  /* ── Drawn ── */
  for (const width of [375, 600]) {
    for (const scheme of width === 375 ? ["light", "dark"] : ["light"]) {
      const p = await browser.newPage()
      await p.setViewport({ width, height: 800, deviceScaleFactor: 1 })
      await p.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }])
      await p.setRequestInterception(true)
      p.on("request", (r) => {
        const u = r.url()
        if (u.startsWith("http")) return r.respond({ status: 200, contentType: "image/png", body: PICTURE })
        return r.continue()
      })
      await p.setContent(html, { waitUntil: "load" })
      const m = await p.evaluate(() => {
        const lum = (c) => {
          const v = (c.match(/\d+(\.\d+)?/g) || [0, 0, 0]).slice(0, 3).map((x) => Number(x) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
          return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
        }
        const ratio = (a, b) => {
          const x = lum(a)
          const y = lum(b)
          return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100
        }
        const opaque = (c) => c && c !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(c)
        /* The colour behind an element: its own, or the nearest ancestor's. */
        const fill = (el) => {
          for (let e = el; e; e = e.parentElement) {
            const c = getComputedStyle(e).backgroundColor
            if (opaque(c)) return c
          }
          return "rgb(255, 255, 255)"
        }
        const W = window.innerWidth
        /* Past the right edge: anything seen (it has a size and is not hidden) whose box ends beyond the screen. */
        const past = [...document.body.querySelectorAll("*")]
          .filter((el) => {
            const s = getComputedStyle(el)
            if (s.display === "none" || s.visibility === "hidden" || s.maxHeight === "0px" || s.opacity === "0") return false
            const r = el.getBoundingClientRect()
            return r.width > 0 && r.height > 0 && r.right > W + 1
          })
          .map((el) => `${el.tagName.toLowerCase()}.${el.className || ""} ${Math.round(el.getBoundingClientRect().right)} ${(el.textContent || "").trim().slice(0, 40)}`)
        /* A button: a link with a fill of its own, or the only link in a filled cell. */
        const buttons = [...document.querySelectorAll("a")]
          .filter((a) => {
            if ((a.textContent || "").trim().length === 0) return false
            const own = opaque(getComputedStyle(a).backgroundColor)
            const td = a.closest("td")
            const cell = td && opaque(getComputedStyle(td).backgroundColor) && td.querySelectorAll("a").length === 1 && (td.textContent || "").trim() === (a.textContent || "").trim()
            return own || cell
          })
          .map((a) => {
            const td = a.closest("td")
            const target = opaque(getComputedStyle(a).backgroundColor) ? a : td
            const r = target.getBoundingClientRect()
            return { label: a.textContent.trim().slice(0, 30), h: Math.round(r.height), w: Math.round(r.width), contrast: ratio(getComputedStyle(a).color, fill(a)) }
          })
        const pics = [...document.images].filter((i) => !(i.width <= 1 && i.height <= 1))
        return {
          overflow: document.documentElement.scrollWidth - W,
          past: past.slice(0, 3),
          buttons,
          brokenImages: pics.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.src.slice(0, 90)),
        }
      })
      const tag = `${width} ${scheme}`
      expect(name, m.overflow <= 0, `${tag}: nothing wider than the screen`, m.overflow)
      expect(name, m.past.length === 0, `${tag}: nothing drawn past the right edge`, m.past)
      /* 36px: the campaign product card's small "View product" button is the smallest one drawn on purpose (lib/email-campaigns/blocks.ts size "sm"). */
      const low = m.buttons.filter((b) => b.h < 36)
      expect(name, low.length === 0, `${tag}: every button at least 36px tall`, low)
      const faint = m.buttons.filter((b) => b.contrast < 4.5)
      expect(name, faint.length === 0, `${tag}: every button's words read on it (4.5:1)`, faint)
      expect(name, m.brokenImages.length === 0, `${tag}: every picture loaded`, m.brokenImages)
      /* A photograph to look at; an email too tall for one is measured all the same. */
      try {
        await p.screenshot({ path: join(shots, `${name}-${width}-${scheme}.png`), fullPage: true })
      } catch (e) {
        console.log(`  note  ${name} ${tag}: no screenshot (${String(e.message).slice(0, 60)})`)
      }
      await p.close()
    }
  }
}
await browser.close()

for (const f of failures) console.log(`  FAIL  ${f}`)
console.log(`\n${count} emails, ${passed} checks passed, ${broken} failed. Screenshots in ${shots}`)
process.exit(broken === 0 ? 0 : 1)
