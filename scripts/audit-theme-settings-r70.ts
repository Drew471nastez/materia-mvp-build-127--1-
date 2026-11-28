/**
 * ===========================================================================
 *  EVERY GLOBAL THEME SETTING CHANGES THE PAGE (round 70)
 * ===========================================================================
 *   npx tsx scripts/audit-theme-settings-r70.ts
 *     TEMPLATE=creator   which Materia template's saved settings to start from
 *     ONLY=id,id         only these settings
 *     OUT=<file>         the results as JSON
 *
 * Each setting in config/settings_schema.json is given a value other than
 * the one the template saved (a checkbox flipped, a range moved a step, a
 * select on another option, a colour, a picture, words), and the home page,
 * a collection, a product page and the cart (with two lines in it) are drawn again by the
 * compat engine, the same one a live site and the editor canvas draw with.
 * A setting whose new value leaves all three pages byte for byte the same is
 * reported as having no effect. Its parents are switched on first (a cookie
 * banner colour only shows on a site with the banner on), so "no effect" is
 * a setting that controls nothing anyone can reach.
 *
 * This proves the markup (the CSS variables in the head, the classes and the
 * JSON a script reads) changes. scripts/check-theme-settings-r70.ts measures
 * computed styles in Chromium for the settings this round added.
 */
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { importTemplate, siteFor } from "./theme-templates/site"
import { auditSite, auditCart } from "./theme-templates/fixtures"
import { answer } from "../lib/storelib-theme/compat/site"

type S = { type: string; id?: string; default?: unknown; min?: number; max?: number; step?: number; options?: { value: string }[] }
const TEMPLATE = process.env.TEMPLATE ?? "creator"
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null
const schema = JSON.parse(readFileSync("theme-packages/materia/base/config/settings_schema.json", "utf8")) as { name: string; settings?: S[] }[]

/** Settings that only draw when another is on: switched on for both sides of the comparison. */
const PARENTS: Record<string, string[]> = {
  cookie_: ["enable_cookies", "cookie_show_decline", "cookie_show_preferences", "cookie_custom_styling", "cookie_custom_text_sizes", "cookie_show_in_builder"],
  cd_trust: ["cd_trust_enable"], cd_urgency: ["cd_urgency_enable"], cd_announce: ["cd_announce_enable"], cd_stock: ["cd_stock_enable"],
  cd_savings: ["cd_savings_enable"], cd_loyalty: ["cd_loyalty_enable"], cd_eta: ["cd_eta_enable"], cd_payments: ["cd_payments_enable"],
  card_atc: ["enable_custom_card_actions"], card_wish: ["enable_custom_card_actions"], card_close: ["enable_custom_card_actions"],
  recommend_btn: ["enable_custom_recommend_btn"], cart_page_recommend_btn: ["cart_page_enable_custom_recommend_btn"],
  social_icon: ["enable_custom_social_style"], badges_: ["enable_custom_badges"], quantity_: ["quantity_enable_custom"],
  cart_bubble: ["cart_bubble_custom"], wishlist_bubble: ["wishlist_bubble_custom"], terms_: ["terms_enable"],
  away_favicon: ["enable_away_favicon"], cart_tab: ["enable_cart_tab_message"], idle_: ["enable_idle_message"],
  first_notification: ["enable_browser_tab_notifications"], secondary_notification: ["enable_browser_tab_notifications"], tab_notification: ["enable_browser_tab_notifications"],
  loading_: ["page_loader_enable"], heading_cookies: ["enable_cookies"], content_cookies: ["enable_cookies"], label_: ["enable_cookies", "cookie_show_decline", "cookie_show_preferences"],
  typo_nav_: ["typo_nav_custom"], typo_button_: ["typo_button_custom"], typo_card_title_: ["typo_card_title_custom"],
}

function parentsOf(id: string): string[] {
  const out: string[] = []
  for (const [p, list] of Object.entries(PARENTS)) if (id.startsWith(p)) out.push(...list.filter((x) => x !== id))
  return out
}

