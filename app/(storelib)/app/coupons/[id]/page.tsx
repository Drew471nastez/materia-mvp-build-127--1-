import { redirect } from "next/navigation"
import { CouponEditor } from "../coupon-editor"
import { CouponsClient } from "../coupons-client"
import type { CouponRecord } from "../coupon-form"
import { loadCouponArea } from "../load-coupons"
import type { Metadata } from "next"
import { getServerTt } from "@/lib/i18n/server"
import { noStorePage } from "@/lib/team/server"
import { TeamAreaClosed } from "@/components/app/team-area-closed"

export const dynamic = "force-dynamic"
export const revalidate = 0

export async function generateMetadata(): Promise<Metadata> {
  const { tt } = await getServerTt()
  return {
    title: tt("Edit coupon"),
  }
}

interface CouponEditPageProps {
  params: Promise<{ id: string }>
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A code's own page, read on the server with the code in it. It used to
 * redirect to /app/coupons/new?edit=<id>, a second round trip for nothing.
 */
export default async function CouponEditPage({ params }: CouponEditPageProps) {
  const { id } = await params
  if (!UUID.test(id)) redirect("/app/coupons")
  const load = await loadCouponArea(id)
  if (load.state === "signed-out") return null
  if (load.state === "no-creator") return noStorePage("/app/coupons")
  if (load.state === "denied") return <TeamAreaClosed area="marketing" store={load.acting.name} permissions={load.acting.permissions} />
  /* Round 85: the code could not be read (not "it is gone"): the list's line says so with Try again, which opens this address again. */
  if (load.failed) return <CouponsClient creatorId={load.creatorId} initialCoupons={[]} products={load.products} currency={load.currency} readFailed />
  const coupon = load.coupons[0] as CouponRecord | undefined
  if (!coupon) redirect("/app/coupons")
  return <CouponEditor key={id} products={load.products} currency={load.currency} initialCoupon={coupon} />
}
