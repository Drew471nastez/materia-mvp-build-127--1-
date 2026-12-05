/**
 * ===========================================================================
 *  WHAT A SHOPIFY THEME'S SCRIPTS EXPECT TO FIND, FROM STORELIB
 * ===========================================================================
 * A theme's own JavaScript runs on the website as it was written. It reaches
 * for three things Shopify's servers would have put on the page, and each is
 * supplied here, by Storelib, with nothing loaded from Shopify:
 *
 *   window.Shopify       the shop, its currency and locale, the routes, and
 *                        `designMode`, false on the website and in the
 *                        builder's canvas, where the theme plays its own
 *                        motion as on the website (theme.ts, themeDesignMode);
 *                        true only in a section's still preview. Written by
 *                        `{{ content_for_header }}`, where Shopify writes it.
 *                        Storelib's own scripts below go by EDITING (the page
 *                        is drawn for the builder), never by designMode.
 *
 *   @shopify/events      the storefront events module a theme imports by that
 *                        name (Horizon: ProductSelectEvent, CartLinesUpdateEvent
 *                        and the rest). The same classes, as a module the page
 *                        carries inline, so an event a theme dispatches is the
 *                        event its listeners wait for.
 *
 *   cdn.shopify.com      any other script or stylesheet on Shopify's CDN
 *                        (3D model viewers, payment buttons) is taken out of
 *                        the page and named in the theme's diagnostics, never
 *                        dropped without a word.
 */
import { CUSTOMER_PRIVACY } from "./customer-privacy"
import { SITE_PREFETCH_RULES } from "@/lib/website-builder/prefetch-rules"

/** The storefront events module. Plain ES2020; it runs in the visitor's browser. */
export const STANDARD_EVENTS_MODULE = `
const StandardEvents = Object.freeze({
  pageView: "shopify:page:view",
  productView: "shopify:product:view",
  productSelect: "shopify:product:select",
  cartView: "shopify:cart:view",
  cartError: "shopify:cart:error",
  cartLinesUpdate: "shopify:cart:lines-update",
  cartNoteUpdate: "shopify:cart:note-update",
  cartDiscountUpdate: "shopify:cart:discount-update",
  searchUpdate: "shopify:search:update",
  collectionView: "shopify:collection:view",
  collectionUpdate: "shopify:collection:update",
});
function createGid(type, id) {
  const s = String(id);
  return s.startsWith("gid://") ? s : "gid://shopify/" + type + "/" + s;
}
function money(cents, code) { return { amount: ((Number(cents) || 0) / 100).toFixed(2), currencyCode: code || "USD" }; }
function fromAjaxCart(cart) {
  const c = cart || {};
  const code = c.currency || "USD";
  return {
    id: createGid("Cart", c.token || "storelib"),
    totalQuantity: Number(c.item_count) || 0,
    cost: { totalAmount: money(c.total_price, code) },
    lines: (c.items || []).map((l) => ({ id: createGid("CartLine", l.key), quantity: Number(l.quantity) || 0, cost: { totalAmount: money(l.final_line_price, code) } })),
    discountCodes: [],
  };
}
function parseProductFilters(searchParams) {
  const p = searchParams || new URLSearchParams(location.search);
  const out = [];
  for (const [k, v] of p.entries()) {
    if (!k.startsWith("filter.")) continue;
    if (k === "filter.v.availability") out.push({ available: v === "1" });
    else if (k === "filter.v.price.gte") out.push({ price: { min: Number(v) } });
    else if (k === "filter.v.price.lte") out.push({ price: { max: Number(v) } });
    else if (k === "filter.p.product_type") out.push({ productType: v });
    else if (k === "filter.p.vendor") out.push({ productVendor: v });
    else if (k === "filter.p.tag") out.push({ tag: v });
    else if (k.startsWith("filter.v.option.")) out.push({ variantOption: { name: k.slice(16), value: v } });
  }
  return out.length ? out : undefined;
}
function sortKey(searchParams, search) {
  const v = (searchParams || new URLSearchParams(location.search)).get("sort_by") || "";
  if (v.startsWith("price")) return "PRICE";
  if (search) return "RELEVANCE";
  if (v.startsWith("title")) return "TITLE";
  if (v.startsWith("created")) return "CREATED";
  if (v === "best-selling") return "BEST_SELLING";
  return v ? "MANUAL" : "COLLECTION_DEFAULT";
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  promise.catch(() => {});
  return { promise, resolve, reject };
}
class ShopifyStandardEvent extends Event {
  constructor(type, payload, options) {
    super(type, Object.assign({ bubbles: true, composed: true }, options || {}));
    const p = payload || {};
    for (const k of Object.keys(p)) {
      try { Object.defineProperty(this, k, { value: p[k], enumerable: true, configurable: true, writable: true }); } catch (e) {}
    }
    if (!("promise" in p)) {
      try { Object.defineProperty(this, "promise", { value: Promise.resolve({ detail: p.detail }), enumerable: true, configurable: true }); } catch (e) {}
    }
  }
}
ShopifyStandardEvent.createGid = createGid;
const make = (name, extra) => {
  const C = class extends ShopifyStandardEvent { constructor(payload) { super(StandardEvents[name], payload); } };
  C.eventName = StandardEvents[name];
  C.createPromise = deferred;
  Object.assign(C, extra || {});
  return C;
};
export const PageViewEvent = make("pageView");
export const ProductViewEvent = make("productView");
export const ProductSelectEvent = make("productSelect");
export const CartViewEvent = make("cartView", { createCartFromAjaxResponse: fromAjaxCart });
export const CartErrorEvent = make("cartError");
export const CartLinesUpdateEvent = make("cartLinesUpdate", { createCartFromAjaxResponse: fromAjaxCart });
export const CartNoteUpdateEvent = make("cartNoteUpdate", { createCartFromAjaxResponse: fromAjaxCart });
export const CartDiscountUpdateEvent = make("cartDiscountUpdate", { createCartFromAjaxResponse: fromAjaxCart });
export const SearchUpdateEvent = make("searchUpdate", { parseProductFilters, getSortKey: (p) => sortKey(p, true) });
export const CollectionViewEvent = make("collectionView");
export const CollectionUpdateEvent = make("collectionUpdate", { parseProductFilters, getSortKey: (p) => sortKey(p, false) });
const VIEW_EVENTS = { "product-component": ProductViewEvent, "collection-component": CollectionViewEvent };
export function createViewEventElement(Base, options) {
  const B = Base || HTMLElement;
  const opts = options || {};
  return class extends B {
    connectedCallback() {
      if (super.connectedCallback) super.connectedCallback();
      const trigger = this.getAttribute("view-event-trigger") || opts.defaultTrigger || "connect";
      if (trigger === "connect") this.dispatchViewEvent();
      else if (trigger === "intersect" && "IntersectionObserver" in window) {
        const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { io.disconnect(); this.dispatchViewEvent(); } });
        io.observe(this);
      }
    }
    dispatchViewEvent() {
      let payload = null;
      const raw = this.getAttribute("view-event-payload") || this.querySelector("script[data-view-event-payload]")?.textContent;
      try { payload = raw ? JSON.parse(raw) : null; } catch (e) { payload = null; }
      if (!payload) return;
      const Kind = payload.cart ? CartViewEvent : payload.collection ? CollectionViewEvent : payload.product ? ProductViewEvent : VIEW_EVENTS[this.localName];
      if (Kind) this.dispatchEvent(new Kind(payload));
    }
  };
}
export const ViewEventElement = createViewEventElement(HTMLElement);
export { StandardEvents, ShopifyStandardEvent };
`.trim()

