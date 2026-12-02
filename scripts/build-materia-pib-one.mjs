#!/usr/bin/env node
/*
  Writes theme-packages/materia/base/snippets/pib-one.liquid from
  snippets/product-info-blocks.liquid (round 72).

  Materia 1.3.2.3 added Product information on theme blocks
  (sections/main-product-tb with blocks/<type>.liquid). Each of those blocks
  renders pib-one, which draws ONE block exactly as product-info-blocks draws
  it inside its loop. The owner's export ships pib-one generated from their
  copy of product-info-blocks; ours carries Storelib's fixes (price floor,
  description once, the vertical benefits icon set, sold counter windows), so
  pib-one is generated again from ours whenever product-info-blocks changes:

    node scripts/build-materia-pib-one.mjs          writes the file
    node scripts/build-materia-pib-one.mjs --check  exits 1 when it is stale

  The transform: the loop over section.blocks and its app block branch go,
  the block's type is read from pib_type (on Shopify a theme block's
  block.type reads "@theme"), and the doc comment says what the file is.
*/
import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const SNIPPETS = join(process.cwd(), "theme-packages", "materia", "base", "snippets")

export function buildPibOne(source) {
  const end = "{%- enddoc -%}\n"
  const at = source.indexOf(end)
  if (at < 0) throw new Error("product-info-blocks: no doc comment")
  let body = source.slice(at + end.length)
  const loop = /\{%- for block in section\.blocks -%\}\n\{%- if block\.type == '@app' -%\}[\s\S]*?\{%- continue -%\}\n\{%- endif -%\}\n/
  if (!loop.test(body)) throw new Error("product-info-blocks: the block loop changed shape")
  body = body.replace(loop, "")
  if (!/\{%- endfor -%\}\s*$/.test(body)) throw new Error("product-info-blocks: no closing endfor")
  body = body.replace(/\{%- endfor -%\}\s*$/, "")
  body = body.replace(/\bblock\.type\b/g, "pib_t")
  const head = `{%- doc -%}
  Materia Themes. GENERATED from snippets/product-info-blocks (do not edit by hand;
  scripts/build-materia-pib-one.mjs writes it): draws ONE product information block
  for Product information on theme blocks (sections/main-product-tb + blocks/*.liquid).
  On the platform a theme block's block.type reads "@theme", so each blocks/<type>.liquid
  passes its own type as pib_type and this file switches on that.

  @param {object} block - The theme block
  @param {string} pib_type - The block's type (its file name)
  @param {section} section - The section
  @param {product} product - The product
  @param {string} product_form_id - Product form id
  @param {boolean} enable_skeleton_loading - Enable skeleton loading
  @param {object} [products_group] - Products group
  @param {boolean} user_variants_image_group - User variants image group
  @param {string} fb_accessibility_default - Fallback label
  @param {string} fb_accessibility_product_label - Fallback label
  @param {string} fb_accessibility_use_code - Fallback label
  @param {string} fb_accessibility_payment_badges - Fallback label
  @param {string} [type] - Type
  @param {number} [qty] - Quantity
{%- enddoc -%}
{%- assign pib_t = pib_type | default: block.type -%}
`
  return head + body.replace(/\s*$/, "\n")
}

/*
  ROUND 75: THE BLOCKS CARRY THEIR OWN BRANCH. The owner's export no longer
  renders pib-one from blocks/<type>.liquid: each block file holds its own
  copy of pib-one's branch for its type, inlined by their generator, inside
  the same `{%- case pib_t -%}` (`{%- when '<type>' -%}`, the branch, then
  `{%- endcase -%}`). Their copies are of their pib-one, without Storelib's
  fixes (uuid variant ids in JSON, the price floor, the description drawn
  once...). So each block's branch is put back from our pib-one here, the
  when line and everything around the case left as the export has it.
*/
const CASE = "          {%- case pib_t -%}\n"
const TAG = /\{%-?\s*(?:comment|raw)\s*-?%\}[\s\S]*?\{%-?\s*end(?:comment|raw)\s*-?%\}|\{%-?\s*liquid\b[\s\S]*?-?%\}|\{%-?\s*(\w+)([^%]*?)-?%\}/g
const OPENS = new Set(["case", "if", "unless", "for", "capture", "form", "paginate", "tablerow", "style", "javascript", "stylesheet"])

