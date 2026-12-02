/**
 * ===========================================================================
 *  A SELECTOR ENDING IN :is(a, b) TRIED ONLY ON a AND b (round 76)
 * ===========================================================================
 * Chrome files each selector under the name it ends with (a tag, a class, an
 * id, an attribute) and, at every style pass, tries it only on the elements
 * that have that name. A selector that ends in `:is(a, b, c)` or
 * `:where(...)` of several has no one name: it is filed with `*` and tried
 * on every element of the page. Measured on the merch template's page
 * change (scripts/check-live-speed-r75.mjs SELECTORS=1): 360 selectors
 * like that, nearly all the theme's own (`body :is(.btn-primary, ...)`,
 * `:where(h1, h2, ...)`), were 70% of the time spent matching selectors and
 * 81% of the tries, on 2,800 elements, at every one of a page's style
 * passes (the longest 300ms on a phone, before the new page can be drawn).
 *
 * Each such selector is written once per argument, with that argument in a
 * `:where()` of its own in front:
 *
 *   body :is(.btn-primary, .btn-outline)
 *   -> body :where(.btn-primary):is(.btn-primary, .btn-outline),
 *      body :where(.btn-outline):is(.btn-primary, .btn-outline)
 *
 * Chrome files `:where(x)` of one argument under x's own name (measured:
 * tried 600 times on a page of 1,200 elements, against 2,400). The original
 * `:is()` stays as it was, so the same elements match with the same
 * specificity (`:where()` adds none) and the same declarations, in the same
 * place; an argument the browser cannot read still matches nothing, as in
 * the forgiving list it came from. Only where it gains: the selector's last
 * part has no name of its own, every argument ends in one, at most 12 of
 * them, and the copy stays a reasonable size. Anything else is left as it is.
 */

const MAX_ARGS = 12
const MAX_COPY = 6000

/* Every top-level piece of `s` between the separators `sep` says (outside brackets, parentheses and strings). */
function splitTop(s: string, sep: (ch: string, i: number) => boolean): { text: string; at: number }[] {
  const out: { text: string; at: number }[] = []
  let depth = 0
  let quote = ""
  let start = 0
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quote) {
      if (ch === "\\") i++
      else if (ch === quote) quote = ""
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === "(" || ch === "[") depth++
    else if (ch === ")" || ch === "]") depth--
    else if (depth === 0 && sep(ch, i)) {
      out.push({ text: s.slice(start, i), at: start })
      start = i + 1
    }
  }
  out.push({ text: s.slice(start), at: start })
  return out
}

/** Where the last compound of a selector starts (after its last combinator outside brackets). */
function lastCompoundAt(sel: string): number {
  let depth = 0
  let quote = ""
  let at = 0
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i]
    if (quote) {
      if (ch === "\\") i++
      else if (ch === quote) quote = ""
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === "(" || ch === "[") depth++
    else if (ch === ")" || ch === "]") depth--
    else if (depth === 0 && (ch === " " || ch === ">" || ch === "+" || ch === "~" || ch === "\n" || ch === "\t")) at = i + 1
  }
  return at
}

/* A compound without its pseudo-classes and pseudo-elements, plain or functional. */
function withoutPseudos(compound: string): string | null {
  let out = ""
  for (let i = 0; i < compound.length; i++) {
    const ch = compound[i]
    if (ch === "[") {
      const end = compound.indexOf("]", i)
      if (end < 0) return null
      out += compound.slice(i, end + 1)
      i = end
      continue
    }
    if (ch !== ":") { out += ch; continue }
    let j = i + 1
    if (compound[j] === ":") j++
    while (j < compound.length && /[\w-]/.test(compound[j])) j++
    if (compound[j] === "(") {
      let depth = 0
      for (; j < compound.length; j++) {
        if (compound[j] === "(") depth++
        else if (compound[j] === ")" && --depth === 0) break
      }
      if (depth !== 0) return null
      i = j
    } else i = j - 1
  }
  return out
}

