/**
 * ===========================================================================
 *  ROUND 71: ADD SECTION OFFERS A TEMPLATE'S OWN SECTIONS ONLY ON ITS SITES
 * ===========================================================================
 *   npx tsx tests/section-library-r71.test.ts
 *
 * The owner: Discount price deleted from every theme; sound pack sections
 * only on the sound pack templates, XP sections only on XP shop, and every
 * other template's own sections only on that template. Universal sections
 * stay everywhere. A site that already placed a section keeps it.
 *
 * Here: the data (lib/storelib-theme/compat/template-sections.ts) against the
 * templates' own JSON and file names, every template's library before and
 * after, which template a website came from (its note, its listing, or its
 * pages, on all 37 real templates converted as an install converts them),
 * the AI's catalogue and add_section, the site planner, and a page that
 * names a section whose file is gone. Browser half: scripts/check-section-
 * library-r71.mjs (the Add section library on two templates in Chromium).
 */
import { readdirSync, existsSync } from "node:fs"
import { join } from "node:path"
import { importTemplate } from "../scripts/theme-templates/site"
import { MATERIA_CATALOGUE } from "@/lib/storelib-ai/materia/catalogue.generated"
import { catalogueOverview, catalogueText } from "@/lib/storelib-ai/materia/catalogue"
import { composeMateriaSite } from "@/lib/storelib-ai/materia/compose"
import { offeredOn } from "@/lib/ai-builder/agent/materia"
import { notOfferedHere } from "@/lib/website-builder/agent/loop"
import { CODE_TEMPLATES } from "@/lib/themes/marketplace-shared"
import { mergeSettings } from "@/lib/themes/release-merge"
import { installCodeTemplate } from "@/lib/themes/template-install"
import { compatOf } from "@/lib/storelib-theme/compat/install"
import { CompatTheme, wrapCompatTemplate } from "@/lib/storelib-theme/compat/theme"
import { answer, type SiteData } from "@/lib/storelib-theme/compat/site"
import {
  RETIRED_SECTION_TYPES,
  SHARED_SECTIONS,
  TEMPLATE_SECTIONS,
  inferSiteTemplate,
  placedSectionTypes,
  scopeSectionTypes,
  sectionOffered,
  sectionOwners,
  siteSectionScope,
  templateOfSettings,
} from "@/lib/storelib-theme/compat/template-sections"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}

const BASE = join(process.cwd(), "theme-packages/materia/base/sections")
const templateIds = CODE_TEMPLATES.map((t) => t.template)
const addable = MATERIA_CATALOGUE.sections.filter((s) => s.addable).map((s) => s.type)

