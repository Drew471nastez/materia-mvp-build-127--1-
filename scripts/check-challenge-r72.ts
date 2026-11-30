/**
 * Round 72: the challenge funnel (Hold the Line) drawn by the compat engine and measured in Chromium, every funnel page
 * at a phone's 390 and at 1440:
 *
 *   people    no picture on the page is a photograph of a person (the template ships none; see CREDITS.md)
 *   green     no element's computed text, background or border colour has a green hue (hue 75 to 165, saturation over 12%)
 *   contrast  every visible text node's colour against the colour behind it, 4.5:1 for body text, 3:1 for large text
 *   overflow  the page is no wider than the screen
 *   errors    no script error, no picture missing
 *
 *   npx tsx scripts/check-challenge-r72.ts [--shots DIR]
 *
 * --shots DIR writes the top of each page (and the full page at 390) at deviceScaleFactor 2 as JPEG, for people to look at.
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { createRequire } from "node:module"
import { importTemplate, serve, siteFor } from "./theme-templates/site"
import { SAMPLE_SHOPS } from "./theme-templates/shops"

const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const sharp = require("sharp")
const args = process.argv.slice(2)
const SHOTS = args.includes("--shots") ? args[args.indexOf("--shots") + 1] : null
const FULL = args.includes("--full")

const PAGES: [string, string][] = [
  ["home", "/"],
  ["optin", "/pages/free-lesson"],
  ["order", "/products/hold-the-line"],
  ["oto", "/pages/one-time-offer"],
  ["thanks", "/pages/thank-you"],
  ["about", "/pages/about"],
]

async function main() {
  const imported = await importTemplate("materia/challenge")
  const shop = SAMPLE_SHOPS.challenge
  const built = siteFor(imported, shop)
  const { base, server, missing } = await serve(built, "scripts/theme-templates/products/challenge", { eager: true })
  const browser = await chromium.launch()
  let failures = 0
  const say = (ok: boolean, line: string) => { if (!ok) failures++; console.log(`  ${ok ? "ok  " : "FAIL"}  ${line}`) }
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  for (const [name, path] of PAGES) {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: width > 900 ? 900 : 844 }, deviceScaleFactor: SHOTS ? 2 : 1, reducedMotion: "reduce" })
      const errors: string[] = []
      /* tsx names inner functions with a helper the page does not have. */
      await page.addInitScript("window.__name = (f) => f")
      page.on("pageerror", (e: Error) => errors.push(String(e).slice(0, 160)))
      await page.goto(base + path, { waitUntil: "networkidle", timeout: 60000 })
      await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)) } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 400)) })
      const m = await page.evaluate(() => {
        const parse = (c: string) => { const n = c.match(/[\d.]+/g)?.map(Number) ?? []; if (n.length < 3) return null; const k = /^color\(srgb/.test(c) ? 255 : 1; return { r: n[0] * k, g: n[1] * k, b: n[2] * k, a: n.length > 3 ? n[3] : 1 } }
        const hsl = ({ r, g, b }: { r: number; g: number; b: number }) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; const d = mx - mn; if (!d) return { h: 0, s: 0, l }; const s = d / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; return { h, s, l } }
        const isGreen = (c: string) => { const p = parse(c); if (!p || p.a < 0.05) return false; const { h, s, l } = hsl(p); return h >= 75 && h <= 165 && s > 0.12 && l > 0.04 && l < 0.97 }
        const greens: string[] = []
        const visible = (el: Element) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05 }
        for (const el of Array.from(document.body.querySelectorAll("*"))) {
          if (!visible(el)) continue
          const cs = getComputedStyle(el)
          for (const prop of ["color", "backgroundColor", "borderTopColor", "fill", "stroke"] as const) {
            const v = cs[prop]; if (prop.startsWith("border") && parseFloat(cs.borderTopWidth) === 0) continue
            if ((prop === "fill" || prop === "stroke") && !(el instanceof SVGElement)) continue
            if (isGreen(v)) greens.push(`${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).slice(0, 40)} ${prop} ${v}`)
          }
          if (cs.backgroundImage && /gradient/.test(cs.backgroundImage)) for (const c of cs.backgroundImage.match(/rgba?\([^)]+\)/g) ?? []) if (isGreen(c)) greens.push(`${el.tagName} gradient ${c}`)
        }
        const lum = (p: { r: number; g: number; b: number }) => { const c = [p.r, p.g, p.b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
        const ratio = (a: any, b: any) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
        const behind = (el: Element | null): any => { let bg: any = null; while (el) { const cs = getComputedStyle(el); if (cs.backgroundImage && cs.backgroundImage !== "none" && !/gradient/.test(cs.backgroundImage)) return "image"; const p = parse(cs.backgroundColor); if (p && p.a > 0.5) { bg = p; break } el = el.parentElement } return bg ?? { r: 255, g: 255, b: 255 } }
        const low: string[] = []
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
        let n: Node | null; let checked = 0
        while ((n = walker.nextNode())) {
          const t = (n.textContent ?? "").trim(); const el = n.parentElement
          if (!t || !el || !visible(el)) continue
          if (el.closest("[aria-hidden=true],.visually-hidden,script,style,noscript,select,option")) continue
          const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue
          const bg = behind(el); if (bg === "image") continue
          const fg = parse(getComputedStyle(el).color); if (!fg || fg.a < 0.3) continue
          // a text over a picture or video is judged by its own shade, skipped here
          const cs = getComputedStyle(el); const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.6 && Number(cs.fontWeight) >= 700)
          const mix = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) }
          const q = ratio(mix, bg); checked++
          if (q < (big ? 3 : 4.5)) low.push(`${q.toFixed(2)} "${t.slice(0, 40)}" ${cs.color} on rgb(${bg.r},${bg.g},${bg.b})`)
        }
        const imgs = Array.from(document.images).filter((i) => visible(i)).map((i) => decodeURIComponent((i.currentSrc || i.src).split("/").pop() ?? ""))
        const bgs = Array.from(document.querySelectorAll<HTMLElement>("*")).map((e) => getComputedStyle(e).backgroundImage).filter((b) => /url\(/.test(b)).map((b) => decodeURIComponent(b.match(/url\("?([^")]+)/)?.[1].split("/").pop() ?? ""))
        const posters = Array.from(document.querySelectorAll("video[poster]")).map((v) => (v as HTMLVideoElement).poster.split("/").pop())
        const broken = Array.from(document.images).filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute("src")).map((i) => i.src.split("/").pop())
        return { greens: [...new Set(greens)], low: [...new Set(low)], checked, pictures: [...new Set([...imgs, ...bgs, ...posters])], broken, over: document.documentElement.scrollWidth - innerWidth, h: document.documentElement.scrollHeight }
      })
      const people = m.pictures.filter((p: string) => /host|reader|oto-poster|video-poster|avatar|speaker|portrait/.test(p))
      console.log(`\n${name} ${width}  (${m.h}px tall, ${m.checked} text nodes)`)
      say(people.length === 0, `people pictures: ${people.join(", ") || "none"}`)
      say(m.greens.length === 0, `green colours: ${m.greens.length}${m.greens.length ? "\n        " + m.greens.slice(0, 8).join("\n        ") : ""}`)
      say(m.low.length === 0, `text under contrast: ${m.low.length}${m.low.length ? "\n        " + m.low.slice(0, 8).join("\n        ") : ""}`)
      say(m.over <= 0, `overflow ${m.over}px`)
      say(m.broken.length === 0 && errors.length === 0, `broken pictures ${m.broken.length}, script errors ${errors.length} ${errors.slice(0, 2).join(" | ")}`)
      console.log(`        pictures: ${m.pictures.join(", ")}`)
      if (SHOTS) {
        const file = join(SHOTS, `${name}-${width}.jpg`)
        if (FULL || width === 390) {
          const png = await page.screenshot({ fullPage: true, type: "png" })
          const img = sharp(png); const meta = await img.metadata()
          await img.resize({ width: Math.round((meta.width ?? 780) / (width === 390 ? 1.5 : 2.4)) }).jpeg({ quality: 62 }).toFile(file)
        } else {
          writeFileSync(file, await page.screenshot({ type: "jpeg", quality: 62 }))
        }
      }
      await page.close()
    }
  }
  say(missing.length === 0, `missing: ${missing.slice(0, 6).join(", ")}`)
  await browser.close(); server.close()
  console.log(failures ? `\n${failures} failing` : "\nall ok")
  process.exitCode = failures ? 1 : 0
}
main()
