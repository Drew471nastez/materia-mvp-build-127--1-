/**
 * ===========================================================================
 *  ROUND 71: A BIGGER LOGO MAKES A TALLER HEADER, NEVER A MOVED ONE
 * ===========================================================================
 *   npx tsx scripts/check-header-logo-size-r71.ts
 *     TEMPLATE=creator         which template (default creator)
 *     DESIGNS=left,center      which header designs (default all six)
 *     STYLES=bar,pill          bar and pill (default both)
 *     WIDTHS=390,768,1280      viewport widths (default 360,390,768,1280,1440)
 *     LOGOS=svg,image          an SVG logo (3:1) and the template's picture logo
 *     OUT=<dir>                results.json
 *     EXTRA='{...}'            header settings added to every step (e.g. a search bar)
 *     SWEEP=0 SHIFT=0          skip the sweeps or the layout shift part
 *     OLD_FILES=1              r71-base's header files (an installed store) through today's compat fix
 *
 * Round 72: the bar no longer grows with the logo's width (the owner: "now
 * the headers are too fat for no reason"). The sweep now asks for a bar of
 * Header height, the logo painted at its width until it fills Header height
 * less 16px, its box exactly the painted logo; EXTRA='{"logo_height":100}'
 * sweeps a Logo height, the one way to a taller bar.
 *
 * The owner, round 71: as the logo width grows (desktop or phone) the logo
 * must not move left or right or be cut off by a fixed header height; the
 * header grows with it once the logo needs more room than the header's
 * normal height, and never drops below that height for a small logo.
 *
 * For every design, style and width the logo width is swept from small to
 * the slider's top. Each step reads, in Chromium, the drawn logo picture
 * (its box, and what object-fit really paints inside it), the header's
 * height, whether the picture leaves the header, and the header's own boxes
 * overlapping (logo, menus, icons, menu button). Then the page is scrolled
 * (sticky, transparent to solid), and the layout shift of the header is
 * read from the browser's own layout-shift entries.
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { join } from "node:path"
import puppeteer, { type Browser } from "puppeteer-core"
import { importTemplate, serve, type ImportedTemplate } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const TEMPLATE = process.env.TEMPLATE ?? "creator"
const OUT = process.env.OUT ?? "/tmp/header-logo-r71"
mkdirSync(OUT, { recursive: true })
let failures = 0
const report = (name: string, ok: boolean, detail?: unknown) => {
  if (!ok) failures++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${name}${detail === undefined ? "" : `  ${JSON.stringify(detail).slice(0, 500)}`}`)
}
type Settings = Record<string, unknown>

const SAVED = new WeakMap<object, Settings>()
function built(imported: ImportedTemplate, patch: Settings) {
  const b = auditSite(imported, TEMPLATE, false, { own: true })
  const pages = b.site.pages as unknown as Record<string, { type: string; settings?: Settings }[]>
  for (const p of Object.values(pages)) for (const s of p) if (s.type === "theme-header") {
    if (!SAVED.has(s)) SAVED.set(s, { ...(s.settings ?? {}) })
    s.settings = { ...SAVED.get(s)!, ...patch }
  }
  return b
}

async function open(browser: Browser, imported: ImportedTemplate, patch: Settings, width: number) {
  const b = built(imported, patch)
  const { base, server } = await serve(b, join("scripts", "theme-templates", "products", TEMPLATE))
  const page = await browser.newPage()
  await page.evaluateOnNewDocument(`
    window.__name = (f) => f;
    window.__cls = 0; window.__hcls = 0; window.__shifts = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__cls += e.value; const inHeader = (e.sources || []).some((s) => s.node && (s.node.nodeType === 3 ? s.node.parentElement : s.node)?.closest?.('header.header')); if (inHeader) window.__hcls += e.value; window.__shifts.push({ v: e.value, h: inHeader }); } }).observe({ type: 'layout-shift', buffered: true });
  `)
  await page.setViewport({ width, height: width < 700 ? 844 : 900, deviceScaleFactor: 1, isMobile: width < 700, hasTouch: width < 700 })
  await page.goto(base + "/", { waitUntil: "networkidle0", timeout: 90000 }).catch(() => {})
  await sleep(500)
  return { page, close: async () => { await page.close(); server.close() } }
}

/** The visible logo picture: its box, what object-fit paints in it, the header's box, and overlaps between the header's parts. */
const READ = `(() => {
  const h = document.querySelector('header.header');
  const hb = h.getBoundingClientRect();
  const box = document.querySelector('header-inner > .header__logo');
  const imgs = [...box.querySelectorAll('img')].filter((el) => getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0);
  const img = imgs[0];
  let logo = null;
  if (img) {
    const b = img.getBoundingClientRect();
    const nw = img.naturalWidth || Number(img.getAttribute('width')) || b.width, nh = img.naturalHeight || Number(img.getAttribute('height')) || b.height;
    const ratio = nw / nh;
    const fit = getComputedStyle(img).objectFit;
    let pw = b.width, ph = b.height;
    if (fit === 'contain') { if (b.width / b.height > ratio) pw = b.height * ratio; else ph = b.width / ratio; }
    const pos = getComputedStyle(img).objectPosition.split(' ');
    const fx = pos[0].endsWith('%') ? parseFloat(pos[0]) / 100 : pos[0] === 'left' ? 0 : pos[0] === 'right' ? 1 : 0.5;
    const px = b.left + (b.width - pw) * fx;
    logo = { x: +b.left.toFixed(1), y: +b.top.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1), paintX: +px.toFixed(1), paintW: +pw.toFixed(1), paintH: +ph.toFixed(1), ratio: +ratio.toFixed(3), cls: img.className };
  }
  /* Is any part of the picture outside the header (or the box the header clips to)? */
  let clipped = false;
  if (img) { const b = img.getBoundingClientRect(); if (b.top < hb.top - 0.5 || b.bottom > hb.bottom + 0.5) clipped = true;
    for (let el = img.parentElement; el && el !== document.body; el = el.parentElement) { const cs = getComputedStyle(el); if (cs.overflow !== 'visible' || cs.overflowY !== 'visible') { const r = el.getBoundingClientRect(); if (b.top < r.top - 0.5 || b.bottom > r.bottom + 0.5 || b.left < r.left - 0.5 || b.right > r.right + 0.5) { clipped = el.tagName + '.' + String(el.className).slice(0, 30); break; } } } }
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return b.width && b.height ? { x: b.left, y: b.top, w: b.width, h: b.height } : null; };
  const inner = h.querySelector('header-inner');
  const lists = [...h.querySelectorAll('.header__menu nav:not(.mobile) .horizontal-list')].map((ul) => { const kids = [...ul.children].filter((li) => li.matches('li') && li.getBoundingClientRect().width); if (!kids.length) return null; const a = kids[0].getBoundingClientRect(), z = kids[kids.length - 1].getBoundingClientRect(); return { x: a.left, y: a.top, w: z.right - a.left, h: a.height }; }).filter(Boolean);
  const icons = [...h.querySelectorAll('.header__action > *')].map(r).filter(Boolean);
  const iconBox = icons.length ? { x: Math.min(...icons.map((i) => i.x)), y: Math.min(...icons.map((i) => i.y)), w: Math.max(...icons.map((i) => i.x + i.w)) - Math.min(...icons.map((i) => i.x)), h: Math.max(...icons.map((i) => i.h)) } : null;
  const logoBox = img ? r(img) : r(inner.querySelector(':scope > .header__logo a'));
  const boxes = [['logo', logoBox], ...lists.map((l, i) => ['menu' + i, l]), ['icons', iconBox], ['toggle', r(h.querySelector('.nav-toggle'))]].filter((b) => b[1]);
  const hit = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
  const overlaps = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (hit(boxes[i][1], boxes[j][1])) overlaps.push(boxes[i][0] + '/' + boxes[j][0]);
  /* The room beside the logo on its own row: a centred logo may be pushed aside by what is beside it (never covered), and only then. */
  let room = null;
  if (logoBox) { const same = boxes.filter((b) => b[0] !== 'logo' && b[1].y < logoBox.y + logoBox.h && logoBox.y < b[1].y + b[1].h).map((b) => b[1]); const right = same.filter((b) => b.x >= logoBox.x + logoBox.w - 1).map((b) => b.x - (logoBox.x + logoBox.w)); const left = same.filter((b) => b.x + b.w <= logoBox.x + 1).map((b) => logoBox.x - (b.x + b.w)); room = Math.round(Math.min(...right, ...left, 9999)); }
  return { headerH: +hb.height.toFixed(1), headerTop: +hb.top.toFixed(1), logo, clipped, overlaps, room, scrollW: document.documentElement.scrollWidth - innerWidth };
})()`

