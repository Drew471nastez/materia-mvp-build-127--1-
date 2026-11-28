/**
 * ===========================================================================
 *  EVERY SECTION'S DEFAULT STATE: SOMETHING TO SEE, AND WORDS YOU CAN READ (round 71)
 * ===========================================================================
 *   npx tsx scripts/check-section-defaults-r71.ts
 *     TEMPLATES=default,soundpacks   which Materia templates (default: a light, a dark and two with
 *                                    schemes of their own: default, soundpacks, notionsite, newleaf)
 *     MODE=library|canvas            library: every card as Add a section draws it (sheetDocument +
 *                                    sectionMarkup, the theme made with the library's address rules).
 *                                    canvas: every section added, one under another, to a real page of
 *                                    the theme drawn whole (drawPage, the canvas's address rules), so
 *                                    each lands on the page's own background. Default: both.
 *     OUT=<file>                     the counts as JSON
 *     SHOTS=<dir>                    a screenshot of each failing card (SHOT_TYPES=<regex> to pick)
 *
 * The owner (round 71): sections added from the library show white words on
 * white (Margin's About: eyebrow and heading invisible until selected), and
 * some draw nothing at all (Studio hero a grey card, Boutique Rail an empty
 * rail, "Templates that stay tidy" empty below its buttons, Logo row empty).
 * This counts, per section preset:
 *
 *   faint    a visible run of words whose colour, composited with its opacity
 *            over what is really painted behind it (elementsFromPoint, down to
 *            the first opaque fill; skipped over a picture or video), is below
 *            3:1 contrast
 *   blank    the card's pixels are near uniform (under 0.6% of them differ
 *            from its main colour by more than a little) and it has no
 *            words that can be read (a divider's one word is a divider)
 *   hollow   one uniform band, with nothing in it, is over 55% of the card's
 *            height and over 320px (a section whose content never arrived)
 *
 *   named    (library) a section with nothing to see inline once its card
 *            is filled (an overlay that opens on a click, a popup): the
 *            library shows its own named card instead (PreviewFallback), as
 *            PreviewSheet decides (somethingToSee). Counted, not failed.
 *
 * Each card is filled as the library fills it (LIBRARY_FILL_PARTS: its styles
 * kept to its box, what a script would reveal shown), on the library's page
 * (libraryPage) and ground (libraryCardBackground).
 *
 * Exits 1 when any section is faint, blank or hollow.
 */
