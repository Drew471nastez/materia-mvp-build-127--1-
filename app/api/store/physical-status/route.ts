import { NextResponse } from "next/server"
import { shopCaller, physicalJson, READ } from "@/lib/physical/auth"
import { isPhysicalCommerceEnabled } from "@/lib/platform/physical-commerce"

export const dynamic = "force-dynamic"

/** A single existence read, scoped to the acting store, including drafts and archived products. */
export async function GET() {
  if (!(await isPhysicalCommerceEnabled())) return physicalJson({ hasPhysicalProducts: false })
  const caller = await shopCaller(["products", "settings", "store"], READ)
  if (caller instanceof NextResponse) return caller
  const { data, error } = await caller.db.from("products").select("id")
    .eq("creator_id", caller.creatorId).eq("type", "physical").limit(1)
  if (error) return physicalJson({ error: "Could not check your products." }, 503)
  return physicalJson({ hasPhysicalProducts: !!data?.length })
}