type Read = { room: number | null; headerH: number; headerTop: number; logo: null | { x: number; y: number; w: number; h: number; paintX: number; paintW: number; paintH: number; ratio: number }; clipped: boolean | string; overlaps: string[]; scrollW: number }

const EXTRA_SETTINGS: Settings = process.env.EXTRA ? JSON.parse(process.env.EXTRA) as Settings : {}
const DESIGNS = ["left_inline", "left", "center_split", "center_below", "center", "two_rows"]
/* A 3:1 wordmark: at the desktop slider's top (396px) it needs 132px of height, far over the 64px bar. */
const SVG3 = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 100"><rect width="300" height="100" fill="#1d3557"/><rect x="10" y="10" width="40" height="80" fill="#e63946"/></svg>'

export async function sweep(browser: Browser, imported: ImportedTemplate, opts: { design: string; style: string; width: number; logo: "svg" | "image"; extra?: Settings }) {
  const mobile = opts.width <= 1024
  const steps = mobile ? [40, 80, 120, 160, 200, 230] : [60, 120, 180, 240, 300, 396]
  const rows: (Read & { lw: number })[] = []
  const logoPatch: Settings = opts.logo === "svg" ? { logo_svg: SVG3, logo_svg_mobile: "", logo_image: "" } : {}
  const normal = mobile ? 64 : 64
  for (const lw of steps) {
    const patch: Settings = { logo_position: opts.design, header_style: opts.style, header_height: 64, header_height_mobile: 64, secondary_menu: ["center", "center_below", "two_rows"].includes(opts.design) ? "footer" : "", ...logoPatch, ...(process.env.EXTRA ? JSON.parse(process.env.EXTRA) as Settings : {}), ...(opts.extra ?? {}), [mobile ? "logo_width_mobile" : "logo_width_desktop"]: lw }
    const { page, close } = await open(browser, imported, patch, opts.width)
    const read = await page.evaluate(READ) as Read
    rows.push({ lw, ...read })
    await close()
  }
  /* Judge the sweep. */
  const name = `${opts.style} ${opts.design} ${opts.width} ${opts.logo}${opts.extra ? " " + JSON.stringify(opts.extra) : ""}`
  const first = rows[0].logo
  const problems: string[] = []
  const pushed: string[] = []
  const twoRow = !mobile && (opts.design === "center_below" || opts.design === "two_rows")
  const base = twoRow ? 64 + 48 : normal
  for (const r of rows) {
    if (!r.logo) { problems.push(`${r.lw}: no logo drawn`); continue }
    /* Changed on purpose (r72): the owner, "now the headers are too fat for no reason". The bar stays Header height; the logo is painted at the width asked (or the screen's cap) until it fills Header height less 16px, then at that height, in its own shape (its box is what is painted). A Logo height (EXTRA) is the only way to a taller bar. */
    const room = (EXTRA_SETTINGS.logo_height_mobile && mobile ? Number(EXTRA_SETTINGS.logo_height_mobile) : EXTRA_SETTINGS.logo_height && !mobile ? Number(EXTRA_SETTINGS.logo_height) : 64 - 16)
    const grows = mobile ? !!EXTRA_SETTINGS.logo_height_mobile : !!EXTRA_SETTINGS.logo_height
    const lw = grows ? Infinity : r.lw
    const cap = Math.min(mobile ? Math.min(lw, opts.width * 0.42) : Math.min(lw, opts.width * 0.36), room * r.logo.ratio)
    if (Math.abs(r.logo.paintW - cap) > 1.5) problems.push(`${r.lw}: painted ${r.logo.paintW}px wide, want ${Math.round(cap)}`)
    if (Math.abs(r.logo.w - r.logo.paintW) > 1.5) problems.push(`${r.lw}: its box ${r.logo.w}px is wider than the logo painted in it (${r.logo.paintW}px)`)
    if (r.clipped) problems.push(`${r.lw}: cut off by ${r.clipped === true ? "the header" : r.clipped}`)
    if (r.headerH < base - 0.5) problems.push(`${r.lw}: header ${r.headerH}px under its normal ${base}`)
    const need = grows ? Math.max(base, r.logo.paintH + 16 + (twoRow ? 48 : 0)) : base
    if (Math.abs(r.headerH - need) > 1.5) problems.push(`${r.lw}: header ${r.headerH}px, want ${Math.round(need)}`)
    if (r.overlaps.length) problems.push(`${r.lw}: overlaps ${r.overlaps.join(",")}`)
    if (r.scrollW > 0) problems.push(`${r.lw}: page ${r.scrollW}px wider than the screen`)
    /* Sideways: a left logo keeps its left edge, a centred one keeps its centre. */
    if (first && r.lw !== rows[0].lw) {
      const leftAligned = mobile ? false : (opts.design === "left" || opts.design === "left_inline" || opts.design === "two_rows")
      const mLeft = mobile && (opts.extra?.logo_position_mobile === "left" || opts.extra?.mobile_layout === "logo_first")
      if (leftAligned || mLeft) { if (Math.abs(r.logo.paintX - first.paintX) > 1.5) problems.push(`${r.lw}: left edge moved ${first.paintX} > ${r.logo.paintX}`) }
      else { const c0 = first.paintX + first.paintW / 2, c1 = r.logo.paintX + r.logo.paintW / 2; if (Math.abs(c1 - c0) > 1.5) { if ((r.room ?? 9999) <= 60) pushed.push(`${r.lw}: pushed ${(c1 - c0).toFixed(1)}px by what is beside it (${r.room}px apart)`); else problems.push(`${r.lw}: centre moved ${c0.toFixed(1)} > ${c1.toFixed(1)} with ${r.room}px of room`) } }
    }
  }
  const heights = rows.map((r) => `${r.lw}:${r.headerH}`).join(" ")
  report(`${name}: header ${heights}${pushed.length ? "; " + pushed.join("; ") : ""}`, problems.length === 0, problems.length ? problems : undefined)
  return { name, rows, problems, pushed }
}

