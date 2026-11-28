/**
 * ===========================================================================
 *  THE HEADER'S FIVE MEGA MENUS, MEASURED IN CHROMIUM (round 70)
 * ===========================================================================
 *   node <scratchpad>/r65/m4/run-some.mjs scripts/check-mega-menu-r70.ts
 *     TEMPLATES=newleaf,rail,clothing   templates to draw (default those three)
 *     SHOTS_DIR=<folder>                screenshots at deviceScaleFactor 2
 *     DUMP=1                            print the drawn panels' markup only
 *
 * Each template's header gets the five mega menu blocks (Banner, Product
 * list, Collections, Blog posts, Custom HTML: scripts/theme-templates/
 * mega-fixture.ts) on its imported copy, and the page is drawn by the compat
 * engine's own answer() with the audit shop's products, collections and blog.
 */
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import puppeteer, { type Page } from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { importWithMegaMenus, megaMenu } from "./theme-templates/mega-fixture"
import { answer } from "../lib/storelib-theme/compat/site"

const TEMPLATES = (process.env.TEMPLATES ?? "newleaf,rail,clothing").split(",")
const SHOTS = process.env.SHOTS_DIR ?? ""
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
let failed = 0
const check = (label: string, ok: boolean, detail?: unknown) => {
  if (!ok) failed++
  console.log(`  ${ok ? "ok  " : "FAIL"}  ${label}${detail === undefined ? "" : `  (${JSON.stringify(detail).slice(0, 500)})`}`)
}

export async function megaSite(template: string) {
  const imported = await importWithMegaMenus(template)
  const built = auditSite(imported, template, false)
  built.site.menus = { ...built.site.menus, "main-menu": { title: "Main menu", links: megaMenu() } } as typeof built.site.menus
  return built
}

async function dump(template: string) {
  const built = await megaSite(template)
  const out = await answer(built.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })
  const html = String(out.body)
  const i = Math.max(html.indexOf('class="mm '), 0)
  console.log("Lookbook:", html.includes("Lookbook"), "mm-orphan:", (html.match(/data-mm-orphan/g) ?? []).length, "level0:", (html.match(/class="level0/g) ?? []).length)
  const j = html.indexOf("Lookbook"); console.log(html.slice(j - 1500, j + 300))
  console.log(template, out.status, "mm panels:", (html.match(/class="mm mm--/g) ?? []).length, "css:", html.includes("mega-menu.css"))
  console.log(html.slice(i - 400, i + 6000))
}

void (async () => {
  if (process.env.KEYS) { const imp = await importTemplate(`materia/${TEMPLATES[0]}`); console.log(Object.keys(imp.files).filter((k) => /header|settings_data/.test(k))); console.log(Object.keys(imp.files).filter((k) => /mega|group/.test(k))); console.log(imp.files["shopify/sections/header-group.json"].slice(0, 600)); console.log(JSON.stringify(imp.theme.settings).slice(0, 300)); const s = JSON.stringify(imp.theme); const i = s.indexOf("pill_glass"); console.log(s.slice(i - 1500, i + 200)); return }
  if (process.env.DUMP) { for (const t of TEMPLATES) await dump(t); return }
})()
