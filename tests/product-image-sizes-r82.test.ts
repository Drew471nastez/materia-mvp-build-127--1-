/**
 * Round 82: a product picture's width and height reach the live website.
 *
 * A product row holds its pictures as addresses only, so each picture's
 * size goes in the name it is stored under when it is uploaded
 * (lib/images/size-in-name.ts): by the server from its own read of the bytes
 * (the server upload route, the Gumroad and product link imports), by the
 * product editor from the file it sends straight to storage. The website's
 * card reads it back as image_sizes (lib/website-builder/shop-products.ts),
 * and the theme engine draws the picture at that shape before it arrives
 * instead of as a 1600 by 1600 square (lib/storelib-theme/compat/objects.ts).
 *
 *   npx tsx tests/product-image-sizes-r82.test.ts
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { crc32, deflateSync } from "node:zlib"
import { fakeDb } from "./_fake-db"
import { sizeInAddress, sizedFileName, sizesOf } from "../lib/images/size-in-name"
import { generateStoragePath } from "../lib/storage/validation"
import { importGumroadItem } from "../lib/products/import/gumroad-server"
import { toCard, type ProductRow } from "../lib/website-builder/shop-products"
import { productObject } from "../lib/storelib-theme/compat/objects"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8")

/** A real PNG of this size, grey. */
function png(width: number, height: number): Uint8Array {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, "ascii"), data])
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 0
  const rows = Buffer.alloc((width + 1) * height, 0x80)
  for (let y = 0; y < height; y++) rows[y * (width + 1)] = 0
  return Uint8Array.from(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]))
}

const STORE = "11111111-1111-4111-8111-111111111111"
const USER = "22222222-2222-4222-8222-222222222222"
const BUCKET = "https://abc.supabase.co/storage/v1/object/public/product-images/"

