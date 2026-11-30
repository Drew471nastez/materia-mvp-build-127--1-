/**
 * ===========================================================================
 *  EACH TEMPLATE'S PREVIEW FILES, VERSIONED BY THEIR CONTENT (round 73)
 * ===========================================================================
 * The owner: "the previews load too slow, appear too slow in the modal".
 * A template's pages (public/theme-previews/<slug>/*.html) keep their names
 * from one build to the next, so they were sent `max-age=0, must-revalidate`
 * and every open asked the CDN again; the same for the pictures the preview
 * waits on (public/themes/materia/seo/<slug>/). Now each is asked for with
 * `?v=<hash of what is in it>` (lib/themes/template-preview-version.ts) and
 * next.config.mjs sends an address with a v a year's immutable lifetime: a
 * new build is a new hash, so a new address, and the browser never asks
 * twice for one it has.
 *
 *   site      every page of the template's prerendered website, by path and
 *             content (its stylesheets, scripts and pictures are named by
 *             their content already, under a/)
 *   pictures  its first screen pictures, at a computer's width and a phone's
 *
 *   node scripts/template-preview-versions.mjs          write the record
 *   node scripts/template-preview-versions.mjs --check  exit 1 when it is out of date
 *
 * scripts/build-template-previews.ts and scripts/build-theme-seo-images.mjs
 * write it again when they finish; tests/preview-modal-r73.test.ts fails
 * while it is out of date.
 */
import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"

export const VERSIONS_FILE = join("lib", "themes", "template-preview-versions.json")

function files(dir, keep) {
  if (!existsSync(dir)) return []
  const out = []
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) {
      if (name !== "a") out.push(...files(p, keep))
    } else if (keep(name)) out.push(p)
  }
  return out
}

function digest(paths, base) {
  const h = createHash("sha256")
  for (const p of paths) {
    h.update(relative(base, p))
    h.update("\0")
    h.update(readFileSync(p))
    h.update("\0")
  }
  return h.digest("hex").slice(0, 12)
}

/** CODE_TEMPLATES as lib/themes/marketplace-shared.ts lists them (a plain script cannot import the module): { slug, template, name }. */
export function codeTemplates(root = process.cwd()) {
  const shared = readFileSync(join(root, "lib/themes/marketplace-shared.ts"), "utf8")
  const consts = Object.fromEntries([...shared.matchAll(/export const (\w+) = "([^"]*)"/g)].map((m) => [m[1], m[2]]))
  const value = (x) => (x.startsWith('"') ? x.slice(1, -1) : consts[x])
  return [...shared.matchAll(/\{ slug: ("[\w-]+"|\w+), template: ("[\w-]+"|\w+), name: ("[^"]+"|\w+)/g)].map((m) => ({ slug: value(m[1]), template: value(m[2]), name: value(m[3]) }))
}

/** The record as the files on disk say it should be: { slug: { site, pictures } } in the templates' order. */
export function templatePreviewVersions(root = process.cwd()) {
  const out = {}
  for (const { slug } of codeTemplates(root)) {
    const site = join(root, "public/theme-previews", slug)
    const pictures = join(root, "public/themes/materia/seo", slug)
    const pages = files(site, (n) => n.endsWith(".html"))
    const shots = files(pictures, (n) => /\.(webp|jpg|png|avif)$/.test(n))
    if (!pages.length && !shots.length) continue
    out[slug] = { site: pages.length ? digest(pages, site) : null, pictures: shots.length ? digest(shots, pictures) : null }
  }
  return out
}

export function writeTemplatePreviewVersions(root = process.cwd()) {
  const body = JSON.stringify(templatePreviewVersions(root), null, 1) + "\n"
  writeFileSync(join(root, VERSIONS_FILE), body)
  return body
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const want = JSON.stringify(templatePreviewVersions(), null, 1) + "\n"
  const have = existsSync(VERSIONS_FILE) ? readFileSync(VERSIONS_FILE, "utf8") : ""
  if (process.argv.includes("--check")) {
    console.log(want === have ? `${VERSIONS_FILE} is up to date` : `${VERSIONS_FILE} is out of date: run node scripts/template-preview-versions.mjs`)
    process.exit(want === have ? 0 : 1)
  }
  writeFileSync(VERSIONS_FILE, want)
  console.log(`wrote ${VERSIONS_FILE} (${Object.keys(JSON.parse(want)).length} templates)`)
}
