/*
  A PRODUCT PICTURE'S SIZE, IN ITS OWN FILE NAME (round 82).

  A product row holds its pictures as addresses only (thumbnail_url,
  gallery_urls, a variant's image_url), and nothing else on it can carry a
  picture's width and height without a schema change. So the size goes in
  the name the picture is stored under, "<name>.sl1280x1600.webp", written
  when the picture is uploaded:

  - by the server, from its own read of the bytes, where it has them (the
    server upload route, the Gumroad and product link imports);
  - by the product editor, from the file it is about to send, where the
    browser writes the file to storage itself. The server never sees those
    bytes, and a wrong size there only misdraws the seller's own picture
    until it loads.

  The website reads it back from the address (lib/website-builder/
  shop-products.ts toCard, as the card's image_sizes, which the theme
  engine's image objects take their width and height from). A picture
  removed or moved takes its size with it: there is no second list to keep
  in step. A picture stored before this has no size in its name and keeps
  the old 1600 by 1600.
*/

export interface PictureSize {
  width: number
  height: number
}

/** The largest side a stored picture may claim (lib/images/metadata.ts refuses bigger ones). */
const MAX_SIDE = 20000
const MARK = /\.sl([1-9]\d{0,4})x([1-9]\d{0,4})\.([a-z0-9]{1,10})$/i

function valid(size: PictureSize | null | undefined): size is PictureSize {
  return !!size && Number.isInteger(size.width) && Number.isInteger(size.height) && size.width > 0 && size.height > 0 && size.width <= MAX_SIDE && size.height <= MAX_SIDE
}

/** "photo.webp" as "photo.sl1280x1600.webp". The name as it was without a usable size or an extension. */
export function sizedFileName(name: string, size: PictureSize | null | undefined): string {
  if (!valid(size)) return name
  const dot = name.lastIndexOf(".")
  if (dot <= 0 || dot === name.length - 1) return name
  const base = name.slice(0, dot).replace(/\.sl\d+x\d+$/i, "")
  return `${base}.sl${size.width}x${size.height}${name.slice(dot)}`
}

/** The size written in a picture's address by sizedFileName, or null. A query or fragment is ignored. */
export function sizeInAddress(address: unknown): PictureSize | null {
  if (typeof address !== "string" || !address) return null
  const path = address.split(/[?#]/)[0]
  const m = path.slice(path.lastIndexOf("/") + 1).match(MARK)
  if (!m) return null
  const size = { width: Number(m[1]), height: Number(m[2]) }
  return valid(size) ? size : null
}

/** Each address's size, for those that carry one: a product card's image_sizes. */
export function sizesOf(addresses: readonly unknown[]): Record<string, PictureSize> {
  const out: Record<string, PictureSize> = {}
  for (const a of addresses) {
    const size = sizeInAddress(a)
    if (size && typeof a === "string") out[a] = size
  }
  return out
}
