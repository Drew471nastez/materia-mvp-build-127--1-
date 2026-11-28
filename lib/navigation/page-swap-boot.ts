/**
 * ONE PAGE INTO THE NEXT, INSIDE THE APP (app/globals.css, round 16): a page load between /app and the rest
 * crossfades in the app; a browser keeps its plain load. Read before the first frame, as pagereveal must be heard.
 * Moved here from app/(storelib)/layout.tsx in round 71 so it can be run in a test.
 *
 * ROUND 71: A SKIP OF OUR OWN IS NOT AN ERROR. Skipping a view transition rejects its `ready` promise with
 * "AbortError: Transition was skipped", and nothing here listened for it, so every checkout opened from a
 * website's cart (a cross document transition on the website's side, skipped here) logged an uncaught
 * error on the checkout page and sent it to the error beacon (lib/perf/beacon-client.ts). Its `ready` is
 * now handled before the skip. Nothing else changes: the same transitions are skipped and run.
 */
export const PAGE_SWAP_BOOT = `try{var _sw=function(){var u=navigator.userAgent||'';return !!((window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform())||/StorelibApp|Capacitor/.test(u))};var _skip=function(t){try{if(t.ready&&t.ready.catch)t.ready.catch(function(){})}catch(x){}t.skipTransition()};addEventListener('pageswap',function(e){if(e.viewTransition&&!_sw())_skip(e.viewTransition)});addEventListener('pagereveal',function(e){var t=e.viewTransition;if(!t)return;if(!_sw()||(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)){_skip(t);return}var h=document.documentElement;h.setAttribute('data-page-swap','');t.finished.finally(function(){h.removeAttribute('data-page-swap')})})}catch(e){}`
