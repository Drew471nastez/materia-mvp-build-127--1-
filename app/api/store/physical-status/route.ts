import { NextResponse } from "next/server"
import { shopCaller, physicalJson, READ } from "@/lib/physical/auth"
import { isPhysicalCommerceEnabled } from "@/lib/platform/physical-commerce"

export const dynamic = "force-dynamic"

/**
 * Whether the acting store sells physical things, for the seller menu and Settings.
 *
 * A physical product (drafts and archived ones too) says so. Round 37: so does a store that has started
 * shipping before its first product: a way of fulfilling chosen, a shipping zone made, or a location with an
 * address. Those stores were told to set where they ship from, and the Shipping and Locations sections were
 * hidden from them until a product existed, so the address had nowhere to go.
 *
 * The answer is still `hasPhysicalProducts`, the name every reader already uses. The reads run at once and the
 * first yes answers; only a store where every read failed is a 503.
 */
export async function GET() {
  if (!(await isPhysicalCommerceEnabled())) return physicalJson({ hasPhysicalProducts: false })
  const caller = await shopCaller(["products", "settings", "store"], READ)
  if (caller instanceof NextResponse) return caller
  const db = caller.db
  const id = caller.creatorId
  const reads = await Promise.all([
    db.from("products").select("id").eq("creator_id", id).eq("type", "physical").limit(1),
    db.from("commerce_settings").select("creator_id").eq("creator_id", id).not("fulfillment_model", "is", null).limit(1),
    db.from("shipping_zones").select("id").eq("creator_id", id).limit(1),
    db.from("inventory_locations").select("id").eq("creator_id", id).not("address_line1", "is", null).limit(1),
  ])
  const [products] = reads
  if (products.error && reads.every((r) => r.error)) return physicalJson({ error: "Could not check your products." }, 503)
  const yes = reads.some((r) => !r.error && Array.isArray(r.data) && r.data.length > 0)
  return physicalJson({ hasPhysicalProducts: yes })
}
