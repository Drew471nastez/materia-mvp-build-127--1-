/**
 * ===========================================================================
 *  PICTURES BELOW THE FIRST SCREEN WAIT FOR IT (round 77)
 * ===========================================================================
 * Materia's "pictures ahead of the scroll" (snippets/speed-optimization.liquid)
 * turned every lazy picture within a screen and a half of the window eager
 * as the page started (DOMContentLoaded): each carousel whole and every card
 * near the fold. Measured on the merch, clothing and default templates over
 * a phone's connection (scripts/check-live-smooth-r77.mjs, the theme as it
 * was and as it is, on the same server): 4 to 14 pictures below the window
 * were downloaded beside the first screen's own, so the largest paint came
 * later and a page change's picture hold (Materia's data-mt-wait-pictures,
 * which waits for the first screen's pictures) held the page being left
 * longer. And turned eager, a picture's sizes="auto" no longer counted, so
 * the file asked for was the widest the rest of its sizes allowed.
 *
 * The theme now starts that at the page's load, once the first screen's
 * pictures are in (a browser with lazy loading still loads what is near the
 * window by itself), and measures a picture sized "auto" before turning it
 * eager. A website keeps the theme files it was installed with, so the same
 * change is made here, on the live page an installed copy draws: each piece
 * exactly as Materia shipped it, all of them or none. A page without them
 * (a newer Materia, which already has the change, a merchant's edit, any
 * other theme) is sent exactly as it was.
 */

/** The pieces as Materia shipped them before round 77, and what each becomes. */
export const AHEAD_PICTURES_FIX: readonly { was: string; now: string }[] = [
  {
    was:
      "    var aheadLoad = function (box) {\n" +
      "      var lazy = box.querySelectorAll('img[loading=\"lazy\"]');\n" +
      "      for (var i = 0; i < lazy.length; i++) {\n" +
      "        var img = lazy[i];\n" +
      "        if (!aheadHover && /(^|\\s)secondary-image(\\s|$)/.test(img.className)) continue;\n" +
      "        img.loading = 'eager';\n" +
      "      }\n" +
      "    };\n",
    now:
      "    var aheadAuto = /^\\s*auto\\s*(,|$)/i;\n" +
      "    var aheadLoad = function (box) {\n" +
      "      var lazy = box.querySelectorAll('img[loading=\"lazy\"]'), pick = [], wide = [];\n" +
      "      for (var i = 0; i < lazy.length; i++) {\n" +
      "        var img = lazy[i];\n" +
      "        if (!aheadHover && /(^|\\s)secondary-image(\\s|$)/.test(img.className)) continue;\n" +
      "        pick.push(img);\n" +
      "        wide.push(aheadAuto.test(img.getAttribute('sizes') || '') ? img.getBoundingClientRect().width : 0);\n" +
      "      }\n" +
      "      for (var j = 0; j < pick.length; j++) {\n" +
      "        if (wide[j] > 0) pick[j].sizes = Math.ceil(wide[j]) + 'px';\n" +
      "        pick[j].loading = 'eager';\n" +
      "      }\n" +
      "    };\n",
  },
  {
    was: "    onReady(function () { aheadWatch(document); });\n",
    now: "",
  },
]

/** The page with an installed Materia's ahead loading started at load; unchanged when the shipped pieces are not all there, once each. */
export function withAheadPicturesAtLoad(html: string): { html: string; fixed: boolean } {
  const start = html.indexOf('<script id="speed-optimization-js">')
  if (start < 0) return { html, fixed: false }
  const end = html.indexOf("</script>", start)
  if (end < 0) return { html, fixed: false }
  let script = html.slice(start, end)
  for (const { was, now } of AHEAD_PICTURES_FIX) {
    const at = script.indexOf(was)
    if (at < 0 || script.indexOf(was, at + 1) >= 0) return { html, fixed: false }
    script = script.slice(0, at) + now + script.slice(at + was.length)
  }
  return { html: html.slice(0, start) + script + html.slice(end), fixed: true }
}
