/**
 * ===========================================================================
 *  ROUND 86: THEMES WITH A REAL STORE'S OWN DATA, PINNED
 * ===========================================================================
 * What the round's sweeps found on Storelib's Materia templates drawn with
 * a store's own pictures and products rather than the sample shop's, each
 * fixed at its cause.
 *
 * 1. A creator's logo drawn at less than half its width. The builder's
 *    picture field stores an upload under the time it was sent
 *    (components/website-builder/editor/image-picker.tsx), a name that says
 *    no size, and the theme engine made every such picture 1600 by 1600.
 *    The header works its logo box out of the logo's shape
 *    (snippets/logo-ratio, header-layout.css): a square in a bar 70px
 *    high is 54px wide, so an 800 by 200 wordmark was drawn 56 by 14 on
 *    merch and clothing at 1280 and 42 by 11 at 390, whatever Logo width
 *    said (scripts/check-logo-shape-r86.mjs, 4 of 4 before). The previews
 *    and every crawl gave the engine each picture's real size, so none of
 *    them saw it. Now a picture whose shape the engine does not know gives
 *    the header no shape, and the header keeps the width it is set to
 *    (the theme's own rule for an unknown shape); and the picture field
 *    stores an upload under a name that says its size
 *    (lib/images/size-in-name.ts), as the product editor does, so the
 *    shape is known exactly from then on.
 */
import { readFileSync } from "node:fs"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"

let passed = 0
let failed = 0
const failures: string[] = []
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; failures.push(label); console.log(`  FAIL  ${label}${detail !== undefined ? `: ${JSON.stringify(detail)?.slice(0, 400)}` : ""}`) }
}

/* The header's Logo field holding `address`, on every page. */
function withLogo(built: ReturnType<typeof auditSite>, address: string) {
  for (const list of Object.values(built.site.pages)) for (const s of list ?? []) {
    if (s.group !== "header") continue
    const schema = built.theme.schemaOf("sections", s.type) as { settings?: { id?: string }[] }
    if (!(schema.settings ?? []).some((f) => f.id === "logo_image")) continue
    s.settings = { ...(s.settings ?? {}), logo_image: address, logo_image_mobile: "", logo_image_transparent: "", logo_svg: "", logo_svg_mobile: "" }
  }
}
const ratios = (html: string) => [...html.matchAll(/--hs-logo-ratio:\s*([^;]+);/g)].map((m) => m[1].trim())

async function logo() {
  console.log("\n1. LOGO: an uploaded logo is never taken for a square")
  for (const template of ["merch", "clothing"]) {
    const imported = await importTemplate(`materia/${template}`)
    const upload = auditSite(imported, template, false, { own: true })
    withLogo(upload, "https://abc.supabase.co/storage/v1/object/public/website-images/u1/theme/1765350000000.png")
    const page = String((await answer(upload.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })).body)
    check(`${template}: the logo is drawn`, /1765350000000\.png/.test(page))
    check(`  ${template}: a picture of unknown size gives the header no shape (it keeps its Logo width)`, ratios(page).length === 0, ratios(page))
    const sized = auditSite(imported, template, false, { own: true })
    withLogo(sized, "https://abc.supabase.co/storage/v1/object/public/website-images/u1/theme/1765350000000.sl800x200.png")
    const known = String((await answer(sized.site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })).body)
    check(`  ${template}: a picture whose name says 800 by 200 gives the header its shape, 4`, ratios(known).length > 0 && ratios(known).every((r) => Number(r) === 4), ratios(known))
  }
  const picker = readFileSync("components/website-builder/editor/image-picker.tsx", "utf8")
  check("the picture field reads each file's size before it uploads it", (picker.match(/pictureSizeOfFile\(/g) ?? []).length >= 2, picker.match(/pictureSizeOfFile\([^)]*\)/g))
  check("  and stores it under a name that says it, one file or several", (picker.match(/sizedFileName\(/g) ?? []).length >= 2, picker.match(/sizedFileName\([^)]*\)/g))
}

logo().then(() => {
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) console.log(failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(failed ? 1 : 0)
}, (e) => { console.error(e); process.exit(1) })
