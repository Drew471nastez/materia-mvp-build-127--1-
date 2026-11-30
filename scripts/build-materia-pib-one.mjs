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
import { readFileSync, writeFileSync } from "node:fs"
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

if (process.argv[1] && process.argv[1].endsWith("build-materia-pib-one.mjs")) {
  const src = readFileSync(join(SNIPPETS, "product-info-blocks.liquid"), "utf8")
  const out = buildPibOne(src)
  const file = join(SNIPPETS, "pib-one.liquid")
  if (process.argv.includes("--check")) {
    const now = readFileSync(file, "utf8")
    if (now !== out) { console.error("pib-one.liquid is stale: run node scripts/build-materia-pib-one.mjs"); process.exit(1) }
    console.log("pib-one.liquid is up to date")
  } else {
    writeFileSync(file, out)
    console.log(`wrote ${file} (${out.split("\n").length} lines)`)
  }
}
