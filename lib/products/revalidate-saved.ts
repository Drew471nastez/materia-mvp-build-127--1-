/**
 * ===========================================================================
 *  A SAVED PRODUCT ROW REACHES THE LIVE PAGE, EVEN WHEN A LATER PART FAILS
 * ===========================================================================
 * The product editor saves the row first and then its other parts (variants,
 * sales channels, file names, ...). When one of those failed after the row
 * was written, the save threw and /api/revalidate never ran: the live page
 * kept serving the cached old copy of a row that had already changed
 * (round 80). Both the successful save and the partial one call this.
 *
 * Never throws: the save's own answer is what the person reads.
 */
export interface SavedProductRow {
  productId: string
  slug: string
  /** The store's handle: the product has two addresses and each holds its own cache. */
  handle?: string | null
}

type Fetcher = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<unknown>

export async function revalidateSavedProduct(row: SavedProductRow, fetcher: Fetcher = (url, init) => fetch(url, init)): Promise<void> {
  try {
    await fetcher("/api/revalidate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug: row.slug, type: "product", handle: row.handle || undefined, productId: row.productId }),
    })
  } catch (e) {
    console.log("Revalidation skipped:", e)
  }
}
