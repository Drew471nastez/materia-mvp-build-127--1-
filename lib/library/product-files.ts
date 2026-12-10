import "server-only"

import { decideAccess } from "@/lib/receipts/rules"
import { standingEntitlements } from "@/lib/memberships/standing"

/**
 * ===========================================================================
 *  THE FILES A PURCHASE OPENED IN THE LIBRARY LISTS
 * ===========================================================================
 * Exactly the files /api/download/<file> then hands over to this buyer: the
 * same evidence the download door reads (lib/receipts/download-access.ts),
 * judged by the same rule (lib/receipts/rules decideAccess).
 *
 * The page used to stand in an entitlement with no option whenever the buyer
 * had no order, so a buyer granted one option (a gift, an older claim) saw
 * every option's files, and pressing one of another option's got "not
 * included". Their real entitlements, with their options, decide now, and
 * the options' file mapping is read for those options too. A mapping that
 * cannot be read lists nothing, as the door refuses then. (Round 81.)
 */
type Db = { from: (table: string) => any }

export interface LibraryFile {
  id: string
  name: string
  sizeBytes: number | null
  /** A file the seller added after this purchase, so an update is noticed. */
  addedAt: string | null
}

export interface LibraryOrderEvidence {
  variant_id?: string | null
  status: string | null
  amount_cents?: number | null
  refund_amount_cents?: number | null
}

export async function libraryProductFiles(
  db: Db,
  input: { userId: string; productId: string; orders: LibraryOrderEvidence[]; isOwn: boolean; purchasedAt: string },
): Promise<LibraryFile[]> {
  const [assetsRes, entRes] = await Promise.all([
    /* Whole rows: upload_status and file_size arrived in later migrations. */
    db.from("digital_assets").select("*").eq("product_id", input.productId).order("created_at", { ascending: true }),
    /* Whole rows, as the download door reads them: variant_id arrived later. */
    db.from("entitlements").select("*").eq("buyer_id", input.userId).eq("product_id", input.productId),
  ])
  /* A row a membership gave, only while that membership gives access, as at the door (lib/memberships/standing.ts). */
  const entitlements = await standingEntitlements(db, ((entRes?.error ? [] : entRes?.data) ?? []) as { variant_id?: string | null; membership_id?: string | null }[])

  const variants = new Set<string>()
  for (const o of input.orders) if (o.variant_id) variants.add(o.variant_id)
  for (const e of entitlements) if (e.variant_id) variants.add(e.variant_id)
  const variantFiles = new Map<string, string[]>()
  if (variants.size > 0) {
    const { data, error } = await db.from("product_variant_files").select("variant_id, digital_asset_id").in("variant_id", [...variants])
    /* No mapping table means nothing is restricted; any other failure is refused at the door, so nothing is offered here. */
    if (error && (error as { code?: string }).code !== "42P01" && !input.isOwn) return []
    if (!error) {
      for (const m of (data ?? []) as { variant_id: string; digital_asset_id: string | null }[]) {
        const list = variantFiles.get(m.variant_id) ?? []
        if (m.digital_asset_id) list.push(m.digital_asset_id)
        variantFiles.set(m.variant_id, list)
      }
    }
  }

  return (((assetsRes?.data ?? []) as Record<string, any>[]))
    /* A file still uploading, or whose upload failed, has nothing to download yet. */
    .filter((a) => !(typeof a.upload_status === "string" && a.upload_status !== "completed"))
    .filter(
      (a) =>
        decideAccess({
          assetId: a.id,
          assetProductId: input.productId,
          accountOrders: input.orders.map((o) => ({ variant_id: o.variant_id ?? null, status: o.status, amount_cents: o.amount_cents, refund_amount_cents: o.refund_amount_cents })),
          entitlements,
          isCreator: input.isOwn,
          variantFiles,
        }).ok,
    )
    .map((a) => ({
      id: a.id as string,
      name: (a.file_name as string) || "File",
      sizeBytes: Number(a.file_size) > 0 ? Number(a.file_size) : null,
      addedAt: typeof a.created_at === "string" && input.purchasedAt && a.created_at > input.purchasedAt ? (a.created_at as string) : null,
    }))
}
