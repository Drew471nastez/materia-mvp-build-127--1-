/**
 * ===========================================================================
 *  NO WHITE FLASH BETWEEN A LIVE SITE'S PAGES
 * ===========================================================================
 * A Storelib website and an imported Shopify theme alike go from page to
 * page by loading the next page whole, as Shopify does. The next page is
 * already fetched while the pointer rests on its link
 * (lib/website-builder/prefetch-rules.ts); this is the other half, how the
 * change looks. A cross-document view transition keeps the page being left
 * on screen until the next one can be drawn, then the next one replaces it
 * in one frame: no white page between them, and the header and its logo do
 * not blink. Off for a visitor who has asked for less motion, and ignored by
 * a browser that does not have it, which loads pages as it always did.
 *
 * Live pages only: the builder's canvas swaps its own pages the same way
 * (components/website-builder/compat/compat-canvas.tsx).
 */
/*
  `:root::` and not `::`: the app's own stylesheet turns the root's fade off
  for its sliding layers (app/globals.css), and this sheet is only on a
  site's pages, so on a site the more particular rule wins.

  A CUT, NOT A CROSS-FADE. The two pages faded across each other for 160ms,
  added together (plus-lighter): wherever they differ, both were on screen
  at once, a ghost of About over Home (filmed frame by frame on the Posturex
  fixture, scripts/check-canvas20.ts: 26 of 35 frames of a header link were
  neither page). Now the page being left stays exactly as it is, the next
  page is held under it until it has started (NAVIGATION_HEAD_SCRIPT), and
  then the next page is shown, whole, in one frame. The animations are a
  millisecond long and a single step so the transition still has something
  to hold paused while the page starts.

  THE CUT WINS OVER A THEME'S OWN FADE (round 74). An imported theme can
  carry its own page change, more particular than this sheet: Materia's
  "Page change: Fade" (snippets/speed-optimization.liquid, html:root::) let
  the page being left fade out over 120ms while the next one faded in from
  80ms, and its layout faded both over 320ms with the header named apart
  (theme.liquid). Measured on the owner's BESTSHOPS (merch template,
  scripts/check-site-navigation-r74.mjs): two to three frames of every
  page change showed both pages at once, old at 44% under new at 5%, then
  25% under 30%; filmed, a ghost of NEW IN under the Black Sleeves page.
  The theme's files are the store's own copy, so the rule is here: which
  snapshot is seen is said with !important (an important declaration
  outranks an animation), the page being left while either hold is on
  (data-sl-arriving here, the theme's data-mt-wait-pictures) and the page
  arriving after, never a mix of the two. A theme's movement (Materia's
  Rise) still plays, at full opacity. No snapshot is moved between its two
  places (group animation none): a header that was scrolled away does not
  slide down across the next page.
*/
/*
  THE SCROLLBAR DOES NOT COME AND GO AS A PAGE ARRIVES (round 75). A page
  being read is shorter than the window for its first frames: on a desktop
  with a classic scrollbar there was none, then there was, and the whole
  page stepped 15px to the left as the scrollbar took its room (the merch
  collection and home pages' first visits, scripts/check-live-speed-r75.mjs).
  The scrollbar is there from the first frame until the page has loaded, by
  when a page that scrolls has its own. `overflow-y: scroll`, not
  `scrollbar-gutter: stable`: Materia clips <html> sideways
  (html, body { overflow-x: clip }), and Chromium kept no room for the
  gutter on such a page (measured: 0px short, 15px tall, either way). At
  load NAVIGATION_HEAD_SCRIPT takes the rule out of this sheet (CSSOM, so
  nothing on <html> changes, which React hydrates on a Storelib theme's
  page). Not while a theme's drawer or popup holds the page still
  (Materia's open-drawer, open-popup, nav-open): those lock the page and
  pad it by the scrollbar's width themselves. Overlay scrollbars (a phone,
  macOS by default) take no room, so nothing changes there.
*/
export const ARRIVING_ROOM = "html:not(.open-popup):not(.open-drawer):not(.nav-open)"
const HELD = ":is([data-sl-arriving],[data-mt-wait-pictures])"
const SHOWN = ":not([data-sl-arriving]):not([data-mt-wait-pictures])"
export const VIEW_TRANSITION_CSS =
  "@keyframes sl-page-out{to{opacity:0}}@keyframes sl-page-in{from{opacity:0}}" +
  "@media (prefers-reduced-motion: no-preference){@view-transition{navigation:auto}" +
  ":root::view-transition-group(root){animation:none}" +
  ":root::view-transition-old(root){animation:sl-page-out 1ms steps(1,end) both}" +
  ":root::view-transition-new(root){animation:sl-page-in 1ms steps(1,end) both}" +
  /* The page arriving waits, under the page being left, until it has started (NAVIGATION_HEAD_SCRIPT). */
  ":root[data-sl-arriving]::view-transition-group(*),:root[data-sl-arriving]::view-transition-old(*),:root[data-sl-arriving]::view-transition-new(*){animation-play-state:paused}" +
  /* One page or the other, whatever the theme's own rules say. */
  `html:root:root::view-transition-group(*){animation:none!important}` +
  `html:root:root::view-transition-old(*),html:root:root::view-transition-new(*){mix-blend-mode:normal!important}` +
  `html:root:root${HELD}::view-transition-old(*){opacity:1!important}` +
  `html:root:root${HELD}::view-transition-new(*){opacity:0!important}` +
  `html:root:root${SHOWN}::view-transition-old(*){opacity:0!important}` +
  `html:root:root${SHOWN}::view-transition-new(*){opacity:1!important}` +
  /* On <html> by name (round 76): a bare ::view-transition rule was tried on every element of the page at every style pass, this one on <html> alone. */
  "html::view-transition{pointer-events:none}}" +
  /* The scrollbar, there while the page arrives (ARRIVING_ROOM). */
  `${ARRIVING_ROOM}{overflow-y:scroll}`