/** Whether a compound has a name Chrome files it under: a tag, a class, an id or an attribute. */
function named(compound: string): boolean {
  const rest = withoutPseudos(compound.trim())
  if (rest === null || /[&|\\]/.test(rest)) return false
  return /[.#[]/.test(rest) || /^[a-z][\w-]*/i.test(rest)
}

/* One selector, written once per argument of the :is()/:where() its last part is, or null to leave it. */
function expand(sel: string): string[] | null {
  const lead = sel.match(/^\s*/)?.[0] ?? ""
  const s = sel.slice(lead.length).replace(/\s+$/, "")
  /* An escaped character (a class like md\:flex) is left to the browser: too easy to misread here. */
  if (!/:(?:is|where)\(/i.test(s) || s.includes("\\")) return null
  const at = lastCompoundAt(s)
  const compound = s.slice(at)
  if (named(compound) || /:(?:host|slotted|part)\b|::|&/i.test(compound.replace(/::(?:before|after|marker|placeholder|selection|first-line|first-letter|backdrop|file-selector-button)\b/gi, ""))) return null
  const m = /:(?:is|where)\(/i.exec(compound)
  if (!m) return null
  /* That :is() must stand on its own in the compound, not inside another pseudo's brackets. */
  let depth = 0
  for (let i = 0; i < m.index; i++) {
    if (compound[i] === "(") depth++
    else if (compound[i] === ")") depth--
  }
  if (depth !== 0) return null
  const open = m.index + m[0].length
  let close = open
  for (let d = 1; close < compound.length; close++) {
    if (compound[close] === "(") d++
    else if (compound[close] === ")" && --d === 0) break
  }
  if (close >= compound.length) return null
  const args = splitTop(compound.slice(open, close), (ch) => ch === ",").map((a) => a.text.trim()).filter(Boolean)
  if (args.length < 2 || args.length > MAX_ARGS) return null
  if (!args.every((a) => !/^[>+~]/.test(a) && named(a.slice(lastCompoundAt(a))))) return null
  if (s.length * args.length > MAX_COPY) return null
  const where = at + m.index
  return args.map((a) => `${s.slice(0, where)}:where(${a})${s.slice(where)}`)
}

/* A rule's selector list, with each selector that gains written out; the same text when none does. */
function expandList(prelude: string): string {
  if (!/:(?:is|where)\(/i.test(prelude)) return prelude
  const parts = splitTop(prelude, (ch) => ch === ",")
  let changed = false
  const out = parts.map((p) => {
    const e = expand(p.text)
    if (!e) return p.text
    changed = true
    return e.join(",")
  })
  return changed ? out.join(",") : prelude
}

/** Off only for a probe drawing the page as it was before round 76 (scripts/check-live-speed-r75.mjs WITHOUT=r76). */
export const SELECTOR_BUCKETS = { on: true }

/**
 * A stylesheet with every selector ending in a several-argument :is() or
 * :where() written out as above. Quick to say no: a sheet without either
 * comes back as it was.
 */
export function bucketedSelectors(css: string): string {
  if (!css || !SELECTOR_BUCKETS.on || (css.indexOf(":is(") < 0 && css.indexOf(":where(") < 0)) return css
  const pieces: string[] = []
  let copied = 0
  let start = 0
  let depth = 0
  let quote = ""
  for (let i = 0; i < css.length; i++) {
    const ch = css[i]
    if (quote) {
      if (ch === "\\") i++
      else if (ch === quote) quote = ""
      continue
    }
    if (ch === "/" && css[i + 1] === "*") {
      const end = css.indexOf("*/", i + 2)
      if (end < 0) break
      i = end + 1
      continue
    }
    if (ch === '"' || ch === "'") quote = ch
    else if (ch === "(") depth++
    else if (ch === ")") depth = Math.max(0, depth - 1)
    else if (depth === 0 && (ch === ";" || ch === "}")) start = i + 1
    else if (depth === 0 && ch === "{") {
      /* The prelude of this block: a rule's selectors, unless it is an at-rule's. */
      const raw = css.slice(start, i)
      const lead = raw.match(/^(?:\s|\/\*[\s\S]*?\*\/)*/)?.[0] ?? ""
      const prelude = raw.slice(lead.length)
      if (prelude && prelude[0] !== "@" && !prelude.includes("/*")) {
        const next = expandList(prelude)
        if (next !== prelude) {
          pieces.push(css.slice(copied, start), lead, next)
          copied = i
        }
      }
      start = i + 1
    }
  }
  if (!pieces.length) return css
  pieces.push(css.slice(copied))
  return pieces.join("")
}

/**
 * What a served stylesheet's address adds once this changes it: a file a
 * browser keeps for a year under its old address (asset-version.ts
 * plainAssetVersion) is fetched once more, written out, at a new one.
 */
export function selectorBucketMark(text: string): string {
  return text.indexOf(":is(") >= 0 || text.indexOf(":where(") >= 0 ? "\0sel-r76" : ""
}
