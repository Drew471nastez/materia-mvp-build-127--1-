/**
 * Templates round 31 (FUNNEL): two new templates and the four sections made
 * for them.
 *
 *   HIGH TICKET VSL   vslhigh, shown as Offhours. The offer in the headline,
 *                     the video in a player with chapters, one call to action
 *                     repeated, who it is for and not for, the offer as a
 *                     statement of work, a refund, questions, and a bar that
 *                     stays at the bottom of a phone
 *   LINK IN BIO       linkbio, shown as Robin Vale. A portrait, where to
 *                     follow and a list of links, then films, a shop, a
 *                     letter, a members' group and brand partners
 *
 * Read from the files, no browser: what the templates are made of, that the
 * new sections can be edited whole, and the two things that went wrong while
 * they were built (a fixed bar inside a lazily laid out section, and a
 * product picker called "product" that the engine fills in by itself).
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"

import { CODE_TEMPLATES } from "../lib/themes/marketplace-shared"
import { SAMPLE_SHOPS } from "../scripts/theme-templates/shops"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}

const ROOT = process.cwd()
const BASE = join(ROOT, "theme-packages", "materia", "base")
const TEMPLATES = join(ROOT, "theme-packages", "materia", "templates")
const read = (p: string) => readFileSync(p, "utf8")
const json = (p: string) => JSON.parse(read(p).replace(/^(\s*\/\*[\s\S]*?\*\/)+/, ""))
type Section = { type: string; settings?: Record<string, unknown>; blocks?: Record<string, { type: string; settings?: Record<string, unknown> }>; block_order?: string[] }
type Page = { sections: Record<string, Section>; order: string[] }
const page = (t: string, f: string) => json(join(TEMPLATES, t, "templates", f)) as Page
const schemaOf = (name: string) => JSON.parse(/{% schema %}([\s\S]*?){% endschema %}/.exec(read(join(BASE, "sections", `${name}.liquid`)))![1])
const words = (node: unknown, out: string[] = []): string[] => {
  if (typeof node === "string") out.push(node)
  else if (Array.isArray(node)) node.forEach((v) => words(v, out))
  else if (node && typeof node === "object") Object.values(node).forEach((v) => words(v, out))
  return out
}
const everyWord = (t: string) => readdirSync(join(TEMPLATES, t, "templates")).flatMap((f) => words(page(t, f))).concat(words(json(join(TEMPLATES, t, "menus.json"))), words(json(join(TEMPLATES, t, "sections", "header-group.json"))), words(json(join(TEMPLATES, t, "sections", "footer-group.json"))))
/* "shopify://" names a picture and "#shopify-section-<name>" is the theme's own address for a place on the page; neither is copy. */
const BANNED = /\b(unlock|elevate|seamless|powerful|effortlessly|supercharge|transform)\w*\b|—|shopify(?!:\/\/|-section-)|lorem ipsum/i
const CLAIMS = /\b(\d+x|10k|six figures?|seven figures?|passive income|guaranteed (results|income|revenue)|\$\d[\d,]* (a|per) (month|day|week) (in|of) (income|revenue|profit))\b/i

