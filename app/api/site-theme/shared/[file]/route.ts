/**
 * ===========================================================================
 *  STORELIB'S OWN HEAD CSS AND JS FOR A LIVE IMPORTED THEME (round 76)
 * ===========================================================================
 * `/api/site-theme/shared/<name>.<hash>.<css|js>`, on the website's own host:
 * the fixes and the head script every live page used to carry inline
 * (lib/storelib-theme/compat/shared-head.ts). The same for every visitor and
 * every store, nothing personal: today's hash is kept a year by the browser
 * and the CDN, `immutable`; an older hash (a page drawn before a deploy) is
 * answered with today's file for a minute.
 */
import { sharedHeadCache, sharedHeadFile } from "@/lib/storelib-theme/compat/shared-head"

export const runtime = "nodejs"

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Cross-Origin-Resource-Policy": "cross-origin",
  "X-Content-Type-Options": "nosniff",
}

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const f = sharedHeadFile(decodeURIComponent((await params).file))
  if (!f) return new Response("Not found", { status: 404, headers: { ...headers, "Cache-Control": "public, max-age=60" } })
  const cache = sharedHeadCache(f.current)
  return new Response(f.body, { headers: { ...headers, "Content-Type": f.type, "Cache-Control": cache, "Vercel-CDN-Cache-Control": cache } })
}
