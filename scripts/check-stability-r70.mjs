/**
 * Round 70, measured in Chromium on the built previews (public/theme-previews).
 *
 *   node scripts/check-stability-r70.mjs [wishlist|redraw|variants|all] [--slug clothing]
 *
 * WISHLIST  A page in the marketplace's frames, as theme-preview.tsx frames
 *           it: sandboxed without an origin, each next page in a new frame,
 *           a page drawn ahead on a hover. A heart is pressed, the Wishlist
 *           page is opened, then another page: is the heart there, and the
 *           count? (The harness below follows theme-preview.tsx's protocol:
 *           handoff, go, intent, and round 70's state message.)
 * REDRAW    Every section of a home page drawn again five times, as the
 *           builder does (a new element, its inline scripts run again, then
 *           shopify:section:load): the window and document listeners still
 *           attached after, and the Swipers left running on elements no
 *           longer in the page.
 * VARIANTS  Every option of the main product, Featured product and the
 *           quick view: the form's variant id, the price shown, the sticky
 *           bar and the button agree with the variant data; Add to cart
 *           puts that variant in the cart.
 *
 * Needs the previews built. On previews built before round 70, --patch
 * serves them with round 70's shim and theme.js hunks put in (read from
 * git: r70-base against the working tree), the "after" without a rebuild;
 * without it they measure the "before".
 */
import { createServer } from "node:http"
import { readFileSync, existsSync, statSync } from "node:fs"
import { join, extname } from "node:path"
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"

const require = createRequire(import.meta.url)
let chromium
try { ({ chromium } = require("playwright")) } catch { ({ chromium } = require("/opt/node22/lib/node_modules/playwright")) }

const args = process.argv.slice(2)
const what = args.find((a) => !a.startsWith("--")) ?? "all"
const slug = args.includes("--slug") ? args[args.indexOf("--slug") + 1] : "clothing"
const PUBLIC = join(process.cwd(), "public")
/* --patch: [old, new] text pairs, round 70's changes to the shim, the cart shim and theme.js. */
const between = (t, a, b) => { const i = t.indexOf(a); const j = t.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error(`--patch: ${a.slice(0, 40)} not found`); return t.slice(i, j) }
const was = (f) => execFileSync("git", ["show", `r70-base:${f}`], { encoding: "utf8", maxBuffer: 64 << 20 })
const now = (f) => readFileSync(f, "utf8")
const PATCH = !args.includes("--patch") ? null : {
  html: [
    [between(was("scripts/build-template-previews.ts"), "function mem(scope)", "\n/* Round 28 (framing)"), between(now("scripts/build-template-previews.ts"), "/* Round 70: the marketplace draws", "\n/* Round 28 (framing)")],
    [between(was("scripts/build-template-previews.ts"), 'try{Object.defineProperty(W,"cookieStore"', "var ROOT="), between(now("scripts/build-template-previews.ts"), 'try{Object.defineProperty(W,"cookieStore"', "var ROOT=")],
    [between(was("scripts/theme-templates/preview-cart.ts"), "try{if(!W.name||names())", "\nfunction carry"), between(now("scripts/theme-templates/preview-cart.ts"), "try{if(!W.name||names())", "\nfunction carry")],
  ],
  theme: [[between(was("theme-packages/materia/base/assets/theme.js"), "class SlideWithThumbs", "  ensureStarted() {"), between(now("theme-packages/materia/base/assets/theme.js"), "class SlideWithThumbs", "  ensureStarted() {")]],
}
const patch = (text, pairs) => pairs.reduce((t, [a, b]) => t.split(a).join(b), text)
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webp": "image/webp", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg" }

/* The marketplace's frames, by theme-preview.tsx's protocol. */
const HARNESS = `<!doctype html><meta charset="utf-8"><body style="margin:0"><div id="stage" style="position:relative;width:1280px;height:800px"></div><script>
var frames=[],state=null;
function add(src,parked){var f=document.createElement("iframe");f.sandbox="allow-scripts";f.src=src;if(state)f.name=state;f.style.cssText="position:absolute;inset:0;width:100%;height:100%;border:0;"+(parked?"opacity:0;pointer-events:none":"");f.dataset.parked=parked?"1":"";document.getElementById("stage").appendChild(f);frames.push(f);return f}
var front=add(new URLSearchParams(location.search).get("src"));
addEventListener("message",function(e){var d=e.data||{};var f=frames.find(function(x){return x.contentWindow===e.source});if(!f)return;
 if(d.type==="storelib:template-preview"||d.type==="storelib:template-preview-background")e.source.postMessage({type:"storelib:template-preview-handoff"},"*");
 if(d.type==="storelib:template-preview-go"&&f===front){var p=frames.find(function(x){return x.dataset.parked&&x.getAttribute("src")===d.href});if(!p)p=add(d.href);p.dataset.parked="";p.style.opacity="1";p.style.pointerEvents="";frames.filter(function(x){return x!==p}).forEach(function(x){x.remove()});frames=[p];front=p}
 if(d.type==="storelib:template-preview-intent"&&f===front){frames.filter(function(x){return x.dataset.parked}).forEach(function(x){x.remove()});frames=frames.filter(function(x){return !x.dataset.parked});add(d.href,true)}
 if(d.type==="storelib:template-preview-state"&&f===front&&typeof d.name==="string"){state=d.name;frames.forEach(function(x){if(x!==f)x.contentWindow.postMessage({type:"storelib:template-preview-state",name:d.name},"*")})}
});</script>`

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x")
  if (url.pathname === "/__harness.html") { res.writeHead(200, { "Content-Type": "text/html" }); res.end(HARNESS); return }
  const file = join(PUBLIC, decodeURIComponent(url.pathname))
  if (!file.startsWith(PUBLIC) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return }
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream", "Access-Control-Allow-Origin": "*" })
  if (PATCH && file.endsWith(".html")) res.end(patch(readFileSync(file, "utf8"), PATCH.html))
  else if (PATCH && /[\\/]_base[\\/]a[\\/]theme\.[0-9a-f]+\.js$/.test(file)) res.end(patch(readFileSync(file, "utf8"), PATCH.theme))
  else res.end(readFileSync(file))
})
await new Promise((r) => server.listen(0, "127.0.0.1", r))
const BASE = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch()
const results = []
const say = (line) => { console.log(line); results.push(line) }

