/**
 * Round 89, for scripts/check-explore-hero-fit-r89.mjs: the real ExploreHero
 * as /community/ draws it (mode "communities") and as /explore draws it
 * (the product nouns rolling), both with the switcher in the chip.
 *
 *   #communities | #products
 */
import React from "react"
import { createRoot } from "react-dom/client"
import { ExploreHero, type DiscoverMode } from "@/components/explore/explore-hero"

function Host() {
  const [q, setQ] = React.useState("")
  const [mode, setMode] = React.useState<DiscoverMode>(location.hash === "#communities" ? "communities" : "products")
  return <ExploreHero query={q} onQueryChange={setQ} mode={mode} onModeChange={setMode} />
}

createRoot(document.getElementById("app")!).render(
  <div id="host" style={{ background: "#f8f9fa" }}>
    <Host />
  </div>,
)
