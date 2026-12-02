/**
 * Round 78: a live website's pictures, the right file at the right time.
 *
 * The owner: all live websites, all templates, faster and smoother; pictures
 * must not load slowly or abruptly. scripts/check-live-pictures-r78.mjs
 * draws every template's home, a collection and a product at 390 and 1440
 * in Chromium and measures every picture: its file against the width it is
 * drawn, layout shift, srcset and sizes, eager pictures below the fold, the
 * largest paint's priority and pictures with no ground under them.
 *
 *   LABELS    image_tag labels each srcset candidate with the width of the
 *             file the optimizer makes for it ("1440w" was a 1920 file;
 *             "900w" and "1080w" the same file twice), never wider than
 *             the picture, each width once
 *   BANNER    the collection banner offers a srcset (it asked for a 1600
 *             file for a card drawn 350 wide); the editor's live script
 *             drops the srcset when it sets a new picture, so a srcset
 *             never goes stale while editing
 *   MEDIA     /media/ pictures with a versioned name are kept a year,
 *             immutable; Accept is not forwarded (storage does not
 *             negotiate formats; /_next/image does, with Vary: Accept)
 *   PRIVATE   a signed or authenticated storage address is never sent to
 *             the optimizer, which keeps its output a year for anyone
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { pictureSet } from "../lib/storelib-theme/compat/filters"
import { relabelledSrcset, withSizedMedia } from "../lib/storelib-theme/compat/sized-media"
import { isOptimizableImage, NEXT_IMAGE_WIDTHS } from "../lib/images/optimized-url"
import { GET as mediaGet, isVersionedMedia, VERSIONED_BROWSER_RULE } from "../app/api/media/[...path]/route"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const labels = (set: string) => set.split(", ").map((c) => { const [u, w] = c.split(" "); return { file: Number(new URLSearchParams(u.split("?")[1]).get("w")), label: parseInt(w) } })

async function main() {
console.log("\nLABELS")
{
  const set = pictureSet("/__media/a.webp", [1440, 1200, 1080, 900, 720, 660, 550, 480, 330, 240, 185])
  const ls = labels(set)
  check("every candidate is labelled with its file's width", ls.length > 0 && ls.every((c) => c.file === c.label), ls)
  check("each width once, smallest first", new Set(ls.map((c) => c.label)).size === ls.length && ls.every((c, i) => i === 0 || c.label > ls[i - 1].label))
  check("only widths the optimizer makes", ls.every((c) => (NEXT_IMAGE_WIDTHS as readonly number[]).includes(c.file)))
  check("a theme's 1440 is offered as the 1920 file it is, its 185 as 256", ls.some((c) => c.label === 1920) && !ls.some((c) => c.label === 1440) && ls[0].label === 256)
  const capped = labels(pictureSet("/__media/a.webp", [360, 720, 1080, 1920], 1000))
  check("never labelled wider than the picture itself", capped.every((c) => c.label <= 1000) && capped.at(-1)?.label === 1000, capped)
  check("a picture the optimizer cannot size has no srcset", pictureSet("/__media/a.svg", [360, 720]) === "" && pictureSet("data:image/png;base64,AAAA", [360]) === "")
  /* A theme's own srcset, on the live page (sized-media.ts, run by the live route on every page it draws). */
  const own = '<img src="/_next/image?url=%2Fa.jpg&amp;w=1080&amp;q=90" srcset="/_next/image?url=%2Fa.jpg&amp;w=640&amp;q=90 450w, /_next/image?url=%2Fa.jpg&amp;w=1080&amp;q=90 900w, /_next/image?url=%2Fa.jpg&amp;w=1080&amp;q=90 1000w, /_next/image?url=%2Fa.jpg&amp;w=1920&amp;q=90 1400w" sizes="30vw">'
  const page = withSizedMedia(`<body>${own}<script>var s = '${own}'</script></body>`).html
  const tag = page.match(/<img[^>]*>/)?.[0] ?? ""
  check("a theme's own srcset is labelled by its files on the live page, each once", /srcset="[^"]*w=640[^"]* 640w, [^"]*w=1080[^"]* 1080w, [^"]*w=1920[^"]* 1920w"/.test(tag) && !/ 450w| 900w| 1000w| 1400w/.test(tag), tag)
  check("  its address stays escaped as it was", /&amp;w=640&amp;q=90 640w/.test(tag) && !/[^;]&w=/.test(tag.replace(/&amp;/g, ";")))
  check("  script text is not touched", page.includes(`var s = '${own}'`))
  check("  an x descriptor or another host's srcset is the theme's own choice", relabelledSrcset("/_next/image?url=%2Fa.jpg&w=640&q=90 1x, /_next/image?url=%2Fa.jpg&w=1080&q=90 2x") === null && relabelledSrcset("https://cdn.test/a.jpg 450w, https://cdn.test/b.jpg 900w") === null)
  check("  a srcset already right is left as it is", relabelledSrcset("/_next/image?url=%2Fa.jpg&w=640&q=90 640w, /_next/image?url=%2Fa.jpg&w=1080&q=90 1080w") === null)
  const filters = read("lib/storelib-theme/compat/filters.ts")
  check("image_tag writes its srcset through pictureSet, with the picture's own width", /const srcset = kwargs\.srcset === null \? "" : pictureSet\(base, widths, Number\(meta\.width\) \|\| 0\)/.test(filters))
  check("image_url keeps the picture's width for image_tag after it", /imageWidths/.test(filters))
}

