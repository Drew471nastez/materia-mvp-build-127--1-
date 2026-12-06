"use client"

/**
 * AFTER A DOWNGRADE: CHOOSE WHICH SITES STAY PUBLISHED (wave 19,
 * lib/sites/publish-allowance.ts). Shown on /app/sites only while more code
 * sites are published than the plan keeps. It says the usage against the
 * limit and the date the grace period ends, and lets the owner tick the
 * sites to keep (at most the plan's number). Nothing is unpublished or
 * deleted here or later: after the grace period the others show a paused
 * page until the plan, or the choice, changes.
 */
import * as React from "react"
import { tt } from "@/lib/i18n/text"

export interface PublishChoiceSite {
  id: string
  name: string
}

export function PublishChoice({ sites, keep: initial, allowance, limit, planName, graceEndsAt, upgradeUrl }: { sites: PublishChoiceSite[]; keep: string[]; allowance: number; limit: number; planName: string; graceEndsAt: string | null; upgradeUrl: string | null }) {
  const [keep, setKeep] = React.useState<string[]>(initial.slice(0, allowance))
  const [state, setState] = React.useState<"idle" | "saving" | "saved" | "error">("idle")
  const [message, setMessage] = React.useState<string | null>(null)
  const ends = graceEndsAt ? new Date(graceEndsAt).toLocaleDateString(undefined, { day: "numeric", month: "long" }) : null
  const toggle = (id: string) => {
    setState("idle")
    setKeep((k) => (k.includes(id) ? k.filter((x) => x !== id) : k.length >= allowance ? k : [...k, id]))
  }
  const save = async () => {
    setState("saving")
    setMessage(null)
    try {
      const res = await fetch("/api/sites/publish-choice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keep }) })
      const d = (await res.json().catch(() => ({}))) as { error?: string }
      if (!res.ok) throw new Error(d.error || tt("Could not save your choice. Try again."))
      setState("saved")
    } catch (e) {
      setState("error")
      setMessage(e instanceof Error ? e.message : tt("Could not save your choice. Try again."))
    }
  }
  return (
    <div className="mb-4 rounded-[10px] border border-border bg-muted/40 px-3 py-3 text-xs text-muted-foreground" data-publish-choice="">
      <p className="text-sm font-medium text-foreground">
        {tt("{published} sites are published; {planName} keeps {limit} websites.", { published: sites.length, planName, limit })}
      </p>
      <p className="mt-1">
        {ends
          ? tt("Nothing is deleted. Until {date} every site stays published. After that, the {allowance} you choose here stay published and the others are paused until you upgrade or choose again.", { date: ends, allowance })
          : tt("Nothing is deleted, and every site stays published for now. Choose the {allowance} to keep published; the others are paused after a 14 day grace period.", { allowance })}{" "}
        {upgradeUrl ? (
          <a href={upgradeUrl} className="font-medium text-foreground underline underline-offset-2">
            {tt("See plans")}
          </a>
        ) : null}
      </p>
      <ul className="mt-2 space-y-1">
        {sites.map((s) => (
          <li key={s.id}>
            <label className="flex min-h-[32px] cursor-pointer items-center gap-2 text-sm text-foreground">
              <input type="checkbox" checked={keep.includes(s.id)} disabled={!keep.includes(s.id) && keep.length >= allowance} onChange={() => toggle(s.id)} />
              <span className="truncate">{s.name}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center gap-3">
        <button type="button" onClick={() => void save()} disabled={state === "saving"} className="h-8 rounded-md bg-foreground px-3 text-xs font-semibold text-background disabled:opacity-60">
          {state === "saving" ? tt("Saving") : state === "saved" ? tt("Saved") : tt("Keep these published")}
        </button>
        <span className="tabular-nums">{tt("{chosen} of {allowance} chosen", { chosen: keep.length, allowance })}</span>
        {message ? <span className="text-destructive">{message}</span> : null}
      </div>
    </div>
  )
}
