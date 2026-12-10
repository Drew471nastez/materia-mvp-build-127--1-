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
 *
 * 2. A menu link to a page the website does not have, after a template
 *    change. Menus are the store's, written by the first template it adds
 *    and kept by every later one (lib/themes/template-install.ts). Merch's
 *    footer links Shipping and returns, Clothing's header Lookbook; on a
 *    Coach or Trainer website neither page exists, and the link drew the
 *    theme's plain page: a heading made from the address over nothing
 *    (scripts/check-switch-menus-r86.mjs: 25 such links in 12 pairs of 4
 *    templates, 23 of them printed in the header or footer). The live site
 *    and the canvas now leave such a link out, as Shopify takes a deleted
 *    page out of its menus; the stored menus are untouched.
 *
 * 3. A template's pictures drawn square on an installed website. The
 *    import stores each picture under the hash of its bytes
 *    (lib/themes/imported-theme-store.ts), a name that says no size, and
 *    the live route gives the engine no other way to know it, so every one
 *    was an image object 1600 by 1600: square width and height on the
 *    <img>, a square aspect_ratio, while the preview, given each file's
 *    size, drew it right (scripts/check-picture-shape-r86.mjs: layout
 *    shift on load up to 0.042 installed against 0 in the preview). The
 *    import now names a picture with its size, as a product photo is named.
 */
import { readFileSync } from "node:fs"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { compatMenus } from "@/lib/storelib-theme/compat/menus"
import { templateMenus } from "@/lib/themes/template-packages"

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

