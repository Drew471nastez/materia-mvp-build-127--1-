/**
 * Round 80: a live page's first picture, asked for once, at the size drawn.
 *
 * The owner: published websites, every template, faster and smoother.
 * Measured with scripts/check-live-cold-r80.mjs: a first visit on a phone's
 * connection, each page drawn both ways on the same server one after the
 * other, compressed as the CDN sends it, every picture asked for listed.
 * Round 53's picture hint (lib/storelib-theme/compat/lcp-hint.ts) had two
 * faults on every Materia template:
 *
 *   VIEWPORT  its preload went right after <head> when the first charset or
 *             viewport meta was more than 400 characters in, and Materia's
 *             head opens with a kilobyte of import map: 33 of the 37
 *             templates' home pages. The browser reads a preload's media and
 *             imagesizes with the window it has when it meets the tag, 980
 *             wide on a phone before <meta name="viewport">: the phone asked
 *             for the desktop hero (1920 wide) beside its own on the 5 with a
 *             phone picture, and a second, larger file of the same hero on
 *             the rest. Now always after the viewport.
 *   BODY      it took the first "<body" anywhere for the body. The first load
 *             gathers the sections' <style> into the head, and Materia's
 *             product section says in a CSS comment that its lightbox
 *             "portals to <body>": no product page had its picture
 *             preloaded (0 of 37; 35 now). bodyTagAt passes over a match
 *             inside a <style> or <script>.
 *
 * Browser half: scripts/check-live-cold-r80.mjs.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { liveNavigationEnd, liveNavigationMarkup } from "@/lib/website-builder/live-navigation"
import { asLiveDocument } from "../scripts/theme-templates/live-pipeline"
import { readierFirstLoad } from "@/lib/storelib-theme/compat/first-load"
import { bodyTagAt, withLcpHint } from "@/lib/storelib-theme/compat/lcp-hint"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const headOf = (html: string) => html.slice(0, html.indexOf("</head>"))
const viewportAt = (html: string) => html.search(/<meta\b[^>]*name=["']?viewport/i)
const HINT = /<link rel="preload" as="image" data-sl-lcp [^>]*>/g

async function main() {
  const page = (head: string, body: string) => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`
  const main = `<div id="shopify-section-main" class="shopify-section"><img src="/p.jpg" srcset="/p-600.jpg 600w" sizes="100vw" width="1200" height="1200"></div>`

  console.log("\nVIEWPORT: the preload after <meta name=\"viewport\">")
  {
    const map = `<script type="importmap">{"imports":{"a":"data:text/javascript,${"x".repeat(1000)}"}}</script>`
    const r = withLcpHint(page(`${map}<meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/a.css">`, main))
    check("a head opening with a long import map: the preload comes after the viewport, before any stylesheet", /<meta name="viewport" content="width=device-width"><link rel="preload" as="image" data-sl-lcp href="\/p\.jpg"[^>]*><link rel="stylesheet"/.test(r.html), headOf(r.html).slice(-400))
    check("  and the import map stays first", headOf(r.html).indexOf("<script type=\"importmap\">") < r.html.indexOf("data-sl-lcp"))
    const late = withLcpHint(page(`<link rel="stylesheet" href="/a.css"><meta name="viewport" content="width=device-width">`, main))
    check("a viewport after a stylesheet: still after the viewport (the window it is read with comes first)", late.html.indexOf("data-sl-lcp") > viewportAt(late.html))
    const none = withLcpHint(page(`<link rel="stylesheet" href="/a.css">`, main))
    check("no viewport meta: right after <head>, as before", none.html.includes("<head><link rel=\"preload\" as=\"image\" data-sl-lcp"))
    const near = withLcpHint(page(`<meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/a.css">`, main))
    check("a head that starts with its metas is drawn as before", /<meta name="viewport" content="width=device-width"><link rel="preload" as="image" data-sl-lcp/.test(near.html))
  }

  console.log("\nBODY: the page's own <body> tag")
  {
    check("a plain page: its <body>", bodyTagAt("<html><head></head><body class=x></body></html>") === 19)
    check("the words in a <style>'s comment are passed over", bodyTagAt("<html><head><style>/* portals to <body> */</style></head><body></body></html>") === 57)
    check("  and in a script's string", bodyTagAt('<html><head><script>var s="<body>"</script></head><body></body></html>') === 50)
    check("no body: -1", bodyTagAt("<p>x</p>") === -1 && bodyTagAt("<style><body></style>") === -1)
    const r = withLcpHint(page(`<meta name="viewport" content="width=device-width"><style>/* the lightbox portals to <body>, so */.x{}</style>`, main))
    check("a head whose CSS names <body> still has its first picture preloaded", r.src === "/p.jpg" && r.html.includes('<meta name="viewport" content="width=device-width"><link rel="preload" as="image" data-sl-lcp href="/p.jpg"'), r.src)
  }

  console.log("\nTHE MATERIA TEMPLATES as the live route sends them")
  for (const [t, file] of [["merch", "__product/merch-hoodie-black.webp"], ["clothing", "__product/clothing-wool-overcoat.webp"], ["posters", null], ["fitness", "__media/fitness-deadlift.webp"]] as const) {
    const imported = await importTemplate(`materia/${t}`)
    const built = auditSite(imported, t, false, { own: true })
    built.site.extraHead = liveNavigationMarkup()
    built.site.extraBodyEnd = liveNavigationEnd()
    const draw = async (path: string) => String((await answer(built.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })).body)
    const home = asLiveDocument(await draw("/"))
    const hints = headOf(home).match(HINT) ?? []
    check(`${t} home: its hero preloaded, every preload after the viewport`, hints.length >= 1 && home.indexOf("data-sl-lcp") > viewportAt(home), { hints: hints.length, at: home.indexOf("data-sl-lcp"), viewport: viewportAt(home) })
    if (hints.length === 2) check("  a phone picture and a desktop one, each for its own window", /media="\(max-width: 767px\)"/.test(hints[0]) && /media="not all and \(max-width: 767px\)"/.test(hints[1]), hints.map((h) => /media="[^"]*"/.exec(h)?.[0]))
    if (!file) continue
    const raw = await draw(`/products/${built.site.products[0]?.settings?.slug}`)
    const gathered = readierFirstLoad(raw).html
    check(`${t} product: once its CSS is in the head, the first "<body" is in a rule's comment, not the tag`, gathered.search(/<body\b/i) < gathered.indexOf("</head>") && bodyTagAt(gathered) > gathered.indexOf("</head>"))
    const live = asLiveDocument(raw)
    const hint = (headOf(live).match(HINT) ?? [])[0] ?? ""
    check("  the product's own picture is preloaded, with its srcset and sizes, after the viewport", hint.includes(encodeURIComponent(`/${file}`)) && /imagesrcset="/.test(hint) && /imagesizes="/.test(hint) && /fetchpriority="high"/.test(hint) && live.indexOf(hint) > viewportAt(live), hint.slice(0, 200))
    check("  before any stylesheet, once", live.indexOf("data-sl-lcp") < live.search(/<link\b[^>]*rel="stylesheet"/i) && (live.match(/data-sl-lcp/g) ?? []).length === 1)
  }

  console.log("\nMEASURE")
  {
    const probe = read("scripts/check-live-cold-r80.mjs")
    check("the browser probe draws each page both ways and reports first paint, largest paint, what held the first paint and every picture asked for", ["fcp", "lcp", "blocking", "cls", "tbt"].every((k) => probe.includes(`"${k}"`)) && /o\.was/.test(probe) && /pictures/.test(probe))
    check("  compressed as the CDN sends it", /brotliCompressSync/.test(probe))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}
void main()
