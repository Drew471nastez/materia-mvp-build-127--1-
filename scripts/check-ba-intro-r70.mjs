/**
 * Round 70: Before/After Slider 2's opening sweep, measured in Chromium on a
 * served template (Coldframe's hero):
 *
 *   TEMPLATE=lutshop PORT=4813 node <runner> scripts/serve-template-r67.ts
 *   node scripts/check-ba-intro-r70.mjs http://127.0.0.1:4813/
 *
 * Storefront: frames while it plays (rAF gaps, also at a 4x CPU throttle),
 * the range it sweeps, layout shift, reduced motion (no sweep), a touch drag
 * that stops it and carries on from the finger. Editor: the page served with
 * media-live-before-after.js and design mode, a server redraw (no replay), an
 * unrelated setting (no replay), switching the sweep off and on (plays once).
 */
import { createRequire } from "node:module"
const req = createRequire(process.cwd() + "/package.json")
const { chromium } = req("playwright")
const TARGET = process.argv[2] ?? "http://127.0.0.1:4813/"
const b = await chromium.launch()
async function run(label, opts, fn) {
  const ctx = await b.newContext({ viewport: opts.vp ?? { width: 1440, height: 900 }, deviceScaleFactor: 1, reducedMotion: opts.reduce ? "reduce" : "no-preference", hasTouch: !!opts.touch, isMobile: !!opts.touch })
  const page = await ctx.newPage()
  if (opts.throttle) { const c = await ctx.newCDPSession(page); await c.send("Emulation.setCPUThrottlingRate", { rate: 4 }) }
  await page.addInitScript(() => {
    window.__s = []; window.__ls = 0
    new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__ls += e.value }).observe({ type: "layout-shift", buffered: true })
    const tick = t => { const box = document.querySelector("[data-bam-compare]"); if (box) { const h = box.querySelector("[data-bam-handle]"), m = new DOMMatrixReadOnly(getComputedStyle(h).transform), w = box.getBoundingClientRect().width; window.__s.push([t, Math.round((50 + m.m41 / w * 100) * 100) / 100, box.classList.contains("is-intro")]) }; requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
  })
  await page.goto(TARGET, { waitUntil: "load" })
  await fn(page)
  const s = await page.evaluate(() => window.__s)
  const moving = s.filter((x, i) => i && x[1] !== s[i - 1][1])
  const first = moving[0], last = moving[moving.length - 1]
  let gaps = []; for (let i = 1; i < s.length; i++) if (first && s[i][0] >= first[0] && s[i][0] <= last[0]) gaps.push(s[i][0] - s[i - 1][0])
  gaps.sort((a, c) => a - c)
  const min = Math.min(...s.map(x => x[1])), max = Math.max(...s.map(x => x[1]))
  const css = await page.evaluate(() => { const h = document.querySelector("[data-bam-handle]"); const cs = getComputedStyle(h); return { left: cs.left, transform: cs.transform, width: h.getBoundingClientRect().width, knobX: (() => { const k = h.querySelector(".bam-compare__knob").getBoundingClientRect(), box = h.closest("[data-bam-compare]").getBoundingClientRect(); return ((k.left + k.width / 2 - box.left) / box.width * 100).toFixed(2) })(), pos: h.closest("[data-bam-compare]").style.getPropertyValue("--bam-pos") } })
  console.log(label, JSON.stringify({ frames: s.length, changed: moving.length, durMs: first ? Math.round(last[0] - first[0]) : 0, range: [min, max], p50: gaps[gaps.length >> 1]?.toFixed(1), p95: gaps[Math.floor(gaps.length * .95)]?.toFixed(1), over20: gaps.filter(g => g > 20).length, cls: await page.evaluate(() => window.__ls), ...css }))
  await ctx.close()
}
await run("intro", {}, p => p.waitForTimeout(4500))
await run("intro-4x", { throttle: true }, p => p.waitForTimeout(6000))
await run("reduce", { reduce: true }, p => p.waitForTimeout(3500))
await run("stop-on-touch", { vp: { width: 390, height: 844 }, touch: true }, async p => {
  await p.waitForFunction(() => document.querySelector("[data-bam-compare]")?.classList.contains("is-intro"), null, { timeout: 5000 })
  await p.waitForTimeout(500)
  const r = await p.evaluate(() => { const b = document.querySelector("[data-bam-compare]").getBoundingClientRect(); return { x: b.left + b.width * .3, y: b.top + b.height / 2 } })
  await p.mouse.move(r.x, r.y); await p.mouse.down(); await p.mouse.move(r.x + 60, r.y, { steps: 8 }); await p.mouse.up()
  await p.waitForTimeout(2500)
})

/* The editor */
{
const page = await b.newPage({ viewport: { width: 1440, height: 900 } })
await page.route(TARGET, async route => {
  const r = await route.fetch(); let html = await r.text()
  html = html.replace(/before-after-media-runtime\.js/g, "media-live-before-after.js").replace(`data-bam-root="slider-2"`, `data-bam-root="slider-2" data-bam-settings="{&quot;intro_reveal&quot;:true,&quot;start_position&quot;:50,&quot;show_labels&quot;:true,&quot;image_aspect&quot;:&quot;16 / 10&quot;}"`).replace("<head>", "<head><script>window.Shopify = Object.assign(window.Shopify || {}, {designMode: true})</script>")
  route.fulfill({ response: r, body: html })
})
await page.goto(TARGET, { waitUntil: "load" })
const sid = await page.evaluate(() => document.querySelector("[data-bam-root]").dataset.bamSection)
const live = await page.evaluate(() => !!window.MateriaBeforeAfterMedia)
const played1 = await page.waitForFunction(() => document.querySelector("[data-bam-compare]").classList.contains("is-intro"), null, { timeout: 5000 }).then(() => true, () => false)
await page.waitForTimeout(3200)
// server redraw: the section's markup replaced by a fresh copy
await page.evaluate(() => { const wrap = document.querySelector("[data-bam-root]").closest("[id^=shopify-section-]"); wrap.innerHTML = wrap.innerHTML; document.dispatchEvent(new CustomEvent("shopify:section:load")) })
const replay = await page.waitForFunction(() => document.querySelector("[data-bam-compare]").classList.contains("is-intro"), null, { timeout: 2500 }).then(() => true, () => false)
// a settings change that is not the sweep (start position) must not replay either
await page.evaluate(id => document.dispatchEvent(new CustomEvent("storelib:settings-change", { detail: { section: id, settings: { handle_size: 48 } } })), sid)
const replay2 = await page.waitForFunction(() => document.querySelector("[data-bam-compare]").classList.contains("is-intro"), null, { timeout: 1500 }).then(() => true, () => false)
// switching the sweep off then on plays it once to show it
await page.evaluate(id => document.dispatchEvent(new CustomEvent("storelib:settings-change", { detail: { section: id, settings: { intro_reveal: false } } })), sid)
await page.waitForTimeout(300)
await page.evaluate(id => document.dispatchEvent(new CustomEvent("storelib:settings-change", { detail: { section: id, settings: { intro_reveal: true } } })), sid)
const toggled = await page.waitForFunction(() => document.querySelector("[data-bam-compare]").classList.contains("is-intro"), null, { timeout: 2500 }).then(() => true, () => false)
console.log(JSON.stringify({ live, played1, replayAfterRedraw: replay, replayAfterOtherSetting: replay2, playsWhenSwitchedOn: toggled }))

}
await b.close()