/** The module as an address a page can import from without a server: an import map entry, a `<script type="module" src>`. */
export function standardEventsUrl(): string {
  return `data:text/javascript;charset=utf-8,${encodeURIComponent(STANDARD_EVENTS_MODULE)}`
}

/**
 * `@shopify/partial-rendering`, which Shopify's newest themes (Skeleton)
 * import by that name: `partials.refresh(name)` draws the page again and
 * swaps in the region `{% partial name %}` marked (data-shopify-partial).
 */
export const PARTIAL_RENDERING_MODULE = `
async function refresh(name) {
  const res = await fetch(location.href, { headers: { Accept: "text/html" }, credentials: "same-origin" });
  if (!res.ok) throw new Error("The page could not be drawn again");
  const doc = new DOMParser().parseFromString(await res.text(), "text/html");
  const sel = '[data-shopify-partial="' + CSS.escape(String(name)) + '"]';
  const fresh = doc.querySelector(sel);
  const here = document.querySelector(sel);
  if (fresh && here) here.replaceWith(document.importNode(fresh, true));
}
export const partials = { refresh };
export default partials;
`.trim()

/** The modules a Shopify page can import by name, as Shopify's own import map gives them. */
export function shopifyModules(): Record<string, string> {
  return {
    "@shopify/events": standardEventsUrl(),
    "@shopify/partial-rendering": `data:text/javascript;charset=utf-8,${encodeURIComponent(PARTIAL_RENDERING_MODULE)}`,
  }
}

/**
 * THE MODULES SHOPIFY'S IMPORT MAP GIVES, IN THE PAGE'S FIRST IMPORT MAP. A
 * theme script may import `@shopify/partial-rendering` by name, which only
 * an import map can answer. A browser reads one import map (a second is
 * ignored by many, and a theme like Horizon has its own), so ours are added
 * to the theme's when it has one, never over a name the theme maps itself,
 * and given their own map at the top of the head when it has none.
 */
export function withShopifyModules(html: string): string {
  /* Every one, always: the import is usually in one of the theme's own script files, not in the page. */
  const want = shopifyModules()
  let merged = false
  const out = html.replace(/<script\b[^>]*type=["']?importmap["']?[^>]*>([\s\S]*?)<\/script>/i, (tag, body: string) => {
    try {
      const map = JSON.parse(body) as { imports?: Record<string, string> }
      map.imports = { ...want, ...(map.imports ?? {}) }
      merged = true
      return tag.replace(body, JSON.stringify(map).replace(/</g, "\\u003c"))
    } catch {
      return tag
    }
  })
  if (merged) return out
  const tag = `<script type="importmap">${JSON.stringify({ imports: want }).replace(/</g, "\\u003c")}</script>`
  return /<head\b[^>]*>/i.test(out) ? out.replace(/<head\b[^>]*>/i, (m) => `${m}${tag}`) : `${tag}${out}`
}

export interface BootstrapInput {
  shopName: string
  host?: string
  currency: string
  locale?: string
  country?: string
  themeName?: string
  /** `Shopify.designMode`: what the theme's scripts are told (theme.ts, themeDesignMode). */
  designMode: boolean
  /** The page is drawn for the builder: Storelib's own Buy it now, wishlist, forms, prefetch, Back and the page fade stay off. Absent, designMode. */
  inBuilder?: boolean
  /** The creator's id, which keys the website's own wishlist (lib/site-accounts/wishlist-list.ts). */
  storeId?: string
  /** A customer is signed in to this website (the page's `customer`): where the account button goes. */
  signedIn?: boolean
  /** How many items the cart held when the page was drawn: a page brought back by Back checks it is still true (BACK_FORWARD). */
  cartCount?: number
  /** The page's own address, host first (pageUrlOf): Shopify writes it as "pageurl" and a theme reads its query from there. */
  pageUrl?: string
}

