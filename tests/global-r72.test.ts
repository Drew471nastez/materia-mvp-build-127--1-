/**
 * ===========================================================================
 *  ROUND 72: THE OWNER'S MATERIA EXPORT, MERGED INTO THE GLOBAL FILES
 * ===========================================================================
 *   npx tsx tests/global-r72.test.ts
 *
 * The owner updated Materia on his own Shopify store and exported it. Lane
 * u2 merged the store wide files: Theme settings (settings_schema.json),
 * settings_data.json, layout/theme.liquid and the shared runtime
 * (animation, popups, theme.js, theme.css, critical.css, speed and picture
 * snippets), and the export's overlay group.
 *
 *   SETTINGS   the sixteen categories of round 70 stay; every setting of the
 *              export is in them, every id Storelib added still exists, no id
 *              twice, logos only in the Header (the global ids hidden).
 *   LAYOUT     the export's restructure (scripts moved to cached files,
 *              materia-settings, skip link, theme colour, favicon switch) with
 *              Storelib's own parts kept: the builder's live Theme settings
 *              (theme-live), the editor's idle runtimes, the page background
 *              on <html>; the export's licence check is neither drawn nor shipped.
 *   RUNTIME    Storelib's reveal (rounds 67 to 70), popup motion (round 68)
 *              and speed (round 71) kept, with the export's new reveal types,
 *              fast scroll handling, popup slide part and picture fade.
 *   OVERLAYS   the export's four new overlay sections are offered for the
 *              Overlay group and draw there, live and in the canvas.
 */
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { execFileSync } from "node:child_process"
import { visibleFields } from "@/lib/storelib-theme/visible-if"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { materiaLayout } from "./_materia-layout"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const M = "theme-packages/materia/base/"
const code = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const json = (p: string) => { const s = code(p); return JSON.parse(s.slice(s.indexOf("{"))) }
type S = { type: string; id?: string; content?: string; label?: string; info?: string; default?: unknown; visible_if?: string; options?: { value: string; label: string }[] }
const schema = JSON.parse(code(M + "config/settings_schema.json")) as { name: string; settings?: S[] }[]
const groups = schema.slice(1)
const all = groups.flatMap((g) => g.settings ?? [])
const byId = new Map(all.filter((s) => s.id).map((s) => [s.id!, s]))
const groupOf = (id: string) => groups.find((g) => (g.settings ?? []).some((s) => s.id === id))?.name
const shown = (id: string, saved: Record<string, unknown>) => {
  const g = groups.find((x) => (x.settings ?? []).some((s) => s.id === id))!
  return visibleFields(g.settings!.filter((s) => s.id) as { id: string; default?: unknown; visible_if?: string }[], saved).some((f) => f.id === id)
}

/** Every setting the owner's export adds, by the category it sits in here. */
/* Changed on purpose (r74): the categories are now the export's own (tests/theme-settings-structure-r74.test.ts). */
const OWNER_NEW: Record<string, string[]> = {
  General: ["use_favicon"],
  Search: ["search_bar_placeholder", "search_bar_width", "search_bar_shape", "search_bar_fill", "search_bar_mobile"],
  "Forms and fields": ["notify_success_color", "notify_error_color"],
  "Product cards": ["card_design", "secondary_image_effect", "card_video_featured", "card_inventory_threshold", "card_inventory_text", "badge_tag_prefix"],
  "Cart Drawer": ["free_shipping_placement", "fsb_marker_label", "fsb_goal_label", "fsb_tier1_label", "fsb_tier2_amount", "fsb_tier2_label", "fsb_tier2_icon", "fsb_tier3_source", "fsb_tier3_amount", "fsb_tier3_label", "fsb_tier3_icon", "fsb_tier_message", "fsb_tier_done", "fsb_reward_products", "fsb_reward_button", "free_shipping_text_align", "free_shipping_text_size", "cd_urgency_style", "cd_urgency_after", "cd_gift_enable", "cd_gift_product", "cd_gift_threshold", "cd_gift_progress_text", "cd_gift_done_text", "cd_savings_style", "cd_savings_include_discounts", "cd_loyalty_style", "cd_loyalty_link", "cd_loyalty_link_label", "cd_loyalty_balance_metafield", "cd_loyalty_balance_text", "cd_eta_style", "cd_express_mode"],
  Animations: ["reveal_side", "page_loading_bar", "page_loading_bar_color", "page_loading_bar_height", "page_loading_logo", "page_loading_logo_width"],
  Integrations: ["reviews_app"],
  Wishlist: ["wishlist_mode"],
  "Cookies & consent": ["terms_enable", "terms_text", "terms_on_cart_page", "terms_on_cart_drawer", "terms_on_product_page"],
}
/** Ids both sides added (merged into one), and Storelib's own ids the export does not have. */
const SHARED = ["section_gap_desktop", "section_gap_mobile", "card_default_image", "card_show_inventory", "google_maps_api_key", "custom_css", "terms_on_register"]
const STORELIB_OWN = ["show_demo_pictures", "storelib_show_badge", "heading_scale_mobile", "body_letter_spacing", "typo_nav_custom", "typo_card_title_custom", "card_smooth_hover", "card_show_video", "card_show_options", "card_custom_colors", "card_variant_image", "card_show_title", "card_show_countdown", "card_show_badges", "reveal_stagger", "animations_in_editor", "page_loader_enable", "loading_logo", "loading_size", "loading_color", "mobile_nav_hide_on_scroll", "mobile_nav_hide_on_product", "terms_on_product", "wishlist_provider", "logo", "mobile_logo", "logo_on_transparent", "desktop_logo_width", "mobile_logo_width"]

