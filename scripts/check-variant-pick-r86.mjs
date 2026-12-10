/**
 * Round 86: a product with three options and 120 variants (sizes, colours,
 * cloths, each cloth its own price, a third of them sold out) on a
 * template's live product page. A visitor picks one value of each option,
 * by pressing its label as they would; the page must then say that
 * variant's price, hold its id in the form Add to cart sends, and offer Add
 * to cart only when it is in stock.
 *   TEMPLATES=merch,clothing
 */
import { join } from "node:path"
import puppeteer from "puppeteer-core"
import { importTemplate, serve } from "./theme-templates/site.ts"
import { auditSite } from "./theme-templates/fixtures.ts"
import { CODE_TEMPLATES, CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared.ts"
import { shaped } from "./check-store-data-r86.mjs"

const CHROMIUM = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium"
const asked = (process.env.TEMPLATES ?? "merch,clothing").split(",")
const TEMPLATES = CODE_TEMPLATES.filter((t) => asked.includes(t.slug))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const PICKS = [["L", "Navy", "Silk"], ["XS", "White", "Wool"], ["M", "White", "Cotton"], ["XS", "Black", "Cotton"]]

const browser = await puppeteer.launch({ executablePath: CHROMIUM, args: ["--no-sandbox", "--disable-dev-shm-usage"] })
try {
  for (const t of TEMPLATES) {
    const imported = await importTemplate(`${CODE_THEME_PACKAGE}/${t.template}`)
    const built = auditSite(imported, t.template, false, { own: false })
    shaped(built, "variants")
    const p = built.site.products[0]
    const { base, server } = await serve(built, join("scripts", "theme-templates", "products", t.template))
    const tab = await browser.newPage()
    await tab.setViewport({ width: 1280, height: 900 })
    try {
      for (const pick of PICKS) {
        await tab.goto(`${base}${p.settings.url}`, { waitUntil: "load", timeout: 60000 })
        await sleep(800)
        for (const [i, value] of pick.entries()) {
          const name = p.settings.options[i].name
          const done = await tab.evaluate((name, value) => {
            const input = [...document.querySelectorAll(`main input[type=radio][name="${name}"], main input[type=radio][name$="${name}"]`)].find((n) => n.value === value)
            if (input) { const label = document.querySelector(`label[for="${input.id}"]`); (label ?? input).click(); return "radio" }
            const sel = [...document.querySelectorAll("main select")].find((s) => [...s.options].some((o) => o.value === value))
            if (sel) { sel.value = value; sel.dispatchEvent(new Event("change", { bubbles: true })); return "select" }
            return "none"
          }, name, value)
          if (done === "none") console.log(`${t.slug}\t${pick.join("/")}\tno control for ${name}=${value}`)
          await sleep(400)
        }
        await sleep(600)
        const want = p.settings.variants.find((v) => v.options.join("/") === pick.join("/"))
        const seen = await tab.evaluate(() => {
          const form = document.querySelector('main form[action*="/cart/add"]')
          const id = form?.querySelector('[name="id"]')?.value ?? ""
          const btn = form?.querySelector('[type=submit],button[name=add]')
          const near = (form?.closest("[id^=shopify-section-]") ?? document).querySelectorAll("[class*=price]")
          const price = [...near].find((n) => n.getBoundingClientRect().height > 0 && /\d/.test(n.textContent))?.textContent?.replace(/\s+/g, " ").trim().slice(0, 60) ?? ""
          return { id, disabled: !!btn && (btn.disabled || btn.getAttribute("aria-disabled") === "true"), button: btn?.textContent?.replace(/\s+/g, " ").trim().slice(0, 30) ?? "", price, url: location.search }
        })
        const ok = seen.id === want.id && seen.price.includes(want.price.replace(".00", "")) && seen.disabled === !want.available
        console.log(`${ok ? "ok  " : "BAD "}\t${t.slug}\t${pick.join("/")}\twant ${want.id.slice(-10)} ${want.price} ${want.available ? "in stock" : "sold out"}\tsaw ${seen.id.slice(-10)} "${seen.price}" "${seen.button}" disabled=${seen.disabled} ${seen.url}`)
      }
    } finally { await tab.close(); server.close() }
  }
} finally { await browser.close() }
