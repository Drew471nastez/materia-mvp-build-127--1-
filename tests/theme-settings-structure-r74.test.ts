/**
 * ===========================================================================
 *  ROUND 74: THEME SETTINGS IN THE GROUPS OF THE OWNER'S EDITED EXPORT
 * ===========================================================================
 *   npx tsx tests/theme-settings-structure-r74.test.ts
 *
 * The owner: Starter content, Search, Store information, the browser tab
 * title and the centred search popup sat inside General. "It should be the
 * same structure as the new theme I edited." Materia's settings_schema.json
 * now has the export's groups, in its order, with the export's settings in
 * its order inside each group. Every id Storelib had is kept (a store's
 * saved values read as before); Storelib's own settings sit in the export
 * group they belong to. The builder's Theme settings list is made from the
 * file as it is (lib/storelib-theme/shopify/convert.ts, settingsPanel), so
 * it shows the same groups in the same order, Starter content first.
 *
 * Pages before and after, byte for byte: scripts/check-theme-settings-structure-r74.ts.
 */
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { buildSettingsPanel } from "@/lib/storelib-theme/compat/schema-sync"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const FILE = "theme-packages/materia/base/config/settings_schema.json"
type S = { type: string; id?: string; content?: string; label?: string; visible_if?: string; default?: unknown }
type G = { name: string; settings?: S[] }
const text = readFileSync(join(process.cwd(), FILE), "utf8")
const schema = JSON.parse(text) as G[]
const groups = schema.slice(1)
const idsIn = (list: G[]) => list.flatMap((g) => (g.settings ?? []).filter((s) => s.id).map((s) => s.id!))
const groupOf = (id: string) => groups.find((g) => (g.settings ?? []).some((s) => s.id === id))?.name
const sha = (s: string) => createHash("sha256").update(s).digest("hex")

/** The export's groups, in its order (config/settings_schema.json of the owner's edited theme). */
const EXPORT_GROUPS = ["Starter content", "General", "Colors", "Typography", "Layout & spacing", "Buttons", "Forms and fields", "Product cards", "Quick view", "Product badges", "Variant swatches", "Count bubble", "Cart Drawer", "Shopping Cart", "Wishlist", "Search", "Store Information", "Social media", "Animations", "Performance", "Browser tab", "Currency & prices", "Integrations", "Cookies & consent"]

/** Storelib's own settings the export does not have, and the group each one sits in. */
const STORELIB_OWN: Record<string, string> = {
  storelib_show_badge: "Store Information",
  logo: "General", mobile_logo: "General", logo_on_transparent: "General", desktop_logo_width: "General", mobile_logo_width: "General",
  mobile_nav_hide_on_scroll: "General", mobile_nav_hide_on_product: "General",
  heading_scale_mobile: "Typography", body_letter_spacing: "Typography",
  typo_nav_custom: "Typography", typo_nav_size: "Typography", typo_nav_weight: "Typography", typo_nav_letter_spacing: "Typography", typo_nav_transform: "Typography",
  typo_card_title_custom: "Typography", typo_card_title_font: "Typography", typo_card_title_weight: "Typography", typo_card_title_letter_spacing: "Typography", typo_card_title_line_height: "Typography",
  card_smooth_hover: "Product cards", card_show_video: "Product cards", card_show_options: "Product cards", card_custom_colors: "Product cards", card_variant_image: "Product cards", card_show_title: "Product cards", card_show_countdown: "Product cards", card_show_badges: "Product cards",
  reveal_stagger: "Animations", animations_in_editor: "Animations", page_loader_enable: "Animations", loading_logo: "Animations", loading_size: "Animations", loading_color: "Animations",
  terms_on_product: "Cookies & consent",
  wishlist_provider: "Wishlist",
}
/** The export's demo switch is Storelib's show_demo_pictures (lib/storelib-theme/compat/theme.ts reads that id). */
const RENAMED: Record<string, string> = { show_demo_pictures: "enable_demo_images" }

/** Each group with the export's ids in order: what the export's own file gives, by the same rule. */
function exportShape(list: G[], own: Record<string, string>, renamed: Record<string, string>): string {
  return list.filter((g) => g.name !== "theme_info").map((g) => `${g.name}:${(g.settings ?? []).filter((s) => s.id && !(s.id in own)).map((s) => renamed[s.id!] ?? s.id).join(",")}`).join("\n")
}
/** exportShape of the owner's export, taken when it was merged (round 74). */
const EXPORT_SHAPE_SHA = "5115fc062e1be7a20cb8f8890bb496ace0cc72bf919b3e70caccdbf477845c2d"
/** The 597 ids origin/main had before round 74, sorted, one per line. */
const IDS_BEFORE_SHA = "2c4d402fc8a65ba7f4315620af084988e0ac6b331958c7d477dbbbc71a95258a"
const BEFORE_COMMIT = "ea1a733064731e84b379a425d14703c34a22161d"

