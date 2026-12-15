"use client"

import type React from "react"
import { usePathname } from "next/navigation"
import { plansLayerShown } from "@/lib/billing/plans-exit"

/**
 * The plans layer, only while the address is the plans page. A navigation to
 * Settings from here is caught by app/(storelib)/app/@sheet/(.)settings, and
 * the page slot under the sheet keeps what it last drew: without this the
 * Settings sheet stood over the plans layer (lib/billing/plans-exit.ts).
 */
export function PlansLayerHere({ children }: { children: React.ReactNode }) {
  return plansLayerShown(usePathname()) ? <>{children}</> : null
}
