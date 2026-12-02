/**
 * ===========================================================================
 *  THE THEME'S OWN CSS AND JS AS CACHED FILES, NOT IN EVERY PAGE (round 78)
 * ===========================================================================
 * Round 76 moved Storelib's own head out of every live page
 * (./shared-head.ts). What stayed was the theme's: a Materia page still
 * carried 115 to 175 KB of inline CSS and 75 to 95 KB of inline JS, and
 * scripts/check-live-inline-r78.mjs found about 120 to 165 KB of it on each
 * page byte for byte the same on the merch, clothing and default templates:
 * the sections' and snippets' static <style> and <script> blocks (the sticky
 * stack, speed optimisation, the section stylesheet bundle, the menu fit,
 * ...), written out again by every page and parsed again on every tap.
 *
 * A block of the theme's that is exactly one Materia ships (the list in
 * ./theme-blocks-list.ts, written by scripts/build-live-theme-blocks.mjs from
 * every Materia template drawn as a live page, kept only when three
 * templates or more draw it the same and a store draws it on its home, its
 * products and its catalogue alike, so the file comes with the first page
 * and is never asked for between two pages) is named by its file instead:
 * /api/site-theme/shared/theme.<hash>.<css|js>, kept a year, `immutable`.
 *
 *   in the same place  a <link rel="stylesheet"> or a plain <script src>
 *                      stands where the block stood, with its id, so the
 *                      cascade and the order scripts run in are as before.
 *   only exact bytes   a block is moved only when its content's hash is on
 *                      the list; anything else (a block with the store's
 *                      settings in it, an older install's copy, a theme
 *                      that is not Materia) stays inline, as before.
 *   nothing personal   the list is drawn from the sample stores with no
 *                      visitor; what is matched is what the list holds.
 *   old pages          the list only grows: a page drawn by an older deploy
 *                      names a hash that is still answered with its own
 *                      bytes. A hash not on it is a 404, kept a minute.
 *   not in a foreign   nothing inside <svg>, <math>, <template> or
 *   or inert place     <noscript>, and only <style> and classic <script>.
 *
 * Measured on merch, clothing and default (home, a product, the catalogue):
 * 87 to 93 KB less HTML on every page, 25 to 28 files, none asked for from
 * the network on a page change. The first frame after a tap on a slowed
 * phone moved by -190 to +190 ms on the median, inside the run to run noise
 * of that probe: the rest of each page's inline CSS is the store's own
 * settings (its :root values, each section's id) and stays inline.
 *
 * Identical blocks repeated within a page name the same file, so the
 * browser fetches and parses it once; they are not removed, because a rule
 * written twice wins twice in the cascade and a script written twice runs
 * twice.
 */
import { createHash } from "node:crypto"
import { THEME_BLOCKS } from "./theme-blocks-list"

export const THEME_BLOCK_PREFIX = "theme"
/* Smaller blocks cost more as a request than as bytes. */
export const THEME_BLOCK_MIN = 600

type Kind = "css" | "js"
type Entry = { kind: Kind; body: string; since: string }
const BLOCKS: Record<string, Entry> = THEME_BLOCKS

export const themeBlockHash = (body: string) => createHash("sha256").update(body).digest("hex").slice(0, 16)

/** The address of a listed block. */
export const themeBlockUrl = (hash: string, kind: Kind, base = "/api/site-theme/shared") => `${base}/${THEME_BLOCK_PREFIX}.${hash}.${kind}`

