/**
 * Round 75, the owner, after round 74: "the blocks new that I add or
 * settings or whatever things are bugging, fully fix ... across all themes".
 * Their screenshot: a product page in the editor with a 24px chevron drawn
 * 500px wide and a seal icon 450px wide, each a rule of a stylesheet that no
 * longer applied.
 *
 * Materia's layout keeps one live copy of each stylesheet a page links more
 * than once and switches the others off. Chrome drops the load of a link
 * switched off before it loaded and fetches a link switched back on again.
 * When a section holding the live copy was drawn again while another
 * section further down linked the same file:
 *
 *   installed   (the layout stores installed before round 74) switched the
 *               never-loaded copy further down back on and the new one off:
 *               no copy applied (scripts/check-sheet-copies-r75.mjs: 1264px)
 *   round 74    put such a copy back as a fresh one, which is one more copy
 *               arriving, put back fresh in its turn: the page never left
 *               that loop (the same check: the tab hung)
 *
 * What is held here, without a browser, on a model of a page with three
 * sections linking one stylesheet whose links behave as Chrome's do:
 *
 *   model      the two old scripts fail on it as they did in Chromium (so
 *              the model is the one that shows the bug)
 *   script     round 75's never leaves the page without the stylesheet, in
 *              the same frame as each change, keeps one live copy once they
 *              have loaded, never switches a link off, and settles
 *   served     every installed copy of the script, whichever round it is
 *              from, is served as round 75's (theme.ts renderDocument), and
 *              the theme's own layout carries the same text
 *
 *   node <runner> tests/theme-blocks-safe-r75.test.ts
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { SHEET_COPIES_SCRIPT, withSheetCopiesFix } from "../lib/storelib-theme/compat/sheet-copies"
import { materiaLayout } from "./_materia-layout"
import { THEME_BLOCKS_FIX_CSS } from "../lib/storelib-theme/compat/theme-blocks-fix"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 1400)}` : ""}`) }
}

/* The script as stores installed it before round 74 (layout/theme.liquid at ea1a73306), and as round 74 shipped it (188d68547). */
const INSTALLED = `<script>(function(){if(!window.MutationObserver)return;var reg={};
function key(l){return l.rel==='stylesheet'&&l.getAttribute('href')?l.getAttribute('href').replace(/^https?:/,''):''}
function sync(k){var a=reg[k],keep=null,i,l;if(!a)return;for(i=a.length-1;i>=0;i--)if(!a[i].isConnected)a.splice(i,1);if(!a.length){delete reg[k];return}
for(i=0;i<a.length;i++){l=a[i];if(l.media!=='print'){keep=l;break}}keep=keep||a[0];for(i=0;i<a.length;i++){l=a[i];if(l===keep){if(l.__mtDup){l.__mtDup=0;l.disabled=false}}else if(!l.disabled){l.__mtDup=1;l.disabled=true}}}
function add(l,dirty){var k=key(l);if(!k)return;var a=reg[k]||(reg[k]=[]);if(a.indexOf(l)<0)a.push(l);if(a.length>1)dirty[k]=1}
function walk(n,dirty,added){if(n.nodeType!==1)return;if(n.tagName==='LINK'){if(added)add(n,dirty);else{var k=key(n);if(reg[k])dirty[k]=1}return}
if(n.getElementsByTagName){var ls=n.getElementsByTagName('link');for(var i=0;i<ls.length;i++){if(added)add(ls[i],dirty);else{var k2=key(ls[i]);if(reg[k2])dirty[k2]=1}}}}
new MutationObserver(function(recs){var dirty={},i,j,r;for(i=0;i<recs.length;i++){r=recs[i];for(j=0;j<r.addedNodes.length;j++)walk(r.addedNodes[j],dirty,true);for(j=0;j<r.removedNodes.length;j++)walk(r.removedNodes[j],dirty,false)}
for(var k in dirty)sync(k)}).observe(document.documentElement,{childList:true,subtree:true})})();</script>`
const ROUND_74 = `<script>(function(){if(!window.MutationObserver)return;var reg={};
function key(l){return l.rel==='stylesheet'&&!l.hasAttribute('data-sl')&&l.getAttribute('href')?l.getAttribute('href').replace(/^https?:/,''):''}
function sync(k){var a=reg[k],keep=null,i,l;if(!a)return;for(i=a.length-1;i>=0;i--)if(!a[i].isConnected)a.splice(i,1);if(!a.length){delete reg[k];return}
for(i=0;i<a.length;i++){l=a[i];if(l.media!=='print'){keep=l;break}}keep=keep||a[0];for(i=0;i<a.length;i++){l=a[i];if(l===keep){if(l.__mtDup===2){var c=l.cloneNode();c.removeAttribute('disabled');l.replaceWith(c)}else if(l.__mtDup){l.__mtDup=0;l.disabled=false}}else if(!l.disabled){l.__mtDup=l.sheet?1:2;l.disabled=true}}}
function add(l,dirty){var k=key(l);if(!k)return;var a=reg[k]||(reg[k]=[]);if(a.indexOf(l)<0)a.push(l);if(a.length>1)dirty[k]=1}
function walk(n,dirty,added){if(n.nodeType!==1)return;if(n.tagName==='LINK'){if(added)add(n,dirty);else{var k=key(n);if(reg[k])dirty[k]=1}return}
if(n.getElementsByTagName){var ls=n.getElementsByTagName('link');for(var i=0;i<ls.length;i++){if(added)add(ls[i],dirty);else{var k2=key(ls[i]);if(reg[k2])dirty[k2]=1}}}}
new MutationObserver(function(recs){var dirty={},i,j,r;for(i=0;i<recs.length;i++){r=recs[i];for(j=0;j<r.addedNodes.length;j++)walk(r.addedNodes[j],dirty,true);for(j=0;j<r.removedNodes.length;j++)walk(r.removedNodes[j],dirty,false)}
for(var k in dirty)sync(k)}).observe(document.documentElement,{childList:true,subtree:true})})();</script>`

