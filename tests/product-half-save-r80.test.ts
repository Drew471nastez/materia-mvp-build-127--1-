/**
 * Round 80: a product row that saved reaches the live page even when a later part fails.
 *
 * The editor writes the product row first, then its variants, sales channels,
 * file names. When one of those threw, the save stopped before /api/revalidate:
 * the row had changed (price, title, published) and the live page kept serving
 * its cached old copy, while the editor said the save failed. Now the catch
 * refreshes the live copy once the row is written, the error still names the
 * part that did not save, and the editor stays unsaved so Save retries it.
 */
import { readFileSync } from "node:fs"
import { revalidateSavedProduct } from "@/lib/products/revalidate-saved"
import { stripComments } from "./_source"

let failed = 0
let passed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) {
    passed++
    console.log(`  ok    ${name}`)
  } else {
    failed++
    console.log(`  FAIL  ${name}${detail === undefined ? "" : ` ${JSON.stringify(detail)}`}`)
  }
}

async function main() {
  console.log("\nThe refresh asks /api/revalidate for both addresses and the id")
  {
    const calls: { url: string; body: Record<string, unknown> }[] = []
    await revalidateSavedProduct({ productId: "p1", slug: "zine", handle: "mara" }, async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) })
    })
    check("one POST to /api/revalidate", calls.length === 1 && calls[0].url === "/api/revalidate", calls)
    check("slug, type, handle and id", JSON.stringify(calls[0]?.body) === JSON.stringify({ slug: "zine", type: "product", handle: "mara", productId: "p1" }), calls[0]?.body)
    let threw = false
    try {
      await revalidateSavedProduct({ productId: "p1", slug: "zine" }, async () => {
        throw new Error("offline")
      })
    } catch {
      threw = true
    }
    check("a failed refresh never throws into the save", !threw)
  }

  console.log("\nThe editor: once the row is written, a later failure still refreshes the live page")
  {
    const src = stripComments(readFileSync("app/(storelib)/app/products/new/product-editor.tsx", "utf8"))
    const save = src.slice(src.indexOf("const saveProduct = useCallback"), src.indexOf("// Process image to fit"))
    const at = (re: RegExp) => save.search(re)
    const updated = at(/rowSaved = \{ productId, slug: finalSlug/)
    const created = at(/rowSaved = \{ productId: product\.id/)
    const channels = at(/if \(channelsError\) throw new Error\(channelsError\)/)
    const renames = at(/if \(failed\) throw new Error\(tt\("A file name was not saved\. Try again\."\)\)/)
    check("the row is marked saved after the update answers", updated > 0 && updated > at(/Product update failed - no data returned/))
    check("and after the insert answers", created > 0 && created > at(/Product creation failed - no data returned/))
    check("both before the sales channels and the file names", updated < channels && created < channels && channels < renames && renames > 0, { updated, created, channels, renames })
    const handler = save.slice(save.indexOf("} catch (err: any) {"))
    check("the catch refreshes the live page when the row was saved", /if \(rowSaved\) await revalidateSavedProduct\(rowSaved\)/.test(handler))
    check("the catch still shows the part's own error (it names what did not save)", /setError\(errorMessage\)/.test(handler) && /return null/.test(handler))
    const ok = src.slice(src.indexOf("const { productId: savedProductId, slug: savedSlug } = result"))
    check("a full save refreshes through the same helper", /await revalidateSavedProduct\(\{ productId: savedProductId, slug: savedSlug/.test(ok))
    check("a failed save is not marked saved, so Save sends it again", /if \(result\) \{[\s\S]{0,600}markSaved\(sentForm/.test(src))
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  if (failed > 0) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