/** The element at the very end of a live page: the next page is shown once the browser has read up to it. */
export const PAGE_END_ID = "sl-page-end"

/*
  ═══════════════════════════════════════════════════════════════════════
   WHERE A TRANSITION IS WORSE THAN NONE, AND WHEN THE NEXT PAGE IS SHOWN
  ═══════════════════════════════════════════════════════════════════════
  Run in the page's <head>, before anything is drawn.

  OFF IN AN APP'S WEB VIEW AND ON A SLOW PHONE. Android's system WebView
  (Storelib's own Android app, and Instagram, Facebook and TikTok's in-app
  browsers) fails to paint during a cross-document transition: the page
  froze dimmed, or went white, between two pages. Shopify's own Horizon turns
  transitions off for exactly these (assets/view-transitions.js, June 2026),
  and for a phone with two cores or 2 GB, where the fade costs more than it
  hides. There the page loads as any page does.

  THE NEXT PAGE IS SHOWN WHEN IT HAS STARTED, NOT HALF WAY. The browser
  shows a new page at its first chance, before its scripts have run: its
  sections were drawn, then the theme's own start-up (an entrance animation
  armed on DOMContentLoaded, a slider laying its slides out) hid them or
  moved them and faded them back in. A flash, then a slow dim, on every
  click. So the arriving page is read to its end first (`rel=expect` on
  #sl-page-end, as Horizon does for its #MainContent), and its fade in waits,
  paused, with the page being left on screen, until its DOMContentLoaded
  has run. Then the two cross-fade and the theme's own entrance plays once,
  from the start, as it does on a first visit. Only when a transition runs
  (a link followed on this site, never a first visit or a reload). A page
  drawn as text only (an imported theme's, which carries the blocker): a
  Storelib theme's page is React's, streamed, and starts itself.

  NEVER MORE THAN HOLD_MS AFTER ITS FIRST BYTE. The wait was a second from
  the click for the fade and nearly two for the blocker, and an app's script
  in the theme's body (a reviews widget, a chat bubble, loaded the way
  Shopify's app embeds load theirs) holds both the page's end and its
  DOMContentLoaded for as long as that script takes. Measured on a theme
  built as Posturex is (scripts/check-builder-nav19.ts), with an app script
  answering in 400ms the next page showed 580ms after the click, and at
  1500ms 1.7s, the old page frozen on screen and a second tap landing on a
  page nobody could see yet. The hold is now counted from the moment the
  page's first byte arrived, which is the part this page can do anything
  about, and is short: what the server took is not waited for twice.
*/
/** How long an arriving page may hold itself back to start, after its first byte. */
export const HOLD_MS = 250
/*
  THE THEME'S PICTURE HOLD, COUNTED FROM WHEN THE PAGE CAN BE DRAWN (round
  75). Materia holds the page being left on screen while the arriving page's
  first pictures come in (snippets/speed-optimization.liquid,
  data-mt-wait-pictures), which is right, but it starts waiting for them
  only once the page's own scripts have all run (DOMContentLoaded), and
  then waits up to 450ms more, 900ms at most. Measured on the merch
  template over a phone's connection (scripts/check-live-speed-r75.mjs):
  every page change kept the old page frozen for 750 to 1250ms after the
  new one was ready to draw, the click looking ignored; on a slowed phone
  the scripts take seconds, so it always ran out its 900ms. What the hold
  is for is the page's first screen: the page read past it (on a slowed
  phone the render blocker lets go 250ms after the first byte, while the
  page is still being read: shown then, it can be a header over an empty
  window) and the pictures in it. So the hold now ends once the page has
  been read past its first screen (its <main> whole, or reaching below the
  window) and those pictures are in, or PICTURE_HOLD_MS after it was read
  that far, and never later than PAGE_HOLD_MS after it could be drawn, the
  theme's own 900ms. Followed each frame, not by a timer: the
  theme's scripts keep the page busy for a second as it starts and a timer
  waited behind them, where a frame is drawn between them. The theme's own
  files stay as they are; this ends the hold for every store's copy.
*/
/** How long the page being left stays on screen for the arriving page's first pictures, once the arriving page has been read past its first screen. */
export const PICTURE_HOLD_MS = 300
/** The most the page being left stays on screen after the arriving page could be drawn (Materia's own limit). */
export const PAGE_HOLD_MS = 900
/*
  A PRESS DURING THE FADE ENDS IT, so a tap is never answered late. Its `ready`
  is handled first (round 71): a skip rejects it, and unheard that was an
  uncaught AbortError in the page's error log.

  A PAGE BROUGHT BACK WHOLE IS SHOWN AT ONCE (round 82). Back and Forward
  restore the page kept in the back/forward cache, finished, its pictures
  in. Chromium still runs a view transition for it, and the holds above
  (and Materia's own picture hold, snippets/speed-optimization.liquid)
  started on it: the page being left stayed frozen on screen while the page
  coming back was measured for pictures it already had, up to 1.7s on a
  slowed phone (scripts/check-live-navigation-sweep-r82.mjs, merch at 390:
  data-mt-wait-pictures on until 1764ms after Back). A document's
  first pagereveal is its first showing; any later one is the same page
  brought back (counted, not read from pageshow, which Chromium does not
  always fire first). Its transition is skipped and both holds are let go
  in the same task as the reveal (after the theme's own listener, which is
  earlier in the head and has set its hold by then), so the page comes back
  in the next frame as it was left.
*/
export const NAVIGATION_HEAD_SCRIPT = `(function(){try{
var ua=navigator.userAgent||"",d=document,root=d.documentElement,head=d.head||root;
var settle=function(){try{for(var k=0;k<d.styleSheets.length;k++){var s=d.styleSheets[k],n=s.ownerNode;if(!n||!n.hasAttribute||!n.hasAttribute("data-storelib-navigation"))continue;for(var i=s.cssRules.length-1;i>=0;i--)if(s.cssRules[i].selectorText==="${ARRIVING_ROOM}")s.deleteRule(i)}}catch(x){}};if(d.readyState==="complete")settle();else addEventListener("load",settle,{once:true});
var blocker=d.getElementById("sl-render-blocker"),drawnAsText=!!blocker;
var off=(/\\bAndroid\\b/i.test(ua)&&/;\\s?wv\\)/i.test(ua))||/\\b(FBAN|FBAV|FB_IAB|FBIOS|Instagram|musical_ly|Bytedance|BytedanceWebview|trill|TikTok)(?:\\b|_)/i.test(ua)||Number(navigator.hardwareConcurrency)<=2||Number(navigator.deviceMemory)<=2;
if(off){if(blocker)blocker.remove();var s=d.createElement("style");s.setAttribute("data-storelib-navigation-off","");s.textContent="@view-transition{navigation:none}";head.appendChild(s);return}
var act=window.navigation&&navigation.activation;
var can=!matchMedia("(prefers-reduced-motion: reduce)").matches&&!!act&&!!act.from&&act.navigationType!=="reload";
var nav=performance.getEntriesByType&&performance.getEntriesByType("navigation")[0],first=nav&&nav.responseStart>0?nav.responseStart:performance.now(),left=function(){return Math.max(0,first+${HOLD_MS}-performance.now())};
if(blocker){if(!can)blocker.remove();else setTimeout(function(){blocker.remove()},left())}
var started=false,waiting=null;
d.addEventListener("DOMContentLoaded",function(){setTimeout(function(){started=true;if(waiting)requestAnimationFrame(waiting)},0)});
addEventListener("pagereveal",function(e){var t=e.viewTransition;if(!t)return;
try{[t.ready,t.updateCallbackDone].forEach(function(p){if(p&&p.catch)p.catch(function(){})})}catch(x){}
var skip=function(){try{t.skipTransition()}catch(x){}};["pointerdown","keydown"].forEach(function(n){d.addEventListener(n,skip,{once:true,capture:true})});
var go=function(){root.removeAttribute("data-sl-arriving")};
if(drawnAsText&&!started){root.setAttribute("data-sl-arriving","");waiting=go;setTimeout(go,left())}
t.finished.then(go,go);
var W="data-mt-wait-pictures",since=performance.now(),read=0,wait=null;
var look=function(){try{if(!root.hasAttribute(W))return;var now=performance.now();
if(now-since>=${PAGE_HOLD_MS}){root.removeAttribute(W);return}
if(!read){var main=d.getElementById("MainContent")||d.querySelector("main");if(!d.getElementById("${PAGE_END_ID}")&&!(main&&main.nextElementSibling)&&!(main&&main.getBoundingClientRect().bottom>=innerHeight)){requestAnimationFrame(look);return}read=now}
if(!wait){wait=[];var list=d.images,fold=innerHeight;for(var i=0;i<list.length&&wait.length<12;i++){var m=list[i];if(m.complete&&m.naturalWidth>0)continue;var r=m.getBoundingClientRect();if(r.width>0&&r.top<fold&&r.bottom>0)wait.push(m)}}
wait=wait.filter(function(m){return !m.complete});
if(!wait.length||now-read>=${PICTURE_HOLD_MS}){root.removeAttribute(W);return}
requestAnimationFrame(look)}catch(x){}};
requestAnimationFrame(look)});
var shows=0;
addEventListener("pagereveal",function(e){if(!shows++)return;var t=e.viewTransition;if(!t)return;
try{[t.ready,t.updateCallbackDone].forEach(function(p){if(p&&p.catch)p.catch(function(){})})}catch(x){}
try{t.skipTransition()}catch(x){}root.removeAttribute("data-sl-arriving");root.removeAttribute("data-mt-wait-pictures")});
}catch(e){}})();`

/** As markup, for a page drawn as text (an imported theme's live page): in its <head>. */
export function liveNavigationMarkup(): string {
  return `<link rel="expect" href="#${PAGE_END_ID}" blocking="render" id="sl-render-blocker"><script data-storelib-navigation>${NAVIGATION_HEAD_SCRIPT}</script><style data-storelib-navigation>${VIEW_TRANSITION_CSS}</style>`
}

/** Last in the page's <body>: what the head's render blocker waits for. */
export function liveNavigationEnd(): string {
  return `<div id="${PAGE_END_ID}" hidden></div>`
}
