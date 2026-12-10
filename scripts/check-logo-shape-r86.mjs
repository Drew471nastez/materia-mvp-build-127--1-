/**
 * ===========================================================================
 *  ROUND 86: A CREATOR'S OWN LOGO, AT THE WIDTH THEY SET
 * ===========================================================================
 *   ~/.npm/_npx/<id>/node_modules/.bin/tsx scripts/check-logo-shape-r86.mjs
 *     TEMPLATES=merch,clothing   only these (all by default)
 *     WIDTHS=1280,390
 *
 * A creator uploads a wordmark four times as wide as it is tall in the
 * header's Logo field. The builder's picture field stores it under the time
 * it was sent (components/website-builder/editor/image-picker.tsx), a name
 * that says no size, and the website draws it through the live route's
 * steps. The same picture is also given under a name that says its size
 * (lib/images/size-in-name.ts), as the product editor stores pictures.
 *
 * Measured on each template's home page: how wide and tall the logo is
 * drawn, and the width the header's own Logo width slider asks for. A logo
 * drawn much narrower than the slider while its shape would fit the bar is
 * the header reading a square from a picture that is not one.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { CODE_TEMPLATES, CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared.ts"
import { readierFirstLoad } from "../lib/storelib-theme/compat/first-load.ts"
import { withSizedMedia } from "../lib/storelib-theme/compat/sized-media.ts"
import { withSharedHead } from "../lib/storelib-theme/compat/shared-head.ts"
import { withSharedThemeBlocks } from "../lib/storelib-theme/compat/theme-blocks.ts"
import { withPersonalFill } from "../lib/storelib-theme/compat/personal-fill.ts"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const WIDTHS = (process.env.WIDTHS ?? "1280,390").split(",").map(Number).filter(Boolean)
const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
const asked = (process.env.TEMPLATES ?? "").split(",").filter(Boolean)
const TEMPLATES = slugs.map((slug) => CODE_TEMPLATES.find((t) => t.slug === slug)).filter((t) => t && (!asked.length || asked.includes(t.slug)))
/* An 800 by 200 picture (four times as wide as tall): an orange bar on black. */
const LOGO = readFileSync(join("scripts", "theme-templates", "wide-logo-r86.png"))

const asLive = (html, out) => {
  let h = withPersonalFill(html, out.personal ?? { sections: [], layout: false })
  h = readierFirstLoad(h).html
  h = withSizedMedia(h).html
  h = withSharedHead(h).html
  return withSharedThemeBlocks(h).html
}

/* The header's logo field set to `address`, on every page that has a header. */
function withLogo(built, address) {
  let header = null
  for (const list of Object.values(built.site.pages)) for (const s of list ?? []) {
    if (s.group !== "header") continue
    const schema = built.theme.schemaOf("sections", s.type) ?? {}
    if (!(schema.settings ?? []).some((f) => f.id === "logo_image")) continue
    s.settings = { ...(s.settings ?? {}), logo_image: address, logo_image_mobile: "", logo_image_transparent: "", logo_svg: "", logo_svg_mobile: "" }
    header = s
  }
  return header
}

const READ = () => {
  const imgs = [...document.querySelectorAll("header img, [id*=header] img")].filter((i) => /1765350000000/.test(i.currentSrc || i.src)).map((i) => { const b = i.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), shown: b.width > 0 && b.height > 0 && getComputedStyle(i).visibility !== "hidden" } }).filter((x) => x.shown)
  const bar = document.querySelector("header.header")
  const ratio = bar ? getComputedStyle(bar.closest("[id^=shopify-section-]") ?? bar).getPropertyValue("--hs-logo-ratio").trim() : ""
  return { logo: imgs[0] ?? null, ratio, barH: bar ? Math.round(bar.getBoundingClientRect().height) : 0 }
}

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
const rows = []
let bad = 0, measured = 0
try {
  for (const t of TEMPLATES) {
    const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${t.template}`)
    const results = {}
    for (const [kind, address] of [["upload", "/__upload/1765350000000.png"], ["sized", "/__upload/1765350000000.sl800x200.png"]]) {
      const built = auditSite(imported, t.template, false, { own: true })
      const header = withLogo(built, address)
      if (!header) break
      const route = (url, req, res) => {
        if (!url.pathname.startsWith("/__upload/")) return false
        res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" })
        res.end(LOGO)
        return true
      }
      const { base, server } = await serve(built, join("scripts", "theme-templates", "products", t.template), { post: (h, out) => asLive(h, out), route })
      const tab = await browser.newPage()
      try {
        for (const w of WIDTHS) {
          await tab.setViewport({ width: w, height: 900 })
          await tab.goto(`${base}/`, { waitUntil: "load", timeout: 60000 })
          await new Promise((r) => setTimeout(r, 500))
          results[`${kind}:${w}`] = await tab.evaluate(READ)
        }
      } finally { await tab.close(); server.close() }
    }
    for (const w of WIDTHS) {
      const u = results[`upload:${w}`], s = results[`sized:${w}`]
      if (!u?.logo || !s?.logo) continue
      measured++
      const small = u.logo.w < s.logo.w * 0.8
      if (small) bad++
      rows.push(`${small ? "SMALL" : "ok   "}\t${t.slug}\t${w}\tuploaded ${u.logo.w}x${u.logo.h} (ratio ${u.ratio || "none"})\tsized ${s.logo.w}x${s.logo.h} (ratio ${s.ratio || "none"})`)
    }
    console.error(`${t.slug} done`)
  }
} finally { await browser.close() }
for (const r of rows) console.log(r)
console.log(`${bad} of ${measured} logos drawn smaller from an upload than from the same picture with its size`)
