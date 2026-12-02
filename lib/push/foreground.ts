/**
 * ===========================================================================
 *  A PUSH THAT ARRIVES WITH THE APP OPEN (r79)
 * ===========================================================================
 * The app asks iOS and Android to show a push even while Storelib is in
 * front (capacitor.config.ts PushNotifications.presentationOptions). That
 * setting is read when the app is built, so a phone on an older build shows
 * nothing at all: a sale made while the seller had the app open went
 * unseen, the push only logged.
 *
 * lib/push/client.ts reads the phone's delivered list a moment after the
 * push: when the system showed it (it is in the list), nothing more is done;
 * when it did not, Storelib's own banner shows it once
 * (components/notifications/push-banner.tsx). So a phone never shows the
 * same sale twice, and never none.
 *
 * Pure and browser safe, for tests/native-push-r79.test.ts.
 */
import { pushTapTarget } from "./tap"

export const PUSH_BANNER_EVENT = "storelib:push-banner"
/** How long after the push the delivered list is read: the system has shown its own by then. */
export const FOREGROUND_CHECK_MS = 700
/** How long Storelib's banner stays before it goes by itself. */
export const BANNER_MS = 6000

export interface PushBanner {
  title: string
  body: string
  /** Where a tap goes (lib/push/tap.ts), or null when it only shows. */
  to: string | null
  /** Pushes with the same key replace each other, like on the lock screen. */
  key: string
}

type Shown = { id?: string; title?: string; body?: string; data?: unknown }

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "")

/** The banner to show for a push received in the foreground, or null when the system already showed it or there is nothing to say. */
export function foregroundBanner(push: Shown, delivered: readonly Shown[]): PushBanner | null {
  const title = clip(push.title, 80)
  const body = clip(push.body, 160)
  if (!title && !body) return null
  const shown = delivered.some((d) => (push.id && d.id === push.id) || (clip(d.title, 80) === title && clip(d.body, 160) === body))
  if (shown) return null
  const data = (push.data && typeof push.data === "object" ? push.data : {}) as Record<string, unknown>
  const to = pushTapTarget(data)
  const key = typeof data.orderId === "string" ? `sale:${data.orderId}` : typeof data.url === "string" ? data.url : title
  return { title: title || "Storelib", body, to, key }
}
