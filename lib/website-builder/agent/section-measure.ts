/**
 * ===========================================================================
 *  ONE SECTION, DRAWN AND MEASURED: THE NUMBERS, AND THE FACTS THEY MAKE
 *  (round 84)
 * ===========================================================================
 * The owner: "Not AI slop." By their decision that is not reached by a list
 * of looks to avoid; it is reached by a section that is complete and that
 * was MEASURED before anybody was told it was done.
 *
 * This file is the pure half: the script a browser runs inside the drawn
 * section, the shape of what it returns, and the function that turns those
 * numbers into facts a model can act on. ./section-self-check.ts is the half
 * that opens a browser.
 *
 * FACTS ONLY. Each one is a measurement with its number:
 *
 *   overflow     an element sticks out N px past a W px screen
 *   clipped      text needs N px and its box has M
 *   contrast     text is A on B, ratio R:1, under the 4.5:1 (3:1 for large
 *                text) that WCAG AA calls readable
 *   zero-media   a picture, video or frame drawn W by 0 px
 *   overlap      two pieces of text sharing W by H px
 *   collapsed    the whole section drawn N px tall
 *   template     template code left in the page, or the renderer's own error
 *   empty        the section draws nothing with its preset
 *
 * Nothing here scores how the section looks, and nothing asks a model's
 * opinion of it.
 *
 * Pure: no browser, no I/O. The script is a string so no bundler rewrites it.
 */

/** WCAG 2.2 AA: what "readable" means here, as numbers. */
export const READABLE = { normal: 4.5, large: 3 } as const

/** The widths a section is measured at: a phone and a laptop. */
export const SELF_CHECK_WIDTHS = [390, 1280] as const

export type SectionFactKind = "template" | "empty" | "collapsed" | "overflow" | "clipped" | "contrast" | "zero-media" | "overlap"

export interface SectionFact {
  kind: SectionFactKind
  /** The screen width it was measured at; absent for what is true at any width. */
  width?: number
  /** The measurement itself, for a test or a log: px over, the ratio, the height. */
  value?: number
  message: string
}

export interface MeasuredItem {
  /** The drawn section it is in (its data-check-section). */
  id?: string
  kind: "overflow" | "clipped" | "contrast" | "zero-media" | "overlap" | "collapsed"
  selector: string
  text?: string
  /** overflow: px past the screen. clipped: px the text needs. contrast: the ratio. zero-media: its width. overlap: shared width. collapsed: height. */
  a: number
  /** clipped: px the box has. zero-media: its height. overlap: shared height. */
  b?: number
  color?: string
  background?: string
  large?: boolean
  other?: string
}

export interface SectionMeasure {
  width: number
  /** document scrollWidth minus clientWidth. */
  scrollOverflow: number
  /** How tall the section was drawn. */
  height: number
  items: MeasuredItem[]
}

/**
 * Runs in the page, over every element marked data-check-section (./page-document.ts marks each drawn section);
 * each item says which section it is in. Returns a SectionMeasure; `height` is the first section's.
 */
