/**
 * ===========================================================================
 *  ROUND 72: THE OWNER'S MATERIA EXPORT, CONTENT SECTIONS AND EVERY NEW FILE
 * ===========================================================================
 *   npx tsx tests/content-r72.test.ts
 *
 * The owner updated Materia on his own Shopify store and exported it. Here:
 *
 *   1. The content sections that conflicted keep every Storelib fix and take
 *      the owner's changes: FAQ 1, 2 and 3 (round 69's reveal that never
 *      leaves a white band), the footer (policies, Powered by Storelib, the
 *      payment icons, the theme's logo; the owner's [year] and [store]),
 *      Google map (round 70's address and key; the owner's map styles, card
 *      and picture), Hero Image 1 and Hero split media (poster images, round
 *      71's rating words, round 30's stacked padding in the new stylesheet),
 *      Page heading (round 61's white words on a picture), the marquee (full
 *      from the first frame) and the phone tab bar (hide on scroll).
 *   2. The blog: every template's Post and Blog pages stay as they are
 *      (main-article, main-blog, with their blocks); the owner's new blog
 *      design is two sections of its own, main-article-journal and
 *      main-blog-journal, which the base theme's article and blog templates
 *      place, with no blog or post of his old store named.
 *   3. Every section the export added draws with no Liquid error, live and in
 *      the builder's canvas, is offered on every template (none is one
 *      template's own), and is in the AI's catalogue under its own words.
 *   4. The new pages: a size guide and a store locator reach the clothing
 *      templates only, the shipping and returns page none yet (each clothing
 *      template has its own shipping page), and none shows the theme
 *      vendor's address; an Email item left empty shows the store's own.
 *   5. Shopify-only plumbing left out: the licence gate that asks
 *      app.materiathemes.com about the store's .myshopify.com domain.
 *   6. Words readable on the new sections' defaults (round 71's 3:1): the
 *      WhatsApp button, the Flash sale bar, the review sections, the
 *      promotion tiles and the blog's banner and promo on a placeholder.
 *
 * Browser half and the measurements: scripts/check-content-r72.ts (every
 * new section and preset drawn live and in the canvas on four templates,
 * the alternate templates through ?view=, the footer pages, the blog with
 * posts) and scripts/check-section-defaults-r71.ts with ONLY set to the new
 * sections (contrast, blank and hollow cards in the library and canvas).
 */
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { importTemplate } from "../scripts/theme-templates/site"
import { drawPage, themeOfInstall, type StoredSection } from "@/lib/storelib-theme/compat/page"
import { assetAddresses } from "@/lib/storelib-theme/compat/install"
import type { CompatPage, CompatTheme } from "@/lib/storelib-theme/compat/theme"
import { sectionOwners, sectionOffered, CLOTHING_TEMPLATES } from "@/lib/storelib-theme/compat/template-sections"
import { BASE_PAGES_FOR, baseFileFor, composeTemplateFiles } from "@/lib/themes/template-packages"
import { MATERIA_CATALOGUE } from "@/lib/storelib-ai/materia/catalogue.generated"
import { CODE_TEMPLATES } from "@/lib/themes/marketplace-shared"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`)
  }
}

const BASE = join(process.cwd(), "theme-packages/materia/base")
const read = (rel: string) => readFileSync(join(BASE, rel), "utf8")
const schemaOf = (rel: string) => {
  const t = read(rel)
  return JSON.parse(t.slice(t.indexOf("{% schema %}") + 12, t.indexOf("{% endschema %}"))) as {
    name?: string
    settings?: { id?: string; default?: unknown; visible_if?: string; info?: string }[]
    blocks?: { type: string; name?: string; settings?: { id?: string; default?: unknown }[] }[]
    presets?: { name?: string; category?: string }[]
  }
}
const settingOf = (rel: string, id: string) => (schemaOf(rel).settings ?? []).find((s) => s.id === id)
const blockSettingOf = (rel: string, block: string, id: string) => (schemaOf(rel).blocks ?? []).find((b) => b.type === block)?.settings?.find((s) => s.id === id)

/* The sections the export added, and the two Journal blog sections made from its blog. */
const NEW_SECTIONS = readFileSync(join(process.cwd(), "scripts/content-r72-sections.txt"), "utf8")
  .split("\n")
  .map((s) => s.trim())
  .filter(Boolean)
  .filter((s) => !["faq", "Faq1", "faq5", "footer", "google-map", "hero-image1", "hero-split-media", "main-article", "main-blog", "page-heading", "marquee-bar", "mobile-navigation-bar"].includes(s))

function pageOf(designMode: boolean): CompatPage {
  return {
    template: "index",
    path: "/",
    designMode,
    themeDesignMode: designMode,
    host: "",
    products: [],
    collections: [],
    menus: {},
    shop: { name: "Fern & Field", currency: "USD", moneyFormat: "${{amount}}", email: "hello@fernfield.shop" },
    product: null,
    collection: null,
    search: null,
    pageObject: null,
    groups: { header: [], footer: [] },
  } as unknown as CompatPage
}

function themeFor(rows: Record<string, string>, settings: unknown): CompatTheme {
  const media = assetAddresses(rows)
  return themeOfInstall(rows, settings, { assetUrl: (name) => media[name] ?? `/a/${encodeURIComponent(name)}`, assetText: (name) => rows[`shopify/assets/${name}`] ?? null, imageUrl: (v) => v })
}

async function main() {
  console.log("\n1. The content sections keep Storelib's fixes and take the owner's\n")
  for (const [file, p] of [["sections/faq.liquid", "faq6"], ["sections/Faq1.liquid", "faq1"], ["sections/faq5.liquid", "faq5"]] as const) {
    const t = read(file)
    check(`${file}: round 69's reveal moves what is inside, armed below the first screen, never in the builder`, t.includes(`.${p}[data-faq-armed] > .${p}__inner {`) && t.includes("request.design_mode != true") && !new RegExp(`#shopify-section-\\{\\{ sid \\}\\} \\.${p} \\{\\s*opacity: 0`).test(t))
    check(`${file}: the owner's entrance animation setting and its marker`, !!settingOf(file, "section_animation") && t.includes("data-section-anim="))
  }
  {
    const t = read("sections/faq.liquid")
    /* Changed on purpose (r75): the owner's export makes the header and the questions one centred column (margin: 0 auto, no --faq6-mi), which is what our line after the reset was for, so ours is gone. */
    check("FAQ 3: the questions are centred under the header, the margin reset no longer cancelling it", /\.faq6__list \{[^}]*margin: 0 auto;[^}]*\}/.test(t) && !t.includes("--faq6-mi"))
    check("FAQ 3: the owner's Popular picks preset", (schemaOf("sections/faq.liquid").presets ?? []).some((x) => x.category === "01 · Popular picks"))
  }
  {
    const f = "sections/footer.liquid"
    const t = read(f)
    check("Footer: the store's policies and Powered by Storelib on the copyright line", t.includes("data-ft-policies") && t.includes("data-ft-powered") && t.includes("powered_by_link"))
    check("Footer: payment icons without a Payment badges block, unless switched off", t.includes("pb_has_block == false and section_st.show_payment_icons != false") && settingOf(f, "show_payment_icons")?.default === true && settingOf(f, "show_policy_links")?.default === true)
    check("Footer: the logo from Theme settings (no Shopify admin brand)", t.includes("assign footer_logo = theme_st.logo | default: shop.brand.logo") && !/Shopify admin/.test(t))
    check("Footer: the owner's [year] and [store] in the copyright", t.includes("replace: '[year]', ft_year | replace: '[store]', shop.name") && settingOf(f, "copyright_text")?.default === "© [year] [store]. All rights reserved.")
    check("Footer: never revealed as a block (round 68)", t.includes("Round 68: the footer is never revealed") && !t.includes("fb_section_anim"))
    check("Footer: the owner's settings order (General after the bottom bar)", (schemaOf(f).settings ?? []).findIndex((s) => s.id === "color_scheme") > (schemaOf(f).settings ?? []).findIndex((s) => s.id === "copyright_text"))
    const css = read("assets/footer-section.css")
    check("footer-section.css: Powered by, the policies and the two-row bottom band kept", css.includes(".footer__bottom .footer__powered") && css.includes(".footer__bottom .footer__policies") && css.includes("Round 26: the bottom band in two rows") && css.includes("width:38px"))
  }
  {
    const f = "sections/google-map.liquid"
    const t = read(f)
    check("Google map: the owner's address, zoom, map style, own key, picture and card", ["address", "zoom", "map_style", "api_key", "fallback_image", "show_card"].every((id) => !!settingOf(f, id)))
    check("Google map: round 70's address still read when Address is empty, and shown only while it holds one", t.includes("assign gm_address = section_st.address | default: section_st.map_address | strip") && settingOf(f, "map_address")?.visible_if === "{{ section.settings.map_address != blank }}")
    check("Google map: the key from the section, else Theme settings > Integrations", t.includes("section_st.api_key | default: settings.google_maps_api_key"))
  }
  {
    const f = "sections/hero-image1.liquid"
    const t = read(f)
    check("Hero Image 1: the video's poster image (round 23) kept, setting and markup", !!settingOf(f, "video_poster") && t.includes('poster="{{ c.video_poster | image_url: width: 1920 }}"'))
    check("Hero Image 1: the rating block arrives with words and five stars (round 71)", blockSettingOf(f, "simple_rating", "text")?.default === "Rated 5 stars by our customers" && blockSettingOf(f, "simple_rating", "filled_stars")?.default === 5)
    check("hero-image-one.js: the photo is the poster only when there is a video (round 65)", read("assets/hero-image-one.js").includes("const posterPic=url(s.video_poster,true)||(videoURL?photo:'');"))
  }
  {
    const f = "sections/hero-split-media.liquid"
    const css = read("assets/section-hero-split-media.css")
    check("Hero split media: the owner's stylesheet in place of the inline styles", read(f).includes("'section-hero-split-media.css' | asset_url") && (schemaOf(f) as { class?: string }).class?.includes("sx-hero-split-media") === true)
    check("Hero split media: stacked, the text keeps 24px from the picture (round 30), in the stylesheet", css.includes(".hsm:not([data-empty-text]) .hsm__content{padding-bottom:max(24px,"))
    check("Hero split media: the poster image setting kept", !!settingOf(f, "video_poster"))
  }
  {
    const t = read("sections/page-heading.liquid")
    check("Page heading: white words on a picture only while a picture is there (round 61), beside the owner's stylesheet", t.includes(".sec__page-heading.ph-on-image--light { --color-heading: #ffffff;") && t.includes("'section-page-heading.css' | asset_url"))
  }
  {
    const t = read("sections/marquee-bar.liquid")
    check("Marquee: the owner's Add section preview, and the bar full from the first frame on the page itself", t.includes("request.visual_preview_mode") && t.indexOf("Round 26: the bar is full from the first frame") < t.lastIndexOf("{%- endif -%}"))
  }
  {
    const t = read("sections/mobile-navigation-bar.liquid")
    check("Phone tab bar: the owner's bar style and round 70's hide on scroll, both on the bar", t.includes(`data-mnb-style="{{ sec_st.bar_style | default: 'classic' }}"`) && t.includes("{% if settings.mobile_nav_hide_on_scroll %} data-hide-on-scroll{% endif %}"))
  }

  console.log("\n2. The blog: every template as it was, the owner's design beside it\n")
  {
    const art = schemaOf("sections/main-article.liquid")
    const blog = schemaOf("sections/main-blog.liquid")
    check("Blog post keeps its blocks (breadcrumb, related posts, comment form) and post styles", ["breadcrumb", "tags_share", "related", "comments"].every((b) => art.blocks?.some((x) => x.type === b)) && !!settingOf("sections/main-article.liquid", "article_style"))
    check("Blog posts page keeps its blocks and card styles", ["categories", "topics", "recent", "banner", "promo"].every((b) => blog.blocks?.some((x) => x.type === b)) && !!settingOf("sections/main-blog.liquid", "card_style"))
    const jart = schemaOf("sections/main-article-journal.liquid")
    const jblog = schemaOf("sections/main-blog-journal.liquid")
    check("the owner's post design is its own section, named", jart.name === "Blog post: Journal" && !!(jart.settings ?? []).find((s) => s.id === "hero_ratio"))
    check("the owner's blog design is its own section, named, with its sidebar blocks", jblog.name === "Blog posts page: Journal" && ["categories", "popular_posts", "tags", "promo", "text"].every((b) => jblog.blocks?.some((x) => x.type === b)))
    const a = JSON.parse(read("templates/article.json")) as { sections: Record<string, { type: string; settings?: Record<string, unknown> }> }
    const b = JSON.parse(read("templates/blog.json")) as { sections: Record<string, { type: string }> }
    check("the base theme's Post page is the owner's: Journal post, related posts, comments", a.sections.main.type === "main-article-journal" && Object.values(a.sections).some((s) => s.type === "related-articles") && Object.values(a.sections).some((s) => s.type === "article-comments"))
    check("the base theme's Blog page is the owner's: banner and Journal list", b.sections.main.type === "main-blog-journal" && Object.values(b.sections).some((s) => s.type === "main-blog-banner"))
    check("no blog, post or words of the owner's old store", !/loudlib|DAW comparisons|tech space/i.test(read("templates/article.json") + read("templates/blog.json")))
    const templates = CODE_TEMPLATES.map((t) => t.template).filter((t) => existsSync(join(process.cwd(), "theme-packages/materia/templates", t, "templates/article.json")))
    const own = templates.filter((t) => /"type":\s*"main-article"/.test(readFileSync(join(process.cwd(), "theme-packages/materia/templates", t, "templates/article.json"), "utf8")))
    check(`every template's own Post page is unchanged: ${own.length} of ${templates.length} place main-article`, own.length === templates.length && templates.length >= 37, templates.filter((t) => !own.includes(t)))
  }

  console.log("\n3. Every new section: drawn, offered everywhere, in the AI's catalogue\n")
  const t = await importTemplate("materia/rail")
  const theme = themeFor(t.files, t.theme.settings)
  {
    const missing = NEW_SECTIONS.filter((s) => !existsSync(join(BASE, "sections", `${s}.liquid`)))
    check(`the ${NEW_SECTIONS.length} sections are files of the theme`, NEW_SECTIONS.length >= 39 && missing.length === 0, missing)
    const errors: string[] = []
    let draws = 0
    for (const own of NEW_SECTIONS) {
      const type = theme.typeOf(own)
      const schema = theme.schemaOf("sections", type) as { presets?: { settings?: Record<string, unknown>; blocks?: { type: string; settings?: Record<string, unknown> }[] }[] } | null
      if (!schema) {
        errors.push(`${own}: not in the install`)
        continue
      }
      const presets = schema.presets?.length ? schema.presets : [{}]
      presets.forEach((p, i) => {
        const blocks = (p.blocks ?? []).map((b, j) => ({ id: `b${j}`, type: b.type, settings: b.settings ?? {} }))
        const section = { id: `s-${own}-${i}`, type, settings: p.settings ?? {}, blocks } as unknown as StoredSection
        for (const design of [false, true]) {
          draws++
          try {
            const out = drawPage(theme, pageOf(design), [section], { scripts: true })
            const said = [...Object.values(out.errors).flat(), ...(out.html.match(/Liquid (?:syntax )?error[^<]{0,120}/g) ?? [])]
            if (said.length) errors.push(`${own}#${i}${design ? " canvas" : ""}: ${said[0]}`)
          } catch (e) {
            errors.push(`${own}#${i}: ${(e as Error).message}`)
          }
        }
      })
    }
    check(`every preset of every new section draws with no Liquid error, live and in the canvas (${draws} draws)`, errors.length === 0 && draws > 90, errors.slice(0, 6))
    const owned = NEW_SECTIONS.filter((s) => sectionOwners(s) !== null)
    check("none is one template's own: Add section and the AI offer each on every template", owned.length === 0 && NEW_SECTIONS.every((s) => sectionOffered(s, { template: "coach" })), owned)
    const names = new Map(MATERIA_CATALOGUE.sections.map((s) => [s.type, s.name]))
    const absent = NEW_SECTIONS.filter((s) => !names.has(s))
    check("each is in the AI's catalogue", absent.length === 0, absent)
    check("named in the catalogue with the theme's own words, not its t: keys or file names", names.get("age-verifier") === "Age verification" && names.get("hero-image1") === "Hero Image 1" && names.get("faq") === "FAQ 3" && ![...names.values()].some((n) => n.startsWith("t:")), [names.get("age-verifier"), names.get("hero-image1")])
    const libraryNames = NEW_SECTIONS.map((s) => {
      const file = t.files[`sections/${theme.typeOf(s)}.storelib`] ?? ""
      const m = file.match(/<schema>([\s\S]*)<\/schema>/)
      const j = m ? (JSON.parse(m[1]) as { name?: string; presets?: { name?: string }[] }) : null
      return { s, name: j?.name ?? "", presets: (j?.presets ?? []).map((p) => p.name ?? "") }
    })
    const keyed = libraryNames.filter((x) => !x.name || x.name.startsWith("t:") || x.presets.some((p) => p.startsWith("t:")))
    check("Add section names each card in words (the import reads the theme's locale)", keyed.length === 0, keyed.slice(0, 4))
  }

  console.log("\n4. The new pages\n")
  {
    check("a size guide and a store locator for the clothing templates only; shipping and returns for none yet", BASE_PAGES_FOR["templates/page.size-guide.json"] === CLOTHING_TEMPLATES && BASE_PAGES_FOR["templates/page.stores.json"] === CLOTHING_TEMPLATES && BASE_PAGES_FOR["templates/page.shipping-returns.json"].length === 0)
    check("  a template's own file always counts; a file not in the table is every template's", baseFileFor("templates/page.size-guide.json", "materia/rail") && !baseFileFor("templates/page.size-guide.json", "materia/ebooks") && baseFileFor("templates/page.about.json", "materia/ebooks"))
    const ebooks = composeTemplateFiles("materia/ebooks")
    const rail = composeTemplateFiles("materia/rail")
    check("Cookbook gets no size guide, no store locator, no second shipping page", !ebooks.has("templates/page.size-guide.json") && !ebooks.has("templates/page.stores.json") && !ebooks.has("templates/page.shipping-returns.json"))
    check("Kurb Club Redline gets the size guide and the store locator", rail.has("templates/page.size-guide.json") && rail.has("templates/page.stores.json") && !rail.has("templates/page.shipping-returns.json"))
    const keys = t.theme.pages.map((p) => p.page_key)
    check("as pages of a Redline website", keys.includes("size-guide") && keys.includes("stores") && keys.includes("shipping") && !keys.includes("shipping-returns"), keys)
    for (const key of ["size-guide", "stores"]) {
      const page = t.theme.pages.find((p) => p.page_key === key)!
      const out = drawPage(theme, { ...pageOf(false), template: "page", suffix: key, path: `/pages/${key}`, pageObject: { title: key, content: "", handle: key, url: `/pages/${key}` } } as unknown as CompatPage, page.sections as unknown as StoredSection[], { scripts: true })
      const errs = Object.values(out.errors).flat()
      check(`/pages/${key} draws with no error, and shows the store's email, not the theme vendor's`, errs.length === 0 && !out.html.includes("materiathemes.com") && (key !== "size-guide" || out.html.includes("hello@fernfield.shop")), errs.slice(0, 3))
    }
    const all = ["page.size-guide", "page.stores", "page.shipping-returns"].map((f) => read(`templates/${f}.json`)).join("")
    check("the export's About, Contact and FAQ pages are not the base theme's: every template has its own, and his were a supplement store's", !["page.about", "page.contact", "page.faqs"].some((f) => existsSync(join(BASE, `templates/${f}.json`))))
    check("no page of the base theme names the theme vendor's address", !all.includes("materiathemes.com"))
    const shared = ["404", "cart", "list-collections", "password"].map((f) => read(`templates/${f}.json`)).join("")
    check("the pages every template shares keep Storelib's words: no placeholder question, no made up countdown, no shop's own collections (the export brought all three back)", !/Question goes here|Answer goes here|countdown_date|Oops|"sweaters"|"handbags"/.test(shared) && read("templates/cart.json").includes("When will my order arrive?"))
    check("Contact bar: an Email item left empty is the store's own address, and off the live page while the store has none", read("sections/contact-bar.liquid").includes("assign cb_value = shop.email") && read("sections/contact-bar.liquid").includes("bs.kind == 'mail' and cb_value == blank and href == blank and request.design_mode != true"))
  }

  console.log("\n5. Shopify-only plumbing left out\n")
  {
    check("the licence gate is gone, its snippet and its script (tests/theme-templates.test.ts: no licence gate)", !existsSync(join(BASE, "assets/materia-guard.js")) && !existsSync(join(BASE, "snippets/materia-guard.liquid")))
    const layout = read("layout/theme.liquid")
    check("  and the layout does not ask for it", !layout.includes("materia-guard"))
    check("the base carries no home, product or collection page and no header or footer group of its own (each template has its own)", !["templates/index.json", "templates/product.json", "templates/collection.json", "sections/header-group.json", "sections/footer-group.json"].some((f) => existsSync(join(BASE, f))))
    check("the demo pictures from the owner's old store (his store's Files, AI images) are not fetched: demo-image and demo-srcset answer nothing", !read("snippets/demo-image.liquid").includes("cdn.shopify.com") && !read("snippets/demo-srcset.liquid").includes("cdn.shopify.com") && !read("sections/slideshow.liquid").includes("cdn.shopify.com"))
    check("the product page that shows every theme block keeps the product, not the old store's supplement pages", !/Prime1|L-Citrulline|Beta Alanine|caffeine/i.test(read("templates/product.blocks-test.json")) && read("templates/product.blocks-test.json").includes('"main-product-tb"'))
  }

  console.log("\n6. The new sections' defaults read at 3:1 or more\n")
  {
    const wa = read("assets/whatsapp-chat.css")
    check("WhatsApp: the Start chat button on WhatsApp's teal green (4.1:1 with white, the light green was 1.98:1)", wa.includes("--wac-start-bg: #128c7e;"))
    check("Flash sale: the coral deep enough for white words (3.4:1 at its lightest, was 2:1)", read("assets/section-countdown-bar.css").includes("--cdb-bg: linear-gradient(90deg, #cf5a40, #d96a52 50%, #cf5a40);"))
    const tm = read("assets/section-tm-reviews.css")
    check("Reviews: Verified in a deeper green, the quieter heading line at 58%, names over a deeper shade", tm.includes("color: color-mix(in srgb, var(--tm-star) 75%, #000)") && tm.includes("var(--color-heading, #111) 58%, transparent") && tm.includes("rgb(0 0 0 / .42) 55%"))
    check("Reviews: dates and roles at 76% of the text colour (62% read 2.9:1 on a grey-text theme)", tm.includes("--tm-muted: color-mix(in srgb, var(--color-text, #333) 76%, transparent);"))
    const ms = read("assets/materia-sections.css")
    check("Tabbed products and Collection hover list: the tabs and names not chosen stay readable (.75 and .6)", ms.includes("cursor: pointer; opacity: .75; position: relative;") && ms.includes("font-size: var(--hl-fs-d, 34px); opacity: .6;"))
    check("Promotion tiles and Collection feature: a placeholder gets a shade deep enough for white words", ms.includes(".ms-tile:not([data-tone='dark']):not(:has(> img))::after") && ms.includes(".ms-cf__banner:not(:has(> img)) { --cf-overlay: .5; }"))
    const blog = read("assets/section-mt-blog.css")
    check("Blog banner and promo: the same on a placeholder", blog.includes(".mtb-banner__media:not(:has(img))::after") && blog.includes(".mtb-promo__media:not(:has(img))::after"))
  }

  console.log(`\n${passed} passed, ${failed} failed\n`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
