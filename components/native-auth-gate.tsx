"use client"

import { useState, useEffect, useRef, useTransition, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { AuthResolvingScreen } from "@/components/auth/auth-resolving-screen"
import { nativeAppReadyForce } from "@/lib/native-bridge"
import { hideSplashOnce, releaseLaunchScreen } from "@/lib/native-chrome"
import { hasStoredSessionToken } from "@/lib/auth/session-read"
import { isSignedOutAnswer } from "@/lib/auth/auth-error"
import { postSessionSync } from "@/lib/auth/session-sync"
import { askServerState } from "@/lib/auth/recovery-backoff"
import { RECONNECT_NOTICE_MS, onReconnectChance, startReconnect } from "@/lib/net/reconnect"

/**
 * Lightweight client gate for server-rendered layouts.
 *
 * Two modes:
 *
 * 1. Default (requireAuth=false):
 *    Only blocks rendering while native-oauth.ts is actively handling a
 *    deep-link callback (sessionStorage.nativeAuthInProgress === "1").
 *    Does NOT add a boot delay — the server already verified auth via cookies.
 *
 * 2. requireAuth=true (Capacitor full-page reload path):
 *    Used when the server layout skipped the redirect because it's a Capacitor
 *    request (session is in Preferences, not cookies). In this mode the gate
 *    shows a loading screen while the Supabase client restores the session
 *    from Capacitor Preferences, then renders children if a session is found
 *    or redirects to /login if not.
 *
 * Usage in a server layout:
 *   import { NativeAuthGate } from "@/components/native-auth-gate"
 *   return <NativeAuthGate>{children}</NativeAuthGate>           // mode 1
 *   return <NativeAuthGate requireAuth>{children}</NativeAuthGate> // mode 2
 */

/**
 * ===========================================================================
 *  RECOVERY IS BOUNDED, OR IT IS A LOOP
 * ===========================================================================
 * requireAuth mode recovers a session the server could not see: read it on
 * the client, write it back through /auth/sync-session, reload. That is the
 * right move once, and it is an infinite reload if the server keeps failing
 * to see it.
 *
 * Which is now reachable on the web too. The layout sends anybody here when
 * Supabase did not answer, rather than throwing them at /login for a blip —
 * and a blip that lasts can otherwise become a page that reloads itself
 * forever while somebody watches.
 *
 * So: at most two goes, counted per tab. After that it stops and says so,
 * with a button. Stopping keeps the session; looping and /login both lose it
 * or look broken.
 */
const RECOVERY_KEY = "storelib_auth_recovery"
const MAX_RECOVERIES = 2
/**
 * How long the trip through /auth/sync-session may take before this screen
 * stops waiting on it. That route asks Supabase too, the same Supabase that
 * was too slow for the page, and while it hangs the browser keeps showing
 * this spinner: the white screen that span for ever on OnePage. Past this
 * it says the connection dropped, with Try again.
 *
 * Changed on purpose (r70): 12s was shorter than a cold function on a weak
 * cell (the route may wait AUTH_FIRST_TRY_MS for Supabase Auth before the
 * token's own signature answers), and the screen showed over a trip that was
 * about to land.
 */
export const SYNC_NAVIGATION_MS = 20_000
/**
 * One read of the session on the device. A renewal on a weak network can hang
 * far longer than its answer is worth: past this the try counts as one that
 * did not work and the next is asked on the schedule (lib/net/reconnect.ts).
 * It replaces the 16s on the whole check, which went straight to the screen.
 */
export const SESSION_READ_MS = 12_000
const READ_TIMEOUT = "SessionReadTimeout"

/** getSession() with a ceiling: a read past it answers as a network failure, which is never a sign out (lib/auth/auth-error.ts). */
async function readSessionBounded(supabase: { auth: { getSession: () => Promise<{ data: { session: { access_token: string; refresh_token: string } | null }; error: unknown }> } }) {
  let timer: number | undefined
  const late = new Promise<{ session: null; error: { name: string; message: string } }>((resolve) => {
    timer = window.setTimeout(() => resolve({ session: null, error: { name: READ_TIMEOUT, message: "timeout" } }), SESSION_READ_MS)
  })
  const read = supabase.auth.getSession().then(({ data: { session }, error }) => ({ session, error }))
  read.catch(() => undefined)
  try {
    return await Promise.race([read, late])
  } finally {
    window.clearTimeout(timer)
  }
}

function recoveryCount(): number {
  try {
    return Number(sessionStorage.getItem(RECOVERY_KEY) || "0") || 0
  } catch {
    return 0
  }
}

function noteRecovery() {
  try {
    sessionStorage.setItem(RECOVERY_KEY, String(recoveryCount() + 1))
  } catch {
    /* a tab with no storage gets no counter, and the timeout still bounds it */
  }
}

/* The tokens go in a form body, never the address (lib/auth/session-sync.ts). */
export { postSessionSync }

/** Why the screen gave up, for the one report it sends (never a token, never an address). */
type StuckWhy = "tries" | "renewal" | "threw" | "slow read" | "sync" | "held"

/** Cleared the moment a layout renders normally, which is the success signal. */
function clearRecoveries() {
  try {
    sessionStorage.removeItem(RECOVERY_KEY)
  } catch {}
}

export function NativeAuthGate({
  children,
  requireAuth = false,
  loadingFallback,
}: {
  children: ReactNode
  requireAuth?: boolean
  /** Custom loading UI shown while auth resolves (requireAuth mode). Defaults to AuthResolvingScreen. */
  loadingFallback?: ReactNode
}) {
  const router = useRouter()
  // Start as true (blocked) when requireAuth is set — we must verify before rendering.
  // Start as false for the default mode — server already verified auth via cookies.
  const [blocked, setBlocked] = useState(requireAuth)
  const [authChecked, setAuthChecked] = useState(!requireAuth)
  /** Set when recovery has been tried enough times and is not working. */
  const [stuck, setStuck] = useState(false)
  const why = useRef<StuckWhy>("tries")
  /** The short "Reconnecting" line: only once a try has failed and it has taken a few seconds. */
  const [notice, setNotice] = useState(false)
  const [refreshPending, startRefresh] = useTransition()
  const refreshing = useRef(false)
  refreshing.current = refreshPending
  /** The page this gate last drew normally: kept on screen while a refresh the server could not answer is asked again. */
  const lastGood = useRef<ReactNode>(null)
  if (!requireAuth && !blocked && authChecked && !stuck) lastGood.current = children

  // ── Mode 2: Capacitor full-page reload — restore session from Preferences ──
  /*
    ROUND 70: ONE SCHEDULE, AND THE SCREEN ONLY FOR AN OUTAGE (lib/net/reconnect.ts). Every way here used to end
    in "Cannot reach the server" after about six seconds, or after one read slower than 16s, one sync trip
    slower than 12s: shorter than a cold function behind a weak cell. Now each try is bounded (SESSION_READ_MS),
    the tries go on quietly behind the loading screen for RECONNECT_QUIET_MS with backoff and jitter, a short
    "Reconnecting" line shows if it takes long, and online, a tab shown again or the app resumed asks at once.
  */
  useEffect(() => {
    if (!requireAuth) return
    /* This gate drew the page before: a refresh or a move the server could not answer. Held below, not here. */
    if (authChecked) return

    let cancelled = false
    let syncTimer: number | undefined
    const began = Date.now()
    const failed = () => {
      if (cancelled) return
      const wait = RECONNECT_NOTICE_MS - (Date.now() - began)
      if (wait <= 0) setNotice(true)
      else window.setTimeout(() => !cancelled && setNotice(true), wait)
    }
    const giveUp = (w: StuckWhy) => {
      if (cancelled) return
      why.current = w
      setStuck(true)
    }

    /**
     * Already been round twice: no third trip through sync-session. The server is asked quietly instead, on the
     * same schedule, and the page put back the moment it can tell who this is again; only then the screen.
     */
    if (recoveryCount() >= MAX_RECOVERIES) {
      why.current = "tries"
      const loop = startReconnect({
        attempt: async () => {
          const back = (await askServerState()) === "authenticated"
          if (!back) failed()
          return back
        },
        onRecovered: () => {
          if (cancelled) return
          clearRecoveries()
          window.location.reload()
        },
        onPersistent: () => {
          loop.stop()
          giveUp("tries")
        },
      })
      const off = onReconnectChance(loop.wake)
      return () => {
        cancelled = true
        loop.stop()
        off()
      }
    }

    /** What the device holds: a session, a definite "nobody", or nothing known yet (the try did not work). */
    let session: { access_token: string; refresh_token: string } | null = null
    let lastWhy: StuckWhy = "renewal"
    const attempt = async (): Promise<boolean> => {
      try {
        // Dynamic import so this only runs on the client in Capacitor
        const { createClient } = await import("@/lib/supabase/client")
        const { session: read, error } = await readSessionBounded(createClient())
        if (cancelled) return true
        if (read) {
          session = read
          return true
        }
        /**
         * NO SESSION IS NOT ALWAYS "SIGNED OUT". When the access token has
         * run out, getSession() renews it first, and if that renewal cannot
         * reach Supabase it returns `session: null` with a network error
         * while the session itself is still stored, intact. Only an answer
         * that means signed out goes to /login (lib/auth/auth-error.ts); a
         * dropped connection or a read past SESSION_READ_MS is asked again.
         */
        if (isSignedOutAnswer(false, error)) return true
        lastWhy = (error as { name?: string } | null)?.name === READ_TIMEOUT ? "slow read" : "renewal"
      } catch {
        /* A read that threw proves nothing about the session: asked again. */
        lastWhy = "threw"
      }
      failed()
      return false
    }

    const loop = startReconnect({
      immediate: true,
      attempt,
      onRecovered: () => {
        if (cancelled) return
        if (!session) {
          router.replace("/login")
          return
        }
        // Session found in Preferences, but Next.js server components read
        // cookies — not Preferences. Route through sync-session to write the
        // session as Set-Cookie headers so the full server layout (sidebar,
        // user data, etc.) renders correctly on the next request.
        const currentPath = window.location.pathname + window.location.search
        /** Counted BEFORE navigating, or a reload loop never counts itself. */
        noteRecovery()
        postSessionSync(session, currentPath)
        /* A navigation that never commits leaves this page up: it ends in the retry screen, not a spinner. */
        syncTimer = window.setTimeout(() => giveUp("sync"), SYNC_NAVIGATION_MS)
        // Do not unblock — we are navigating away.
        // The destination page's NativeAuthGate (mode 1) will call
        // nativeAppReadyForce() once the full layout is painted.
      },
      onPersistent: () => {
        loop.stop()
        /**
         * A SLOW READ IS NOT A SIGN-OUT (lib/auth/session-read.ts). If the
         * device is plainly holding a session, say so and keep trying; only an
         * empty device goes to the login form.
         */
        if (hasStoredSessionToken()) giveUp(lastWhy)
        else if (!cancelled) router.replace("/login")
      },
    })
    const off = onReconnectChance(loop.wake)

    return () => {
      cancelled = true
      loop.stop()
      off()
      window.clearTimeout(syncTimer)
    }
  }, [requireAuth, authChecked, router])

  /*
    ROUND 70: A REFRESH THE SERVER COULD NOT ANSWER KEEPS THE PAGE. The /app layout draws this gate in the same
    place either way, so a router.refresh (a save, a pull to refresh, the shell asking again) or a move whose
    answer was "could not tell" reached THIS gate with requireAuth now set: it drew the bare page without its
    shell, then sent the whole tab through sync-session or onto the screen. Now the page that was on screen
    stays, the server is asked quietly on the same schedule, and the page is asked for again (in a transition,
    so nothing goes blank) once the server can tell. The screen only for an outage.
  */
  const holding = requireAuth && authChecked
  useEffect(() => {
    if (!holding) return
    let gone = false
    const noticeTimer = window.setTimeout(() => !gone && setNotice(true), RECONNECT_NOTICE_MS)
    const loop = startReconnect({
      attempt: async () => {
        const state = await askServerState()
        if (gone) return true
        if (state === "authenticated") {
          /* The answer comes as this gate without requireAuth, which ends this effect. Asked again if not. */
          if (!refreshing.current) startRefresh(() => router.refresh())
          return false
        }
        if (state === "anonymous") {
          /* The server is sure nobody is signed in by cookie. The app keeps its session on the device: a fresh load recovers it from there, or ends at /login. */
          window.location.reload()
          return true
        }
        return false
      },
      onPersistent: () => {
        if (gone) return
        loop.stop()
        why.current = "held"
        setStuck(true)
      },
    })
    const off = onReconnectChance(loop.wake)
    return () => {
      gone = true
      window.clearTimeout(noticeTimer)
      loop.stop()
      off()
      setNotice(false)
    }
  }, [holding, router])

  // ── Mode 1: Block only during active OAuth callback ──
  useEffect(() => {
    if (requireAuth) return
    try {
      if (sessionStorage.getItem("nativeAuthInProgress") === "1") {
        setBlocked(true)
      }
    } catch {}
  }, [requireAuth])

  // Signal to the native layer that the first meaningful UI is now visible.
  // Wrapped in requestAnimationFrame so it fires AFTER the browser has
  // painted the content — not just after React scheduled the render.
  // nativeAppReadyForce() bypasses the nativeAuthInProgress guard because
  // at this point the session is confirmed and content is ready to show.
  useEffect(() => {
    if (blocked || !authChecked) return
    /** Rendering normally is the only proof recovery worked. */
    clearRecoveries()
    requestAnimationFrame(() => {
      nativeAppReadyForce()
      /*
        ROUND AT: AND iOS's LAUNCH SCREEN WITH IT. Android's overlay came down
        here for every page under this gate, but iOS's launch screen only on
        the dashboard's home (its own hook): a start that resumed on any
        other /app page (Products, Orders, a product) had nothing taking it
        down. components/platform/native-chrome.tsx leaves /app to the page,
        so the gate that knows the page is drawn does it, once.
      */
      void hideSplashOnce()
    })
  }, [blocked, authChecked])

  // Poll for flag removal + safety timeout (mode 1 only)
  useEffect(() => {
    if (requireAuth || !blocked) return
    const poll = window.setInterval(() => {
      try {
        if (sessionStorage.getItem("nativeAuthInProgress") !== "1") {
          setBlocked(false)
        }
      } catch {
        setBlocked(false)
      }
    }, 300)
    const safety = window.setTimeout(() => setBlocked(false), 15_000)
    return () => {
      window.clearInterval(poll)
      window.clearTimeout(safety)
    }
  }, [blocked, requireAuth])

  /*
    SAID ONCE, SO THE LOGS KNOW WHY THIS SCREEN SHOWS (the owner sees it at /app/settings and nobody could say
    which of five ways it got here). One report per screen, the path only, never a token.
  */
  useEffect(() => {
    if (!stuck) return
    /* Round AU: the retry screen is final, and it was drawn under the launch screen, which only a drawn page took down: an app that sat on its logo for good. */
    releaseLaunchScreen()
    try {
      void fetch("/api/client-errors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({ message: `[auth-gate] cannot reach the server: ${why.current}; online ${navigator.onLine !== false}`, digest: null, path: window.location.pathname.slice(0, 200), stale: false }),
      }).catch(() => {})
    } catch {
      /* reporting is never what breaks the screen */
    }
  }, [stuck])

  /*
    WHILE THE SCREEN IS UP, IT KEEPS TRYING (lib/net/reconnect.ts): 1s doubling to 30s, with jitter, for as long
    as the screen is up (it used to stop after ten tries, about three minutes, and an outage longer than that
    never cleared by itself), nothing while the page is hidden, and at once when the device comes back online,
    the tab is shown again or the app comes back from the background. When the server can tell who this is
    again the page is put back by itself. When it answers "nobody" while the device holds a session (the app
    keeps it in its own storage, not in cookies), the session is written back once, as on the first load. Never
    a loop: one try at a time, and the sync is made once per screen.
  */
  useEffect(() => {
    if (!stuck) return
    let gone = false
    let synced = false
    const loop = startReconnect({
      quietMs: 0,
      attempt: async () => {
        const state = await askServerState()
        if (gone) return true
        if (state === "authenticated") {
          clearRecoveries()
          window.location.reload()
          return true
        }
        if (state === "anonymous" && !synced && hasStoredSessionToken()) {
          synced = true
          try {
            const { createClient } = await import("@/lib/supabase/client")
            const { session } = await readSessionBounded(createClient())
            if (!gone && session) {
              postSessionSync(session, window.location.pathname + window.location.search)
              return true
            }
          } catch {
            /* the next try asks again */
          }
        }
        return false
      },
    })
    const off = onReconnectChance(loop.wake)
    return () => {
      gone = true
      loop.stop()
      off()
    }
  }, [stuck])

  /**
   * NOT SIGNED OUT, AND NOT PRETENDING OTHERWISE.
   *
   * The session is still on the device and still valid. What failed is
   * reaching Supabase, so this says that and nothing else. No "session
   * expired", no login form, nothing that suggests they have to start again.
   */
  if (stuck) {
    return (
      <div className="flex min-h-svh w-full items-center justify-center bg-[#f8f9fa] p-6">
        <div className="w-full max-w-sm text-center" data-auth-stuck={why.current}>
          <h1 className="text-[20px] font-bold text-[#1a1a2e]">Cannot reach the server</h1>
          <p className="mt-2 text-[14px] text-[#6b7280]">
            You are still signed in. This page comes back by itself once the connection does.
          </p>
          <button
            type="button"
            onClick={() => {
              clearRecoveries()
              window.location.reload()
            }}
            className="mt-5 h-11 w-full rounded-full bg-[#1a1a2e] text-[15px] font-semibold text-white"
          >
            Try again
          </button>
        </div>
      </div>
    )
  }

  const reconnecting = notice ? <ReconnectingNote /> : null

  /* A refresh the server could not answer: the page that was on screen stays, with the short line if it takes long. */
  if (holding) {
    return (
      <>
        {lastGood.current ?? loadingFallback ?? <AuthResolvingScreen />}
        {reconnecting}
      </>
    )
  }

  if (blocked || !authChecked) {
    return (
      <>
        {loadingFallback ?? <AuthResolvingScreen />}
        {reconnecting}
      </>
    )
  }

  return <>{children}</>
}

/**
 * "Reconnecting", low on the screen, over whatever is there. Nothing to press:
 * it goes away by itself when the page comes back. Above the home indicator on
 * a phone (env() is 0 in a browser).
 */
function ReconnectingNote() {
  return (
    <div
      role="status"
      aria-live="polite"
      data-reconnecting=""
      className="pointer-events-none fixed inset-x-0 bottom-[calc(20px+env(safe-area-inset-bottom,0px))] z-[9998] flex justify-center px-4"
    >
      <span className="flex items-center gap-2 rounded-lg bg-[#1a1a2e] px-3 py-2 text-[13px] font-medium text-white shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
        <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-white/70 motion-reduce:animate-none" />
        Reconnecting
      </span>
    </div>
  )
}