/*
  THE PAGE'S ADDRESS, WHERE SHOPIFY WRITES IT (round 75). A Shopify theme
  that reads its own query in Liquid has no request.query: it captures
  content_for_header and takes what follows "pageurl":" (Materia's
  main-collection-product reads view=list there, its search popup
  type=popup). Storelib wrote no address, so the list view was never drawn:
  the button asked for ?view=list, the address said so, and the grid came
  back. Written as Shopify writes it, host first, a slash as \/ and an
  ampersand as \u0026 (the theme turns them back), and never with a quote
  in it (the theme cuts at the first one). The section rendering keys are
  left out: it is the page's address, not the request's.
*/
export function pageUrlOf(host: string | undefined, path: string, query: Record<string, string> | undefined): string | undefined {
  if (!host) return undefined
  const q = new URLSearchParams(Object.entries(query ?? {}).filter(([k]) => k !== "section_id" && k !== "sections" && k !== "sections_url")).toString()
  return `${host}${path}${q ? `?${q}` : ""}`.replace(/["\\<>\s]/g, (c) => encodeURIComponent(c))
}

/** The address as Shopify's own head script writes it: "pageurl":"host\/path?a=1\u0026b=2". */
const pageUrlJson = (u: string) => `,"pageurl":${JSON.stringify(u).replace(/\//g, "\\/").replace(/&/g, "\\u0026")}`

const js = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c")

/** `{{ content_for_header }}`: window.Shopify, as Shopify's own head script leaves it. */
/*
  BUY IT NOW, WHATEVER THE THEME'S OWN SCRIPT DOES WITH A SUBMIT. A theme
  like Horizon catches every submit of its product form and adds to the cart
  by fetch, so the button would only ever add. Caught first (capture phase),
  the press posts the form's own fields with \`checkout\` to /cart/add, which
  sends that item alone to checkout (site.ts). Not in the builder's canvas.
*/
/* Buy it now follows the form's own Add to cart: off for a sold out or unavailable choice, as Shopify's dynamic checkout button is. */
/* Round 23 (the dynamic checkout audit): Buy it now goes once per press. A second press, a double tap on a phone, while
   the first is on its way to the checkout does nothing; the mark goes after 4s, and when the page comes back from the
   browser's back-forward cache. */
const BUY_NOW = `(function(){var add=function(b){var f=b.form||b.closest("form");return f&&f.querySelector('button[name="add"],button[type="submit"]:not([name="checkout"]):not([data-storelib-buy-now])')};var sync=function(){document.querySelectorAll("[data-storelib-buy-now]").forEach(function(b){var a=add(b);if(!a)return;var off=a.disabled||a.getAttribute("aria-disabled")==="true";if(b.disabled!==off)b.disabled=off})};var queued=0;var later=function(){if(queued)return;queued=1;requestAnimationFrame(function(){queued=0;sync()})};var watch=function(){sync();new MutationObserver(later).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["disabled","aria-disabled"]})};if(document.body)watch();else document.addEventListener("DOMContentLoaded",watch)})();if(!EDITING)document.addEventListener("click",function(e){var b=e.target&&e.target.closest&&e.target.closest("[data-storelib-buy-now]");if(!b)return;if(b.disabled){e.preventDefault();return}if(b.hasAttribute("data-sl-going")){e.preventDefault();e.stopImmediatePropagation();return}b.setAttribute("data-sl-going","");setTimeout(function(){b.removeAttribute("data-sl-going")},4000);var src=b.form||b.closest("form")||document.querySelector('form[action*="/cart/add"]');if(!src)return;e.preventDefault();e.stopImmediatePropagation();var f=document.createElement("form");f.method="post";f.action="/cart/add";f.style.display="none";new FormData(src).forEach(function(v,k){if(typeof v!=="string"||k==="checkout")return;var i=document.createElement("input");i.type="hidden";i.name=k;i.value=v;f.appendChild(i)});var c=document.createElement("input");c.type="hidden";c.name="checkout";c.value="1";f.appendChild(c);document.body.appendChild(f);f.submit()},true);if(!EDITING)addEventListener("pageshow",function(){document.querySelectorAll("[data-sl-going]").forEach(function(x){x.removeAttribute("data-sl-going")})});`

/*
  A PLAN'S ADD GOES TO JOINING IT. A theme adds by fetch (or XHR) and draws
  the answer in its drawer; for a membership or a community's tier the cart
  answers with X-Storelib-Go (site.ts planJoinHref), a path on this site, and
  the page goes there, so Add to cart opens the plan's checkout instead of an
  error. Only a path of this site is followed. Not in the builder's canvas.
*/
export const PLAN_GO = `if(!EDITING){var GO=function(g){if(typeof g==="string"&&/^\\/(?![\\/\\\\])/.test(g))location.assign(g)};var F=window.fetch;if(typeof F==="function")window.fetch=function(){return F.apply(this,arguments).then(function(r){try{GO(r.headers.get("X-Storelib-Go"))}catch(_){}return r})};var XO=window.XMLHttpRequest&&XMLHttpRequest.prototype.open;if(XO)XMLHttpRequest.prototype.open=function(){this.addEventListener("load",function(){try{GO(this.getResponseHeader("X-Storelib-Go"))}catch(_){}});return XO.apply(this,arguments)}}`

/*
  A CHECKOUT LEFT DISABLED AFTER ITS BOX IS TICKED. A theme can draw its
  "I agree to the terms" box with Check out disabled and leave the script
  that enables it out of the page (Posturex: the drawer's box is drawn by one
  setting, the script that listens to it by another, and a section drawn
  again after an add brings its script as markup, which never runs). Once
  every such box near the button is ticked, the theme's own script has had
  its turn and Check out is still disabled, it is enabled here. Nothing is
  ever disabled here: a theme that keeps its own rule keeps it. In the
  builder's canvas too, where Check out then says it opens on the live site.
*/
const TERMS = `document.addEventListener("change",function(e){var box=e.target;if(!box||box.type!=="checkbox"||!box.closest)return;var terms=box.required||/terms|agree|condition|policy/i.test((box.name||"")+" "+(box.id||"")+" "+(box.className||""));if(!terms)return;setTimeout(function(){var CO='button[name="checkout"],input[name="checkout"],a[href*="/checkout"],[data-requires-terms]';var at=box.parentElement,n=0;while(at&&at!==document.body&&!at.querySelector(CO)&&n<12){at=at.parentElement;n++}if(!at||at===document.body||!at.querySelector(CO))return;var boxes=at.querySelectorAll('input[type="checkbox"]');for(var i=0;i<boxes.length;i++){var b=boxes[i];if((b.required||/terms|agree|condition|policy/i.test((b.name||"")+" "+(b.id||"")+" "+(b.className||"")))&&!b.checked)return}at.querySelectorAll(CO).forEach(function(c){if(c.disabled)c.disabled=false;if(c.getAttribute("aria-disabled")==="true")c.removeAttribute("aria-disabled");if(c.getAttribute("tabindex")==="-1"&&c.tagName==="A")c.removeAttribute("tabindex")})},0)},true);`

/*
  A THEME'S HEARTS ARE THE WEBSITE'S WISHLIST. A Shopify theme keeps the
  products a visitor hearts in this browser's local storage, under a key of
  its own with "wish" in it (Posturex: materia__wishlist-items, a list of
  product ids), and its wishlist link opens Storelib's own Wishlist page
  (site.ts accountShell), which reads the website's list: local storage
  under the creator's id and the sl_wishlist cookie for a guest, the
  account's for a signed in visitor (lib/site-accounts/wishlist-list.ts,
  components/website-builder/site-wishlist.tsx). So each change the theme
  writes is copied into the website's list, and a change made on the
  Wishlist page is copied back into the theme's key on the next page, so
  its hearts and its count agree. A theme that keeps handles has them read
  as ids from /products/<handle>.js.

  A SIGNED IN VISITOR'S HEARTS ARE THEIR ACCOUNT'S (round 28). Before, the
  account's list reached this browser only when the visitor opened the
  Wishlist page, and the first page after signing in copied that missing
  list (empty) over the theme's, so the hearts and the count went to 0. Now
  a signed in page whose theme keeps a wishlist asks
  /api/site-account/wishlist once (then at most every five minutes): the guest list this browser kept is merged into the
  account, as the Wishlist page does, and the account's list is written into
  the theme's key, with a storage event so the theme's hearts and count
  follow. Until it answers the theme's list is left as it is.

  A THEME'S OWN WISHLIST PAGE that draws every product hidden and shows the
  saved ones ([data-wishlist-local], each card with data-wishlist-id and
  data-product-handle) is shown from both lists, by id or by handle: the
  theme's hearts keep handles while its page compared ids, so it showed
  nothing (andrewrullz.storelib.com/wishlist with two saved). Its "no
  products" line follows.
*/
const WISHLIST = `if(!EDITING&&SID)(function(){var ls;try{ls=window.localStorage;ls.getItem("x")}catch(e){return}
var U=/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,P=Storage.prototype,rg=P.getItem,rs=P.setItem,rr=P.removeItem;
var G="storelib:wishlist:"+SID,A="storelib:wishlist-account:"+SID,SN="storelib:wishlist-theme:"+SID,HK="storelib:wishlist-handles";
var get=function(k){try{return rg.call(ls,k)}catch(e){return null}},put=function(k,v){try{if(v==null)rr.call(ls,k);else rs.call(ls,k,v)}catch(e){}};
var json=function(v){try{return JSON.parse(v)}catch(e){return null}};
var ids=function(v){var a=Array.isArray(v)?v:[],o=[];a.forEach(function(x){x=String(x).toLowerCase();if(U.test(x)&&o.indexOf(x)<0)o.push(x)});return o};
var same=function(a,b){return a.length===b.length&&a.every(function(x){return b.indexOf(x)>=0})};
var handles=json(get(HK))||{};
var entries=function(raw){var v=json(raw);if(v&&typeof v==="object"&&!Array.isArray(v))v=v.items||v.products||v.list||v.ids||null;if(!Array.isArray(v))return null;return v.map(function(x){if(x&&typeof x==="object")x=x.id||x.product_id||x.productId||x.handle||"";x=String(x);var m=x.match(U);return m?{id:m[0].toLowerCase()}:/^[a-z0-9][a-z0-9-]{0,200}$/i.test(x)?{handle:x.toLowerCase()}:null}).filter(Boolean)};
var plain=function(raw){var v=json(raw);return Array.isArray(v)&&v.every(function(x){return typeof x==="string"&&U.test(x)})};
var signed=function(){return /(?:^|;\\s*)sl_signed_in=1/.test(document.cookie)};
var mine=function(){return ids(json(get(signed()?A:G)))};
var cookie=function(list){try{document.cookie="sl_wishlist="+list.join(".")+"; Path=/; "+(list.length?"Max-Age=31536000":"Max-Age=0")+"; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"")}catch(e){}};
var save=function(list,before){if(signed()){put(A,JSON.stringify(list));list.forEach(function(id){if(before.indexOf(id)<0)call("add",id)});before.forEach(function(id){if(list.indexOf(id)<0)call("remove",id)})}else{put(G,list.length?JSON.stringify(list):null);cookie(list)}put(SN,JSON.stringify(list))};
var call=function(action,id){try{fetch("/api/site-account/wishlist",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({action:action,productId:id})}).catch(function(){})}catch(e){}};
var resolve=function(list,done){var want=list.filter(function(x){return x.handle&&!handles[x.handle]});if(!want.length)return done(list.map(function(x){return x.id||handles[x.handle]}).filter(Boolean));Promise.all(want.map(function(x){return fetch("/products/"+encodeURIComponent(x.handle)+".js",{headers:{Accept:"application/json"}}).then(function(r){return r.ok?r.json():null}).then(function(p){if(p&&U.test(String(p.id)))handles[x.handle]=String(p.id).toLowerCase()}).catch(function(){})})).then(function(){put(HK,JSON.stringify(handles));done(list.map(function(x){return x.id||handles[x.handle]}).filter(Boolean))})};
var themeKey=function(k){return typeof k==="string"&&/wish/i.test(k)&&k.indexOf("storelib:")!==0};
var changed=function(k,raw){var list=raw==null?[]:entries(raw);if(!list)return;resolve(list,function(now){now=ids(now);var snap=json(get(SN));var before=mine();var base=Array.isArray(snap)?ids(snap):before;var next=before.filter(function(id){return !(base.indexOf(id)>=0&&now.indexOf(id)<0)});now.forEach(function(id){if(next.indexOf(id)<0)next.unshift(id)});if(!same(next,before)||!Array.isArray(snap))save(next.slice(0,60),before);else put(SN,JSON.stringify(next))})};
P.setItem=function(k,v){var r=rs.apply(this,arguments);if(this===ls&&themeKey(k))changed(k,String(v));return r};
P.removeItem=function(k){var r=rr.apply(this,arguments);if(this===ls&&themeKey(k))changed(k,null);return r};
try{for(var i=0;i<ls.length;i++){var k=ls.key(i);if(!themeKey(k))continue;var raw=get(k),snap=json(get(SN)),w=mine(),t=ids((entries(raw)||[]).map(function(x){return x.id}));
if(Array.isArray(snap)&&same(t,ids(snap))&&!same(w,ids(snap))&&!(signed()&&get(A)===null)){if(plain(raw)){put(k,JSON.stringify(w));put(SN,JSON.stringify(w));if(!signed())cookie(w)}}else if(!Array.isArray(snap)||!same(t,ids(snap)))changed(k,raw)}}catch(e){}
var SY="storelib:wishlist-synced:"+SID;
var targets=function(){var o=[];try{for(var i=0;i<ls.length;i++){var k=ls.key(i);if(themeKey(k)&&plain(get(k)||"[]"))o.push(k)}}catch(e){}var M=window.MateriaWishlist,mk=(M&&M.key)||(document.querySelector("button-wishlist,.wishlist-count")?"materia__wishlist-items":"");if(mk&&o.indexOf(mk)<0&&get(mk)===null)o.push(mk);return o};
var push=function(list){var s=JSON.stringify(list);put(SN,s);targets().forEach(function(k){if(get(k)!==null&&same(ids(json(get(k))),list))return;put(k,s);try{window.dispatchEvent(new StorageEvent("storage",{key:k,newValue:s}))}catch(e){}})};
var pull=function(){if(!signed())return;if(get(A)!==null&&Date.now()-(+get(SY)||0)<300000)return;put(SY,String(Date.now()));var g=ids(json(get(G)));
var end=function(){put(SY,null)};try{fetch("/api/site-account/wishlist",g.length?{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({action:"merge",ids:g})}:{credentials:"same-origin",headers:{Accept:"application/json"}}).then(function(r){return r.status===401?{signedIn:false}:r.ok?r.json():null}).then(function(d){if(!d)return end();if(d.signedIn!==true){end();try{document.cookie="sl_signed_in=; Path=/; Max-Age=0; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"")}catch(e){}return}if(d.available===false)return end();var list=ids(d.ids).slice(0,60);if(g.length){put(G,null);cookie([])}put(A,JSON.stringify(list));push(list)}).catch(end)}catch(e){end()}};
var go=function(){if(targets().length)pull()};if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",go);else go();
var reveal=function(){var lists=document.querySelectorAll("[data-wishlist-local]");if(!lists.length)return;var saved=mine().slice();try{for(var i=0;i<ls.length;i++){var k=ls.key(i);if(themeKey(k))(entries(get(k))||[]).forEach(function(x){var v=x.id||x.handle;if(v&&saved.indexOf(v)<0)saved.push(v)})}}catch(e){}Object.keys(handles).forEach(function(h){if(saved.indexOf(handles[h])>=0&&saved.indexOf(h)<0)saved.push(h)});lists.forEach(function(list){var shown=0;Array.prototype.forEach.call(list.children,function(c){var id=String(c.getAttribute("data-wishlist-id")||"").toLowerCase(),h=String(c.getAttribute("data-product-handle")||"").toLowerCase();if(!id&&!h)return;var on=(!!id&&saved.indexOf(id)>=0)||(!!h&&saved.indexOf(h)>=0);if(c.hidden===on)c.hidden=!on;if(on)shown++});var box=list.closest("section,.shopify-section,[class*=wishlist-page]")||list.parentElement;if(box)box.querySelectorAll("[class*=no-product],[data-wishlist-empty]").forEach(function(e){if(shown){e.classList.add("hidden");e.hidden=true}else{e.classList.remove("hidden");e.hidden=false}})})};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",reveal);else reveal();window.addEventListener("pageshow",reveal);document.addEventListener("materia:wishlist-change",function(){setTimeout(reveal,0)})})();`

/*
  THE ACCOUNT BUTTON. Dawn and Horizon draw it as <shopify-account>, a
  component Shopify's own script defines; without that script it is an icon
  that does nothing. Defined here as a plain link around what the theme put
  inside it: the account page when signed in, sign in when not, on this
  website's own host. It keeps the size the theme gave it while undefined,
  and wraps its children once they are parsed (the definition runs in the
  head, before the element's contents exist).
*/
const ACCOUNT_BUTTON = `if(window.customElements&&!customElements.get("shopify-account")){customElements.define("shopify-account",class extends HTMLElement{connectedCallback(){var el=this;el.style.display="flex";el.style.alignItems="center";el.style.justifyContent="center";el.style.minWidth="44px";el.style.minHeight="44px";if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){el.wrap()},{once:true});else el.wrap()}wrap(){if(this.querySelector(":scope>a[data-storelib-account]"))return;var href=S.storelibSignedIn?"/account":"/account/login";var a=document.createElement("a");a.href=href;a.setAttribute("data-storelib-account","");a.setAttribute("aria-label",S.storelibSignedIn?"Account":"Log in");a.style.cssText="display:flex;align-items:center;justify-content:center;gap:6px;min-width:44px;min-height:44px;color:inherit;text-decoration:none";while(this.firstChild)a.appendChild(this.firstChild);if(!a.textContent.trim()&&!a.querySelector("svg,img,div,span")){a.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>'}a.querySelectorAll("[slot]").forEach(function(n){n.removeAttribute("slot")});this.appendChild(a)}})}`

/*
  A NEWSLETTER OR CONTACT FORM, SENT WITHOUT LEAVING THE PAGE. The theme's
  form (posted to /contact, form_type customer or contact) is posted by
  fetch instead; then its section is drawn again with the answer in the
  address (customer_posted=true, or form_error) and the form is swapped for
  the new one, so the visitor sees the theme's own thank you or error in
  place (a theme can only draw those inside the form, where \`form\` is).
  Only the form is swapped: a popup around it stays open. A section that draws neither, or
  a form outside any section, gets one short line under the form. A theme
  that sends the form itself (its handler called preventDefault) is left
  alone. Without script the form posts as written and comes back the same
  way (site.ts formSubmit).
*/
const FORMS = `if(!EDITING)document.addEventListener("submit",function(e){var f=e.target;if(!f||f.tagName!=="FORM"||e.defaultPrevented)return;var act=(f.getAttribute("action")||"").replace(location.origin,"");var ti=f.querySelector('input[name="form_type"]');var type=ti&&ti.value;if(!/^\\/contact(?:[\\/?#]|$)/.test(act)||(type!=="customer"&&type!=="contact"))return;e.preventDefault();if(f.getAttribute("data-storelib-sending"))return;f.setAttribute("data-storelib-sending","1");var btns=[].slice.call(f.querySelectorAll('button,input[type=submit]'));btns.forEach(function(b){b.disabled=true});f.setAttribute("aria-busy","true");var sec=f.closest(".shopify-section");var data=new FormData(f);var kept={};data.forEach(function(v,k){if(typeof v==="string")kept[k]=v});var done=function(){f.removeAttribute("data-storelib-sending");f.removeAttribute("aria-busy");btns.forEach(function(b){b.disabled=false})};var note=function(x,where){var t=where||f;var old=t.parentNode&&t.parentNode.querySelector(":scope>.storelib-form-note");if(old)old.remove();var p=document.createElement("p");p.className="storelib-form-note";p.setAttribute("role",x.ok?"status":"alert");p.style.cssText="margin:12px 0 0;font-size:.95em";p.textContent=x.ok?(type==="customer"?"Thanks for subscribing.":"Thanks for writing. We'll get back to you soon."):(x.message||"It did not send. Try again.");t.insertAdjacentElement("afterend",p)};fetch("/contact",{method:"POST",body:data,credentials:"same-origin",headers:{"X-Requested-With":"XMLHttpRequest",Accept:"application/json"}}).then(function(r){return r.json().catch(function(){return{ok:false}})}).then(function(x){if(x.ok)f.reset();if(!sec||!sec.id){done();note(x);return}var q=new URLSearchParams(location.search);["customer_posted","contact_posted","form_error","form_type","section_id","sections"].forEach(function(k){q.delete(k)});if(x.ok)q.set(type+"_posted","true");else{q.set("form_error",x.code||"failed");q.set("form_type",type)}q.set("section_id",sec.id.replace(/^shopify-section-/,""));var forms=function(root){return[].slice.call(root.querySelectorAll('form')).filter(function(g){var t=g.querySelector('input[name="form_type"]');return t&&t.value===type})};var at=forms(sec).indexOf(f);var before=f.innerText;return fetch(location.pathname+"?"+q.toString(),{credentials:"same-origin"}).then(function(r){if(!r.ok)throw 0;return r.text()}).then(function(html){var t=document.createElement("template");t.innerHTML=html.trim();var n=t.content.firstElementChild;if(!n||n.id!==sec.id)throw 0;var nf=forms(n)[at];if(!nf)throw 0;f.replaceWith(nf);if(!x.ok)Object.keys(kept).forEach(function(k){if(k==="form_type"||k==="utf8")return;nf.querySelectorAll('[name="'+(window.CSS&&CSS.escape?CSS.escape(k):k)+'"]').forEach(function(i){if(i.type!=="hidden"&&i.type!=="checkbox"&&i.type!=="radio"&&i.type!=="submit")i.value=kept[k]})});if(nf.innerText===before)note(x,nf);var m=nf.querySelector('[role=alert],[role=status],.form__message,.newsletter-form__message,.errors')||(nf.nextElementSibling&&nf.nextElementSibling.classList.contains("storelib-form-note")?nf.nextElementSibling:null);if(m){if(!m.hasAttribute("tabindex"))m.setAttribute("tabindex","-1");m.focus({preventScroll:true})}}).catch(function(){done();note(x)})}).catch(function(){done();note({ok:false})})});`

/* The next page fetched while the visitor rests on its link, as on a Storelib theme's site (lib/website-builder/prefetch-rules.ts). */
const PREFETCH = `if(!EDITING&&HTMLScriptElement.supports&&HTMLScriptElement.supports("speculationrules")){var sr=document.createElement("script");sr.type="speculationrules";sr.textContent=${JSON.stringify(JSON.stringify(SITE_PREFETCH_RULES))};document.head.appendChild(sr)}`

/*
  BACK AND FORWARD ARE INSTANT. A page is now sent "private, no-cache"
  (./site.ts), so the browser keeps it whole in its back/forward cache and
  Back shows it at once, scrolled where it was, as on Shopify. The one thing
  that can be out of date is the cart: something added on the next page is
  not in this page's header. So a page brought back that way asks the cart
  how many items it holds now and, if that is not what it was drawn with,
  loads itself again. Nothing happens on an ordinary visit. The same for a
  page prerendered on a desktop (./prerender.ts) when it is shown: it was
  drawn a moment before the click, and the cart may have changed since.

  NOT BEFORE THE VISITOR'S OWN PART HAS COME (round AM). The page every
  stranger shares is drawn with an empty cart (CART_AT_DRAW is 0), and the
  visitor's own count arrives a moment later from ./personal-fill.ts
  (S.storelibCartAtDraw). A page prerendered on hover and shown before that
  answer came compared the cart with 0 and loaded itself again: anybody with
  something in the cart who clicked quickly saw the page reload by itself,
  and wait for a whole new draw. While the fill is under way the check waits
  for it (storelib:personal), or four seconds at most.

  NOT A RELOAD WHERE THE PAGE CAN ASK AGAIN (round 74). The owner: "or
  sometimes rare page reloads". Two of them were this check. When the
  visitor's part never came (its request failed, or was cut off as a
  prerendered page was shown), the four seconds ran out and the cart was
  compared with the stranger's 0: anybody with something in the cart saw
  the page they had just opened load itself again. And Back after an Add to
  cart reloaded the page Back had brought back whole, at the top and without
  its scroll. Now a count never received is no reason (S.storelibFillFailed),
  and a cart that did change is put into the page by asking its part again
  (./personal-fill.ts S.storelibRefill). Only a page drawn for this visitor
  alone, which has no part to ask for, still loads itself again.

  NOR FOR A REFILL THAT FAILED (round 76). A shared page whose second ask
  for the visitor's part failed (offline for a moment) loaded itself again
  to show a count: a page reloading because a request failed. It keeps what
  it shows; the theme's own cart sync (Materia's utils.js on pageshow) and
  the next page put the count right. scripts/check-self-reload-r76.mjs.
*/
export const BACK_FORWARD = `if(!EDITING){var cartCheck=function(){if(typeof S.storelibCartAtDraw!=="number"&&S.storelibFillFailed)return;fetch("/cart.js",{credentials:"same-origin",headers:{Accept:"application/json"}}).then(function(r){return r.ok?r.json():null}).then(function(c){if(c&&Number(c.item_count)!==(typeof S.storelibCartAtDraw==="number"?S.storelibCartAtDraw:CART_AT_DRAW)){if(typeof S.storelibRefill==="function")S.storelibRefill();else location.reload()}}).catch(function(){})};var cartNow=function(){if(typeof S.storelibCartAtDraw!=="number"&&S.storelibFilling){var t=setTimeout(cartCheck,4000);document.addEventListener("storelib:personal",function(){clearTimeout(t);cartCheck()},{once:true});return}cartCheck()};window.addEventListener("pageshow",function(e){if(e.persisted)cartNow()});if(document.prerendering)document.addEventListener("prerenderingchange",cartNow,{once:true})}`

/*
  ONE PAGE FADES INTO THE NEXT. Between a store's own pages the browser
  cross-fades the old page into the new one (cross-document view
  transitions, as Shopify's Horizon does) instead of a white frame between
  them: Chrome and Safari 18.2 on; elsewhere nothing changes. Added first in
  the head, so a theme that sets its own rule (or turns it off) wins, and
  never for a visitor who asked for less motion. Not in the editor, whose
  canvas is not navigated.
*/
const VIEW_TRANSITION = `if(!EDITING){var vt=document.createElement("style");vt.setAttribute("data-storelib-view-transition","");vt.textContent="@media (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}";(document.head||document.documentElement).appendChild(vt)}`

/*
  WHAT SHOPIFY'S OWN SCRIPTS GAVE A THEME. An older theme loads api.jquery.js
  or option_selection.js from Shopify's servers (left out here) for
  Shopify.formatMoney and Shopify.resizeImage, and builds a product card in
  script with them: a recently viewed row, a quick view, a cart drawer.
  Without them the card threw and stayed empty. A theme that defines its
  own (most do) replaces these as it loads.

  A PICTURE ASKED FOR AT A SHOPIFY SIZE. Those scripts size a picture by
  its name ("shirt_400x.jpg", Shopify's CDN), which Storelib's files do not
  answer: a picture that fails with a size in its name is asked for once
  more without it.
*/
const HELPERS = `S.formatMoney=S.formatMoney||function(c,f){if(typeof c==="string")c=c.replace(".","");c=Number(c)||0;f=f||"\${{amount}}";var d=function(n,p,t,s){n=(n/100).toFixed(p);var x=n.split("."),i=x[0].replace(/(\\d)(?=(\\d\\d\\d)+(?!\\d))/g,"$1"+t);return i+(x[1]?s+x[1]:"")};return f.replace(/\\{\\{\\s*(\\w+)\\s*\\}\\}/,function(m,k){switch(k){case"amount":return d(c,2,",",".");case"amount_no_decimals":return d(c,0,",",".");case"amount_with_comma_separator":return d(c,2,".",",");case"amount_no_decimals_with_comma_separator":return d(c,0,".",",");case"amount_with_apostrophe_separator":return d(c,2,"'",".");case"amount_with_space_separator":return d(c,2," ",",");case"amount_no_decimals_with_space_separator":return d(c,0," ",",");case"amount_with_period_and_space_separator":return d(c,2," ",".");default:return d(c,2,",",".")}})};S.resizeImage=S.resizeImage||function(src){return src};document.addEventListener("error",function(e){var im=e.target;if(!im||im.tagName!=="IMG"||im.getAttribute("data-sl-sized"))return;var core="_(?:[0-9]+x[0-9]*|[0-9]*x[0-9]+|pico|icon|thumb|small|compact|medium|large|grande|original|master)(?:@2x)?(?:_crop_[a-z]+)?([.](?:jpe?g|png|gif|webp|avif))";var one=new RegExp(core+"(?=[?#]|$)","i");var src=im.getAttribute("src")||"";if(!one.test(src))return;im.setAttribute("data-sl-sized","");var set=im.getAttribute("srcset");if(set)im.setAttribute("srcset",set.replace(new RegExp(core+"(?=[?# ,]|$)","gi"),"$1"));im.setAttribute("src",src.replace(one,"$1"))},true);`

/*
  A PICTURE ALREADY SHOWN SIZED STAYS SIZED (round 82). Storelib sends a
  picture through the image optimizer (/_next/image?url=<the file>&w=...,
  with a srcset: filters.ts image_url, ./sized-media.ts), and a theme's
  section script that paints the section from its settings once the page has
  loaded (Materia's hero-image-one.js, hero-benefits.js, marketing-sections.js
  and some thirty more) compares the picture's address with the file in the
  settings, finds them different, and sets the file itself: the original,
  several times the bytes, downloaded again after the page had loaded, and on
  some sections its srcset taken away first. Measured with
  scripts/check-first-paint-r82.mjs on the heroes of Fitness, Landing page,
  eBooks, Streetwear and Sample packs. Setting a picture's address (an img's
  src, a phone <source>'s srcset) to the very file it already shows through
  the optimizer is now left as it is; any other address is set as asked. Not in the editor, where the scripts paint
  what is being changed.
*/
export const SIZED_PICTURES = `if(!EDITING){(function(){var same=function(el,n,v){var a=el.getAttribute(n);if(!a||a.indexOf("/_next/image?")<0)return false;try{var want=new URL(String(v).trim(),location.href).href;return a.split(",").some(function(c){var s=c.trim().split(/\\s+/)[0];if(s.indexOf("/_next/image?")<0)return false;var u=new URL(s,location.href).searchParams.get("url");return !!u&&new URL(u,location.href).href===want})}catch(e){return false}};var guard=function(C,n){var P=C&&C.prototype,D=P&&Object.getOwnPropertyDescriptor(P,n);if(!D||!D.set||!D.get)return;Object.defineProperty(P,n,{configurable:true,enumerable:D.enumerable,get:D.get,set:function(v){if(same(this,n,v))return;D.set.call(this,v)}})};guard(window.HTMLImageElement,"src");guard(window.HTMLSourceElement,"srcset")})()}`

/*
  WHAT THE HEAD SCRIPT DOES, THE SAME ON EVERY PAGE. Everything after the
  page's own values (the shop, S, EDITING, SID, CART_AT_DRAW). A live page
  sends it as a cached file (./shared-head.ts, round 76), the values inline.
*/
export const HEAD_SHARED_JS = `${CUSTOMER_PRIVACY}${HELPERS}${SIZED_PICTURES}${BUY_NOW}${PLAN_GO}${TERMS}${WISHLIST}${ACCOUNT_BUTTON}${FORMS}${PREFETCH}${BACK_FORWARD}${VIEW_TRANSITION}`

export function shopifyBootstrap(i: BootstrapInput): string {
  const data = {
    shop: i.host ?? "",
    locale: i.locale ?? "en",
    currency: { active: i.currency, rate: "1.0" },
    country: i.country ?? "US",
    theme: { name: i.themeName ?? "", id: null, schema_name: i.themeName ?? "", role: "main" },
    routes: { root: "/" },
    designMode: i.designMode,
    storelib: true,
    storelibSignedIn: i.signedIn === true,
  }
  return `<script data-storelib-head>(function(){var d=${i.pageUrl ? js(data).replace(/\}$/, `${pageUrlJson(i.pageUrl)}}`) : js(data)};var S=window.Shopify=window.Shopify||{};for(var k in d)S[k]=d[k];S.cdnHost="";S.loadFeatures=function(f,cb){if(typeof cb==="function")setTimeout(function(){cb(new Error("This feature is not available on Storelib"))},0)};S.PaymentButton=S.PaymentButton||{init:function(){}};S.analytics=S.analytics||{publish:function(){},visitor:function(){}};var EDITING=${js(i.inBuilder ?? i.designMode)};var SID=${js(i.storeId ?? "")};var CART_AT_DRAW=${js(Math.max(0, Math.floor(i.cartCount ?? 0)))};${HEAD_SHARED_JS}})();</script>`
}

/** Shopify's CDN and its other hosts, which a page drawn by Storelib never loads. */
const SHOPIFY_HOST = /https?:\/\/(?:cdn\.shopify\.com|[a-z0-9-]+\.shopifycdn\.com|[a-z0-9-]+\.shopifycloud\.com|[a-z0-9-]+\.myshopify\.com)\/[^"'\s)>]*/gi
const EVENTS_URL = /https?:\/\/cdn\.shopify\.com\/storefront\/standard-events\.js/gi

/**
 * The page without Shopify's servers in it. The storefront events module is
 * swapped for Storelib's own; a `<script>` or `<link>` that loads anything
 * else from Shopify is taken out, and each address is handed to `note`.
 */
export function withoutShopifyCdn(html: string, note: (url: string) => void): string {
  if (!/shopify(?:cdn|cloud)?\.com/i.test(html)) return html
  let out = html.replace(EVENTS_URL, standardEventsUrl())
  out = out.replace(/<script\b[^>]*\bsrc=["']?(https?:\/\/[^"'\s>]+)["']?[^>]*>\s*<\/script>/gi, (tag, url: string) => {
    if (!SHOPIFY_HOST.test(url)) { SHOPIFY_HOST.lastIndex = 0; return tag }
    SHOPIFY_HOST.lastIndex = 0
    note(url)
    return ""
  })
  out = out.replace(/<link\b[^>]*\bhref=["']?(https?:\/\/[^"'\s>]+)["']?[^>]*>/gi, (tag, url: string) => {
    if (!SHOPIFY_HOST.test(url)) { SHOPIFY_HOST.lastIndex = 0; return tag }
    SHOPIFY_HOST.lastIndex = 0
    note(url)
    return ""
  })
  return out
}
