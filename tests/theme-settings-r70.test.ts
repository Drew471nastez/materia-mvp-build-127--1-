/**
 * ===========================================================================
 *  ROUND 70: MATERIA'S THEME SETTINGS, ORGANISED AND CONNECTED
 * ===========================================================================
 *   npx tsx tests/theme-settings-r70.test.ts
 *
 * The owner: theme settings in sixteen categories (General, Color schemes,
 * Typography, Layout and spacing, Buttons, Forms and input fields, Product
 * cards, Product settings, Product badges, Cart, Animations, Social media,
 * Mobile navigation, GDPR and privacy, Integrations, Advanced), no
 * duplicated settings, "every global setting must actually control the
 * components it is intended to control", in the editor and on the live store.
 *
 *   ORGANISED   settings only moved between groups: every id is kept, so
 *               every saved value reads as before. A merged duplicate stays
 *               (read as the fallback) and is shown only while it holds a
 *               value of its own.
 *   SCHEMES     links, form fields, cart and wishlist count bubbles,
 *               notifications, success, warning and error, sale badge and sale
 *               price: empty until picked, and empty writes nothing.
 *   TYPOGRAPHY  navigation, product titles, headings on phones, body letter
 *               spacing; SPACING between sections; ANIMATIONS fade from the
 *               left and right, a loading indicator, the editor without them;
 *               MOBILE NAVIGATION; GDPR terms on the product page and the
 *               registration page; INTEGRATIONS the Google Maps key, the
 *               wishlist switch; ADVANCED custom CSS.
 *   PRIVACY     window.Shopify.customerPrivacy on Storelib's one consent
 *               record (storelib_consent), so Materia's banner reaches
 *               Storelib's own analytics and the store's pixels.
 *
 * Browser half: scripts/check-theme-settings-r70.ts (each setting in
 * Chromium, live and canvas, and the pages of five templates the same as
 * r70-base, HTML and pixels). Every setting changes the page:
 * scripts/audit-theme-settings-r70.ts.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import vm from "node:vm"
import { execFileSync } from "node:child_process"
import { conditionHolds } from "@/lib/storelib-theme/storelib/template"
import { valuesForConditions, visibleFields } from "@/lib/storelib-theme/visible-if"
import { shopifyBootstrap } from "@/lib/storelib-theme/compat/shims"
import { zoneNeedsBanner } from "@/lib/storelib-theme/compat/customer-privacy"
import { parse as parseConsent } from "@/lib/consent/consent"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite, auditCart } from "../scripts/theme-templates/fixtures"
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
type S = { type: string; id?: string; content?: string; label?: string; info?: string; default?: unknown; visible_if?: string; options?: { value: string; label: string }[]; definition?: S[] }
const schema = JSON.parse(code(M + "config/settings_schema.json")) as { name: string; settings?: S[] }[]
const groups = schema.slice(1)
const all = groups.flatMap((g) => g.settings ?? [])
const byId = new Map(all.filter((s) => s.id).map((s) => [s.id!, s]))
const groupOf = (id: string) => groups.find((g) => (g.settings ?? []).some((s) => s.id === id))?.name

void (async () => {
  console.log("\nSixteen categories, nothing lost\n")
  {
    /* Changed on purpose (r74): the owner's edited export's categories and order (tests/theme-settings-structure-r74.test.ts). */
    const want = ["Starter content", "General", "Colors", "Typography", "Layout & spacing", "Buttons", "Forms and fields", "Product cards", "Quick view", "Product badges", "Variant swatches", "Count bubble", "Cart Drawer", "Shopping Cart", "Wishlist", "Search", "Store Information", "Social media", "Animations", "Performance", "Browser tab", "Currency & prices", "Integrations", "Cookies & consent"]
    check("the owner's categories, in his order", JSON.stringify(groups.map((g) => g.name)) === JSON.stringify(want), groups.map((g) => g.name))
    const ids = all.filter((s) => s.id).map((s) => s.id!)
    check("no setting id twice", new Set(ids).size === ids.length, ids.filter((x, i) => ids.indexOf(x) !== i))
    /* Every id round 69 had (r70-base), by the ones the templates save and the ones moved this round. */
    const kept = ["show_demo_pictures", "logo", "mobile_logo", "favicon", "logo_on_transparent", "desktop_logo_width", "mobile_logo_width", "color_schemes", "typography_preset", "menu_font", "button_font", "btn_font_size", "btn_font_weight", "btn_text_transform", "btn_letter_spacing", "page_width", "spacing_desktop", "space_mobile", "btn_style", "input_radius", "storelib_input_radius", "product_style", "qv_show_terms", "qv_terms_text", "enable_color_swatches", "show_sale", "cart_bubble_custom", "cart_bubble_bg", "cart_bubble_color", "enable_cart_terms", "cart_terms_label", "cart_terms_link_label", "cart_terms_link_url", "cart_page_enable_cart_terms", "cart_page_cart_terms_label", "cart_page_cart_terms_link_label", "cart_page_cart_terms_link_url", "bubble_bg", "bubble_text", "wishlist_bubble_custom", "wishlist_bubble_bg", "wishlist_bubble_color", "show_message_when_remove", "action_when_click_added_wishlist", "search_type", "store_email", "storelib_show_badge", "twitter", "social_x", "scroll_animation", "page_transition_style", "page_transition_duration", "perf_images", "perf_nav", "preload_image", "enable_browser_tab_notifications", "show_currency_code", "enable_cookies", "cookie_style", "cookie_only_where_required", "cookie_show_in_builder"]
    const missing = kept.filter((i) => !byId.has(i))
    check("every older setting is still there, read as before", missing.length === 0, missing)
    /* Changed on purpose (r70 merge): the product cards lane adds 10 card settings. */
    /* Changed on purpose (r72): the owner's export adds 60 settings (tests/global-r72.test.ts lists them). */
    check(`${ids.length} settings (501 before, 537 in r70, 597 with the owner's r72 export)`, ids.length === 597, ids.length)
    check("the favicon is in General, with its size", groupOf("favicon") === "General" && /32 x 32/.test(byId.get("favicon")?.info ?? ""))
    check("Product cards stays where s5 fills it (point 10)", groupOf("product_style") === "Product cards")
    check("page transitions are under Animations", groupOf("page_transition_style") === "Animations" && groupOf("page_transition_duration") === "Animations")
    /* Changed on purpose (r74): the cookie banner and the shared terms box in Cookies & consent; each older terms box beside the part it shows on, as the export has them. */
    check("the cookie banner and the shared terms box under Cookies & consent", ["enable_cookies", "terms_enable", "terms_on_product", "terms_on_register"].every((i) => groupOf(i) === "Cookies & consent") && groupOf("enable_cart_terms") === "Cart Drawer" && groupOf("cart_terms_label") === "Cart Drawer" && groupOf("cart_page_enable_cart_terms") === "Shopping Cart" && groupOf("qv_show_terms") === "Quick view")
    /* Changed on purpose (r74): custom CSS in Integrations and Performance its own group, as the export has them. */
    check("custom CSS in Integrations, Performance its own group", groupOf("custom_css") === "Integrations" && groupOf("perf_nav") === "Performance")
  }

  console.log("\nMerged duplicates: kept, read, shown only while they hold a value\n")
  {
    const shown = (id: string, saved: Record<string, unknown>) => {
      const g = groups.find((x) => (x.settings ?? []).some((s) => s.id === id))!
      return visibleFields(g.settings!.filter((s) => s.id) as { id: string; default?: unknown; visible_if?: string }[], saved).some((f) => f.id === id)
    }
    /* Changed on purpose (r71): the owner wants logos only in the Header; the old ids are hidden even while they hold a value, and still read by the header (tests/header-r71.test.ts). */
    check("a global logo never shows (Header > Logo sets it now)", !shown("logo", {}) && !shown("logo", { logo: "shopify://shop_images/l.png" }) && !shown("desktop_logo_width", {}) && !shown("desktop_logo_width", { logo: "shopify://shop_images/l.png" }))
    check("Radius override hides at -1 (Corner radius is the one)", !shown("storelib_input_radius", {}) && shown("storelib_input_radius", { storelib_input_radius: 6 }))
    check("the earlier X field hides unless it has a link", !shown("social_x", {}) && shown("social_x", { social_x: "https://x.com/a" }) && byId.get("twitter")?.label === "X (Twitter)")
    check("the cart page's own terms text hides while it is the default", !shown("cart_page_cart_terms_label", {}) && shown("cart_page_cart_terms_label", { cart_page_cart_terms_label: "Tick to agree to LINK" }))
    check("older bubble colours hide unless set (Colour schemes > Count bubbles)", !shown("bubble_bg", {}) && !shown("bubble_bg", { bubble_bg: "rgba(0,0,0,0)" }) && shown("bubble_bg", { bubble_bg: "#ff0000" }) && !shown("cart_bubble_bg", {}))
    check("the cookie banner's earlier Look hides at its default", !shown("cookie_style", {}) && shown("cookie_style", { cookie_style: "dark" }))
    check("every visible_if is a condition the panel can read", all.filter((s) => s.visible_if).every((s) => { try { conditionHolds(s.visible_if!, { section: { settings: valuesForConditions(all as never, {}) }, block: { settings: {} } }); return true } catch { return false } }))
    check("Space between sections is the new pair; the older pair says what it does", byId.get("section_gap_desktop")?.default === 0 && byId.get("section_gap_mobile")?.default === 0 && /footer/i.test(byId.get("spacing_desktop")?.label ?? ""))
  }

  console.log("\nColour schemes: the new colours, empty until picked\n")
  {
    const def = byId.get("color_schemes")!.definition ?? []
    const roles = ["link_color", "input_background", "input_text", "input_border", "cart_count_background", "cart_count_text", "wishlist_count_background", "wishlist_count_text", "notification_background", "notification_text", "success_color", "warning_color", "error_color", "sale_badge_background", "sale_badge_text", "sale_price_color"]
    const found = roles.map((r) => def.find((d) => d.id === r))
    check("sixteen new colours in each scheme", found.every(Boolean), roles.filter((_r, i) => !found[i]))
    check("each one starts empty (follows what the theme drew before)", found.every((d) => d?.default === "rgba(0,0,0,0)"))
    check("the older colours keep their place", ["background", "text_color", "heading_color", "primary_color", "border_color", "badge_background", "btn_primary_background", "btn_secondary_border"].every((id) => def.some((d) => d.id === id)))
    const css = code(M + "snippets/global-settings-styles.liquid")
    check("each colour is written as the variable its part reads", ["--color-link:", "--input-bg:", "--input-color:", "--input-border-color:", "--count-bubble-bg:", "--count-bubble-color:", "--count-bubble-wishlist-bg:", "--count-bubble-wishlist-color:", "--notification-bg:", "--notification-text:", "--bages-sale-bg-color:", "--bages-sale-color:"].every((v) => css.includes(`'${v}'`)) && /'--status-' \| append: status/.test(css) && /\.price--special\{color:/.test(css))
    const theme = code(M + "assets/theme.css")
    check("messages read the status colours, the same greens, reds and ambers otherwise", /--color-success: var\(--status-success, #137f24\)/.test(theme) && /--color-error: var\(--status-error, #d0473e\)/.test(theme) && /color: var\(--status-warning, #907341\)/.test(theme))
    check("the toast reads the notification colours", /own\('--notification-bg'\) \|\| pick\('--color-heading'\)/.test(code(M + "assets/materia-forms.js")))
    check("written last in the head's style, after the older store-wide colours", /\}\{% render 'global-settings-styles' %\}\n    \{% endstyle %\}/.test(materiaLayout()))
  }

  console.log("\nAnimations: fade from a side, the editor, reduced motion\n")
  {
    const css = code(M + "assets/animation.css")
    const js = code(M + "assets/animation.js")
    const opts = (byId.get("scroll_animation")?.options ?? []).map((o) => o.value)
    check("Fade in, Fade up, Fade left, Fade right and None are all offered", ["none", "fade_in", "fade_up", "fade_left", "fade_right"].every((v) => opts.includes(v)))
    check("a section's parts come 12px from that side; a card rises as every card does", /\.scroll-trigger\.fade_left \{[^}]*--reveal-dir: 1; --reveal-part: revealPartSide;/.test(css) && /\.scroll-trigger\.fade_right \{[^}]*--reveal-dir: -1; --reveal-part: revealPartSide;/.test(css) && /@keyframes revealPartSide \{\s*from \{ opacity: var\(--reveal-from-opacity, 0\.2\); transform: translate3d\(calc\(-12px \* var\(--reveal-dir, 1\)\), 0, 0\); \}/.test(css))
    check("both armed like every other type (the lists of types)", (css.match(/\.slide_side, \.fade_left, \.fade_right,/g) ?? []).length === 2)
    check("the editor without animations: one class, read by animation.js as reduced motion", /\{% if request\.design_mode and settings\.animations_in_editor == false %\} mt-motion-off\{% endif %\}/.test(materiaLayout()) && /classList\.contains\('mt-motion-off'\)/.test(js))
    check("reduced motion still shows everything at once", /@media \(prefers-reduced-motion: reduce\) \{\s*\.scroll-trigger, \.scroll-trigger\.scroll-trigger--offscreen,/.test(css))
    const loader = code(M + "snippets/page-loader.liquid")
    check("the loading indicator: never on arrival, never in the editor, only after 350ms of waiting", /settings\.page_loader_enable and request\.design_mode != true/.test(materiaLayout()) && /hidden aria-hidden="true"/.test(loader) && /}, 350\);/.test(loader) && /addEventListener\('pageshow', off\)/.test(loader))
    check("the indicator's size, colour and logo come from the settings; reduced motion stops the spin", /--pl-size: \{\{ pl_size \}\}px; --pl-color: \{\{ pl_color \}\};/.test(loader) && /settings\.loading_logo != blank/.test(loader) && /prefers-reduced-motion: reduce\) \{ \.mt-page-loader__ring, \.mt-page-loader__logo \{ animation: none; \}/.test(loader))
  }

  console.log("\nCustomer Privacy API on storelib_consent\n")
  {
    const html = shopifyBootstrap({ shopName: "x", currency: "USD", designMode: false })
    const run = (zone: string) => {
      let cookie = ""
      const events: string[] = []
      const document = { get cookie() { return cookie }, set cookie(v: string) { cookie = v.split(";")[0] }, addEventListener() {}, dispatchEvent(e: { type: string }) { events.push(e.type) }, createElement: () => ({ setAttribute() {} }), head: { appendChild() {} }, documentElement: {} }
      const window: Record<string, unknown> = { document, location: { protocol: "https:", pathname: "/" }, addEventListener() {}, matchMedia: () => ({ matches: false }) }
      const RealIntl = Intl
      const FakeIntl = { ...RealIntl, DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: zone }) }) }
      const ctx = vm.createContext({ window, document, location: window.location, navigator: {}, setTimeout: (f: () => void) => f(), CustomEvent: class { constructor(public type: string) {} }, Intl: FakeIntl, addEventListener() {}, HTMLScriptElement: { supports: () => false }, sessionStorage: { getItem: () => null, setItem() {} }, localStorage: { getItem: () => null, setItem() {} } })
      try { vm.runInContext(html.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, ""), ctx) } catch { /* later shims want a real page */ }
      return { api: (window.Shopify as { customerPrivacy: Record<string, (...a: unknown[]) => unknown>; loadFeatures: (f: unknown, cb: (e: unknown) => void) => void }), cookie: () => cookie, events }
    }
    const paris = run("Europe/Paris")
    const cp = paris.api.customerPrivacy
    check("Shopify.customerPrivacy is there", !!cp && typeof cp.setTrackingConsent === "function")
    let loaded: unknown = "never"
    paris.api.loadFeatures([{ name: "consent-tracking-api", version: "0.1" }], (e) => { loaded = e })
    check("loadFeatures('consent-tracking-api') succeeds; any other feature still says no", loaded === null && (() => { let other: unknown; paris.api.loadFeatures([{ name: "shopify-pay" }], (e) => { other = e }); return /not available/.test(String(other)) })())
    check("no answer yet: asked in Paris, every category empty", cp.shouldShowBanner() === true && JSON.stringify(cp.currentVisitorConsent()) === JSON.stringify({ analytics: "", marketing: "", preferences: "", sale_of_data: "" }))
    let called = false
    cp.setTrackingConsent({ analytics: true, marketing: false, preferences: true, sale_of_data: false }, () => { called = true })
    const value = decodeURIComponent(paris.cookie().replace(/^storelib_consent=/, ""))
    const parsed = parseConsent(value, Date.now())
    check("the answer is Storelib's own record, as lib/consent reads it", !!parsed && parsed.analytics && !parsed.marketing && parsed.preferences, value)
    check("the callback runs and visitorConsentCollected is sent", called && paris.events.includes("visitorConsentCollected"))
    check("then: analytics yes, marketing no, no banner", cp.analyticsProcessingAllowed() === true && cp.marketingAllowed() === false && cp.shouldShowBanner() === false && (cp.currentVisitorConsent() as { analytics: string }).analytics === "yes")
    check("New York with no answer: not asked (Only where the law requires it)", run("America/New_York").api.customerPrivacy.shouldShowBanner() === false)
    check("a browser that does not say where it is: asked", zoneNeedsBanner("") && zoneNeedsBanner("UTC") && zoneNeedsBanner("Europe/Berlin") && zoneNeedsBanner("Atlantic/Reykjavik") && !zoneNeedsBanner("Asia/Tokyo"))
    check("not in the builder", !/customerPrivacy/.test(shopifyBootstrap({ shopName: "x", currency: "USD", designMode: true }).replace(/S\.customerPrivacy\)/g, "")) || /if\(!EDITING\)\(function\(\)\{var N="storelib_consent"/.test(html))
    check("Materia's banner hands its answer to that API", /api\?\.setTrackingConsent\?\.\(\{ analytics: prefs\.analytics/.test(code(M + "assets/cookie-consent.js")))
  }

  console.log("\nDrawn by the engine: defaults write nothing, each setting writes its part\n")
  {
    const imp = await importTemplate("materia/clothing")
    const saved = (imp.theme.settings as { shopify: Record<string, unknown> }).shopify
    const draw = async (change: Record<string, unknown>, path = "/", design = false) => {
      ;(imp.theme.settings as { shopify: Record<string, unknown> }).shopify = { ...saved, ...change }
      const built = auditSite(imp, "clothing", false)
      ;(imp.theme.settings as { shopify: Record<string, unknown> }).shopify = saved
      if (design) built.site.designMode = true
      const first = String(built.site.products[0]?.settings.slug ?? "")
      const out = await answer(built.site, { method: "GET", path: path.replace("{product}", first), query: new URLSearchParams(), body: null, cart: path === "/cart" ? auditCart(built) as never : [] })
      return String(out.body)
    }
    const plain = await draw({})
    check("at the defaults: no section gap, no custom CSS, no loader, no editor class, no wishlist switch", !/--section-gap/.test(plain) && !/data-custom-css/.test(plain) && !/data-page-loader/.test(plain) && !/mt-motion-off/.test(plain) && !/data-wishlist="off"/.test(plain))
    const gap = await draw({ section_gap_desktop: 40, section_gap_mobile: 20 })
    check("Space between sections: the variable and the rule, and the marker for sections with no room", /--section-gap: 20px;/.test(gap) && /--section-gap: 40px;/.test(gap) && /#MainContent > \.shopify-section \+ \.shopify-section:not\(\[data-no-gap\]\)/.test(gap) && /setAttribute\('data-no-gap',''\)/.test(gap))
    const css = await draw({ custom_css: "a{color:red}</style><script>alert(1)</script>" })
    check("custom CSS is written, and cannot close its style element", /<style data-custom-css>a\{color:red\}<\\\/style><script>alert\(1\)<\\\/script><\/style>/.test(css))
    const nav = await draw({ typo_nav_custom: true, typo_nav_size: 18, typo_nav_weight: "600" })
    check("Navigation text", /font-size: 18px;\s*font-weight: 600;/.test(nav))
    const titles = await draw({ typo_card_title_custom: true, typo_card_title_letter_spacing: 5 })
    check("Product titles", /--product-title-letter-spacing: 0\.5px;/.test(titles) && /body \.product-item__name, body \.product-detail__title \{/.test(titles))
    const phones = await draw({ heading_scale_mobile: 80 })
    check("Headings on phones", /@media \(max-width: 767\.98px\) \{ :root \{ --heading-font-scale: 0\.\d+; \} \}/.test(phones))
    const schemes = saved.color_schemes as Record<string, { settings: Record<string, unknown> }>
    const firstScheme = Object.keys(schemes)[0]
    const linked = await draw({ color_schemes: { ...schemes, [firstScheme]: { ...schemes[firstScheme], settings: { ...schemes[firstScheme].settings, link_color: "#123456", success_color: "#008800" } } } })
    check("a scheme colour is written on its scheme (the first is the page's)", new RegExp(`:root,\\.color-${firstScheme}\\{--color-link:#123456;--status-success:#008800;`).test(linked))
    const editor = await draw({ animations_in_editor: false }, "/", true)
    const live = await draw({ animations_in_editor: false })
    check("Play animations while editing, off: the editor only", /mt-motion-off/.test(editor) && !/class="[^"]*mt-motion-off/.test(live))
    const product = await draw({ terms_on_product: true }, "/products/{product}")
    check("terms on the product page: the box names the Buy it now it holds back", /data-terms-box aria-controls="product-terms-[^"]+-buy"/.test(product) && /id="product-terms-[^"]+-buy" data-requires-terms="product" aria-disabled="true"/.test(product))
    const register = await draw({ terms_on_register: true }, "/account/register")
    /* Storelib draws the registration page itself (the email and its code): the box is drawn there, with the theme's words. */
    check("terms on the registration page: a required box with no name, the theme's words", /<input id="sl-acc-terms" type="checkbox" required aria-required="true"[^>]*><span>I agree with the /.test(register) && !/sl-acc-terms/.test(await draw({ terms_on_register: true }, "/account/login")) && !/sl-acc-terms/.test(await draw({}, "/account/register")))
    const cartPage = await draw({ cart_page_enable_cart_terms: true, cart_terms_label: "Yes to LINK" }, "/cart")
    check("the cart page uses the shared text while its own is the default", /Yes to <a href/.test(cartPage) || /Yes to terms &amp; conditions|Yes to terms & conditions/.test(cartPage))
    const off = await draw({ wishlist_provider: "none" })
    check("Wishlist off: the switch on <html> and the rule that hides every heart", /data-wishlist="off"/.test(off) && /html\[data-wishlist="off"\] :(?:is|where)\(button-wishlist/.test(off) /* Changed on purpose (round 76): selector-buckets.ts may write the :is() list out one selector each. */)
    const loader = await draw({ page_loader_enable: true })
    check("the loading indicator is on the page, hidden", /<div class="mt-page-loader" data-page-loader hidden aria-hidden="true"/.test(loader) && !/data-page-loader/.test(await draw({ page_loader_enable: true }, "/", true)))
  }

  console.log("\nCopy and build\n")
  {
    const mine = ["section_gap_desktop", "section_gap_mobile", "heading_scale_mobile", "body_letter_spacing", "typo_nav_custom", "typo_card_title_custom", "animations_in_editor", "page_loader_enable", "loading_logo", "loading_size", "loading_color", "mobile_nav_hide_on_scroll", "mobile_nav_hide_on_product", "terms_on_product", "terms_on_register", "google_maps_api_key", "wishlist_provider", "custom_css"].map((i) => byId.get(i)!)
    const words = [...mine.flatMap((s) => [s.label ?? "", s.info ?? ""]), ...(groups.find((g) => g.name === "Integrations")?.settings ?? []).map((s) => s.content ?? ""), ...(groups.find((g) => g.name === "Mobile navigation")?.settings ?? []).map((s) => s.content ?? "")].join(" ")
    check("every new setting exists", mine.every(Boolean))
    check("no AI words, no em dashes", !/\b(unlock|elevate|seamless|powerful|effortless(ly)?|supercharge|transform(s|ative)?)\b/i.test(words) && !/—/.test(words))
    let fresh = true
    try { execFileSync("node", ["scripts/build-materia-base-css.mjs", "--check"], { stdio: "pipe" }) } catch { fresh = false }
    check("base.css and base-static.css are built from the sources", fresh)
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()
