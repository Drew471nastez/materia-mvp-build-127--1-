/**
 * ===========================================================================
 *  A REDLINE GARMENT TURNS BACK AS SMOOTHLY AS IT TURNS (round 70)
 * ===========================================================================
 * The owner: when the pointer leaves a garment on Kurb Club Redline's rail
 * (sections/boutique-rail.liquid), "it goes to its natural state, very ugly".
 * Served as a website draws it (and with DESIGN=1 in design mode, as the
 * builder's canvas does), the second garment is pointed at and let go, every
 * animation frame sampled: its two views' turn (degrees) and opacity, the
 * neighbours' slide and the price tag (px). Three runs: pointed at until the
 * turn is over, and let go mid-turn at 120 and 250 ms.
 *
 *   max change per 16.7 ms   enter / leave, for each measure: letting go
 *                            should be no harsher than pointing
 *   see-through frames       neither view drawn at 90% or more
 *   edge-on frames           after letting go, the front still drawn while
 *                            turned past 55 degrees over the side view
 *
 *   node_modules/.bin/esbuild scripts/check-rail-hover-r70.ts --bundle --platform=node --format=esm --packages=external --outfile=.wb-probe/rail.mjs && node .wb-probe/rail.mjs
 *     DESIGN=1   design mode      CPU=4   CPU slowed four times
 */
import { join } from "node:path"
import { createRequire } from "node:module"
import { importTemplate, siteFor, serve } from "../scripts/theme-templates/site"
import { SAMPLE_SHOPS } from "../scripts/theme-templates/shops"
const require = createRequire(import.meta.url)
const { chromium } = require("playwright")
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function main() {
  const imported = await importTemplate("materia/rail")
  const built = siteFor(imported, { name: "Shop", products: SAMPLE_SHOPS.rail?.products ?? SAMPLE_SHOPS.default.products })
  if (process.env.DESIGN === "1") (built.site as { designMode?: boolean }).designMode = true
  const { base, server } = await serve(built, join("scripts", "theme-templates", "products", "rail"))
  const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox", "--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2"] })
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 })
  await p.goto(base + "/", { waitUntil: "networkidle", timeout: 90000 })
  await sleep(2500)
  const cdp = await p.context().newCDPSession(p)
  if (process.env.CPU) await cdp.send("Emulation.setCPUThrottlingRate", { rate: Number(process.env.CPU) })
  const at = await p.evaluate(() => {
    const items = [...document.querySelectorAll("boutique-rail .brail__track:not([hidden]) .brail__item")]
    const li = items.slice(1).find((x) => { const r = x.querySelector(".brail__g")!.getBoundingClientRect(); return r.left > 100 && r.right < 1180 })!
    ;(window as any).__li = li
    li.scrollIntoView({ block: "center" })
    const r = li.querySelector(".brail__g")!.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height * 0.45]
  })
  await sleep(400)
  const at2 = await p.evaluate(() => { const r = (window as any).__li.querySelector(".brail__g").getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height * 0.45] })
  await p.evaluate(() => {
    const W = window as any; W.__s = []; W.__on = false
    const ang = (el: Element) => { const m = new DOMMatrix(getComputedStyle(el).transform); return Math.atan2(-m.m13, m.m11) * 180 / Math.PI }
    const tick = (t: number) => {
      if (W.__on) {
        const li = W.__li as Element, next = li.nextElementSibling as Element, prev = li.previousElementSibling as Element
        const s = li.querySelector(".brail__side")!, f = li.querySelector(".brail__front")!, pic = li.querySelector(".brail__pic")!, tag = li.querySelector(".brail__tag")
        W.__s.push({ t, sideA: ang(s), frontA: ang(f), sideO: +getComputedStyle(s).opacity, frontO: +getComputedStyle(f).opacity,
          nx: new DOMMatrix(getComputedStyle(next).transform).m41, px: new DOMMatrix(getComputedStyle(prev).transform).m41,
          picY: pic.getBoundingClientRect().y, tagX: tag ? tag.getBoundingClientRect().x : 0, rot: parseFloat(getComputedStyle(li.querySelector(".brail__g")!).rotate) || 0 })
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  const run = async (label: string, hold: number) => {
    await p.mouse.move(at2[0], 760); await sleep(1500)
    await p.evaluate(() => { const W = window as any; W.__s = []; W.__on = true })
    await p.mouse.move(at2[0], at2[1], { steps: 2 })
    await sleep(hold)
    await p.evaluate(() => { (window as any).__mark = (window as any).__s.length })
    await p.mouse.move(at2[0], 760, { steps: 2 })
    await sleep(1400)
    const r = await p.evaluate(() => { const W = window as any; W.__on = false; return { s: W.__s, mark: W.__mark } })
    const keys = ["sideA", "frontA", "sideO", "frontO", "nx", "px", "picY", "tagX"] as const
    const leave = r.s.slice(r.mark - 1)
    const enter = r.s.slice(0, r.mark)
    const maxD = (fr: any[], k: string) => Math.max(0, ...fr.slice(1).map((f, i) => Math.abs(f[k] - fr[i][k]) / Math.max(1, (f.t - fr[i].t) / 16.7)))
    const out: Record<string, string> = {}
    for (const k of keys) out[k] = `${maxD(enter, k).toFixed(2)} / ${maxD(leave, k).toFixed(2)}`
    const all = r.s
    const thin = all.filter((f: any) => Math.max(f.sideO, f.frontO) < 0.9).length
    const sliver = r.s.slice(r.mark).filter((f: any) => f.frontO > 0.5 && f.frontA < -55 && f.sideO > 0.5).length
    console.log(`  see-through frames (neither view at 90%): ${thin}; after letting go, frames with the front hanging edge-on over the side: ${sliver}`)
    console.log(`${label} (${enter.length} enter frames, ${leave.length} leave frames)  max change per 16.7 ms, enter / leave (degrees, opacity, px)`)
    console.log(JSON.stringify(out))
    if (process.env.DUMP) console.log(JSON.stringify(leave.slice(0, 40).map((f: any) => [Math.round(f.t), f.sideA.toFixed(1), f.frontA.toFixed(1), f.sideO.toFixed(2), f.frontO.toFixed(2), f.nx.toFixed(1)])))
    return { enter, leave }
  }
  await run("full hover then leave", 1200)
  await run("leave mid-turn (120 ms)", 120)
  await run("leave mid-turn (250 ms)", 250)
  await browser.close(); server.close()
}
main().catch((e) => { console.error(e); process.exit(1) })