async function menus() {
  console.log("\n2. MENUS: a link to a page this website does not have is left out")
  const get = async (site: ReturnType<typeof auditSite>["site"], path: string) => String((await answer(site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })).body)
  for (const [from, on, gone] of [["merch", "coach", "/pages/shipping"], ["clothing", "trainer", "/pages/lookbook"]] as const) {
    const built = auditSite(await importTemplate(`materia/${on}`), on, false)
    check(`${on} has no page at ${gone}`, !built.site.pages[gone.slice(7)])
    built.site.menus = compatMenus(templateMenus(`materia/${from}`) as never, Object.keys(built.site.pages), { onlyPagesItHas: true })
    const home = await get(built.site, "/")
    check(`  ${from}'s menus on a ${on} website: no link to ${gone}`, !home.includes(`href="${gone}"`))
    check(`  the links to pages it has are drawn: /pages/about, /pages/contact`, home.includes('href="/pages/about"') && home.includes('href="/pages/contact"'))
  }
  const has = ["home", "about"]
  const out = compatMenus({ "main-menu": { title: "Main", links: [{ title: "About", url: "/pages/about" }, { title: "More", url: "/collections/all", links: [{ title: "Gone", url: "/pages/gone" }, { title: "Wishlist", url: "/pages/wishlist" }, { title: "Reviews", url: "/pages/reviews?x=1" }] }, { title: "Gone", url: "/pages/gone#top" }] } } as never, has, { onlyPagesItHas: true })
  const urls = (l: { url?: string; links?: unknown[] }[]): string[] => l.flatMap((x) => [x.url ?? "", ...urls((x.links ?? []) as never)])
  check("in a nested menu too; the wishlist and the reviews page stay (Storelib draws them)", JSON.stringify(urls(out["main-menu"].links as never)) === JSON.stringify(["/pages/about", "/collections/all", "/pages/wishlist", "/pages/reviews?x=1"]), urls(out["main-menu"].links as never))
  check("  without the option nothing is left out (the cover, the About page fallback)", urls(compatMenus({ m: { links: [{ url: "/pages/gone" }] } } as never, has)["main-menu"].links as never).includes("/pages/gone"))
  check("  a menu left with no link gives way to the made up one", compatMenus({ "main-menu": { links: [{ url: "/pages/gone" }] } } as never, has, { onlyPagesItHas: true })["main-menu"].links.some((l) => l.url === "/collections/all"))
  const live = readFileSync("lib/website-builder/compat-site.ts", "utf8")
  check("the live site asks for it", /menus: compatMenus\(menus as never, Object\.keys\(pages\), \{ onlyPagesItHas: true \}\)/.test(live))
  const editor = readFileSync("app/(storelib)/website-builder/editor/[installId]/page.tsx", "utf8")
  check("  and so does the builder's canvas, with the pages it has just made", /compatMenus\(canvasMenus as never, \[\.\.\.rowPageKeys, \.\.\.customPages[^\n]*onlyPagesItHas/.test(editor))
}

/* Each <img> drawn from one of the template's pictures, in the page's order: the picture's file name and the width and height it is given. */
function pictureBoxes(html: string, fileOf: (name: string) => string | undefined): string[] {
  const out: string[] = []
  for (const m of html.matchAll(/<img\b[^>]*>/g)) {
    const src = decodeURIComponent(m[0].match(/\bsrc="([^"]+)"/)?.[1] ?? "")
    const name = src.match(/\/(?:__media|u1\/imported)\/([^?&"]+)/)?.[1]
    const file = name ? fileOf(name) : undefined
    if (!file) continue
    out.push(`${file} ${m[0].match(/\bwidth="(\d+)"/)?.[1] ?? "-"}x${m[0].match(/\bheight="(\d+)"/)?.[1] ?? "-"}`)
  }
  return out
}

async function pictures() {
  console.log("\n3. PICTURES: a template's pictures keep their shape on an installed website")
  const { importedMediaName } = await import("@/lib/themes/imported-theme-store")
  const { themeOfInstall } = await import("@/lib/storelib-theme/compat/page")
  const { ASSET_MAP_PATH } = await import("@/lib/storelib-theme/compat/install")
  const { createHash } = await import("node:crypto")
  const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex").slice(0, 32)
  const wide = new Uint8Array(readFileSync("scripts/theme-templates/wide-logo-r86.png"))
  check("a picture is stored under its hash and its size", importedMediaName(wide, "png", "image") === `${sha(wide)}.sl800x200.png`, importedMediaName(wide, "png", "image"))
  check("  a video, or a file whose size cannot be read, under its hash alone", importedMediaName(wide, "mp4", "video") === `${sha(wide)}.mp4` && importedMediaName(new Uint8Array(40), "png", "image") === `${sha(new Uint8Array(40))}.png`)
  check("  the import names what it uploads so", /const file = importedMediaName\(asset\.bytes, ext, type\.kind\)/.test(readFileSync("lib/themes/imported-theme-store.ts", "utf8")))
  const home = async (site: ReturnType<typeof auditSite>["site"]) => String((await answer(site, { method: "GET", path: "/", query: new URLSearchParams(), body: null, cart: [] })).body)
  for (const template of ["merch", "clothing", "coach"]) {
    const imported = await importTemplate(`materia/${template}`)
    /* The preview: the engine given each picture's size from its file (scripts/theme-templates/site.ts). */
    const preview = pictureBoxes(await home(auditSite(imported, template, false).site), (n) => (imported.media.has(n) ? n : undefined))
    /* Installed: the theme as the live route makes it (lib/website-builder/compat-site.ts compatThemeFor), no imageSize, each picture at the address the import stored it. */
    const installed = async (name: (bytes: Uint8Array, ext: string) => string) => {
      const urls: Record<string, string> = {}
      const fileOf = new Map<string, string>()
      for (const [file, bytes] of imported.media) {
        const stored = name(bytes, file.split(".").pop() ?? "")
        urls[file] = `https://cdn.test/u1/imported/${stored}`
        fileOf.set(stored, file)
      }
      const built = auditSite(imported, template, false)
      const files = { ...imported.files, [ASSET_MAP_PATH]: JSON.stringify(urls) }
      built.site.theme = themeOfInstall(files, imported.theme.settings, {
        assetUrl: (n) => urls[n] ?? `/__asset/${encodeURIComponent(n)}`,
        assetText: (n) => files[`shopify/assets/${n}`] ?? null,
        imageUrl: (v) => (/^https?:\/\//.test(v) || v.startsWith("/") ? v : urls[decodeURIComponent(v.match(/^shopify:\/\/shop_images\/([^?#]+)/)?.[1] ?? "")] ?? ""),
      })
      const boxes = pictureBoxes(await home(built.site), (n) => fileOf.get(n))
      return { boxes, differ: boxes.filter((b, i) => b !== preview[i]).concat(boxes.length === preview.length ? [] : ["a different number of pictures"]) }
    }
    const before = await installed((bytes, ext) => `${sha(bytes)}.${ext}`)
    const now = await installed((bytes, ext) => importedMediaName(bytes, ext, "image"))
    console.log(`        ${template}: ${preview.length} pictures; named by hash alone, ${before.differ.length} drawn at another width and height than in the preview; by hash and size, ${now.differ.length}`)
    check(`${template}: its pictures are drawn`, preview.length > 0 && now.boxes.length === preview.length, { preview: preview.length, installed: now.boxes.length })
    check(`  ${template}: each with the width and height the preview gives it`, now.differ.length === 0, now.differ.slice(0, 4))
  }
}

logo().then(menus).then(pictures).then(() => {
  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) console.log(failures.map((f) => `  - ${f}`).join("\n"))
  process.exit(failed ? 1 : 0)
}, (e) => { console.error(e); process.exit(1) })
