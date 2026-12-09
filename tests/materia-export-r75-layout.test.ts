/**
 * ===========================================================================
 *  ROUND 75 (x1): THE OWNER'S NEW MATERIA EXPORT, LAYOUT, SNIPPETS, CONFIG,
 *  LOCALES AND THE SHARED SCRIPTS AND STYLES
 * ===========================================================================
 * The owner edited Materia again and exported it (/home/user/materia-new2,
 * against round 72's /home/user/materia-new). Their layout/theme.liquid is
 * now a short file that renders eleven new snippets (head-guards, head-meta,
 * head-performance, head-stylesheets, theme-styles-variables,
 * head-late-styles, head-scripts, body-start, count-bubbles, body-overlays,
 * body-end). Storelib's own patches to the old layout moved with the code
 * they patch. This suite pins:
 *
 *  1. Each new snippet is in the theme and is rendered.
 *  2. The layout and those snippets are the export's files plus the
 *     Storelib adaptations listed in ADAPTATIONS, and nothing else: applying
 *     the list to the export's text gives our text exactly.
 *  3. Every line the owner added since round 72 in the other files of this
 *     lane (snippets, config, locales, shared scripts and styles) is in ours,
 *     except the few listed in REWORDED.
 *  4. The Storelib patches that live elsewhere are still there: uuid variant
 *     ids sent as written (round 73), the sticky header's builder offset,
 *     no licence check, no word Shopify in prose, the removed icon snippets.
 *  5. The engine draws home, a product, a collection and the cart with the
 *     new layout, without a Liquid error.
 *
 * The exports are read only when they are on the machine (they are not in
 * the repository); the pins on our own files hold everywhere.
 */
import { SHEET_COPIES_SCRIPT } from "../lib/storelib-theme/compat/sheet-copies"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { importTemplate } from "../scripts/theme-templates/site"
import { auditSite } from "../scripts/theme-templates/fixtures"
import { answer } from "@/lib/storelib-theme/compat/site"
import { settingUses } from "@/lib/storelib-theme/compat/theme-css"
import { LAYOUT_SNIPPETS, materiaLayout } from "./_materia-layout"

