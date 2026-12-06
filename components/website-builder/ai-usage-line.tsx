"use client"

/**
 * THIS MONTH'S AI EDITS, UNDER ASK AI (wave 19). "37 of 100 AI edits used
 * this month · 63 left", read from /api/ai/usage (the server's own count, the
 * one the AI routes enforce), again each time a run ends. Never "unlimited".
 * Nothing is drawn while it loads or when it could not be read.
 */
import * as React from "react"
import { tt } from "@/lib/i18n/text"
import { cn } from "@/lib/utils"

interface Usage {
  editsUsed: number
  editsLimit: number
  editsLeft: number
  resetsAt: string
  paused?: boolean
}

/** The line's words. Pure, so the suite can read them. */
export function aiUsageWords(u: Usage): string {
  if (u.paused) return tt("Storelib AI is paused until {date}: this month's usage limit is reached.", { date: new Date(u.resetsAt).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" }) })
  if (u.editsLeft <= 0) return tt("All {limit} AI edits used this month. They start again on {date}.", { limit: u.editsLimit, date: new Date(u.resetsAt).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" }) })
  return tt("{used} of {limit} AI edits used this month · {left} left", { used: u.editsUsed, limit: u.editsLimit, left: u.editsLeft })
}

export function AiUsageLine({ busy, className }: { /** Read again when a run ends (busy goes false). */ busy: boolean; className?: string }) {
  const [usage, setUsage] = React.useState<Usage | null>(null)
  React.useEffect(() => {
    if (busy) return
    let live = true
    fetch("/api/ai/usage", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Usage | null) => {
        if (live && d && typeof d.editsLimit === "number") setUsage(d)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [busy])
  if (!usage) return <span className={cn("min-w-0 flex-1", className)} />
  return (
    <span data-ai-usage="" title={aiUsageWords(usage)} className={cn("min-w-0 flex-1 truncate px-1.5 text-[11.5px] tabular-nums text-[#6b7280]", usage.editsLeft <= 0 || usage.paused ? "text-[#b45309]" : null, className)}>
      {aiUsageWords(usage)}
    </span>
  )
}
