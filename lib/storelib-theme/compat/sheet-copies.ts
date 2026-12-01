/**
 * ===========================================================================
 *  ONE LIVE COPY OF EACH STYLESHEET, NEVER ONE SWITCHED OFF BEFORE IT LOADED
 *  (round 75)
 * ===========================================================================
 * Materia's layout (theme.liquid) carries a small script that keeps one live
 * copy of each stylesheet a page links more than once and switches the
 * others off (link.disabled), because identical copies of a sheet holding an
 * @layer made Chrome reload every web font on each later change to the
 * page's stylesheets (about 3 s of main thread work on a phone).
 *
 * Chrome drops the load of a stylesheet switched off before it has loaded,
 * and switching it back on does not load it again. Both versions of that
 * script that stores have installed got this wrong when a section holding
 * the live copy is drawn again (the section rendering API on the website,
 * a block added or a setting changed in the editor) while another section
 * further down links the same file:
 *
 *  - as installed before round 74: the copy further down, switched off as
 *    the page was parsed (before it loaded), became the live one and was
 *    switched back on, so it never loaded, and the new section's own copy
 *    was switched off as it arrived. No copy applied: a 24px chevron drew
 *    1264px wide (the owner's giant chevrons and seal icon on a product
 *    page; scripts/check-blocks-r75.mjs, scripts/check-sheet-copies-r75.mjs).
 *  - as round 74 left it: such a copy is put back as a fresh one instead,
 *    which is one more copy arriving, which is put back fresh in its turn:
 *    the page never left that loop (the tab hung).
 *
 * The script here never switches a link off. Once a copy has loaded, the
 * extra ones have their sheet switched off (CSSStyleSheet.disabled), which
 * takes them out of the cascade like link.disabled did while the browser
 * keeps them parsed, so one is back on at once, in the same frame, when the
 * live copy leaves (a link switched back on is fetched again, which under
 * the editor's must-revalidate drew the page without it for as long as
 * that took). A copy still loading is left alone and looked at again once
 * it has loaded. The live copy is one that has loaded and is on, else one
 * switched off here, else the first. It only ever changes a sheet's
 * `disabled`, never the page's elements, so it cannot set itself off
 * again. The builder's own copies (data-sl) are left alone.
 *
 * A store keeps the layout it installed, so every page an installed theme
 * draws has its copy of the script, whichever version, put back as this one
 * as the page is served (theme.ts renderDocument, withSheetCopiesFix). New
 * theme files carry the same text (theme-packages/materia/base/layout/
 * theme.liquid; tests/theme-blocks-safe-r75.test.ts holds them equal).
 */

/** The script, as Materia's layout carries it (one live copy of each stylesheet). */
export const SHEET_COPIES_SCRIPT =
  `<script>(function(){if(!window.MutationObserver)return;var reg={};
function key(l){return l.rel==='stylesheet'&&!l.hasAttribute('data-sl')&&l.getAttribute('href')?l.getAttribute('href').replace(/^https?:/,''):''}
function wait(l){if(l.sheet||l.__mtWait)return;l.__mtWait=1;var go=function(){l.__mtWait=0;sync(key(l))};l.addEventListener('load',go);l.addEventListener('error',go)}
function sync(k){var a=reg[k],keep=null,i,l;if(!a)return;for(i=a.length-1;i>=0;i--)if(!a[i].isConnected)a.splice(i,1);if(!a.length){delete reg[k];return}
for(i=0;i<a.length&&!keep;i++){l=a[i];if(l.media!=='print'&&!l.__mtDup&&l.sheet&&!l.sheet.disabled&&!l.disabled)keep=l}
for(i=0;i<a.length&&!keep;i++){l=a[i];if(l.media!=='print'&&l.__mtDup&&l.sheet)keep=l}
for(i=0;i<a.length&&!keep;i++){l=a[i];if(l.media!=='print')keep=l}keep=keep||a[0];
for(i=0;i<a.length;i++){l=a[i];if(l===keep){if(l.__mtDup){l.__mtDup=0;if(l.sheet)l.sheet.disabled=false}}else if(!l.__mtDup){if(!l.sheet)wait(l);else if(!l.disabled&&!l.sheet.disabled){l.__mtDup=1;l.sheet.disabled=true}}}if(!keep.sheet&&a.length>1)wait(keep)}
function add(l,dirty){var k=key(l);if(!k)return;var a=reg[k]||(reg[k]=[]);if(a.indexOf(l)<0)a.push(l);if(a.length>1)dirty[k]=1}
function walk(n,dirty,added){if(n.nodeType!==1)return;if(n.tagName==='LINK'){if(added)add(n,dirty);else{var k=key(n);if(reg[k])dirty[k]=1}return}
if(n.getElementsByTagName){var ls=n.getElementsByTagName('link');for(var i=0;i<ls.length;i++){if(added)add(ls[i],dirty);else{var k2=key(ls[i]);if(reg[k2])dirty[k2]=1}}}}
new MutationObserver(function(recs){var dirty={},i,j,r;for(i=0;i<recs.length;i++){r=recs[i];for(j=0;j<r.addedNodes.length;j++)walk(r.addedNodes[j],dirty,true);for(j=0;j<r.removedNodes.length;j++)walk(r.removedNodes[j],dirty,false)}
for(var k in dirty)sync(k)}).observe(document.documentElement,{childList:true,subtree:true})})();</script>`

/**
 * Any version of Materia's one-live-copy script, as a layout installed at
 * any time carries it: it starts the same way and marks its copies __mtDup.
 */
const ANY_VERSION = /<script>\(function\(\)\{if\(!window\.MutationObserver\)return;var reg=\{\};\s*function key\(l\)[\s\S]*?__mtDup[\s\S]*?\.observe\(document\.documentElement,\{childList:true,subtree:true\}\)\}\)\(\);<\/script>/

/** A page drawn from an installed layout, with its one-live-copy script, whichever version it installed, as this round's. */
export function withSheetCopiesFix(html: string): string {
  if (!html.includes("__mtDup")) return html
  return html.replace(ANY_VERSION, () => SHEET_COPIES_SCRIPT)
}