import { mkdirSync, readdirSync, existsSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer, { type Page } from "puppeteer-core"
import sharp from "sharp"
import { importTemplate, serve, siteFor, type ImportedTemplate } from "./theme-templates/site"
import { drawPage, themeOfInstall, withoutScripts, type StoredSection } from "../lib/storelib-theme/compat/page"
import { assetAddresses, templateOfPage } from "../lib/storelib-theme/compat/install"
import type { CompatPage, CompatTheme } from "../lib/storelib-theme/compat/theme"
import { sheetDocument, sectionMarkup, previewSectionFor, libraryThemeOptions, libraryCardBackground, libraryPage, LIBRARY_FILL_PARTS } from "../components/website-builder/compat/compat-section-preview"
import type { SectionSchema } from "../lib/website-builder/types"
import { shopImageName } from "../lib/website-builder/picture-address"

/* The library's own fill, handed to the page as it is written (compat-section-preview.tsx). */
const P = LIBRARY_FILL_PARTS
const FILL_SCRIPT = `globalThis.__name = globalThis.__name || ((f) => f);
const ROOT_SELECTOR = ${P.ROOT_SELECTOR}; const MOTION_NAME = ${P.MOTION_NAME};
${P.splitSelectors.toString()}
${P.retarget.toString()}
${P.keepStyleTo.toString()}
${P.keepStylesInside.toString()}
${P.showRevealed.toString()}
${P.somethingToSee.toString()}
window.__r71fill = (w, k) => { keepStylesInside(w, k); showRevealed(w) };
window.__r71shows = (w) => { const root = w.querySelector(".shopify-section") || w; const own = Math.max(w.offsetHeight, root.offsetHeight); const h = Math.ceil(own > 8 ? own : w.scrollHeight); return h > 8 && somethingToSee(root) };`
const ROOT = "theme-packages/materia/templates"
const ALL = readdirSync(ROOT).filter((d) => existsSync(join(ROOT, d, "config")))
const TEMPLATES = process.env.TEMPLATES === "all" ? ALL : (process.env.TEMPLATES ?? "default,soundpacks,notionsite,newleaf").split(",")
const MODES = (process.env.MODE ?? "library,canvas").split(",") as ("library" | "canvas")[]
const WIDTH = 1200
const HEIGHT = 800

/* The canvas's page: the builder's, with the theme told it is the website (compat-canvas.tsx). The library's is its own (libraryPage). */
const canvasPage: CompatPage = {
  template: templateOfPage("home").template,
  path: "/",
  designMode: true,
  themeDesignMode: false,
  host: "",
  products: [],
  collections: [],
  menus: {},
  shop: { name: "My store", currency: "USD", moneyFormat: "${{amount}}" },
  product: null,
  collection: null,
  search: null,
  pageObject: null,
  groups: { header: [], footer: [] },
} as unknown as CompatPage

function themeFor(t: ImportedTemplate, mode: "library" | "canvas"): CompatTheme {
  const rows = t.files
  const media = assetAddresses(rows)
  if (mode === "library") return themeOfInstall(rows, t.theme.settings, libraryThemeOptions("probe", rows, () => "probe"))
  return themeOfInstall(rows, t.theme.settings, {
    assetUrl: (name) => media[name] ?? `/api/site-theme/assets/probe/probe/${encodeURIComponent(name)}`,
    assetText: (name) => rows[`shopify/assets/${name}`] ?? null,
    imageUrl: (v) => (/^https?:\/\//.test(v) || v.startsWith("/") ? v : media[shopImageName(v) ?? ""] ?? ""),
  })
}

type Addable = { type: string; preset: number; name: string; schema: SectionSchema }
/** Every section a creator can add, and each of its presets: what the library lists. */
export function addable(theme: CompatTheme, rows: Record<string, string>): Addable[] {
  const types = new Set<string>()
  for (const path of Object.keys(rows)) {
    const m = path.match(/^(?:shopify\/)?sections\/([^/]+)\.(?:liquid|storelib)$/)
    if (m) types.add(m[1])
  }
  const out: Addable[] = []
  for (const type of [...types].sort()) {
    const schema = theme.schemaOf("sections", type) as unknown as SectionSchema & { presets?: { name?: string }[] }
    const presets = schema.presets ?? []
    presets.forEach((p, i) => out.push({ type, preset: i, name: String(p?.name ?? schema.name ?? type), schema }))
  }
  return out
}

type Faint = { text: string; ratio: number; fg: string; bg: string }
type Measured = { key: string; name: string; faint: Faint[]; height: number; checked: number; unknown: number }
type Verdict = Measured & { blank: boolean; hollow: boolean; spread: number; band: number; fallback: boolean }

/** In the page: each card's words, against what is painted under them. */
async function measure(tab: Page, selector: string, names: string[], base: string): Promise<Measured[]> {
  return tab.evaluate(
    async (sel: string, names: string[], base: string, dbgSrc: string) => {
      const dbg = dbgSrc ? new RegExp(dbgSrc) : null
      type RGBA = [number, number, number, number]
      const parse = (c: string): RGBA | null => {
        const srgb = c.match(/color\(srgb\s+([^)]+)\)/)
        if (srgb) {
          const q = srgb[1].split(/[\s/]+/).filter(Boolean).map(Number)
          return [q[0] * 255, q[1] * 255, q[2] * 255, q.length > 3 ? q[3] : 1]
        }
        const m = c.match(/rgba?\(([^)]+)\)/)
        if (!m) return null
        const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number)
        return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]
      }
      const over = (top: RGBA, under: RGBA): RGBA => {
        const a = top[3] + under[3] * (1 - top[3])
        if (a === 0) return [255, 255, 255, 0]
        return [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a) as RGBA
      }
      const lum = (c: RGBA) => {
        const f = (v: number) => {
          v /= 255
          return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2])
      }
      const ratio = (a: RGBA, b: RGBA) => {
        const x = lum(a)
        const y = lum(b)
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
      }
      const probe = document.createElement("i")
      probe.style.color = base === "body" ? "#fff" : base
      document.body.appendChild(probe)
      const given = parse(getComputedStyle(probe).color) ?? [255, 255, 255, 1]
      probe.remove()
      const pageBase: RGBA = base === "body" ? (() => {
        const b = parse(getComputedStyle(document.body).backgroundColor)
        const h = parse(getComputedStyle(document.documentElement).backgroundColor)
        let c: RGBA = [255, 255, 255, 1]
        if (h && h[3] > 0) c = over(h, c)
        if (b && b[3] > 0) c = over(b, c)
        return c
      })() : given
      const opacityOf = (el: Element) => {
        let o = 1
        for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity)
        return o
      }
      const shown = (el: Element) => {
        for (let e: Element | null = el; e; e = e.parentElement) {
          const cs = getComputedStyle(e)
          if (cs.display === "none" || cs.visibility === "hidden") return false
        }
        return true
      }
      /** What is painted under a point, from `el` down: a colour, or null where a picture or a gradient image is under it. */
      let pseudoGrounds: RGBA[] = []
      const under = (el: Element, x: number, y: number): RGBA[] | null => {
        pseudoGrounds = []
        const stack = document.elementsFromPoint(x, y)
        /* The words' own box must be what is hit there: one cut away (a slide off its track) or under another is not seen. */
        let i = stack.indexOf(el)
        if (i < 0) i = stack.findIndex((s) => el.contains(s))
        if (i < 0) return null
        /* Covered: a box with a fill or a picture painted over the words (another slide's on top): not what is seen. */
        for (const a of stack.slice(0, i)) {
          if (a.contains(el)) continue
          const tag = a.localName
          if (tag === "img" || tag === "video" || tag === "canvas" || tag === "picture") return null
          const ac = parse(getComputedStyle(a).backgroundColor)
          if (ac && ac[3] * opacityOf(a) >= 0.9) return null
        }
        let layers: RGBA[] = []
        for (const s of stack.slice(i)) {
          const tag = s.localName
          if (tag === "img" || tag === "video" || tag === "canvas" || tag === "iframe" || tag === "picture") return null
          if (tag === "svg" || s instanceof SVGElement) continue
          const cs = getComputedStyle(s)
          /*
            A filled ::before / ::after placed over the box (a switch's sliding pill, a button's fill) is
            not in elementsFromPoint: kept as a background the words may be set on.
          */
          for (const pseudo of ["::before", "::after"]) {
            const ps = getComputedStyle(s, pseudo)
            if (ps.content === "none" || ps.position !== "absolute") continue
            const pb = parse(ps.backgroundColor)
            if (pb && pb[3] > 0.05) pseudoGrounds.push([pb[0], pb[1], pb[2], pb[3]])
            /* A shade drawn as a gradient on it (a scrim over a picture). */
            const pg = (ps.backgroundImage.match(/rgba?\([^)]+\)/g) ?? []).map(parse).filter(Boolean) as RGBA[]
            if (pg.length) pseudoGrounds.push([0, 1, 2].map((k) => pg.reduce((n, c) => n + c[k], 0) / pg.length).concat(pg.reduce((n, c) => n + c[3], 0) / pg.length) as RGBA)
          }
          /* A gradient drawn as a thin line (an underline grown on hover: `0 1px`) is no background. */
          const thin = /(^|[\s,])0(px|%)?(\s|,|$)|(^|\s)[0-3](\.\d+)?px(\s|,|$)/.test(cs.backgroundSize)
          if (cs.backgroundImage && cs.backgroundImage !== "none" && !thin) {
            if (/url\(/.test(cs.backgroundImage)) return null
            /* A gradient: taken as the mean of its colours (what is behind words set across it). */
            const all = (cs.backgroundImage.match(/rgba?\([^)]+\)/g) ?? []).map(parse).filter(Boolean) as RGBA[]
            const stops: RGBA[] = all.length ? [[0, 1, 2].map((k) => all.reduce((n, c) => n + c[k], 0) / all.length).concat(Math.min(...all.map((c) => c[3]))) as RGBA] : []
            if (stops.length && stops.every((c) => c[3] >= 0.9)) {
              const op = opacityOf(s)
              return stops.map((c) => {
                let bgc = over([c[0], c[1], c[2], c[3] * op], pageBase)
                for (const l of [...layers].reverse()) bgc = over(l, bgc)
                return bgc
              })
            }
          }
          const bg = parse(cs.backgroundColor)
          if (bg && bg[3] > 0) {
            const op = opacityOf(s)
            layers.push([bg[0], bg[1], bg[2], bg[3] * op])
            if (bg[3] * op >= 0.98) break
          }
        }
        let c = pageBase
        for (const l of layers.reverse()) c = over(l, c)
        layers = []
        return [c]
      }
      const out = []
      const cards = Array.from(document.querySelectorAll<HTMLElement>(sel))
      for (const card of cards) {
        const i = Number(card.dataset.r71)
        const faint: { text: string; ratio: number; fg: string; bg: string }[] = []
        let checked = 0
        let unknown = 0
        const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT)
        const seen = new Set<Element>()
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const text = (n.textContent ?? "").replace(/\s+/g, " ").trim()
          if (text.length < 2) continue
          const el = n.parentElement
          if (!el || seen.has(el)) continue
          seen.add(el)
          if (["script", "style", "noscript", "template", "title", "option"].includes(el.localName)) continue
          if (!shown(el)) continue
          /* A control that is switched off (a disabled button) is not held to contrast (WCAG 1.4.3). */
          if (el.closest(":disabled, [aria-disabled='true']")) continue
          const range = document.createRange()
          range.selectNodeContents(n)
          let rects = Array.from(range.getClientRects()).filter((r) => r.width > 2 && r.height > 4)
          if (!rects.length) continue
          if (rects[0].top < 0 || rects[0].bottom > innerHeight) {
            window.scrollBy(0, rects[0].top - 100)
            rects = Array.from(range.getClientRects()).filter((r) => r.width > 2 && r.height > 4)
            if (!rects.length) continue
          }
          const r = rects[0]
          const cr = card.getBoundingClientRect()
          const x = Math.min(Math.max(r.left + r.width / 2, cr.left + 1), cr.right - 1)
          const y = r.top + r.height / 2
          if (y < 0 || y > innerHeight || x < 0 || x > innerWidth || y > cr.bottom || y < cr.top) continue
          const cs = getComputedStyle(el)
          const fill = cs.webkitTextFillColor
          const fgc = parse(fill && fill !== cs.color ? fill : cs.color)
          if (!fgc || fgc[3] === 0) continue
          const op = opacityOf(el)
          if (op < 0.05) continue
          /* Clipped out of sight (a visually hidden label). */
          if (cs.clip === "rect(0px, 0px, 0px, 0px)" || (r.width <= 1 && r.height <= 1)) continue
          if (cs.clipPath && cs.clipPath !== "none" && /inset\(50%|circle\(0/.test(cs.clipPath)) continue
          const bgs = under(el, x, y)
          if (dbg && dbg.test(text)) console.log("R71DBG", text.slice(0, 30), JSON.stringify(document.elementsFromPoint(x, y).slice(0, 12).map((a) => { const c = getComputedStyle(a); return `${a.localName}.${String(a.className).slice(0, 30)} op=${c.opacity} bg=${c.backgroundColor} vis=${c.visibility} z=${c.zIndex} pos=${c.position}` })), "self", cs.opacity, cs.color, opacityOf(el), JSON.stringify(bgs))
          if (!bgs) { unknown++; continue }
          checked++
          let worst = 99
          let worstBg = bgs[0]
          for (const bg of bgs) {
            const fg = over([fgc[0], fgc[1], fgc[2], fgc[3] * op], bg)
            const q = ratio(fg, bg)
            if (q < worst) { worst = q; worstBg = bg }
          }
          /* Words that read on a filled ::before / ::after under them are taken as set on it. */
          if (worst < 3 && pseudoGrounds.some((g) => {
            const ground = over(g, worstBg)
            return ratio(over([fgc[0], fgc[1], fgc[2], fgc[3] * op], ground), ground) >= 3
          })) worst = 3
          if (worst < 3) faint.push({ text: text.slice(0, 40), ratio: Math.round(worst * 100) / 100, fg: cs.color, bg: `rgb(${worstBg.slice(0, 3).map(Math.round).join(",")})` })
        }
        out.push({ key: String(i), name: names[i], faint, checked, unknown, height: Math.round(card.getBoundingClientRect().height) })
      }
      return out
    },
    selector,
    names,
    base,
    process.env.DEBUG_TEXT ?? "",
  )
}

