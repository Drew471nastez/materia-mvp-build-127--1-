/**
 * Round 89's creator app screens for scripts/check-visual-hunt-r89.mjs, drawn
 * by their real components with long, real-looking data, inside the /app
 * language provider (the probe sets the language in localStorage first):
 *
 *   ?which=home         the shell (AppSidebar) around Home, a long name
 *   ?which=products     products with long names and big prices
 *   ?which=customers    buyers with a long name and a long address
 *   ?which=memberships  a long title and big member counts
 *   ?which=onboarding   the onboarding, opened
 *   ?which=toasts       a long toast over the shell's pill
 *   ?which=analytics    Analytics, its figures counted from 300 visits
 */
import React, { Suspense } from "react"
import { createRoot } from "react-dom/client"
import { LanguageProvider } from "@/lib/i18n"
import { LocaleProvider } from "@/components/locale-provider"
import { SWRProvider } from "@/lib/swr-config"
import { AppSidebar } from "@/components/app/sidebar"
import { DashboardClient } from "@/components/app/dashboard-client"
import { ProductsClient } from "@/app/(storelib)/app/products/products-client"
import { CustomersView, type CustomerLine } from "@/app/(storelib)/app/customers/customers-view"
import { CreatorMembershipsList } from "@/components/memberships/creator-list"
import { CreatorOnboardingModal } from "@/components/app/creator-onboarding-modal"
import { Toaster } from "@/components/ui/toaster"
import { toast } from "@/hooks/use-toast"
import { PayoutsClient } from "@/app/(storelib)/app/payouts/payouts-client"
import { SettingsFormNew } from "@/components/app/settings-form-new"
import { WebsiteBuilderClient, type WebsiteSummary } from "@/app/(storelib)/app/website-builder/website-builder-client"
import { CouponsClient } from "@/app/(storelib)/app/coupons/coupons-client"
import { buildReports } from "@/lib/analytics/reports"
import { AnalyticsClient } from "@/app/(storelib)/app/analytics/analytics-client"
import { MobileNavPill } from "@/components/app/sidebar-mobile-nav"
import { NAV_ICONS, NAV_ICONS_EXTRA } from "@/components/app/sidebar-desktop-nav"

const which = new URLSearchParams(location.search).get("which") || "home"
const at = (d: number) => new Date(Date.UTC(2026, 11, 1 + d)).toISOString()
/* Analytics' figures: counted by the real buildReports from rows; commerce's cards refuse, so only the figures are drawn. */
window.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input instanceof Request ? input.url : input)
  if (url.includes("/api/analytics/commerce")) return new Response("{}", { status: 500 })
  if (url.includes("/api/analytics/reports")) {
    const q = new URL(url, location.href).searchParams
    const end = Number(q.get("end")) || Date.parse(q.get("end") || "") || Date.UTC(2026, 11, 10)
    const start = Number(q.get("start")) || Date.parse(q.get("start") || "") || end - 7 * 86_400_000
    const span = { start, end }
    const views = Array.from({ length: 300 }, (_, i) => ({
      session_id: `s${i}`, visitor_id: `v${i % 200}`, created_at: new Date(start + ((end - start) * i) / 300).toISOString(),
      source_category: ["direct", "social_instagram", "organic_search"][i % 3], referrer_domain: "Direct",
      country_code: "DE", country_name: "Germany", city: "Garmisch-Partenkirchen", device_type: i % 2 ? "mobile" : "desktop",
      browser: "Safari", os: "iOS", page_url: "https://storelib.com/hohenzollern-fotografie", utm_campaign: null,
    }))
    const reports = buildReports({ views, steps: [], orders: [], window: span, previous: null, timeZone: "UTC", mainDomain: "storelib.com", productTitles: {} } as never)
    return new Response(JSON.stringify({ reports, allTime: { views: views.length, orders: 0, salesCents: 0 }, truncated: false }), { headers: { "content-type": "application/json" } })
  }
  return new Response("{}", { status: 200 })
}) as typeof fetch
window.open = (() => null) as typeof window.open
;(window as unknown as Record<string, unknown>).__toast = toast

const LONG = "Fotografie Masterklasse für Fortgeschrittene: Lichtsetzung, Bildkomposition und Nachbearbeitung"
const PRODUCTS = Array.from({ length: 9 }, (_, i) => ({
  id: `00000000-0000-4000-8000-00000000000${i}`,
  creator_id: "11111111-1111-4111-8111-111111111111",
  title: i === 2 ? LONG : i === 5 ? "Lightroom-Voreinstellungspaket-Sammlungserweiterungsbundle" : `Preset pack ${i + 1}`,
  type: i % 3 === 0 ? "physical" : "digital",
  price_cents: i === 2 ? 1_249_900 : 1900 + i * 500,
  status: i === 4 ? "draft" : "published",
  thumbnail_url: null,
  slug: `preset-pack-${i + 1}`,
  created_at: at(i),
  sales_count: i === 2 ? 128_431 : i * 3,
  inventory_count: i % 3 === 0 ? 12_840 : null,
}))