export const SECTION_MEASURE_SCRIPT = `(() => {
  const doc = document.documentElement
  const vw = doc.clientWidth
  const wraps = Array.from(document.querySelectorAll('[data-check-section]'))
  const out = { width: vw, scrollOverflow: Math.max(0, doc.scrollWidth - doc.clientWidth), height: 0, items: [] }
  if (!wraps.length) return out
  out.height = Math.round(wraps[0].getBoundingClientRect().height)
  const sel = (el) => {
    let s = el.tagName.toLowerCase()
    if (typeof el.className === 'string' && el.className.trim()) s += '.' + el.className.trim().split(/\\s+/)[0]
    return s.slice(0, 60)
  }
  const ownText = (el) => {
    let t = ''
    for (const n of el.childNodes) if (n.nodeType === 3) t += n.textContent
    return t.replace(/\\s+/g, ' ').trim()
  }
  const shown = (el) => {
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return null
    for (let p = el; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p)
      if (s.visibility === 'hidden' || Number(s.opacity) === 0 || s.display === 'none') return null
      if (p.tagName === 'DETAILS' && !p.open && !el.closest('summary')) return null
    }
    return r
  }
  const clippedBy = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (/(hidden|clip|auto|scroll)/.test(getComputedStyle(p).overflowX)) return true
    }
    return false
  }
  const parse = (c) => {
    const m = /rgba?\\(([^)]+)\\)/.exec(c || '')
    if (!m) return null
    const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number)
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }
  }
  const lum = (c) => {
    const f = (v) => { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
  }
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 })
  const backdrop = (el) => {
    const layers = []
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p)
      if (s.backgroundImage && s.backgroundImage !== 'none') return null
      const c = parse(s.backgroundColor)
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break }
    }
    let base = { r: 255, g: 255, b: 255, a: 1 }
    for (let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base)
    return base
  }
  const rgb = (c) => 'rgb(' + Math.round(c.r) + ', ' + Math.round(c.g) + ', ' + Math.round(c.b) + ')'
  for (const wrap of wraps) {
  const id = wrap.getAttribute('data-check-section')
  const rect = wrap.getBoundingClientRect()
  const items = []
  if (rect.height < 12 && !wrap.hasAttribute('data-check-skip-empty')) items.push({ kind: 'collapsed', selector: sel(wrap.firstElementChild || wrap), a: Math.round(rect.height) })
  let widest = null
  const texts = []
  const pairs = new Set()
  for (const el of wrap.querySelectorAll('*')) {
    const tag = el.tagName
    if (tag === 'STYLE' || tag === 'SCRIPT' || tag === 'TEMPLATE') continue
    const st = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    if (/^(IMG|VIDEO|IFRAME|CANVAS|PICTURE)$/.test(tag) && st.display !== 'none' && st.visibility !== 'hidden' && !el.closest('[hidden]')) {
      const has = tag !== 'IMG' || !!(el.getAttribute('src') || '').trim()
      let open = true
      for (let p = el.parentElement; p && p !== wrap; p = p.parentElement) { if (getComputedStyle(p).display === 'none' || (p.tagName === 'DETAILS' && !p.open)) { open = false; break } }
      if (has && open && r.width >= 2 && r.height < 2) items.push({ kind: 'zero-media', selector: sel(el), a: Math.round(r.width), b: Math.round(r.height) })
    }
    if (r.width === 0 || r.height === 0) continue
    if (st.visibility === 'hidden' || Number(st.opacity) === 0) continue
    if ((r.right > vw + 1 || r.left < -1) && st.position !== 'fixed' && !clippedBy(el)) {
      const by = Math.round(Math.max(r.right - vw, -r.left))
      if (!widest || by > widest.a) widest = { kind: 'overflow', selector: sel(el), a: by, text: ownText(el).slice(0, 40) }
    }
    const t = ownText(el)
    if (t.length < 2) continue
    const vis = shown(el)
    if (!vis) continue
    if (/(hidden|clip)/.test(st.overflowX) && el.scrollWidth > el.clientWidth + 2 && st.textOverflow !== 'ellipsis') items.push({ kind: 'clipped', selector: sel(el), text: t.slice(0, 50), a: el.scrollWidth, b: el.clientWidth })
    else if (/(hidden|clip)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 4 && (st.webkitLineClamp === 'none' || !st.webkitLineClamp)) items.push({ kind: 'clipped', selector: sel(el), text: t.slice(0, 50), a: el.scrollHeight, b: el.clientHeight, other: 'tall' })
    const fg = parse(st.color)
    const bg = backdrop(el)
    if (fg && bg) {
      const color = fg.a < 1 ? over(fg, bg) : fg
      const l1 = lum(color), l2 = lum(bg)
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
      const size = parseFloat(st.fontSize) || 16
      const large = size >= 24 || (Number(st.fontWeight) >= 700 && size >= 18.66)
      const key = rgb(color) + '|' + rgb(bg)
      if (ratio < (large ? 3 : 4.5) && !pairs.has(key)) {
        pairs.add(key)
        items.push({ kind: 'contrast', selector: sel(el), text: t.slice(0, 50), a: Math.round(ratio * 100) / 100, large, color: rgb(color), background: rgb(bg) })
      }
    }
    if (texts.length < 80) texts.push({ el, r: vis, t })
  }
  if (widest) items.push(widest)
  let hits = 0
  for (let i = 0; i < texts.length && hits < 2; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j]
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
      if (w <= 2 || h <= 2) continue
      if (w * h > Math.min(a.r.width * a.r.height, b.r.width * b.r.height) * 0.25) {
        hits++
        items.push({ kind: 'overlap', selector: sel(a.el), text: a.t.slice(0, 30), other: b.t.slice(0, 30), a: Math.round(w), b: Math.round(h) })
        break
      }
    }
  }
  for (const item of items.slice(0, 24)) out.items.push(Object.assign(item, { id }))
  }
  out.items = out.items.slice(0, 60)
  return out
})()`

const quote = (text: string | undefined) => (text ? `"${text.replace(/\s+/g, " ").trim()}"` : "")

