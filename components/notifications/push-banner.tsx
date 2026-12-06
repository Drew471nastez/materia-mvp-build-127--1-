"use client"

/**
 * A push that arrived while the app was open and the phone did not show
 * (lib/push/foreground.ts decides). One at a time, under the status bar,
 * gone after a few seconds; a tap opens what the notification is about,
 * the same page a tap on the notification opens (lib/push/tap.ts).
 */
import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { X } from "lucide-react"
import { navigateInApp } from "@/lib/native-bridge"
import { appRouter } from "@/lib/navigation/app-router-handle"
import { BANNER_MS, PUSH_BANNER_EVENT, type PushBanner as Banner } from "@/lib/push/foreground"

export function PushBanner() {
  const [banner, setBanner] = useState<Banner | null>(null)
  const [shown, setShown] = useState(false)
  const timer = useRef<number | null>(null)

  useEffect(() => {
    const hide = () => {
      setShown(false)
      timer.current = window.setTimeout(() => setBanner(null), 220)
    }
    const onBanner = (event: Event) => {
      const next = (event as CustomEvent<Banner>).detail
      if (!next || typeof next.title !== "string") return
      if (timer.current) window.clearTimeout(timer.current)
      setBanner(next)
      requestAnimationFrame(() => setShown(true))
      timer.current = window.setTimeout(hide, BANNER_MS)
    }
    window.addEventListener(PUSH_BANNER_EVENT, onBanner)
    return () => {
      window.removeEventListener(PUSH_BANNER_EVENT, onBanner)
      if (timer.current) window.clearTimeout(timer.current)
    }
  }, [])

  if (!banner || typeof document === "undefined") return null

  const close = () => {
    if (timer.current) window.clearTimeout(timer.current)
    setShown(false)
    timer.current = window.setTimeout(() => setBanner(null), 220)
  }
  const open = () => {
    const to = banner.to
    close()
    if (to && !navigateInApp(to, appRouter())) window.location.href = to
  }

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      data-push-banner=""
      className="pointer-events-none fixed inset-x-0 top-0 z-[2147483000] flex justify-center px-4"
      style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 8px)" }}
    >
      <div
        className={`pointer-events-auto flex w-full max-w-[420px] items-start gap-2 rounded-2xl border border-[#e5e7eb]/60 bg-white py-3 pl-4 pr-2 shadow-[0_8px_24px_rgba(15,23,42,0.12)] transition-[translate,opacity] duration-200 ease-out motion-reduce:transition-none ${shown ? "translate-y-0 opacity-100" : "-translate-y-3 opacity-0"}`}
      >
        <button type="button" onClick={open} className="min-w-0 flex-1 text-left" data-push-banner-open="">
          <span className="block truncate text-[14px] font-semibold text-[#1a1a2e]">{banner.title}</span>
          {banner.body ? <span className="mt-0.5 block line-clamp-2 text-[13px] text-[#6b7280]">{banner.body}</span> : null}
        </button>
        <button type="button" onClick={close} aria-label="Dismiss" className="-my-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#9ca3af] active:bg-[#f3f4f6]">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>,
    document.body,
  )
}
