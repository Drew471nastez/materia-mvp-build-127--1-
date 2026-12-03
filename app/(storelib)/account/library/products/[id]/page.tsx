import { personName } from "@/lib/profile/display-name"
import { notFound } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { withOriginalCoverRow } from "@/lib/products/cover"
import { fillOwnedProduct } from "@/lib/library/owned-products"
import { pageUser } from "@/lib/auth/page-user"
import { accessStateOf, canDeliver, orderNumberOf, overallState, type AccessState } from "@/lib/receipts/rules"
import { libraryProductFiles } from "@/lib/library/product-files"
import { LibraryProduct, type LibraryProductData } from "@/components/library/library-product"
import { displayEmail } from "@/lib/businesses/email-alias"

interface ProductAccessPageProps {
  params: Promise<{ id: string }>
}

/**
 * ===========================================================================
 *  ONE PURCHASE, OPENED FROM THE LIBRARY
 * ===========================================================================
 * Everything about a thing they bought on one screen: its files with their
 * sizes and a Download that works in the app, their review (stars and words,
 * edit, delete), the receipt and its invoice, and the seller with a way to
 * write to them. The reads below are the same ones the page always made,
 * with the files now judged by the download rule itself
 * (lib/receipts/rules decideAccess), so a Download here is never one the
 * server would then refuse.
 */
export default async function ProductAccessPage({ params }: ProductAccessPageProps) {
  const { id } = await params
  const supabase = await createClient()
  const admin = createAdminClient()

  const user = await pageUser()
  /* Supabase did not answer in time: the layout's gate recovers the
     session in the browser. Not /login (lib/auth/page-user.ts). */
  if (!user) return null

  /* What they own, by entitlement, and every order of theirs for it: asked for together. */
  const [{ data: entitlement }, { data: orderRows }, { data: me }, { data: ownCreator }] = await Promise.all([
    supabase
      .from("entitlements")
      .select(`
      id,
      product_id,
      creator_id,
      created_at,
      product:products(*)
    `)
      .eq("buyer_id", user.id)
      .eq("product_id", id)
      .limit(1)
      .maybeSingle(),
    admin
      .from("orders")
      /* Whole rows: the refund amount and the variant arrived in later migrations. */
      .select("*, product:products(*)")
      .eq("buyer_id", user.id)
      .eq("product_id", id)
      .order("created_at", { ascending: false }),
    /* Their own name and photo, for the review card. */
    admin.from("profiles").select("display_name, username, avatar_url").eq("id", user.id).maybeSingle(),
    admin.from("creators").select("id").eq("user_id", user.id).maybeSingle(),
  ])

  /* Archived or unpublished since it was bought: still theirs (lib/library/owned-products). */
  const owned = await fillOwnedProduct(admin, entitlement)
  const orders = (orderRows ?? []) as any[]
  const paidOrder = orders.find((o) => canDeliver(o)) ?? null
  const product: any = owned?.product || paidOrder?.product || orders[0]?.product || null
  /* Neither an entitlement nor any order of theirs: not theirs to open here. */
  if (!product || (!owned && orders.length === 0)) notFound()

  const creatorId: string | null = owned?.creator_id || product.creator_id || null
  const purchasedAt: string = owned?.created_at || paidOrder?.created_at || orders[0]?.created_at || ""
  const receiptOrder = paidOrder?.receipt_token ? paidOrder : orders.find((o) => o.receipt_token) ?? null
  const receiptToken: string | null = receiptOrder?.receipt_token || null
  const state: AccessState = orders.length === 0 ? "open" : overallState(orders.map((o) => accessStateOf(o)))
  const isOwn = !!ownCreator?.id && ownCreator.id === creatorId

  const [creatorRes, supportRes, files] = await Promise.all([
    creatorId ? admin.from("creators").select("id, user_id, slug, display_name").eq("id", creatorId).maybeSingle() : Promise.resolve({ data: null }),
    /* Its own read: support_email came later, and a database without it must still show the product. */
    creatorId ? admin.from("creators").select("support_email").eq("id", creatorId).maybeSingle() : Promise.resolve({ data: null }),
    /* Exactly what the download door hands this buyer, by their orders or their real entitlements with their options (lib/library/product-files). */
    libraryProductFiles(admin, { userId: user.id, productId: id, orders, isOwn, purchasedAt }),
  ])

  const creator: any = (creatorRes as any)?.data ?? null
  const { data: creatorProfile } = creator?.user_id
    ? await admin.from("profiles").select("display_name, avatar_url").eq("id", creator.user_id).maybeSingle()
    : { data: null as any }
  const creatorName: string = personName({ name: creatorProfile?.display_name || creator?.display_name, slug: creator?.slug })

  const support = displayEmail(String(((supportRes as any)?.error ? null : (supportRes as any)?.data?.support_email) ?? "")) ?? ""
  const invoice = orders.some((o) => canDeliver(o) && Number(o.amount_cents) > 0 && !!o.stripe_payment_intent_id)

  const data: LibraryProductData = {
    productId: id,
    title: product.title || "Product",
    /* The cover as uploaded when the row has it (products(*) reads it once SQL part 377 has run), not Explore's 16:9 copy. */
    thumbnailUrl: withOriginalCoverRow({ thumbnail_url: product.thumbnail_url ?? null, cover_original_url: product.cover_original_url ?? null }).thumbnail_url || null,
    productSlug: product.slug || null,
    archived: !!product.status && product.status !== "published",
    purchasedAt,
    state,
    files,
    receiptToken,
    receiptNumber: receiptOrder ? orderNumberOf(receiptOrder.id) : null,
    invoice: invoice && !!receiptToken,
    isOwn,
    creator: {
      id: creatorId,
      name: creatorName,
      slug: creator?.slug || null,
      avatarUrl: creatorProfile?.avatar_url || null,
      supportEmail: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(support) ? support : null,
      contactReceiptToken: receiptToken,
      count: 1,
    },
    reviewer: {
      name: (me?.display_name || me?.username || "").toString().trim() || null,
      avatarUrl: me?.avatar_url || null,
    },
  }

  return <LibraryProduct data={data} />
}
