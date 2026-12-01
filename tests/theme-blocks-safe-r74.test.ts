/**
 * Round 74, the owner: "when I add certain blocks or certain things it bugs
 * the whole theme". Their screenshot was Main product in the editor after
 * Add block: an accordion's 24px chevron drawn hundreds of pixels wide, the
 * size guide's ruler and a bag icon blown up, the buy row out of its grid.
 * Each of those is styled by one stylesheet (product-page-ui.css), and the
 * canvas had switched it off: Materia's layout keeps one live copy of each
 * stylesheet and switches the rest off, and the copy the canvas keeps in
 * the head while it redraws a section was switched off before it loaded,
 * which Chrome never recovers from. What can be held without a browser:
 *
 *   bridge     the canvas's kept copy is not one the theme counts or can
 *              switch off, and a redrawn section keeps its own <link>s, so
 *              its rules stay after its own <style> as on the live page
 *   layout     Materia's one-copy script leaves the builder's copies alone
 *              and puts back as a fresh one a copy it switched off before it
 *              had loaded
 *   one sheet  a section that draws product-page-ui's accordion (details.mt-acc,
 *              in its own file or a snippet it renders) links that stylesheet
 *              itself (Featured product 2's FAQ and Trust panel did not)
 *   declared   every theme asset a section, block, snippet or the layout
 *              names by asset_url is a file in assets/
 *   icons      every inline <svg> drawn from a small viewBox (an icon's) in
 *              Materia's sections, snippets and blocks is given a size: its
 *              own width or height, or a stylesheet rule on its class or on
 *              an element around it (in its file, or around every place the
 *              snippet holding it is rendered), so none grows to the width
 *              of its column when its stylesheet is late
 *
 * scripts/check-blocks-r74.mjs is the browser half: every block every
 * section offers, added as Add block adds it, live and in the canvas,
 * measured at 1440 and 390.
 *
 *   node <runner> tests/theme-blocks-safe-r74.test.ts
 */
import { existsSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { CANVAS_BRIDGE } from "../lib/storelib-theme/compat/canvas-bridge"
import { materiaLayout } from "./_materia-layout"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${label}`) }
  else { failed++; console.log(`  FAIL  ${label}${detail !== undefined ? `\n        ${JSON.stringify(detail).slice(0, 1400)}` : ""}`) }
}

const BASE = join("theme-packages", "materia", "base")
const read = (p: string) => readFileSync(p, "utf8")
const liquidFiles = ["sections", "snippets", "blocks", "layout"].flatMap((d) => (existsSync(join(BASE, d)) ? readdirSync(join(BASE, d)).filter((f) => f.endsWith(".liquid")).map((f) => `${d}/${f}`) : []))
const source = new Map(liquidFiles.map((f) => [f, read(join(BASE, f))]))
const assets = new Set(readdirSync(join(BASE, "assets")))

console.log("\nbridge\n")
{
  const keep = CANVAS_BRIDGE.slice(CANVAS_BRIDGE.indexOf("var keep = function (href, text)"), CANVAS_BRIDGE.indexOf("A SLIDER DRAWN AGAIN"))
  check("the kept copy's rel reads as something else to a script (the theme does not count it)", /Object\.defineProperty\(l, "rel", \{[^}]*get: function \(\) \{ return "storelib-kept"; \}/.test(keep), keep.slice(0, 400))
  check("and a write to its disabled is ignored (the theme cannot switch it off)", /Object\.defineProperty\(l, "disabled", \{[^}]*get: function \(\) \{ return false; \}, set: function \(\) \{\}/.test(keep))
  const swap = CANVAS_BRIDGE.slice(CANVAS_BRIDGE.indexOf("var swap = function (id, html, prev)"), CANVAS_BRIDGE.indexOf("A VALUE CHANGED IS CHANGED WHERE IT IS"))
  check("a section drawn again keeps its own stylesheet links (kept in the head as well, not instead)", swap.includes("return keep(l.href);") && !/links\.forEach\(function \(l\) \{ l\.remove\(\); \}\)/.test(swap), swap.slice(0, 300))
  const fresh = CANVAS_BRIDGE.slice(CANVAS_BRIDGE.indexOf("var fresh = function (html, sheets)"), CANVAS_BRIDGE.indexOf("A SECTION ADDED ARRIVES WITH ITS STYLES"))
  check("so does a section new to the page", fresh.includes("keep(l.href, sheets") && !fresh.includes("l.remove()"), fresh)
}

console.log("\nlayout\n")
{
  /* Round 75: the export moved the script to snippets/head-guards.liquid; the layout is read as drawn. */
  const layout = materiaLayout()
  const script = layout.slice(layout.indexOf("var reg={};"), layout.indexOf("observe(document.documentElement"))
  check("the one-copy script is there", script.length > 200)
  check("it leaves the builder's own copies (data-sl) alone", /function key\(l\)\{return l\.rel==='stylesheet'&&!l\.hasAttribute\('data-sl'\)/.test(script), script.slice(0, 200))
  check("a copy switched off before it loaded is marked so (2), one switched off after (1)", script.includes("l.__mtDup=l.sheet?1:2;l.disabled=true"))
  check("and is put back as a fresh copy when it becomes the live one, not switched back on", script.includes("if(l.__mtDup===2){var c=l.cloneNode();c.removeAttribute('disabled');l.replaceWith(c)}"))
}

/* What each file renders, by snippet name, followed through snippets. */
const renders = (text: string) => [...text.matchAll(/\b(?:render|include)\s+'([\w-]+)'/g)].map((m) => m[1])
const reach = (file: string, seen = new Set<string>()): Set<string> => {
  if (seen.has(file)) return seen
  seen.add(file)
  for (const name of renders(source.get(file) ?? "")) if (source.has(`snippets/${name}.liquid`)) reach(`snippets/${name}.liquid`, seen)
  return seen
}

console.log("\none sheet\n")
{
  const links = (f: string) => /'product-page-ui\.css'\s*\|\s*asset_url\s*\|\s*stylesheet_tag/.test(source.get(f) ?? "")
  /* Its own copy of the accordion's look, in its file or a stylesheet it links (the cart page's section-main-cart-items.css). */
  const sizesChev = (text: string) => /\.mt-acc__chev\s*\{[^}]*\bwidth\s*:/.test(text)
  const own = (f: string) => {
    const text = source.get(f) ?? ""
    return sizesChev(text) || [...text.matchAll(/'([\w.-]+\.css)'\s*\|\s*asset_url/g)].some((m) => assets.has(m[1]) && sizesChev(read(join(BASE, "assets", m[1]))))
  }
  const missing: string[] = []
  let drawing = 0
  for (const f of liquidFiles.filter((x) => x.startsWith("sections/"))) {
    const all = reach(f)
    if (![...all].some((x) => /class="mt-acc__chev"/.test(source.get(x) ?? ""))) continue
    drawing++
    if (![...all].some(links) && !own(f)) missing.push(f)
  }
  check(`every section that draws the accordion links product-page-ui.css or styles it itself (${drawing} sections)`, drawing >= 4 && missing.length === 0, missing)
  const fp2 = source.get("sections/featured-product2.liquid") ?? ""
  check("Featured product 2 links it when it has a FAQ or a Trust panel block", /b\.type == 'trust_panel' or b\.type == 'faq' -%\}\{\{ 'product-page-ui\.css' \| asset_url \| stylesheet_tag \}\}/.test(fp2))
}

console.log("\ndeclared\n")
{
  const missing: string[] = []
  let named = 0
  for (const [f, text] of source) {
    /* A literal name piped straight to asset_url; a name put together (append) is not a file name. */
    for (const m of text.matchAll(/(?<!append:\s*|prepend:\s*)'([A-Za-z0-9_.-]+\.(?:css|js|svg|png|jpe?g|webp|gif|woff2?|json))'\s*\|\s*asset_url/g)) {
      named++
      if (!assets.has(m[1]) && !assets.has(`${m[1]}.liquid`)) missing.push(`${f}: ${m[1]}`)
    }
  }
  check(`every asset named by asset_url is in assets/ (${named} names)`, named > 400 && missing.length === 0, missing)
}

console.log("\nicons\n")
{
  /* Rules that set a width or a height: the classes of what they size, and the classes an `svg` they size sits under. */
  const strip = (s: string) => s.replace(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}/g, "x")
  const css: string[] = [...assets].filter((a) => /\.css(\.liquid)?$/.test(a)).map((a) => read(join(BASE, "assets", a)))
  for (const text of source.values()) for (const m of text.matchAll(/(?:<style\b[^>]*>|\{%-?\s*(?:style|stylesheet)\s*-?%\})([\s\S]*?)(?:<\/style>|\{%-?\s*end(?:style|stylesheet)\s*-?%\})/g)) css.push(m[1])
  const sizedSelf = new Set<string>()
  const sizedUnder = new Set<string>()
  const classesIn = (s: string) => [...s.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)].map((c) => c[1])
  for (const sheet of css) {
    for (const m of strip(sheet).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/(^|[;\s{])(width|height|inline-size|block-size)\s*:/.test(m[2])) continue
      for (const sel of m[1].split(",")) {
        const parts = sel.trim().split(/\s*[>+~]\s*|\s+/).filter(Boolean)
        const last = parts[parts.length - 1] ?? ""
        for (const c of classesIn(last)) sizedSelf.add(c)
        if (/(^|[^\w-])svg\b|^\*$/.test(last)) for (const p of parts.slice(0, -1)) for (const c of classesIn(p)) sizedUnder.add(c)
      }
    }
  }
  /* A class written with Liquid in it (`lod-nav-{{ block.id }}`, `{{ p }}__benefit-icon`) matches a rule's class that starts or ends the same. */
  const has = (set: Set<string>, c: string) => set.has(c) || (/-$/.test(c) && [...set].some((x) => x.startsWith(c))) || (/^[-_]/.test(c) && [...set].some((x) => x.endsWith(c)))
  const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr", "path", "circle", "rect", "line", "polyline", "polygon", "ellipse", "use", "stop"])
  /* box: the element has a width of its own (a class a rule sizes, or its style), which an svg inside it with no size of its own fills and no more. */
  type Frame = { tag: string; cls: string[]; box: boolean }
  const boxed = (stack: Frame[]) => stack.slice(-2).some((f) => f.box)
  type Svg = { file: string; line: number; cls: string[]; stack: Frame[]; sized: boolean; small: boolean; held?: string }
  const svgs: Svg[] = []
  const calls = new Map<string, { file: string; stack: Frame[]; params: string }[]>()
  const printed = new Map<string, boolean[]>()
  const aliases = new Map<string, string[]>()
  const classOf = (attrs: string) => (attrs.match(/\bclass\s*=\s*"([^"]*)"/)?.[1] ?? attrs.match(/\bclass\s*=\s*'([^']*)'/)?.[1] ?? "").replace(/\{\{[\s\S]*?\}\}/g, "").replace(/\{%[\s\S]*?%\}/g, " ").split(/\s+/).filter(Boolean)
  for (const [file, raw] of source) {
    /* Comments, schema, scripts and styles out, line numbers kept. */
    const text = raw.replace(/\{%-?\s*(comment|doc|schema|javascript|style|stylesheet)\s*-?%\}[\s\S]*?\{%-?\s*end\1\s*-?%\}/g, (m) => m.replace(/[^\n]/g, " ")).replace(/<(script|style)\b[\s\S]*?<\/\1>/g, (m) => m.replace(/[^\n]/g, " "))
    /* Liquid variables the file fills with a width or a height to write into a tag (benefits-icon's attrs). */
    const sizedVars = new Set([...raw.matchAll(/assign\s+(\w+)\s*=[^\n]*\b(?:width|height)=/g), ...raw.matchAll(/capture\s+(\w+)\s*-?%\}[^]*?\b(?:width|height)=[^]*?endcapture/g)].map((m) => m[1]))
    /* An svg written into a variable (capture, or assign of a string) is drawn where the variable is printed. */
    /* Captures paired as they nest (round 75: the owner's inlined blocks capture the whole block, with the icon captures inside). */
    const captures: { name: string; from: number; to: number }[] = []
    const open: { name: string; from: number }[] = []
    for (const c of text.matchAll(/\{%-?\s*(capture\s+(\w+)|endcapture)\s*-?%\}/g)) {
      if (c[2]) open.push({ name: c[2], from: c.index ?? 0 })
      else { const o = open.pop(); if (o) captures.push({ ...o, to: (c.index ?? 0) + c[0].length }) }
    }
    const heldIn = [...captures, ...[...text.matchAll(/assign\s+(\w+)\s*=\s*'<svg[^']*'/g)].map((h) => ({ name: h[1], from: h.index ?? 0, to: (h.index ?? 0) + h[0].length }))]
    /* Round 75: a held icon copied to another variable (`assign icon_svg = bs.icon_svg_custom | default: preset_svg`, the owner's inlined Modern collapsible row) is drawn where that one is printed. */
    for (const h of heldIn) for (const a of text.matchAll(/assign\s+(\w+)\s*=([^\n%]*)/g)) if (a[1] !== h.name && new RegExp(`\\b${h.name}\\b`).test(a[2])) aliases.set(`${file}#${h.name}`, [...(aliases.get(`${file}#${h.name}`) ?? []), `${file}#${a[1]}`])
    const stack: Frame[] = []
    for (const m of text.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:[^>"'{]|"[^"]*"|'[^']*'|\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}|\{)*)>|\{%-?\s*render\s+'([\w-]+)'([\s\S]*?)-?%\}|\{\{-?\s*(\w+)\s*(?:\|[^}]*)?-?\}\}/g)) {
      if (m[6]) {
        const key = `${file}#${m[6]}`
        const list = printed.get(key) ?? []
        list.push(stack.some((f) => f.cls.some((c) => has(sizedUnder, c))) || boxed(stack))
        printed.set(key, list)
        continue
      }
      if (m[4]) {
        const list = calls.get(m[4]) ?? []
        list.push({ file, stack: [...stack], params: m[5] ?? "" })
        calls.set(m[4], list)
        continue
      }
      const [, close, tagRaw, attrs = ""] = m
      const tag = tagRaw.toLowerCase()
      if (close) { const i = stack.map((s) => s.tag).lastIndexOf(tag); if (i >= 0) stack.length = i; continue }
      const cls = classOf(attrs)
      if (tag === "svg" && !stack.some((s) => s.tag === "svg")) {
        const vb = attrs.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i)
        const small = !vb || (+vb[1] <= 64 && +vb[2] <= 64)
        const own = /\b(width|height)\s*=/.test(attrs) || /style\s*=\s*["'][^"']*\b(width|height)\s*:/.test(attrs) || [...attrs.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].some((v) => sizedVars.has(v[1]))
        /* Not drawn: a sprite of <symbol>s, or hidden. Or a placeholder picture, which fills the frame of the picture it stands for by design. */
        if (/(^|\s)hidden(\s|=|$)|display\s*:\s*none|\bdata-ph\b|placeholder/.test(attrs) || cls.includes("hidden")) { stack.push({ tag, cls, box: false }); continue }
        /* The innermost: a capture inside another (the owner's inlined blocks wrap all in pib_out) holds it (round 75). */
        const held = heldIn.filter((h) => (m.index ?? 0) >= h.from && (m.index ?? 0) < h.to).sort((a, b) => b.from - a.from)[0]
        /* Code that reads or builds a tag in a Liquid string ('<svg' | split, a placeholder put together piece by piece), not a drawn one. */
        if (!held && /['"]/.test(text[(m.index ?? 0) - 1] ?? "")) { stack.push({ tag, cls, box: false }); continue }
        svgs.push({ file, line: raw.slice(0, m.index).split("\n").length, cls, stack: [...stack], small, held: held ? `${file}#${held.name}` : undefined, sized: own || cls.some((c) => has(sizedSelf, c)) || stack.some((s) => s.cls.some((c) => has(sizedUnder, c))) || boxed(stack) })
      }
      if (!VOID.has(tag) && !/\/\s*$/.test(attrs)) stack.push({ tag, cls, box: cls.some((c) => has(sizedSelf, c)) || /style\s*=\s*["'][^"']*\bwidth\s*:/.test(attrs) || /\bwidth\s*=/.test(attrs) })
    }
  }
  /* A snippet's svg at its top is sized where it is rendered: around every place, or by what the place passes (a size, attributes, a class). */
  const sizedWhereRendered = (snippet: string, seen = new Set<string>()): boolean => {
    if (seen.has(snippet)) return true
    seen.add(snippet)
    const at = calls.get(snippet) ?? []
    const ok = (c: { file: string; stack: Frame[]; params: string }): boolean => {
      if (/\b(size|width|attrs|icon_class)\s*:/.test(c.params)) return true
      const cm = c.params.match(/\bclass\s*:\s*'([^']*)'/)
      if (cm && cm[1].split(/\s+/).some((x) => has(sizedSelf, x))) return true
      if (c.stack.some((s) => s.cls.some((x) => has(sizedUnder, x))) || boxed(c.stack)) return true
      /* Rendered at the top of another snippet: sized where that one is rendered. */
      return !c.stack.length && c.file.startsWith("snippets/") && sizedWhereRendered(c.file.replace(/^snippets\/|\.liquid$/g, ""), seen)
    }
    /* Inside a <template>: the set of icons a section's script copies into the place it draws one, sized when that place is. */
    const inTemplate = (c: { stack: Frame[] }) => c.stack.some((f) => f.tag === "template")
    return at.length > 0 && at.every((c) => (inTemplate(c) ? at.some((d) => !inTemplate(d) && ok(d)) : ok(c)))
  }
  const printedSized = (key: string, seen = new Set<string>()): boolean => {
    if (seen.has(key)) return false
    seen.add(key)
    const at = printed.get(key) ?? []
    const via = (aliases.get(key) ?? []).filter((k) => (printed.get(k) ?? []).length || aliases.has(k))
    return (at.length > 0 || via.length > 0) && at.every(Boolean) && via.every((k) => printedSized(k, seen))
  }
  /* An icon in a <template> is a spare the section's script copies into the place it draws one: sized when the file draws one sized outside a template. */
  const spare = (s: Svg) => s.stack.some((f) => f.tag === "template") && svgs.some((o) => o.file === s.file && o.sized && !o.stack.some((f) => f.tag === "template"))
  const unsized = svgs.filter((s) => s.small && !s.sized && !spare(s) && !(s.held && printedSized(s.held)) && !(s.file.startsWith("snippets/") && !s.stack.length && sizedWhereRendered(s.file.replace(/^snippets\/|\.liquid$/g, ""))))
  const icons = svgs.filter((s) => s.small)
  if (process.env.R74_LIST) for (const s of unsized) console.log(`        ${s.file}:${s.line} svg${s.cls.map((c) => "." + c).join("")} in ${s.stack.slice(-3).map((f) => f.tag + (f.cls[0] ? "." + f.cls[0] : "")).join(" > ")}`)
  check(`every icon svg in Materia's sections, snippets and blocks is given a size (${icons.length} icons in ${svgs.length} svgs)`, icons.length > 1000 && unsized.length === 0, unsized.map((s) => `${s.file}:${s.line} svg${s.cls.map((c) => "." + c).join("")} in ${s.stack.slice(-2).map((f) => f.tag + (f.cls[0] ? "." + f.cls[0] : "")).join(" > ")}`))
  const pib = icons.filter((s) => /^(snippets\/(product-info-blocks|pib-[\w-]+|size-table-render|info-box-block)\.liquid|blocks\/)/.test(s.file))
  check(`the product information blocks' own icons among them (${pib.length})`, pib.length >= 40 && pib.every((s) => s.sized || !unsized.includes(s)))
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
