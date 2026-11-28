/**
 * ===========================================================================
 *  ROUND 70: THE HEADER, MEASURED
 * ===========================================================================
 *   npx tsx scripts/check-header-r70.ts settings     every header setting changes what is drawn
 *   npx tsx scripts/check-header-r70.ts layouts      the six designs at 390, 768, 1280, 1440: no shift, nothing overlaps
 *   npx tsx scripts/check-header-r70.ts sticky       Always, Show on scroll up and None, the bar and the pill
 *   npx tsx scripts/check-header-r70.ts pill         the glass pill over a light page, a dark one and a photograph
 *     TEMPLATE=creator   which template (default creator)
 *     OUT=<dir>          screenshots (deviceScaleFactor 2) and results.json
 *
 * Drawn the way a creator's website draws it (scripts/theme-templates/site,
 * the compat engine's own answer()), with the Header section's settings
 * changed in the page rows the way the editor saves them.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer, { type Browser, type Page } from "puppeteer-core"
import { importTemplate, serve, type ImportedTemplate } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { answer } from "../lib/storelib-theme/compat/site"

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const TEMPLATE = process.env.TEMPLATE ?? "creator"
const OUT = process.env.OUT ?? "/tmp/header-r70"
mkdirSync(OUT, { recursive: true })
const results: Record<string, unknown> = {}
let failures = 0
const report = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${detail === undefined ? "" : `  ${JSON.stringify(detail).slice(0, 400)}`}`)
}

type Settings = Record<string, unknown>
type Field = { id?: string; type: string; default?: unknown; min?: number; max?: number; step?: number; options?: { value: string }[]; visible_if?: string }

const SCHEMA = (() => {
  const s = readFileSync("theme-packages/materia/base/sections/header.liquid", "utf8")
  return JSON.parse(s.slice(s.indexOf("{% schema %}") + 12, s.indexOf("{% endschema %}"))) as { settings: Field[] }
})()

const SAVED = new WeakMap<object, Settings>()
function built(imported: ImportedTemplate, patch: Settings, globals: Settings = {}) {
  const b = auditSite(imported, TEMPLATE, false, { own: true })
  const pages = b.site.pages as unknown as Record<string, { type: string; settings?: Settings }[]>
  /* The page rows are shared between builds: each build starts from the saved settings, never from the last patch. */
  for (const p of Object.values(pages)) for (const s of p) if (s.type === "theme-header") {
    if (!SAVED.has(s)) SAVED.set(s, { ...(s.settings ?? {}) })
    s.settings = { ...SAVED.get(s)!, ...patch }
  }
  if (Object.keys(globals).length) {
    const t = b.theme as unknown as { settings: Settings }
    t.settings = { ...t.settings, ...globals }
  }
  return b
}

async function html(imported: ImportedTemplate, patch: Settings, path = "/") {
  const b = built(imported, patch)
  const out = await answer(b.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })
  return String(out.body)
}

/** What the page draws, without what changes on every draw. */
const steady = (h: string) => h.replace(/\b(nonce|data-render-id|data-t)="[^"]*"/g, "").replace(/\?v=\d+/g, "").replace(/\d{13}/g, "T")

/** Values for a setting's prerequisites, read from its visible_if (the first branch of an or). */
function prerequisites(f: Field, current: Settings): Settings {
  const out: Settings = {}
  const src = f.visible_if ?? ""
  const branch = src.replace(/^\{\{\s*|\s*\}\}$/g, "").split(/\s+or\s+/)[0]
  for (const part of branch.split(/\s+and\s+/)) {
    let m = /section\.settings\.(\w+)\s*==\s*'([^']*)'/.exec(part)
    if (m) { out[m[1]] = m[2]; continue }
    m = /section\.settings\.(\w+)\s*!=\s*'([^']*)'/.exec(part)
    if (m) {
      const dep = SCHEMA.settings.find((x) => x.id === m![1])
      const alt = dep?.options?.find((o) => o.value !== m![2])?.value
      if (alt && current[m[1]] === m[2]) out[m[1]] = alt
      continue
    }
    m = /section\.settings\.(\w+)\s*!=\s*blank/.exec(part)
    if (m) { out[m[1]] = m[1].includes("menu") ? "footer" : "#336699"; continue }
    m = /section\.settings\.(\w+)\s*==\s*false/.exec(part)
    if (m) { out[m[1]] = false; continue }
    m = /^\s*section\.settings\.(\w+)\s*$/.exec(part)
    if (m) out[m[1]] = true
  }
  return out
}

