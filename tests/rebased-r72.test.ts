/**
 * Round 72, the re-merge of the owner's export. Some of the export's files were
 * made from an older copy of Materia than the one we had, so taking them whole
 * undid Storelib fixes from rounds 26 to 71. The 37 files that did not merge
 * cleanly were resolved by hand: every Storelib fix kept and every owner change
 * kept. This suite pins a few of the restored fixes in each group, and draws the
 * sections through the compat engine to show they render.
 *
 *   npx tsx tests/rebased-r72.test.ts
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { CODE_THEME_PACKAGE } from "../lib/themes/marketplace-shared"
import { answer, type SiteData } from "../lib/storelib-theme/compat/site"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { ALONE_ID, homeWith, sectionAsAdded, sectionMarkup } from "../scripts/theme-templates/sections"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}

const BASE = join(process.cwd(), "theme-packages", "materia", "base")
const read = (rel: string) => readFileSync(join(BASE, rel), "utf8")
const schemaOf = (rel: string) => {
  const m = /\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema\s*-?%\}/.exec(read(rel))
  return JSON.parse(m ? m[1] : "{}") as { class?: string; settings?: { id?: string; info?: string }[]; presets?: { name: string }[] }
}
const jsonOf = (rel: string) => JSON.parse(read(rel).replace(/^\s*\/\*[\s\S]*?\*\//, ""))

const FILES = [
  "assets/collection-tab.css", "assets/global.js", "assets/header-layout.css", "assets/hero-product-two.js", "assets/navigation.css",
  "assets/product-benefits-4.js", "assets/text-section-controls.js", "sections/Back-to-top-pro.liquid", "sections/Image-and-video-text.liquid",
  "sections/Promotional-image-popup.liquid", "sections/Social-icons-pro2.liquid", "sections/addtocartbutton.liquid", "sections/before-and-after-image.liquid",
  "sections/coming-soon.liquid", "sections/contact-form-simple.liquid", "sections/countdown-promo-popup.liquid", "sections/coupon-promotion-newsletter-popup.liquid",
  "sections/hero-product2.liquid", "sections/image-text-benefits.liquid", "sections/image-with-text-benefits.liquid", "sections/image-with-text-stats.liquid",
  "sections/main-addresses.liquid", "sections/main-list-collections.liquid", "sections/main-login.liquid", "sections/overlay-group.json", "sections/page-default.liquid",
  "sections/page-wishlist.liquid", "sections/products-carousel.liquid", "sections/promobanner.liquid", "sections/promonewsletterpopup-2.liquid",
  "sections/scroll-text-banner.liquid", "sections/social-follow-cta.liquid", "sections/spin-wheel-popup.liquid", "sections/top-bar.liquid",
  "sections/waves-divider.liquid", "snippets/product-card-custom-actions.liquid", "templates/404.json",
]

async function main() {
  console.log("\nAll 37 files\n")
  check("no conflict marker is left in any of them", FILES.every((f) => !/^(<{7}|>{7}|={7}$|\|{7})/m.test(read(f))), FILES.filter((f) => /^(<{7}|>{7})/m.test(read(f))))
  check("no section default goes back to the old 'default-color-scheme' id (Storelib's schemes are 'default')", FILES.every((f) => !read(f).includes("default-color-scheme")), FILES.filter((f) => read(f).includes("default-color-scheme")))
  /* The wishlist page, the scroll text banner and the top bar never had s-tt. */
  const sections = FILES.filter((f) => f.endsWith(".liquid") && f.startsWith("sections/") && !/page-wishlist|scroll-text-banner|top-bar/.test(f))
  check("every section's schema reads, and keeps Storelib's s-tt class next to the owner's sx- class", sections.every((f) => { const s = schemaOf(f); return !s.class || s.class.split(/\s+/).includes("s-tt") }), sections.filter((f) => { const c = schemaOf(f).class; return c && !c.split(/\s+/).includes("s-tt") }))

  console.log("\nShared scripts and styles\n")
  const ct = read("assets/collection-tab.css")
  check("collection tabs: an armed reveal waits at --reveal-from-opacity, never at 0 (r25), on the owner's data-ct-armed rules", /\[data-ct-armed\],#__ct\) \{ opacity: var\(--reveal-from-opacity, 0\.4\)/.test(ct) && !/\[data-ct-armed\],#__ct\) \{ opacity: 0;/.test(ct))
  check("collection tabs: the bottom padding never drops under --product-row-space", ct.includes("max(var(--ct-pb), var(--product-row-space, 0px))"))
  const tsc = read("assets/text-section-controls.js")
  check("text sections: a badge that is off or empty stays off (no inline display:flex over [hidden]) and the owner's text badge is kept", tsc.includes("set(badge,'display',badge.hidden?'none':'flex')") && !tsc.includes("set(badge,'display','flex')") && tsc.includes("const badgeFilled="))
  const hp2 = read("assets/hero-product-two.js")
  check("hero product two: no entrance in a hidden tab, in a preview or on an editor redraw", hp2.includes("document.visibilityState!=='hidden'") && hp2.includes("mt-preview") && hp2.includes("mtIsRedraw"))
  const pb4 = read("assets/product-benefits-4.js")
  check("product benefits 4: a redrawn section shows its lines at once, a browser without IntersectionObserver too, and the owner's unload cleanup is kept", pb4.includes("stage.closest('[data-mt-redrawn]')") && pb4.includes("!('IntersectionObserver' in window)") && pb4.includes("shopify:section:unload"))
  const g = read("assets/global.js")
  check("global.js: motion is off inside a redrawn section and inside sticky bars and dialogs (ours and the owner's)", g.includes("!!this.closest('[data-mt-redrawn]')") && g.includes("sticky-add-cart, dialog, [role=\"dialog\"]"))
  /* Changed on purpose (r75): the owner rewrote the row drag (glide to the card with snapping off, snapping back once there), which replaces round 72's own glide. */
  check("global.js: the row drag glide, the never blank first frame and the owner's swatch colour fix are all there", g.includes("const glides = new WeakMap()") && g.includes("const finishGlide = (row, g) =>") && g.includes("MOTION_FROM_OPACITY") && g.includes("const cssColor ="))
  const nav = read("assets/navigation.css")
  check("navigation: the fade hover keys off the hovered list, not :has(> .level0:hover) (no flash between links)", !nav.includes(":has(> .level0:hover)") && nav.includes("--menu-fade-t"))
  const hl = read("assets/header-layout.css")
  check("header layout: the glass header keeps its frosted layer (not .glass-enabled), and the owner's More list rules are scoped to his overflow menu", hl.includes("header.header:not(.glass-enabled):where(") && hl.includes("header.header[data-menu-overflow] .hs-more__list {") && !/^\s*\.hs-more__list \{/m.test(hl))
  check("header layout: the owner's account menu and mm-swap rules are in", hl.includes(".hs-acc-menu {") && hl.includes(".navigation.horizontal.mm-swap"))
  const pca = read("snippets/product-card-custom-actions.liquid")
  check("product cards: Custom variant colours (r70) kept beside the owner's card button size", pca.includes("settings.card_custom_colors") && pca.includes("--pc-act-size"))

  console.log("\nSections\n")
  const pc = read("sections/products-carousel.liquid")
  check("products carousel: on a product's page the product itself is left out, and with no collection it shows the shop's products", pc.includes("pc_current_id") && pc.includes("assign pc_collection = collections.all"))
  check("products carousel, hero product 2 and coming soon keep the poster image setting", ["sections/hero-product2.liquid", "sections/coming-soon.liquid"].every((f) => (schemaOf(f).settings ?? []).some((s) => s.id === "video_poster")))
  check("coming soon: the preview note says sign-ups are saved only when asked", (schemaOf("sections/coming-soon.liquid").settings ?? []).some((s) => s.id === "preview_submit_mode" && /never saves email addresses/.test(s.info ?? "")))
  const btt = read("sections/Back-to-top-pro.liquid")
  check("back to top: the owner's rewrite plus the footer's last line keeping its side clear", btt.includes(".footer__bottom .footer_bottom-inner { padding-inline-") && btt.includes("back-to-top-pro.js"))
  const wd = read("sections/waves-divider.liquid")
  const wdCss = read("assets/section-waves-divider.css")
  check("waves divider: it matches the sections around it (setting, data attributes, script, and the owner's CSS file reads the matched colours)", wd.includes('"id": "match_neighbours"') && wd.includes("data-wd-match=") && wd.includes("StorelibWaveMatch") && wdCss.includes("var(--wd-match-bg, var(--wd-bg))") && wdCss.includes("[data-wd-matched]"))
  const mlcCss = read("assets/section-main-list-collections.css")
  check("collections list: the title is a real theme button, no forced primary colours in the owner's CSS file", read("sections/main-list-collections.liquid").includes("mlc_title_button") && !mlcCss.includes("--btn-bg: var(--btn-primary-bg-color) !important"))
  const tb = read("sections/top-bar.liquid")
  check("top bar: the message sits in the middle column with the other blocks on its two sides", tb.includes("topbar__side topbar__side--start") && tb.includes("assign tb_mid = tb_mid | append: tb_piece"))
  check("account pages say the platform, not Shopify, in their notes", ["sections/main-login.liquid", "sections/main-addresses.liquid", "sections/promonewsletterpopup-2.liquid", "sections/coupon-promotion-newsletter-popup.liquid"].every((f) => !/Shopify's/.test(read(f))))
  check("scroll text banner: the fitted stage pins mid screen (--stw-top) and the type loads inline", read("sections/scroll-text-banner.liquid").includes("var(--stw-top,") && read("sections/scroll-text-banner.liquid").includes("render 'theme-type', inline: true"))
  check("wishlist page: the saved count (show_count, count_one, count_other) is kept", ["show_count", "count_one", "count_other"].every((id) => (schemaOf("sections/page-wishlist.liquid").settings ?? []).some((s) => s.id === id)))
  const popups = ["Back-to-top-pro", "Promotional-image-popup", "countdown-promo-popup", "coupon-promotion-newsletter-popup", "promobanner", "promonewsletterpopup-2", "spin-wheel-popup"]
  check("each popup keeps a preset, so Add section offers it (the export emptied them)", popups.every((t) => (schemaOf(`sections/${t}.liquid`).presets ?? []).length > 0), popups.filter((t) => !(schemaOf(`sections/${t}.liquid`).presets ?? []).length))

  console.log("\nTemplates and groups\n")
  const t404 = jsonOf("templates/404.json")
  check("404: Storelib's words and no divider, with the owner's Recently viewed under it", JSON.stringify(t404).includes("This page is not here") && !t404.order.includes("divider_zDJB6F") && t404.order.join() === "main,recently_viewed")
  const og = jsonOf("sections/overlay-group.json")
  const fresh = ["scratch_card_popup", "exit_offer_popup", "age_verifier", "whatsapp_chat_xzPTdc"]
  check("overlay group: our ten plus the owner's four, the four off (same as u2's base overlay group)", og.order.length === 14 && fresh.every((k) => og.sections[k]?.disabled === true) && og.sections.order_notification_pro_1.disabled === true)

  console.log("\nDrawn through the compat engine\n")
  const imported = await importTemplate(`${CODE_THEME_PACKAGE}/default`)
  const get = (site: SiteData, path: string) => answer(site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })
  const types = ["back-to-top-pro", "waves-divider", "top-bar", "products-carousel", "hero-product2", "image-and-video-text", "image-with-text-stats", "scroll-text-banner", "social-follow-cta", "contact-form-simple", "before-and-after-image", "promobanner", "spin-wheel-popup", "coupon-promotion-newsletter-popup", "promonewsletterpopup-2", "countdown-promo-popup", "promotional-image-popup"]
  const drawn: Record<string, string> = {}
  for (const design of [false, true]) {
    const built = auditSite(imported, "default", false)
    if (design) built.site.designMode = true
    const broke: string[] = []
    for (const type of types) {
      const added = sectionAsAdded(imported, type)
      built.site.pages.home = homeWith(built, [added.section])
      try {
        const out = await get(built.site, "/")
        const html = String(out.body)
        const own = sectionMarkup(html, ALONE_ID)
        if (out.status !== 200 || !own) broke.push(`${type}: ${out.status} ${own ? "" : "not drawn"}`)
        else if (/Liquid error|\{\{|\{%/.test(own.replace(/<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi, ""))) broke.push(`${type}: template code or a Liquid error`)
        if (!design) drawn[type] = own ?? ""
      } catch (e) {
        broke.push(`${type}: threw ${String(e).slice(0, 120)}`)
      }
    }
    check(`${types.length} re-merged sections draw ${design ? "in the editor canvas" : "on the live site"} with no Liquid error`, broke.length === 0, broke)
  }
  check("waves divider drawn: it asks to match its neighbours and fills the wave from the matched colour", /data-wd-match="true"/.test(drawn["waves-divider"] ?? "") && (drawn["waves-divider"] ?? "").includes("var(--wd-match-wave, var(--wd-wave))"))
  check("back to top drawn: the footer line keeps the button's side clear", /\.footer__bottom \.footer_bottom-inner \{ padding-inline-end: \d+px; \}/.test(drawn["back-to-top-pro"] ?? ""))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

main().catch((e) => { console.error(e); process.exit(1) })