console.log("\nThe export's groups, in its order, Starter content first\n")
{
  check("theme_info first, then the export's 24 groups in its order", schema[0].name === "theme_info" && JSON.stringify(groups.map((g) => g.name)) === JSON.stringify(EXPORT_GROUPS), groups.map((g) => g.name))
  check("Starter content is first, and holds the demo pictures switch alone", groups[0].name === "Starter content" && JSON.stringify(idsIn([groups[0]])) === JSON.stringify(["show_demo_pictures"]))
  const shape = exportShape(schema, STORELIB_OWN, RENAMED)
  check("inside each group, the export's settings in the export's order", sha(shape) === EXPORT_SHAPE_SHA, sha(shape))
  const exportFile = "/home/user/materia-new/config/settings_schema.json"
  if (existsSync(exportFile)) {
    const theirs = JSON.parse(readFileSync(exportFile, "utf8")) as G[]
    check("the same as the owner's export itself, where it is on disk", exportShape(theirs, {}, {}) === shape)
  }
  const misplaced = Object.entries(STORELIB_OWN).filter(([id, g]) => groupOf(id) !== g).map(([id, g]) => `${id}: ${groupOf(id) ?? "missing"}, want ${g}`)
  check("Storelib's own settings sit in the export group they belong to", misplaced.length === 0, misplaced)
}

console.log("\nGeneral holds only what is general\n")
{
  const general = idsIn(groups.filter((g) => g.name === "General"))
  const moved = ["show_demo_pictures", "search_type", "search_centered_recent", "search_centered_collection", "search_centered_products", "store_email", "store_phone", "store_address", "store_page", "enable_browser_tab_notifications", "first_notification", "idle_message", "show_currency_code"]
  check("no starter content, search, store information, tab title or currency in General", moved.every((id) => !general.includes(id)), moved.filter((id) => general.includes(id)))
  check("the centred search popup is in Search", ["search_centered_recent", "search_centered_collection", "search_centered_products"].every((id) => groupOf(id) === "Search") && groups.find((g) => g.name === "Search")!.settings!.some((s) => s.type === "header" && s.content === "Centered popup"))
  check("store information in its own group, with the Powered by Storelib line", ["store_email", "store_phone", "store_address", "store_page", "storelib_show_badge"].every((id) => groupOf(id) === "Store Information"))
  check("the tab title in Browser tab", ["enable_browser_tab_notifications", "first_notification", "secondary_notification", "tab_notification_interval", "enable_away_favicon", "enable_cart_tab_message", "enable_idle_message"].every((id) => groupOf(id) === "Browser tab"))
  check("the global logos stay hidden fallbacks (Header > Logo sets them, round 71)", ["logo", "mobile_logo", "logo_on_transparent", "desktop_logo_width", "mobile_logo_width"].every((id) => groups.flatMap((g) => g.settings ?? []).find((s) => s.id === id)?.visible_if === "{{ false }}"))
  check("the wishlist switch before the export's own, which hides unless Off", (() => { const w = idsIn(groups.filter((g) => g.name === "Wishlist")); return w.indexOf("wishlist_provider") === w.indexOf("wishlist_mode") - 1 })())
  check("no help text names a group that is gone", !/Colour schemes > |GDPR and privacy|Layout and spacing|Mobile navigation >|Advanced >/.test(text))
}

console.log("\nNothing lost: every id and default Storelib had\n")
{
  const ids = idsIn(groups)
  check("no id twice", new Set(ids).size === ids.length, ids.filter((x, i) => ids.indexOf(x) !== i))
  check("the same 597 ids as before round 74 (a store's saved values read as before)", ids.length === 597 && sha([...ids].sort().join("\n")) === IDS_BEFORE_SHA, ids.length)
  let before: G[] | null = null
  try { before = JSON.parse(execFileSync("git", ["show", `${BEFORE_COMMIT}:${FILE}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })) as G[] } catch { before = null }
  if (before) {
    const was = new Map(before.slice(1).flatMap((g) => (g.settings ?? []).filter((s) => s.id).map((s) => [s.id!, s] as const)))
    const now = new Map(groups.flatMap((g) => (g.settings ?? []).filter((s) => s.id).map((s) => [s.id!, s] as const)))
    const lost = [...was.keys()].filter((id) => !now.has(id))
    check("no id lost against the commit before", lost.length === 0, lost)
    const changed = [...was.keys()].filter((id) => { const a = { ...was.get(id) } as Record<string, unknown>; const b = { ...now.get(id) } as Record<string, unknown>; delete a.info; delete b.info; return JSON.stringify(a) !== JSON.stringify(b) })
    check("each setting the same as before (type, label, default, options, conditions), only its group moved", changed.length === 0, changed)
  }
}

console.log("\nThe builder's Theme settings list is the file's groups, in its order\n")
{
  /* The theme's own values: Colors draws one row of controls per saved colour scheme, and a group with no controls is left out. */
  const data = readFileSync(join(process.cwd(), "theme-packages/materia/base/config/settings_data.json"), "utf8")
  const values = (JSON.parse(data.slice(data.indexOf("{"))) as { current: Record<string, unknown> }).current
  const built = buildSettingsPanel(text, values, (v, f) => (typeof v === "string" ? v : f))
  const panel = built.ok ? (JSON.parse(built.panel) as G[]) : []
  check("one row per group, the same names in the same order, Starter content first", JSON.stringify(panel.map((g) => g.name)) === JSON.stringify(EXPORT_GROUPS), panel.map((g) => g.name))
  const general = panel.find((g) => g.name === "General")?.settings ?? []
  check("General in the panel has no search, store, tab or demo controls", !general.some((s) => /^(search_|store_|show_demo|enable_browser_tab|first_notification|idle_)/.test(s.id ?? "")))
  const panelCode = readFileSync(join(process.cwd(), "components/website-builder/compat/compat-theme-settings.tsx"), "utf8")
  check("the list draws the groups as they come (no regrouping of its own)", /groups\.map\(\(g\) => \(/.test(panelCode) && !/GROUP_ORDER|\.sort\(/.test(panelCode))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
