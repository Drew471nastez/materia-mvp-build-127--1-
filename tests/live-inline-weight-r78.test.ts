/**
 * Round 78: the theme's own static CSS and JS leave every live page.
 *
 * The owner: navigation on all live websites must be faster, smoother,
 * cleaner, CDN optimised. Measured with scripts/check-live-inline-r78.mjs: a
 * Materia live page still carried 115 to 175 KB of inline CSS and 75 to 95
 * KB of inline JS after round 76, and 120 to 165 KB of each page was the
 * theme's own blocks, byte for byte the same on every template. They are
 * named by cached files now (lib/storelib-theme/compat/theme-blocks.ts),
 * listed in lib/storelib-theme/compat/theme-blocks-list.ts by
 * scripts/build-live-theme-blocks.mjs.
 *
 *   SAME PAGE    put back inline, the page is the one round 77 sent, byte
 *                for byte: same places, same order, nothing else changed
 *   LIGHTER      each page of merch, clothing and default 80 KB or more
 *   ONLY LISTED  a block not exactly on the list, an attribute other than
 *                an id, or a block inside svg, template or noscript stays
 *   THE FILES    a year and immutable; an unknown hash a 404 for a minute;
 *                each script compiles; nothing of a sample store in them
 *   THE LIST     every block the three templates draw alike on every page is on it
 *
 * Browser half: scripts/check-live-inline-r78.mjs.
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import vm from "node:vm"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { asLiveDocument } from "../scripts/theme-templates/live-pipeline"
import { answer } from "@/lib/storelib-theme/compat/site"
import { liveNavigationEnd, liveNavigationMarkup } from "@/lib/website-builder/live-navigation"
import { sharedHeadCache, sharedHeadFile } from "@/lib/storelib-theme/compat/shared-head"
import { THEME_BLOCK_MIN, movableBlocks, themeBlockFile, themeBlockHash, withSharedThemeBlocks } from "@/lib/storelib-theme/compat/theme-blocks"
import { THEME_BLOCKS } from "@/lib/storelib-theme/compat/theme-blocks-list"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 600)}` : ""}`) }
}
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8")
const blocks = THEME_BLOCKS
const FILE_TAG = /<link rel="stylesheet" href="\/api\/site-theme\/shared\/theme\.([0-9a-f]{16})\.css"((?: [^>]*?)?) data-sl-shared>|<script src="\/api\/site-theme\/shared\/theme\.([0-9a-f]{16})\.js"((?: [^>]*?)?) data-sl-shared><\/script>/g
/* The page with every named block written back inline from its file. */
const inlineAgain = (html: string) => html.replace(FILE_TAG, (_m, ch: string, ca: string, jh: string, ja: string) => {
  const f = sharedHeadFile(`theme.${ch ?? jh}.${ch ? "css" : "js"}`)
  if (!f) throw new Error(`no file for ${ch ?? jh}`)
  return ch ? `<style${ca}>${f.body}</style>` : `<script${ja}>${f.body}</script>`
})

console.log("\nLIVE PAGES of three templates")
const drawn: Record<string, Map<string, number>> = {}
for (const t of ["merch", "clothing", "default"]) {
  const imported = await importTemplate(`materia/${t}`)
  const built = auditSite(imported, t, false, { own: true })
  built.site.extraHead = liveNavigationMarkup()
  built.site.extraBodyEnd = liveNavigationEnd()
  const product = (built.site.products[0] as { settings?: { slug?: string } } | undefined)?.settings?.slug
  drawn[t] = new Map()
  for (const path of ["/", `/products/${product}`, "/collections/all"]) {
    const raw = String((await answer(built.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })).body)
    const was = asLiveDocument(raw, { themeBlocks: false })
    const now = asLiveDocument(raw)
    const here = new Set<string>()
    for (const b of movableBlocks(was)) if (!/\/__(?:asset|media|product)\/|127\.0\.0\.1|localhost/.test(b.body)) here.add(themeBlockHash(b.body))
    for (const h of here) drawn[t].set(h, (drawn[t].get(h) ?? 0) + 1)
    const saved = was.length - now.length
    check(`${t} ${path}: ${Math.round(saved / 1024)} KB lighter (at least 80)`, saved >= 80 * 1024, saved)
    let back = ""
    try { back = inlineAgain(now) } catch (e) { back = String(e) }
    check("  written back inline from its files, the page is exactly the one round 77 sent", back === was)
    check("  each file named in the head or the body where its block stood, not deferred or async", ![...now.matchAll(FILE_TAG)].some((m) => /\b(?:defer|async|type=)/.test(m[0])))
    check("  idempotent", withSharedThemeBlocks(now).html === now)
  }
}

