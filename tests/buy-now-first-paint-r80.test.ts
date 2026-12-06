/**
 * Round 80: Buy now in its own look from the first paint.
 *
 * Materia's Buy buttons draw the unbranded Buy it now with the compat
 * engine's payment_button filter, which knows nothing of the theme's button
 * contract. materia-experience.js syncButtons gave it that contract at
 * DOMContentLoaded (data-theme-button="secondary", data-sl-button, the
 * theme's hover, the block's or the theme's secondary appearance), so until
 * then it was drawn as a primary button: on Sample packs white words on a
 * near white fill, then a fade into its real look (measured in Chromium:
 * scripts/check-materia-sweep-r80.mjs, "a purchase button changes its look
 * after load", every template at 390 and 1280).
 *
 * snippets/buy-buttons.liquid now prints those attributes with the button.
 * This draws every template's product page live and checks the button
 * carries, in the markup, exactly what syncButtons would set (its rules
 * read from materia-experience.js, so the two cannot drift apart): with
 * each template's own settings, and with a theme secondary style, a hover
 * and a block appearance set on purpose.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { CODE_TEMPLATES } from "@/lib/themes/marketplace-shared"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const M = join(process.cwd(), "theme-packages/materia/base")

console.log("\nsyncButtons' rules, as this test applies them\n")
const exp = readFileSync(join(M, "assets/materia-experience.js"), "utf8")
check("a payment button's role is secondary", exp.includes("button.matches('.shopify-payment-button__button, .btn-secondary, .btn-outline, .btn-cancel') ? 'secondary' : 'primary'"))
check("  it is given data-sl-button=\"\"", exp.includes("attr(button, 'data-sl-button', '');"))
check("  its hover is the body's data-btn-hover, else fade", exp.includes("attr(button, 'data-button-hover', document.body?.dataset.btnHover || 'fade');"))
check("  its appearance is the wrapper's data-buy-appearance unless theme, else the body's data-btn-secondary-style, else outline",
  exp.includes("wrapper?.dataset[role === 'secondary' ? 'buyAppearance' : 'atcAppearance']")
  && exp.includes("const appearance = local && local !== 'theme' ? local : document.body?.getAttribute(role === 'secondary' ? 'data-btn-secondary-style' : 'data-btn-style');")
  && exp.includes("attr(button, 'data-button-appearance', appearance || (role === 'secondary' ? 'outline' : 'solid'));"))

/** An attribute's value; "" for one written bare (data-sl-button); null when absent. */
const attrOf = (tag: string, name: string) => { const m = tag.match(new RegExp(`\\s${name}(?:="([^"]*)")?(?=[\\s>/])`)); return m ? m[1] ?? "" : null }
/**
 * Every Add to cart and Buy now of the product's Buy buttons, the sticky
 * bar's too, with what syncButtons sets on it and what the markup already
 * has. The sticky bar's wrapper names no appearance: syncButtons reads the
 * first Buy buttons wrapper of the bar's own section for it.
 */
function buttons(html: string) {
  const body = html.match(/<body\b[^>]*>/)?.[0] ?? ""
  const out: { kind: string; want: Record<string, string>; have: Record<string, string | null> }[] = []
  for (const m of html.matchAll(/<button\b(?=[^>]*(?:\sname="add"|class="shopify-payment-button__button shopify-payment-button__button--unbranded"))[^>]*>/g)) {
    const before = html.slice(0, m.index)
    const wrapAt = before.lastIndexOf('class="product-detail__buy-buttons')
    if (wrapAt < 0 || before.slice(wrapAt).includes("</product-form>")) continue
    let wrapper = html.slice(wrapAt, html.indexOf(">", wrapAt))
    const sticky = attrOf(" " + wrapper, "data-atc-appearance") === null
    if (sticky) {
      const bar = before.slice(before.lastIndexOf("<sticky-add-cart"))
      const id = attrOf(bar.slice(0, bar.indexOf(">")), "data-section-id")
      const from = html.indexOf(`id="shopify-section-${id}"`)
      const at = from < 0 ? -1 : html.indexOf("data-atc-appearance=", from)
      wrapper = at < 0 ? "" : html.slice(html.lastIndexOf("<", at), html.indexOf(">", at))
    }
    const buy = !/\sname="add"/.test(m[0])
    const role = attrOf(m[0], "data-theme-button") || (buy ? "secondary" : "primary")
    const local = attrOf(m[0], "data-button-local-appearance") || attrOf(" " + wrapper, role === "secondary" ? "data-buy-appearance" : "data-atc-appearance")
    const appearance = local && local !== "theme" ? local : attrOf(body, role === "secondary" ? "data-btn-secondary-style" : "data-btn-style")
    const want = { "data-theme-button": role, "data-sl-button": "", "data-button-hover": attrOf(body, "data-btn-hover") || "fade", "data-button-appearance": appearance || (role === "secondary" ? "outline" : "solid") }
    out.push({ kind: `${sticky ? "sticky " : ""}${buy ? "buy" : "add"}`, want, have: Object.fromEntries(Object.keys(want).map((k) => [k, attrOf(m[0], k)])) })
  }
  return out
}

