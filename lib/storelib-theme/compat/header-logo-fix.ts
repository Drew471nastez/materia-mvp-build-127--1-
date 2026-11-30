/**
 * ===========================================================================
 *  THE HEADER IS ITS NORMAL HEIGHT, IN THEMES STORES ALREADY HAVE
 * ===========================================================================
 * Round 71 made Materia's bar grow with its logo (the logo's drawn width over
 * its shape, plus 16px), here for installed themes and in the theme files.
 * Round 72, the owner: "now the headers are too fat for no reason. Fully fix
 * it." A wide wordmark or a wide width setting made the bar taller than its
 * Header height on almost every template.
 *
 * The theme files now keep the bar at Header height, fit the logo inside it
 * (Header height less 8px above and below) and grow only for a Logo height
 * the merchant sets taller than that (header-layout.css, --hs-logo-cap). A
 * website keeps the theme files it was installed with, so this gives those
 * files the same, over every page an installed Materia theme draws
 * (theme.ts renderDocument), live and on the builder's canvas:
 *
 *  - Files from before round 71 (no var(--hs-row1-h, ...)): the bar already
 *    is Header height. Nothing about the height is touched.
 *  - Round 71's files: --hs-logo-need is 0, so the bar is Header height
 *    again (and a two row bar Header height plus its menu bar).
 *  - Both: the logo's box is as wide as the logo drawn in that room
 *    (the width slider, the share of the screen, or the room times the
 *    logo's shape, whichever is least), so a wide setting never leaves the
 *    picture sliding sideways inside a wider box. The shape is read from the
 *    pictures the header drew (each logo <img> carries its width and height,
 *    snippets/logo and logo-svg); the tallest one each device can show is
 *    used (the normal or phone logo, and the transparent one when the home
 *    page's header is transparent).
 *
 * Nothing happens on the round 72 files (they print --hs-logo-cap into the
 * section's own style) or on a page without a Materia header.
 */

const NEW_FILES = "--hs-logo-cap"
const R71_FILES = "var(--hs-row1-h,"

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

/** The page with the header at its normal height and the logo fitted in it, on the theme files a store already has. */
export function withHeaderLogoFix(html: string): string {
  if (!html.includes("header__logo") || !html.includes("<header-inner") || html.includes(NEW_FILES)) return html
  const shape = headerLogoShapes(html)
  if (!shape) return html
  const { id } = shape
  if (!/^[\w-]+$/.test(id)) return html
  const S = `html body #shopify-section-${id}`
  const r71 = html.includes(R71_FILES)
  const box = (ratio: number, width: string, fallback: string, cap: string, height: string) => {
    const w = `min(var(${width}, ${fallback}), ${cap}, calc((var(${height}) - 16px) * ${fmt(ratio)}))`
    return `${S} .header__logo{width: ${w} !important;max-width: ${w} !important;}`
  }
  let css = ""
  if (r71) css += `${S}{--hs-logo-need: 0px !important;}`
  if (shape.desktop !== null) css += box(shape.desktop, "--hs-logo-width", "120px", "36vw", "--header-height-desktop")
  if (shape.mobile !== null) css += `@media (max-width: 1024.98px){${r71 ? `${S}{--hs-logo-need: 0px !important;}` : ""}${box(shape.mobile, "--hs-logo-width-mobile", "100px", "42vw", "--header-height-mobile")}}`
  if (!css) return html
  const style = `<style data-sl-header-logo>${css}</style>`
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${style}</head>`) : `${style}${html}`
}