/**
 * The card's pixels: how much of it differs from its main colour, and its tallest band of one colour.
 * Taken a window at a time, scrolled to (the window never changes size, so nothing is laid out again).
 */
async function pixels(tab: Page, key: string): Promise<{ spread: number; band: number; h: number } | null> {
  const [top, h, vh] = await tab.evaluate((k: string) => {
    const el = document.querySelector<HTMLElement>(`[data-r71="${k}"]`)
    if (!el) return [0, -1, 0]
    const r = el.getBoundingClientRect()
    return [r.top + scrollY, r.height, innerHeight]
  }, key)
  if (h < 0) return null
  if (h < 4) return { spread: 0, band: 1, h }
  const total = Math.min(h, 3000)
  const slices: Buffer[] = []
  let width = 0
  for (let y = top; y < top + total - 0.5; y += vh) {
    await tab.evaluate((yy: number) => window.scrollTo(0, yy), y)
    const sh = Math.min(vh, top + total - y)
    const shot = (await tab.screenshot({ clip: { x: 0, y, width: 1200, height: sh } })) as Buffer
    const { data, info } = await sharp(shot).resize({ width: 300 }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    width = info.width
    slices.push(data)
  }
  const data = Buffer.concat(slices)
  const w = width
  const rows = data.length / 3 / w
  const counts = new Map<number, number>()
  for (let i = 0; i < data.length; i += 3) {
    const k = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3)
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  const mainKey = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]
  const main = [(mainKey >> 10) << 3, ((mainKey >> 5) & 31) << 3, (mainKey & 31) << 3]
  let off = 0
  let run = 0
  let band = 0
  for (let y = 0; y < rows; y++) {
    let rowOff = 0
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3
      const d = Math.abs(data[i] - main[0]) + Math.abs(data[i + 1] - main[1]) + Math.abs(data[i + 2] - main[2])
      if (d > 24) { off++; rowOff++ }
    }
    if (rowOff <= 1) run++
    else run = 0
    band = Math.max(band, run)
  }
  return { spread: off / (w * rows), band: band / rows, h }
}

