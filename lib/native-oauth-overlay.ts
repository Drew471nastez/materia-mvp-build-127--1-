/**
 * ===========================================================================
 *  THE SIGN IN OVERLAY ALWAYS COMES DOWN (round 81)
 * ===========================================================================
 * Google or Apple sign in on the phone opens a browser sheet (a Chrome Custom
 * Tab on Android) with the native loading overlay already up behind it
 * (nativeAuthStart, before Browser.open). Three things can happen next, in any
 * order and with any gap between them:
 *
 *   browserFinished  the sheet closed (Capacitor Browser)
 *   resume           the app's own activity is in front again (appStateChange)
 *   appUrlOpen       the deep link came back with a code, and the exchange runs
 *                    (lib/native-oauth.ts handleOAuthCallback)
 *
 * The overlay used to come down only from the login or signup page's own
 * browserFinished handler, 400 ms later. A resume re-showed it whenever
 * __oauthStarting was still set, and nothing took it down again: a resume that
 * came after that timer had already run, a browserFinished that never fired
 * (it does not on every Android browser), a page whose handler was gone, or a
 * stale nativeAuthInProgress flag that made the guarded nativeAppReady a no-op.
 * The person who backed out of Google stayed behind a spinner.
 *
 * NOW every browserFinished and every resume during a sign in arms one settle
 * timer (re-armed by the next event, so the last one counts). When it fires:
 *
 *   an exchange is running or just finished   leave the overlay: the exchange
 *                                             navigates, and the page it lands
 *                                             on takes the overlay down
 *   otherwise                                 the person cancelled: the flags
 *                                             are cleared, the pages are told
 *                                             (NATIVE_OAUTH_CANCELLED) and the
 *                                             overlay comes down, unguarded,
 *                                             because no exchange owns it
 *
 * A resume with no sign in about (lock screen, app switcher) touches nothing,
 * so /app and /library keep their own overlay timing (NativeAuthGate).
 */

/** A window event the login and signup pages listen for, to stop their own spinners. */
export const NATIVE_OAUTH_CANCELLED = "storelib:native-oauth-cancelled"

/** How long after the last browserFinished or resume a deep link may still arrive. Android delivers it before the resume (onNewIntent comes first); this is the margin. */
export const SETTLE_MS = 800
/** A browserFinished or resume this soon after a sign in was seen running still belongs to it, even when the page has already cleared its flag. */
export const RECENT_MS = 15_000
/** An exchange that finished this recently owns the overlay: it is navigating. */
export const EXCHANGE_OWNS_MS = 15_000

type Flags = { __oauthStarting?: boolean; __appleOAuthStarting?: boolean }

export interface OverlayDeps {
  /** The window's sign in flags, set by the login and signup pages. */
  flags: Flags
  /** Show (or keep) the native overlay (lib/native-bridge.ts nativeAuthStart). */
  show(): void
  /** Take the overlay down without asking nativeAuthInProgress (nativeAppReadyForce). */
  dismiss(): void
  /** The pages' cue to stop their buttons' spinners. */
  cancelled(): void
  now(): number
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

export interface NativeOAuthOverlay {
  browserFinished(): void
  resume(): void
  exchangeStarted(): void
  exchangeFinished(): void
}

export function createNativeOAuthOverlay(d: OverlayDeps): NativeOAuthOverlay {
  let timer: unknown = null
  let exchanging = false
  let exchangeEndedAt = -Infinity
  let pendingSeenAt = -Infinity

  const pending = () => Boolean(d.flags.__oauthStarting || d.flags.__appleOAuthStarting)
  const exchangeOwns = () => exchanging || d.now() - exchangeEndedAt < EXCHANGE_OWNS_MS
  const disarm = () => {
    if (timer !== null) d.clearTimeout(timer)
    timer = null
  }
  const settle = () => {
    timer = null
    if (exchangeOwns()) return
    d.flags.__oauthStarting = false
    d.flags.__appleOAuthStarting = false
    pendingSeenAt = -Infinity
    d.cancelled()
    d.dismiss()
  }
  /* Whether this event belongs to a sign in: one running now, or one seen running a moment ago. */
  const inFlow = () => {
    if (pending()) pendingSeenAt = d.now()
    return d.now() - pendingSeenAt < RECENT_MS
  }
  const arm = () => {
    disarm()
    timer = d.setTimeout(settle, SETTLE_MS)
  }

  return {
    browserFinished() {
      if (exchangeOwns() || !inFlow()) return
      arm()
    },
    resume() {
      if (exchanging) return d.show()
      if (exchangeOwns() || !inFlow()) return
      /* Up before the WebView paints the form behind it; the settle timer takes it down if no deep link follows. */
      if (pending()) d.show()
      arm()
    },
    exchangeStarted() {
      exchanging = true
      disarm()
    },
    exchangeFinished() {
      exchanging = false
      exchangeEndedAt = d.now()
    },
  }
}

let shared: NativeOAuthOverlay | null = null

/** The one coordinator of this page, wired to the bridge and the window. Null outside a browser. */
export function nativeOAuthOverlay(): NativeOAuthOverlay | null {
  if (typeof window === "undefined") return null
  if (shared) return shared
  shared = createNativeOAuthOverlay({
    flags: window as unknown as Flags,
    show: () => {
      try {
        ;(window as unknown as { StorelibNative?: { authStart?: () => void } }).StorelibNative?.authStart?.()
      } catch {
        /* no bridge: a browser */
      }
    },
    dismiss: () => {
      try {
        ;(window as unknown as { StorelibNative?: { appReady?: () => void } }).StorelibNative?.appReady?.()
      } catch {
        /* no bridge: a browser */
      }
    },
    cancelled: () => {
      try {
        window.dispatchEvent(new Event(NATIVE_OAUTH_CANCELLED))
      } catch {
        /* nothing listening */
      }
    },
    now: () => Date.now(),
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (h) => window.clearTimeout(h as number),
  })
  return shared
}
