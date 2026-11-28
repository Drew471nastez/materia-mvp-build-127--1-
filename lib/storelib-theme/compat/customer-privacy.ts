/**
 * ===========================================================================
 *  SHOPIFY'S CUSTOMER PRIVACY API, ON STORELIB'S ONE CONSENT RECORD (round 70)
 * ===========================================================================
 * A Shopify theme's cookie banner hands the visitor's answer to
 * `window.Shopify.customerPrivacy` (loaded with Shopify.loadFeatures
 * "consent-tracking-api"), and asks it whether this visitor needs a banner at
 * all. On Storelib loadFeatures always failed, so the answer went nowhere:
 * Materia's banner kept it in its own localStorage, while Storelib's own
 * analytics ids and the store's pixels (track-script.ts, lib/store/ga.ts,
 * lib/store/tracking.ts) read the `storelib_consent` cookie, which nothing on
 * an imported theme's page ever wrote. A visitor who pressed Accept was still
 * counted as one who had not answered, and one who pressed Decline had no
 * record either.
 *
 * This is that API, written on the record Storelib already keeps
 * (lib/consent/consent.ts): one first party cookie, `storelib_consent`,
 * "2.p1.a0.m0.<seconds>", twelve months, SameSite=Lax. Read and written in the
 * browser only, so a page stays the same for every visitor and can be cached.
 *
 *   setTrackingConsent(c, cb)     c is { analytics, marketing, preferences,
 *                                 sale_of_data } (booleans) or one boolean,
 *                                 as Shopify takes it; cb() once written;
 *                                 a `visitorConsentCollected` event follows
 *   currentVisitorConsent()       { analytics, marketing, preferences,
 *                                 sale_of_data }: "yes", "no" or "" (no answer)
 *   analyticsProcessingAllowed(), marketingAllowed(),
 *   preferencesProcessingAllowed(), saleOfDataAllowed(), userCanBeTracked()
 *   shouldShowBanner()            true while there is no answer and the
 *                                 visitor's region asks for one (below)
 *   getRegion()                   the region as far as the browser tells it
 *
 * THE REGION. Storelib's pages are the same for everyone (held on the CDN),
 * so the server cannot write the visitor's country into them. The browser's
 * time zone is used instead: a European zone (the EU, the EEA, the UK and
 * Switzerland, where consent comes before optional cookies) needs a banner.
 * A browser that does not say, or says something unexpected, is asked: when
 * in doubt the banner shows. This only matters for a banner set to "Only
 * where the law requires it"; otherwise every visitor is asked.
 *
 * Nothing here runs in the builder (EDITING), where the canvas is not a visit.
 */

/** IANA zones whose visitors are asked (the EU and EEA, the UK, Switzerland and their islands). */
export const CONSENT_ZONES = /^(Europe\/|Atlantic\/(Reykjavik|Canary|Madeira|Azores|Faroe|Faeroe)$|Arctic\/Longyearbyen$|Asia\/(Nicosia|Famagusta)$|Africa\/Ceuta$)/

/** Pure: does a visitor in this time zone need to be asked? Unknown means yes. */
export function zoneNeedsBanner(zone: string | null | undefined): boolean {
  if (!zone || typeof zone !== "string") return true
  if (zone === "UTC" || zone === "Etc/UTC" || zone === "GMT") return true
  return CONSENT_ZONES.test(zone)
}

/**
 * The script, run inside shopifyBootstrap's closure (S is window.Shopify,
 * EDITING is the builder). It must never throw: every step is wrapped.
 */
export const CUSTOMER_PRIVACY = `if(!EDITING)(function(){var N="storelib_consent",V=2,AGE=31536000,ZONES=${CONSENT_ZONES.toString()};` +
  `function read(){try{var m=document.cookie.match(/(?:^|;\\s*)storelib_consent=([^;]+)/);if(!m)return null;var v=decodeURIComponent(m[1]).match(/^(\\d{1,3})\\.p([01])\\.a([01])\\.m([01])\\.(\\d{9,11})$/);if(!v||+v[1]!==V)return null;var age=Date.now()/1000-(+v[5]);if(age<-86400||age>AGE)return null;return{preferences:v[2]==="1",analytics:v[3]==="1",marketing:v[4]==="1",at:+v[5]}}catch(e){return null}}` +
  `function yn(r,k){return r?(r[k]?"yes":"no"):""}` +
  `function zone(){try{return Intl.DateTimeFormat().resolvedOptions().timeZone||""}catch(e){return""}}` +
  `function asks(){var z=zone();if(!z||z==="UTC"||z==="Etc/UTC"||z==="GMT")return true;return ZONES.test(z)}` +
  `var api={` +
  `setTrackingConsent:function(c,cb){var all=typeof c==="boolean"?c:null,o=c&&typeof c==="object"?c:{};var p=all!==null?all:!!o.preferences,a=all!==null?all:!!o.analytics,mk=all!==null?all:!!(o.marketing||o.sale_of_data);` +
  `try{var at=Math.floor(Date.now()/1000);document.cookie=N+"="+encodeURIComponent(V+".p"+(p?1:0)+".a"+(a?1:0)+".m"+(mk?1:0)+"."+at)+"; path=/; max-age="+AGE+"; samesite=lax"+(location.protocol==="https:"?"; secure":"")}catch(e){}` +
  `var d=api.currentVisitorConsent();setTimeout(function(){try{document.dispatchEvent(new CustomEvent("visitorConsentCollected",{detail:{analyticsAllowed:a,marketingAllowed:mk,preferencesAllowed:p,saleOfDataAllowed:mk,consent:d}}))}catch(e){}if(typeof cb==="function")try{cb()}catch(e){}},0)},` +
  `currentVisitorConsent:function(){var r=read();return{analytics:yn(r,"analytics"),marketing:yn(r,"marketing"),preferences:yn(r,"preferences"),sale_of_data:yn(r,"marketing")}},` +
  `analyticsProcessingAllowed:function(){var r=read();return!!(r&&r.analytics)},` +
  `marketingAllowed:function(){var r=read();return!!(r&&r.marketing)},` +
  `preferencesProcessingAllowed:function(){var r=read();return!!(r&&r.preferences)},` +
  `saleOfDataAllowed:function(){var r=read();return!!(r&&r.marketing)},` +
  `userCanBeTracked:function(){var r=read();return!!(r&&r.analytics&&r.marketing)},` +
  `shouldShowBanner:function(){return!read()&&asks()},` +
  `saleOfDataRegion:function(){return false},` +
  `getRegion:function(){return asks()?"EU":""},` +
  `getTrackingConsent:function(){var r=read();return r?(r.analytics&&r.marketing?"yes":"no"):"no_interaction"}` +
  `};S.customerPrivacy=api;` +
  /* Shopify.loadFeatures: the Customer Privacy API loads; any other feature is still not on Storelib. */
  `S.loadFeatures=function(f,cb){var list=Array.isArray(f)?f:[];var ok=list.length>0&&list.every(function(x){return x&&x.name==="consent-tracking-api"});if(typeof cb==="function")setTimeout(function(){cb(ok?null:new Error("This feature is not available on Storelib"))},0)}` +
  `})();`
