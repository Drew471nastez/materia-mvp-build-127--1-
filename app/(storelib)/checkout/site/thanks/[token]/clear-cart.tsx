"use client"

import * as React from "react"
import { forgetCart } from "@/lib/website-builder/cart-extras"

/** The whole cart became this order: a built site's cart leaves this browser, and the address loses the flag. */
export function ClearCart({ shopId }: { shopId: string }) {
  React.useEffect(() => {
    /* Its code and note too (lib/website-builder/cart-extras forgetCart). */
    forgetCart(shopId)
    try {
      const url = new URL(window.location.href)
      url.searchParams.delete("cart")
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash)
    } catch {
      /* the address keeps it; harmless */
    }
  }, [shopId])
  return null
}
