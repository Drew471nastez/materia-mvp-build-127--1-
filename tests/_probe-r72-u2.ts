/* Scratch probe for r72 u2 (not a suite; deleted before the end): every template's home and product page through the compat engine, live and in the canvas, and in Chromium for the console. */
import { readdirSync, writeFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { importTemplate, serve } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"

const OUT = process.env.PROBE_OUT ?? "probe.json"
const ONLY = process.env.PROBE_ONLY ? process.env.PROBE_ONLY.split(",") : null
const BROWSER = process.env.PROBE_BROWSER === "1"
const dir = "theme-packages/materia/templates"
const templates = readdirSync(dir).filter((t) => statSync(join(dir, t)).isDirectory() && (!ONLY || ONLY.includes(t)))

function stats(html: string) {
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "")
  return {
    length: html.length,
    sections: (html.match(/id="shopify-section-/g) ?? []).length,
    liquidErrors: (html.match(/Liquid error[^<]{0,120}/g) ?? []).slice(0, 5),
    stray: (text.match(/\{\{[^}]{0,60}\}\}|\{%[^%]{0,60}%\}/g) ?? []).slice(0, 5),
    hasMain: /<main\b/.test(html),
    hasHeader: /shopify-section-group-header-group|<header\b/.test(html),
    hasFooter: /shopify-section-group-footer-group|<footer\b/.test(html),
    overlay: (html.match(/shopify-section-group-overlay-group/g) ?? []).length,
    guard: /materia-guard|__materiaGuard/.test(html),
    themeLive: /storelib:settings-change/.test(html),
  }
}

void (async () => {
  const result: Record<string, unknown> = {}
  let chromium: typeof import("playwright").chromium | null = null
  let browser: import("playwright").Browser | null = null
  if (BROWSER) { chromium = (await import("playwright")).chromium; browser = await chromium.launch() }
  for (const t of templates) {
    const row: Record<string, unknown> = {}
    try {
      const imp = await importTemplate(`materia/${t}`)
      const built = auditSite(imp, t, false)
      const slug = String(built.site.products[0]?.settings.slug ?? "")
      for (const [name, path, design] of [["home", "/", false], ["product", `/products/${slug}`, false], ["home-canvas", "/", true], ["product-canvas", `/products/${slug}`, true]] as const) {
        built.site.designMode = design
        const diag0 = [...((built.theme as unknown as { diagnostics?: Set<string> }).diagnostics ?? [])].length
        const out = await answer(built.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })
        const diags = [...((built.theme as unknown as { diagnostics?: Set<string> }).diagnostics ?? [])].slice(diag0)
        row[name] = { status: out.status, ...stats(String(out.body)), diagnostics: diags.slice(0, 6) }
      }
      built.site.designMode = false
      if (browser) {
        const { base, server, missing } = await serve(built, "theme-packages/materia/templates/samples/assets")
        for (const [name, path] of [["home", "/"], ["product", `/products/${slug}`]] as const) {
          const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
          const errors: string[] = []
          page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)) })
          page.on("pageerror", (e) => errors.push(`pageerror: ${String(e).slice(0, 200)}`))
          try {
            await page.goto(base + path, { waitUntil: "load", timeout: 30000 })
            await page.waitForTimeout(800)
            await page.mouse.wheel(0, 2500)
            await page.waitForTimeout(600)
            const dom = await page.evaluate(() => ({
              sections: document.querySelectorAll(".shopify-section").length,
              hiddenInView: [...document.querySelectorAll("main .shopify-section")].filter((s) => { const r = s.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && getComputedStyle(s).opacity === "0" }).length,
              fixedInContained: [...document.querySelectorAll("main > .shopify-section")].filter((s) => getComputedStyle(s).contentVisibility === "auto").reduce((n, s) => n + [...s.querySelectorAll("*")].filter((e) => getComputedStyle(e).position === "fixed").length, 0),
              bodyHeight: document.body.scrollHeight,
            }))
            ;(row[`${name}-browser`] as unknown) = { errors: [...new Set(errors)].slice(0, 8), ...dom }
          } catch (e) { (row[`${name}-browser`] as unknown) = { failed: String(e).slice(0, 200), errors } }
          await page.close()
        }
        row.missing = [...new Set(missing)].filter((m) => !/\/__product\//.test(m)).slice(0, 8)
        server.close()
      }
    } catch (e) {
      row.failed = String((e as Error).stack ?? e).slice(0, 400)
    }
    result[t] = row
    console.log(t, JSON.stringify(row).slice(0, 300))
  }
  if (browser) await browser.close()
  writeFileSync(OUT, JSON.stringify(result, null, 1))
  process.exit(0)
})()