async function main() {
  console.log("\nDiscount price is gone from every theme\n")
  {
    check("theme-packages/materia/base/sections/dynamic-pricing.liquid is deleted", !existsSync(join(BASE, "dynamic-pricing.liquid")))
    check("the AI's catalogue has no Discount price", !MATERIA_CATALOGUE.sections.some((s) => s.type === "dynamic-pricing" || /discount price/i.test(s.name)))
    check("no template places it", !MATERIA_CATALOGUE.templates.some((t) => JSON.stringify(t).includes("dynamic-pricing")))
    check("never offered, even to a site that placed it before (its own file still draws it)", RETIRED_SECTION_TYPES.has("dynamic-pricing") && !sectionOffered("dynamic-pricing", { template: "default", placed: new Set(["dynamic-pricing"]) }))
    check("the AI's add_section refuses it", notOfferedHere("add_section", JSON.stringify({ sectionType: "dynamic-pricing" }), ["hero-image1"])?.failed === true)
  }

  console.log("\nThe data is the templates' own: names and pages\n")
  {
    const files = readdirSync(BASE).filter((f) => f.endsWith(".liquid")).map((f) => f.replace(/\.liquid$/, ""))
    /* Longest id first, so vslfunnel-video is VSL funnel's and not VSL's. */
    const byLength = [...templateIds].filter((t) => t !== "default").sort((a, b) => b.length - a.length)
    const named = files.map((f) => ({ f, t: byLength.find((t) => f.toLowerCase().startsWith(`${t}-`)) })).filter((x) => !!x.t)
    const unmapped = named.filter(({ f, t }) => !(sectionOwners(f) ?? []).includes(t!))
    check(`every one of the ${named.length} sections named after a template belongs to that template`, unmapped.length === 0, unmapped)
    const mapped = Object.values(TEMPLATE_SECTIONS).flat()
    const noFile = [...mapped, ...Object.keys(SHARED_SECTIONS)].filter((t) => !files.includes(t))
    check("every section in the data has a file", noFile.length === 0, noFile)
    check("every template in the data is a template", Object.keys(TEMPLATE_SECTIONS).every((t) => templateIds.includes(t)) && Object.values(SHARED_SECTIONS).flat().every((t) => templateIds.includes(t)))
    /* A template whose own pages place a section is offered it: nothing a template shows is missing from its library. */
    const lost: string[] = []
    for (const s of MATERIA_CATALOGUE.sections) for (const t of s.usedBy) if (!sectionOffered(s.type, { template: t })) lost.push(`${t}: ${s.type}`)
    check("every section a template's own pages or groups place is in that template's library", lost.length === 0, lost)
    check("Sound packs and Sample packs share their sections", sectionOffered("soundpacks-track-table", { template: "samples" }) && sectionOffered("samples-pack-cards", { template: "soundpacks" }))
    check("the garment rails are for the clothing templates", sectionOffered("boutique-rail", { template: "streetwear" }) && sectionOffered("boutique-rail", { template: "rail" }) && !sectionOffered("boutique-rail", { template: "coach" }))
    check("a universal section is offered everywhere, with or without a template", ["hero-image1", "faq", "newsletter", "products-grid", "logos-list"].every((t) => sectionOffered(t, {}) && sectionOffered(t, { template: "xpshop" })))
  }

  console.log("\nEvery template's Add section library, before and after\n")
  {
    const before = [...addable, "dynamic-pricing"]
    const universal = scopeSectionTypes(addable, {})
    console.log(`        ${"template".padEnd(14)} before  after  gone`)
    const rows: { t: string; b: number; a: number; gone: string[] }[] = []
    for (const t of templateIds) {
      const after = scopeSectionTypes(addable, { template: t })
      const gone = before.filter((x) => !after.includes(x))
      rows.push({ t, b: before.length, a: after.length, gone })
      console.log(`        ${t.padEnd(14)} ${String(before.length).padStart(6)} ${String(after.length).padStart(6)} ${String(gone.length).padStart(5)}`)
    }
    console.log(`        universal sections: ${universal.length}; template sections: ${addable.length - universal.length}; retired: ${RETIRED_SECTION_TYPES.size}`)
    const coach = rows.find((r) => r.t === "coach")!
    console.log(`        gone from coach: ${coach.gone.join(", ")}`)
    for (const t of ["coach", "default", "streetwear", "digistudio", "challenge", "retro"]) {
      const after = scopeSectionTypes(addable, { template: t })
      check(`${t}: no sound pack or XP section`, !after.some((x) => /^(soundpacks|samples|xpshop)-/.test(x)), after.filter((x) => /^(soundpacks|samples|xpshop)-/.test(x)))
    }
    const xp = scopeSectionTypes(addable, { template: "xpshop" })
    check("XP shop: its seven XP sections, and no sound pack or Retro desktop one", TEMPLATE_SECTIONS.xpshop.every((x) => xp.includes(x)) && !xp.some((x) => /^(soundpacks|samples|retro)-/.test(x)))
    const sp = scopeSectionTypes(addable, { template: "soundpacks" })
    check("Sound packs: its own and Sample packs', and no XP section", TEMPLATE_SECTIONS.soundpacks.every((x) => sp.includes(x)) && TEMPLATE_SECTIONS.samples.every((x) => sp.includes(x)) && !sp.some((x) => /^xpshop-/.test(x)))
    check("every template keeps every universal section", templateIds.every((t) => universal.every((u) => scopeSectionTypes(addable, { template: t }).includes(u))))
    check("a placed section stays offered on a site of another template", sectionOffered("xpshop-window", { template: "coach", placed: new Set(["xpshop-window"]) }))
  }

  console.log("\nWhich template a website came from\n")
  {
    check("its own note (compat.template, written at install from round 71)", templateOfSettings({ compat: { kind: "shopify", template: "xpshop" } }) === "xpshop")
    check("the marketplace listing it was added from (compat.listing)", templateOfSettings({ compat: { kind: "shopify", listing: "sound-packs" } }) === "soundpacks" && templateOfSettings({ compat: { kind: "shopify", listing: "streetwear-drop" } }) === "rail")
    check("an uploaded theme names none", templateOfSettings({ compat: { kind: "shopify", theme: "Dawn" } }) === null && templateOfSettings({}) === null)
    check("a note that is not a template is ignored", templateOfSettings({ compat: { kind: "shopify", template: "../x" } }) === null)
    check("compatOf reads the note", compatOf({ compat: { kind: "shopify", template: "coach" } })?.template === "coach")
    check("a theme update keeps the note", (mergeSettings({ compat: { kind: "shopify", template: "vsl", listing: "vsl-course" } }, { compat: { kind: "shopify" }, shopify: {} } as never, "2.0.0").compat as Record<string, unknown>).template === "vsl")

    /* Every real template, converted as an install converts it: its pages alone name it (sites made before the note). */
    const wrong: string[] = []
    const unknown: string[] = []
    const t0 = Date.now()
    /* The look-alike names (vsl and vslfunnel, coach and coachpro, creator and creatorpro), the two sound pack stores, the two desktops, the starter and Letterday. All 37 were read right when this was written (97s); twelve keep the suite quick. */
    const sample = ["vsl", "vslfunnel", "coach", "coachpro", "creator", "creatorpro", "samples", "soundpacks", "xpshop", "retro", "default", "challenge"]
    for (const t of sample) {
      const imported = await importTemplate(`materia/${t}`)
      const pages = imported.theme.pages as unknown as { sections: unknown[] }[]
      const got = inferSiteTemplate(pages)
      if (got === null) unknown.push(t)
      else if (got !== t) wrong.push(`${t} read as ${got}`)
    }
    console.log(`        ${sample.length} templates converted in ${Date.now() - t0}ms; not known from pages alone: ${unknown.join(", ") || "none"}`)
    check(`none of ${sample.length} templates' pages is read as another template`, wrong.length === 0, wrong)
    check("each is known from its pages alone", unknown.length === 0, unknown)
    const scope = siteSectionScope({ settings: { compat: { kind: "shopify" } }, pages: [{ sections: [{ type: "hero-image1", settings: { image: "shopify://shop_images/coach-amara-portrait.webp" } }, ...["drills", "client-1", "client-2", "client-3", "track", "route"].map((n) => ({ type: "image-section", settings: { image: `shopify://shop_images/coach-${n}.webp` } })), { type: "xpshop-window" }] }] })
    check("a coaching site that once added an XP window: read as Running coach, the window still offered", scope.template === "coach" && sectionOffered("xpshop-window", scope) && !sectionOffered("xpshop-tiles", scope), scope)
    check("placed types read from live and draft sections", [...placedSectionTypes([{ sections: [{ type: "a" }], draft_sections: [{ type: "b" }] }])].sort().join() === "a,b")
  }

  console.log("\nA new website from a template remembers it\n")
  {
    let marked: Record<string, unknown> | null = null
    const r = await installCodeTemplate({} as never, { userId: "u", creatorId: "c" }, "xpshop", {
      name: "Test",
      deps: {
        menus: async () => undefined,
        store: async (_a, _w, _t, _r, o) => {
          marked = o?.mark ? o.mark({ compat: { kind: "shopify", version: 1, theme: "Materia" } }) : null
          return { ok: true, installId: "i", name: "Test", imported: {} }
        },
      },
    })
    check("installCodeTemplate writes compat.template", r.ok === true && templateOfSettings(marked) === "xpshop", marked)
  }

  console.log("\nThe AI is offered what Add section offers\n")
  {
    const lines = (t: string | null) => catalogueOverview({ template: t, budget: 50_000, perPurpose: 400 })
    const coach = lines("coach")
    check("the catalogue for a coaching site names no sound pack, sample pack, XP or Retro section", !/\b(soundpacks|samples|xpshop|retro)-/.test(coach), coach.match(/\b(soundpacks|samples|xpshop|retro)-[a-z-]+/g))
    check("the catalogue for Sound packs names its own", /soundpacks-track-table/.test(lines("soundpacks")) && !/xpshop-/.test(lines("soundpacks")))
    check("the catalogue for XP shop names its own", /xpshop-window/.test(lines("xpshop")) && !/soundpacks-/.test(lines("xpshop")))
    check("no template's catalogue names Discount price", templateIds.every((t) => !/dynamic-pricing/.test(lines(t))))
    const detail = catalogueText({ focus: ["xpshop-window", "hero-image1"], template: "coach", budget: 20_000 })
    check("another template's section is not given in detail either", !/xpshop-window/.test(detail) && /hero-image1/.test(detail))
    const own = addable
    const offered = offeredOn(own, [{ key: "home", sections: [{ id: "a", type: "hero-image1", settings: { image: "shopify://shop_images/trainer-checkin.webp" } }] }] as never)
    check("the website agent's own types on a Personal trainer site: no XP or sound pack", !([...offered].some((t) => /^(xpshop|soundpacks|samples)-/.test(t))) && offered.has("hero-image1"))
    check("  and the template the job names wins", offeredOn(own, [] as never, "sound-packs").has("soundpacks-hero"))
    check("add_section of another template's section is refused", notOfferedHere("add_section", JSON.stringify({ sectionType: "soundpacks-track-table" }), ["hero-image1"])?.failed === true)
    check("  a type the site is offered goes ahead", notOfferedHere("add_section", JSON.stringify({ sectionType: "soundpacks-track-table" }), ["soundpacks-track-table"]) === null)
    check("  a universal type goes ahead whatever the list", notOfferedHere("add_section", JSON.stringify({ sectionType: "hero-image1" }), []) === null)
    check("  other tools are untouched", notOfferedHere("update_section", JSON.stringify({ sectionType: "xpshop-window" }), []) === null)

    /* The site planner picks only the base template's own and the universal sections, over many briefs. */
    const strays: string[] = []
    const prompts = ["a running coach in Leeds", "sample packs for lofi producers", "streetwear drops", "a notion template shop", "a course on watercolour", "retro merch with pixel art", "an online yoga studio", "a cookbook author", "a print on demand tee shop", "a video sales letter for a mindset course"]
    for (const base of ["coach", "soundpacks", "xpshop", "streetwear", "landing", "default"]) {
      for (const [i, prompt] of prompts.entries()) {
        const bp = composeMateriaSite({ prompt, base, salt: String(i) } as never)
        for (const s of bp.home) if (!sectionOffered(s.type, { template: bp.base })) strays.push(`${bp.base}: ${s.type}`)
      }
    }
    check("60 site plans: no section from another template", strays.length === 0, strays)
  }

  console.log("\nA page that names a section whose file is gone still draws\n")
  {
    const files = {
      "layout/theme.storelib": wrapCompatTemplate(`<html><head></head><body><main>{{ content_for_layout }}</main></body></html>`),
      "sections/body.storelib": `${wrapCompatTemplate("<p>kept</p>")}\n\n<schema>\n${JSON.stringify({ type: "body", name: "body", settings: [] })}\n</schema>\n`,
    }
    const theme = new CompatTheme(files, {}, { assetUrl: (n) => `/a/${n}` })
    const site: SiteData = { creatorId: "c", theme, pages: { home: [{ id: "a", type: "body" }, { id: "b", type: "dynamic-pricing" }, { id: "c", type: "body" }] }, products: [], collections: [], menus: {}, shop: { name: "S", currency: "USD", moneyFormat: "${{amount}}" }, host: "x" }
    const res = await answer(site, { method: "GET", path: "/", query: new URLSearchParams(""), body: null, cart: [] })
    const html = String(res.body)
    check("the page answers 200", res.status === 200, res.status)
    check("the sections around it draw, and it draws nothing", (html.match(/<p>kept<\/p>/g) ?? []).length === 2 && !/dynamic-pricing[^"]*"[^>]*>[^<]*\S/.test(html.replace(/shopify-section-b/g, "")), html.slice(0, 400))
  }

  console.log(`\n${passed} passed, ${failed} failed\n`)
  if (failed) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
