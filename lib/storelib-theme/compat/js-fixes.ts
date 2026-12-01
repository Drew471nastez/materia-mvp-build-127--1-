/**
 * ===========================================================================
 *  TWO MATERIA SCRIPTS THAT DOWNLOADED WHAT THE PAGE ALREADY HAD (round 65)
 * ===========================================================================
 * A website keeps the theme files it was installed with, so a fix to
 * theme-packages/materia reaches it only when its owner takes a theme
 * release. These two cost every visitor of every installed Materia website
 * on every page view, so the fix is also made where an installed theme's
 * script is served (the asset route), the way css-fixes.ts mends a theme's
 * stylesheets. Each is one exact piece of the script as Materia shipped it;
 * a script that does not contain it (a newer Materia, a merchant's edit,
 * any other theme) is served exactly as it is.
 *
 *  hero-image-one.js  The hero's hidden <video> was given the hero photo as
 *                     its poster when the section had no video at all, so
 *                     the browser downloaded the photo's original file a
 *                     second time beside the sized one the page shows
 *                     (liam-bailey.storelib.com: 1.9MB on the front page).
 *                     The photo is now its poster only when there is a video.
 *  product-counters.js A product page fetched itself in full (480KB of HTML)
 *                     right after it loaded, to read the sold count it was
 *                     just drawn with. The page's own count is read from the
 *                     page; the minute's refresh still asks the server.
 *  theme-navigation.js (round 71) Once the page was read it fetched up to a
 *                     dozen more pages at once, beside Storelib's own
 *                     speculation rules (hover and press on a desktop,
 *                     links in view on a phone): every product in view,
 *                     the menu's first links and the bottom bar, while the
 *                     page's own pictures were still coming. That start is
 *                     no longer called; the intent fetches (hover, focus,
 *                     touch) for browsers without speculation rules stay.
 *  materia-blocks.js  (round 73) Bundle builder, Custom content, Exit offer
 *  pib-addon.js       and Shop the look sent each Storelib id through
 *                     Number(), so every add was refused; the add-on block
 *                     sent "NaN". Ids are sent as the page wrote them.
 */

interface JsFix {
  file: string
  find: string
  replace: string
}

