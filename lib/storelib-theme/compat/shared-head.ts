/**
 * ===========================================================================
 *  STORELIB'S OWN HEAD CSS AND JS AS CACHED FILES, NOT IN EVERY PAGE (round 76)
 * ===========================================================================
 * The owner: "it just takes too much in a live website to navigate between
 * pages". Measured on the merch template (his BESTSHOPS) with
 * scripts/check-live-weight-r76.mjs: every live page was 530 to 670 KB of
 * HTML, and about 105 KB of it was the same on every page of every store,
 * Storelib's own fixes (./fix-head.ts, 78 KB: busy buttons 31 KB, shop calm
 * 12 KB, cover trim 10 KB, ...) and the head script's code
 * (./shims.ts HEAD_SHARED_JS, 21 KB). Sent inline, each page change
 * downloaded it again and the browser parsed and compiled it again before the
 * next page could be drawn.
 *
 * A live page opened as a document now names them as files instead, by the
 * hash of their content (/api/site-theme/shared/<name>.<hash>.<ext>, kept a
 * year, `immutable`): fetched on the first page, then taken from the
 * browser's cache, the stylesheet parsed once and the script compiled once
 * (Chromium keeps both for a cached file). They are the same for every
 * visitor and every store, nothing personal in them.
 *
 *   in the same place  the link and the script stand exactly where the run
 *                      stood, so the cascade and the order scripts run in are
 *                      as before: a stylesheet in <head> holds the first
 *                      paint, a plain <script src> runs before the body is
 *                      read, as the inline ones did.
 *   only an exact run  the page's head must hold the run byte for byte as
 *                      ./fix-head.ts writes it; anything else (a page drawn
 *                      by another deploy, a theme that wrote its own head
 *                      differently) is left inline, as before.
 *   the page's values  the head script's own values (the shop, the cart
 *   stay inline        count it was drawn with, the builder flag) stay in the
 *                      page, in a short script; the code that reads them is
 *                      the file.
 *   events module  the storefront events module a theme imports by name
 *                      (./shims.ts) is named by its file too, not written
 *                      into every page's import map as a data: address.
 *   any old hash       a page drawn before a deploy (held at the CDN for
 *                      minutes, kept in the back/forward cache) asks for the
 *                      old hash: it is answered with today's file, kept a
 *                      minute only (app/api/site-theme/shared).
 */
import { createHash } from "node:crypto"
import { STORELIB_FIX_HEAD } from "./fix-head"
import { HEAD_SHARED_JS, STANDARD_EVENTS_MODULE, standardEventsUrl } from "./shims"
import { bucketedSelectors } from "./selector-buckets"
import { themeBlockFile } from "./theme-blocks"

/** Where the files are served, on the website's own host (no new connection). */
export const SHARED_HEAD_PATH = "/api/site-theme/shared"

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 12)

/* The run split into its stylesheets and its scripts, in order; null when it holds anything but plain <style> and <script> blocks. */
function split(run: string): { css: string; js: string } | null {
  const css: string[] = []
  const js: string[] = []
  let rest = run
  for (const m of run.matchAll(/<(style|script)((?:\s+data-[a-z0-9-]+)*)>([\s\S]*?)<\/\1>/g)) {
    rest = rest.replace(m[0], "")
    if (m[1] === "style") css.push(m[3])
    /* Each script on its own as it was: one that throws does not stop the next. */
    else js.push(`try{${m[3]}\n}catch(e){}`)
  }
  return rest.trim() ? null : { css: css.join("\n"), js: js.join("\n") }
}

const parts = split(STORELIB_FIX_HEAD)
/* The head script's code, reading the values the page left for it (sharedHeadScript). */
const HEAD_JS = `(function(){var V=window.__slHead;if(!V)return;try{delete window.__slHead}catch(e){window.__slHead=void 0}var S=V.S,EDITING=V.EDITING,SID=V.SID,CART_AT_DRAW=V.CART_AT_DRAW;${HEAD_SHARED_JS}})();`

