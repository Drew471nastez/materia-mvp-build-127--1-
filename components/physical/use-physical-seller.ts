"use client"

import { usePathname } from "next/navigation"
import useSWR from "swr"
import { usePhysicalCommerceEnabled } from "@/components/platform/platform-settings-context"

async function readStatus(url: string): Promise<{ hasPhysicalProducts: boolean }> {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store" })
  if (!response.ok) throw new Error("Could not check your products.")
  return response.json()
}

/** Shared by seller navigation and settings. Never changes the platform's product chooser. */
export function usePhysicalSellerStatus(): boolean | undefined {
  const enabled = usePhysicalCommerceEnabled()
  const pathname = usePathname()
  const { data, error } = useSWR(enabled ? `/api/store/physical-status?view=${encodeURIComponent(pathname ?? "/app")}` : null, readStatus, {
    dedupingInterval: 30_000,
    refreshInterval: 30_000,
    /* The key changes with every page: the last answer stands while the next is read, so a seller's Orders and Shipping never blink out of the menu on a press (round 37). */
    keepPreviousData: true,
  })
  // A new route rechecks the store after a product is created or deleted.
  /* A check that failed with nothing known yet is an answer (no), not a wait: Settings held a link to Shipping until it answered, forever when it never did (round 37). */
  if (!enabled) return false
  if (data) return data.hasPhysicalProducts
  return error ? false : undefined
}

export function usePhysicalSeller(): boolean {
  return usePhysicalSellerStatus() === true
}
