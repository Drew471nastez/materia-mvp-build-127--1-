/**
 * Round 89, for scripts/check-about-stats-r89.mjs: a creator page's About
 * block (UnifiedSectionRenderer's "about"), composed as
 * scripts/render-creator-no-products.tsx composes it, with Sales, Joined and
 * Products all showing, on the page's own scheme: ?scheme=<preset>.
 */
import { createRoot } from "react-dom/client"
import { UnifiedSectionRenderer } from "@/components/store-builder/unified-section-renderer"
import { resolveStorefrontChrome } from "@/lib/store-builder/storefront-chrome"
import { defaultAboutSettings, defaultGlobalStoreSettings } from "@/lib/store-builder/defaults"

const scheme = new URLSearchParams(location.search).get("scheme") || "default"
const chrome = resolveStorefrontChrome(scheme)
createRoot(document.getElementById("app")!).render(
  <div data-storefront-root="" style={{ background: chrome.pageBackground, minHeight: "100vh", color: chrome.text, ...(chrome.tokens as React.CSSProperties) }}>
    <div data-probe-about="">
      <UnifiedSectionRenderer
        section={{ id: "about", type: "about", order: 0, settings: { ...defaultAboutSettings, showSalesStats: true, showProductsStats: true, colors: { textColor: chrome.text } } } as never}
        creatorName="Maya Ortiz"
        sellerMemberSince="2024-01-01T00:00:00Z"
        sellerTotalSales={128}
        sellerProductsCount={6}
        globalSettings={defaultGlobalStoreSettings as never}
      />
    </div>
  </div>,
)
