/**
 * ===========================================================================
 *  ROUND 75: A COLLECTION'S FILTER ROW UNDER THE HEADER'S DROPDOWNS
 * ===========================================================================
 * Written into the head of every page an installed theme draws (theme.ts
 * renderDocument), beside ./navigation-fix.ts, so a store gets it before its
 * next theme release. Measured with scripts/check-collection-r75.mjs on the
 * merch template (the owner's BESTSHOPS).
 *
 * THE HEADER'S COUNTRY LIST OPENED UNDER THE FILTER BUTTONS. Materia's row
 * of filter dropdowns (Type, Vendor, Tags) is z-index 30, its open list 31,
 * so it sits over the product cards. Nothing around it made a stacking
 * context: the main collection section holds the filter drawer, so it is
 * left out of the theme's content-visibility rule, and the row's 30 was
 * compared with the sticky header's 11 at the top of the page. Scrolled so
 * the row is under the header, 12 of 60 points over the open country list
 * (and 18 of the language list) hit the filter row instead. The filters
 * are now one stacking context (isolation): their 30 and 31 still lift them
 * over the cards beside them, and the whole of it stays in the page's own
 * layer, under the header and everything the header opens. The filter
 * drawer and the Sort by list are popovers, in the top layer, which no
 * stacking context holds.
 *
 * AND ANY OTHER SECTION OF THE PAGE. A section's own z-indexes (a slider's
 * arrows, a sticky part) stay inside it the same way: each section of
 * <main> that has no fixed parts (the theme says which: has-overlay,
 * has-popup, data-no-contain, the main product with its sticky bar) is its
 * own stacking context. Below the first one the theme already makes them
 * so (content-visibility); this is the first one, and the theme editor,
 * where that rule is off. Materia's sections only (s-tt), so another
 * theme's product modal is never put under its header.
 */

export const COLLECTION_STACK_CSS =
  "facets-root{isolation:isolate}" +
  "main>.shopify-section.s-tt:not(.has-overlay):not(.has-popup):not([data-no-contain]):not(.main-product-section){isolation:isolate}"

export const COLLECTION_FIX_HEAD = `<style data-sl-collection-stack>${COLLECTION_STACK_CSS}</style>`
