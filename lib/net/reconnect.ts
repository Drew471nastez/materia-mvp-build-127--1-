/**
 * ===========================================================================
 *  ROUND 70: ASK AGAIN QUIETLY, FOR AS LONG AS IT TAKES, NEVER HOT
 * ===========================================================================
 * The owner, about "Cannot reach the server. You are still signed in. The
 * connection dropped while loading this page": it happens across the whole
 * web app and it must never happen for a blip.
 *
 * Why it still did after rounds AU, 49 and 53 (components/native-auth-gate):
 *
 *   - the screen came after about six seconds of quiet tries (three, at
 *     0.7s, 1.7s and 3s), shorter than a cold Vercel function behind a
 *     phone on a weak cell, or Supabase Auth's slow minute;
 *   - a session read slower than 16s, or a sync trip slower than 12s, went
 *     straight to the screen with no try at all;
 *   - once up, the screen asked ten times (about three minutes) and then
 *     never again: an outage longer than that never cleared by itself;
 *   - it woke only on `online`. A tab brought back to the front, or the app
 *     brought back from the background (where iOS drops the first request
 *     with "The network connection was lost"), waited for the next timer.
 *
 * This is the one schedule every recovery screen uses now:
 *
 *   quietly     tries behind what is on screen, 1s doubling to 30s, half of
 *               each wait as jitter, for RECONNECT_QUIET_MS. A short
 *               "Reconnecting" line only after RECONNECT_NOTICE_MS.
 *   then        the full screen (onPersistent), and the tries go on at the
 *               cap for as long as the screen is up: it comes back by itself
 *               when the connection does, however long that took.
 *   never hot   one try at a time, nothing while the page is hidden, and a
 *               wake (online, visible again, app resumed) starts over from
 *               1s at once instead of waiting out a 30s timer.
 *
 * Browser safe, no imports. Timers and the clock are injectable for tests.
 */

/** First wait, doubling each try. */
export const RECONNECT_BASE_MS = 1_000
/** No wait is longer than this. */
export const RECONNECT_CAP_MS = 30_000
/** How long it asks behind the page before the full screen: a cold function on a weak network, or Supabase Auth's slow minute. */
export const RECONNECT_QUIET_MS = 30_000
/** When the short "Reconnecting" line shows, if it is still asking. */
export const RECONNECT_NOTICE_MS = 4_000
/** Wakes closer together than this are one wake (online and visibilitychange often come in the same moment). */
export const WAKE_DEBOUNCE_MS = 750

/**
 * The wait before try `attempt` (0-based): min(cap, base * 2^attempt), of which
 * the second half is random ("equal jitter"), so a thousand screens that failed
 * in the same second spread out and none waits less than half its step.
 */
export function reconnectDelayMs(attempt: number, random: () => number = Math.random): number {
  const step = Math.min(RECONNECT_CAP_MS, RECONNECT_BASE_MS * 2 ** Math.max(0, attempt))
  return Math.round(step / 2 + (step / 2) * random())
}

export interface ReconnectOptions {
  /** One try. True when it worked (the loop stops). A throw is a try that did not work. */
  attempt: () => Promise<boolean>
  /** Called once, when a try fails after `quietMs` of trying: the moment for the full screen. The tries go on. */
  onPersistent?: () => void
  /** Called once when a try worked. */
  onRecovered?: () => void
  quietMs?: number
  /** Try once at the start, before any wait. */
  immediate?: boolean
  random?: () => number
  now?: () => number
  setTimer?: (fn: () => void, ms: number) => unknown
  clearTimer?: (t: unknown) => void
  /** True while the page is hidden: no try is sent, the next wake sends one. */
  hidden?: () => boolean
}

export interface ReconnectLoop {
  /** Something changed (online, visible, resumed): try now, and start the waits over. */
  wake: () => void
  stop: () => void
  /** For tests and logs. */
  tries: () => number
  persistent: () => boolean
}