export const THEME_JS_FIXES: readonly JsFix[] = [
  {
    file: "hero-image-one.js",
    find: "const posterPic=url(s.video_poster,true)||photo;",
    replace: "const posterPic=url(s.video_poster,true)||(videoURL?photo:'');",
  },
  {
    file: "product-counters.js",
    find: "const id=root.dataset.productCounterId,key=url.href;let entry=cache.get(key);\n    if(!entry||Date.now()-entry.time>60000){",
    replace:
      "const id=root.dataset.productCounterId,key=url.href;let entry=cache.get(key);\n    if(!entry&&url.pathname===location.pathname){entry={time:Date.now(),promise:Promise.resolve(document)};cache.set(key,entry);}\n    if(!entry||Date.now()-entry.time>60000){",
  },
  {
    file: "theme-navigation.js",
    find: "  if (document.readyState !== 'loading') ready();\n  else document.addEventListener('DOMContentLoaded', ready, {once: true});",
    replace: "  /* Round 71: no pages fetched ahead at once; Storelib's speculation rules and the intent fetches below do that (lib/storelib-theme/compat/js-fixes.ts). */",
  },
  /*
    Round 73: Storelib's variant and product ids are uuids. Materia 1.3.2.3
    read them with Number(), which made each one NaN, sent as null: Add to
    cart on Bundle builder, Custom content, Exit offer and Shop the look
    answered "could not be added", and a ticked product add-on sent "NaN".
  */
  {
    file: "materia-blocks.js",
    find: "map(id => ({ id: Number(id), quantity: 1 }))",
    replace: "map(id => ({ id: /^\\d+$/.test(id) ? Number(id) : id, quantity: 1 }))",
  },
  {
    file: "materia-blocks.js",
    find: "items = [{ id: Number(v.value), quantity: 1 }]",
    replace: "items = [{ id: /^\\d+$/.test(v.value) ? Number(v.value) : v.value, quantity: 1 }]",
  },
  {
    file: "pib-addon.js",
    find: "  var __variant = __variantRaw ? Number(__variantRaw) : null;\n  var __pid = __pidRaw ? Number(__pidRaw) : null;",
    replace: "  var __variant = __variantRaw || null;\n  var __pid = __pidRaw || null;",
  },
  /*
    Round 74, the header's lists (theme.js HoverIntent). A list closed 180ms
    after the pointer left it, so the diagonal move from MORE to its last
    link, which crosses the list's edge, closed it on the way (measured with
    scripts/check-site-navigation-r74.mjs: closed after a 260ms crossing).
    It now waits 350ms. And a list already open is left open when the hover
    settles on it again, instead of being closed and opened (its slide played
    a second time), which a press that opens it first
    (./navigation-fix.ts) would otherwise cause.
  */
  {
    file: "theme.js",
    find: "    exitDelay: exitTime,",
    replace: "    exitDelay: Math.max(exitTime, 350),",
  },
  {
    file: "theme.js",
    find: "    if (distance < config.sensitivity) {\n      clearTimeout(exitTimer);\n",
    replace: "    if (distance < config.sensitivity) {\n      clearTimeout(exitTimer);\n      if (targetElem.isActive) return;\n",
  },
  /*
    collection.js (round 75): THE COLUMN BUTTONS LEFT THE GRID WHITE. The
    cards moved to their new columns inside a View Transition, and each
    card's new picture was drawn at its new size from scratch: on a phone
    (CPU 4x slower) the whole card was an empty white box for up to 350ms
    after a press, and a page change's own transition rules (live-navigation)
    are said with !important, which a page's transition also met. The
    columns now move the cards by hand (FLIP), as the theme already did
    without View Transitions: each picture is drawn from the one on screen
    while it grows. Measured with scripts/check-collection-r75.mjs: blank
    frames after a press 9 to 0. Grid <-> list still cross-fades as one.
  */
  {
    file: "collection.js",
    find: "      if (reduced) { change(); return Promise.resolve(); }\n      if (typeof document.startViewTransition === 'function') {\n        // Grid <-> list redraws the cards: the results cross-fade as one.",
    replace: "      if (reduced) { change(); return Promise.resolve(); }\n      if (whole && typeof document.startViewTransition === 'function') {\n        // Grid <-> list redraws the cards: the results cross-fade as one.",
  },
  /*
    collection.js (round 75): THE LIST CAME IN WITH NO PICTURES. Before the
    grid turns into the list, the list's pictures are decoded on a stage
    10,000px off screen; they are lazy, so the browser never asked for them
    and the 400ms wait waited for nothing. They are asked for at once.
  */
  {
    file: "collection.js",
    find: "          stage.querySelectorAll('img[data-src]').forEach((img) => { if (!img.getAttribute('src')) img.src = img.dataset.src; });",
    replace: "          stage.querySelectorAll('img').forEach((img) => { img.loading = 'eager'; if (img.dataset.src && !img.getAttribute('src')) img.src = img.dataset.src; });",
  },
]

/** The script as it is served: an installed Materia script with the fixes above, any other exactly as it came. */
export function fixThemeJs(name: string, text: string): string {
  const file = name.split("/").pop() ?? name
  let out = text
  for (const fix of THEME_JS_FIXES) {
    if (fix.file !== file) continue
    const at = out.indexOf(fix.find)
    /* Exactly once, or not at all: a script that says it twice is not the one this was written for. */
    if (at < 0 || out.indexOf(fix.find, at + 1) >= 0) continue
    out = out.slice(0, at) + fix.replace + out.slice(at + fix.find.length)
  }
  return out
}

/**
 * What a plain file's address version adds when a fix above applies to it
 * (asset-version.ts plainAssetVersion), so the mended script is fetched anew
 * instead of the copy a browser holds for a year. Empty for every other file,
 * whose address stays exactly as it was.
 */
export function themeJsFixMark(text: string): string {
  for (const fix of THEME_JS_FIXES) if (text.includes(fix.find)) return "\0js-fix-r65"
  return ""
}
