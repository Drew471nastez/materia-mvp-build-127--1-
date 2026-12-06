/**
 * "POWERED BY STORELIB" ON A WEBSITE DRAWN BY STORELIB'S OWN THEME ENGINE
 * (wave 19). Theme websites imported from a theme file already say it
 * (lib/storelib-theme/compat/powered-by.ts); a website on the native engine
 * said nothing at all, on every plan. Now the same rule draws the same line:
 * shown unless the creator turned it off in Theme settings (storelib_show_badge)
 * AND the owner's plan may remove branding (Grow, Pro). Decided on the server
 * from the owner's plan at render time, never stored: a plan that ends shows
 * it again by itself. A plan that could not be read shows it.
 */
import { creatorSitePlan } from "@/lib/sites/plan-server"
import { siteLimits } from "@/lib/sites/plan"
import { poweredByLine, poweredByShown } from "@/lib/storelib-theme/compat/powered-by"

/** The line's markup when it is shown, else null. Asked by the page before it draws (an async component is not a JSX element in this setup). */
export async function siteBadgeHtml(creatorId: string, settings: Record<string, unknown> | null | undefined): Promise<string | null> {
  const removeBranding = await creatorSitePlan(creatorId).then((plan) => siteLimits(plan).removeBranding, () => false)
  return poweredByShown(settings, removeBranding) ? poweredByLine() : null
}
