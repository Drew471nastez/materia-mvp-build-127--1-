/**
 * ===========================================================================
 *  ROUND 71 (t5): BUGS FOUND ON THE LIVE SITE AND IN THE CODE, EACH PINNED
 * ===========================================================================
 * Every check here failed on r71-base and passes with the fix beside it.
 *
 *   1. LONE "UNTITLED" VARIANT   A product with one variant and no options
 *      whose variant name says nothing ("Untitled", blank, "Option") drew an
 *      "Option: Untitled" picker on a published website's product page and
 *      a select in the cart's upsell (liam-bailey.storelib.com, The Skinny To
 *      Strong Programme). storelib.com's own page shows no picker for a lone
 *      variant. lib/storelib-theme/compat/objects.ts productObject.
 */
import { productObject } from "../lib/storelib-theme/compat/objects"

let passed = 0
let failed = 0
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${label}`)
  } else {
    failed++
    console.log(`  FAIL  ${label}${detail === undefined ? "" : `   (${JSON.stringify(detail)})`}`)
  }
}

type O = Record<string, unknown>

/* ------------------------------------------------------------------------ */
console.log("\n1. A lone variant whose name says nothing is the default variant")
{
  const lone = (name: string) => ({
    id: "prod-1",
    settings: {
      title: "The Skinny To Strong Programme", slug: "skinny", url: "/products/skinny", price: "£0.00", compare_price: "", image: "", images: [],
      kind: "digital", available: true,
      variants: [{ id: "var-1", name, price: "£0.00", compare_price: "", available: true }],
    },
  })
  for (const name of ["Untitled", "", "Option", "Default", "Default Title"]) {
    const p = productObject(lone(name) as never) as O
    const variants = p.variants as O[]
    check(`"${name}": has_only_default_variant, no picker`, p.has_only_default_variant === true, p.has_only_default_variant)
    check(`"${name}": one variant called Default Title`, variants.length === 1 && variants[0].title === "Default Title", variants.map((v) => v.title))
    check(`"${name}": still bought by the variant's own id`, variants[0]?.id === "var-1", variants[0]?.id)
  }
  /* A name the seller chose is theirs: still drawn. */
  const named = productObject(lone("PDF edition") as never) as O
  check("a lone variant with a real name keeps its picker", named.has_only_default_variant === false && (named.variants as O[])[0].title === "PDF edition", (named.variants as O[])[0].title)
  /* Two variants, one untitled: the editor refuses that save; whatever arrives is drawn as it is. */
  const two = lone("Untitled")
  two.settings.variants.push({ id: "var-2", name: "Deluxe", price: "£5.00", compare_price: "", available: true })
  check("two variants keep their picker", (productObject(two as never) as O).has_only_default_variant === false)
}

console.log(`\n${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