let SCHEMES: string[] = []
/* What a setting needs on to draw at all, beyond its visible_if: the transparent logos on a transparent home page, the menu bar's scheme in a two row design, the mobile menu in a menu of its own. */
const NEEDS: Record<string, Settings> = {
  logo_image_transparent: { transparent_header: true },
  logo_svg_transparent: { transparent_header: true },
  menu_color_scheme: { logo_position: "two_rows", menu_bar_own_scheme: true },
  menu_bar_own_scheme: { logo_position: "two_rows" },
  localization_in_menu_only: { show_currency: true, show_language: true },
  collection_list: { menu_tab: "custom-collections" },
}
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 32"><rect width="120" height="32" rx="6" fill="#123"/></svg>'
function another(f: Field, now: unknown): unknown {
  switch (f.type) {
    case "checkbox": return !(now ?? f.default)
    case "range": { const v = Number(now ?? f.default); return v === f.max ? f.min : f.max }
    case "select": return f.options!.find((o) => o.value !== String(now ?? f.default))!.value
    case "color": return "#c0392b"
    case "color_scheme": return SCHEMES.find((k) => k !== String(now ?? f.default))
    case "text": return "Northpaper"
    case "textarea": return SVG
    case "image_picker": return "shopify://shop_images/creator-book.webp"
    case "link_list": return "footer"
    case "font_picker": return "playfair_display_n4"
    case "collection_list": return ["new-in"]
  }
  return undefined
}

