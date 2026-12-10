/**
 * ===========================================================================
 *  A COPY OF A PRODUCT (Products › Duplicate)
 * ===========================================================================
 * The copy is a draft with its own title and address, and with what the
 * product editor shows of the original: its photos and video, prices and
 * how it is sold, what is included, questions, category, search listing,
 * button, badge and refund line, custom fields and personalization.
 *
 * It copied a title, a type, a price, one picture and a description. A
 * product sold as pay what you want came back as a fixed price at its
 * minimum (Free, when that minimum was nothing), and its other photos,
 * questions, category and the rest were gone, under "Product duplicated"
 * (round 86).
 *
 * Only columns the original row has are copied, so a database without a
 * later column still makes the copy. Files and variants are not copied: a
 * file belongs to one product (deleting it removes it from storage), so the
 * copy asks for its own before it can be published.
 */

/** The editor's columns a copy keeps, as the original has them. */
export const COPIED_COLUMNS = [
  "description",
  "price_cents",
  "compare_at_cents",
  "pay_what_you_want",
  "pwyw_min_price_cents",
  "pwyw_suggested_price_cents",
  "thumbnail_url",
  "cover_original_url",
  "gallery_urls",
  "video_url",
  "whats_included",
  "faqs",
  "category",
  "seo_description",
  "call_to_action",
  "show_sales_badge",
  "refund_policy_enabled",
  "refund_policy_type",
  "custom_fields",
  "personalization",
  "includes_community",
  "requires_shipping",
] as const

/** The row a copy is inserted as. `stamp` makes its address its own. */
export function duplicateRow(original: Record<string, unknown>, title: string, stamp: string): Record<string, unknown> {
  const row: Record<string, unknown> = {
    creator_id: original.creator_id,
    type: original.type,
    title,
    seo_title: title,
    slug: `${String(original.slug || "product")}-copy-${stamp}`,
    status: "draft",
    archived: false,
  }
  for (const column of COPIED_COLUMNS) if (column in original && original[column] !== undefined) row[column] = original[column]
  /* A copy of a thing that ships ships too, never the column's default (part 161). */
  if (original.type === "physical") row.requires_shipping = true
  return row
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any }

/** The original's whole row, one product by its id; null when it cannot be read (the list's own row is copied then). */
export async function readForCopy(db: Db, productId: string): Promise<Record<string, unknown> | null> {
  try {
    const { data, error } = await db.from("products").select("*").eq("id", productId).maybeSingle()
    return error || !data ? null : (data as Record<string, unknown>)
  } catch {
    return null
  }
}
