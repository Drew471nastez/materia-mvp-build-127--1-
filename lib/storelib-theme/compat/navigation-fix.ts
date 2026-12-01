/**
 * ===========================================================================
 *  ROUND 74: MOVING AROUND A LIVE THEME, FOR THE THEMES STORES ALREADY HAVE
 * ===========================================================================
 * Written into the head of every page an installed theme draws (theme.ts
 * renderDocument), beside ./theme-stability-fix.ts, so a store gets them
 * before its next theme release. Measured with
 * scripts/check-site-navigation-r74.mjs on the merch template (the owner's
 * BESTSHOPS).
 *
 *  1. THE FIRST SECTION IS DRAWN AT ITS OWN HEIGHT. Materia skips the
 *     layout of the sections below the first until they come near the
 *     screen (content-visibility: auto, 600px until seen), picked as
 *     `main > .shopify-section:nth-child(n+2)`. A product page's <main>
 *     starts with a hidden size chart <div>, so the breadcrumb, the first
 *     section on screen, was the second child: it was laid out 600px tall,
 *     then 92px, and the product jumped 508px up as the page arrived
 *     (layout shift 0.269 on every product page). Here the first section of
 *     <main>, whatever comes before it, is always laid out. New theme files
 *     pick the sections the same way (layout/theme.liquid).
 *
 *  2. A HEADER LINK WITH A LIST UNDER IT OPENS THE LIST WHEN PRESSED. On a
 *     desktop the lists opened on hover only. A press on MORE (whose link is
 *     "#") went to "#": the address changed and the page jumped to its top,
 *     and the list never opened for a press that came before the hover had
 *     settled, or on a touch screen laptop, which has no hover at all. Now a
 *     press opens the list the hover would, through the theme's own open
 *     (BlsMainMenuShopify.menuEnter, so it looks the same); a second press
 *     follows the link when it goes somewhere (unless the header says not
 *     to: Redirect to parent link on tap off), and a press on a link that
 *     goes nowhere closes a list a press opened. A press anywhere else
 *     closes it; Escape already did (theme.js materia-menu). A phone's
 *     drawer is the theme's own and is left alone, and so is the editor.
 */

/* theme.js's menu object, when the page has it. */
declare const BlsMainMenuShopify: { menuEnter?: (li: Element) => void; menuExit?: (li: Element) => void } | undefined

/** Runs in the page, before the theme's scripts. */
export function installMenuPress(w: Window & typeof globalThis): void {
  const d = w.document
  const flag = w as unknown as { __slMenuPress?: boolean; Shopify?: { designMode?: boolean } }
  if (flag.__slMenuPress) return
  flag.__slMenuPress = true
  const ITEM = ".navigation.horizontal:not(.mobile) li.menu-parent"
  const phone = w.matchMedia("(max-width: 1024.98px)")
  type Item = HTMLElement & { isActive?: boolean; __slPressed?: boolean }
  type Menu = { menuEnter?: (li: Element) => void; menuExit?: (li: Element) => void }
  /* The theme's own open and close: a top level `let` of theme.js, read by name as the theme itself reads it. */
  const api = (): Menu | null => {
    try {
      return BlsMainMenuShopify ?? null
    } catch {
      return null
    }
  }
  const hasList = (li: Element) => !!li.querySelector(".submenu, .sub-children-menu, .mega-menu-content, [class*='submenu']")
  const close = (li: Item) => {
    const m = api()
    if (m && m.menuExit) m.menuExit(li)
    else li.classList.remove("visible")
    li.isActive = false
    li.__slPressed = false
  }
  const open = (li: Item) => {
    d.querySelectorAll<Item>(`${ITEM}.visible`).forEach((other) => {
      if (other !== li) close(other)
    })
    const m = api()
    if (m && m.menuEnter) m.menuEnter(li)
    else li.classList.add("visible")
    li.isActive = true
    li.__slPressed = true
    const link = li.querySelector(":scope > menu-item > a")
    if (link) link.setAttribute("aria-expanded", "true")
  }
  d.addEventListener(
    "click",
    (e) => {
      if (phone.matches || (flag.Shopify && flag.Shopify.designMode)) return
      const t = e.target as Element | null
      if (!t || !t.closest) return
      const link = t.closest(`${ITEM} > menu-item > a`) as HTMLAnchorElement | null
      const li = link ? (link.closest(ITEM) as Item | null) : null
      if (link && li && hasList(li)) {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
        const href = (link.getAttribute("href") || "").trim()
        const nowhere = !href || href === "#" || /^javascript:/i.test(href) || link.classList.contains("redirect-to-link")
        if (!li.classList.contains("visible")) {
          e.preventDefault()
          open(li)
          return
        }
        if (nowhere) {
          e.preventDefault()
          if (li.__slPressed) close(li)
        }
        return
      }
      d.querySelectorAll<Item>(`${ITEM}.visible`).forEach((o) => {
        if (o.__slPressed && !o.contains(t)) close(o)
      })
    },
    true,
  )
}

/** The first section of <main> laid out at its own height (1 above). */
export const FIRST_SECTION_CSS =
  "main>.shopify-section:not(.shopify-section~.shopify-section){content-visibility:visible!important;contain-intrinsic-size:none!important}"

export const NAVIGATION_FIX_HEAD =
  `<style data-sl-first-section>${FIRST_SECTION_CSS}</style>` +
  `<script data-sl-menu-press>try{(${installMenuPress.toString()})(window)}catch(e){}</script>`
