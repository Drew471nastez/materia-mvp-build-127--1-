/**
 * ===========================================================================
 *  A BIGGER LOGO MAKES A TALLER HEADER, IN THEMES STORES ALREADY HAVE
 * ===========================================================================
 * Round 71, the owner: "if I increase the logo size more on mobile ... it
 * should not move the logo left and right, it should automatically increase
 * the header height ... a fixed header height blocks it". Materia's header
 * was exactly Header height tall and the logo was capped at that height less
 * 16px: past that point a wider logo setting drew a box that grew while the
 * picture in it (object-fit: contain) stayed the same size and slid along
 * inside it, sideways, and a two row header capped it tighter still
 * (scripts/check-header-logo-size-r71.ts measured it: a 3:1 logo set to
 * 396px was drawn 144px wide and 66px to the right of where it started).
 *
 * The theme files now work the bar's height out of the logo (header-layout
 * .css, --hs-row1-h: Header height, or the logo's height plus 8px above and
 * below when that is more). A website keeps the theme files it was installed
 * with, so this does the same for the files a store already has, over every
 * page an installed Materia theme draws (theme.ts renderDocument), live and
 * on the builder's canvas:
 *
 *  - The logo's shape is read from the pictures the header drew: each logo
 *    <img> carries its width and height (snippets/logo, logo-svg). The
 *    tallest one each device can show (the normal or phone logo, and the
 *    transparent one when the home page's header is transparent) is used.
 *  - One <style> in the head gives the header section the same variables
 *    the new files compute, with enough weight to win over the old rules;
 *    every rule that read the bar's height reads the new one.
 *  - The pill's slide out of view on scroll down went up by Header height
 *    in pixels; it goes up by the bar's real height.
 *
 * Nothing happens on the new files (they print var(--hs-row1-h, ...) into
 * the section's own style) or on a page without a Materia header.
 */

const NEW_FILES = "var(--hs-row1-h,"

type Logo = { cls: string; ratio: number }

function logosOf(box: string): Logo[] {
  const out: Logo[] = []
  for (const m of box.matchAll(/<img\b[^>]*>/g)) {
    const tag = m[0]
    const cls = /\sclass="([^"]*)"/.exec(tag)?.[1] ?? ""
    const w = Number(/\swidth="(\d+(?:\.\d+)?)"/.exec(tag)?.[1])
    const h = Number(/\sheight="(\d+(?:\.\d+)?)"/.exec(tag)?.[1])
    /* The height attribute is rounded to a whole pixel: the shape is taken at the tallest the picture can be, so the logo always has its room. */
    if (w > 0 && h > 0) out.push({ cls, ratio: w / (h + 0.5) })
  }
  return out
}

const min = (xs: number[]): number | null => (xs.length ? Math.min(...xs) : null)
const fmt = (n: number) => String(Math.round(n * 10000) / 10000)

/** The header's logo shapes (width over height) for desktop and for phones and tablets, or null when the page has no old Materia header. */
export function headerLogoShapes(html: string): { id: string; desktop: number | null; mobile: number | null; pill: boolean } | null {
  const open = /<header\b[^>]*\bclass="header [^"]*"[^>]*\bdata-section-id="([^"]+)"[^>]*>/.exec(html)
  if (!open) return null
  const at = html.indexOf('class="header__logo text-center', open.index)
  if (at < 0) return null
  const end = html.indexOf('<div class="header__menu', at)
  const logos = logosOf(html.slice(at, end < 0 ? at + 8000 : end))
  const cls = /\bclass="([^"]*)"/.exec(open[0])?.[1] ?? ""
  const transparent = /(^|\s)transparent(\s|$)/.test(cls)
  const transparentMobile = /(^|\s)transparent-mobile(\s|$)/.test(cls)
  const normal = logos.filter((l) => /header__normal-logo/.test(l.cls)).map((l) => l.ratio)
  const phone = logos.filter((l) => /header__mobile-logo/.test(l.cls)).map((l) => l.ratio)
  const clear = logos.filter((l) => /header__transparent-logo/.test(l.cls)).map((l) => l.ratio)
  const desktop = min([...normal, ...(transparent ? clear : [])])
  const mobile = min([...(phone.length ? phone : normal), ...(transparentMobile ? clear : [])])
  return { id: open[1], desktop, mobile, pill: /(^|\s)is-pill(\s|$)/.test(cls) }
}

/** The page with the header growing with its logo, on the theme files a store already has. */
export function withHeaderLogoFix(html: string): string {
  if (!html.includes("header__logo") || !html.includes("<header-inner") || html.includes(NEW_FILES)) return html
  const shape = headerLogoShapes(html)
  if (!shape || (shape.desktop === null && shape.mobile === null)) return html
  const { id } = shape
  if (!/^[\w-]+$/.test(id)) return html
  const S = `html body #shopify-section-${id}`
  const two = `${S} > header.header:is([data-design="center_below"], [data-design="two_rows"])`
  const vars = (ratio: number, width: string, cap: string, height: string) =>
    `--hs-logo-ratio: ${fmt(ratio)} !important;` +
    `--hs-logo-need: calc(min(var(${width}, 120px), ${cap}) / var(--hs-logo-ratio) + 16px) !important;` +
    `--hs-row1-h: max(var(${height}), var(--hs-logo-need)) !important;` +
    `--header-bar-height: var(--hs-row1-h) !important;` +
    `--hs-logo-max-height: calc(var(--hs-row1-h) - 16px) !important;` +
    `--hs-logo-box-height: var(--hs-row1-h) !important;`
  let css = ""
  if (shape.desktop !== null) {
    css += `${S}{${vars(shape.desktop, "--hs-logo-width", "36vw", "--header-height-desktop")}}`
    css += `@media (min-width: 1025px){`
    css += `${two}{--header-bar-height: calc(var(--hs-row1-h) + var(--hs-row2-h, 48px)) !important;}`
    css += `${two} header-inner.logo-position{grid-template-rows: var(--hs-row1-h) var(--hs-row2-h, 48px) !important;}`
    css += `${two} .header__logo :is(img, svg){max-height: calc(var(--hs-row1-h) - 8px) !important;}`
    css += `${S} > header.header[data-row-line]::after{top: var(--hs-row1-h) !important;}`
    css += `}`
  }
  if (shape.mobile !== null) css += `@media (max-width: 1024.98px){${S}{${vars(shape.mobile, "--hs-logo-width-mobile", "42vw", "--header-height-mobile")}}}`
  let out = html
  /* The pill's slide out of view: Header height in pixels becomes the bar's height (first the desktop rule, then the phone one). */
  if (shape.pill) {
    const heights = [/--header-height-desktop:\s*(\d+)px/.exec(html)?.[1], /--header-height-mobile:\s*(\d+)px/.exec(html)?.[1]].map(Number)
    let n = 0
    out = out.replace(new RegExp(`(#shopify-section-${id}\\.shopify-section-header-hidden\\s*\\{[^}]*?translate3d\\(0, )calc\\(-(\\d+)px - var\\(--sl-header-offset, 0px\\)\\)`, "g"), (m, lead: string, px: string) => {
      const h = heights[Math.min(n++, 1)]
      if (!(h > 0) || Number(px) < h) return m
      return `${lead}calc(-1 * var(--header-bar-height, ${h}px) - ${Number(px) - h}px - var(--sl-header-offset, 0px))`
    })
  }
  const style = `<style data-sl-header-logo>${css}</style>`
  return /<\/head>/i.test(out) ? out.replace(/<\/head>/i, `${style}</head>`) : `${style}${out}`
}