/** The branches of the case whose body starts at `start`: type -> { when, body, at, end } (offsets of the body), and where the case's endcase line starts. */
export function branchesOf(text, start) {
  const stack = ["case"]
  const marks = []
  const step = (word) => {
    if (OPENS.has(word)) stack.push(word)
    else if (word.startsWith("end") && OPENS.has(word.slice(3))) stack.pop()
  }
  const lineStart = (i) => text.lastIndexOf("\n", i - 1) + 1
  TAG.lastIndex = start
  let m
  let endAt = -1
  while ((m = TAG.exec(text))) {
    const name = m[1]
    if (!name) {
      if (/^\{%-?\s*liquid\b/.test(m[0])) for (const line of m[0].split("\n").slice(1)) step(line.trim().split(/\s+/)[0])
      continue
    }
    if (name === "endcase" && stack.length === 1) { endAt = lineStart(m.index); break }
    if ((name === "when" || name === "else") && stack.length === 1) {
      marks.push({ ls: lineStart(m.index), le: text.indexOf("\n", m.index + m[0].length) + 1, types: name === "when" ? [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [] })
      continue
    }
    step(name)
  }
  if (endAt < 0) throw new Error("no endcase for case pib_t")
  const out = new Map()
  marks.forEach((k, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].ls : endAt
    for (const t of k.types) out.set(t, { when: text.slice(k.ls, k.le), body: text.slice(k.le, end), at: k.le, end })
  })
  return { branches: out, endAt }
}

/** pib-one's branches, by block type. */
export function pibBranches(pibOne) {
  const i = pibOne.indexOf(CASE)
  if (i < 0) throw new Error("pib-one: no case pib_t")
  return branchesOf(pibOne, i + CASE.length).branches
}

/** A block file with its inlined branch replaced by pib-one's for its type; the file unchanged when it inlines none. */
export function inlineBranch(blockText, type, branches) {
  const i = blockText.indexOf(CASE)
  if (i < 0) return blockText
  const own = branchesOf(blockText, i + CASE.length).branches.get(type)
  const ours = branches.get(type)
  if (!own) throw new Error(`blocks/${type}.liquid: its case pib_t has no branch for ${type}`)
  if (!ours) throw new Error(`pib-one has no branch for ${type}`)
  return blockText.slice(0, own.at) + ours.body + blockText.slice(own.end)
}

/** A pib-b-<type> snippet with our branch. As the export's generator does, the Add block preview's
    sample copy is off in these snippets (request.visual_preview_mode reads false there). */
export function snippetBranch(snippetText, type, branches) {
  return inlineBranch(snippetText, type, branches).replace(/\brequest\.visual_preview_mode\b/g, "false")
}

if (process.argv[1] && process.argv[1].endsWith("build-materia-pib-one.mjs")) {
  const src = readFileSync(join(SNIPPETS, "product-info-blocks.liquid"), "utf8")
  const out = buildPibOne(src)
  const file = join(SNIPPETS, "pib-one.liquid")
  const BLOCKS = join(SNIPPETS, "..", "blocks")
  const branches = pibBranches(out)
  const blocks = readdirSync(BLOCKS).filter((f) => f.endsWith(".liquid")).map((f) => {
    const path = join(BLOCKS, f)
    const now = readFileSync(path, "utf8")
    return { path, now, next: inlineBranch(now, f.replace(/\.liquid$/, ""), branches) }
  })
  /* Round 79: the owner's export moved each block's markup out of blocks/<type>.liquid into
     snippets/pib-b-<type>.liquid (the same case pib_t, one branch). Those copies are of their
     product-info-blocks too, so each one gets our branch the same way. */
  const ownSnippets = readdirSync(SNIPPETS).filter((f) => /^pib-b-.+\.liquid$/.test(f)).map((f) => {
    const path = join(SNIPPETS, f)
    const now = readFileSync(path, "utf8")
    return { path, now, next: snippetBranch(now, f.replace(/^pib-b-/, "").replace(/\.liquid$/, ""), branches) }
  })
  blocks.push(...ownSnippets)
  const stale = blocks.filter((b) => b.now !== b.next)
  if (process.argv.includes("--check")) {
    const now = readFileSync(file, "utf8")
    if (now !== out || stale.length) { console.error(`pib-one.liquid${stale.length ? ` and ${stale.length} block and pib-b files` : ""} stale: run node scripts/build-materia-pib-one.mjs`); process.exit(1) }
    console.log("pib-one.liquid and the blocks' and pib-b snippets' branches are up to date")
  } else {
    writeFileSync(file, out)
    for (const b of stale) writeFileSync(b.path, b.next)
    console.log(`wrote ${file} (${out.split("\n").length} lines), ${stale.length} block and pib-b files given pib-one's branch`)
  }
}
