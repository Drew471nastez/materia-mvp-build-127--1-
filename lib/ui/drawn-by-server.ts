"use client"

import { useState, useSyncExternalStore } from "react"

const never = () => () => {}

/**
 * WAS THIS DRAWN BY THE SERVER? True for a component rendered while the page
 * hydrates (its markup came in the HTML), false for one mounted by the
 * browser afterwards (a client navigation, a list that grew). Kept for the
 * life of the component, so the render after hydration does not change it.
 *
 * What it is for: a picture that fades in when it arrives is drawn hidden
 * until it has loaded. Drawn by the server that meant hidden in the HTML, so
 * a picture the browser already had stayed invisible until the page's
 * scripts had run and then popped in (round 18, the owner: "when I land on
 * the community feed, the posts and their pictures flash"). A picture in the
 * HTML is shown as soon as the browser has it, as any page's picture is.
 */
export function useDrawnByServer(): boolean {
  const hydrating = !useSyncExternalStore(never, () => true, () => false)
  const [drawnByServer] = useState(hydrating)
  return drawnByServer
}

/**
 * IS THIS RENDER IN THE BROWSER? False on the server (and so in the HTML),
 * true for anything the browser renders itself (round 77).
 *
 * What it is for: a route's loading screen. In the HTML it is the fallback
 * streamed before the page, and the CDN keeps that stream as it was drawn,
 * so every visitor's document carries the loading screen first and the page
 * after it. A grey card grid there was painted and then replaced on every
 * visit, even when the whole page came from the CDN at once (1.2s of grey
 * cards on a slow phone, scripts/check-explore-community-r77.mjs). Rendered
 * by the browser, on a move inside the site, the same screen is real
 * feedback for a page that is still on its way. A fallback in the HTML is
 * never hydrated, so its server answer is never compared with this one.
 */
export function useRenderedInBrowser(): boolean {
  return useSyncExternalStore(never, () => true, () => false)
}