void (async () => {
  console.log("\nTheme settings: the export's settings in Storelib's sixteen categories\n")
  {
    /* Changed on purpose (r74): the export's own categories and order, Starter content first. */
    const want = ["Starter content", "General", "Colors", "Typography", "Layout & spacing", "Buttons", "Forms and fields", "Product cards", "Quick view", "Product badges", "Variant swatches", "Count bubble", "Cart Drawer", "Shopping Cart", "Wishlist", "Search", "Store Information", "Social media", "Animations", "Performance", "Browser tab", "Currency & prices", "Integrations", "Cookies & consent"]
    check("the export's categories, in order", JSON.stringify(groups.map((g) => g.name)) === JSON.stringify(want), groups.map((g) => g.name))
    const ids = all.filter((s) => s.id).map((s) => s.id!)
    check("no setting id twice", new Set(ids).size === ids.length, ids.filter((x, i) => ids.indexOf(x) !== i))
    const misplaced = Object.entries(OWNER_NEW).flatMap(([g, list]) => list.filter((id) => groupOf(id) !== g).map((id) => `${id}: ${groupOf(id) ?? "missing"}`))
    check("every setting the export adds is here, in its category", misplaced.length === 0, misplaced)
    check("the ones both sides added are one setting each", SHARED.every((id) => ids.filter((x) => x === id).length === 1))
    const lost = STORELIB_OWN.filter((id) => !byId.has(id))
    check("every id Storelib added is still there (a store may have saved it)", lost.length === 0, lost)
    check("597 settings: 537 before, 60 from the export", ids.length === 597, ids.length)
    check("the export's unused demo switch stays out (show_demo_pictures is the one)", !byId.has("enable_demo_images"))
    check("Right-to-left moved to General, as the export has it", groupOf("rtl") === "General" && groupOf("language_rtl") === "General")
    /* Changed on purpose (r74): General is the second group, after Starter content. */
    check("the favicon has its switch, before it", (() => { const g = groups.find((x) => x.name === "General")!.settings!.map((s) => s.id); return g.indexOf("use_favicon") === g.indexOf("favicon") - 1 })())
    /* Changed on purpose (r74): custom CSS sits in Integrations, as the export has it. */
    check("custom CSS is in Integrations, as the export has it", groupOf("custom_css") === "Integrations")
  }

  console.log("\nLogos only in the Header; merged duplicates hidden until they hold a value\n")
  {
    const logos = ["logo", "mobile_logo", "logo_on_transparent", "desktop_logo_width", "mobile_logo_width"]
    check("the global logo ids are hidden fallbacks in General", logos.every((id) => groupOf(id) === "General" && byId.get(id)?.visible_if === "{{ false }}" && !shown(id, { [id]: "shopify://shop_images/l.png" })))
    const header = code(M + "sections/header.liquid")
    check("the Header section has its own logo settings", /"id":\s*"logo"/.test(header) || /"id": "header_logo"/.test(header) || /settings\.logo/.test(header))
    check("the export's Play video on card hides unless it is turned off (Show video as featured media is the one)", !shown("card_video_featured", {}) && shown("card_video_featured", { card_video_featured: false }))
    check("the export's wishlist switch hides unless it is Off (Integrations > Wishlist is the one)", !shown("wishlist_mode", {}) && shown("wishlist_mode", { wishlist_mode: "off" }))
    check("the side reveal setting shows with Slide in from the side", !shown("reveal_side", {}) && shown("reveal_side", { scroll_animation: "slide_side" }))
    check("the input bar settings show with Input bar in the header", !shown("search_bar_width", {}) && shown("search_bar_width", { search_type: "input_bar" }) && (byId.get("search_type")?.options ?? []).some((o) => o.value === "input_bar"))
    check("Soft zoom and Spring up are offered beside Storelib's types", ["soft_zoom", "spring_up", "fade_left", "fade_right", "split_text"].every((v) => (byId.get("scroll_animation")?.options ?? []).some((o) => o.value === v)))
    check("the terms register box stays off by default (a store with no answer is never asked)", byId.get("terms_on_register")?.default === false && groupOf("terms_on_register") === "Cookies & consent") /* Changed on purpose (r74): was GDPR and privacy */
  }

  console.log("\nNo Shopify only words or plumbing in what a Storelib merchant reads\n")
  {
    const words = all.flatMap((s) => [s.label ?? "", s.info ?? "", s.content ?? "", ...(s.options ?? []).map((o) => o.label)]).join("\n")
    check("no option or help text names Shopify", !/shopify/i.test(words), words.split("\n").filter((l) => /shopify/i.test(l)))
    check("review stars: automatic, Storelib Reviews or none (the apps do not run here)", JSON.stringify((byId.get("reviews_app")?.options ?? []).map((o) => o.value)) === JSON.stringify(["auto", "shopify", "none"]))
    const mine = Object.values(OWNER_NEW).flat().map((id) => byId.get(id)!).filter((s) => s.id === "reviews_app" || s.id === "wishlist_mode" || s.id === "card_video_featured" || s.id === "cd_express_mode")
    check("no AI words, no em dashes in the help Storelib wrote", !/\b(unlock|elevate|seamless|powerful|effortless(ly)?|supercharge|transform(s|ative)?)\b/i.test(mine.map((s) => `${s.label} ${s.info}`).join(" ")) && !/—/.test(mine.map((s) => `${s.label} ${s.info}`).join(" ")))
  }

  console.log("\nWired: each new setting is read by the theme\n")
  {
    const files = execFileSync("git", ["ls-files", M], { encoding: "utf8" }).split("\n").filter((f) => /\.(liquid|js)$/.test(f))
    const text = files.map((f) => code(f)).join("\n")
    /* Read in a file of another round 72 lane (product-item, main-cart-items): the coordinator's merge brings their reader. */
    const OTHER_LANE = new Set(["card_design", "secondary_image_effect", "card_video_featured", "card_inventory_threshold", "card_inventory_text", "terms_on_cart_page"])
    const unread = Object.values(OWNER_NEW).flat().filter((id) => !OTHER_LANE.has(id) && !new RegExp(`\\b(settings|theme_st|st|s)\\.${id}\\b`).test(text))
    check("every new setting of this lane is read", unread.length === 0, unread)
  }

  console.log("\nLayout: the export's restructure, Storelib's parts kept\n")
  {
    /* Round 75: the export split the layout into snippets; read as drawn, each snippet in its place. */
    const layout = materiaLayout()
    check("charset and viewport first in the head", /<head>\s*<meta charset="utf-8">\s*<meta name="viewport"/.test(layout) && (layout.match(/<meta charset/g) ?? []).length === 1)
    check("the page background on <html> before any stylesheet (no white flash on a dark store)", layout.indexOf("data-page-background") > 0 && layout.indexOf("data-page-background") < layout.indexOf("stylesheet_tag"))
    check("the builder's live Theme settings are drawn in the editor", /\{%- if request\.design_mode -%\}\{% render 'theme-live' %\}\{%- endif -%\}/.test(layout))
    check("the export's licence check is neither drawn nor shipped", !/materia-guard/.test(layout) && !existsSync(join(process.cwd(), M + "snippets/materia-guard.liquid")) && !existsSync(join(process.cwd(), M + "assets/materia-guard.js")))
    check("the editor's section runtimes load when the editor is idle (not document.write)", /Editor speed: the sections already on the page/.test(layout) && !/document\.write\(tags\)/.test(layout))
    check("the export's scripts moved to cached files: reveal, safety net, offscreen pause", ["section-reveal.js", "reveal-failsafe.js", "offscreen-animation-pause.js"].every((f) => layout.includes(`'${f}' | asset_url`)))
    check("materia-settings is drawn, and custom CSS is written once, after it", layout.indexOf("render 'materia-settings'") > 0 && layout.indexOf("render 'materia-settings'") < layout.indexOf("<style data-custom-css>") && !/materia-custom-css/.test(code(M + "snippets/materia-settings.liquid")))
    check("materia-settings does not add a second gap between sections", !/ms_gap_d|margin-top: \{\{ ms_gap/.test(code(M + "snippets/materia-settings.liquid")))
    check("either wishlist switch turns the hearts off", /settings\.wishlist_provider == 'none' or settings\.wishlist_mode == 'off'/.test(layout))
    check("a picture that fails is shown too (its grey box)", /addEventListener\('error',function\(e\)\{show\(e\.target,false\)\},true\)/.test(layout))
    check("the favicon switch, and a home screen icon", /settings\.use_favicon != false and settings\.favicon != blank/.test(layout) && /apple-touch-icon/.test(layout))
    const failsafe = code(M + "assets/reveal-failsafe.js")
    check("the safety net plays an armed reveal in view (round 67) and reads half shown motion", /window\.MateriaReveal\.play\(el\)/.test(failsafe) && /!\(parseFloat\(el\.style\.opacity\) < 0\.5\)/.test(failsafe))
    check("a whole page in the editor is never a section preview", /html\.classList\.remove\('mt-preview'\)/.test(code(M + "assets/section-reveal.js")))
  }

  console.log("\nShared runtime: Storelib's fixes and the export's work together\n")
  {
    const anim = code(M + "assets/animation.js")
    const css = code(M + "assets/animation.css")
    check("Storelib's reveal stays (parts, the editor switch, MateriaReveal)", /window\.MateriaReveal = \{/.test(anim) && /classList\.contains\('mt-motion-off'\)/.test(anim) && /function markParts\(section, type\)/.test(anim))
    check("the export's jump and fling handling: what lands on screen shows at once", /function movingFast\(\)/.test(anim) && /if \(fast \|\| entry\.boundingClientRect\.top </.test(anim) && /window\.__mtMovingFast = movingFast/.test(anim))
    check("back from the back-forward cache: anything waiting in view is shown", /addEventListener\('pageshow', event => \{\s*if \(!event\.persisted\) return;/.test(anim))
    check("Soft zoom and Spring up are drawn, armed like every other type", /\.scroll-trigger\.soft_zoom \{/.test(css) && /\.scroll-trigger\.spring_up \{/.test(css) && (css.match(/\.fade_right, \.soft_zoom, \.spring_up, \.mask_reveal/g) ?? []).length === 2 && /@keyframes revealPartSpring/.test(css))
    check("zoom on scroll settles from 1.08 to 1 (CSS and the script alike)", /@keyframes zoomInOnScroll \{ from \{ scale: 1\.08; \} to \{ scale: 1; \} \}/.test(css) && /1\.08 - 0\.08 \* progress/.test(anim))
    const pop = code(M + "assets/materia-popups.js")
    check("popups: round 68's hand over between shades, with the export's slide part", /function takeOver\(old, c, next\)/.test(pop) && /function slidePart\(entry\)/.test(pop) && /function finishOut\(entry, anims, els, m, done\)/.test(pop) && !/runOut/.test(pop))
    check("popups: the bottom inset is written on the few elements that read it", /var INSET_USERS = /.test(pop))
    const speed = code(M + "snippets/speed-optimization.liquid")
    check("speed: the export's fade through, round 71's fallback, pictures waited for and fetched ahead", /* Changed on purpose (round 83): the export's page change is now the new page fading in over the old one. */ /The old page stays fully painted underneath/.test(speed) && /id="speed-page-fallback"/.test(speed) && /html\[data-mt-wait-pictures\]::view-transition-group\(\*\)/.test(speed) && /Pictures ahead of the scroll/.test(speed))
    const media = code(M + "assets/smooth-media-load.js")
    check("the picture fade: once a page, never in the quick view, never on a redrawn section", /if \(window\.__mtMediaLoad\) return;/.test(media) && /\[data-mt-instant\]/.test(media) && /\[data-mt-redrawn\]/.test(media))
    const ph = code(M + "snippets/placeholder-image.liquid")
    check("placeholder files through <use> only where they are same origin", /ph_probe contains '\/cdn\/shop\/'/.test(ph) && (ph.match(/ph_probe contains/g) ?? []).length === 2 && /color="' \| append: ph_rgb/.test(ph))
    const crit = code(M + "assets/critical.css")
    check("critical.css keeps Storelib's dark scheme fixes and the panel timing", /--mt-panel-in: 280ms/.test(crit) && /--cb-fill:/.test(crit) && /color-mix\(in srgb, var\(--color-text, #666\) 82%/.test(crit) && /\.mt-more-link \{/.test(crit))
    const tjs = code(M + "assets/theme.js")
    check("theme.js keeps the once a frame scroll reading", /this\._ro = new ResizeObserver/.test(tjs) && /\(window\.mtUiStrings\|\|\{\}\)\.close/.test(tjs))
  }

  console.log("\nThe overlay group: the export's four new overlay sections\n")
  {
    const group = json(M + "sections/overlay-group.json") as { sections: Record<string, { type: string; disabled?: boolean; settings?: Record<string, unknown> }>; order: string[] }
    const NEW = ["scratch-card-popup", "exit-offer-popup", "age-verifier", "whatsapp-chat"]
    check("the base overlay group lists them", NEW.every((t) => Object.values(group.sections).some((s) => s.type === t)))
    const schemas = NEW.map((t) => { const s = code(`${M}sections/${t}.liquid`); return JSON.parse(s.slice(s.indexOf("{% schema %}") + 12, s.indexOf("{% endschema %}"))) as { enabled_on?: { groups?: string[] }; presets?: unknown[] } })
    check("each one may only float over the page (enabled_on custom.overlay) and has a preset, so Add section offers it there", schemas.every((s) => (s.enabled_on?.groups ?? []).includes("custom.overlay") && (s.presets?.length ?? 0) > 0))
    const imp = await importTemplate("materia/clothing")
    const home = imp.theme.pages.find((p) => p.page_key === "home")!
    const added = Object.entries(group.sections).filter(([, s]) => NEW.includes(s.type)).map(([id, s]) => ({ id: `r72-${id}`, type: s.type, settings: s.settings ?? {}, blocks: [], group: "overlay" as const, slot: "overlay-group" }))
    home.sections = [...home.sections, ...added] as never
    const built = auditSite(imp, "clothing", false)
    for (const design of [false, true]) {
      built.site.designMode = design
      const html = String((await answer(built.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })).body)
      const drawn = added.filter((s) => html.includes(`id="shopify-section-${s.id}"`)).map((s) => s.type)
      check(`${design ? "in the canvas" : "live"}: all four draw in the overlay group, no Liquid error`, drawn.length === 4 && !/Liquid error/.test(html), { drawn, error: html.match(/Liquid error[^<]{0,120}/)?.[0] })
    }
  }

  console.log("\nDrawn by the engine at the defaults\n")
  {
    const imp = await importTemplate("materia/clothing")
    const saved = (imp.theme.settings as { shopify: Record<string, unknown> }).shopify
    const draw = async (change: Record<string, unknown>, design = false) => {
      ;(imp.theme.settings as { shopify: Record<string, unknown> }).shopify = { ...saved, ...change }
      const built = auditSite(imp, "clothing", false)
      ;(imp.theme.settings as { shopify: Record<string, unknown> }).shopify = saved
      built.site.designMode = design
      return String((await answer(built.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })).body)
    }
    const plain = await draw({})
    check("no licence check, no loading bar, no second custom CSS", !/__materiaGuard|materia-guard\.js/.test(plain) && !/id="mt-page-loading"/.test(plain) && !/materia-custom-css/.test(plain))
    check("a skip link to the content", /<a class="skip-to-content-link" href="#MainContent">/.test(plain))
    const bar = await draw({ page_loading_bar: true })
    check("Page loading bar on: its template and its script, never in the canvas", /id="mt-page-loading"/.test(bar) && /materia-settings\.js/.test(bar) && !/id="mt-page-loading"/.test(await draw({ page_loading_bar: true }, true)))
    check("the export's wishlist Off turns the hearts off as Storelib's does", /data-wishlist="off"/.test(await draw({ wishlist_mode: "off" })))
    const gap = await draw({ section_gap_desktop: 40, section_gap_mobile: 20 })
    check("one rule for the gap between sections", /--section-gap: 40px;/.test(gap) && !/:not\(:first-child\):not\(:empty\) \{ margin-top/.test(gap))
    const editor = await draw({}, true)
    check("in the canvas: the builder's live settings script is there", /storelib:settings-change/.test(editor))
  }

  console.log("\nBuild\n")
  {
    let fresh = true
    try { execFileSync("node", ["scripts/build-materia-base-css.mjs", "--check"], { stdio: "pipe" }) } catch { fresh = false }
    check("base.css and base-static.css are built from the sources", fresh)
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
