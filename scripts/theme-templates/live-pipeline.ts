/*
  A drawn page as the live route sends it when it is opened as a document
  (app/api/site-theme/site/[username]/[[...path]]/route.ts), in the same
  order, for the probes and for scripts/build-live-theme-blocks.mjs.
  `themeBlocks: false` stops before round 78's theme blocks.
*/
import { readierFirstLoad } from "../../lib/storelib-theme/compat/first-load"
import { withAheadPicturesAtLoad } from "../../lib/storelib-theme/compat/ahead-pictures"
import { withSizedMedia } from "../../lib/storelib-theme/compat/sized-media"
import { withEagerFirstCards } from "../../lib/storelib-theme/compat/first-cards"
import { withLcpHint } from "../../lib/storelib-theme/compat/lcp-hint"
import { calmerScripts, runsThirdPartyScripts } from "../../lib/storelib-theme/compat/script-order"
import { withDesktopPrerender } from "../../lib/storelib-theme/compat/prerender"
import { withTouchPrefetch } from "../../lib/storelib-theme/compat/touch-prefetch"
import { withSharedHead } from "../../lib/storelib-theme/compat/shared-head"
import { withSharedThemeBlocks } from "../../lib/storelib-theme/compat/theme-blocks"

export function asLiveDocument(html: string, opts: { themeBlocks?: boolean } = {}): string {
  let h = readierFirstLoad(html).html
  h = withAheadPicturesAtLoad(h).html
  h = withSizedMedia(h).html
  h = withEagerFirstCards(h).html
  h = withLcpHint(h).html
  h = calmerScripts(h).html
  const own = !runsThirdPartyScripts(h)
  if (own) h = withDesktopPrerender(h)
  h = withTouchPrefetch(h, { prerender: own })
  h = withSharedHead(h).html
  return opts.themeBlocks === false ? h : withSharedThemeBlocks(h).html
}