function main() {
  console.log("\nLISTED")
  const vsl = CODE_TEMPLATES.find((t) => t.template === "vslhigh")
  const bio = CODE_TEMPLATES.find((t) => t.template === "linkbio")
  check("High ticket VSL is listed at high-ticket-vsl", vsl?.slug === "high-ticket-vsl" && vsl.name === "High ticket VSL")
  check("Link in bio is listed at link-in-bio, with the creators", bio?.slug === "link-in-bio" && bio.name === "Link in bio" && bio.category === "creators")
  check("each has a sample shop with products that have a second picture, and three posts", (["vslhigh", "linkbio"] as const).every((t) => SAMPLE_SHOPS[t].products.length >= 3 && SAMPLE_SHOPS[t].products.every((p) => p.images?.length && existsSync(join(ROOT, "scripts", "theme-templates", "products", t, p.image)) && existsSync(join(ROOT, "scripts", "theme-templates", "products", t, p.images![0]))) && SAMPLE_SHOPS[t].posts?.length === 3))
  check("each has its cover, its phone cover and its preview", ["vslhigh", "linkbio"].every((t) => existsSync(join(ROOT, "public", "themes", "materia", `${t}.webp`)) && existsSync(join(ROOT, "public", "themes", "materia", `${t}-phone.webp`))) && ["high-ticket-vsl", "link-in-bio"].every((s) => existsSync(join(ROOT, "public", "theme-previews", s, "index.html"))))

  console.log("\nTHE NEW SECTIONS CAN BE EDITED WHOLE")
  for (const name of ["vslhigh-player", "vslhigh-stack", "vslhigh-sticky", "linkbio-profile"]) {
    const s = schemaOf(name)
    const src = read(join(BASE, "sections", `${name}.liquid`))
    check(`${name}: a name, a colour scheme, a preset, and every setting labelled`, typeof s.name === "string" && s.settings.some((x: { type: string }) => x.type === "color_scheme") && s.presets?.length >= 1 && s.settings.every((x: { type: string; label?: string; content?: string }) => (x.type === "header" ? !!x.content : !!x.label)))
    check(`${name}: styled inside its own section, with the theme's colours and no fixed palette for text`, src.includes("#shopify-section-{{") && src.includes("var(--color-") && !/font-family:\s*['"]?(Inter|Arial|Helvetica)/.test(src))
    check(`${name}: nothing moves for a visitor who asked for less motion`, !/transition|animation/.test(src) || src.includes("prefers-reduced-motion"))
  }
  const player = schemaOf("vslhigh-player")
  check("the player takes a video file or a link, a cover, and chapters as blocks", ["video", "video_url", "poster"].every((id) => player.settings.some((x: { id?: string }) => x.id === id)) && player.blocks.some((b: { type: string }) => b.type === "chapter"))
  const stack = schemaOf("vslhigh-stack")
  check("the offer sheet takes its rows as blocks and a product for the button", stack.blocks.some((b: { type: string }) => b.type === "item") && stack.settings.some((x: { type: string }) => x.type === "product"))
  const sticky = read(join(BASE, "sections", "vslhigh-sticky.liquid"))
  check("the bar is fixed to the screen, clears the home indicator and is on phones only unless asked", /position:\s*fixed/.test(sticky) && sticky.includes("env(safe-area-inset-bottom") && sticky.includes("show_desktop"))
  check("  and its section is never one the theme lays out lazily (that pinned the bar 8000px down the page)", /#shopify-section-\{\{ sid \}\} \{ content-visibility: visible;/.test(sticky))
  check("  and it steps aside while the section it points to is on screen", sticky.includes("hide_near") && sticky.includes("getBoundingClientRect"))
  const profile = schemaOf("linkbio-profile")
  const linkBlock = profile.blocks.find((b: { type: string }) => b.type === "link")
  check("a link in the profile can be an address or a product", !!linkBlock && linkBlock.settings.some((x: { type: string }) => x.type === "url") && linkBlock.settings.some((x: { type: string }) => x.type === "product"))
  check("  and the picker is not called product, which the engine fills with the first product when it is empty", linkBlock.settings.find((x: { type: string }) => x.type === "product").id === "item")
  check("the profile has follow links as blocks too, each with an icon to choose", profile.blocks.some((b: { type: string; settings: { id: string }[] }) => b.type === "social" && b.settings.some((x) => x.id === "platform")))

  console.log("\nHIGH TICKET VSL")
  const home = page("vslhigh", "index.json")
  const types = home.order.map((k) => home.sections[k].type)
  check("opens on the video, ends on the bar", types[0] === "vslhigh-player" && types.at(-1) === "vslhigh-sticky", types)
  check("has what is built, who it is for and not for, proof, the offer, a refund and questions, in that order", ["text-columns", "comparison-cards", "testimonial-wall", "vslhigh-stack", "guarantee-banner", "faq"].every((t, i, a) => types.includes(t) && (i === 0 || types.indexOf(a[i - 1]) < types.indexOf(t))), types)
  const hero = home.sections[home.order[0]]
  const chapters = Object.values(hero.blocks ?? {}).filter((b) => b.type === "chapter")
  /* Changed on purpose (wave 20): the owner found Offhours made by AI; Shelf Ready promises 25 shops in 12 weeks */
  check("the headline states the offer and the player has chapters", /12 weeks/.test(String(hero.settings?.heading)) && chapters.length >= 4)
  const cta = String(hero.settings?.button_label)
  const labels = words(home).filter((w) => w === cta).length
  /* Changed on purpose (wave 20): a high ticket program is sold by application, so every button opens the application page */
  check("one call to action, said the same way each time and pointed at the application", labels >= 4 && hero.settings?.button_link === "/pages/apply" && home.sections[home.order.at(-1)!].settings?.button_link === "/pages/apply", { cta, labels })
  const offer = Object.values(home.sections).find((s) => s.type === "vslhigh-stack")!
  check("the offer is anchored as #offer, lists what is in it and names one price", offer.settings?.anchor === "offer" && Object.values(offer.blocks ?? {}).filter((b) => b.type === "item").length >= 5 && /\$\d/.test(String(offer.settings?.price)))
  check("the proof is marked as sample words", words(home).some((w) => /Sample notes/.test(w)))
  const vslWords = everyWord("vslhigh")
  check("no income claim, no countdown, none of the words Storelib does not write", !vslWords.some((w) => BANNED.test(w) || CLAIMS.test(w)) && !home.order.some((k) => /countdown|timer/.test(home.sections[k].type)), vslWords.filter((w) => BANNED.test(w) || CLAIMS.test(w)).slice(0, 3))
  const vslHeader = json(join(TEMPLATES, "vslhigh", "sections", "header-group.json")).sections.header
  check("the header has one button and no cart, account or search", vslHeader.settings.show_shopping_cart === false && vslHeader.settings.show_account_icon === false && vslHeader.settings.show_search === false && Object.values(vslHeader.blocks as Record<string, { type: string }>).some((b) => b.type === "header_button"))
  /* Changed on purpose (wave 20): the fit call page became the application (page.apply.json) */
  check("an application page with a form on it", page("vslhigh", "page.apply.json").order.map((k) => page("vslhigh", "page.apply.json").sections[k].type).includes("contactformsimple2"))

  console.log("\nLINK IN BIO")
  const bioHome = page("linkbio", "index.json")
  const bioTypes = bioHome.order.map((k) => bioHome.sections[k].type)
  /* Changed on purpose (wave 20): a link in bio is one column like the pages musicians use: the profile in its Stack layout holds everything, with feature cards and group labels */
  check("the page is the profile alone, in one column", bioTypes.length === 1 && bioTypes[0] === "linkbio-profile" && bioHome.sections[bioHome.order[0]].settings?.layout === "stack", bioTypes)
  const prof = bioHome.sections[bioHome.order[0]]
  const blocks = Object.values(prof.blocks ?? {})
  const links = blocks.filter((b) => b.type === "link")
  check("the profile has a portrait, a handle, at least three places to follow and five links", !!prof.settings?.photo && /^@/.test(String(prof.settings?.handle)) && blocks.filter((b) => b.type === "social").length >= 3 && links.length >= 5)
  /* Changed on purpose (wave 20): the new release and the record are feature cards, and the list is split by group labels */
  check("  and a feature card with two buttons, and group labels", blocks.some((b) => b.type === "feature" && !!b.settings?.button_label && !!b.settings?.button2_label) && blocks.filter((b) => b.type === "group").length >= 2)
  check("every link goes somewhere: an address or a product", links.every((b) => !!b.settings?.url || !!b.settings?.item), links.map((b) => b.settings?.title))
  const handles = new Set(SAMPLE_SHOPS.linkbio.products.map((p) => p.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")))
  check("  and each product a link names is one of the sample shop's", links.filter((b) => b.settings?.item).every((b) => handles.has(String(b.settings!.item))), [...handles])
  const credits = read(join(TEMPLATES, "CREDITS.md"))
  /* Changed on purpose (wave 20): the photographs from one hike are gone; the two pictures of the person are crops of one studio photograph, and everything else is drawn */
  check("the round picture and the wide one are the same credited photograph", (() => { const src = (f: string) => new RegExp(`^\\| linkbio \\| assets/${f} \\| (https://images\\.unsplash\\.com/photo-[\\w-]+)`, "m").exec(credits)?.[1]; return !!src("linkbio-portrait\\.webp") && src("linkbio-portrait\\.webp") === src("linkbio-avatar\\.webp") })())
  const bioWords = everyWord("linkbio")
  check("no follower counts, no sold counters, none of the words Storelib does not write", !bioWords.some((w) => BANNED.test(w) || /\b\d+(\.\d+)?[kKmM]\b (followers|subscribers)/.test(w)) && !Object.values(page("linkbio", "product.json").sections.main.blocks ?? {}).some((b) => b.type === "sold_counter"), bioWords.filter((w) => BANNED.test(w)).slice(0, 3))
  /* Changed on purpose (wave 20): work with me is now booking mixing and mastering, without a row of partner logos */
  check("pages for the mailing list and for bookings", existsSync(join(TEMPLATES, "linkbio", "templates", "page.newsletter.json")) && page("linkbio", "page.work-with-me.json").order.map((k) => page("linkbio", "page.work-with-me.json").sections[k].type).join() === "Image-and-video-text,text-columns,contactformsimple2")
  const bioHeader = json(join(TEMPLATES, "linkbio", "sections", "header-group.json")).sections.header
  check("the header has no cart, account or search", bioHeader.settings.show_shopping_cart === false && bioHeader.settings.show_account_icon === false && bioHeader.settings.show_search === false)

  console.log("\nBOTH")
  for (const t of ["vslhigh", "linkbio"]) {
    const settings = json(join(TEMPLATES, t, "config", "settings_data.json")).current
    check(`${t}: its own typefaces, none of the defaults`, !/^(Inter|Helvetica|Poppins|Montserrat|DM Sans|Manrope|Sora|Figtree|Outfit)$/.test(settings.font_heading_google_family) && settings.font_heading_google_family !== settings.font_body_google_family, [settings.font_heading_google_family, settings.font_body_google_family])
    check(`${t}: reveals start at once and nothing is blurred in`, settings.animation_delay === 0 && !/blur/.test(String(settings.scroll_animation)))
    const assets = join(TEMPLATES, t, "assets")
    const size = readdirSync(assets).reduce((n, f) => n + statSync(join(assets, f)).size, 0)
    check(`${t}: a drawn logo and mark, and pictures under 1.5 MB together`, existsSync(join(assets, `${t}-logo.webp`)) && existsSync(join(assets, `${t}-mark.webp`)) && size < 1.5 * 1024 * 1024, size)
    check(`${t}: no template or menu links to a product by its address (a store's own products have other addresses)`, !everyWord(t).some((w) => /(^|")\/products\//.test(w)))
    const overlay = json(join(TEMPLATES, t, "sections", "overlay-group.json"))
    check(`${t}: the overlay group keeps all ten sections`, overlay.order.length === 10)
  }
  check("the two do not share an animation", json(join(TEMPLATES, "vslhigh", "config", "settings_data.json")).current.scroll_animation !== json(join(TEMPLATES, "linkbio", "config", "settings_data.json")).current.scroll_animation)

  console.log("\nCHECKS")
  check("this test runs with the suite", read(join(ROOT, "scripts", "run-push-tests.mjs")).includes('"tests/templates-funnel-r31.test.ts"'))

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}
main()