console.log("\nONLY WHAT IS EXACTLY ON THE LIST")
{
  const [hash, e] = Object.entries(blocks).find(([, b]) => b.kind === "js")!
  const css = Object.entries(blocks).find(([, b]) => b.kind === "css")!
  const page = (inner: string) => `<html><head></head><body>${inner}</body></html>`
  const moved = (inner: string) => withSharedThemeBlocks(page(inner)).moved
  check("a listed script with no attributes is named by its file", moved(`<script>${e.body}</script>`) === 1 && withSharedThemeBlocks(page(`<script>${e.body}</script>`)).html.includes(`theme.${hash}.js`))
  check("  a listed stylesheet too, its id kept", withSharedThemeBlocks(page(`<style id="x-1">${css[1].body}</style>`)).html.includes(`<link rel="stylesheet" href="/api/site-theme/shared/theme.${css[0]}.css" id="x-1" data-sl-shared>`))
  check("  the same block twice names the same file twice (fetched and parsed once), neither removed", moved(`<script>${e.body}</script><p>x</p><script>${e.body}</script>`) === 2)
  check("one character changed: stays inline", moved(`<script>${e.body} </script>`) === 0)
  check("a stylesheet's text as a script (or the reverse): stays inline", moved(`<style>${e.body}</style>`) === 0 && moved(`<script>${css[1].body}</script>`) === 0)
  for (const attrs of [` type="module"`, ` type="application/json"`, ` async`, ` defer`, ` nomodule`, ` media="print"`, ` data-cart-drawer-style="paint"`, ` nonce="x"`, ` class="a"`]) check(`  with${attrs}: stays inline`, moved(`<script${attrs}>${e.body}</script>`) === 0 && moved(`<style${attrs}>${css[1].body}</style>`) === 0)
  for (const [open, close] of [["<svg>", "</svg>"], ["<template>", "</template>"], ["<noscript>", "</noscript>"], ["<math>", "</math>"], ["<textarea>", "</textarea>"]]) check(`  inside ${open}: stays inline`, moved(`${open}<style>${css[1].body}</style><script>${e.body}</script>${close}`) === 0)
  check("  after a closed <svg>, it moves again", moved(`<svg><path/></svg><script>${e.body}</script>`) === 1)
  check("  a tag inside a script's text or a comment is not a tag", moved(`<script>var s = "<script>${"x".repeat(10)}";</script><!-- <script>${e.body}</script> -->`) === 0)
  check(`  a block under ${THEME_BLOCK_MIN} bytes is never listed (a request costs more)`, Object.values(blocks).every((b) => b.body.length >= THEME_BLOCK_MIN))
  check("a page it does not know is left as it is", withSharedThemeBlocks(page("<style>a{b:c}</style><script>1</script>")).html === page("<style>a{b:c}</style><script>1</script>"))
}

console.log("\nTHE FILES")
{
  const entries = Object.entries(blocks)
  check(`${entries.length} blocks on the list, each under its own content's hash, with the round it came in`, entries.length >= 30 && entries.every(([h, b]) => themeBlockHash(b.body) === h && /^r\d+$/.test(b.since) && (b.kind === "css" || b.kind === "js")))
  let compiles = true
  for (const [h, b] of entries) if (b.kind === "js") try { new vm.Script(b.body) } catch (e) { compiles = false; console.log(h, e) }
  check("  each script compiles", compiles)
  check("  nothing of a sample store in them (its addresses, its host)", entries.every(([, b]) => !/\/__(?:asset|media|product)\/|127\.0\.0\.1|localhost/.test(b.body)))
  const [h, b] = entries[0]
  const f = sharedHeadFile(`theme.${h}.${b.kind}`)
  check("a listed hash is answered with its exact bytes, kept a year, immutable", !!f && f.body === b.body && f.current && sharedHeadCache(true) === "public, max-age=31536000, immutable")
  check("  as CSS or JS by its kind", themeBlockFile(`theme.${h}.${b.kind}`)!.type.startsWith(b.kind === "css" ? "text/css" : "text/javascript") && themeBlockFile(`theme.${h}.${b.kind === "css" ? "js" : "css"}`) === null)
  check("an unknown hash is not found (a 404 the route keeps a minute)", sharedHeadFile("theme.0123456789abcdef.css") === null && sharedHeadFile("theme.../x.css") === null)
  check("Storelib's own head files are answered as before", sharedHeadFile("fixes.000000000000.css")?.current === false)
  const route = read("app/api/site-theme/shared/[file]/route.ts")
  check("the files' route sends nothing personal and the same cache to the browser and the CDN", /"Cache-Control": cache, "Vercel-CDN-Cache-Control": cache/.test(route) && !/cookies|headers\(\)|createAdminClient|auth/.test(route) && /status: 404[^\n]*max-age=60/.test(route))
  const live = read("app/api/site-theme/site/[username]/[[...path]]/route.ts")
  check("the live route names them last, only for a page opened as a document", /html = withSharedHead\(html\)\.html\s*\n\s*\/\*[^\n]*\*\/\s*\n\s*html = withSharedThemeBlocks\(html\)\.html\s*\n\s*\}/.test(live) && live.indexOf("withSharedThemeBlocks(html)") > live.indexOf("if (openedAsDocument(req.headers)) {"))
  const own = read("lib/storelib-theme/compat/theme-blocks.ts")
  check("  a change to the markup only: no header, cookie, cache rule or visitor read in it", !/headers|cookie|Cache-Control|createAdminClient|personal/i.test(own.replace(/\/\*[\s\S]*?\*\//g, "")))
}

console.log("\nTHE LIST is current")
{
  /* Drawn by all three, on the home, a product and the catalogue of one of them at least. */
  const alike = [...drawn.merch.keys()].filter((h) => drawn.clothing.has(h) && drawn.default.has(h) && [drawn.merch, drawn.clothing, drawn.default].some((d) => d.get(h) === 3))
  const missing = alike.filter((h) => !blocks[h])
  check(`every block merch, clothing and default draw alike on every page is on it (${alike.length}); otherwise run scripts/build-live-theme-blocks.mjs`, missing.length === 0, missing)
}

console.log(`\n${passed} passed, ${failed} failed\n`)
if (failed) process.exit(1)