/*
  ─── A page, modelled ───────────────────────────────────────────────────
  A link's sheet is there once it has loaded and while it is on. Switched
  off before it loaded, it never loads (Chrome). Switched off after, its
  sheet is gone; switched back on, it is fetched again (applies only after
  the next load). Its sheet's own disabled takes it out of the cascade and
  back at once. Mutation records are delivered as the browser delivers them,
  until none are left (a script that keeps adding records loops: counted).
*/
type Sheet = { disabled: boolean }
class Link {
  nodeType = 1
  tagName = "LINK"
  rel = "stylesheet"
  media = "all"
  isConnected = true
  loaded = false
  dropped = false
  refetch = false
  off = false
  everOff = false
  own: Sheet = { disabled: false }
  listeners: Record<string, (() => void)[]> = {};
  [k: string]: unknown
  constructor(public href: string, public page: Page, public where: string) {}
  get sheet(): Sheet | null { return this.loaded && !this.off && !this.refetch ? this.own : null }
  get disabled() { return this.off }
  set disabled(v: boolean) {
    if (v) { this.everOff = true; if (!this.loaded) this.dropped = true }
    else if (this.off && this.loaded) this.refetch = true
    this.off = v
  }
  getAttribute(n: string) { return n === "href" ? this.href : null }
  hasAttribute() { return false }
  removeAttribute(n: string) { if (n === "disabled") this.disabled = false }
  addEventListener(t: string, f: () => void) { (this.listeners[t] ??= []).push(f) }
  cloneNode() { return new Link(this.href, this.page, this.where) }
  replaceWith(c: Link) { this.isConnected = false; this.page.links.splice(this.page.links.indexOf(this), 1, c); this.page.record([c], [this]) }
  /* The network answers. */
  arrive() {
    if (!this.isConnected) return
    if (this.refetch) { this.refetch = false; this.fire("load"); return }
    if (this.loaded || this.dropped || this.off) return
    this.loaded = true
    this.fire("load")
  }
  fire(t: string) { for (const f of this.listeners[t] ?? []) f.call(this) }
}
class Page {
  links: Link[] = []
  queue: { addedNodes: Link[]; removedNodes: Link[] }[] = []
  observer: ((recs: unknown[]) => void) | null = null
  rounds = 0
  looped = false
  record(added: Link[], removed: Link[]) { this.queue.push({ addedNodes: added, removedNodes: removed }) }
  /* The microtasks after a change: every record delivered, and what the callback adds delivered in turn. */
  flush() {
    let n = 0
    while (this.queue.length && this.observer) {
      if (++n > 500) { this.looped = true; this.queue = []; return }
      const recs = this.queue.splice(0)
      this.observer(recs)
    }
    this.rounds += n
  }
  /* What is drawn: is any copy of the stylesheet in the cascade? */
  applied() { return this.links.some((l) => l.isConnected && l.sheet && !l.sheet.disabled) }
  live() { return this.links.filter((l) => l.isConnected && l.sheet && !l.sheet.disabled).length }
}
function run(script: string) {
  const page = new Page()
  const code = script.replace(/^\s*<script>/, "").replace(/<\/script>\s*$/, "")
  const win = { MutationObserver: true }
  class MO { constructor(cb: (r: unknown[]) => void) { page.observer = cb } observe() {} }
  new Function("window", "document", "MutationObserver", code)(win, { documentElement: {} }, MO)
  return page
}
/* Three sections link one stylesheet, as parsed: then each copy arrives from the network. Then section `which` is drawn again (its copy out, a new copy in), and its copy arrives. */
function scenario(script: string, swaps: number[]) {
  const page = run(script)
  const out = { appliedAfterLoad: false, gaps: [] as string[], looped: false, liveAtEnd: 0, linkSwitchedOffBeforeLoad: false, everOff: false }
  for (const where of ["s1", "s2", "s3"]) { const l = new Link("/a.css", page, where); page.links.push(l); page.record([l], []); page.flush() }
  for (const l of [...page.links]) { l.arrive(); page.flush() }
  out.appliedAfterLoad = page.applied()
  for (const i of swaps) {
    const where = `s${i}`
    const old = page.links.find((l) => l.where === where && l.isConnected)!
    const next = new Link("/a.css", page, where)
    old.isConnected = false
    page.links.splice(page.links.indexOf(old), 1, next)
    page.record([next], [old])
    page.flush()
    if (page.looped) { out.looped = true; break }
    if (!page.applied()) out.gaps.push(`${where} drawn again: no copy applies in that frame`)
    for (const l of [...page.links]) { l.arrive(); page.flush() }
    if (!page.applied()) out.gaps.push(`${where} drawn again: no copy applies once every copy has answered`)
  }
  out.liveAtEnd = page.live()
  out.linkSwitchedOffBeforeLoad = page.links.some((l) => l.dropped)
  out.everOff = page.links.some((l) => l.everOff)
  return out
}

