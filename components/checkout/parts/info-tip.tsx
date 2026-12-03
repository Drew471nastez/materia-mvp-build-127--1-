"use client"

/**
 * ===========================================================================
 *  A QUESTION MARK THAT SAYS WHY (round 80)
 * ===========================================================================
 * The owner's screenshots of Shopify's checkout: a small circled question
 * mark at the right edge of Email and of the security code, and beside
 * Shipping in the order. Pointing at it, focusing it or tapping it shows a
 * dark bubble above it with a short sentence and an arrow pointing down at
 * the mark.
 *
 *   one button       named "More information", described by the sentence
 *                    (aria-describedby on a hidden copy, so a screen reader
 *                    hears it whether the bubble is up or not)
 *   opens            on a mouse's hover, on the focus, on a tap
 *   closes           when the mouse leaves, on blur, on Escape, on a second
 *                    tap or a tap anywhere else
 *   never clipped    the bubble is drawn into <body> at a fixed position,
 *                    so the order's folding panel (overflow: hidden) or a
 *                    narrow column cannot cut it; it stays 8px inside the
 *                    screen's edges and goes under the mark when there is
 *                    no room above it, the arrow still on the mark
 *
 * The icon is 16px and lays out as 16px, so it sits in a line of text
 * without making it taller; a transparent ring around it makes the target
 * 40px for a finger.
 */

import * as React from "react"
import { createPortal } from "react-dom"
import { cn } from "@/lib/utils"
import { useCt } from "./words"

const GAP = 8
const EDGE = 8
const ARROW = 6

type Place = { left: number; top: number; arrow: number; below: boolean }

export function InfoTip({ text, label, className }: { text: string; label?: string; className?: string }) {
  const ct = useCt()
  const tipId = `ck-tip-${React.useId().replace(/[^a-zA-Z0-9_-]/g, "")}`
  const button = React.useRef<HTMLButtonElement>(null)
  const bubble = React.useRef<HTMLDivElement>(null)
  const [open, setOpen] = React.useState(false)
  const [place, setPlace] = React.useState<Place | null>(null)
  /* What the press was, and whether the bubble was already up when it began (a tap's focus opens it before its click). */
  const press = React.useRef<{ type: string; wasOpen: boolean }>({ type: "", wasOpen: false })

  const measure = React.useCallback(() => {
    const b = button.current
    const t = bubble.current
    if (!b || !t) return
    const r = b.getBoundingClientRect()
    const vw = document.documentElement.clientWidth
    const vh = window.innerHeight
    const w = t.offsetWidth
    const h = t.offsetHeight
    const cx = r.left + r.width / 2
    const left = Math.round(Math.max(EDGE, Math.min(cx - w / 2, vw - EDGE - w)))
    const below = r.top - GAP - h < EDGE && r.bottom + GAP + h <= vh - EDGE
    const top = Math.round(below ? r.bottom + GAP : r.top - GAP - h)
    const arrow = Math.round(Math.max(ARROW + 6, Math.min(w - ARROW - 6, cx - left)))
    setPlace((p) => (p && p.left === left && p.top === top && p.arrow === arrow && p.below === below ? p : { left, top, arrow, below }))
  }, [])

  React.useLayoutEffect(() => {
    if (!open) {
      setPlace(null)
      return
    }
    measure()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        setOpen(false)
      }
    }
    const onDown = (e: PointerEvent) => {
      if (!button.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener("scroll", measure, { capture: true, passive: true })
    window.addEventListener("resize", measure)
    document.addEventListener("keydown", onKey, true)
    document.addEventListener("pointerdown", onDown, true)
    return () => {
      window.removeEventListener("scroll", measure, { capture: true })
      window.removeEventListener("resize", measure)
      document.removeEventListener("keydown", onKey, true)
      document.removeEventListener("pointerdown", onDown, true)
    }
  }, [open, measure])

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label ?? ct("More information")}
        aria-describedby={tipId}
        data-info-tip=""
        data-open={open ? "" : undefined}
        className={cn(
          "relative inline-grid h-4 w-4 shrink-0 cursor-pointer place-items-center rounded-full text-[#707070] outline-none transition-colors duration-150 hover:text-[#1a1a1a] focus-visible:text-[#1a1a1a] focus-visible:ring-2 focus-visible:ring-[var(--ck-accent,#2563eb)] focus-visible:ring-offset-2 data-[open]:text-[#1a1a1a] [-webkit-tap-highlight-color:transparent]",
          "before:absolute before:-inset-3 before:content-['']",
          className,
        )}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") setOpen(true)
        }}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse" && document.activeElement !== button.current) setOpen(false)
        }}
        onPointerDown={(e) => {
          press.current = { type: e.pointerType, wasOpen: open }
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          /* A click never submits or reaches a <label> around it. */
          e.preventDefault()
          e.stopPropagation()
          if (e.detail === 0) setOpen((o) => !o)
          else if (press.current.type === "mouse") setOpen(true)
          else setOpen(!press.current.wasOpen)
          press.current = { type: "", wasOpen: false }
        }}
      >
        <svg aria-hidden viewBox="0 0 16 16" width="16" height="16" fill="none">
          <circle cx="8" cy="8" r="7.25" stroke="currentColor" strokeWidth="1.3" />
          <path d="M6.2 6.2a1.85 1.85 0 0 1 3.6.55c0 1.25-1.8 1.55-1.8 2.65" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
          <circle cx="8" cy="11.6" r="0.85" fill="currentColor" />
        </svg>
      </button>
      <span id={tipId} role="tooltip" hidden>
        {text}
      </span>
      {open && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={bubble}
              aria-hidden
              data-info-tip-bubble=""
              data-side={place?.below ? "below" : "above"}
              style={{ left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? "visible" : "hidden" }}
              className="ck-tip-bubble pointer-events-none fixed z-[1000] w-max max-w-[min(230px,calc(100vw-16px))] rounded-[8px] bg-[#1a1a1a] px-3.5 py-2.5 text-center text-[13px] font-normal leading-[18px] text-white [font-family:Inter,ui-sans-serif,system-ui,-apple-system,'Segoe_UI',sans-serif]"
            >
              {text}
              <svg
                aria-hidden
                width={ARROW * 2}
                height={ARROW}
                viewBox="0 0 12 6"
                className="absolute"
                style={{ left: (place?.arrow ?? 0) - ARROW, ...(place?.below ? { top: -ARROW + 0.5, transform: "rotate(180deg)" } : { bottom: -ARROW + 0.5 }) }}
              >
                <path d="M0 0h12L6 6z" fill="#1a1a1a" />
              </svg>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
