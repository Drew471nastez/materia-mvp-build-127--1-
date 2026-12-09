/**
 * Round 85's creator app screens for scripts/check-app-hunt-r85.mjs, drawn by
 * their real client components with faked data, inside the /app language
 * provider:
 *
 *   ?which=products          a shop with products, some long names
 *   ?which=products-empty    no products
 *   ?which=products-failed   the list read failed, nothing came
 *   ?which=products-partial  a page past the first failed
 *   ?which=customers         two buyers
 *   ?which=customers-failed  the read failed
 *   ?which=offers-empty      no offers
 *   ?which=offers-failed     the offers read failed
 *   ?which=coupons-empty     no codes
 *   ?which=coupons-failed    the codes read failed
 *   ?which=community-empty   no community yet
 *   ?which=community-failed  the communities read failed
 *   ?which=memberships        two memberships, one with a long name
 *   ?which=memberships-failed the memberships read failed
 */
import React from "react"
import { createRoot } from "react-dom/client"
import { LanguageProvider } from "@/lib/i18n"
import { ProductsClient } from "@/app/(storelib)/app/products/products-client"
import { CustomersView, type CustomerLine } from "@/app/(storelib)/app/customers/customers-view"
import { OffersClient } from "@/app/(storelib)/app/offers/offers-client"
import { CouponsClient } from "@/app/(storelib)/app/coupons/coupons-client"
import { CommunityList } from "@/components/community/creator/community-list"
import { CreatorMembershipsList } from "@/components/memberships/creator-list"

const which = new URLSearchParams(location.search).get("which") || "products"
const at = (d: number) => new Date(Date.UTC(2026, 11, 1 + d)).toISOString()

const PRODUCTS = Array.from({ length: 7 }, (_, i) => ({
  id: `00000000-0000-4000-8000-00000000000${i}`,
  creator_id: "11111111-1111-4111-8111-111111111111",
  title: i === 2 ? "A very long product name that keeps going past the edge of a phone screen without a single break" : `Preset pack ${i + 1}`,
  type: i % 3 === 0 ? "physical" : "digital",
  price_cents: 1900 + i * 500,
  status: i === 4 ? "draft" : "published",
  thumbnail_url: null,
  slug: `preset-pack-${i + 1}`,
  created_at: at(i),
  sales_count: i * 3,
  inventory_count: i % 3 === 0 ? 4 : null,
}))

const CUSTOMERS: CustomerLine[] = [
  { id: "c1", name: "Ana Popescu", email: "ana@example.com", location: "Cluj, RO", href: "/app/contacts/open?from=customer&id=c1", lastOrder: { title: "Preset pack 1", day: "Dec 3, 2026" }, orders: 3, spent: "$57.00", joined: "Nov 2, 2026" },
  { id: "c2", name: "", email: "someone.with.a.very.long.address@example-domain-that-goes-on.com", location: null, href: "/app/contacts/open?from=customer&id=c2", lastOrder: null, orders: 0, spent: "$0.00", joined: "Dec 1, 2026" },
]

const MEMBERSHIPS = [
  { id: "m1", title: "Monthly studio club with every sample pack, stem and preset released this year", status: "published", cover: null, monthlyPriceCents: 900, yearlyPriceCents: 9000, stats: { members: 1284, trialing: 3, pastDue: 2, cancelling: 1, monthlyCents: 1155600 } },
  { id: "m2", title: "Draft club", status: "draft", cover: null, monthlyPriceCents: null, yearlyPriceCents: null, stats: { members: 0, trialing: 0, pastDue: 0, cancelling: 0, monthlyCents: 0 } },
]

function Screen() {
  switch (which) {
    case "products":
      return <ProductsClient products={PRODUCTS} creatorUsername="mia" creatorId="11111111-1111-4111-8111-111111111111" />
    case "products-empty":
      return <ProductsClient products={[]} creatorUsername="mia" creatorId="11111111-1111-4111-8111-111111111111" />
    case "products-failed":
      return <ProductsClient products={[]} creatorUsername="mia" creatorId="11111111-1111-4111-8111-111111111111" readFailed />
    case "products-partial":
      return <ProductsClient products={PRODUCTS.slice(0, 3)} creatorUsername="mia" creatorId="11111111-1111-4111-8111-111111111111" readFailed />
    case "customers":
      return <CustomersView rows={CUSTOMERS} />
    case "customers-failed":
      return <CustomersView rows={null} />
    case "offers-empty":
      return <OffersClient initialOffers={[]} products={[]} collections={[]} currency="usd" ready sold={{}} />
    case "offers-failed":
      return <OffersClient initialOffers={[]} products={[]} collections={[]} currency="usd" ready sold={{}} readFailed />
    case "coupons-empty":
      return <CouponsClient creatorId="c1" initialCoupons={[]} products={[]} currency="USD" />
    case "coupons-failed":
      return <CouponsClient creatorId="c1" initialCoupons={[]} products={[]} currency="USD" readFailed />
    case "community-empty":
      return <CommunityList rows={[]} available limit={{ max: 2, owned: 0 }} />
    case "community-failed":
      return <CommunityList rows={[]} available limit={{ max: 2, owned: 0 }} failed />
    case "memberships":
      return <CreatorMembershipsList rows={MEMBERSHIPS} />
    case "memberships-failed":
      return <CreatorMembershipsList rows={[]} failed />
    default:
      return <p>Unknown screen {which}</p>
  }
}

createRoot(document.getElementById("app")!).render(
  <LanguageProvider>
    <div style={{ background: "#f8f9fa", minHeight: "100vh" }} data-screen={which}>
      <Screen />
    </div>
  </LanguageProvider>,
)
