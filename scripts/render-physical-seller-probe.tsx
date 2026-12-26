import React from "react"
import { createRoot } from "react-dom/client"
import { SWRConfig } from "swr"
import { PlatformSettingsProvider } from "@/components/platform/platform-settings-context"
import { usePhysicalSeller } from "@/components/physical/use-physical-seller"
import { DesktopSidebarContent, NAV_ICONS } from "@/components/app/sidebar-desktop-nav"

function Seller() {
  const physical = usePhysicalSeller()
  return <div id="seller" data-physical={String(physical)}>{physical ? "Inventory · Size charts" : "Collections"}</div>
}
const params = new URLSearchParams(location.search)
const enabled = params.get("enabled") !== "0"
let calls = 0
window.fetch = async () => {
  calls++
  document.body.dataset.calls = String(calls)
  await new Promise((resolve) => setTimeout(resolve, 60))
  return { ok: params.get("error") !== "1", json: async () => ({ hasPhysicalProducts: params.get("physical") === "1" }) } as Response
}
const items = Array.from({ length: 22 }, (_, i) => ({ href: i ? `/app/item-${i}` : "/app", label: i ? `Item ${i}` : "Dashboard", icon: NAV_ICONS.dashboard }))
createRoot(document.getElementById("root")!).render(
  <SWRConfig value={{ provider: () => new Map(), shouldRetryOnError: false }}>
    <PlatformSettingsProvider exploreMarketplace={false} buyerHeaderLight={false} physicalCommerce={enabled}>
      <Seller /><div hidden><Seller /></div>
      <aside style={{ width: 240, height: 420, display: "flex", flexDirection: "column" }}>
        <DesktopSidebarContent items={items} expandedGroups={new Set()} onToggle={() => {}} onForceNavigate={() => {}} settingsLabel="Settings" upgradeTitle="Upgrade" upgradeSubtitle="Plans" />
      </aside>
    </PlatformSettingsProvider>
  </SWRConfig>,
)
