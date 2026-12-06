/**
 * "POWERED BY STORELIB" ON A WEBSITE DRAWN BY STORELIB'S OWN THEME ENGINE
 * (wave 19). Theme websites imported from a theme file already say it
 * (lib/storelib-theme/compat/powered-by.ts); a website on the native engine
 * said nothing at all, on every plan. Now the same rule draws the same line:
 * shown unless the creator turned it off in Theme settings (storelib_show_badge)
 * AND the owner's plan may remove branding (Grow, Pro). Decided on the server
 * from the owner's plan, never stored with the site. A plan that could not be
 * read shows it.
 *
 * NO ROUND TRIP FOR MOST PAGES. As on an imported theme (compat-site
 * brandingAsked), the plan is asked only when the setting asks for the line
 * to go: every other site shows it and reads nothing. When it is asked, the
 * answer is held with the published site (its tag, its hour), so the next
 * visitor reads nothing either; a publish clears it, and a plan that ends
 * shows the line again within the hour the page itself is held.
 */
import { unstable_cache } from "next/cache"
import { creatorSitePlan } from "@/lib/sites/plan-server"
import { siteLimits } from "@/lib/sites/plan"
import { hideAsked, poweredByLine, poweredByShown } from "@/lib/storelib-theme/compat/powered-by"
import { PUBLISHED_HOLD_S } from "@/lib/delivery/holds"
import { creatorSiteTag } from "@/lib/website-builder/published-site"

/** Whether the owner's plan may remove branding, held with the published site. A failed read throws, so it is never held. */
const heldRemoveBranding = (creatorId: string) =>
  unstable_cache(async () => siteLimits(await creatorSitePlan(creatorId)).removeBranding, ["site-remove-branding", creatorId], { tags: [creatorSiteTag(creatorId)], revalidate: PUBLISHED_HOLD_S })()

/** The line's markup when it is shown, else null. Asked by the page before it draws (an async component is not a JSX element in this setup). */
export async function siteBadgeHtml(creatorId: string, settings: Record<string, unknown> | null | undefined): Promise<string | null> {
  if (!hideAsked(settings)) return poweredByLine()
  const removeBranding = await heldRemoveBranding(creatorId).catch(() => false)
  return poweredByShown(settings, removeBranding) ? poweredByLine() : null
}
