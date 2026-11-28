/**
 * ===========================================================================
 *  ROUND 70'S STABILITY FIXES, FOR THE THEMES STORES ALREADY HAVE
 * ===========================================================================
 * Written into the head of every page an installed theme draws (theme.ts
 * renderDocument), beside ./theme-motion-fix.ts, so a store gets them before
 * its next theme release. Each part stands aside for the new theme files.
 *
 *  1. A PRODUCT GALLERY DRAWN AGAIN LETS GO OF THE OLD ONE. Materia's
 *     <slide-with-thumbs> (the product gallery of Featured product, the
 *     quick view and the product page) had no disconnectedCallback: when the
 *     builder drew its section again, the old gallery's two Swipers kept
 *     their document and window listeners (eleven each) and their autoplay
 *     timer. Measured with scripts/check-stability-r70.mjs: five redraws of a
 *     home page left five dead galleries listening to every pointer move.
 *     The element's class is given the callback just before the theme
 *     defines it (a custom element's callbacks are read when it is defined):
 *     a frame after it leaves the page, both Swipers are destroyed, and it is
 *     built again if it is put back. New files (theme.js, round 70) define
 *     their own, which this leaves alone.
 */

/** Runs in the page, before the theme's scripts. */
export function installGalleryRelease(w: Window & typeof globalThis): void {
  const ce = w.customElements
  if (!ce || (ce as unknown as { __slGalleryRelease?: boolean }).__slGalleryRelease) return
  ;(ce as unknown as { __slGalleryRelease?: boolean }).__slGalleryRelease = true
  const define = ce.define.bind(ce)
  type Gallery = HTMLElement & { globalSlide?: { destroyed?: boolean; destroy?: (a: boolean, b: boolean) => void } | null; thumbnailSlide?: Gallery["globalSlide"]; _slStopped?: boolean; init?: () => void }
  ce.define = function (name: string, ctor: CustomElementConstructor, options?: ElementDefinitionOptions) {
    try {
      const proto = ctor && (ctor.prototype as Gallery & { connectedCallback?: () => void; disconnectedCallback?: () => void })
      if (name === "slide-with-thumbs" && proto && !Object.prototype.hasOwnProperty.call(proto, "disconnectedCallback")) {
        const connected = proto.connectedCallback
        proto.connectedCallback = function (this: Gallery) {
          if (this._slStopped) {
            this._slStopped = false
            if (typeof this.init === "function") this.init()
            return
          }
          if (connected) connected.call(this)
        }
        proto.disconnectedCallback = function (this: Gallery) {
          w.requestAnimationFrame(() => {
            if (this.isConnected) return
            for (const key of ["thumbnailSlide", "globalSlide"] as const) {
              const slider = this[key]
              if (slider && !slider.destroyed && typeof slider.destroy === "function") {
                try {
                  slider.destroy(true, false)
                } catch {}
              }
              this[key] = null
            }
            this._slStopped = true
          })
        }
      }
    } catch {}
    return define(name, ctor, options)
  }
}

export const THEME_STABILITY_FIX_HEAD = `<script data-sl-gallery-release>try{(${installGalleryRelease.toString()})(window)}catch(e){}</script>`
