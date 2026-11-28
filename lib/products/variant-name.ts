/**
 * A VARIANT NAME THAT SAYS NOTHING (round 71). A product's lone variant is often saved as "Untitled"
 * (the editor's blank), and the shop cards call a blank one "Option". storelib.com's own product page
 * shows no picker for a lone variant; a website's product page, its cart upsell and the checkout line
 * showed "Option: Untitled" and "Untitled" under the product's name. These names are never shown.
 * Pure, no imports: read by lib/storelib-theme/compat/objects.ts and lib/checkout/site-quote-server.ts.
 */
export function variantNameSaysNothing(name: unknown): boolean {
  return /^(default( title)?|untitled|option)?$/i.test(String(name ?? "").trim())
}

/** The name to show, or null when it says nothing. */
export function shownVariantName(name: string | null | undefined): string | null {
  return name && !variantNameSaysNothing(name) ? name : null
}