console.log("\nmodel (the scripts stores have)\n")
{
  const installed = scenario(INSTALLED, [1])
  check("the script installed before round 74 leaves no copy applied after the first section is drawn again (the giant icons)", installed.gaps.some((g) => /once every copy/.test(g)), installed)
  const r74 = scenario(ROUND_74, [1])
  check("round 74's never settles (each copy put back fresh is another copy arriving)", r74.looped, r74)
}

console.log("\nscript (round 75)\n")
{
  for (const swaps of [[1], [2], [3], [1, 1, 2, 1, 3, 3, 1], [3, 2, 1, 2, 3]]) {
    const r = scenario(SHEET_COPIES_SCRIPT, swaps)
    check(`sections ${swaps.join(", ")} drawn again: the stylesheet applies in every frame, one live copy at the end, no link switched off`, r.appliedAfterLoad && !r.looped && !r.gaps.length && r.liveAtEnd === 1 && !r.everOff, r)
  }
  const page = run(SHEET_COPIES_SCRIPT)
  const a = new Link("/b.css", page, "s1"), b = new Link("/b.css", page, "s2")
  page.links.push(a, b); page.record([a, b], []); page.flush()
  check("copies still loading are both left on (none is switched off before it has loaded)", !a.everOff && !b.everOff && !a.own.disabled && !b.own.disabled)
  b.arrive(); page.flush(); a.arrive(); page.flush()
  check("once both have loaded, one of them is live", page.live() === 1)
  const print = new Link("/c.css", page, "s1"); print.media = "print"
  const all = new Link("/c.css", page, "s2")
  page.links.push(print, all); page.record([print, all], []); page.flush(); print.arrive(); page.flush(); all.arrive(); page.flush()
  check("a copy loading with media=print (a deferred stylesheet) is never the live one while another is", !all.own.disabled)
  check("the script only changes a sheet's disabled: it never adds or takes away an element (so it cannot set itself off)", !/replaceWith|cloneNode|appendChild|insertBefore|\.remove\(/.test(SHEET_COPIES_SCRIPT))
  check("and leaves the builder's own copies (data-sl) alone", SHEET_COPIES_SCRIPT.includes("!l.hasAttribute('data-sl')"))
}

console.log("\nserved\n")
{
  const page = (script: string) => `<!doctype html><html><head><meta charset="utf-8">\n    ${script}\n<link rel="stylesheet" href="/x.css"></head><body></body></html>`
  for (const [name, script] of [["installed before round 74", INSTALLED], ["round 74", ROUND_74], ["round 75", SHEET_COPIES_SCRIPT]] as const) {
    const out = withSheetCopiesFix(page(script))
    check(`a layout with the script as ${name} is served with round 75's`, out === page(SHEET_COPIES_SCRIPT), out.slice(0, 300))
  }
  check("a page without it is served as it is", withSheetCopiesFix("<html><head><script>(function(){})()</script></head></html>") === "<html><head><script>(function(){})()</script></head></html>")
  const theme = readFileSync(join("lib", "storelib-theme", "compat", "theme.ts"), "utf8")
  const doc = theme.slice(theme.indexOf("renderDocument(ctx: Ctx"), theme.indexOf("layoutShell(ctx: Ctx)"))
  check("every page an installed theme draws, live and in the canvas, goes through it (renderDocument)", /html = withSheetCopiesFix\(html\)/.test(doc))
  /* Round 75: the owner's export moved the script to snippets/head-guards.liquid; the layout is read as drawn. */
  const layout = materiaLayout()
  check("Materia's own layout carries the same script, word for word", layout.includes(SHEET_COPIES_SCRIPT))
  check("and no other copy of it", (layout.match(/__mtDup/g) ?? []).length === (SHEET_COPIES_SCRIPT.match(/__mtDup/g) ?? []).length)
}

console.log("\nsettings that put a section past the window (scripts/check-blocks-r75.mjs)\n")
{
  const theme = readFileSync(join("lib", "storelib-theme", "compat", "theme.ts"), "utf8")
  const doc = theme.slice(theme.indexOf("renderDocument(ctx: Ctx"), theme.indexOf("layoutShell(ctx: Ctx)"))
  check("every page an installed theme draws carries the round 75 section fixes in its head", /\$\{THEME_BLOCKS_FIX_HEAD\}<\/head>/.test(doc))
  check("Collection list at Full width: the finger-scrolled row stays inside a phone's window (installed and new files)", /\[data-width='full_width'\] \.free-scroll\{margin-left:0;margin-right:0\}/.test(THEME_BLOCKS_FIX_CSS) && /\[data-width='full_width'\] \.free-scroll \{ margin-left: 0; margin-right: 0; \}/.test(readFileSync(join("theme-packages", "materia", "base", "sections", "collection-list.liquid"), "utf8")))
  check("Collection and image list, picture on the left: the list moves toward the picture, not out of the window", /\.cnl\[data-image-left\] \.cnl__list\{transform:translateX\(calc\(-1 \* var\(--cl-desktop_menu_offset/.test(THEME_BLOCKS_FIX_CSS) && /\.cnl\[data-image-left\] \.cnl__list \{[^}]*translateX\(calc\(-1 \* var\(--cl-desktop_menu_offset\)\)\)/.test(readFileSync(join("theme-packages", "materia", "base", "assets", "section-collectionnlist.css"), "utf8")))
}

{
  check("Main product's gallery as a grid or stacked on a phone stays in its column (installed and new files)", /\.sec__featured-product media-gallery \.grid_scroll\{margin-left:0;margin-right:0;padding-left:0;padding-right:0/.test(THEME_BLOCKS_FIX_CSS) && /\.sec__featured-product media-gallery \.grid_scroll \{ margin-left: 0; margin-right: 0; padding-left: 0; padding-right: 0;/.test(readFileSync(join("theme-packages", "materia", "base", "assets", "main-product.css"), "utf8")))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
