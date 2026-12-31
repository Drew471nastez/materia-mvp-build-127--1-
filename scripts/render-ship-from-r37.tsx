/**
 * Where a seller says their parcels ship from, for scripts/check-ship-from-r37.mjs:
 * the real Settings panels, against the probe's server (which answers every
 * /api call with the real checks and keeps what is saved).
 *
 *   ?view=locations   Settings › Locations (Add location, edit a location)
 *   ?view=delivery    Settings › Shipping and delivery (the first question, Quick setup's Ships from)
 *   ?view=store       Settings › Store details (Business details, Where orders ship from)
 *
 * Inside the scroller app/(storelib)/app/layout.tsx gives every /app page
 * (.app-content-scroll, its height and its room under the content), under a
 * stand in for the phone's bottom bar the height the real one takes
 * (--app-nav-top).
 */
import React from "react"
import { createRoot } from "react-dom/client"
import { SWRConfig } from "swr"
import { PlatformSettingsProvider } from "@/components/platform/platform-settings-context"
import { StoreCurrencyProvider } from "@/lib/store/currency-context"
import { ShippingSettings } from "@/components/physical/shipping-settings"
import { StoreDetailsPanel } from "@/components/app/settings/store-details-panel"
import { Toaster } from "@/components/ui/toaster"

const params = new URLSearchParams(location.search)
const view = params.get("view") ?? "locations"

createRoot(document.getElementById("app")!).render(
  <SWRConfig value={{ provider: () => new Map(), shouldRetryOnError: false }}>
    <PlatformSettingsProvider exploreMarketplace={false} buyerHeaderLight={false} physicalCommerce>
      <StoreCurrencyProvider currency={params.get("currency") ?? "USD"}>
        <main className="h-[calc(100svh_-_68px_-_env(safe-area-inset-top,_0px))] md:h-[calc(100svh-58px-env(safe-area-inset-top,_0px))] overflow-y-auto app-content-scroll bg-[#f8f9fa]" style={{ marginTop: 68 }}>
          <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
            <h1 className="mb-4 text-[24px] font-bold text-[#1a1a2e] sm:text-[28px]">Settings</h1>
            <form onSubmit={(e) => e.preventDefault()}>
              {view === "store" ? <StoreDetailsPanel /> : <ShippingSettings part={view === "delivery" ? "delivery" : "locations"} />}
            </form>
          </div>
        </main>
        <div data-probe-nav="" aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 z-[55] md:hidden" style={{ height: "var(--app-nav-top)", background: "rgba(26,26,46,0.85)" }} />
        <Toaster />
      </StoreCurrencyProvider>
    </PlatformSettingsProvider>
  </SWRConfig>,
)