function otherValue(s: S, now: unknown): unknown {
  switch (s.type) {
    case "checkbox": return !(now === true || now === "true")
    case "range": case "number": {
      const n = Number(now ?? s.default ?? s.min ?? 0)
      const step = s.step ?? 1
      const max = s.max ?? n + step * 10
      const min = s.min ?? 0
      /* Far enough to show in a rounded value. */
      const jump = Math.max(step, Math.round((max - min) / 4 / step) * step)
      const up = Math.min(max, n + jump)
      return up !== n ? up : Math.max(min, n - jump)
    }
    case "select": case "radio": case "text_alignment": {
      const opts = (s.options ?? []).map((o) => o.value).filter((v) => v !== now)
      return opts[0] ?? now
    }
    case "color": case "color_background": return now === "#123456" ? "#654321" : "#123456"
    case "text": case "textarea": case "html": case "liquid": return "zz probe 70"
    case "richtext": case "inline_richtext": return "<p>zz probe 70</p>"
    case "url": return "/pages/zz-probe-70"
    case "image_picker": return "/__media/zz-probe-70.png"
    case "color_scheme": return now === "scheme-2" ? "scheme-1" : "scheme-2"
    case "font_picker": return now === "playfair_display_n4" ? "inter_n4" : "playfair_display_n4"
    case "collection": return "gifts"
    case "product": return "zz"
    case "link_list": return "footer"
    case "video_url": return "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    default: return "zz probe 70"
  }
}

async function main() {
  const imported = await importTemplate(`materia/${TEMPLATE}`)
  const saved = (imported.theme.settings as { shopify: Record<string, unknown> }).shopify
  const base = { ...saved }
  const draw = async (values: Record<string, unknown>) => {
    ;(imported.theme.settings as { shopify: Record<string, unknown> }).shopify = values
    const built = auditSite(imported, TEMPLATE, false)
    const cart = auditCart(built)
    const first = String(built.site.products[0]?.settings.slug ?? "")
    const hash = createHash("sha1")
    for (const [path, c] of [["/", []], ["/collections/all", []], [`/products/${first}`, []], ["/cart", cart]] as const) {
      const out = await answer(built.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: c as never })
      /* Ids the engine makes up per draw are not a change. */
      hash.update(String(out.body).replace(/\b(nonce|data-render-id)="[^"]*"/g, ""))
    }
    return hash.digest("hex")
  }
  const rows: { group: string; id: string; type: string; from: unknown; to: unknown; changed: boolean; parents: string[] }[] = []
  const plain = await draw({ ...base })
  const again = await draw({ ...base })
  if (plain !== again) { console.log("the page is not the same twice in a row: cannot compare"); process.exit(2) }
  for (const g of schema) {
    for (const s of g.settings ?? []) {
      if (!s.id || s.type === "color_scheme_group") continue
      if (ONLY && !ONLY.has(s.id)) continue
      const parents = parentsOf(s.id)
      const on: Record<string, unknown> = { ...base }
      for (const p of parents) on[p] = true
      const now = on[s.id] ?? s.default
      const to = otherValue(s, now)
      const before = parents.length ? await draw(on) : plain
      const after = await draw({ ...on, [s.id]: to })
      rows.push({ group: g.name, id: s.id, type: s.type, from: now, to, changed: before !== after, parents })
      if (before === after) console.log(`  none  ${g.name} > ${s.id} (${s.type}) ${JSON.stringify(now)} -> ${JSON.stringify(to)}${parents.length ? ` with ${parents.join(",")}` : ""}`)
    }
  }
  ;(imported.theme.settings as { shopify: Record<string, unknown> }).shopify = saved
  const none = rows.filter((r) => !r.changed)
  console.log(`\n${rows.length} settings, ${rows.length - none.length} change the page, ${none.length} change nothing on home, product and cart`)
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(rows, null, 1))
  void siteFor
}
main().catch((e) => { console.error(e); process.exit(1) })
