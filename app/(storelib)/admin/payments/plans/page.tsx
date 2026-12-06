"use client"

import * as React from "react"

import { Banner, Button, Panel, Status } from "../../_console/ui"
import { adminPaymentsRead } from "../_fetch"

/*
  PLAN PRICES (wave 19): read only. Whether the Grow and Pro Stripe prices
  are what every screen shows (app/api/admin/payments/plan-prices, the
  checkout guard's own check), one line per check. Below it, the
  reconciliation for a missed webhook: one creator's plan synced from Stripe
  (app/api/admin/payments/plan-sync), with a dry run first.
*/

type Check = { name: string; ok: boolean; detail?: string }
type PlanHealth = { plan: string; name: string; priceId: string | null; source: string; ok: boolean; expected: Record<string, number>; checks: Check[] }
type Health = { keyMode: "live" | "test"; checkedAt: string; plans: PlanHealth[] }

export default function PlanPricesPage() {
  const [health, setHealth] = React.useState<Health | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [creatorId, setCreatorId] = React.useState("")
  const [sync, setSync] = React.useState<Record<string, unknown> | null>(null)
  const [syncError, setSyncError] = React.useState<string | null>(null)

  const load = React.useCallback(async (fresh: boolean) => {
    setBusy(true)
    const r = await adminPaymentsRead<Health>(`/api/admin/payments/plan-prices${fresh ? "?fresh=1" : ""}`)
    if (r && "error" in r) setError(r.error)
    else {
      setError(null)
      setHealth(r)
    }
    setBusy(false)
  }, [])

  React.useEffect(() => {
    void load(false)
  }, [load])

  const runSync = async (dryRun: boolean) => {
    setSyncError(null)
    setSync(null)
    try {
      const res = await fetch("/api/admin/payments/plan-sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ creatorId: creatorId.trim(), dryRun }) })
      const body = await res.json().catch(() => null)
      if (!res.ok) setSyncError((body && typeof body.error === "string" && body.error) || "Could not sync.")
      else setSync(body)
    } catch {
      setSyncError("Could not reach Storelib.")
    }
  }

  return (
    <div className="space-y-4">
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <Panel
        title="Plan prices"
        meta={health ? `Checked with a ${health.keyMode} key, ${new Date(health.checkedAt).toLocaleString()}` : "Checking…"}
        action={
          <Button onClick={() => void load(true)} disabled={busy}>
            {busy ? "Checking…" : "Check again"}
          </Button>
        }
      >
        {health ? (
          <div className="divide-y divide-white/[0.08]">
            {health.plans.map((p) => (
              <div key={p.plan} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[14px] font-medium text-[#ededf0]">{p.name}</span>
                  <Status value={p.ok ? "ok" : "failed"} label={p.ok ? "Checkout allowed" : "Checkout refused"} />
                </div>
                <p className="mt-1 text-[12px] text-[#9b9ba6]">
                  {p.priceId ?? "no price"} · from {p.source} · expected {Object.entries(p.expected).map(([c, v]) => `${c.toUpperCase()} ${(v / 100).toFixed(2)}`).join(" / ")}
                </p>
                <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                  {p.checks.map((c) => (
                    <li key={c.name} className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="text-[#c9c9d1]">{c.name}</span>
                      <Status value={c.ok ? "ok" : "failed"} label={c.ok ? c.detail ?? "Pass" : c.detail ?? "Fail"} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <p className="px-4 py-6 text-[#9b9ba6]">Loading…</p>
        )}
      </Panel>

      <Panel title="Sync one creator's plan from Stripe" meta="For a missed webhook">
        <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
          <input
            value={creatorId}
            onChange={(e) => setCreatorId(e.target.value)}
            placeholder="Creator id"
            aria-label="Creator id"
            className="h-8 min-w-0 flex-1 rounded-[7px] border border-white/[0.1] bg-[#0b0b0f] px-2.5 text-[13px] text-[#ededf0] outline-none focus:border-white/[0.25]"
          />
          <div className="flex gap-2">
            <Button onClick={() => void runSync(true)} disabled={!creatorId.trim()}>
              Dry run
            </Button>
            <Button variant="primary" onClick={() => void runSync(false)} disabled={!creatorId.trim()}>
              Sync
            </Button>
          </div>
        </div>
        {syncError ? <p className="px-4 pb-3 text-[13px] text-[#f47067]">{syncError}</p> : null}
        {sync ? <pre className="mx-4 mb-3 overflow-x-auto rounded-[7px] bg-[#0b0b0f] p-3 text-[12px] text-[#c9c9d1]">{JSON.stringify(sync, null, 2)}</pre> : null}
      </Panel>
    </div>
  )
}