/** The header's own layout shift through load, a scroll down, and back to the top (sticky; transparent to solid). */
export async function shiftCheck(browser: Browser, imported: ImportedTemplate, patch: Settings, width: number) {
  const { page, close } = await open(browser, imported, patch, width)
  const before = await page.evaluate(READ) as Read
  await page.evaluate(() => scrollTo(0, 900)); await sleep(600)
  const stuck = await page.evaluate(READ) as Read
  await page.evaluate(() => scrollTo(0, 860)); await sleep(600)
  const up = await page.evaluate(READ) as Read
  await page.evaluate(() => scrollTo(0, 0)); await sleep(700)
  const cls = await page.evaluate("({ all: window.__cls, header: window.__hcls })") as { all: number; header: number }
  await close()
  return { before, stuck, up, cls }
}

void (async () => {
  if (process.argv[1] && !process.argv[1].includes("check-header-logo-size-r71")) return
  /* OLD_FILES=1: the header files of r71-base (what an installed store has), drawn through today's compat engine (its head fix, lib/storelib-theme/compat/header-logo-fix.ts). */
  const imported = await importTemplate(`materia/${TEMPLATE}`, process.env.OLD_FILES === "1" ? (files) => {
    for (const rel of ["sections/header.liquid", "assets/header-layout.css", "assets/live-header.js", "snippets/top-search-header.liquid"]) {
      const key = [...files.keys()].find((k) => k === rel || k.endsWith("/" + rel))
      if (key) files.set(key, execFileSync("git", ["show", `${process.env.OLD_REF ?? "r71-base"}:theme-packages/materia/base/${rel}`]))
    }
  } : undefined)
  const browser = await puppeteer.launch({ executablePath: "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox"] })
  const results: unknown[] = []
  try {
    const designs = process.env.DESIGNS ? process.env.DESIGNS.split(",") : DESIGNS
    const styles = (process.env.STYLES ?? "bar,pill").split(",")
    const widths = (process.env.WIDTHS ?? "360,390,768,1280,1440").split(",").map(Number)
    const logos = (process.env.LOGOS ?? "svg,image").split(",") as ("svg" | "image")[]
    console.log(`\nLogo width sweeps (${TEMPLATE})\n`)
    if (process.env.SWEEP !== "0") for (const style of styles) for (const design of designs) for (const width of widths) for (const logo of logos) {
      /* The phone bar is one layout whatever the desktop design: sweep it once per style, plus Logo left and Logo first. */
      if (width <= 1024 && design !== designs[0]) continue
      results.push(await sweep(browser, imported, { design, style, width, logo, extra: width <= 1024 ? { logo_position_mobile: "center", mobile_layout: "menu_first" } : undefined }))
      if (width <= 1024 && logo === logos[0]) {
        results.push(await sweep(browser, imported, { design, style, width, logo, extra: { logo_position_mobile: "left" } }))
        results.push(await sweep(browser, imported, { design, style, width, logo, extra: { mobile_layout: "logo_first" } }))
      }
    }
    if (process.env.SHIFT !== "0") {
      console.log(`\nLayout shift with a big logo: sticky, transparent, pill (${TEMPLATE})\n`)
      for (const width of [390, 1280]) for (const extra of [{}, { sticky_header_type: "always" }, { transparent_header: true, transparent_on_mobile: true }, { header_style: "pill" }, { logo_sticky_resize: true, logo_width_sticky: 120 }]) {
        const lw = process.env.SMALL === "1" ? { logo_width_mobile: 60, logo_width_desktop: 90 } : width <= 1024 ? { logo_width_mobile: 200 } : { logo_width_desktop: 360 }
        const s = await shiftCheck(browser, imported, { logo_svg: SVG3, header_height: 64, header_height_mobile: 64, ...lw, ...extra }, width)
        const stuckOk = !s.stuck.clipped || (extra as Settings).header_style === "pill"
        report(`${width} ${JSON.stringify(extra)}: header ${s.before.headerH}px at the top, ${s.stuck.headerH}px scrolled; header CLS ${s.cls.header.toFixed(4)} (page ${s.cls.all.toFixed(4)}); cut off scrolled: ${s.stuck.clipped || "no"}`, s.cls.header === 0 && stuckOk && !s.before.clipped)
        results.push({ width, extra, ...s })
      }
    }
  } finally { await browser.close() }
  writeFileSync(join(OUT, `results-${TEMPLATE}.json`), JSON.stringify(results, null, 1))
  console.log(`\n${failures ? failures + " failed" : "all passed"}`)
  process.exit(failures ? 1 : 0)
})()