type File = { body: string; type: string; hash: string }
const FILES: Record<string, File> = {}
const add = (name: string, ext: "css" | "js", body: string) => {
  FILES[`${name}.${ext}`] = { body, type: ext === "css" ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8", hash: hash(body) }
}
if (parts) {
  /* Its selectors written as the theme's are, each tried only on the elements it can match (./selector-buckets.ts). */
  add("fixes", "css", bucketedSelectors(parts.css))
  add("fixes", "js", parts.js)
}
add("head", "js", HEAD_JS)
/* The storefront events module a theme imports by name (./shims.ts), 10 KB in a data: address in every page's import map. */
add("events", "js", STANDARD_EVENTS_MODULE)

/** The address of one shared file: its name, its content's hash, its kind. */
export function sharedHeadUrl(file: "fixes.css" | "fixes.js" | "head.js" | "events.js"): string | null {
  const f = FILES[file]
  if (!f) return null
  const dot = file.lastIndexOf(".")
  return `${SHARED_HEAD_PATH}/${file.slice(0, dot)}.${f.hash}${file.slice(dot)}`
}

/**
 * The file asked for at `/api/site-theme/shared/<name>.<hash>.<ext>`: its
 * body, its type and whether the hash is today's (kept a year) or not (kept
 * a minute). Null for any other name.
 */
export function sharedHeadFile(asked: string): { body: string; type: string; current: boolean } | null {
  /* A block of the theme's own (./theme-blocks.ts, round 78): named by its exact content, always current. */
  const block = themeBlockFile(asked)
  if (block) return { ...block, current: true }
  const m = /^([a-z]+)\.([0-9a-f]{12})\.(css|js)$/.exec(asked)
  if (!m) return null
  const f = FILES[`${m[1]}.${m[3]}`]
  return f ? { body: f.body, type: f.type, current: f.hash === m[2] } : null
}

/** The cache a shared file is sent with: a year for today's hash, a minute for another. */
export function sharedHeadCache(current: boolean): string {
  return current ? "public, max-age=31536000, immutable" : "public, max-age=60"
}

const HEAD_OPEN = "<script data-storelib-head>(function(){var d="
const HEAD_TAIL = `${HEAD_SHARED_JS}})();</script>`

/**
 * A live page with Storelib's own head as the two files and one script
 * above. What is not exactly as drawn by this deploy is left as it is.
 */
export function withSharedHead(html: string): { html: string; fixes: boolean; head: boolean } {
  let out = html
  let fixes = false
  let head = false
  const end = out.search(/<\/head>/i)
  const cssUrl = sharedHeadUrl("fixes.css")
  const jsUrl = sharedHeadUrl("fixes.js")
  const at = out.indexOf(STORELIB_FIX_HEAD)
  if (cssUrl && jsUrl && at >= 0 && (end < 0 || at < end)) {
    out = `${out.slice(0, at)}<link rel="stylesheet" href="${cssUrl}" data-sl-shared><script src="${jsUrl}" data-sl-shared></script>${out.slice(at + STORELIB_FIX_HEAD.length)}`
    fixes = true
  }
  const open = out.indexOf(HEAD_OPEN)
  const headUrl = sharedHeadUrl("head.js")
  if (headUrl && open >= 0) {
    const close = out.indexOf("</script>", open)
    const tail = close >= 0 ? close + "</script>".length - HEAD_TAIL.length : -1
    if (tail > open && out.startsWith(HEAD_TAIL, tail)) {
      out = `${out.slice(0, tail)}window.__slHead={S:S,EDITING:EDITING,SID:SID,CART_AT_DRAW:CART_AT_DRAW}})();</script><script src="${headUrl}" data-sl-shared></script>${out.slice(tail + HEAD_TAIL.length)}`
      head = true
    }
  }
  /* The events module by address: fetched when a theme imports it, then cached, instead of 10 KB of every page's import map. */
  const eventsUrl = sharedHeadUrl("events.js")
  const inline = standardEventsUrl()
  if (eventsUrl && out.includes(inline)) out = out.split(inline).join(eventsUrl)
  return { html: out, fixes, head }
}