async function main() {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROMIUM ?? "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox"] })
  const results: Record<string, Record<string, { sections: number; faint: number; blank: number; hollow: number; named: number; bad: Verdict[] }>> = {}
  let failing = 0
  for (const id of TEMPLATES) {
    const t = await importTemplate(`materia/${id}`)
    const built = siteFor(t, { name: "My store", products: [] })
    const { base, server } = await serve(built, "scripts/theme-templates/products")
    results[id] = {}
    for (const mode of MODES) {
      const theme = themeFor(t, mode)
      const page = mode === "library" ? libraryPage() : canvasPage
      const only = process.env.ONLY ? new RegExp(process.env.ONLY, "i") : null
      const cards = addable(theme, t.files).filter((c) => !only || only.test(`${c.type} ${c.name}`))
      const cardGround = libraryCardBackground(theme) ?? "#fff"
      const names = cards.map((c) => `${c.type}#${c.preset} ${c.name}`)
      const verdicts: Verdict[] = []
      /* A batch of sections a document: one document of every section was minutes a screenshot. */
      /* Canvas: each section alone on its page, as a creator adds it (a page-wide section such as XP's desktop paints the whole page, and would paint its neighbours). */
      const BATCH = mode === "canvas" ? Number(process.env.CANVAS_BATCH ?? 1) : Number(process.env.BATCH ?? 24)
      let words = 0
      let over = 0
      const started = Date.now()
      for (let from = 0; from < cards.length; from += BATCH) {
        const chunk = cards.map((c, i) => ({ c, i })).slice(from, from + BATCH)
        let doc = ""
        const markups: { i: number; html: string }[] = []
        if (mode === "library") {
          const { html: sheet, main } = sheetDocument(theme, page, t.files, WIDTH, HEIGHT)
          let body = ""
          for (const { c, i } of chunk) {
            let markup = ""
            try {
              markup = sectionMarkup(theme, page, previewSectionFor(c.type, c.preset, c.schema, false), t.files, WIDTH, HEIGHT)
            } catch (e) {
              markup = `<p>Liquid error: ${String(e).slice(0, 120)}</p>`
            }
            /*
              Each card is parsed on its own (innerHTML, after the sheet has loaded), as the library puts each
              section in its own box: a tag one section leaves open cannot swallow the next card.
            */
            markups.push({ i, html: `${main || "<main>"}${markup.replace(/\sloading=(["'])lazy\1/g, ' loading="eager"')}</main>` })
            body += `<div data-r71="${i}" style="position:relative;width:${WIDTH}px;overflow:hidden;contain:layout paint;background:${cardGround}"></div>`
          }
          /* The sheet's body is empty and last ("<body>" can also be words in an inlined stylesheet's comment). */
          const end = sheet.lastIndexOf("</body>")
          doc = `${sheet.slice(0, end)}${body}${sheet.slice(end)}`
        } else {
          /* A real page of the theme with these sections added to it, each in a box of its own to measure. */
          const sections: StoredSection[] = chunk.map(({ c, i }) => ({ ...previewSectionFor(c.type, c.preset, c.schema, false), id: `r71-${i}` }))
          /* With the theme's own scripts, as the canvas runs them (countdowns, sliders and reveals draw themselves). NOSCRIPT=1: without. */
          const scripted = process.env.NOSCRIPT !== "1"
          const { html } = drawPage(theme, page, sections, { scripts: scripted } as never)
          doc = scripted ? html : withoutScripts(html)
          doc = doc.replace(/<([a-z][a-z0-9-]*)\b([^>]*?)\bid="shopify-section-r71-(\d+)"/g, (_m, tag: string, a: string, n: string) => `<${tag}${a}id="shopify-section-r71-${n}" data-r71="${n}"`)
        }
        doc = doc
          .replace(/\sloading=(["'])lazy\1/g, ' loading="eager"')
          /*
            Library: the library's own rules only (sheetDocument), so a card shows what the library shows. Canvas: the
            page runs no script here, so what the theme's scripts reveal is shown, and every entrance is at its end.
          */
          .replace(/<\/head>/i, () => `<style>*,*::before,*::after{pointer-events:auto!important}${mode === "canvas" ? "*,*::before,*::after{animation-duration:0s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important}.scroll-trigger,[class*='animate--'],[data-aos],[data-animate],[data-reveal],.reveal,motion-element{opacity:1!important;transform:none!important;visibility:visible!important}" : ""}</style></head>`)
        if (process.env.DUMP) writeFileSync(process.env.DUMP, doc)
        const tab = await browser.newPage()
        if (process.env.DEBUG_TEXT) tab.on("console", (m) => { if (m.text().startsWith("R71DBG")) console.log(m.text()) })
        await tab.setViewport({ width: WIDTH, height: HEIGHT })
        await tab.evaluateOnNewDocument("globalThis.__name = (f) => f")
        await tab.setRequestInterception(true)
        tab.on("request", (r) => {
          const u = new URL(r.url())
          if (u.pathname === "/__r71") return void r.respond({ status: 200, contentType: "text/html", body: doc })
          const m = u.pathname.match(/^\/api\/site-theme\/assets\/[^/]+\/[^/]+\/(.+)$/)
          if (m && u.origin === base) return void r.continue({ url: `${base}/__asset/${m[1]}` })
          if (u.origin !== base && !u.protocol.startsWith("data")) return void r.respond({ status: 404, body: "" })
          r.continue()
        })
        await tab.goto(`${base}/__r71`, { waitUntil: "load", timeout: 180_000 }).catch((e) => console.error("  goto:", String(e).slice(0, 200)))
        /* As the library fills a card: the section in its own wrapper, its styles kept to it, what a script would reveal shown (PreviewSheet.fill). */
        if (markups.length) {
          await tab.addScriptTag({ content: FILL_SCRIPT })
          await tab.evaluate((list: { i: number; html: string }[]) => list.forEach((m) => {
            const box = document.querySelector(`[data-r71="${m.i}"]`)
            if (!box) return
            const w = document.createElement("div")
            w.setAttribute("data-sl-pv", `c${m.i}`)
            box.appendChild(w)
            w.innerHTML = m.html
            ;(window as unknown as { __r71fill: (w: HTMLElement, k: string) => void }).__r71fill(w, `c${m.i}`)
          }), markups)
        }
        await tab.evaluate(async () => {
          const imgs = Array.from(document.images)
          await Promise.race([Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.addEventListener("load", r, { once: true }); i.addEventListener("error", r, { once: true }) })))), new Promise((r) => setTimeout(r, 15_000))])
          await document.fonts?.ready
        })
        /* Canvas: the theme's scripts settle (an entrance they play, a carousel's first slide) before anything is read. */
        if (mode === "canvas") await new Promise((r) => setTimeout(r, 1800))
        const present = new Set(await tab.$$eval("[data-r71]", (l) => l.map((e) => (e as HTMLElement).dataset.r71)))
        const lost = chunk.filter(({ i }) => !present.has(String(i))).map(({ c }) => `${c.type}#${c.preset}`)
        if (lost.length) console.log(`    not in the page at all (drew nothing a box could hold): ${lost.join(", ")}`)
        const measured = await measure(tab, "[data-r71]", names, mode === "library" ? cardGround : "body")
        words += measured.reduce((n, m) => n + m.checked, 0)
        over += measured.reduce((n, m) => n + m.unknown, 0)
        /* Library: a card whose section has nothing to see is shown as the library's own named card (PreviewFallback), not blank. */
        const named = mode === "library" ? new Set(await tab.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>("[data-r71]")).filter((b) => { const w = b.querySelector<HTMLElement>("[data-sl-pv]"); return !w || !(window as unknown as { __r71shows: (w: HTMLElement) => boolean }).__r71shows(w) }).map((b) => b.dataset.r71 as string))) : new Set<string>()
        for (const m of measured) {
          if (named.has(m.key)) {
            verdicts.push({ ...m, faint: [], spread: 0, band: 0, blank: false, hollow: false, fallback: true })
            continue
          }
          const p = await pixels(tab, m.key)
          const spread = p?.spread ?? 0
          const band = p?.band ?? 1
          verdicts.push({ ...m, spread, band, blank: !p || p.h < 8 || (spread < 0.006 && m.checked === 0), hollow: !!p && p.h > 320 && band > 0.55 && band * p.h > 320, fallback: false })
        }
        if (process.env.SHOTS) {
          mkdirSync(process.env.SHOTS, { recursive: true })
          const named = process.env.SHOT_TYPES ? new RegExp(process.env.SHOT_TYPES) : null
          const mine = new Set(chunk.map(({ i }) => String(i)))
          for (const c of verdicts.filter((x) => mine.has(x.key) && (named ? named.test(x.name) : x.faint.length || x.blank || x.hollow))) {
            const el = await tab.$(`[data-r71="${c.key}"]`)
            await el?.evaluate((e) => e.scrollIntoView({ block: "start" }))
            await el?.screenshot({ path: join(process.env.SHOTS, `${id}-${mode}-${c.name.split(" ")[0].replace(/[^a-z0-9#-]/gi, "_")}.png`), captureBeyondViewport: true }).catch(() => {})
          }
        }
        await tab.close()
      }
      console.error(`  ${id} ${mode}: ${cards.length} sections, ${words} runs of words checked (${over} not measurable: over a picture, or cut away), ${Math.round((Date.now() - started) / 1000)}s`)
      const bad = verdicts.filter((c) => c.faint.length || c.blank || c.hollow)
      const fallback = verdicts.filter((c) => c.fallback)
      const row = { sections: verdicts.length, faint: verdicts.filter((c) => c.faint.length).length, blank: verdicts.filter((c) => c.blank).length, hollow: verdicts.filter((c) => c.hollow).length, named: fallback.length, bad }
      results[id][mode] = row
      failing += bad.length
      console.log(`${id.padEnd(12)} ${mode.padEnd(8)} sections ${String(row.sections).padStart(3)}  faint ${String(row.faint).padStart(3)}  blank ${String(row.blank).padStart(3)}  hollow ${String(row.hollow).padStart(3)}  named card ${row.named}`)
      if (fallback.length) console.log(`    shown as the library's named card (nothing to see inline): ${fallback.map((c) => c.name.split(" ")[0]).join(", ")}`)
      for (const c of bad.slice(0, Number(process.env.LIST ?? 200)))
        console.log(`    ${c.name}:${c.blank ? ` blank(${(c.spread * 100).toFixed(2)}%)` : ""}${c.hollow ? ` hollow(${Math.round(c.band * 100)}% of ${c.height}px)` : ""}${c.faint.length ? ` faint ${c.faint.length}: "${c.faint[0].text}" ${c.faint[0].ratio}:1 ${c.faint[0].fg} on ${c.faint[0].bg}` : ""}`)
    }
    server.close()
  }
  await browser.close()
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(results, null, 1))
  const sum = (k: "sections" | "faint" | "blank" | "hollow") => Object.values(results).flatMap((r) => Object.values(r)).reduce((n, r) => n + r[k], 0)
  const failed = Object.values(results).flatMap((r) => Object.values(r)).reduce((n, r) => n + r.bad.length, 0)
  console.log(`\nALL  sections ${sum("sections")}  failing ${failed}  faint ${sum("faint")}  blank ${sum("blank")}  hollow ${sum("hollow")}`)
  process.exit(failing ? 1 : 0)
}

if (process.argv[1]?.endsWith("check-section-defaults-r71.ts")) {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