let passed = 0
let failed = 0
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ok    ${name}`) }
  else { failed++; console.log(`  FAIL  ${name}${detail === undefined ? "" : `\n        ${JSON.stringify(detail).slice(0, 600)}`}`) }
}
const M = join(process.cwd(), "theme-packages/materia/base")
const EXPORT = "/home/user/materia-new2"
const BEFORE = "/home/user/materia-new"
const ours = (p: string) => readFileSync(join(M, p), "utf8")
const theirs = (p: string) => readFileSync(join(EXPORT, p), "utf8")
const haveExport = existsSync(join(EXPORT, "layout/theme.liquid")) && existsSync(join(BEFORE, "layout/theme.liquid"))
/* Changed on purpose (r79): the owner's next export (tests/materia-export-r79-global.test.ts) takes back or
   rewrites some of the lines this round added. A line the newer export no longer has is not looked for, and
   a new file may be as the newer export has it. */
const NEWER = "/home/user/materia-new3"
const newer = (p: string) => (existsSync(join(NEWER, p)) ? readFileSync(join(NEWER, p), "utf8") : null)
/* Changed on purpose (round 83): and the export after that one (tests/materia-export-r83-global.test.ts, its fixture) changed the layout, head-guards and head-scripts again and took out more of this round's lines. Those files are pinned there, and a line it removed is not looked for. */
const r83 = JSON.parse(readFileSync(join(process.cwd(), "tests/fixtures/materia-export-r83-global.json"), "utf8")) as { files: Record<string, string>; removed: Record<string, string[]> }
const keptByNewer = (p: string, line: string) => { const n = newer(p); return (n === null || n.split("\n").some((l) => l.trim() === line)) && !(r83.removed[p] ?? []).includes(line) }

/**
 * Every way our layout and its new snippets differ from the export's.
 * `export` is a piece of the export's file (found once in it), `ours` what
 * it is here.
 */
const ADAPTATIONS: { file: string; why: string; export: string; ours: string }[] = [
  { file: "layout/theme.liquid", why: "html: the editor's motion switch (mt-motion-off) and either wishlist switch turning the hearts off (data-wishlist)", export: "<html class=\"no-js{% if enable_rtl %} rtl{% endif %}{% if request.design_mode %} shopify-design-mode{% endif %}{% if request.visual_preview_mode %} mt-preview{% endif %}\" lang=\"{{ request.locale.iso_code }}\" dir=\"{% if enable_rtl %}rtl{% else %}ltr{% endif %}\"{% if settings.theme_button_priority == false %} data-button-priority=\"off\"{% endif %}>", ours: "<html class=\"no-js{% if enable_rtl %} rtl{% endif %}{% if request.design_mode %} shopify-design-mode{% endif %}{% if request.visual_preview_mode %} mt-preview{% endif %}{% if request.design_mode and settings.animations_in_editor == false %} mt-motion-off{% endif %}\"{% if settings.wishlist_provider == 'none' or settings.wishlist_mode == 'off' %} data-wishlist=\"off\"{% endif %} lang=\"{{ request.locale.iso_code }}\" dir=\"{% if enable_rtl %}rtl{% else %}ltr{% endif %}\"{% if settings.theme_button_priority == false %} data-button-priority=\"off\"{% endif %}>" },
  { file: "layout/theme.liquid", why: "base-static.css: without scroll animation the bundle less animation.css, not the source files one by one (round 27)", export: "      if request.design_mode or settings.scroll_animation == 'none' or enable_rtl", ours: "      comment\n        Storelib: without scroll animation the bundle is base-static.css (head-stylesheets), so\n        only the editor and right-to-left stores link the source files one by one.\n      endcomment\n      if request.design_mode or enable_rtl" },
  { file: "layout/theme.liquid", why: "no platform name in prose", export: "        Shopify's still previews (Add section, Add block) take one bundled stylesheet, as visitors do,", ours: "        The platform's still previews (Add section, Add block) take one bundled stylesheet, as visitors do," },
  { file: "layout/theme.liquid", why: "data-zoom-image: hover zoom only with scroll animation on", export: "    data-scroll-animation=\"{{ settings.scroll_animation | default: 'none' }}\"\n    data-image-zoom=\"{{ settings.zoom_image | default: false }}\"", ours: "    data-scroll-animation=\"{{ settings.scroll_animation | default: 'none' }}\"\n    data-zoom-image=\"{% if settings.zoom_image and settings.scroll_animation != 'none' %}true{% else %}false{% endif %}\"\n    data-image-zoom=\"{{ settings.zoom_image | default: false }}\"" },
  { file: "layout/theme.liquid", why: "no platform name in prose", export: "    {%- comment -%} Shopify's still previews (Add section, Add block) draw the page to take a picture of one part. They skip what only matters to a shopper who browses, so the picture is ready fast. {%- endcomment -%}", ours: "    {%- comment -%} The platform's still previews (Add section, Add block) draw the page to take a picture of one part. They skip what only matters to a shopper who browses, so the picture is ready fast. {%- endcomment -%}" },
  { file: "layout/theme.liquid", why: "Layout and spacing > Space between sections (data-no-gap) and the page loader (round 70)", export: "    </main>\n    {%- comment -%}", ours: "    </main>\n    {%- if settings.section_gap_desktop > 0 or settings.section_gap_mobile > 0 -%}\n      {%- comment -%} Layout and spacing > Space between sections: a section that takes no room (a popup, a script) takes no space between the others either. Read before the first paint. {%- endcomment -%}\n      <script>(function(){function mark(){var l=document.querySelectorAll('#MainContent > .shopify-section');for(var i=0;i<l.length;i++){var s=l[i];if(s.offsetHeight===0)s.setAttribute('data-no-gap','');else s.removeAttribute('data-no-gap')}}mark();document.addEventListener('shopify:section:load',mark);document.addEventListener('shopify:section:unload',function(){setTimeout(mark,0)})})();</script>\n    {%- endif -%}\n    {%- if settings.page_loader_enable and request.design_mode != true -%}{%- render 'page-loader' -%}{%- endif -%}\n    {%- comment -%}" },
  { file: "snippets/head-guards.liquid", why: "the page background on <html> before any stylesheet: no white flash between pages on a dark store", export: "{% enddoc %}\n    {%- comment -%}", ours: "{% enddoc %}\n    {%- comment -%}\n      The page's own background on <html>, first thing in the page, before any\n      stylesheet: the colour the browser shows between two pages and before\n      the body is drawn. It was the browser's white, so a dark shop (Night\n      shop) flashed white on every page change where no view transition held\n      the old page. The first colour scheme is the body's (below).\n    {%- endcomment -%}\n    {%- for scheme in settings.color_schemes -%}\n      {%- if forloop.index == 1 and scheme.settings.background != blank -%}<style data-page-background>html{background-color:{{ scheme.settings.background }}}</style>{%- endif -%}\n      {%- break -%}\n    {%- endfor -%}\n    {%- comment -%}" },
  { file: "snippets/head-guards.liquid", why: "one live copy per stylesheet, round 75: a link is never switched off (Chrome never loads one switched off early, and refetches one switched back on); a loaded copy's sheet is, and the builder's data-sl copies are left alone (lib/storelib-theme/compat/sheet-copies.ts)", export: "    {%- comment -%}\n      One live copy per stylesheet. A section or block used twice on a page links its stylesheet\n      twice. Chrome shares one parsed sheet between identical copies, and when that sheet holds an\n      @layer (product-offers.css, slideshow.css, ...) every later change to the page's stylesheet\n      list (any <link> added, e.g. the checkout prefetches) reloads all web fonts and re-lays out the\n      whole page: about 3 s of main-thread work on a phone on the home page. Extra copies are\n      disabled (not removed, so the cascade source stays in the markup); when the live copy leaves\n      the page (a section re-rendered or deleted) the next copy is switched back on.\n    {%- endcomment -%}\n    {%- unless request.design_mode or request.visual_preview_mode -%}\n    <script>(function(){if(!window.MutationObserver)return;var reg={};\nfunction key(l){return l.rel==='stylesheet'&&l.getAttribute('href')?l.getAttribute('href').replace(/^https?:/,''):''}\nfunction sync(k){var a=reg[k],keep=null,i,l;if(!a)return;for(i=a.length-1;i>=0;i--)if(!a[i].isConnected)a.splice(i,1);if(!a.length){delete reg[k];return}\nfor(i=0;i<a.length;i++){l=a[i];if(l.media!=='print'){keep=l;break}}keep=keep||a[0];for(i=0;i<a.length;i++){l=a[i];if(l===keep){if(l.__mtDup){l.__mtDup=0;l.disabled=false}}else if(!l.disabled){l.__mtDup=1;l.disabled=true}}}\nfunction add(l,dirty){var k=key(l);if(!k)return;var a=reg[k]||(reg[k]=[]);if(a.indexOf(l)<0)a.push(l);if(a.length>1)dirty[k]=1}\nfunction walk(n,dirty,added){if(n.nodeType!==1)return;if(n.tagName==='LINK'){if(added)add(n,dirty);else{var k=key(n);if(reg[k])dirty[k]=1}return}\nif(n.getElementsByTagName){var ls=n.getElementsByTagName('link');for(var i=0;i<ls.length;i++){if(added)add(ls[i],dirty);else{var k2=key(ls[i]);if(reg[k2])dirty[k2]=1}}}}\nnew MutationObserver(function(recs){var dirty={},i,j,r;for(i=0;i<recs.length;i++){r=recs[i];for(j=0;j<r.addedNodes.length;j++)walk(r.addedNodes[j],dirty,true);for(j=0;j<r.removedNodes.length;j++)walk(r.removedNodes[j],dirty,false)}\nfor(var k in dirty)sync(k)}).observe(document.documentElement,{childList:true,subtree:true})})();</script>\n", ours: "    {%- comment -%}\n      One live copy per stylesheet. A section or block used twice on a page links its stylesheet\n      twice. Chrome shares one parsed sheet between identical copies, and when that sheet holds an\n      @layer (product-offers.css, slideshow.css, ...) every later change to the page's stylesheet\n      list (any <link> added, e.g. the checkout prefetches) reloads all web fonts and re-lays out the\n      whole page: about 3 s of main-thread work on a phone on the home page. Extra copies are\n      disabled (not removed, so the cascade source stays in the markup); when the live copy leaves\n      the page (a section re-rendered or deleted) the next copy is switched back on.\n      Round 75: Chrome never loads a copy switched off before it had loaded, and a link switched\n      back on is fetched again, so no link is ever switched off: once a copy has loaded the extra\n      ones have their sheet switched off (CSSStyleSheet.disabled) and one is back on in the same\n      frame when the live copy leaves. A copy still loading is left alone, and so are the\n      builder's own copies (data-sl). Round 74's version put a copy back fresh, which could loop\n      forever, and the one before it drew a section drawn again without its stylesheet (a 24px\n      chevron 1264px wide). Every installed copy of this script is served as this one\n      (lib/storelib-theme/compat/sheet-copies.ts).\n    {%- endcomment -%}\n    <script>(function(){if(!window.MutationObserver)return;var reg={};\nfunction key(l){return l.rel==='stylesheet'&&!l.hasAttribute('data-sl')&&l.getAttribute('href')?l.getAttribute('href').replace(/^https?:/,''):''}\nfunction wait(l){if(l.sheet||l.__mtWait)return;l.__mtWait=1;var go=function(){l.__mtWait=0;sync(key(l))};l.addEventListener('load',go);l.addEventListener('error',go)}\nfunction sync(k){var a=reg[k],keep=null,i,l;if(!a)return;for(i=a.length-1;i>=0;i--)if(!a[i].isConnected)a.splice(i,1);if(!a.length){delete reg[k];return}\nfor(i=0;i<a.length&&!keep;i++){l=a[i];if(l.media!=='print'&&!l.__mtDup&&l.sheet&&!l.sheet.disabled&&!l.disabled)keep=l}\nfor(i=0;i<a.length&&!keep;i++){l=a[i];if(l.media!=='print'&&l.__mtDup&&l.sheet)keep=l}\nfor(i=0;i<a.length&&!keep;i++){l=a[i];if(l.media!=='print')keep=l}keep=keep||a[0];\nfor(i=0;i<a.length;i++){l=a[i];if(l===keep){if(l.__mtDup){l.__mtDup=0;if(l.sheet)l.sheet.disabled=false}}else if(!l.__mtDup){if(!l.sheet)wait(l);else if(!l.disabled&&!l.sheet.disabled){l.__mtDup=1;l.sheet.disabled=true}}}if(!keep.sheet&&a.length>1)wait(keep)}\nfunction add(l,dirty){var k=key(l);if(!k)return;var a=reg[k]||(reg[k]=[]);if(a.indexOf(l)<0)a.push(l);if(a.length>1)dirty[k]=1}\nfunction walk(n,dirty,added){if(n.nodeType!==1)return;if(n.tagName==='LINK'){if(added)add(n,dirty);else{var k=key(n);if(reg[k])dirty[k]=1}return}\nif(n.getElementsByTagName){var ls=n.getElementsByTagName('link');for(var i=0;i<ls.length;i++){if(added)add(ls[i],dirty);else{var k2=key(ls[i]);if(reg[k2])dirty[k2]=1}}}}\nnew MutationObserver(function(recs){var dirty={},i,j,r;for(i=0;i<recs.length;i++){r=recs[i];for(j=0;j<r.addedNodes.length;j++)walk(r.addedNodes[j],dirty,true);for(j=0;j<r.removedNodes.length;j++)walk(r.removedNodes[j],dirty,false)}\nfor(var k in dirty)sync(k)}).observe(document.documentElement,{childList:true,subtree:true})})();</script>\n" },
  { file: "snippets/head-guards.liquid", why: "content-visibility is counted in sections, not in <main>'s children (round 74)", export: "        theme editor, where sections are selected and scrolled to from outside.\n      {%- endcomment -%}", ours: "        theme editor, where sections are selected and scrolled to from outside.\n        Counted in sections, not in <main>'s children (round 74): a product page's <main>\n        starts with a hidden size chart <div>, so with nth-child its breadcrumb was laid out\n        600px tall, then 92px, and the product jumped up as it arrived.\n      {%- endcomment -%}" },
  { file: "snippets/head-guards.liquid", why: "a picture that fails to load is shown too (its grey box)", export: "document.addEventListener('load',function(e){show(e.target,true)},true);\ndocument.addEventListener('DOMContentLoaded',function(){var l=document.querySelectorAll('img.bls-loading-image');for(var k=0;k<l.length;k++)if(l[k].complete&&l[k].naturalWidth>0)show(l[k],false)},{once:true});})();</script>", ours: "document.addEventListener('load',function(e){show(e.target,true)},true);\ndocument.addEventListener('error',function(e){show(e.target,false)},true);\ndocument.addEventListener('DOMContentLoaded',function(){var l=document.querySelectorAll('img.bls-loading-image');for(var k=0;k<l.length;k++)if(l[k].complete&&l[k].naturalWidth>0)show(l[k],false)},{once:true});})();</script>" },
  { file: "snippets/head-performance.liquid", why: "the bundle is built by scripts/build-materia-base-css.mjs; without scroll animation it is base-static.css", export: "      cascade order (built by tools/build-base-css.js; edit the sources, then\n      rebuild), then late-css-guard and section-type. The theme editor (no section isolation there), stores without\n      scroll animation and right-to-left stores (rtl.css sits in the middle of\n      that order) link the source files one by one, as before.", ours: "      cascade order (built by scripts/build-materia-base-css.mjs; edit the\n      sources, then rebuild), then late-css-guard and section-type. The theme\n      editor (no section isolation there) and right-to-left stores (rtl.css\n      sits in the middle of that order) link the source files one by one." },
  { file: "snippets/head-stylesheets.liquid", why: "base_css_file: base.css, or base-static.css without scroll animation (round 27)", export: "{% enddoc %}\n    {%- if use_base_css -%}", ours: "{% enddoc %}\n    {%- comment -%}\n      Without scroll animation the same bundle less animation.css,\n      base-static.css (it never linked animation.css): one request instead of\n      the eleven files it linked one by one before.\n    {%- endcomment -%}\n    {%- liquid\n      assign base_css_file = 'base.css'\n      if settings.scroll_animation == 'none'\n        assign base_css_file = 'base-static.css'\n      endif\n    -%}\n    {%- if use_base_css -%}" },
  { file: "snippets/head-stylesheets.liquid", why: "base_css_file: base.css, or base-static.css without scroll animation (round 27)", export: "      {{ 'base.css' | asset_url | stylesheet_tag }}", ours: "      {{ base_css_file | asset_url | stylesheet_tag }}" },
  { file: "snippets/head-stylesheets.liquid", why: "no platform name in prose", export: "      on the live storefront but can break Shopify's section-picker", ours: "      on the live storefront but can break the platform's section-picker" },
  { file: "snippets/theme-styles-variables.liquid", why: "Theme settings the builder adds (global-settings-styles), inside the variables' style block", export: "        }\n      }\n    {% endstyle %}", ours: "        }\n      }{% render 'global-settings-styles' %}\n    {% endstyle %}" },
  { file: "snippets/head-late-styles.liquid", why: "the header's own two sheets preloaded (round 67)", export: "    {%- endcomment -%}\n    <link rel=\"preload\" as=\"style\" href=\"{{ 'navigation.css' | asset_url }}\">", ours: "    {%- endcomment -%}\n    {%- comment -%} The header's own two sheets too (round 67): linked in the header section, the browser found them only as it reached the header, and drew the logo before the menu's links. {%- endcomment -%}\n    <link rel=\"preload\" as=\"style\" href=\"{{ 'header-section.css' | asset_url }}\">\n    <link rel=\"preload\" as=\"style\" href=\"{{ 'header-layout.css' | asset_url }}\">\n    <link rel=\"preload\" as=\"style\" href=\"{{ 'navigation.css' | asset_url }}\">" },
  { file: "snippets/head-scripts.liquid", why: "no platform name in prose", export: "        {%- comment -%} Shopify's theme editor: a section added or redrawn there may not run its own", ours: "        {%- comment -%} the platform's theme editor: a section added or redrawn there may not run its own" },
  { file: "snippets/head-scripts.liquid", why: "editor speed: the section runtimes load when the editor is idle, not with document.write", export: "        if (!editor || document.readyState !== 'loading' || !document.currentScript) return;\n        var tags = '';\n        for (var i = 0; i < S.length; i++) tags += '<' + 'script src=\"' + String(S[i]).replace(/\"/g, '&quot;') + '\" defer=\"defer\"><\\/script>';\n        document.write(tags);", ours: "        if (!editor) return;\n        {%- comment -%} Editor speed: the sections already on the page link their own runtimes,\n           so these (1.6 MB) no longer hold the preview while it opens. They load once the\n           editor is idle, or at once when a section is added or redrawn before that; the\n           section is then announced again (storelib:section-load, which every runtime\n           listens to) so the runtimes that just arrived set it up. {%- endcomment %}\n        var ready = null, finished = false;\n        function loadAll() {\n          if (ready) return ready;\n          ready = Promise.all(S.map(function (src) {\n            return new Promise(function (done) {\n              var el = document.createElement('script');\n              el.src = src; el.async = false;\n              el.onload = el.onerror = done;\n              document.head.appendChild(el);\n            });\n          })).then(function () { finished = true; });\n          return ready;\n        }\n        var idle = window.requestIdleCallback || function (fn) { return setTimeout(fn, 600); };\n        if (document.readyState === 'complete') idle(loadAll, { timeout: 1500 });\n        else window.addEventListener('load', function () { idle(loadAll, { timeout: 1500 }); }, { once: true });\n        document.addEventListener('shopify:section:load', function (e) {\n          if (finished) return;\n          var section = e.target;\n          loadAll().then(function () {\n            if (section && section.isConnected) section.dispatchEvent(new CustomEvent('storelib:section-load', { bubbles: true, detail: e.detail }));\n          });\n        });" },
  { file: "snippets/head-scripts.liquid", why: "the scrollbar room check (sl-sb-room, round 23)", export: "    {%- unless use_base_css -%}{{ 'layout-guard.css' | asset_url | stylesheet_tag }}{{ 'late-css-guard.css' | asset_url | stylesheet_tag }}{{ 'section-type.css' | asset_url | stylesheet_tag }}{%- endunless -%}\n    {%- comment -%}", ours: "    {%- unless use_base_css -%}{{ 'layout-guard.css' | asset_url | stylesheet_tag }}{{ 'late-css-guard.css' | asset_url | stylesheet_tag }}{{ 'section-type.css' | asset_url | stylesheet_tag }}{%- endunless -%}\n    <script>(function(){try{var d=document.createElement('div');d.style.cssText='position:absolute;top:-99px;width:60px;height:60px;overflow:scroll;visibility:hidden';document.documentElement.appendChild(d);if(d.offsetWidth-d.clientWidth>0)document.documentElement.classList.add('sl-sb-room');d.remove()}catch(e){}})();</script>\n    {%- comment -%}" },
  { file: "snippets/head-scripts.liquid", why: "no platform name in prose", export: "      Skipped in design_mode so Shopify's section-picker preview", ours: "      Skipped in design_mode so the platform's section-picker preview" },
  { file: "snippets/head-scripts.liquid", why: "Advanced > Custom CSS, after every stylesheet of the theme", export: "    {%- render 'materia-settings' -%}\n", ours: "    {%- render 'materia-settings' -%}\n    {%- comment -%} Advanced > Custom CSS: after every stylesheet of the theme, so it wins at equal specificity. A closing tag inside it cannot end the style element. {%- endcomment -%}\n    {%- if settings.custom_css != blank -%}\n      <style data-custom-css>{{ settings.custom_css | replace: '</', '<\\/' }}</style>\n    {%- endif -%}\n" },
  { file: "snippets/body-end.liquid", why: "the reveal stagger setting", export: "          --animation-delay-base: {{ _anim_delay }}ms;\n        }", ours: "          --animation-delay-base: {{ _anim_delay }}ms;\n          --reveal-stagger: {{ settings.reveal_stagger | default: 75 }}ms;\n        }" },
  { file: "snippets/body-end.liquid", why: "the builder's live Theme settings (theme-live) in the editor; no licence check (materia-guard)", export: "{%- comment -%} snippets/theme-live only answered the storelib builder's settings events, which\n   Shopify's theme editor never sends (it redraws the page itself): not printed. {%- endcomment -%}\n{%- comment -%} The Materia activation check (theme licence, keyed on the store's .myshopify.com domain). {%- endcomment -%}\n{%- unless request.visual_preview_mode -%}{% render 'materia-guard' %}{%- endunless -%}", ours: "{%- comment -%} Live preview of Theme settings: it only answers the builder's storelib:settings-change, which a visitor's page never gets. {%- endcomment -%}\n{%- if request.design_mode -%}{% render 'theme-live' %}{%- endif -%}\n{%- comment -%} The export's activation check (a licence server keyed on the store's domain on the other platform) has no meaning on Storelib: its snippet and script are not part of this theme. {%- endcomment -%}" },
  { file: "snippets/preview-media.liquid", why: "no platform name in prose", export: "  Shopify's still previews only (Add section, Add block): videos and embedded players are not", ours: "  The platform's still previews only (Add section, Add block): videos and embedded players are not" },
]

/** Lines the owner added since round 72 that are here reworded, not as they wrote them. */
const REWORDED: { file: string; line: string; why: string }[] = [
  /* Changed on purpose (round 31): one h1 per page; under another section this heading is an h2. */
  { file: "snippets/hero-image-one-block.liquid", line: "{%- when 'heading' -%}<{%- if request.page_type == 'index' -%}h2{%- else -%}h1{%- endif %} class=\"hi1__heading hi1__type\" style=\"font-family:var(--hi1-font,var(--hi1-heading-font,var(--heading-font)))!important;font-size:var(--hi1-size,var(--h1-size,48px))!important;font-weight:var(--hi1-weight,var(--heading-weight,600))!important;letter-spacing:var(--hi1-letter,var(--heading-letter-spacing,normal))!important;text-transform:var(--hi1-case,var(--heading-text-transform,none))!important;line-height:var(--hi1-line,var(--heading-line-height,1.2))!important;color:var(--hi1-ink,var(--color-heading));\">{{ b.text }}</{%- if request.page_type == 'index' -%}h2{%- else -%}h1{%- endif -%}>", why: "one h1 per page: under another section the hero heading is an h2 (round 31)" },
  { file: "assets/global.js", line: "/* Product cards: a variant with a minimum order quantity (Shopify quantity rules, B2B) is added at that minimum.", why: "no platform name in prose (the platform's quantity rules)" },
  { file: "assets/header-sticky.css", line: "transform: translate3d(0, calc(-100% - 8px), 0) !important;", why: "the hidden bar also clears the builder's top offset (--storelib-header-top)" },
  /* Changed on purpose (round 82): the marketing heading reads the type the block prints (--mk-*0) before marketing-sections.js runs, so it is drawn at its own size and colour from the first paint (tests/first-paint-r82.test.ts). */
  { file: "snippets/marketing-block.liquid", line: "{% when 'heading' %}{% if kind == 'pro' %}<{%- if request.page_type == 'index' -%}h2{%- else -%}h1{%- endif %} class=\"mk-type mk-heading\" data-mk-text=\"title_text\" data-mk-rich style=\"font-family:var(--mk-font,var(--heading-font))!important;font-size:var(--mk-size,var(--h1-size,48px))!important;font-weight:var(--mk-weight,var(--heading-weight,600))!important;line-height:var(--mk-line,var(--heading-line-height,1.2))!important;letter-spacing:var(--mk-letter,var(--heading-letter-spacing,normal))!important;text-transform:var(--mk-case,var(--heading-text-transform,none))!important;\">{{ b.title_text }}</{%- if request.page_type == 'index' -%}h2{%- else -%}h1{%- endif -%}>{% else %}<{% if kind == 'strip' %}p{% else %}h2{% endif %} class=\"mk-type mk-heading\" data-mk-text=\"text\" data-mk-rich style=\"font-family:var(--mk-font,var(--heading-font))!important;font-size:var(--mk-size,{% if kind == \"strip\" %}var(--body-font-size,16px){% else %}var(--h2-size,32px){% endif %})!important;font-weight:var(--mk-weight,var(--heading-weight,600))!important;line-height:var(--mk-line,var(--heading-line-height,1.2))!important;letter-spacing:var(--mk-letter,var(--heading-letter-spacing,normal))!important;text-transform:var(--mk-case,var(--heading-text-transform,none))!important;\">{{ b.text }}</{% if kind == 'strip' %}p{% else %}h2{% endif %}>{% endif %}", why: "the block's own type printed as --mk-*0 fallbacks from the first paint (round 82)" },
]

/** This lane's files the owner changed since round 72 (sections, blocks, templates and their own assets are the other lane's). */
const LANE = /^(layout|snippets|config|locales)\/|^assets\/(global\.js|utils\.js|materia-[\w-]+\.(css|js)|pib-addon\.js|cart-[\w-]+\.js|header-[\w-]+\.(css|js)|search-bar\.css|rtl\.css|print\.css|phone-field\.css|qv-plan\.css|product-view-link\.css|menu-mega-extra\.css|whatsapp-chat\.js|social-commerce\.js|offscreen-animation-pause\.js|section-reveal\.js|block-pv\.js|product-offers\.(css|js)|product-counters\.js)$/

/** New snippets of the export that sections of the other lane render (guarantees, ribbons, scrolling icon bar). */
const SECTION_SNIPPETS = ["gu-icon", "mq-icon", "ribbons-3d"]
/** New shared files of the export, here as the owner wrote them. */
const NEW_FILES = ["assets/cart-terms.js", "assets/menu-mega-extra.css", "assets/phone-field.css", "assets/print.css", "assets/product-view-link.css", "assets/qv-plan.css", ...SECTION_SNIPPETS.map((s) => `snippets/${s}.liquid`)]
/** Icon snippets the export removed (nothing renders them). */
const REMOVED = ["icon-facebook", "icon-pinterest", "icon-tiktok", "icon-twitter", "icon-vimeo"]

const IDENTIFIERS = /shopify:\/\/[^\s"'<]*|#?shopify-section[\w-]*|shopify-(?:design-mode|payment-button[\w-]*|model-viewer[\w-]*|challenge[\w-]*|product-reviews[\w-]*)|data-shopify[\w-]*|shopify:(?:section|block):\w+|shopify_attributes|(?:window\.)?Shopify(?=[.?)]|\s*(?:&&|\|\||=|;))|[A-Za-z]+Shopify\b|\w*_shopify\w*|shopify_\w+|\bshopify\/[\w./-]+/g

;(async () => {
  const layoutFiles = ["layout/theme.liquid", ...LAYOUT_SNIPPETS.map((s) => `snippets/${s}.liquid`), "snippets/preview-media.liquid"]

  console.log("\n1. The new snippets are in the theme and rendered\n")
  {
    const layout = ours("layout/theme.liquid")
    for (const s of LAYOUT_SNIPPETS) check(`snippets/${s}.liquid is here and the layout renders it`, existsSync(join(M, `snippets/${s}.liquid`)) && new RegExp(`\\{%-?\\s*render '${s}'`).test(layout))
    check("snippets/preview-media.liquid is here and the layout renders it in a still preview", existsSync(join(M, "snippets/preview-media.liquid")) && /\{%- if request\.visual_preview_mode -%\}\{% render 'preview-media' %\}\{%- endif -%\}/.test(layout))
    for (const s of SECTION_SNIPPETS) check(`snippets/${s}.liquid is here (for the export's new sections)`, existsSync(join(M, `snippets/${s}.liquid`)))
    check("the layout is short now: the head and the body are its snippets", layout.split("\n").length < 140)
    check("the layout's snippets draw no section (the import reads the sections a layout draws from the layout itself)", LAYOUT_SNIPPETS.every((s) => !/\{%-?\s*sections? '/.test(ours(`snippets/${s}.liquid`))))
    check("the layout still draws the header, footer and overlay groups, the live cart drawer and the custom colours", ["sections 'header-group'", "sections 'footer-group'", "sections 'overlay-group'", "section 'cart-drawer-live'", "section 'custom-colors'"].every((t) => layout.includes(t)))
    check("the removed icon snippets are gone", REMOVED.every((s) => !existsSync(join(M, `snippets/${s}.liquid`))))
  }

  console.log("\n2. The layout and its snippets: the export's files plus Storelib's adaptations, nothing else\n")
  if (!haveExport) console.log("  (the export is not on this machine: skipped)")
  else {
    for (const file of layoutFiles) {
      if (r83.files[file]) { check(`${file}: pinned by round 83's export instead`, existsSync(join(M, file))); continue }
      let text = theirs(file)
      const mine = ADAPTATIONS.filter((a) => a.file === file)
      const missing = mine.filter((a) => text.split(a.export).length !== 2)
      for (const a of mine) if (!missing.includes(a)) text = text.replace(a.export, () => a.ours)
      check(`${file}: the export${mine.length ? ` plus ${mine.length} adaptation${mine.length > 1 ? "s" : ""}` : " as it is"}`, !missing.length && text === ours(file), missing.length ? missing.map((a) => a.why) : firstDifference(text, ours(file)))
    }
  }
  check("every adaptation says why it is there", ADAPTATIONS.every((a) => a.why.length > 10))

  console.log("\n3. The owner's other changes since round 72 are all here\n")
  if (!haveExport) console.log("  (the export is not on this machine: skipped)")
  else {
    const changed = changedFiles().filter((f) => LANE.test(f) && !layoutFiles.includes(f))
    check("this lane's changed files are found", changed.length > 60, changed.length)
    for (const f of changed) {
      if (f === "snippets/materia-guard.liquid") { check("snippets/materia-guard.liquid (the licence check) is left out", !existsSync(join(M, f))); continue }
      if (!existsSync(join(BEFORE, f))) {
        check(`${f}: new, here as exported`, existsSync(join(M, f)) && (ours(f) === theirs(f) || ours(f) === newer(f)))
        continue
      }
      if (f === "config/settings_data.json") {
        const data = (p: string) => JSON.parse(p.slice(p.indexOf("{"))) as { current: Record<string, unknown> }
        const a = data(readFileSync(join(BEFORE, f), "utf8")).current, b = data(theirs(f)).current, c = data(ours(f)).current
        const moved = Object.keys(b).filter((k) => k !== "sections" && JSON.stringify(a[k]) !== JSON.stringify(b[k]))
        check(`${f}: each setting the owner changed has their value (${moved.join(", ")})`, moved.every((k) => JSON.stringify(c[k]) === JSON.stringify(b[k])))
        continue
      }
      const before = new Set(readFileSync(join(BEFORE, f), "utf8").split("\n").map((l) => l.trim()))
      const here = new Set(ours(f).split("\n").map((l) => l.trim()))
      const lacking = theirs(f).split("\n").map((l) => l.trim()).filter((l) => l && !before.has(l) && !here.has(l) && !REWORDED.some((r) => r.file === f && r.line === l) && keptByNewer(f, l))
      check(`${f}: every line the owner added is here`, lacking.length === 0, lacking.slice(0, 3))
    }
    for (const r of REWORDED) check(`reworded on purpose, ${r.file}: ${r.why}`, theirs(r.file).includes(r.line) && !ours(r.file).includes(r.line))
    /* Locales: the owner's new words, and Storelib's password page link and removed platform word as they were. */
    const en = JSON.parse(ours("locales/en.default.json").replace(/^\s*\/\*[\s\S]*?\*\//, "")) as { general: { cart: { subtitle: string }; password_page: { admin_link_html: string } }; accessibility: Record<string, string>; products: { product: Record<string, string> } }
    check("locales: the owner's new words (purchase options, one-time purchase, the empty cart line) are here", en.products.product.purchase_options === "Purchase options" && en.products.product.one_time_purchase === "One-time purchase" && en.general.cart.subtitle === "Your cart is currently empty!")
    check("locales: the password page still links to Storelib's sign in, and no accessibility word names the platform", /storelib\.com/.test(en.general.password_page.admin_link_html) && !("shopify" in en.accessibility))
  }

  console.log("\n4. Storelib's patches, where they now live\n")
  {
    const layout = materiaLayout()
    const guards = ours("snippets/head-guards.liquid")
    check("head-guards: one live copy per stylesheet leaves the builder's data-sl copies alone (round 74)", guards.includes("l.rel==='stylesheet'&&!l.hasAttribute('data-sl')"))
    check("head-guards: one live copy per stylesheet switches a loaded copy's sheet off, never a link (round 75)", guards.includes(SHEET_COPIES_SCRIPT) && !/l\.disabled=true/.test(guards))
    check("head-guards: content-visibility counts sections (~), never <main>'s children (round 74)", /main > \.shopify-section ~ \.shopify-section ~ \.shopify-section:not\(\.has-overlay\)/.test(guards) && !/nth-child\(n\+2\)/.test(layout))
    check("head-guards: the page background on <html>, before any stylesheet", layout.indexOf("data-page-background") > 0 && layout.indexOf("data-page-background") < layout.indexOf("stylesheet_tag"))
    check("head-guards: a picture that fails to load is shown too", guards.includes("document.addEventListener('error',function(e){show(e.target,false)},true);"))
    const sheets = ours("snippets/head-stylesheets.liquid")
    check("head-stylesheets: base-static.css without scroll animation, base.css otherwise", /assign base_css_file = 'base-static\.css'/.test(sheets) && /\{\{ base_css_file \| asset_url \| stylesheet_tag \}\}/.test(sheets) && !/settings\.scroll_animation == 'none' or enable_rtl/.test(ours("layout/theme.liquid")))
    check("theme-styles-variables: the builder's global settings styles inside the variables' style block", /\}\{% render 'global-settings-styles' %\}\n\s*\{% endstyle %\}/.test(ours("snippets/theme-styles-variables.liquid")))
    check("head-late-styles: the header's two sheets preloaded", ["header-section.css", "header-layout.css"].every((f) => ours("snippets/head-late-styles.liquid").includes(`<link rel="preload" as="style" href="{{ '${f}' | asset_url }}">`)))
    const scripts = ours("snippets/head-scripts.liquid")
    check("head-scripts: the editor's section runtimes load when idle, announced again with storelib:section-load", scripts.includes("Editor speed: the sections already on the page") && scripts.includes("new CustomEvent('storelib:section-load'") && !scripts.includes("document.write(tags)"))
    check("head-scripts: custom CSS once, after materia-settings, its closing tags escaped", scripts.indexOf("render 'materia-settings'") < scripts.indexOf("<style data-custom-css>") && scripts.includes("settings.custom_css | replace: '</', '<\\/'"))
    check("head-scripts: the scrollbar room check (sl-sb-room)", scripts.includes("classList.add('sl-sb-room')"))
    const end = ours("snippets/body-end.liquid")
    check("body-end: the builder's live Theme settings in the editor, and no licence check", /\{%- if request\.design_mode -%\}\{% render 'theme-live' %\}\{%- endif -%\}/.test(end) && !/materia-guard/.test(layout) && !existsSync(join(M, "snippets/materia-guard.liquid")) && !existsSync(join(M, "assets/materia-guard.js")))
    check("body-end: the reveal stagger setting", end.includes("--reveal-stagger: {{ settings.reveal_stagger | default: 75 }}ms;"))
    const top = ours("layout/theme.liquid")
    check("layout: the editor's motion switch and either wishlist switch on <html>", top.includes("{% if request.design_mode and settings.animations_in_editor == false %} mt-motion-off{% endif %}") && top.includes("{% if settings.wishlist_provider == 'none' or settings.wishlist_mode == 'off' %} data-wishlist=\"off\"{% endif %}"))
    check("layout: data-zoom-image, the section gap marks and the page loader", top.includes('data-zoom-image="{% if settings.zoom_image') && top.includes("s.setAttribute('data-no-gap','')") && top.includes("{%- render 'page-loader' -%}"))
    check("pib-addon.js: the add-on's variant and product ids as written, no Number() (round 73)", /var __variant = __variantRaw \|\| null;/.test(ours("assets/pib-addon.js")) && !/Number\(__variantRaw\)/.test(ours("assets/pib-addon.js")))
    check("materia-blocks.js: uuid variant ids sent as written (round 73)", ours("assets/materia-blocks.js").includes("const toId = v => (/^\\d+$/.test(String(v)) ? Number(v) : String(v));") && !/id: Number\(/.test(ours("assets/materia-blocks.js")))
    check("header-sticky.css: the hidden bar clears the builder's top offset", ours("assets/header-sticky.css").includes("translate3d(0, calc(-100% - var(--storelib-header-top, 0px) - 8px), 0) !important"))
    const counters = ours("assets/product-counters.js")
    check("product-counters.js: sold windows and a zero kept hidden (Storelib), the page's own count read first (owner)", counters.includes("root.dataset.soldWindow") && counters.includes("row.hidden=count<1") && counters.includes("template[data-product-counter-source="))
    check("materia-settings: the overlay scroll rule stays out (the builder places overlay sections itself), the owner's bare buttons are in", !/display: contents !important/.test(ours("snippets/materia-settings.liquid")) && ours("snippets/materia-settings.liquid").includes("MT-BARE-BUTTONS"))
    check("logo: the owner's link name from what it shows (no aria-label of the alt text alone)", !ours("snippets/logo.liquid").includes('aria-label="{{ logo_alt_text | escape }}"') && ours("snippets/logo.liquid").includes("WCAG 2.5.3"))
    const prose: string[] = []
    for (const f of [...layoutFiles, ...NEW_FILES, "assets/global.js", "assets/product-offers.js", "assets/cart-components.js", "snippets/product-item.liquid", "layout/password.liquid"]) {
      const hit = ours(f).replace(IDENTIFIERS, "").match(/.{0,30}\bShopify\b.{0,30}/)
      if (hit) prose.push(`${f}: ${hit[0]}`)
    }
    check("no word Shopify in the prose of these files", prose.length === 0, prose)
    /* The variables moved into a snippet: a setting only the layout's CSS reads is still known as one (theme-css.ts, the layout's own parts). */
    const files: Record<string, string> = { "layout/theme.liquid": ours("layout/theme.liquid") }
    for (const s of [...LAYOUT_SNIPPETS, "global-settings-styles", "font-variables", "materia-settings"]) files[`snippets/${s}.liquid`] = ours(`snippets/${s}.liquid`)
    const uses = settingUses(files, "layout/theme.liquid", (s) => s)
    const inCss = (id: string) => (uses.by.get(id) ?? []).length > 0 && (uses.by.get(id) ?? []).every((u) => u.css)
    check("a setting of the variables' style block counts as the layout's CSS, as it did inside theme.liquid", inCss("page_width"), ["page_width"].map((id) => [id, uses.by.get(id)]))
  }

  console.log("\n5. Drawn by the engine with the new layout\n")
  {
    const imp = await importTemplate("materia/clothing")
    const built = auditSite(imp, "clothing", false)
    const product = (built.site.products[0] as { settings: { slug: string } }).settings.slug
    for (const [name, path] of [["home", "/"], ["a product", `/products/${product}`], ["a collection", "/collections/all"], ["the cart", "/cart"]] as const) {
      for (const design of [false, true]) {
        built.site.designMode = design
        const out = await answer(built.site, { method: "GET", path, query: new URLSearchParams(), body: null, cart: [] })
        const html = String(out.body)
        const ok = out.status === 200 && !/Liquid error/.test(html) && /<main id="MainContent"/.test(html) && /<\/html>\s*$/.test(html) && html.includes("data-page-background") && /id="shopify-section-[^"]*header/.test(html)
        check(`${design ? "in the canvas" : "live"}: ${name} draws whole, no Liquid error`, ok, { status: out.status, error: html.match(/Liquid error[^<]{0,160}/)?.[0], length: html.length })
      }
    }
    built.site.designMode = false
  }

  console.log(`\n${passed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})()

function firstDifference(a: string, b: string): string | undefined {
  if (a === b) return undefined
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return `at ${i}: export+adaptations "${a.slice(Math.max(0, i - 40), i + 80)}" / ours "${b.slice(Math.max(0, i - 40), i + 80)}"`
}

/** Files that differ between the two exports, by path (added and changed). */
function changedFiles(): string[] {
  const out: string[] = []
  const walk = (rel: string) => {
    for (const d of readdirSync(join(EXPORT, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${d.name}` : d.name
      if (d.isDirectory()) walk(p)
      else if (!existsSync(join(BEFORE, p)) || readFileSync(join(BEFORE, p), "utf8") !== readFileSync(join(EXPORT, p), "utf8")) out.push(p)
    }
  }
  walk("")
  return out
}
