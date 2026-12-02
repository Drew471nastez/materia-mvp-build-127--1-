"use client"

import { useEffect } from "react"
import { PushBanner } from "@/components/notifications/push-banner"

/*
  Registers this phone for pushes when someone is signed in: at launch, the
  moment someone signs in, and each time the app comes forward (r79), so
  notifications turned on in the phone's own Settings (not through
  Storelib's sheet) register now rather than at the next cold launch. Every
  call after the first is a permission read and nothing more when the token
  is already saved (lib/push/client.ts sendToken). Log out takes the token
  off the account (lib/push/unregister.ts).

  Also draws the banner for a push that arrives with the app open and that
  the phone did not show itself (lib/push/foreground.ts).
*/
export function NativePushInit() {
  const native = typeof window !== "undefined" && !!(window as any).Capacitor?.isNativePlatform?.()

  useEffect(() => {
    if (!(window as any).Capacitor?.isNativePlatform?.()) return
    let unsubscribe: (() => void) | undefined
    let gone = false
    let signedIn = false

    const init = () =>
      import("@/lib/push/client")
        .then(({ initPushNotifications }) => initPushNotifications())
        .catch((err) => console.error("[push] initPushNotifications failed:", err))

    const onForward = () => {
      if (document.visibilityState === "visible" && signedIn) void init()
    }
    document.addEventListener("visibilitychange", onForward)

    import("@/lib/supabase/client").then(({ createClient }) => {
      if (gone) return
      const supabase = createClient()
      supabase.auth.getSession().then(({ data: { session } }: { data: { session: unknown } }) => {
        signedIn = !!session
        if (session) void init()
      })
      const { data } = supabase.auth.onAuthStateChange((event: string, session: unknown) => {
        signedIn = !!session
        if (event === "SIGNED_IN" && session) void init()
      })
      unsubscribe = () => data.subscription.unsubscribe()
    })

    return () => {
      gone = true
      document.removeEventListener("visibilitychange", onForward)
      unsubscribe?.()
    }
  }, [])

  return native ? <PushBanner /> : null
}