console.log("\nBANNER")
{
  const banner = read("theme-packages/materia/base/sections/collection-banner.liquid")
  const img = banner.match(/<img class="cbn__img"[^\n]*/)?.[0] ?? ""
  check("the collection banner's picture has a srcset with small widths, and sizes", /srcset="\{\{ img \| image_url[^"]*384w[^"]*"[^>]*sizes="auto, /.test(img) || (/image_tag/.test(img) && /widths: '[^']*360/.test(img) && /sizes:/.test(img)), img)
  check("  lazy, with its width and height", /loading: 'lazy'|loading="lazy"/.test(img) && /width/.test(img) && /height/.test(img))
  check("  its phone picture has small widths too", /<source media="\(max-width: 767px\)" srcset="[^"]*384w/.test(banner) || /image_mobile[^\n]*widths/.test(banner))
  const live = read("theme-packages/materia/base/assets/live-collections.js")
  check("the editor drops the srcset when it sets a new picture (never a stale srcset while editing)", /if \(img\.getAttribute\('src'\) !== d\.src\) \{ img\.removeAttribute\('srcset'\); img\.src = d\.src; \}/.test(live))
}

console.log("\nMEDIA")
{
  check("an upload's name is versioned", isVersionedMedia(["product-images", "c", "product-images", "1767000000000-0123456789abcdef0123456789abcdef.webp"]))
  check("  a UUID name too", isVersionedMedia(["store-builder-images", "u", "3f2b6c1e-9d7a-4e2f-8b1a-0c9d8e7f6a5b.png"]))
  check("  a plain name is not", !isVersionedMedia(["onepage-assets", "u", "logo.png"]) && !isVersionedMedia(["site-assets", "covers", "cover.jpg"]))
  const realFetch = globalThis.fetch
  const realUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project.supabase.co"
  let sent: Headers | null = null
  globalThis.fetch = (async (_u: unknown, init?: RequestInit) => { sent = new Headers(init?.headers); return new Response("x", { status: 200, headers: { "content-type": "image/webp", "cache-control": "max-age=3600" } }) }) as typeof fetch
  try {
    const name = "1767000000000-0123456789abcdef0123456789abcdef.webp"
    const a = await mediaGet(new Request(`https://storelib.com/media/product-images/c/${name}`, { headers: { accept: "image/avif,image/webp" } }), { params: Promise.resolve({ path: ["product-images", "c", name] }) })
    check("a versioned picture is kept a year, immutable", a.headers.get("cache-control") === VERSIONED_BROWSER_RULE && VERSIONED_BROWSER_RULE === "public, max-age=31536000, immutable", Object.fromEntries(a.headers))
    check("  the CDN still keeps it a day at most", a.headers.get("vercel-cdn-cache-control") === "max-age=3600, stale-while-revalidate=604800")
    check("  Accept is not forwarded (storage answers the same bytes; no Vary needed)", !!sent && !(sent as Headers).has("accept"))
    const b = await mediaGet(new Request("https://storelib.com/media/onepage-assets/u/logo.png"), { params: Promise.resolve({ path: ["onepage-assets", "u", "logo.png"] }) })
    check("a plain name keeps the file's own Cache-Control", b.headers.get("cache-control") === "max-age=3600")
    globalThis.fetch = (async () => new Response("gone", { status: 404 })) as typeof fetch
    const c = await mediaGet(new Request(`https://storelib.com/media/product-images/c/${name}`), { params: Promise.resolve({ path: ["product-images", "c", name] }) })
    check("a missing versioned picture is never held", c.headers.get("cache-control") === "no-store" && c.headers.get("vercel-cdn-cache-control") === "no-store")
  } finally {
    globalThis.fetch = realFetch
    if (realUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL
    else process.env.NEXT_PUBLIC_SUPABASE_URL = realUrl
  }
  const route = read("app/api/media/[...path]/route.ts")
  check("the route reads public objects only", /\/storage\/v1\/object\/public\/\$\{object\}/.test(route) && !/object\/sign|authenticated/.test(route.replace(/\/\*[\s\S]*?\*\//g, "")))
  const cfg = read("next.config.mjs")
  check("the optimizer negotiates AVIF and WebP (it sends Vary: Accept itself)", /formats: \['image\/avif', 'image\/webp'\]/.test(cfg))
}

console.log("\nPRIVATE")
{
  const own = "https://skgtqglupjcnfhfscink.supabase.co/storage/v1"
  check("a public storage picture still goes to the optimizer", isOptimizableImage(`${own}/object/public/product-images/a.jpg`))
  check("a signed one never does", !isOptimizableImage(`${own}/object/sign/digital-products/a.jpg?token=abc`))
  check("  nor an authenticated one", !isOptimizableImage(`${own}/object/authenticated/course-files/a.jpg`) && !isOptimizableImage(`${own}/render/image/sign/x/a.jpg?token=abc`))
}

console.log("\nMEASURE")
{
  const probe = read("scripts/check-live-pictures-r78.mjs")
  check("the browser probe measures every kind it reports", ["oversize", "unsized", "nosrcset", "sizes", "nosmall", "eagerlow", "pops", "lcp-not-high", "layout-shift"].every((k) => probe.includes(k)))
  check("  across all the templates, at a phone's and a desktop's width", /CODE_TEMPLATES\.map\(\(t\) => t\.slug\)/.test(probe) && /"390,1440"/.test(probe))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
}
void main()