;(async () => {
  console.log("\nEvery template's product page: Buy it now carries its look in the markup\n")
  const slugs = Object.keys(JSON.parse(readFileSync("lib/themes/template-preview-versions.json", "utf8")))
  let seen = 0
  for (const slug of slugs) {
    const t = CODE_TEMPLATES.find((x) => x.slug === slug)!
    const imp = await importTemplate(`materia/${t.template}`)
    const built = auditSite(imp, t.template, false, { own: true })
    const product = (built.site.products[0] as unknown as { settings: { slug: string } }).settings.slug
    const html = String((await answer(built.site, { method: "GET", path: `/products/${product}`, query: new URLSearchParams(), body: null, cart: [] })).body)
    const found = buttons(html)
    seen += found.filter((b) => b.kind === "buy").length
    const off = found.filter((b) => JSON.stringify(b.want) !== JSON.stringify(b.have))
    check(`${slug}: ${found.filter((b) => b.kind === "add").length} Add to cart, ${found.filter((b) => b.kind === "buy").length} Buy now, ${found.filter((b) => b.kind.startsWith("sticky")).length} on the sticky bar, each as syncButtons leaves it`, found.length > 0 && off.length === 0, off)
  }
  check("the templates draw Buy now (the owner's Buy buttons default)", seen >= 30, seen)

  console.log("\nA secondary style, a hover and a block appearance set on purpose\n")
  for (const [secondary, hover, block] of [["solid", "lift", "theme"], ["underline", "fade", "outline"]] as const) {
    const imp = await importTemplate("materia/merch", (files) => {
      for (const [rel, bytes] of files) {
        if (/config\/settings_data\.json$/.test(rel)) {
          const d = JSON.parse(bytes.toString("utf8").replace(/^\/\*[\s\S]*?\*\/\s*/, ""))
          const cur = typeof d.current === "object" ? d.current : d
          cur.btn_secondary_style = secondary
          cur.btn_hover_effect = hover
          files.set(rel, Buffer.from(JSON.stringify(d)))
        }
        if (/templates\/product\.json$/.test(rel)) {
          const tpl = JSON.parse(bytes.toString("utf8").replace(/^\/\*[\s\S]*?\*\/\s*/, ""))
          const walk = (blocks: Record<string, { type: string; settings?: Record<string, unknown>; blocks?: Record<string, never> }> | undefined) => {
            for (const b of Object.values(blocks ?? {})) {
              if (b.type === "buy_buttons") b.settings = { ...(b.settings ?? {}), buy_appearance: block, atc_appearance: block, show_dynamic_checkout: true }
              walk(b.blocks)
            }
          }
          for (const sec of Object.values(tpl.sections ?? {}) as { blocks?: Record<string, never> }[]) walk(sec.blocks)
          files.set(rel, Buffer.from(JSON.stringify(tpl)))
        }
      }
    })
    const built = auditSite(imp, "merch", false, { own: true })
    const product = (built.site.products[0] as unknown as { settings: { slug: string } }).settings.slug
    const html = String((await answer(built.site, { method: "GET", path: `/products/${product}`, query: new URLSearchParams(), body: null, cart: [] })).body)
    const found = buttons(html)
    const want = block === "theme" ? secondary : block
    const buy = found.filter((b) => b.kind === "buy")
    check(`secondary ${secondary}, hover ${hover}, block ${block}: Buy now's appearance ${want}, hover ${hover}`, buy.length > 0 && buy.every((b) => b.have["data-button-appearance"] === want && b.have["data-button-hover"] === hover), found)
    check("  every button as syncButtons leaves it", found.length > 1 && found.every((b) => JSON.stringify(b.want) === JSON.stringify(b.have)), found)
    const bar = found.filter((b) => b.kind === "sticky add")
    check(`  the sticky bar's Add to cart follows the block: ${block === "theme" ? "the theme's style" : block}`, bar.length > 0 && bar.every((b) => b.have["data-button-appearance"] === (block === "theme" ? b.want["data-button-appearance"] : block)), bar)
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
