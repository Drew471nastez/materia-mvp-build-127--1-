/**
 * Round 85: what visitors see on live sites, every template.
 *
 * scripts/check-all-templates-r85.mjs crawls every template of
 * lib/themes/template-preview-versions.json as the live route draws it, at
 * 390 and 1280: home, a collection, a product of each kind, the cart, search
 * results, a post, the 404 and the login, and presses what a visitor presses.
 * Each cause it found that this round fixed is pinned here.
 *
 *   1. DOWNLOAD +   A download's line in the cart drawer and on the cart page
 *                   showed a + that did nothing: the cart holds a digital
 *                   product to one copy (compat/site.ts oneCopy, round 57),
 *                   but its variant said no most (quantity_rule.max null), so
 *                   the theme's quantity-input never turned the + off. A
 *                   press posted /cart/change and the line stayed at 1
 *                   (Link in bio, Cohort course and every template selling a
 *                   download, both widths). The variant of a digital product
 *                   now says max 1, the line's input carries max="1", and
 *                   theme.js's QuantityInput turns + off at it.
 *
 *   npx tsx tests/live-templates-r85.test.ts
 */
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer, type CartEntry } from "@/lib/storelib-theme/compat/site"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}

async function main() {
  console.log("\n1. DOWNLOAD +: a download's quantity stops at one, as the cart does")
  const built = auditSite(await importTemplate("materia/linkbio"), "linkbio", false, { own: true })
  const products = built.site.products
  const digital = products.find((p) => p.settings.kind === "digital" && !(p.settings.variants as unknown[] | undefined)?.length)
  const physical = products.find((p) => p.settings.kind === "physical")
  check("the sample shop sells a download and a physical product", !!digital && !!physical, products.map((p) => p.settings.kind))
  if (!digital || !physical) return
  const pv = (physical.settings.variants as { id: string }[] | undefined)?.[0]?.id ?? null
  const physicalKey = pv ? `${physical.id}:${pv}` : physical.id
  const cart: CartEntry[] = [{ k: digital.id, p: digital.id, v: null, q: 1 }, { k: physicalKey, p: physical.id, v: pv, q: 1 }]
  const page = String((await answer(built.site, { method: "GET", path: "/cart", query: new URLSearchParams(), body: null, cart })).body)
  const inputOf = (id: string) => page.match(new RegExp(`<input[^>]*class="quantity-input[^"]*"[^>]*id="${id}"[^>]*>`))?.[0] ?? ""
  check("the download's quantity says max 1 on the cart page", /\smax="1"/.test(inputOf(digital.id)), inputOf(digital.id).slice(0, 300))
  check("a physical product's quantity has no such stop", !!inputOf(physicalKey) && !/\smax=/.test(inputOf(physicalKey)), inputOf(physicalKey).slice(0, 300))
  /* The drawer is the same snippet, drawn through the section the drawer asks for. */
  const drawer = await answer(built.site, { method: "GET", path: "/cart", query: new URLSearchParams("sections=minicart-form"), body: null, cart })
  const drawn = String(drawer.body)
  check("the drawer's line for the download says max 1 too", new RegExp(`id=\\\\?"${digital.id}\\\\?"[^>]*max=\\\\?"1`).test(drawn) || /max=\\?"1\\?"/.test(drawn), drawn.slice(0, 200))
  /* The product page's own quantity, and the variant JSON a theme's script reads. */
  const pp = String((await answer(built.site, { method: "GET", path: `/products/${digital.settings.slug}.js`, query: new URLSearchParams(), body: null, cart: [] })).body)
  let json: { variants?: { quantity_rule?: { max?: number | null } }[] } = {}
  try { json = JSON.parse(pp) } catch {}
  check("the download's variant says quantity_rule.max 1", json.variants?.[0]?.quantity_rule?.max === 1, json.variants?.[0]?.quantity_rule ?? pp.slice(0, 200))
  const ph = String((await answer(built.site, { method: "GET", path: `/products/${physical.settings.slug}.js`, query: new URLSearchParams(), body: null, cart: [] })).body)
  let pj: { variants?: { quantity_rule?: { max?: number | null } }[] } = {}
  try { pj = JSON.parse(ph) } catch {}
  check("a physical product's variant has no most", pj.variants?.[0]?.quantity_rule?.max == null, pj.variants?.[0]?.quantity_rule ?? ph.slice(0, 200))
}

main().then(() => {
  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}, (e) => { console.error(e); process.exit(1) })