export function startReconnect(o: ReconnectOptions): ReconnectLoop {
  const quietMs = o.quietMs ?? RECONNECT_QUIET_MS
  const random = o.random ?? Math.random
  const now = o.now ?? (() => Date.now())
  const setTimer = o.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms))
  const clearTimer = o.clearTimer ?? ((t: unknown) => clearTimeout(t as ReturnType<typeof setTimeout>))
  const hidden = o.hidden ?? (() => typeof document !== "undefined" && document.visibilityState === "hidden")
  const began = now()
  let step = 0
  let count = 0
  let timer: unknown = null
  let inFlight = false
  let stopped = false
  let persistent = false
  let lastTry = -Infinity
  /** A wake that came while a try was out: one more try as soon as it ends. */
  let wokeDuring = false

  const plan = () => {
    if (stopped) return
    if (timer !== null) clearTimer(timer)
    let wait = reconnectDelayMs(step++, random)
    /* The last quiet try lands on the end of the quiet time, so the screen comes then and not up to a step later. */
    if (!persistent) {
      const left = began + quietMs - now()
      if (left > 0) wait = Math.min(wait, left)
    }
    timer = setTimer(() => {
      timer = null
      /* Hidden: nothing is sent. The wake on the way back sends it. */
      if (hidden()) return
      void run()
    }, wait)
  }

  const run = async () => {
    if (stopped || inFlight) return
    inFlight = true
    lastTry = now()
    count++
    let ok = false
    try {
      ok = await o.attempt()
    } catch {
      ok = false
    }
    inFlight = false
    if (stopped) return
    if (ok) {
      stopped = true
      if (timer !== null) clearTimer(timer)
      o.onRecovered?.()
      return
    }
    if (!persistent && now() - began >= quietMs) {
      persistent = true
      o.onPersistent?.()
    }
    if (wokeDuring) {
      wokeDuring = false
      step = 0
      void run()
      return
    }
    plan()
  }

  const wake = () => {
    if (stopped || hidden()) return
    /* A try that began a moment ago already sees what this wake is about. */
    if (now() - lastTry < WAKE_DEBOUNCE_MS) return
    if (inFlight) {
      wokeDuring = true
      return
    }
    if (timer !== null) clearTimer(timer)
    timer = null
    step = 0
    void run()
  }

  if (o.immediate) void run()
  else plan()

  return {
    wake,
    stop: () => {
      stopped = true
      if (timer !== null) clearTimer(timer)
      timer = null
    },
    tries: () => count,
    persistent: () => persistent,
  }
}

/**
 * Calls `wake` when the device or page has a reason to think the connection
 * is back: the browser says online, the tab is shown again, a page comes
 * back from the back/forward cache, or the app comes back from the
 * background on iOS or Android (Capacitor's App plugin, when the shell has
 * it; a suspended WKWebView does not always say visibilitychange). Returns
 * the function that stops listening.
 */
export function onReconnectChance(wake: () => void): () => void {
  if (typeof window === "undefined") return () => {}
  const visible = () => {
    if (document.visibilityState === "visible") wake()
  }
  const shown = (e: PageTransitionEvent) => {
    if (e.persisted) wake()
  }
  window.addEventListener("online", wake)
  document.addEventListener("visibilitychange", visible)
  window.addEventListener("pageshow", shown)
  let removed = false
  const handles: Array<{ remove?: () => unknown }> = []
  try {
    const app = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { App?: { addListener?: (e: string, cb: (s: { isActive?: boolean }) => void) => unknown } } } }).Capacitor
    const add = app?.isNativePlatform?.() ? app.Plugins?.App?.addListener : undefined
    if (add) {
      for (const [event, cb] of [
        ["resume", () => wake()],
        ["appStateChange", (s: { isActive?: boolean }) => s?.isActive && wake()],
      ] as const) {
        void Promise.resolve(add.call(app!.Plugins!.App, event, cb as (s: { isActive?: boolean }) => void))
          .then((h) => {
            const handle = h as { remove?: () => unknown }
            if (removed) void handle?.remove?.()
            else handles.push(handle)
          })
          .catch(() => {})
      }
    }
  } catch {
    /* no App plugin in this shell: online and visibilitychange still wake it */
  }
  return () => {
    removed = true
    window.removeEventListener("online", wake)
    document.removeEventListener("visibilitychange", visible)
    window.removeEventListener("pageshow", shown)
    for (const h of handles) {
      try {
        void h?.remove?.()
      } catch {}
    }
  }
}