async function wishlist() {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await p.goto(`${BASE}/__harness.html?src=/theme-previews/${slug}/collections/all.html`)
  await p.waitForTimeout(2500)
  const last = () => p.frames().filter((f) => f !== p.mainFrame()).at(-1)
  let f = last()
  /* A pointer rests on the Wishlist link first: that page is drawn ahead, before the heart is pressed. */
  await f.evaluate(() => { const a = document.querySelector('a[href*="wishlist.html"]'); if (a) parent.postMessage({ type: "storelib:template-preview-intent", href: new URL(a.href).pathname }, "*") })
  await p.waitForTimeout(2000)
  await f.evaluate(() => document.querySelector("button-wishlist")?.click())
  await p.waitForTimeout(400)
  const pressed = await f.evaluate(() => JSON.parse(localStorage.getItem("materia__wishlist-items") || "[]").length)
  await f.evaluate(() => document.querySelector('a[href*="wishlist.html"]')?.click())
  await p.waitForTimeout(2500)
  f = last()
  const page = await f.evaluate(() => ({ cards: document.querySelectorAll("[data-wishlist-card]:not([data-wishlist-sample])").length, empty: !document.querySelector("[data-wishlist-empty]")?.hidden, bubble: [...document.querySelectorAll(".wishlist-count")].map((e) => e.textContent.trim()).join(",") }))
  await f.evaluate(() => document.querySelector('a[href*="collections/all.html"]')?.click())
  await p.waitForTimeout(2000)
  f = last()
  const next = await f.evaluate(() => ({ active: document.querySelectorAll("button-wishlist.active").length, bubble: [...document.querySelectorAll(".wishlist-count")].map((e) => e.textContent.trim()).join(",") }))
  say(`wishlist (${slug}): pressed ${pressed}; Wishlist page cards ${page.cards}, empty shown ${page.empty}, count ${page.bubble}; next page hearts on ${next.active}, count ${next.bubble}`)
  await p.close()
  return pressed === 1 && page.cards === 1 && !page.empty && next.active >= 1
}

async function redraw() {
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  await p.addInitScript(() => {
    const live = (window.__live = new Map())
    const key = (t, type, o) => (t === window ? "w" : "d") + type + !!(o === true || (o && o.capture))
    const add = EventTarget.prototype.addEventListener, rm = EventTarget.prototype.removeEventListener
    for (const T of [Window.prototype, Document.prototype]) {
      T.addEventListener = function (type, fn, o) { const k = key(this, type, o); let m = live.get(k); if (!m) live.set(k, (m = new Set())); m.add(fn); if (o && o.signal) o.signal.addEventListener("abort", () => m.delete(fn)); return add.call(this, type, fn, o) }
      T.removeEventListener = function (type, fn, o) { live.get(key(this, type, o))?.delete(fn); return rm.call(this, type, fn, o) }
    }
    window.__sw = []
    let S
    Object.defineProperty(window, "Swiper", { configurable: true, get: () => S, set: (v) => { S = typeof v === "function" ? new Proxy(v, { construct: (t, a) => { const i = Reflect.construct(t, a); window.__sw.push(i); return i } }) : v } })
  })
  await p.goto(`${BASE}/theme-previews/${slug}/index.html`, { waitUntil: "load" })
  await p.waitForTimeout(1500)
  const count = () => p.evaluate(() => [...window.__live.values()].reduce((n, m) => n + m.size, 0))
  const before = await count()
  for (let i = 0; i < 5; i++) {
    await p.evaluate(() => document.querySelectorAll(".shopify-section").forEach((el) => {
      el.dispatchEvent(new CustomEvent("shopify:section:unload", { bubbles: true }))
      const fresh = el.cloneNode(true)
      fresh.querySelectorAll("script").forEach((o) => { const s = document.createElement("script"); for (const a of o.attributes) if (a.name !== "src") s.setAttribute(a.name, a.value); if (!o.src) s.textContent = "{try{" + o.textContent + "\n}catch(e){}}"; o.replaceWith(s) })
      el.replaceWith(fresh)
      fresh.dispatchEvent(new CustomEvent("shopify:section:load", { bubbles: true }))
    }))
    await p.waitForTimeout(150)
  }
  const after = await count()
  const dead = await p.evaluate(() => window.__sw.filter((s) => !s.destroyed && s.el && !s.el.isConnected).length)
  say(`redraw (${slug} home, every section five times): window/document listeners ${before} -> ${after} (+${after - before}; inline scripts' own are taken off by the canvas, not here); Swipers running on elements gone from the page: ${dead}`)
  await p.close()
  return dead === 0
}