async function settingsCheck() {
  console.log(`\nEvery header setting changes what is drawn (${TEMPLATE})\n`)
  const imported = await importTemplate(`materia/${TEMPLATE}`)
  const saved = (imported.theme.pages.find((p) => p.page_key === "home")!.sections as unknown as { type: string; settings: Settings }[]).find((s) => s.type === "theme-header")!.settings
  SCHEMES = Object.keys((JSON.parse(readFileSync(`theme-packages/materia/templates/${TEMPLATE}/config/settings_data.json`, "utf8").replace(/^\s*\/\*[\s\S]*?\*\//, "")) as { current?: { color_schemes?: Record<string, unknown> } }).current?.color_schemes ?? {})
  if (SCHEMES.length < 2) SCHEMES = ["default", "scheme-2", "scheme-3"]
  console.log("  colour schemes:", SCHEMES.join(", "))
  const same = steady(await html(imported, {}))
  report("a page drawn twice is the same (the comparison is fair)", same === steady(await html(imported, {})))
  const rows: { id: string; changed: boolean; how: string }[] = []
  for (const f of SCHEMA.settings) {
    if (!f.id || f.visible_if === "{{ false }}") continue
    const pre = { ...NEEDS[f.id], ...prerequisites(f, saved) }
    const base = { ...pre }
    const now = { ...saved, ...base }[f.id]
    const alt = another(f, now)
    /* Mega menu dropdown settings only draw where a link opens one: the menu links of the template's own main menu. */
    const a = steady(await html(imported, base))
    const b = steady(await html(imported, { ...base, [f.id]: alt }))
    const changed = a !== b
    rows.push({ id: f.id, changed, how: `${JSON.stringify(pre)} ${JSON.stringify(now)} -> ${JSON.stringify(alt)}` })
    console.log(`  ${changed ? "ok  " : "SAME"}  ${f.id}  ${JSON.stringify(pre)}  ${JSON.stringify(now)} -> ${JSON.stringify(alt)}`)
  }
  results.settings = rows
  const unchanged = rows.filter((r) => !r.changed)
  report(`${rows.length - unchanged.length} of ${rows.length} settings change the page`, unchanged.length === 0, unchanged.map((r) => r.id))
}

/* ------------------------------------------------------------- browser */

async function open(browser: Browser, imported: ImportedTemplate, patch: Settings, width: number) {
  const b = built(imported, patch)
  const { base, server } = await serve(b, join("scripts", "theme-templates", "products", TEMPLATE))
  const page = await browser.newPage()
  await page.evaluateOnNewDocument(`
    window.__name = (f) => f;
    window.__cls = 0; window.__shifts = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__cls += e.value; window.__shifts.push({ v: e.value, t: Math.round(e.startTime), who: (e.sources || []).map((s) => { const n = s.node && (s.node.nodeType === 3 ? s.node.parentElement : s.node); return n ? (n.closest('header.header') ? 'HEADER ' : '') + n.nodeName + '.' + String(n.className || '').slice(0, 40) + ' ' + Math.round(s.previousRect.top) + '>' + Math.round(s.currentRect.top) + ' ' + Math.round(s.previousRect.left) + '>' + Math.round(s.currentRect.left) : '?'; }).join(' | ').slice(0, 300) }); } }).observe({ type: 'layout-shift', buffered: true });
  `)
  await page.setViewport({ width, height: width < 700 ? 844 : 900, deviceScaleFactor: 2, isMobile: width < 700, hasTouch: width < 700 })
  await page.goto(base + "/", { waitUntil: "networkidle0", timeout: 90000 }).catch(() => {})
  await sleep(900)
  return { page, close: async () => { await page.close(); server.close() } }
}

/** The header's boxes: logo, each menu list, icons, secondary links; and whether any two overlap. */
const GEOMETRY = `(() => {
  const h = document.querySelector('header.header');
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return b.width && b.height ? { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) } : null; };
  const inner = h.querySelector('header-inner');
  const logo = r(inner.querySelector(':scope > .header__logo a, :scope > .header__logo h1'));
  const lists = [...h.querySelectorAll('.header__menu nav:not(.mobile) .horizontal-list')].map((ul) => { const kids = [...ul.children].filter((li) => li.matches('li') && li.getBoundingClientRect().width); if (!kids.length) return null; const a = kids[0].getBoundingClientRect(), z = kids[kids.length - 1].getBoundingClientRect(); return { x: Math.round(a.left), y: Math.round(a.top), w: Math.round(z.right - a.left), h: Math.round(a.height), n: kids.length }; }).filter(Boolean);
  const icons = [...h.querySelectorAll('.header__action > *')].map(r).filter(Boolean);
  const iconBox = icons.length ? { x: Math.min(...icons.map((i) => i.x)), y: Math.min(...icons.map((i) => i.y)), w: Math.max(...icons.map((i) => i.x + i.w)) - Math.min(...icons.map((i) => i.x)), h: Math.max(...icons.map((i) => i.h)) } : null;
  const toggle = r(h.querySelector('.nav-toggle'));
  const boxes = [['logo', logo], ...lists.map((l, i) => ['menu' + i, l]), ['icons', iconBox], ['toggle', toggle]].filter((b) => b[1]);
  const hit = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
  const overlaps = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (hit(boxes[i][1], boxes[j][1])) overlaps.push(boxes[i][0] + '/' + boxes[j][0]);
  const hb = h.getBoundingClientRect();
  const out = Math.max(0, ...boxes.map((b) => b[1].x + b[1].w - innerWidth), ...boxes.map((b) => -b[1].x));
  return { header: { h: Math.round(hb.height), w: Math.round(hb.width) }, logo, lists, icons: iconBox, toggle, overlaps, offscreen: out, scrollW: document.documentElement.scrollWidth - innerWidth };
})()`

const DESIGNS = ["left_inline", "left", "center_split", "center_below", "center", "two_rows"]

async function layoutsCheck(browser: Browser) {
  console.log(`\nThe six designs at 390, 768, 1280, 1440 (${TEMPLATE})\n`)
  const imported = await importTemplate(`materia/${TEMPLATE}`)
  const rows: unknown[] = []
  for (const style of (process.env.STYLES ?? "bar,pill").split(",")) {
    for (const d of (process.env.DESIGNS ? process.env.DESIGNS.split(",") : DESIGNS)) {
      const patch: Settings = { logo_position: d, header_style: style, secondary_menu: d === "center" || d === "center_below" || d === "two_rows" ? "footer" : "" }
      for (const w of (process.env.WIDTHS ? process.env.WIDTHS.split(",").map(Number) : [390, 768, 1280, 1440])) {
        const { page, close } = await open(browser, imported, patch, w)
        const g = await page.evaluate(GEOMETRY) as { overlaps: string[]; offscreen: number; scrollW: number; header: { h: number } }
        await page.evaluate(() => scrollTo(0, 600)); await sleep(500)
        await page.evaluate(() => scrollTo(0, 0)); await sleep(700)
        const cls = await page.evaluate("({ cls: window.__cls, shifts: window.__shifts })") as { cls: number; shifts: unknown[] }
        const name = `${style}-${d}-${w}`
        if ((w === 1440 || w === 390) && process.env.SHOTS !== "0") await page.screenshot({ path: join(OUT, `${name}.png`), clip: { x: 0, y: 0, width: w, height: Math.min(260, g.header.h + 80) } })
        rows.push({ name, ...g, cls: cls.cls, shifts: cls.shifts })
        /* The header's own shifts (a source inside the header); the page's, from its own sections loading, are reported beside them. */
        const own = (cls.shifts as { v: number; who: string }[]).filter((x) => x.who.includes("HEADER")).reduce((t, x) => t + x.v, 0)
        report(`${name}: header ${g.header.h}px, header CLS ${own.toFixed(4)} (page ${cls.cls.toFixed(4)}), overlaps ${g.overlaps.join(",") || "none"}, wider than the page ${g.scrollW}px`, own === 0 && !g.overlaps.length && g.scrollW <= 0 && g.offscreen <= 0, own > 0 ? cls.shifts : undefined)
        await close()
      }
    }
  }
  results.layouts = rows
}

/** The bar after a scroll: where it is, and whether it is on screen. */
const BAR = `(() => { const h = document.querySelector('header.header'); const s = h.closest('.shopify-section'); const b = h.getBoundingClientRect(); return { y: Math.round(scrollY), top: Math.round(b.top), bottom: Math.round(b.bottom), shown: b.bottom > 4, mode: s.dataset.storelibSticky, cls: s.className.replace(/shopify-section|section-header/g, '').trim() }; })()`

async function stickyCheck(browser: Browser) {
  console.log(`\nSticky modes (${TEMPLATE})\n`)
  const imported = await importTemplate(`materia/${TEMPLATE}`)
  const rows: unknown[] = []
  for (const style of ["bar", "pill"]) for (const mode of ["always", "on-scroll-up", "none"]) for (const w of [1440, 390]) {
    const { page, close } = await open(browser, imported, { header_style: style, sticky_header_type: mode }, w)
    const wheel = async (dy: number) => { await page.mouse.move(w / 2, 400); for (let i = 0; i < 10; i++) { await page.mouse.wheel({ deltaY: dy / 10 }); await sleep(30) } await sleep(700) }
    await wheel(1500)
    const down = await page.evaluate(BAR) as { shown: boolean }
    /* Frames of the bar coming back: its top every frame for half a second. */
    await page.evaluate(() => { const w = window as unknown as { __tops: number[] }; w.__tops = []; const h = document.querySelector("header.header")!; const t0 = performance.now(); const f = () => { w.__tops.push(Math.round(h.getBoundingClientRect().top * 10) / 10); if (performance.now() - t0 < 600) requestAnimationFrame(f) }; requestAnimationFrame(f) })
    await wheel(-240)
    const up = await page.evaluate(BAR) as { shown: boolean }
    const tops = await page.evaluate("window.__tops") as number[]
    const steps = tops.slice(1).map((t, i) => Math.abs(t - tops[i]))
    const want = mode === "always" ? [true, true] : mode === "on-scroll-up" ? [false, true] : [false, false]
    rows.push({ style, mode, w, down, up, frames: tops.length, biggestStep: Math.max(0, ...steps) })
    report(`${style} ${mode} ${w}: scrolled down ${down.shown ? "shown" : "away"}, a little up ${up.shown ? "shown" : "away"}; coming back in ${tops.filter((t, i) => i && t !== tops[i - 1]).length} frames, largest step ${Math.max(0, ...steps).toFixed(1)}px`, down.shown === want[0] && up.shown === want[1], { down, up })
    if (w === 1440 && mode === "on-scroll-up" && process.env.SHOTS !== "0") await page.screenshot({ path: join(OUT, `sticky-${style}-${w}.png`), clip: { x: 0, y: 0, width: w, height: 200 } })
    await close()
  }
  results.sticky = rows
}

async function pillCheck(browser: Browser) {
  console.log(`\nThe glass pill over light, dark and photographs (${TEMPLATE})\n`)
  const imported = await importTemplate(`materia/${TEMPLATE}`)
  const rows: unknown[] = []
  for (const w of [1440, 390]) {
    const { page, close } = await open(browser, imported, { header_style: "pill", sticky_header_type: "always" }, w)
    for (const under of ["#ffffff", "#0b0b0b", "photo"]) {
      /* Lay a known background under the pill: a full screen panel at the top of the page. */
      await page.evaluate((under) => {
        document.getElementById("__under")?.remove()
        const d = document.createElement("div")
        d.id = "__under"
        d.style.cssText = "position:fixed;inset:0;z-index:55;pointer-events:none;" + (under === "photo" ? "background:linear-gradient(90deg,#fff 0 20%,#000 20% 40%,#e33 40% 60%,#3a6 60% 80%,#ffd400 80%);" : "background:" + under)
        document.body.appendChild(d)
        const s = document.querySelector("header.header")!.closest(".shopify-section") as HTMLElement
        s.style.setProperty("z-index", "60", "important")
      }, under)
      await sleep(400)
      const read = await page.evaluate(`(() => {
        const h = document.querySelector('header.header');
        const blur = h.querySelector('.header-glass-blur--pill');
        const cs = getComputedStyle(blur || h), hs = getComputedStyle(h);
        const link = h.querySelector('.header__action .header-icon, .level0 > menu-item > a, .header__logo-text');
        return { bg: cs.backgroundColor, filter: cs.backdropFilter || cs.webkitBackdropFilter, radius: hs.borderTopLeftRadius, border: hs.borderTopWidth + ' ' + hs.borderTopColor, shadow: hs.boxShadow.slice(0, 80), text: link ? getComputedStyle(link).color : '' };
      })()`) as { bg: string; text: string; filter: string }
      /* The colour behind the words: the glass over the panel's lightest and darkest. */
      const parse = (c: string) => { const n = (c.replace(/^color\(srgb/, "").match(/[\d.]+/g) ?? []).map(Number); return c.startsWith("color(srgb") ? [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1] : n }
      const lum = (r: number, g: number, b: number) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
      const glass = parse(read.bg), text = parse(read.text)
      const a = glass[3] ?? 1
      const worst = (under === "photo" ? [[255, 255, 255], [0, 0, 0], [238, 51, 51], [51, 170, 102], [255, 212, 0]] : [parse(under === "#ffffff" ? "255,255,255" : "11,11,11")]).map((u) => {
        const mix = [0, 1, 2].map((i) => glass[i] * a + u[i] * (1 - a))
        const L1 = lum(mix[0], mix[1], mix[2]), L2 = lum(text[0], text[1], text[2])
        return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
      })
      const ratio = Math.min(...worst)
      rows.push({ w, under, ...read, contrast: Math.round(ratio * 100) / 100 })
      report(`${w} over ${under}: glass ${read.bg}, ${read.filter}, text ${read.text}, contrast at worst ${ratio.toFixed(2)}:1`, ratio >= 4.5 && /blur/.test(read.filter))
      if (process.env.SHOTS !== "0") await page.screenshot({ path: join(OUT, `pill-${w}-${under.replace("#", "")}.png`), clip: { x: 0, y: 0, width: w, height: 140 } })
    }
    /* No backdrop-filter: the solid fallback. */
    await page.evaluate(() => { document.getElementById("__under")?.remove() })
    await close()
  }
  results.pill = rows
}

const RED = '<svg viewBox="0 0 100 30"><rect width="100" height="30" fill="#d11"/></svg>'
const BLUE = '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 30" onload="window.__pwned=1"><script>window.__pwned=2</script><foreignObject><iframe src="https://example.com"></iframe></foreignObject><image href="https://example.com/x.png"/><rect width="100" height="30" fill="#14d"/></svg>'

/** Which logo shows, by device and header state; the sticky logo's size; an SVG with a script in it runs nothing. */
async function logosCheck(browser: Browser) {
  console.log(`\nEach logo by device and header state (${TEMPLATE})\n`)
  const imported = await importTemplate(`materia/${TEMPLATE}`)
  const patch: Settings = { logo_image: "shopify://shop_images/creator-book.webp", logo_svg_mobile: RED, logo_svg_transparent: BLUE, transparent_header: true, transparent_on_mobile: true, logo_sticky_resize: true, logo_width_sticky: 60, logo_width_desktop: 150, sticky_header_type: "always" }
  const rows: unknown[] = []
  for (const w of [1440, 768, 390]) {
    const { page, close } = await open(browser, imported, patch, w)
    const seen = () => page.evaluate(`(() => {
      const box = document.querySelector('header-inner > .header__logo');
      const vis = [...box.querySelectorAll('img, .header__logo-text')].filter((el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0);
      const a = box.querySelector(':scope > a, :scope > h1');
      return { shown: vis.map((el) => el.className.replace('header__svg-logo', 'svg').trim()), scale: getComputedStyle(a).transform, w: Math.round(box.getBoundingClientRect().width), pwned: window.__pwned || 0 };
    })()`) as Promise<{ shown: string[]; scale: string; pwned: number }>
    const top = await seen()
    await page.evaluate(() => scrollTo(0, 900)); await sleep(800)
    const scrolled = await seen()
    const wantTop = "header__transparent-logo svg"
    const wantScrolled = w <= 1024 ? "header__mobile-logo svg" : "header__normal-logo header__normal-logo--desktop-only"
    rows.push({ w, top, scrolled })
    report(`${w}: at the top ${top.shown.join(", ")}; scrolled ${scrolled.shown.join(", ")} at ${scrolled.scale}; the SVG's script ran: ${scrolled.pwned ? "yes" : "no"}`, top.shown.length === 1 && top.shown[0] === wantTop && scrolled.shown.length === 1 && scrolled.shown[0] === wantScrolled && !scrolled.pwned && (w <= 1024 ? scrolled.scale === "none" : /matrix\(0\.4/.test(scrolled.scale)), { top, scrolled })
    if (process.env.SHOTS !== "0") { await page.evaluate(() => scrollTo(0, 0)); await sleep(500); await page.screenshot({ path: join(OUT, `logo-transparent-${w}.png`), clip: { x: 0, y: 0, width: w, height: 120 } }) }
    if (w === 1440) {
      const src = await page.evaluate(`document.querySelector('.header__transparent-logo').getAttribute('src')`) as string
      const svg = Buffer.from(src.split(",")[1], "base64").toString("utf8")
      report("the SVG drawn has no script, foreignObject, event attribute or outside address left", !/<script|<foreignObject|\son[a-z]+=|\shref="https?:/i.test(svg), svg.slice(0, 300))
    }
    await close()
  }
  results.logos = rows
}

void (async () => {
  const mode = process.argv[2] ?? "settings"
  if (mode === "settings") await settingsCheck()
  else {
    const browser = await puppeteer.launch({ executablePath: "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox"] })
    try {
      if (mode === "layouts") await layoutsCheck(browser)
      if (mode === "sticky") await stickyCheck(browser)
      if (mode === "pill") await pillCheck(browser)
      if (mode === "logos") await logosCheck(browser)
    } finally { await browser.close() }
  }
  writeFileSync(join(OUT, `results-${mode}-${TEMPLATE}.json`), JSON.stringify(results, null, 1))
  console.log(`\n${failures ? failures + " failed" : "all passed"}`)
  process.exit(failures ? 1 : 0)
})()

export type { Page }
