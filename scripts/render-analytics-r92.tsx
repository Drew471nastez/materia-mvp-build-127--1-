/**
 * The real AnalyticsReports, fed by the real report rules (lib/analytics/reports.ts), for
 * scripts/check-analytics-r92.mjs. `?visitors=N` makes a store with N visitors this week, each
 * opening the home page only, and six iOS visitors the week before: the owner's screenshot
 * (Funnel: Visitors 1, Product 0; Operating systems: iOS 1, -83%) at N=1. `?visitors=200` is a
 * busy store whose funnel has a real drop, with product views, carts and checkouts.
 */
import React from "react"
import { createRoot } from "react-dom/client"
import { AnalyticsReports } from "@/app/(storelib)/app/analytics/analytics-reports"
import { PlatformSettingsProvider } from "@/components/platform/platform-settings-context"
import { buildReports, type StepRow, type ViewRow } from "@/lib/analytics/reports"
import type { OrderRow } from "@/lib/orders/order-view"

const DAY = 86_400_000
const end = Date.now()
const start = end - 7 * DAY
const count = Math.max(0, Number(new URLSearchParams(location.search).get("visitors") ?? "1") || 0)

const view = (i: number, t: number, os: string, path = "/", product: string | null = null): ViewRow => ({
  id: `e${i}-${path}`,
  session_id: `s${i}`,
  visitor_id: `v${i}`,
  created_at: new Date(t).toISOString(),
  source_category: "direct",
  referrer_domain: "Direct",
  country_code: "RO",
  device_type: "mobile",
  browser: "Safari",
  os,
  property_type: "website",
  property_id: null,
  path,
  page_title: path === "/" ? "Home" : "Linen shirt",
  product_id: product,
})

const views: ViewRow[] = []
const steps: StepRow[] = []
for (let i = 0; i < count; i++) {
  const t = end - DAY * 3 + i * 60_000
  views.push(view(i, t, "iOS"))
  /* A busy store: two in five open a product, half of those add it, half of those check out. */
  if (count >= 20 && i % 5 < 2) {
    views.push(view(i, t + 30_000, "iOS", "/products/linen-shirt", "linen-shirt"))
    if (i % 5 === 0) steps.push({ event_type: "buy_click", session_id: `s${i}`, visitor_id: `v${i}`, created_at: new Date(t + 60_000).toISOString(), property_type: "website" })
    if (i % 10 === 0) steps.push({ event_type: "checkout_start", session_id: `s${i}`, visitor_id: `v${i}`, created_at: new Date(t + 90_000).toISOString(), property_type: "website" })
  }
}
/* Half of the busy store's checkouts end in an order. */
const orders: OrderRow[] = count >= 20 ? Array.from({ length: Math.floor(count / 20) }, (_, i) => ({ id: `o${i}`, product_id: "linen-shirt", amount_cents: 4900, quantity: 1, status: "completed", created_at: new Date(end - DAY * 2 + i * 60_000).toISOString(), buyer_country_code: "RO" }) as OrderRow) : []
/* The week before: six iOS visitors. */
for (let i = 0; i < 6; i++) views.push(view(1000 + i, start - DAY * 2 + i * 60_000, "iOS"))

const reports = buildReports({
  views,
  steps,
  orders,
  window: { start, end },
  timeZone: "Europe/Bucharest",
  mainDomain: "storelib.com",
  productTitles: { "linen-shirt": "Linen shirt" },
  productTypes: { "linen-shirt": "physical" },
})

const w = window as unknown as { fetch: typeof fetch }
w.fetch = (async () => new Response(JSON.stringify({ reports, truncated: false }), { headers: { "content-type": "application/json" } })) as typeof fetch

createRoot(document.getElementById("app")!).render(
  <PlatformSettingsProvider exploreMarketplace={false} buyerHeaderLight={false} physicalCommerce>
    <div style={{ background: "#f8f9fa" }} className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <AnalyticsReports start={new Date(start)} end={new Date(end)} product="all" />
    </div>
  </PlatformSettingsProvider>,
)