async function variants() {
  let checks = 0, bad = 0
  const pages = [["main product", "/theme-previews/posters/products/in-full-bloom-print.html", false], ["main product, one sold out", "/theme-previews/clothing/products/wool-overcoat-camel.html", false], ["Featured product", "/theme-previews/clothing/index.html", false], ["quick view", "/theme-previews/posters/collections/all.html", true]]
  for (const [label, path, qv] of pages) {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await p.goto(BASE + path, { waitUntil: "load" })
    await p.waitForTimeout(800)
    if (qv) { await p.evaluate(() => document.querySelector("button-quickview")?.onThisClick()); await p.waitForTimeout(1500) }
    const rows = await p.evaluate(async (qv) => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
      const out = []
      if (qv) {
        const root = [...document.querySelectorAll(".tingle-modal [data-qv]")].pop()
        if (!root) return null
        for (const v of JSON.parse(root.querySelector("[data-qv-variants]").textContent).slice(0, 6)) {
          v.options.forEach((val, i) => { const b = [...root.querySelectorAll(`[data-qv-option="${i}"] [data-value]`)].find((x) => x.dataset.value === val); if (b && b.getAttribute("aria-pressed") !== "true") b.click() })
          await sleep(150)
          const btn = root.querySelector("[data-qv-atc-label]")?.closest("button")
          out.push({ ok: root.querySelector("[data-qv-id]")?.value === String(v.id) && root.querySelector("[data-qv-now]")?.textContent.replace(/[^\d.]/g, "") === (v.price / 100).toFixed(2) && !!v.available === !btn?.disabled })
        }
        return out
      }
      const picker = document.querySelector("variant-radios-detail[data-section], variant-radios[data-section]")
      if (!picker) return null
      const data = JSON.parse((picker.querySelector("[data-variant-data]") || document.querySelector("[data-variant-data]")).textContent)
      const form = document.getElementById("product-form-" + picker.dataset.section)
      const sets = [...picker.querySelectorAll("fieldset")]
      for (const v of data.slice(0, 6)) {
        sets.forEach((fs, i) => { const input = [...fs.querySelectorAll("input[type=radio]")].find((x) => x.value === v.options[i]); if (input && !input.checked) (fs.querySelector(`label[for="${input.id}"]`) || input).click() })
        await sleep(350)
        const box = picker.closest("section, .shopify-section") || document
        const price = (box.querySelector(".price-regular .price, .price .price-item--regular, .price") || {}).textContent || ""
        const sticky = document.querySelector("sticky-add-cart [name=id]")
        const btn = [...form.elements].find((e) => e.type === "submit" || e.name === "add")
        out.push({ ok: form.querySelector("[name=id]").value === v.id && (!sticky || picker.dataset.section !== "main" || sticky.value === v.id) && price.replace(/[^\d.]/g, "").includes((v.price / 100).toFixed(2)) && !!v.available === !btn?.disabled })
      }
      const btn = [...form.elements].find((e) => e.type === "submit" || e.name === "add")
      if (btn && !btn.disabled) { const id = form.querySelector("[name=id]").value; btn.click(); await sleep(900); const c = await fetch("/cart.js").then((r) => r.json()).catch(() => ({ items: [] })); out.push({ ok: (c.items || []).some((i) => String(i.variant_id || i.id) === id), add: true }) }
      return out
    }, qv)
    if (!rows) { say(`variants, ${label}: no picker found`); bad++; await p.close(); continue }
    const wrong = rows.filter((r) => !r.ok).length
    checks += rows.length
    bad += wrong
    say(`variants, ${label}: ${rows.length} checks (${rows.filter((r) => r.add).length ? "with Add to cart" : "no Add to cart, sold out or none"}), ${wrong} wrong`)
    await p.close()
  }
  return bad === 0
}

let ok = true
try {
  if (what === "wishlist" || what === "all") ok = (await wishlist()) && ok
  if (what === "redraw" || what === "all") ok = (await redraw()) && ok
  if (what === "variants" || what === "all") ok = (await variants()) && ok
} finally {
  await browser.close()
  server.close()
}
console.log(ok ? "\nall measured as expected" : "\nsome measurements were not as expected")
process.exit(ok ? 0 : 1)