/** The numbers from each width as facts, the same fault at both widths said once with both widths. */
export function factsFromMeasures(measures: readonly SectionMeasure[]): SectionFact[] {
  const out: SectionFact[] = []
  const seen = new Map<string, SectionFact>()
  const add = (key: string, fact: SectionFact) => {
    const had = seen.get(key)
    if (had) {
      /* Said once: "at 390px and 1280px". */
      if (fact.width && had.width && fact.width !== had.width && !had.message.includes(`${fact.width}px`)) had.message = had.message.replace(`At ${had.width}px`, `At ${had.width}px and ${fact.width}px`)
      return
    }
    seen.set(key, fact)
    out.push(fact)
  }
  for (const m of measures) {
    const w = m.width
    for (const i of m.items) {
      if (i.kind === "collapsed") {
        add("collapsed", { kind: "collapsed", width: w, value: i.a, message: `At ${w}px wide the whole section is drawn ${i.a}px tall, so nothing of it shows. Give its content a height it can take (its own text and padding), not a fixed height of 0 or a parent that hides it.` })
      } else if (i.kind === "overflow") {
        add(`overflow:${i.selector}`, {
          kind: "overflow",
          width: w,
          value: i.a,
          message: `At ${w}px wide, ${i.selector}${i.text ? ` (${quote(i.text)})` : ""} sticks out ${i.a}px past the screen${m.scrollOverflow > 1 ? `, and the page scrolls sideways by ${m.scrollOverflow}px` : ""}. Let it shrink or wrap: max-width: 100%, min-width: 0 on grid and flex children, no fixed px width wider than the screen, and the wide layout inside @container.`,
        })
      } else if (i.kind === "clipped") {
        add(`clipped:${i.selector}:${i.text}`, {
          kind: "clipped",
          width: w,
          value: i.a,
          message: `At ${w}px wide, the text ${quote(i.text)} is cut off inside ${i.selector}: it needs ${i.a}px ${i.other === "tall" ? "of height" : "of width"} and its box has ${i.b}px. Let the box grow with its text (no fixed ${i.other === "tall" ? "height" : "width"} with overflow: hidden), or let the text wrap.`,
        })
      } else if (i.kind === "contrast") {
        add(`contrast:${i.color}:${i.background}`, {
          kind: "contrast",
          width: w,
          value: i.a,
          message: `${quote(i.text)} (${i.selector}) is ${i.color} on ${i.background}: a contrast of ${i.a}:1. Readable text needs ${i.large ? READABLE.large : READABLE.normal}:1${i.large ? " at this size" : ` (${READABLE.large}:1 at 24px and larger)`}. Take the text colour from the scheme the background comes from ({{ scheme.text }}, {{ scheme.heading }}), or change the default of the colour setting that paints it.`,
        })
      } else if (i.kind === "zero-media") {
        add(`zero-media:${i.selector}`, {
          kind: "zero-media",
          width: w,
          value: i.b ?? 0,
          message: `At ${w}px wide, ${i.selector} is drawn ${i.a} by ${i.b ?? 0}px: it has no height, so the picture does not show. Give its frame aspect-ratio (or the img width and height attributes with height: auto), not height: 100% inside a parent with no height.`,
        })
      } else if (i.kind === "overlap") {
        add(`overlap:${i.text}:${i.other}`, {
          kind: "overlap",
          width: w,
          value: i.a,
          message: `At ${w}px wide, ${quote(i.text)} and ${quote(i.other)} are drawn over each other (they share ${i.a} by ${i.b ?? 0}px). Take one of them out of absolute positioning, or give the layout a row for each.`,
        })
      }
    }
    if (m.scrollOverflow > 1 && !m.items.some((i) => i.kind === "overflow")) {
      add("overflow:page", { kind: "overflow", width: w, value: m.scrollOverflow, message: `At ${w}px wide the page scrolls sideways by ${m.scrollOverflow}px with this section on it. Something in it is wider than the screen: max-width: 100% on pictures and wide boxes, min-width: 0 on grid and flex children.` })
    }
  }
  return out
}

/** What the drawn HTML says before any browser: template code left in the page, and a section that shows nothing. */
export function factsFromHtml(html: string, opts: { readsStore?: boolean } = {}): SectionFact[] {
  const out: SectionFact[] = []
  const visible = html.replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gi, " ")
  const left = /\{\{[^}]{0,80}\}\}|\{%[^%]{0,80}%\}/.exec(visible.replace(/<[^>]+>/g, " "))
  if (left) out.push({ kind: "template", message: `Template code is printed on the page as text: ${left[0].slice(0, 80)}. It is inside something the template does not run (a raw block, an attribute it does not read) or is misspelt.` })
  const words = visible.replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, "")
  const media = /<(img|svg|video|picture|canvas|iframe)\b/i.test(visible) || /background(-image)?\s*:[^;"]*url\(/i.test(html)
  if (words.length < 2 && !media && !opts.readsStore) out.push({ kind: "empty", message: `With its preset the section draws no words and no picture, so it is an empty band when added. Give its settings defaults and its preset blocks their own "settings".` })
  return out
}

/** The facts as the model reads them. */
export function describeFacts(facts: readonly SectionFact[]): string {
  return facts.map((f) => `- ${f.message}`).join("\n")
}
