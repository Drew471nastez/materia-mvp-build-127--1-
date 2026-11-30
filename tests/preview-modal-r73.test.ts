/**
 * Round 73, the owner: "now the previews of the websites load too slow,
 * appear too slow in the modal, make sure they all work". What can be held
 * without a browser (scripts/check-preview-modal-r73.mjs measures the rest
 * in Chromium, on a throttled line):
 *
 *   every one     each template has its prerendered home page, its ground,
 *                 the two pictures its preview opens on and its two covers,
 *                 and every file its home page names is there
 *   right sized   the pictures the window opens on are small, cut to the
 *                 width they are blurred at, WebP
 *   by content    the frame and the pictures are asked for with ?v=, the hash
 *                 of what their folder holds; the record of those hashes is
 *                 the files' own (an out of date record fails here)
 *   kept          next.config.mjs keeps such an address a year, immutable;
 *                 the same address without a v (or with one that is not a
 *                 hash) is still checked each time; files under a/ stay a year
 *   at once       the window opens on the card's own drawn picture, asks for
 *                 the website as it opens, and a press fetches the website
 *                 at a high priority whether or not a hover had
 *   small         a home page stays within its weight
 *
 *   node scripts/template-preview-versions.mjs   (after a build, if this fails on the record)
 */
import { existsSync, readFileSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { brotliCompressSync, constants as Z } from "node:zlib"

import { CODE_TEMPLATES, builtinListings, templateCoverPath, templatePhonePath, templatePreviewFrame, templatePreviewPath } from "../lib/themes/marketplace-shared"
import { TEMPLATE_PREVIEW_GROUNDS } from "../lib/themes/template-preview-grounds"
import { previewVersionOf, versionedPreviewUrl } from "../lib/themes/template-preview-version"
import { previewPictureOf } from "../lib/themes/warm-template-preview"
import { templatePreviewVersions } from "../scripts/template-preview-versions.mjs"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${label}`)
  } else {
    failed++
    console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 700)}` : ""}`)
  }
}
const root = process.cwd()
const pub = join(root, "public")
const read = (p: string) => readFileSync(join(root, p), "utf8")
const fileOf = (address: string) => join(pub, decodeURIComponent(address.split(/[?#]/)[0]))
const KB = 1024

async function main() {
  const listings = builtinListings()

  console.log("\nevery template has a preview")
  {
    const lost: string[] = []
    for (const t of CODE_TEMPLATES) {
      const l = listings.find((x) => x.slug === t.slug)!
      const home = templatePreviewPath(l)
      if (!home || !existsSync(fileOf(home)) || statSync(fileOf(home)).size < 10 * KB) lost.push(`${t.slug}: home page`)
      if (!TEMPLATE_PREVIEW_GROUNDS[t.slug]) lost.push(`${t.slug}: ground`)
      for (const d of ["desktop", "phone"] as const) {
        const p = previewPictureOf(l, d)
        if (!p || !existsSync(fileOf(p))) lost.push(`${t.slug}: ${d} picture ${p}`)
      }
      for (const c of [templateCoverPath(t.template), templatePhonePath(t.template)]) if (!existsSync(fileOf(c))) lost.push(`${t.slug}: cover ${c}`)
    }
    check(`each of the ${CODE_TEMPLATES.length} templates has its home page, ground, both pictures and both covers`, lost.length === 0, lost)

    const missing: string[] = []
    for (const t of CODE_TEMPLATES) {
      const html = read(`public/theme-previews/${t.slug}/index.html`)
      for (const m of html.matchAll(/(?:src|href|poster)="(\/theme-previews\/[^"?#\s]+)"/g)) if (!existsSync(fileOf(m[1]))) missing.push(`${t.slug}: ${m[1]}`)
      for (const m of html.matchAll(/srcset="([^"]+)"/g)) for (const part of m[1].split(",")) {
        const u = part.trim().split(/\s+/)[0]
        if (u.startsWith("/theme-previews/") && !existsSync(fileOf(u))) missing.push(`${t.slug}: ${u}`)
      }
    }
    check("every file a home page names is there (no broken picture, stylesheet or script)", missing.length === 0, missing.slice(0, 10))
  }

  console.log("\nthe pictures the window opens on are small and cut to size")
  {
    const sharp = createRequire(import.meta.url)("sharp") as (p: string) => { metadata(): Promise<{ width?: number; height?: number; format?: string }> }
    const big: string[] = []
    for (const l of listings) {
      for (const d of ["desktop", "phone"] as const) {
        const p = previewPictureOf(l, d)!
        const f = fileOf(p)
        const meta = await sharp(f).metadata()
        const size = statSync(f).size
        if (meta.format !== "webp" || (meta.width ?? 0) > (d === "phone" ? 390 : 480) || size > 48 * KB) big.push(`${l.slug} ${d}: ${meta.format} ${meta.width}px ${Math.round(size / KB)} KB`)
      }
    }
    check("each is a WebP at most 480px wide (390 for a phone) and 48 KB", big.length === 0, big)
  }

  console.log("\nasked for by content")
  {
    const want = templatePreviewVersions(root)
    const have = JSON.parse(read("lib/themes/template-preview-versions.json"))
    check("lib/themes/template-preview-versions.json is the files' own (node scripts/template-preview-versions.mjs writes it)", JSON.stringify(want) === JSON.stringify(have), Object.keys(want).filter((k) => JSON.stringify(want[k]) !== JSON.stringify(have[k])))
    check("  it has every template", CODE_TEMPLATES.every((t) => /^[0-9a-f]{12}$/.test(have[t.slug]?.site ?? "") && /^[0-9a-f]{12}$/.test(have[t.slug]?.pictures ?? "")))
    const on = (hostname: string) => ({ hostname, host: hostname, protocol: "https:" })
    const unversioned = CODE_TEMPLATES.filter((t) => {
      const v = have[t.slug].site
      const local = templatePreviewFrame(`/theme-previews/${t.slug}/index.html`, on("localhost")).src
      const main = templatePreviewFrame(`/theme-previews/${t.slug}/index.html`, on("storelib.com")).src
      return local !== `/theme-previews/${t.slug}/index.html?v=${v}` || main !== `https://www.storelib.com/theme-previews/${t.slug}/index.html?v=${v}`
    })
    check("the frame asks for each template's website by its version, on storelib.com and elsewhere", unversioned.length === 0, unversioned.map((t) => t.slug))
    check("  any other page of it too, keeping its query and hash", versionedPreviewUrl("/theme-previews/clothing/products/a.html?slc=1#top") === `/theme-previews/clothing/products/a.html?slc=1&v=${have.clothing.site}#top`)
    check("  an address outside the previews is left as it was", versionedPreviewUrl("/app/settings") === "/app/settings" && versionedPreviewUrl("/themes/materia/clothing.webp") === "/themes/materia/clothing.webp" && previewVersionOf("/theme-previews/nope/index.html") === null)
    check("  the pictures by theirs", listings.every((l) => (["desktop", "phone"] as const).every((d) => previewPictureOf(l, d)!.endsWith(`?v=${have[l.slug].pictures}`))))
  }

  console.log("\nkept by the browser")
  {
    const cfg = (await import(pathToFileURL(join(root, "next.config.mjs")).href)).default as { headers(): Promise<{ source: string; has?: { type: string; key?: string; value?: string }[]; headers: { key: string; value: string }[] }[]> }
    const { getPathMatch } = createRequire(import.meta.url)("next/dist/shared/lib/router/utils/path-match") as { getPathMatch(s: string, o: object): (p: string) => unknown }
    const rules = await cfg.headers()
    const cacheOf = (address: string, host = "storelib.com") => {
      const u = new URL(address, `https://${host}`)
      let out = "public, max-age=0, must-revalidate"
      for (const r of rules) {
        if (!getPathMatch(r.source, { strict: true, removeUnnamedParams: true })(u.pathname)) continue
        const ok = (r.has ?? []).every((h) => (h.type === "host" ? new RegExp(`^${h.value}$`).test(u.hostname) : h.type === "query" ? u.searchParams.has(h.key!) && (h.value === undefined || new RegExp(`^${h.value}$`).test(u.searchParams.get(h.key!)!)) : false))
        if (!ok) continue
        for (const h of r.headers) if (h.key.toLowerCase() === "cache-control") out = h.value
      }
      return out
    }
    const YEAR = "public, max-age=31536000, immutable"
    const frame = templatePreviewFrame("/theme-previews/clothing/index.html", { hostname: "localhost", host: "localhost", protocol: "https:" }).src
    check("a template's page by its version: a year, immutable", cacheOf(frame) === YEAR && cacheOf(frame, "www.storelib.com") === YEAR, cacheOf(frame))
    check("  the same page with no version: checked each time", cacheOf("/theme-previews/clothing/index.html") === "public, max-age=0, must-revalidate")
    check("  nor with a v that is not a hash", cacheOf("/theme-previews/clothing/index.html?v=x") === "public, max-age=0, must-revalidate")
    check("  its stylesheets, scripts and pictures (named by their content): a year", cacheOf("/theme-previews/_base/a/theme.8eeb7fae1f7d.js") === YEAR && cacheOf("/theme-previews/clothing/a/i.12cfc3106e16.css") === YEAR)
    const pic = previewPictureOf(listings[0], "phone")!
    check("the picture the window opens on, by its version: a year, immutable", cacheOf(pic) === YEAR, cacheOf(pic))
    check("  without a version: checked each time", cacheOf(pic.split("?")[0]) === "public, max-age=0, must-revalidate")
    check("the website's frames are still sandboxed and framed by Storelib alone (the versioned rule only adds a lifetime)", rules.filter((r) => r.has?.some((h) => h.type === "query")).every((r) => r.headers.length === 1 && r.headers[0].key === "Cache-Control"))
    check("the proxy still leaves /theme-previews to the CDN (nothing drawn per request)", /theme-previews\//.test(/matcher: \[([^\]]+)\]/.exec(read("proxy.ts"))?.[1] ?? ""))
  }

  console.log("\nthe window, at once")
  {
    const preview = read("app/(storelib)/app/website-builder/themes/theme-preview.tsx")
    const card = read("components/website-builder/theme-template-card.tsx")
    check("it opens on the card's own drawn picture on a computer, the phone's first screen on a phone", /setDrawnCover\(drawnCoverOf\(opener\)\)/.test(preview) && /blur=\{\(on === "desktop" && drawnCover\) \|\| blurPictureOf\(shown, on\)\}/.test(preview))
    check("  which it fades in only when it was not already there", /if \(img\?\.complete && img\.naturalWidth > 0 && !shown\) setShown\(true\)/.test(preview))
    const at = /export const PREVIEW_FRAME_AT = ([\d.]+)/.exec(preview)
    check("the website is asked for as the window opens, not after its arrival", !!at && Number(at[1]) <= 0.5 && /\* PREVIEW_FRAME_AT/.test(preview), at?.[1])
    check("a press fetches the website at a high priority, with a mouse too", /onPointerDown=\{\(\) => \{\s*warmTemplatePreview\(listing, true\)/.test(card))
    check("  on a phone also the picture it opens on, and a card that rests on the screen fetches it first", /if \(phoneScreen\(\)\) warmPreviewPicture\(listing, "phone", true\)/.test(card) && /new IntersectionObserver/.test(card) && /warmPreviewPicture\(listing, "phone"\)/.test(card))
    const warm = read("lib/themes/warm-template-preview.ts")
    check("  a press is never held back by the number of cards warmed before, nor a hover by a connection saving data", /\(!pressed && warmed\.size >= MAX_WARMED\)/.test(warm) && /if \(conn\?\.saveData && !pressed\) return/.test(warm))
  }

  console.log("\na home page stays light")
  {
    const heavy: string[] = []
    let most = 0
    for (const t of CODE_TEMPLATES) {
      const raw = readFileSync(join(pub, "theme-previews", t.slug, "index.html"))
      const br = brotliCompressSync(raw, { params: { [Z.BROTLI_PARAM_QUALITY]: 5 } }).length
      most = Math.max(most, br)
      if (raw.length > 700 * KB || br > 130 * KB) heavy.push(`${t.slug}: ${Math.round(raw.length / KB)} KB, ${Math.round(br / KB)} KB compressed`)
    }
    check(`each home page within 700 KB, 130 KB compressed (the heaviest: ${Math.round(most / KB)} KB)`, heavy.length === 0, heavy)
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed) process.exit(1)
}

void main()