const CUSTOMERS: CustomerLine[] = [
  { id: "c1", name: "Maximilian Alexander von Hohenzollern-Sigmaringen", email: "maximilian.alexander.von.hohenzollern@beispiel-unternehmen.de", location: "Garmisch-Partenkirchen, DE", href: "/app/contacts/open?from=customer&id=c1", lastOrder: { title: LONG, day: "3. Dez. 2026" }, orders: 1284, spent: "12.345.678,90 €", joined: "2. Nov. 2026" },
  { id: "c2", name: "", email: "someone.with.a.very.long.address@example-domain-that-goes-on.com", location: null, href: "/app/contacts/open?from=customer&id=c2", lastOrder: null, orders: 0, spent: "0,00 €", joined: "1. Dez. 2026" },
]

const MEMBERSHIPS = [
  { id: "m1", title: "Monatlicher Studioclub mit allen Samplepaketen, Stems und Voreinstellungen dieses Jahres", status: "published", cover: null, monthlyPriceCents: 99_900, yearlyPriceCents: 999_000, stats: { members: 128_431, trialing: 3_204, pastDue: 2_118, cancelling: 1_001, monthlyCents: 1_283_045_600 } },
  { id: "m2", title: "Entwurf", status: "draft", cover: null, monthlyPriceCents: null, yearlyPriceCents: null, stats: { members: 0, trialing: 0, pastDue: 0, cancelling: 0, monthlyCents: 0 } },
]

const steps = ["welcome", "branding", "product", "payouts", "onepage", "sale"].map((id, i) => ({
  id, title: id, description: `${id} step`, tooltip: "", completed: i < 4, href: "/app",
}))

const now = Date.UTC(2026, 11, 10, 12)
const ago = (m: number) => new Date(now - m * 60_000).toISOString()
const installs = (n: number) => Array.from({ length: n }, (_, i) => ({
  id: `site-${i}`, name: i === 1 ? "Hohenzollern Fotografie und Gestaltung Sommerkollektion 2026" : `Site ${i + 1}`, status: i === 0 ? "published" : "draft", theme_id: "storelib-default",
  created_at: ago(60 * 48), updated_at: ago(60 * (i + 1)), published_at: i === 0 ? ago(60) : null,
  snapshot_url: null, snapshot_mobile_url: null, snapshot_updated_at: null, saved_at: ago(60 * (i + 1)),
  theme: { name: "Storelib Default", version: "1.0.0", slug: "storelib-default" }, settings: null,
})) as unknown as WebsiteSummary[]
const PAYMENTS = Array.from({ length: 12 }, (_, i) => ({
  id: `o${i}`, amount_cents: i === 0 ? 129_999_900 : 2900 + i * 100, fee_cents: 90, currency: "eur", created_at: ago(i * 600), status: i === 3 ? "refunded" : "completed",
  buyer_email: i === 0 ? "maximilian.alexander.von.hohenzollern@beispiel-unternehmen.de" : `kunde${i}@example.com`, product_id: "p1",
  buyer_first_name: i === 0 ? "Maximilian Alexander" : "Ana", buyer_last_name: i === 0 ? "von Hohenzollern-Sigmaringen" : "Pop", payment_method: "card", card_brand: "visa", card_last4: "4242",
  product: { title: LONG },
}))

function Shell({ children, pill = false }: { children: React.ReactNode; pill?: boolean }) {
  return (
    <div className="h-svh overflow-hidden bg-[#111111] md:bg-[#131316] app-no-scrollbar">
      <AppSidebar
        creatorSlug="hohenzollern-fotografie"
        username="hohenzollern-fotografie"
        storePublished
        displayName="Maximilian Alexander von Hohenzollern-Sigmaringen"
        stripeConnected
        stripeStatus="connected"
        onePagePublished
        setupProgress={{ completed: 4, total: 7 }}
        businesses={[]}
      />
      <main className="h-svh pt-[calc(68px_+_env(safe-area-inset-top,_0px))] md:pt-[calc(58px+env(safe-area-inset-top,_0px))] md:pl-[240px] bg-[#f8f9fa] md:bg-white overflow-hidden app-main-content">
        <div className="h-[calc(100svh_-_68px_-_env(safe-area-inset-top,_0px))] md:h-[calc(100svh-58px-env(safe-area-inset-top,_0px))] overflow-y-auto app-content-scroll">{children}</div>
      </main>
      {pill ? (
        <MobileNavPill
          menuOpen={false}
          onToggleMenu={() => {}}
          onCloseMenu={() => {}}
          onNavigate={() => {}}
          icons={{ home: NAV_ICONS.dashboard, orders: NAV_ICONS.orders, products: NAV_ICONS.products, analytics: NAV_ICONS.analytics, settings: NAV_ICONS_EXTRA.settings }}
        />
      ) : null}
      <Toaster />
    </div>
  )
}

