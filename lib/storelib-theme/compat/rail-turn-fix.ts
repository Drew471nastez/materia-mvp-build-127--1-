/**
 * ===========================================================================
 *  A REDLINE GARMENT TURNS BACK AS SMOOTHLY AS IT TURNS (round 70)
 * ===========================================================================
 * The owner, on Kurb Club Redline (templates/rail, sections/boutique-rail):
 * "when I hover over a garment ... it goes to its natural state, very ugly".
 *
 * Filmed every frame (scripts/check-rail-hover-r70.ts): the turn, the
 * neighbours sliding aside and the price tag all ran on --ease,
 * cubic-bezier(.22, 1, .36, 1), which leaves at full speed: 13% of the
 * turn in its first 16 ms. Turning to face you that reads as quick; let go,
 * the garment and its neighbours jumped most of the way home in the first
 * frames, and a pointer that left mid-turn turned it round just as hard.
 *
 * theme-packages/materia/base/sections/boutique-rail.liquid now turns on
 * its own curve, cubic-bezier(.33, 0, .2, 1), the same both ways: it starts
 * and ends at rest, so a turn reversed mid-way never jumps. The two views
 * swap where they are turned equally far, and a garment let go before its
 * side view had gone fades its front at once (is-brief) instead of hanging
 * it edge-on. New files mark the rail data-turn="2".
 *
 * A website keeps the theme files it was installed with, so this is written
 * into the head of every page an installed theme draws (theme.ts
 * renderDocument), live and on the builder's canvas, as ./shop-calm.ts is.
 * It only touches rails without data-turn="2", so nothing happens twice.
 */

const OLD = 'boutique-rail:not([data-turn="2"])'
const EASE = "cubic-bezier(.33,0,.2,1)"

export const RAIL_TURN_FIX_CSS = [
  `${OLD} .brail__item{transition-timing-function:${EASE}!important}`,
  `${OLD} .brail__pic :is(img,svg){transition-timing-function:${EASE},ease,ease!important}`,
  `${OLD} :is(.brail__tag,.brail__pic){transition-timing-function:${EASE}!important}`,
  /* The swap, timed for the curve: where the two views are turned equally far (about 40% of the way). */
  `${OLD} .brail__item:not(.is-hot):not(.is-facing):not(.is-brief) .brail__front{--fade-d:calc(var(--turn) * .22)!important}`,
  `${OLD} .brail__item.is-brief:not(.is-hot) .brail__front{--fade-d:0s!important}`,
  `${OLD} .brail__item.is-facing .brail__side{--fade-d:calc(var(--turn) * .42)!important}`,
  `@media (hover:hover) and (pointer:fine){${OLD} .brail__item.is-hot .brail__side{--fade-d:calc(var(--turn) * .42)!important}}`,
].join("")

/* Marks a garment let go early (is-brief) on rails drawn by the old files, as the new files do themselves. */
export function installRailBrief(win: Window & typeof globalThis): void {
  var ce = win.customElements
  if (!ce || typeof ce.whenDefined !== "function") return
  ce.whenDefined("boutique-rail").then(function () {
    var C = ce.get("boutique-rail") as unknown as { prototype: Record<string, unknown> } | undefined
    if (!C || C.prototype.__slBrief || typeof C.prototype.hot !== "function") return
    var hot = C.prototype.hot as (this: HTMLElement & { _hot?: HTMLElement | null }, li: HTMLElement | null, vx?: number) => unknown
    C.prototype.__slBrief = true
    C.prototype.hot = function (this: HTMLElement & { _hot?: HTMLElement | null }, li: HTMLElement | null, vx?: number) {
      if (this.getAttribute("data-turn") === "2") return hot.call(this, li, vx)
      var was = this._hot as (HTMLElement & { _hotAt?: number; _brief?: number }) | null | undefined
      var item = li as (HTMLElement & { _hotAt?: number; _brief?: number }) | null
      if (was && was !== li) {
        var turn = parseFloat(win.getComputedStyle(this).getPropertyValue("--turn")) || 550
        if (win.performance.now() - (was._hotAt || 0) < turn * 0.42) {
          var w = was
          w.classList.add("is-brief")
          win.clearTimeout(w._brief)
          w._brief = win.setTimeout(function () { w.classList.remove("is-brief") }, turn)
        }
      }
      if (item && item !== was) {
        win.clearTimeout(item._brief)
        item.classList.remove("is-brief")
        item._hotAt = win.performance.now()
      }
      return hot.call(this, li, vx)
    }
  }, function () {})
}

export const RAIL_TURN_FIX_HEAD = `<style data-sl-rail-turn>${RAIL_TURN_FIX_CSS}</style><script data-sl-rail-turn>try{(${installRailBrief.toString()})(window)}catch(e){}</script>`
