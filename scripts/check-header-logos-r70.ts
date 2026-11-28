/**
 * ===========================================================================
 *  ROUND 70: EVERY TEMPLATE'S SAVED LOGO STILL DRAWS THE SAME
 * ===========================================================================
 *   npx tsx scripts/check-header-logos-r70.ts write <file>   the logos as drawn now
 *   npx tsx scripts/check-header-logos-r70.ts diff <file>    compared with a file written before
 *     TEMPLATES=rail,newleaf   which templates (default: every one)
 *
 * The logo settings moved from Theme settings > Logos into the Header. Every
 * template's saved settings_data and header group is drawn by the compat
 * engine (scripts/theme-templates/site), home page and one inner page, and
 * the header's logo markup is read: which pictures, which classes, which
 * alt text, which text. Written once on the old files (git checkout r70-base
 * -- theme-packages/materia/base) and compared on the new ones.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { importTemplate } from "./theme-templates/site"
import { auditSite } from "./theme-templates/fixtures"
import { answer } from "../lib/storelib-theme/compat/site"

const ROOT = "theme-packages/materia/templates"
const ALL = readdirSync(ROOT).filter((d) => existsSync(join(ROOT, d, "config")))
const TEMPLATES = process.env.TEMPLATES ? process.env.TEMPLATES.split(",") : ALL
const [mode, file] = process.argv.slice(2)

/** The logo link's pictures and words, without the per-render noise. */
export function logoOf(html: string): string {
  const i = html.indexOf('class="header__logo text-center')
  if (i < 0) return "NO LOGO BOX"
  const j = html.indexOf('<div class="header__menu"', i)
  const box = html.slice(i, j < 0 ? i + 6000 : j)
  const parts: string[] = []
  for (const m of box.matchAll(/<img\b[^>]*>/g)) {
    const tag = m[0]
    const src = /\ssrc="([^"]*)"/.exec(tag)?.[1] ?? ""
    const cls = /\sclass="([^"]*)"/.exec(tag)?.[1] ?? ""
    const alt = /\salt="([^"]*)"/.exec(tag)?.[1] ?? ""
    parts.push(`img ${cls.trim()} ${src.replace(/[?&]v=\d+/, "")} alt=${alt}`)
  }
  for (const m of box.matchAll(/<span class="header__logo-text[^"]*"[^>]*>([^<]*)<\/span>/g)) parts.push(`text ${m[1].trim()}`)
  return parts.join("\n")
}

if (/check-header-logos-r70/.test(process.argv[1] ?? "")) void (async () => {
  const out: Record<string, string> = {}
  for (const t of TEMPLATES) {
    const imported = await importTemplate(`materia/${t}`)
    /* VARIANT=globals: a store that had set every old logo (Theme settings > Logos): a phone logo and a transparent header logo beside the main one, on a header made transparent. */
    if (process.env.VARIANT === "globals") {
      const pic = [...imported.media.keys()].find((n) => /\.(webp|png|jpe?g)$/.test(n))!
      const shop = (imported.theme.settings as unknown as { shopify: { current: Record<string, unknown> } }).shopify
      const cur = typeof shop.current === "object" ? shop.current : (shop as unknown as Record<string, unknown>)
      cur.mobile_logo = `shopify://shop_images/${pic}`
      cur.logo_on_transparent = `shopify://shop_images/${pic}`
      for (const p of imported.theme.pages) for (const sec of p.sections as unknown as { type: string; settings: Record<string, unknown> }[]) if (sec.type === "theme-header") { sec.settings.transparent_header = true; sec.settings.transparent_on_mobile = true }
    }
    const built = auditSite(imported, t, false, { own: true })
    for (const path of ["/", "/collections/all"]) {
      const res = await answer(built.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })
      out[`${t} ${path}`] = logoOf(String(res.body))
    }
    process.stdout.write(".")
  }
  console.log()
  if (mode === "write") { writeFileSync(file, JSON.stringify(out, null, 1)); console.log(`wrote ${Object.keys(out).length} logos`); return }
  const before = JSON.parse(readFileSync(file, "utf8")) as Record<string, string>
  let same = 0
  const changed: string[] = []
  for (const [k, v] of Object.entries(out)) {
    if (before[k] === v) same++
    else changed.push(`${k}\n  before: ${String(before[k]).replace(/\n/g, "\n          ")}\n  after:  ${v.replace(/\n/g, "\n          ")}`)
  }
  console.log(`${same} of ${Object.keys(out).length} logos draw the same`)
  for (const c of changed) console.log(c)
  process.exit(changed.length ? 1 : 0)
})()