function Screen() {
  switch (which) {
    case "home":
      return (
        <Shell>
          <DashboardClient creatorId="c1" displayName="Maximilian Alexander von Hohenzollern-Sigmaringen" initialSetupSteps={steps as never} productIds={["p0", "p1", "p2"]} creatorHandle="hohenzollern-fotografie" websiteDomain="hohenzollern-fotografie-und-gestaltung.de" websitePublished sharePlatforms={[]} />
        </Shell>
      )
    case "products":
      return <Shell><ProductsClient products={PRODUCTS} creatorUsername="hohenzollern-fotografie" creatorId="11111111-1111-4111-8111-111111111111" /></Shell>
    case "products-empty":
      return <Shell><ProductsClient products={[]} creatorUsername="hohenzollern-fotografie" creatorId="11111111-1111-4111-8111-111111111111" /></Shell>
    case "customers":
      return <Shell><CustomersView rows={CUSTOMERS} /></Shell>
    case "memberships":
      return <Shell><CreatorMembershipsList rows={MEMBERSHIPS} /></Shell>
    case "onboarding":
      return <CreatorOnboardingModal open onClose={() => {}} />
    case "toasts":
      return <Shell pill><div className="h-[2000px]" /></Shell>
    case "payouts":
      return (
        <Shell>
          <div className="px-4 py-6 sm:px-6 lg:px-8 max-w-[1200px] mx-auto space-y-6">
            <h1 className="text-[24px] sm:text-[28px] font-bold text-[#1a1a2e]">Auszahlungen</h1>
            <PayoutsClient
              paymentsReady
              creator={{ id: "c1", stripe_account_id: "acct_1", default_currency: "eur" } as never}
              initialData={{ balanceCurrency: "eur", salesCurrency: "eur", pendingAmount: 98_765_432_10, availableBalance: 1_234_567_89, stripeRead: true, negativeBalance: 0, activeDisputeCount: 2, totalDisputedAmount: 1_234_500, taxData: null }}
              initialOrders={PAYMENTS as never}
            />
          </div>
        </Shell>
      )
    case "analytics":
      return <Shell><AnalyticsClient creatorId="c1" userId="u1" products={[{ id: "p1", title: LONG }] as never} properties={{ onePageId: null, websites: [], defaultWebsite: null }} /></Shell>
    case "settings":
      return (
        <Shell>
          <SettingsFormNew
            profile={{ id: "u1", email: "maximilian.alexander.von.hohenzollern@beispiel-unternehmen.de", full_name: "Maximilian Alexander von Hohenzollern-Sigmaringen", display_name: "Maximilian Alexander von Hohenzollern-Sigmaringen", first_name: "Maximilian Alexander", last_name: "von Hohenzollern-Sigmaringen", username: "hohenzollern-fotografie", avatar_url: null, bio: "", country: "DE", created_at: ago(9999), updated_at: ago(9999) } as never}
            creator={{ id: "c1", user_id: "u1", slug: "hohenzollern-fotografie", username: "hohenzollern-fotografie", display_name: "Maximilian", stripe_account_id: null, store_published: true } as never}
            websitePublished initialTab={(new URLSearchParams(location.search).get("tab") as never) || "general"}
          />
        </Shell>
      )
    case "sites":
      return <Shell><WebsiteBuilderClient installs={installs(9)} username="hohenzollern-fotografie" /></Shell>
    case "coupons":
      return (
        <Shell>
          <CouponsClient creatorId="c1" products={[]} currency="EUR" initialCoupons={Array.from({ length: 8 }, (_, i) => ({
            id: `k${i}`, creator_id: "c1", code: i === 1 ? "WEIHNACHTSSONDERANGEBOT2026FUERSTAMMKUNDEN" : `SAVE${i}`, discount_type: i % 2 ? "fixed" : "percentage", discount_value: i % 2 ? 1_234_500 : 10, product_ids: null,
            usage_limit: i === 1 ? 100000 : null, usage_count: i * 1234, starts_at: null, expires_at: i === 2 ? ago(-60 * 24 * 30) : null, is_active: i !== 3, created_at: ago(i * 60),
          })) as never} />
        </Shell>
      )
    default:
      return <p>Unknown screen {which}</p>
  }
}

createRoot(document.getElementById("app")!).render(
  <SWRProvider>
    <LocaleProvider>
      <LanguageProvider>
        <Suspense fallback={null}>
          <div data-screen={which}>
            <Screen />
          </div>
        </Suspense>
      </LanguageProvider>
    </LocaleProvider>
  </SWRProvider>,
)
;(window as unknown as { __ran?: boolean }).__ran = true