async function main() {
  console.log("\n1. The size in a stored name\n")
  check("a name gets its size before the extension", sizedFileName("photo.webp", { width: 1280, height: 1600 }) === "photo.sl1280x1600.webp")
  check("  read back from an address, query and fragment ignored", JSON.stringify(sizeInAddress(`${BUCKET}${STORE}/p/1_photo.sl1280x1600.webp?v=2#x`)) === '{"width":1280,"height":1600}')
  check("  a size already there is replaced, not doubled", sizedFileName("a.sl10x10.png", { width: 4, height: 5 }) === "a.sl4x5.png")
  check("  no size, a zero, a fraction or a giant: the name as it was", sizedFileName("a.png", null) === "a.png" && sizedFileName("a.png", { width: 0, height: 5 }) === "a.png" && sizedFileName("a.png", { width: 1.5, height: 5 }) === "a.png" && sizedFileName("a.png", { width: 20001, height: 5 }) === "a.png")
  check("  a name without an extension is left alone", sizedFileName("photo", { width: 4, height: 5 }) === "photo")
  check("  an address without the mark, or with it in a folder, has no size", sizeInAddress(`${BUCKET}a/b/photo_1920x1080.jpg`) === null && sizeInAddress(`${BUCKET}a.sl4x5.png/b.jpg`) === null && sizeInAddress("photo.sl0x5.png") === null)

  console.log("\n2. Written by the server from its own read\n")
  const path = generateStoragePath(STORE, "image.png", "product-images", { width: 2, height: 3 })
  check("a product picture's stored path carries the size the server read", new RegExp(`^${STORE}/product-images/\\d+-[0-9a-f]+\\.sl2x3\\.png$`).test(path), path)
  check("  a download's path never does", !/\.sl\d/.test(generateStoragePath(STORE, "file.png", "digital-products", { width: 2, height: 3 })))
  check("  without a size, the path as before", /^[^/]+\/product-images\/\d+-[0-9a-f]+\.png$/.test(generateStoragePath(STORE, "image.png", "product-images")))
  check("the server upload route passes the size it read from the bytes", read("app/api/v2/upload/server-upload/route.ts").includes('generateStoragePath(creator.id, `image.${picture.ext}`, "product-images", picture.size)'))

  const db = fakeDb({ products: [], product_variants: [], product_import_links: [] }, { unique: { product_import_links: [["creator_id", "source", "external_id"]] } }) as ReturnType<typeof fakeDb> & { storage: unknown }
  const uploads: string[] = []
  db.storage = {
    from: () => ({
      upload: async (p: string) => (uploads.push(p), { error: null }),
      getPublicUrl: (p: string) => ({ data: { publicUrl: `${BUCKET}${p}` } }),
      remove: async () => ({ error: null }),
    }),
  }
  const CDN = "https://public-files.gumroad.com"
  const files: Record<string, Uint8Array> = { [`${CDN}/wide.png`]: png(40, 30), [`${CDN}/tall.png`]: png(30, 40) }
  const out = await importGumroadItem(db, { creatorId: STORE, userId: USER }, { gumroadId: "g1", title: "Prints", descriptionHtml: "<p>Two</p>", priceCents: 900, payWhatYouWant: false, images: [`${CDN}/wide.png`, `${CDN}/tall.png`], variants: [], tags: [] }, { fetchImage: async (u: string) => files[u] ?? null })
  check("an import is made", out.status === "imported", out)
  check("  each copied picture is stored with the size read from its bytes", uploads.some((u) => u.endsWith(".sl40x30.png")) && uploads.some((u) => u.endsWith(".sl30x40.png")), uploads)
  const made = (db.tables.products as Record<string, unknown>[])[0]
  const saved = [made?.thumbnail_url, ...((made?.gallery_urls as string[] | null) ?? [])]
  check("  and the product's addresses carry it", saved.filter(Boolean).every((u) => sizeInAddress(u) !== null), saved)

  console.log("\n3. Written by the product editor from the file it sends\n")
  const editor = read("app/(storelib)/app/products/new/product-editor.tsx")
  check("a gallery or cover picture's stored name carries the size the browser read", editor.includes("${timestamp}_${sizedFileName(safeName, await pictureSizeOfFile(fileToUpload))}"))
  check("  the cover as uploaded too", editor.includes("_original_${sizedFileName(file.name.replace(/[^a-zA-Z0-9.-]/g, \"_\"), await pictureSizeOfFile(file))}"))
  check("  read as the browser draws it, turned by its EXIF orientation", read("lib/images/picture-size-client.ts").includes('imageOrientation: "from-image"'))

  console.log("\n4. Read back by the website\n")
  const wide = `${BUCKET}${STORE}/p/1_wide.sl1280x960.webp`
  const tall = `${BUCKET}${STORE}/p/2_tall.sl1280x1600.webp`
  const old = `${BUCKET}${STORE}/p/3_old.webp`
  const row = (thumb: string, gallery: string[]): ProductRow => ({ id: "p1", title: "Print", slug: "print", price_cents: 900, compare_at_cents: null, thumbnail_url: thumb, status: "published", gallery_urls: gallery, type: "physical" })
  const card = toCard(row(wide, [tall, old]))
  const sizes = card.settings.image_sizes ?? {}
  check("the card's image_sizes has each sized picture, by the address it draws", Object.keys(sizes).length === 2 && card.settings.images.every((u) => u.includes("3_old") || sizes[u]), sizes)
  check("  a picture stored before has none", card.settings.images.some((u) => u.includes("3_old")) && !Object.keys(sizes).some((k) => k.includes("3_old")))
  const shown = productObject(card as never)
  const media = (shown.media as { src: string; width: number; height: number }[]).map((m) => `${m.width}x${m.height}`)
  check("  the theme draws them at their own shape, the old one at the old square", JSON.stringify(media) === '["1280x960","1280x1600","1600x1600"]', media)
  const moved = toCard(row(tall, [wide]))
  check("a picture moved keeps its size; one removed takes its size with it", Object.keys(moved.settings.image_sizes ?? {}).length === 2 && !Object.keys(toCard(row(tall, [])).settings.image_sizes ?? {}).some((k) => k.includes("wide")))
  check("a product with no sized picture has no image_sizes on its card", !("image_sizes" in toCard(row(old, [])).settings))
  check("sizesOf skips what is not an address", JSON.stringify(sizesOf([null, 3, "x.sl1x2.png"])) === '{"x.sl1x2.png":{"width":1,"height":2}}')

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}
main()