/** A listed block asked for by its name, or null: `theme.<16 hex>.<css|js>`. */
export function themeBlockFile(asked: string): { body: string; type: string } | null {
  const m = /^theme\.([0-9a-f]{16})\.(css|js)$/.exec(asked)
  if (!m) return null
  const e = BLOCKS[m[1]]
  if (!e || e.kind !== m[2]) return null
  return { body: e.body, type: e.kind === "css" ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8" }
}

/* The attributes a moved block may carry: none, an id (kept on the element that takes its place) or the bundle's mark. */
const MOVABLE_ATTRS = /^(?:\s+(?:id="[A-Za-z0-9_-]+"|data-storelib-bundle))*\s*$/
const RAW_TEXT = new Set(["script", "style", "textarea", "title", "xmp", "noembed", "noframes", "noscript", "iframe", "plaintext"])
const NESTED = new Set(["svg", "math", "template"])

/** The end of the tag that opens at `lt` (the index after its `>`), quotes respected, or -1. */
function tagEnd(html: string, lt: number): number {
  let q = ""
  for (let i = lt + 1; i < html.length; i++) {
    const c = html[i]
    if (q) { if (c === q) q = ""; continue }
    if (c === '"' || c === "'") q = c
    else if (c === ">") return i + 1
  }
  return -1
}

export interface Block {
  kind: Kind
  /* The block from its `<` to the end of its closing tag. */
  from: number
  to: number
  /* Its attributes as written (" id=\"x\""), and its content. */
  attrs: string
  body: string
}

/**
 * The page's <style> and classic <script> blocks that could be named by a
 * file: in a plain place (not inside <svg>, <math>, <template> or another
 * element read as text), with no attributes but an id or the bundle's
 * mark, and big enough. Read as the browser reads them: a tag inside a
 * script's text or a comment is not a tag.
 */
export function* movableBlocks(html: string): Generator<Block> {
  let foreign = 0
  let i = 0
  while (i < html.length) {
    const lt = html.indexOf("<", i)
    if (lt < 0) return
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4)
      i = end < 0 ? html.length : end + 3
      continue
    }
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)/.exec(html.slice(lt, lt + 40))
    if (!m) { i = lt + 1; continue }
    const end = tagEnd(html, lt)
    if (end < 0) return
    const name = m[2].toLowerCase()
    const closing = m[1] === "/"
    if (NESTED.has(name)) {
      if (closing) foreign = Math.max(0, foreign - 1)
      else if (!html.slice(lt, end).endsWith("/>")) foreign++
      i = end
      continue
    }
    if (closing || !RAW_TEXT.has(name)) { i = end; continue }
    const closer = new RegExp(`</${name}[\\s/>]`, "gi")
    closer.lastIndex = end
    const close = closer.exec(html)?.index ?? -1
    if (close < 0) return
    const closeEnd = html.indexOf(">", close) + 1
    if (closeEnd <= 0) return
    i = closeEnd
    if (foreign || (name !== "style" && name !== "script")) continue
    const attrs = html.slice(lt + 1 + name.length, end - 1)
    const body = html.slice(end, close)
    if (body.length < THEME_BLOCK_MIN || !MOVABLE_ATTRS.test(attrs)) continue
    yield { kind: name === "style" ? "css" : "js", from: lt, to: closeEnd, attrs, body }
  }
}

/** Whether a block is on the list, by its kind and its exact content. */
export function listedBlock(kind: Kind, body: string): string | null {
  const hash = themeBlockHash(body)
  return BLOCKS[hash]?.kind === kind ? hash : null
}

/**
 * A live page with the listed theme blocks named by their files. What is not
 * listed, or not in a plain place, is left as it is.
 */
export function withSharedThemeBlocks(html: string, base?: string): { html: string; moved: number; bytes: number } {
  const out: string[] = []
  let copied = 0
  let moved = 0
  let bytes = 0
  for (const b of movableBlocks(html)) {
    const hash = listedBlock(b.kind, b.body)
    if (!hash) continue
    const url = themeBlockUrl(hash, b.kind, base)
    const kept = b.attrs.trim() ? ` ${b.attrs.trim()}` : ""
    out.push(html.slice(copied, b.from), b.kind === "css" ? `<link rel="stylesheet" href="${url}"${kept} data-sl-shared>` : `<script src="${url}"${kept} data-sl-shared></script>`)
    copied = b.to
    moved++
    bytes += b.body.length
  }
  if (!moved) return { html, moved: 0, bytes: 0 }
  out.push(html.slice(copied))
  return { html: out.join(""), moved, bytes }
}

