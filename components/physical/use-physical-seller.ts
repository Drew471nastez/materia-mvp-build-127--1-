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
  const { data } = useSWR(enabled ? `/api/store/physical-status?view=${encodeURIComponent(pathname ?? "/app")}` : null, readStatus, {
    dedupingInterval: 30_000,
    refreshInterval: 30_000,
  })
  // A new route rechecks the store after a product is created or deleted.
  return enabled ? data?.hasPhysicalProducts : false
}

export function usePhysicalSeller(): boolean {
  return usePhysicalSellerStatus() === true
}
