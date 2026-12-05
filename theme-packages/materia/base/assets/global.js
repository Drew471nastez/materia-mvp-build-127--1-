/* Materia Themes. Developed By Materia Themes. */
"use-strict";
/* Every slider follows the mouse one-to-one. Swiper waits 5px before it moves,
   so a drag lagged behind the cursor. Touch still yields to a vertical scroll
   (touchAngle). A slider that turns dragging off keeps that. */
(() => {
  const Native = window.Swiper;
  if (!Native || Native.__materiaDrag) return;
  function Swiper(el, params) {
    const next = Object.assign({}, params);
    if (next.allowTouchMove !== false) {
      next.simulateTouch = true;
      next.followFinger = true;
      next.threshold = 0;
      next.touchRatio = 1;
      // A short drag (about 8% of a slide) already moves one slide; quick flicks always do.
      next.longSwipesRatio = 0.08;
      next.longSwipesMs = 180;
      next.shortSwipes = true;
      if (next.speed == null) next.speed = 450;
      if (next.grabCursor !== false) next.grabCursor = true;
    }
    return new Native(el, next);
  }
  Object.setPrototypeOf(Swiper, Native);
  Swiper.prototype = Native.prototype;
  Swiper.__materiaDrag = true;
  window.Swiper = Swiper;
})();
/* Mouse drag for sideways scrollers: every scroll-snap row, testimonial row and
   [data-drag-scroll] row (product testimonials, product rows, section carousels).
   Touch scrolls them natively and is left alone. With a mouse the row follows the
   pointer 1:1 from the first few pixels, then carries on with the throw's speed,
   slows down and settles on the nearest card (rows that snap) or glides to a stop
   (free rows). Snapping is switched back on exactly where the glide ends, so
   nothing jumps. Rows with their own drag code opt out with data-own-drag;
   <mt-rail> tracks and Swiper are skipped. One handler per row: the pointerdown
   is kept from section scripts that would start a second drag on the same row. */
(() => {
  if (window.__materiaMouseDrag) return;
  window.__materiaMouseDrag = true;
  let drag = null, suppressClick = null;
  const glides = new WeakMap();
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const blocked = 'button, input, textarea, select, label, summary, video[controls], [contenteditable="true"], [data-no-drag]';
  const rowOf = (node) => {
    let el = node instanceof Element ? node : null;
    if (!el || el.closest(blocked)) return null;
    while (el && el !== document.documentElement) {
      if (el.classList.contains('swiper')) return null;
      if (el.matches('[data-rail-track],[data-own-drag]')) return null;
      const style = getComputedStyle(el);
      const snaps = style.scrollSnapType.startsWith('x') || style.scrollSnapType.startsWith('both');
      if ((snaps || el.hasAttribute('data-testimonial-row') || el.hasAttribute('data-drag-scroll')) && el.scrollWidth > el.clientWidth + 8) return el;
      el = el.parentElement;
    }
    return null;
  };
  const saveStyles = row => ['scroll-snap-type', 'scroll-behavior', 'user-select'].map(p => [p, row.style.getPropertyValue(p), row.style.getPropertyPriority(p)]);
  const restore = (row, styles) => { for (const [p, v, pr] of styles) { if (v) row.style.setProperty(p, v, pr); else row.style.removeProperty(p); } };
  const free = row => {
    row.style.setProperty('scroll-snap-type', 'none', 'important');
    row.style.setProperty('scroll-behavior', 'auto', 'important');
  };
  // Ends a running glide on this row: restores its own styles and snapping.
  const stopGlide = row => {
    const g = glides.get(row); if (!g) return null;
    cancelAnimationFrame(g.raf); glides.delete(row);
    return g;
  };
  const finishGlide = (row, g) => { glides.delete(row); row.classList.remove('is-dragging'); restore(row, g.styles); };
  // Where each card's snap position is, in scrollLeft units (LTR positive, RTL negative), plus both ends.
  const stopsOf = (row, rtl) => {
    const max = Math.max(0, row.scrollWidth - row.clientWidth);
    const cs = getComputedStyle(row);
    const r = row.getBoundingClientRect(), from = row.scrollLeft;
    const pad = rtl ? (parseFloat(cs.scrollPaddingRight) || 0) : (parseFloat(cs.scrollPaddingLeft) || 0);
    const out = new Set([0, rtl ? -max : max]);
    for (const c of row.children) {
      const b = c.getBoundingClientRect(); if (!b.width) continue;
      const x = rtl ? from + (b.right - r.right + pad) : from + (b.left - r.left - pad);
      out.add(Math.round(rtl ? Math.max(-max, Math.min(0, x)) : Math.max(0, Math.min(max, x))));
    }
    return [...out].sort((a, b) => a - b);
  };
  const glide = (row, styles, snaps, start, v, rtl) => {
    // v: row speed in scrollLeft px/ms (+ = towards higher scrollLeft)
    const from = row.scrollLeft, max = Math.max(0, row.scrollWidth - row.clientWidth);
    const lo = rtl ? -max : 0, hi = rtl ? 0 : max;
    const g = { styles, snaps, raf: 0 }; glides.set(row, g);
    if (snaps) {
      const stops = stopsOf(row, rtl);
      const decel = 0.003;
      const carry = Math.sign(v) * Math.min(row.clientWidth * 2, (v * v) / (2 * decel));
      const aim = Math.max(lo, Math.min(hi, from + carry));
      let best = stops.reduce((a, b) => (Math.abs(b - aim) < Math.abs(a - aim) ? b : a), stops[0]);
      // Any real drag moves at least one card its way, so short drags never spring back.
      const moved = from - start;
      if (Math.abs(moved) >= 8) {
        const here = stops.reduce((a, b) => (Math.abs(b - start) < Math.abs(a - start) ? b : a), stops[0]);
        if (moved > 0 && best <= here) best = stops.find(x => x > here + 1) ?? hi;
        if (moved < 0 && best >= here) best = [...stops].reverse().find(x => x < here - 1) ?? lo;
      }
      const dist = best - from;
      if (reduce() || Math.abs(dist) < 1) { row.scrollLeft = best; finishGlide(row, g); return; }
      // The glide starts at the throw's own speed and eases out onto the card (cubic Hermite curve),
      // so there's no kick between letting go and the glide.
      const ms = Math.min(750, Math.max(320, Math.sqrt(Math.abs(dist)) * 28));
      const k = Math.max(0, Math.min(3, (v * ms) / dist || 0));
      const t0 = performance.now(), ease = t => k * (t - 2 * t * t + t * t * t) + (3 * t * t - 2 * t * t * t);
      const step = now => {
        const t = Math.min(1, (now - t0) / ms);
        row.scrollLeft = from + dist * ease(t);
        if (t < 1) { g.raf = requestAnimationFrame(step); return; }
        row.scrollLeft = best; finishGlide(row, g);
      };
      g.raf = requestAnimationFrame(step);
      return;
    }
    // Free rows: momentum that slows down (friction per 16ms frame), stops at the ends.
    if (reduce() || Math.abs(v) < 0.05) { finishGlide(row, g); return; }
    let speed = v, last = performance.now();
    const step = now => {
      const dt = Math.min(40, now - last); last = now;
      speed *= Math.pow(0.94, dt / 16);
      const next = Math.max(lo, Math.min(hi, row.scrollLeft + speed * dt));
      row.scrollLeft = next;
      if (Math.abs(speed) > 0.02 && next !== lo && next !== hi) { g.raf = requestAnimationFrame(step); return; }
      finishGlide(row, g);
    };
    g.raf = requestAnimationFrame(step);
  };
  const finish = event => {
    if (!drag || (event?.pointerId != null && event.pointerId !== drag.id)) return;
    const current = drag; drag = null;
    try { if (current.row.hasPointerCapture(current.id)) current.row.releasePointerCapture(current.id); } catch (_) {}
    current.row.style.removeProperty('user-select');
    if (!current.moved) { current.row.classList.toggle('is-dragging', false); restore(current.row, current.styles); return; }
    suppressClick = { row: current.row, until: performance.now() + 400 };
    // Speed over the last ~100ms of the throw, in scrollLeft px/ms.
    const now = performance.now();
    const recent = current.samples.filter(sm => now - sm[0] < 100);
    const a = recent[0], b = current.samples[current.samples.length - 1];
    let v = a && b && b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
    v = Math.max(-4, Math.min(4, v));
    glide(current.row, current.styles, current.snaps, current.start, event?.type === 'pointerup' ? v : 0, current.rtl);
  };
  document.addEventListener('pointerdown', event => {
    if (drag || event.pointerType !== 'mouse' || event.button !== 0) return;
    const row = rowOf(event.target); if (!row) return;
    // One drag per row: section scripts listening on the row don't start a second one.
    event.stopPropagation();
    suppressClick = null;
    const running = stopGlide(row);
    const styles = running ? running.styles : saveStyles(row);
    const cs = getComputedStyle(row);
    const snaps = running ? running.snaps : (cs.scrollSnapType.startsWith('x') || cs.scrollSnapType.startsWith('both'));
    free(row);
    row.style.setProperty('user-select', 'none', 'important');
    drag = { row, id: event.pointerId, x: event.clientX, lastX: event.clientX, anchorX: event.clientX, anchorPos: row.scrollLeft, start: row.scrollLeft, styles, snaps, rtl: cs.direction === 'rtl', moved: false, samples: [[performance.now(), row.scrollLeft]] };
  }, true);
  document.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    if (!drag.row.isConnected || event.buttons === 0) { finish(event); return; }
    if (!drag.moved) {
      if (Math.abs(event.clientX - drag.x) < 3) return;
      drag.moved = true; drag.row.classList.add('is-dragging');
      try { drag.row.setPointerCapture(event.pointerId); } catch (_) {}
    }
    const max = Math.max(0, drag.row.scrollWidth - drag.row.clientWidth);
    const lo = drag.rtl ? -max : 0, hi = drag.rtl ? 0 : max;
    // Measured from an anchor (not added up step by step, which drifts as scrollLeft rounds). At an end
    // the anchor moves with the pointer, so turning back moves the row at once.
    let nextPos = drag.anchorPos - (event.clientX - drag.anchorX);
    if (nextPos < lo || nextPos > hi) { nextPos = Math.min(hi, Math.max(lo, nextPos)); drag.anchorPos = nextPos; drag.anchorX = event.clientX; }
    drag.row.scrollLeft = nextPos;
    drag.lastX = event.clientX;
    drag.samples.push([performance.now(), nextPos]); if (drag.samples.length > 8) drag.samples.shift();
    event.preventDefault();
  }, { passive: false, capture: true });
  document.addEventListener('dragstart', event => { if (drag && drag.row.contains(event.target)) event.preventDefault(); }, true);
  document.addEventListener('click', event => {
    if (!suppressClick || performance.now() > suppressClick.until) return;
    if (suppressClick.row.contains(event.target)) { event.preventDefault(); event.stopImmediatePropagation(); suppressClick = null; }
  }, true);
  // A wheel or touch on a gliding row hands it back to the browser straight away.
  const handBack = event => {
    const row = event.target instanceof Element ? event.target.closest('*') : null;
    for (let el = row; el && el !== document.documentElement; el = el.parentElement) {
      const g = stopGlide(el); if (g) { finishGlide(el, g); break; }
    }
  };
  document.addEventListener('wheel', handBack, { passive: true, capture: true });
  document.addEventListener('touchstart', handBack, { passive: true, capture: true });
  document.addEventListener('pointerup', finish, true);
  document.addEventListener('pointercancel', finish, true);
  document.addEventListener('lostpointercapture', event => { if (drag && event.pointerId === drag.id) finish(event); }, true);
  window.addEventListener('blur', () => finish());
  document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); });
})();
var BlsLazyloadImg = (function () {
  return {
    init: function (scope = document) {
      this.lazyReady(scope);
    },
    lazyReady: function (scope = document) {
      const images = selector => [
        ...(scope.matches?.(selector) ? [scope] : []),
        ...scope.querySelectorAll(selector),
      ];
      // Immediately clear loading state on already-cached images (prevents
      // gray-thumbnail flash when cart re-renders images that are in cache).
      images(".bls-image-js img.bls-loading-image").forEach((img) => {
        if (img.complete) {
          img.closest("motion-element")?.classList.remove("bls-loading-image");
          img.classList.remove("bls-loading-image");
        }
      });
      if (!!window.IntersectionObserver) {
        this._observedImages ||= new WeakMap();
        this._imageObserver ||= new IntersectionObserver(
          (entries, observer) => {
            entries.forEach((entry) => {
              if (entry.isIntersecting) {
                const target = entry.target;
                // Fast path: if already cached, reveal instantly.
                if (target.complete) {
                  target
                    ?.closest("motion-element")
                    ?.classList.remove("bls-loading-image");
                  target?.classList.remove("bls-loading-image");
                  observer.unobserve(target);
                  return;
                }
                const onImageLoad = (e) => {
                  const t = e.currentTarget;
                  t?.closest("motion-element")?.classList.remove("bls-loading-image");
                  t?.classList.remove("bls-loading-image");
                  t.removeEventListener("load", onImageLoad);
                  t.removeEventListener("error", onImageLoad);
                };
                // Preserve intrinsic dimensions and authored responsive sizes during editor updates.
                if (!target.hasAttribute('sizes') && entry.boundingClientRect.width > 0) {
                  target.sizes = `${Math.ceil(entry.boundingClientRect.width)}px`;
                }
                target.addEventListener("load", onImageLoad);
                target.addEventListener("error", onImageLoad);
                observer.unobserve(target);
              }
            });
          },
          { rootMargin: "10px" }
        );
        images(".bls-image-js img").forEach((img) => {
          const source = `${img.getAttribute('src')}|${img.getAttribute('srcset')}`;
          if (this._observedImages.get(img) === source || img.complete) return;
          this._observedImages.set(img, source);
          this._imageObserver.observe(img);
        });
      } else {
        images('.bls-image-js .bls-loading-image').forEach(img => {
          img.classList.remove('bls-loading-image');
          img.closest('motion-element')?.classList.remove('bls-loading-image');
        });
      }
    },
  };
})();
BlsLazyloadImg.init();
/* The theme editor removed a section: stop watching its pictures that never came into view (the
   shared lazy-image observer kept every removed picture, 8 or so per redraw, in memory). */
document.addEventListener("shopify:section:unload", (event) => {
  const scope = event.target;
  const io = BlsLazyloadImg._imageObserver;
  if (!io || !scope || !scope.querySelectorAll) return;
  scope.querySelectorAll(".bls-image-js img").forEach((img) => {
    io.unobserve(img);
    if (BlsLazyloadImg._observedImages) BlsLazyloadImg._observedImages.delete(img);
  });
});

/* THEME EDITOR FIX — when the editor re-renders a section
   (shopify:section:load swaps the section's DOM), freshly rendered product
   images come back with the `bls-loading-image` pre-reveal class
   (snippets/responsive-image.liquid) and card videos with `lazy-video-item`,
   but the initializers that strip those classes only ran on the initial
   page load — so re-rendered card media is stranded at opacity 0.01
   (assets/critical.css `.bls-image-js .bls-loading-image`).
   Every AJAX path in the theme (filters in collection.js, load-more in
   theme.js, cart re-renders) re-calls these initializers after replacing
   DOM; this adds the missing call for the theme editor. Idempotent across
   repeated events: class removal is a no-op once done and the observers
   unobserve targets after firing. Storefront is untouched (designMode only). */
if (window.Shopify && Shopify.designMode) {
  ["shopify:section:load", "shopify:section:select"].forEach((evt) => {
    document.addEventListener(evt, event => {
      BlsLazyloadImg.init(event.target?.querySelectorAll ? event.target : document);
      if (typeof initLazyloadItem === "function") initLazyloadItem();
    });
  });
}
/* Gallery videos (snippets/product-media-layout) are written with their file
   in data-src and preload="none": an autoplaying video with a src downloaded
   in full as the page was read, wherever it was (a featured product far down
   the home page took 300 KB from the first picture on a phone). The poster
   shows; the file is given once the page has loaded and the video comes
   within a screen of view (a slide in a gallery when it is slid in), and
   then plays as before. Slideshow videos have their own start (SlideSection). */
(function () {
  const SELECTOR = "video[data-src]:not(.slideshow)";
  let io = null;
  const start = (video) => {
    const src = video.getAttribute("data-src");
    video.removeAttribute("data-src");
    if (!src) return;
    video.preload = "metadata";
    video.src = src;
  };
  const watch = (root) => {
    if (root.tagName !== "VIDEO" && !(root.getElementsByTagName && root.getElementsByTagName("video").length)) return;
    const list = [];
    if (root.matches && root.matches(SELECTOR)) list.push(root);
    if (root.querySelectorAll) list.push(...root.querySelectorAll(SELECTOR));
    if (!list.length) return;
    if (!("IntersectionObserver" in window)) { list.forEach(start); return; }
    io ||= new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        io.unobserve(entry.target);
        start(entry.target);
      });
    }, { rootMargin: "200px 0px" });
    list.forEach((video) => io.observe(video));
  };
  const begin = () => {
    watch(document);
    // Galleries drawn later (quick view, a builder redraw, the cart) are
    // watched as they arrive.
    if ("MutationObserver" in window) {
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) if (node.nodeType === 1) watch(node);
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
  };
  // Asked for before then (a tap, its play button, a script's play()): it
  // gets its file at once and plays.
  const now = (e) => {
    const video = e.target && e.target.closest && e.target.closest(SELECTOR);
    if (!video) return;
    if (io) io.unobserve(video);
    start(video);
    if (e.type === "play") { const p = video.play(); if (p && p.catch) p.catch(() => {}); }
  };
  document.addEventListener("play", now, true);
  document.addEventListener("pointerdown", now, true);
  if (document.readyState === "complete") begin();
  else window.addEventListener("load", begin, { once: true });
})();
function CloseAllPopup(data) {
  publish("closeCanvas", data);
}

const imageReady = (imageOrArray) => {
  if (!imageOrArray) {
    return Promise.resolve();
  }
  imageOrArray =
    imageOrArray instanceof Element ? [imageOrArray] : Array.from(imageOrArray);
  return Promise.all(
    imageOrArray.map((image) => {
      return new Promise((resolve) => {
        let timer;
        const done = () => {
          clearTimeout(timer);
          image.removeEventListener('load', done);
          image.removeEventListener('error', done);
          image.closest('motion-element')?.classList.remove('bls-loading-image');
          image.classList.remove('bls-loading-image');
          resolve();
        };
        if (image.tagName !== 'IMG' || image.complete || !image.offsetParent) done();
        else {
          image.addEventListener('load', done, {once: true});
          image.addEventListener('error', done, {once: true});
          timer = setTimeout(done, 2000);
        }
      });
    })
  );
};
const MOTION_FROM_OPACITY = 0.2;
class MotionElement extends HTMLElement {
  connectedCallback() {
    // In the theme editor, a page load animates like the storefront; an
    // element the editor draws again after the page settled (a setting or
    // block change) shows at once, so edits update instantly.
    if (this._editorRedraw === undefined) this._editorRedraw = false; // in view at connect: shown at once below; further down: revealed on scroll
    if (this.motionDisabled || this._played) { this.finishMotion(); return; }
    if (this.isHold || this.dataset.noview || this._observer) return;
    if (!('IntersectionObserver' in window)) { this.finishMotion(); return; }
    // The first report says where it is (the browser's own visibility, right
    // inside the theme editor's frame too): on screen or above, it shows at
    // once; further down it is hidden and fades in when scrolled to.
    let first = true;
    this._observer = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      if (first) {
        first = false;
        if (entry.isIntersecting || entry.boundingClientRect.bottom <= 0) {
          this._observer.disconnect(); this._observer = null; this.finishMotion(); return;
        }
        this.preInitialize();
        return;
      }
      if (!entry.isIntersecting) return;
      this._observer.disconnect();
      this._observer = null;
      this.initialize();
    }, {root: this.dataset.parent ? this.closest(`.${this.dataset.parent}`) : null});
    this._observer.observe(this);
  }

  disconnectedCallback() {
    this._motionGeneration = (this._motionGeneration || 0) + 1;
    this._observer?.disconnect();
    this._observer = null;
    this._animation?.cancel();
    this.style.removeProperty('opacity');
    this.style.removeProperty('transform');
  }

  get motionDisabled() {
    return document.body.dataset.scrollAnimation === 'none' ||
      !!this.closest('.product-detail__information, .product-single__information') ||
      !!this.closest('.scroll-trigger') ||
      // A bar or panel that fades in itself (sticky add to cart, dialogs): one fade, not one inside another.
      !!this.closest('sticky-add-cart, dialog, [role="dialog"]') ||
      !!this._editorRedraw ||
      !!this.closest('[data-mt-redrawn]') ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  get isHold() { return this.hasAttribute('hold'); }
  get isInstant() { return this.hasAttribute('data-instantly'); }
  get mediaElements() { return [...this.querySelectorAll('img')]; }
  get animationType() { return this.dataset.motion || 'fade-up'; }
  get animationDelay() { return (parseInt(this.dataset.motionDelay, 10) || 0) / 1000; }
  set animationDelay(value) { this.dataset.motionDelay = value; }
  get transition() {
    const values = this.getAttribute('data-transition')?.split(',').map(Number);
    return values?.length === 4 && values.every(Number.isFinite) ? `cubic-bezier(${values.join(',')})` : 'cubic-bezier(0.22, 0.61, 0.36, 1)';
  }

  finishMotion() {
    this._played = true;
    this._observer?.disconnect();
    this._observer = null;
    // Product information and titles ship with opacity-0. The final state must
    // override that initial class, including disabled/editor/reconnect paths.
    this.classList.remove('opacity-0');
    this.style.opacity = '1';
    this.style.removeProperty('transform');
  }

  preInitialize() {
    if (this.motionDisabled || this.isHold) return;
    // Never blank while it waits (round 27): its first frame is partly visible.
    this.style.opacity = String(MOTION_FROM_OPACITY);
    this.style.transform = this.animationType.startsWith('zoom') ? 'scale(0.985)' :
      this.animationType === 'fade-in' ? 'none' : 'translateY(10px)';
  }

  async initialize() {
    if (this.motionDisabled) { this.finishMotion(); return; }
    if (this.isHold || this._played) return;
    this._played = true;
    const generation = this._motionGeneration = (this._motionGeneration || 0) + 1;
    if (this.hasAttribute('data-image') && !this.isInstant) await imageReady(this.mediaElements);
    if (!this.isConnected || generation !== this._motionGeneration) return;
    if (this.motionDisabled || !this.animate) { this.finishMotion(); return; }
    const css = getComputedStyle(this);
    // Round 68: the fine line, as animation.css's cards: 300 to 500ms whatever the theme's long duration.
    const duration = Math.min(500, Math.max(300, (parseFloat(css.getPropertyValue('--animation-duration')) || 700) * 0.6));
    const delay = parseFloat(css.getPropertyValue('--animation-delay-base')) || 0;
    const animation = this._animation = this.animate([
      {opacity: MOTION_FROM_OPACITY, transform: this.style.transform || 'none'},
      {opacity: 1, transform: 'none'}
    ], {duration, delay: delay + this.animationDelay * 1000, easing: this.transition, fill: 'both'});
    try { await animation.finished; } catch (_) { /* Removed sections cancel their animation. */ }
    if (generation !== this._motionGeneration) return;
    animation.cancel();
    this.finishMotion();
  }

  refreshAnimation() {
    this.removeAttribute('hold');
    if (this.motionDisabled) { this.finishMotion(); return; }
    this._animation?.cancel();
    this._played = false;
    this.preInitialize();
    this.initialize();
  }
}
customElements.define("motion-element", MotionElement);

// Swiper measures a slider again when its box changes. Its own observer
// compares the observer's fractional size with the whole pixels Swiper
// measured itself (clientWidth), so a gallery 591.94px wide ran the whole
// resize (updateSlides, 40-90ms) once right after it was built although
// nothing had moved, and a horizontal slider ran it again when only its
// height changed (the dots appearing under a slideshow). This observer
// compares whole pixels, and for a horizontal slider only its width (a
// vertical slider or a cube both). Window resizes still reach Swiper directly
// (resizeObserver off makes Swiper listen to the window).
(function () {
  if (typeof Swiper !== "function" || typeof ResizeObserver === "undefined" || Swiper.__materiaResize) return;
  Swiper.__materiaResize = true;
  Swiper.extendDefaults({ resizeObserver: false });
  Swiper.use(function materiaResize({ swiper, on, emit }) {
    let ro = null;
    let frame = 0;
    on("init", () => {
      if (swiper.params.resizeObserver || !swiper.el) return;
      ro = new ResizeObserver((entries) => {
        const entry = entries.find((e) => e.target === swiper.el);
        if (!entry) return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (!swiper || swiper.destroyed || !swiper.initialized) return;
          const box = entry.contentRect;
          const both = !swiper.isHorizontal() || swiper.params.effect === "cube";
          const moved = Math.abs(box.width - (swiper.width || 0)) >= 1 || (both && Math.abs(box.height - (swiper.height || 0)) >= 1);
          if (!moved) return;
          emit("beforeResize");
          emit("resize");
        });
      });
      ro.observe(swiper.el);
    });
    on("destroy", () => {
      cancelAnimationFrame(frame);
      if (ro) ro.disconnect();
      ro = null;
    });
  });
})();

class SlideSection extends HTMLElement {
  constructor() {
    super();
    this.globalSlide = null;
    // A slideshow parsed outside the page (a builder redraw, a template)
    // starts once it is in the page and has a size.
    if (!this.classList.contains("slideshow") || this.isConnected) this.init();
  }

  // The slideshow and the announcement bar start at once; the cart's
  // recommendations too (the drawer opens them). Every other slider is built
  // when it comes within a screen of the viewport, each in its own task: at
  // load only the ones in or near view are built, a hidden one (a closed tab,
  // a display:none layout) waits until it is shown, and nothing is built
  // twice. This used to build every slider of a product page at load, and on
  // the home page the rest all at once on the first mouse move or touch.
  init() {
    if (this.classList.contains('slideshow')) { SlideSection.afterFirstPicture(this, () => this.initSlideshow()); return; }
    if (this.classList.contains('swiper-cart-upsell') || this.classList.contains('topbar-slider')) { this.initSlide(); return; }
    SlideSection.whenNear(this, () => this.initSlide());
  }

  // The page draws a slideshow's first slide by itself (it rests on landing,
  // nothing enters). Swiper measures the whole page and clones the slides, so
  // while the page loads it starts only once the first slide's picture has
  // been painted: built at once, it held that picture (the page's largest)
  // back by a long frame. A press on the slideshow, the builder, a page that
  // has already loaded or 1.5s start it at once.
  static afterFirstPicture(el, start) {
    const root = document.documentElement;
    if (document.readyState === "complete" || root.classList.contains("shopify-design-mode") || window.Shopify?.designMode) { start(); return; }
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { if (el.isConnected) start(); }, 0)));
    };
    const timer = setTimeout(go, 1500);
    ["pointerdown", "focusin", "keydown"].forEach((type) => el.addEventListener(type, go, { once: true, passive: true }));
    const img = el.querySelector(":scope > .swiper-wrapper > .swiper-slide img");
    if (!img || img.complete) go();
    else {
      img.addEventListener("load", go, { once: true });
      img.addEventListener("error", go, { once: true });
    }
  }

  // Runs start() once el is within a screen of the viewport (or at once
  // without IntersectionObserver). The observer's first report comes after
  // the page's first layout, so nothing here forces one.
  static whenNear(el, start) {
    if (!("IntersectionObserver" in window)) { start(); return; }
    const S = SlideSection;
    if (!S._near) {
      S._nearWaiting = new Map();
      S._nearQueue = [];
      S._near = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting || !S._nearWaiting.has(entry.target)) return;
          S._near.unobserve(entry.target);
          S._nearQueue.push(entry.target);
        });
        S._drainNear();
      }, { rootMargin: "100% 0px" });
    }
    S._nearWaiting.set(el, start);
    S._near.observe(el);
  }

  // One slider per task, so several coming into view never make one long task.
  static _drainNear() {
    const S = SlideSection;
    if (S._nearTimer || !S._nearQueue.length) return;
    S._nearTimer = setTimeout(() => {
      S._nearTimer = 0;
      const el = S._nearQueue.shift();
      const start = el && S._nearWaiting.get(el);
      if (el) S._nearWaiting.delete(el);
      if (start && el.isConnected) {
        try { start(); } catch (e) { console.error(e); }
      }
      S._drainNear();
    }, 0);
  }

  // Builds a waiting slider now (a script needs it before it is in view).
  static startNow(el) {
    const S = SlideSection;
    const start = S._nearWaiting && S._nearWaiting.get(el);
    if (!start) return false;
    S._nearWaiting.delete(el);
    S._near.unobserve(el);
    start();
    return true;
  }

  // Slide effects by schema value. The creative presets keep the slide being
  // left fully opaque and held behind (translateZ -1); only the slide coming
  // in moves or fades over it, so the section background never shows through.
  static effectOptions(effect) {
    const creative = {
      creative: {
        prev: { shadow: false, translate: ["-20%", 0, -1] },
        next: { translate: ["100%", 0, 0] },
      },
      fade_scale: {
        prev: { shadow: false, opacity: 1, scale: 1, translate: [0, 0, -1] },
        next: { shadow: false, opacity: 0, scale: 0.94, translate: [0, 0, 0] },
      },
      slide_push: {
        prev: { shadow: false, opacity: 1, translate: ["-22%", 0, -1] },
        next: { shadow: false, translate: ["100%", 0, 0] },
      },
      stack_up: {
        prev: { shadow: false, opacity: 1, scale: 1, translate: [0, 0, -1] },
        next: { shadow: false, opacity: 0, scale: 0.94, translate: [0, "18%", 0] },
      },
      slide_over: {
        prev: { shadow: false, opacity: 1, translate: [0, 0, -1] },
        next: { shadow: false, translate: ["100%", 0, 0] },
      },
      zoom_reveal: {
        prev: { shadow: false, opacity: 1, scale: 1, translate: [0, 0, -1] },
        next: { shadow: false, opacity: 0, scale: 1.12, translate: [0, 0, 0] },
      },
    };
    if (creative[effect]) return { effect: "creative", options: { creativeEffect: creative[effect] } };
    if (effect === "coverflow") return { effect, options: { coverflowEffect: { rotate: 30, stretch: 0, depth: 120, modifier: 1, slideShadows: false } } };
    if (effect === "cube") return { effect, options: { cubeEffect: { shadow: false, slideShadows: false, shadowOffset: 20, shadowScale: 0.94 } } };
    if (effect === "flip") return { effect, options: { flipEffect: { slideShadows: false, limitRotation: true } } };
    // Fade without cross-fade: the slide coming in fades over the one it
    // replaces, so the two are never both half transparent.
    if (effect === "fade") return { effect, options: { fadeEffect: { crossFade: false } } };
    return { effect: effect || "slide", options: {} };
  }

  initSlide() {
    if (this.classList.contains("slideshow")) { this.initSlideshow(); return; }
    if (this.globalSlide && !this.globalSlide.destroyed) return;
    const _this = this;
    var autoplaying = _this?.dataset.autoplay === "true";
    const loop = _this?.dataset.loop === "true";
    const itemDesktop = _this?.dataset.desktop ? _this?.dataset.desktop : 4;
    var itemTablet = _this?.dataset.tablet ? _this?.dataset.tablet : "";
    const itemMobile = _this?.dataset.mobile ? _this?.dataset.mobile : 1;
    const direction = _this?.dataset.direction
      ? _this?.dataset.direction
      : "horizontal";
    var autoplaySpeed = _this?.dataset.autoplaySpeed
      ? _this?.dataset.autoplaySpeed * 1000
      : 3000;
    var speed = _this?.dataset.speed ? _this?.dataset.speed : 400;
    // Topbar and testimonials: reduced motion disables rotation and slide movement.
    const reducedTopbarMotion = (_this.classList.contains("topbar-slider") || _this.classList.contains("testimonials-slider")) &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedTopbarMotion) {
      autoplaying = false;
      speed = 0;
    }
    const effect = _this?.dataset.effect ? _this?.dataset.effect : "slide";
    const row = _this?.dataset.row ? _this?.dataset.row : 1;
    var spacing = _this?.dataset.spacing ? _this?.dataset.spacing : 30;
    const progressbar = _this?.dataset.paginationProgressbar === "true";
    const autoItem = _this?.dataset.itemMobile === "true";
    const autoHeight = _this?.dataset.autoHeight === "true";
    const arrowCenterimage = _this?.dataset.arrowCenterimage
      ? _this?.dataset.arrowCenterimage
      : 0;
    spacing = Number(spacing);
    autoplaySpeed = Number(autoplaySpeed);
    speed = Number(speed);
    if (autoplaying) {
      autoplaying = {
        delay: autoplaySpeed,
        disableOnInteraction: false,
        pauseOnMouseEnter: true,
      };
    }
    if (!itemTablet) {
      if (itemDesktop < 2) {
        itemTablet = 1;
      } else if (itemDesktop < 3) {
        itemTablet = 2;
      } else {
        itemTablet = 3;
      }
    }
    if (direction == "vertical") {
      _this.style.maxHeight = _this.offsetHeight + "px";
    }
    const fx = SlideSection.effectOptions(effect);
    this.globalSlide = new Swiper(_this, {
      slidesPerView: autoItem ? "auto" : itemMobile,
      spaceBetween: spacing >= 15 ? 15 : spacing,
      autoplay: autoplaying,
      direction: direction,
      loop: loop,
      effect: fx.effect,
      ...fx.options,
      autoHeight: autoHeight,
      speed: speed,
      watchSlidesProgress: true,
      watchSlidesVisibility: true,
      grabCursor: true,
      grid: {
        rows: row,
        fill: "row",
      },
      navigation: {
        nextEl: (_this.classList.contains("topbar-slider") ? _this.parentElement : _this).querySelector(".swiper-button-next"),
        prevEl: (_this.classList.contains("topbar-slider") ? _this.parentElement : _this).querySelector(".swiper-button-prev"),
      },
      pagination: {
        clickable: true,
        el:
          _this.querySelector(".parent-pagination") ||
          _this.querySelector(".swiper-pagination"),
        type: progressbar ? "progressbar" : "bullets",
      },
      breakpoints: {
        768: {
          slidesPerView: itemTablet,
          spaceBetween: spacing >= 30 ? 30 : spacing,
          type: progressbar ? "progressbar" : "bullets",
          autoHeight: false,
        },
        1025: {
          slidesPerView: itemDesktop,
          spaceBetween: spacing,
          type: progressbar ? "progressbar" : "bullets",
          autoHeight: false,
        },
      },
      thumbs: {
        swiper: this.thumbnailSlide ? this.thumbnailSlide : null,
      },

      on: {
        init: function (e) {
          var sec__tiktok = _this.closest(".sec__tiktok-video");
          var slide_visibles = _this.querySelectorAll(
            ".swiper-slide:not(.swiper-slide-visible) motion-element:not([data-image]),motion-element.swiper-slide:not(.swiper-slide-visible)"
          );
          slide_visibles?.forEach((slide) => {
            if (slide && typeof slide.initialize === "function") {
              slide.initialize();
            }
          });
          e.autoplay.stop();
          if (_this?.dataset.autoplay === "true" && !reducedTopbarMotion) {
            _this._stopInView = Motion.inView(
              _this,
              async () => {
                e.autoplay.start();
              },
              { margin: "0px 0px -50px 0px" }
            );
          }

          if (sec__tiktok) {
            _this.initSecTiktok(sec__tiktok);
            window.addEventListener("resize", function () {
              setTimeout(() => {
                _this.initSecTiktok(sec__tiktok);
              }, 150);
            });
          }
          if (arrowCenterimage) {
            var items_slide = _this.querySelectorAll(
              ".product-item__media--ratio"
            );
            if (items_slide.length != 0) {
              var oH = [];
              items_slide.forEach((e) => {
                oH.push(e.offsetHeight / 2);
              });
              var max = Math.max(...oH);
              var arrowsOffset = "--arrows-offset-top: " + max + "px";
              if (_this.querySelectorAll(".swiper-arrow")) {
                _this.querySelectorAll(".swiper-arrow").forEach((arrow) => {
                  arrow.setAttribute("style", arrowsOffset);
                });
              }
            }
          }
        },
        realIndexChange: function () {
          _this.querySelectorAll(".swiper-slide motion-element:not([data-image])").forEach((slide) => {
            if (!slide.hasAttribute("hold")) slide.setAttribute("hold", true);
          });
        },
        slideChange: function () {
          const index_currentSlide = this.realIndex + 1;
          if (_this.closest(".sec__testimonials-single")) {
            const allDots = _this
              .closest(".sec__testimonials-single")
              .querySelectorAll(`single-item`);
            allDots.forEach((dot) => {
              dot.classList.remove("active");
            });
            _this
              .closest(".sec__testimonials-single")
              .querySelector(
                ".testimonials-author-image[data-position='" +
                  index_currentSlide +
                  "']"
              )
              .classList.add("active");
          }
        },
      },
    });
  }

  // ───────── Slideshow (sections/slideshow) ─────────
  // Each slide's words carry their state on the slide, as data-content:
  //   rest  - shown as they are, no entrance;
  //   enter - the entrance plays, once (it becomes rest when it is done);
  //   none  - hidden.
  // The first slide rests on landing. A slide reached by an arrow, a dot, the
  // keyboard or autoplay enters. Slides seen while a finger or the mouse drags
  // rest, so nothing hides and replays under the finger. A slide keeps its
  // state while it is still in view, and every slide but the active one is
  // cleared once the slider settles. One slide: no loop, arrows, dots, drag or
  // autoplay; it looks exactly like the first slide of many.
  initSlideshow() {
    if (this.globalSlide && !this.globalSlide.destroyed) return;
    const el = this;
    const d = el.dataset;
    const slideEls = el.querySelectorAll(":scope > .swiper-wrapper > .swiper-slide");
    if (!slideEls.length || typeof Swiper !== "function") return;
    const single = slideEls.length < 2;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const effect = d.effect || "slide";
    const speed = reduce ? 0 : Number(d.speed) || 700;
    const fx = SlideSection.effectOptions(effect);
    const actions = el.querySelector(":scope > .swiper-actions");
    const pagination = el.querySelector(":scope > .swiper-pagination");
    const autoplay = !single && !reduce && d.autoplay === "true";
    // Fade-type effects jumping across several slides (a dot click) would
    // flick through the ones between; those are hidden for that change.
    const skipBetween = ["fade", "fade_scale", "stack_up", "zoom_reveal"].includes(effect);
    el.classList.toggle("is-single", single);
    this._dragging = false;
    this._touching = false;
    this._pause = new Set(["offscreen"]);

    const swiper = this.globalSlide = new Swiper(el, {
      slidesPerView: 1,
      spaceBetween: Number(d.spacing) || 0,
      speed,
      loop: !single && d.loop !== "false",
      effect: fx.effect,
      ...fx.options,
      watchSlidesProgress: true,
      allowTouchMove: !single,
      grabCursor: !single,
      // The finger leads; vertical page scrolling keeps its native feel.
      threshold: 8,
      touchAngle: 35,
      resistanceRatio: 0.65,
      longSwipesRatio: 0.25,
      longSwipesMs: 250,
      followFinger: true,
      // Swiper's default: a mouse drag never starts a native picture drag or
      // a text selection. Touch scrolling is still the page's (touch-action).
      touchStartPreventDefault: true,
      navigation: !single && actions
        ? { nextEl: actions.querySelector(".swiper-button-next"), prevEl: actions.querySelector(".swiper-button-prev") }
        : { enabled: false },
      pagination: !single && pagination
        ? { el: pagination, clickable: true, type: "bullets" }
        : { enabled: false },
      autoplay: autoplay
        ? { delay: (Number(d.autoplaySpeed) || 5) * 1000, disableOnInteraction: false, pauseOnMouseEnter: false }
        : false,
      on: {
        init: (sw) => {
          const active = sw.slides[sw.activeIndex];
          if (active) active.setAttribute("data-content", "rest");
          this._shownSlide = active;
        },
        touchStart: () => {
          this._touching = true;
          this.pauseSlideshow("touch", true);
        },
        sliderFirstMove: (sw) => {
          this._dragging = true;
          el.classList.add("is-dragging", "is-moving");
          sw.slides.forEach((slide) => {
            if (!slide.hasAttribute("data-content")) slide.setAttribute("data-content", "rest");
          });
        },
        touchEnd: (sw) => {
          this._touching = false;
          this.pauseSlideshow("touch", false);
          clearTimeout(this._settleTimer);
          // A drag let go where it started has no transition to end.
          if (this._dragging) this._settleTimer = setTimeout(() => this.settleSlideshow(), sw.params.speed + 120);
        },
        slideChangeTransitionStart: (sw) => {
          const incoming = sw.slides[sw.activeIndex];
          const outgoing = this._shownSlide;
          if (sw.params.speed > 0) el.classList.add("is-moving");
          if (incoming && !incoming.hasAttribute("data-content")) {
            incoming.setAttribute("data-content", this._dragging ? "rest" : "enter");
          }
          if (skipBetween && !this._dragging && outgoing && incoming && outgoing !== incoming) {
            const from = sw.slides.indexOf(outgoing);
            const to = sw.activeIndex;
            if (from > -1) {
              sw.slides.forEach((slide, i) => {
                if (i > Math.min(from, to) && i < Math.max(from, to) && !slide.hasAttribute("data-content")) slide.setAttribute("data-skip", "");
              });
            }
          }
          this._shownSlide = incoming;
        },
        transitionEnd: () => this.settleSlideshow(),
      },
    });
    swiper.__materiaSwipe = true;
    this.pauseSlideshow();

    if (!this._wired) {
      this._wired = true;
      // An entrance that has finished rests, so nothing can replay it.
      el.addEventListener("animationend", (e) => {
        const slide = e.target.closest && e.target.closest(".swiper-slide");
        if (!slide || slide.getAttribute("data-content") !== "enter" || typeof slide.getAnimations !== "function") return;
        const running = slide.getAnimations({ subtree: true }).some((a) => {
          const end = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming().endTime : 0;
          return a.playState === "running" && end !== Infinity;
        });
        if (!running) slide.setAttribute("data-content", "rest");
      });
      el.addEventListener("keydown", (e) => {
        const sw = this.globalSlide;
        if (!sw || sw.destroyed || el.classList.contains("is-single") || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
        if (e.key === "ArrowLeft") { e.preventDefault(); sw.slidePrev(); }
        else if (e.key === "ArrowRight") { e.preventDefault(); sw.slideNext(); }
      });
      el.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") this.pauseSlideshow("hover", true); });
      el.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") this.pauseSlideshow("hover", false); });
      el.addEventListener("focusin", (e) => { if (e.target.matches && e.target.matches(":focus-visible")) this.pauseSlideshow("focus", true); });
      el.addEventListener("focusout", (e) => { if (!el.contains(e.relatedTarget)) this.pauseSlideshow("focus", false); });
    }
    if (autoplay) {
      this._onVisibility = () => this.pauseSlideshow("hidden", document.hidden);
      document.addEventListener("visibilitychange", this._onVisibility);
      this._onVisibility();
      if ("IntersectionObserver" in window) {
        this._viewObserver = new IntersectionObserver((entries) => {
          this.pauseSlideshow("offscreen", !entries[entries.length - 1].isIntersecting);
        }, { threshold: 0.25 });
        this._viewObserver.observe(el);
      } else {
        this.pauseSlideshow("offscreen", false);
      }
    }
    this.loadSlideshowVideos();
  }

  // Autoplay runs only with no reason to wait: hover, touch, keyboard focus,
  // off screen, a hidden tab or a slide picked in the builder.
  pauseSlideshow(reason, on) {
    const sw = this.globalSlide;
    if (reason) on ? this._pause.add(reason) : this._pause.delete(reason);
    if (!sw || sw.destroyed || !sw.autoplay || !sw.params.autoplay || !sw.params.autoplay.enabled) return;
    if (this._pause.size) { if (sw.autoplay.running) sw.autoplay.stop(); }
    else if (!sw.autoplay.running) sw.autoplay.start();
  }

  settleSlideshow() {
    const sw = this.globalSlide;
    if (!sw || sw.destroyed || sw.animating || this._touching) return;
    clearTimeout(this._settleTimer);
    this._dragging = false;
    this.classList.remove("is-dragging", "is-moving");
    const active = sw.slides[sw.activeIndex];
    sw.slides.forEach((slide) => {
      slide.removeAttribute("data-skip");
      if (slide !== active) slide.removeAttribute("data-content");
    });
    if (active && !active.hasAttribute("data-content")) active.setAttribute("data-content", "rest");
    this._shownSlide = active;
  }

  // The builder: a picked slide block is shown and autoplay waits for it.
  selectSlide(slide, selected) {
    const sw = this.globalSlide;
    this.pauseSlideshow("selected", selected);
    if (!selected || !slide || !sw || sw.destroyed) return;
    if (sw.params.loop) sw.slideToLoop(Number(slide.getAttribute("data-swiper-slide-index")) || 0);
    else if (sw.slides.indexOf(slide) > -1) sw.slideTo(sw.slides.indexOf(slide));
  }

  // The builder redraws a section in place: a slider whose slides changed
  // under it starts again on the new ones.
  refreshSlideshow() {
    const sw = this.globalSlide;
    const slides = [...this.querySelectorAll(":scope > .swiper-wrapper > .swiper-slide")];
    const stale = !sw || sw.destroyed || !this.classList.contains("swiper-initialized") ||
      slides.length !== sw.slides.length || slides.some((slide) => !sw.slides.includes(slide));
    if (!stale) return;
    this.stopSlideshow();
    this.initSlideshow();
  }

  stopSlideshow() {
    clearTimeout(this._settleTimer);
    this._viewObserver?.disconnect();
    this._viewObserver = null;
    if (this._onVisibility) document.removeEventListener("visibilitychange", this._onVisibility);
    this._onVisibility = null;
    if (this.globalSlide && !this.globalSlide.destroyed) this.globalSlide.destroy(true, true);
    this.classList.remove("is-dragging", "is-moving", "is-single");
    this.querySelectorAll(":scope > .swiper-wrapper > .swiper-slide").forEach((slide) => {
      slide.removeAttribute("data-content");
      slide.removeAttribute("data-skip");
    });
  }

  loadSlideshowVideos() {
    if (this._videoObserver || !this.querySelector(":is(video, iframe).slideshow[data-src]")) return;
    // The poster (or the slide's picture) is what the first screen paints; the
    // video itself starts after the page has loaded and gone quiet, so it
    // never takes the connection from the first picture, the styles or the
    // scripts.
    const start = () => this.querySelectorAll(":is(video, iframe)[data-src]").forEach((video) => {
      video.src = video.dataset.src;
      video.removeAttribute("data-src");
    });
    const load = () => {
      const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
      const later = () => idle(start, { timeout: 1500 });
      if (document.readyState === "complete") later();
      else window.addEventListener("load", later, { once: true });
    };
    if (!("IntersectionObserver" in window)) { load(); return; }
    this._videoObserver = new IntersectionObserver((entries, observer) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      load();
    }, { rootMargin: "0px 0px 200px 0px" });
    this._videoObserver.observe(this);
  }

  // A slideshow redrawn by the builder is a new element; the old one stops its
  // Swiper (autoplay timer, listeners) here. Moved, not removed: it starts again.
  disconnectedCallback() {
    if (this.classList.contains("slideshow")) { this.stopSlideshow(); return; }
    // Every other slider (product carousels, testimonials, logos) stops too:
    // a Swiper left running keeps its document listeners and autoplay timer,
    // and each redraw in the builder used to add another set. Checked a frame
    // later, so an element that is only moved keeps its slider.
    requestAnimationFrame(() => {
      if (!this.isConnected && SlideSection._nearWaiting && SlideSection._nearWaiting.delete(this)) {
        SlideSection._near.unobserve(this);
        this._nearDropped = true;
      }
      if (this.isConnected || !this.globalSlide || this.globalSlide.destroyed) return;
      try { this.globalSlide.destroy(true, false); } catch (e) {}
    });
  }

  connectedCallback() {
    if (!this.classList.contains("slideshow")) {
      if (this.globalSlide && this.globalSlide.destroyed && typeof this.initSlide === "function") this.initSlide();
      else if (this._nearDropped) { this._nearDropped = false; this.init(); }
      return;
    }
    if (!this.globalSlide || this.globalSlide.destroyed) this.initSlideshow();
  }

  initSecTiktok(sec) {
    sec.querySelectorAll(".swiper-slide").forEach((arrow) => {
      const tiktok = arrow.querySelector(".section_tiktok-image");
      let width = "--item-width: " + arrow.offsetWidth;
      tiktok.setAttribute("style", width);
    });
  }
}
customElements.define("slide-section", SlideSection);
// Other sliders (the product gallery in theme.js) wait for the viewport the same way.
window.MateriaNearView = { when: (el, start) => SlideSection.whenNear(el, start), now: (el) => SlideSection.startNow(el) };
// Builder events reach the slideshow they belong to.
["shopify:block:select", "shopify:block:deselect"].forEach((type) => {
  document.addEventListener(type, (event) => {
    const target = event.target;
    const slider = target && target.closest ? target.closest("slide-section.slideshow") : null;
    if (slider && typeof slider.selectSlide === "function") slider.selectSlide(target.closest(".swiper-slide"), type === "shopify:block:select");
  });
});
// Builder: a block picked in the sidebar that sits off screen in a side-scrolling row or a
// carousel (cards, reviews, logos, pricing on phones) is scrolled into view, so the
// merchant sees what they are editing. Slideshows above handle their own slides.
document.addEventListener("shopify:block:select", (event) => {
  const el = event.target;
  if (!el || !el.getBoundingClientRect || el.closest("slide-section.slideshow")) return;
  setTimeout(() => {
    const vw = document.documentElement.clientWidth;
    const r = el.getBoundingClientRect();
    if (!r.width || (r.left >= -1 && r.right <= vw + 1)) return;
    const slide = el.closest(".swiper-slide");
    const sw = slide && slide.closest(".swiper");
    if (sw && sw.swiper && !sw.swiper.destroyed) {
      const s = sw.swiper;
      const i = slide.dataset.swiperSlideIndex;
      if (s.params.loop && i != null && s.slideToLoop) s.slideToLoop(+i);
      else s.slideTo(Array.prototype.indexOf.call(slide.parentElement.children, slide));
      return;
    }
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const ox = getComputedStyle(a).overflowX;
      if ((ox === "auto" || ox === "scroll") && a.scrollWidth > a.clientWidth + 1) {
        const ar = a.getBoundingClientRect();
        a.scrollTo({ left: a.scrollLeft + (r.left - ar.left) - (ar.width - r.width) / 2, behavior: "smooth" });
        return;
      }
    }
  }, 60);
});
// Builder: picking a collapsible block (collapsible row, FAQ, size table, info box, trust
// panel...) opens it, so the text being edited is on screen; deselecting closes it again
// unless the merchant opened it by hand meanwhile. Only a block's own first disclosure.
document.addEventListener("shopify:block:select", (event) => {
  const el = event.target;
  if (!el || !el.querySelector) return;
  const d = el.matches("details") ? el : el.querySelector("details");
  if (!d || d.open || d.closest("[data-mt-editor-keep]")) return;
  const summary = d.querySelector(":scope > summary");
  // Through the summary, so an animated accordion opens the way a click opens it.
  if (summary) summary.click();
  else d.open = true;
  d.dataset.mtEditorOpened = "";
});
document.addEventListener("shopify:block:deselect", (event) => {
  const el = event.target;
  if (!el || !el.querySelectorAll) return;
  const list = el.matches("details[data-mt-editor-opened]") ? [el] : el.querySelectorAll("details[data-mt-editor-opened]");
  list.forEach((d) => {
    delete d.dataset.mtEditorOpened;
    if (!d.open) return;
    const summary = d.querySelector(":scope > summary");
    if (summary) summary.click();
    else d.open = false;
  });
});
document.addEventListener("storelib:section-load", (event) => {
  const root = event.target;
  if (!root || root.nodeType !== 1) return;
  const sliders = root.matches("slide-section.slideshow") ? [root] : root.querySelectorAll("slide-section.slideshow");
  sliders.forEach((slider) => typeof slider.refreshSlideshow === "function" && slider.refreshSlideshow());
});

class PopupBase extends HTMLElement {
  constructor() {
    super();
    this.customClass = this.dataset.customClass;
    this.modal = null;
  }

  initPopup(content, text, customClass) {
    const _this = this;
    /* A light popup (this.lightOpen, the quick view) writes nothing on
       <html> or <body>: a class or a style there restyles the whole page,
       which on a store page is a long frame (25 to 100ms measured), so the
       dialog stalled as it opened and closed. Its scroll lock is its own:
       the wheel and touch scroll on the backdrop, and past the ends of the
       dialog's own scrolling, are held (overscroll-behavior does the rest). */
    const light = !!this.lightOpen;
    const lock = () => {
      document.documentElement.classList.add("open-popup");
      root.style.setProperty("padding-right", getScrollBarWidth.init() + "px");
    };
    const unlock = () => {
      document.documentElement.classList.remove("open-popup");
      root.style.removeProperty("padding-right");
    };
    this.modal = new tingle.modal({
      footer: false,
      stickyFooter: false,
      lightOpen: light,
      closeMethods: ["overlay", "button", "escape"],
      cssClass: [this.customClass || customClass],
      onOpen: function () {
        document.dispatchEvent(new CustomEvent("modal:opened"));
        if (light) {
          const wrap = this.modal;
          const hold = (e) => {
            if (e.target && e.target.closest && e.target.closest(".qv__track")) return;
            const scroller = e.target && e.target.closest && e.target.closest(".qv__info, .qv, .tingle-modal-box__content");
            if (scroller && scroller.scrollHeight > scroller.clientHeight + 1) {
              // Past either end the scroll would go on to the page behind.
              const dy = e.type === "wheel" ? e.deltaY : e.touches && e.touches[0] ? startY - e.touches[0].clientY : 0;
              const top = scroller.scrollTop <= 0, end = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
              if (!((dy < 0 && top && e.type === "wheel") || (dy > 0 && end))) return;
            }
            if (e.cancelable) e.preventDefault();
          };
          let startY = 0;
          wrap.addEventListener("touchstart", (e) => { if (e.touches[0]) startY = e.touches[0].clientY; }, { passive: true });
          wrap.addEventListener("wheel", hold, { passive: false });
          wrap.addEventListener("touchmove", hold, { passive: false });
        } else {
          lock();
        }
        const video = this.modalBox.querySelector("video");
        if (!video) return;
        video.play();
        if (this.modal.classList.contains("shopable-video")) {
          video.muted = false;
        }
      },
      onClose: function () {
        document.dispatchEvent(new CustomEvent("modal:closed"));
        document.documentElement.classList.remove("open-popup");
        root.style.removeProperty("padding-right");
      },
      beforeClose: function () {
        _this.onCloseEvent();
        if (!light) unlock();
        return true;
      },
    });
    this.modal.setHeader = function (content) {
      let popup_content = this.modalBoxContent;
      let popup_header = document.createElement("div");
      popup_header.classList.add("tingle-modal-box__header");
      popup_header.innerHTML = content;
      let parentElement = popup_content.parentNode;
      parentElement.insertBefore(popup_header, popup_content);
    };
    if (text) {
      this.modal.setHeader(text);
    }

    this.modal.setContent(content);
    // The cart's "edit item" popup is styled by .mt-quick-edit (cart-drawer.css,
    // minicart.css) rather than by .tingle-modal-box:has(#product-form-quick-edit) …,
    // whose :has() on an ancestor made every DOM change restyle the page's svgs.
    try { this.modal.modalBox?.classList.toggle("mt-quick-edit", !!this.modal.modalBox.querySelector("#product-form-quick-edit")); } catch (e) {}
    this.modal.open();
  }

  onClose() {
    this.modal.close();
  }
  onCloseEvent() {}
}

class SwatchInit extends HTMLElement {
  constructor() {
    super();
    this.options = null;
    this.init();
  }

  init() {
    const _this = this;
    this.querySelectorAll(".product__color-swatches--js").forEach((btn) => {
      _this.checkSwatches(btn);
    });
  }
  checkSwatches(e) {
    const previewType = e.closest('[data-swatch-override]')?.dataset.swatchOverride || window.__materiaSwatchSettings?.swatch_item_type;
    if (previewType && e.hasAttribute('data-color')) {
      e.dataset.swatchType = previewType;
      e.classList.remove('color_swatches','variant_images');
      e.classList.add(previewType);
    }
    const { color, image, customValue, swatchType, optionSwatchValue } =
      e.dataset;
    // Custom colour rules use !important. They must not mask the variant's
    // photograph after switching away from colour mode.
    if (swatchType === 'variant_images' && image && customValue) e.classList.remove(customValue);
    if (color) {
      if (swatchType != "variant_images") {
        if (!optionSwatchValue) {
          const cssColor = this.checkColor(color) ? color : color.replace(/[-\s]/g, '');
          if (this.checkColor(cssColor)) {
            e.style.backgroundColor = cssColor;
            if (customValue) e.classList.add(customValue);
          } else {
            if (customValue) e.classList.add(customValue);
            if (image) {
              e.classList.add("color__" + color.replace(" ", "-"));
              e.style.backgroundColor = null;
              e.style.backgroundImage = "url('" + image + "')";
              e.style.backgroundSize = "cover";
              e.style.backgroundRepeat = "no-repeat";
            }
          }
        } else {
          e.style.setProperty("--swatch--background", optionSwatchValue);
        }
      } else {
        // Variant images: the variant's own picture first, then the
        // option's swatch, then the colour by name.
        if (image || !optionSwatchValue) {
          if (image) {
            e.classList.add("color__" + color.replace(" ", "-"));
            e.style.backgroundColor = null;
            e.style.backgroundImage = "url('" + image + "')";
            e.style.backgroundSize = "cover";
            e.style.backgroundRepeat = "no-repeat";
          } else if (this.checkColor(color)) {
            e.style.backgroundColor = color;
            if (customValue) e.classList.add(customValue);
          } else {
            if (customValue) e.classList.add(customValue);
          }
        } else {
          e.style.setProperty("--swatch--background", optionSwatchValue);
        }
      }
    }
  }
  // Theme settings > Variant swatches > Display style, live in the builder.
  refreshSwatches(type) {
    this.querySelectorAll(".product__color-swatches--js").forEach((btn) => {
      if (!btn.hasAttribute('data-color')) return;
      btn.classList.remove("color_swatches", "variant_images");
      btn.classList.add(type);
      btn.dataset.swatchType = type;
      ["background-color", "background-image", "background-size", "background-repeat", "--swatch--background"].forEach((p) => btn.style.removeProperty(p));
      this.checkSwatches(btn);
    });
  }
  checkColor(strColor) {
    var s = new Option().style;
    s.color = strColor;
    return s.color == strColor;
  }
  updateOptions() {
    this.options = Array.from(
      this.querySelectorAll(".product__color-swatches--js.active"),
      (select) => select.getAttribute("data-value")
    );
    this.variantData.find((variant) => {
      if (this.options.length == 1) {
        const variantOptions = {
          1: variant.option1,
          2: variant.option2,
          3: variant.option3,
        };
        if (variantOptions[this.position_swatch] === this.options[0]) {
          this.options = variant.options;
        }
      }
    });
  }
  updateMasterId(variantData) {
    return (this.currentVariant = variantData.find((variant) => {
      return !variant.options
        .map((option, index) => {
          return this.options[index] === option;
        })
        .includes(false);
    }));
  }
}

// js for 3d product - not done yet
class DeferredMedia extends HTMLElement {
  constructor() {
    super();
    const poster = this.querySelector('[id^="Deferred-Poster-"]');
    if (!poster) return;
    poster.addEventListener("click", this.loadContent.bind(this));
  }

  loadContent(focus = true) {
    window.pauseAllMedia();
    if (!this.getAttribute("loaded")) {
      const content = document.createElement("div");
      content.appendChild(
        this.querySelector("template").content.firstElementChild.cloneNode(true)
      );

      this.setAttribute("loaded", true);
      const deferredElement = this.appendChild(
        content.querySelector("video, model-viewer, iframe")
      );
      if (focus) deferredElement.focus();
      if (
        deferredElement.nodeName == "VIDEO" &&
        deferredElement.getAttribute("autoplay")
      ) {
        deferredElement.play();
      }
    }
  }
}

function handleErrorMessagePopup(errorMessage = false) {
  const url = `${window.location.pathname}?section_id=form-message`;
  fetch(url)
    .then((response) => response.text())
    .then((responseText) => {
      const html = new DOMParser().parseFromString(responseText, "text/html");
      const elementErrorMessage = html.querySelector(
        ".product-form__error-message-wrapper"
      );
      const elementMessage = elementErrorMessage.querySelector(
        ".product-form__error-message"
      );
      elementMessage.textContent = errorMessage;
      showToast(elementErrorMessage.innerHTML, 5000, "modal-error");
    })
    .catch(() => {
      // Offline or slow: the message still shows, in a plain toast.
      if (!errorMessage) return;
      const text = document.createElement("span");
      text.textContent = errorMessage;
      showToast(text.outerHTML, 5000, "modal-error");
    });
}

function showToast(message, duration = 3000, customClass = "") {
  let toastContainer = document.getElementById("toast-container");
  if (!toastContainer) {
    toastContainer = document.createElement("div");
    toastContainer.id = "toast-container";
    document.body.appendChild(toastContainer);
  }

  const toast = document.createElement("div");
  toast.className = `toast show ${customClass}`;
  toast.innerHTML = message;
  toastContainer.appendChild(toast);

  Motion.animate(
    toast,
    {
      opacity: [0, 1],
      scale: [0.3, 1],
    },
    {
      duration: 0.3,
      easing: "ease-out",
    }
  );

  setTimeout(() => {
    closeToast(toast);
  }, duration);
}

function closeToast(toast) {
  Motion.animate(
    toast,
    { opacity: 0, scale: 0.5 },
    { duration: 0.2, easing: "ease-in" }
  ).then(() => {
    toast.remove();
  });
}

class SlideLazyLoad {
  constructor(e) {
    (this.triggerEventsJs = e),
      (this.eventOptionsJs = { passive: !0 }),
      (this.userEventListenerJs = this.triggerListenerJs.bind(this)),
      (this.delayedScriptsJs = { normal: [], async: [], defer: [] });
  }
  triggerListenerJs() {
    this._removeUserInteractionListenerJs(this),
      "loading" === document.readyState
        ? document.addEventListener(
            "DOMContentLoaded",
            this._loadEverythingReadyNow.bind(this)
          )
        : this._loadEverythingReadyNow();
  }
  _removeUserInteractionListenerJs(e) {
    this.triggerEventsJs.forEach((t) =>
      window.removeEventListener(t, e.userEventListenerJs, e.eventOptionsJs)
    );
  }
  _addUserInteractionListenerJs(e) {
    this.triggerEventsJs.forEach((t) =>
      window.addEventListener(t, e.userEventListenerJs, e.eventOptionsJs)
    );
  }
  _preloadAllScriptsJs() {
    document.body.classList.add("swiper-lazy");
    document.body.classList.add("review-lazy");
    const loadingSwiper = document.querySelectorAll(
      ".lazy-loading-swiper-after"
    );
    loadingSwiper.forEach((el) => {
      el.classList.remove("lazy-loading-swiper-after");
      this.initSlide(el);
    });
    const reviewProduct = document.querySelectorAll(".review-product-added");
    reviewProduct.forEach((el) => {
      el.classList.remove("review-product-added");
      el.innerHTML = el.querySelector(".product-review-json").innerHTML;
      el.classList.remove("inline-loading");
    });
  }

  initSlide(el) {
    const _this = el;
    var autoplaying = _this?.dataset.autoplay === "true";
    const loop = _this?.dataset.loop === "true";
    const itemDesktop = _this?.dataset.desktop ? _this?.dataset.desktop : 4;
    var itemTablet = _this?.dataset.tablet ? _this?.dataset.tablet : "";
    const itemMobile = _this?.dataset.mobile ? _this?.dataset.mobile : 1;
    const direction = _this?.dataset.direction
      ? _this?.dataset.direction
      : "horizontal";
    var autoplaySpeed = _this?.dataset.autoplaySpeed
      ? _this?.dataset.autoplaySpeed * 1000
      : 3000;
    var speed = _this?.dataset.speed ? _this?.dataset.speed : 400;
    const effect = _this?.dataset.effect ? _this?.dataset.effect : "slide";
    const row = _this?.dataset.row ? _this?.dataset.row : 1;
    var spacing = _this?.dataset.spacing ? _this?.dataset.spacing : 30;
    const progressbar = _this?.dataset.paginationProgressbar === "true";
    const autoItem = _this?.dataset.itemMobile === "true";
    const arrowCenterimage = _this?.dataset.arrowCenterimage
      ? _this?.dataset.arrowCenterimage
      : 0;
    spacing = Number(spacing);
    autoplaySpeed = Number(autoplaySpeed);
    speed = Number(speed);
    if (autoplaying) {
      autoplaying = {
        delay: autoplaySpeed,
        disableOnInteraction: false,
        pauseOnMouseEnter: true,
      };
    }
    if (!itemTablet) {
      if (itemDesktop < 2) {
        itemTablet = 1;
      } else if (itemDesktop < 3) {
        itemTablet = 2;
      } else {
        itemTablet = 3;
      }
    }
    if (direction == "vertical") {
      _this.style.maxHeight = _this.offsetHeight + "px";
    }
    _this.globalSlide = new Swiper(el, {
      slidesPerView: autoItem ? "auto" : itemMobile,
      spaceBetween: spacing >= 15 ? 15 : spacing,
      autoplay: autoplaying,
      direction: direction,
      loop: loop,
      effect: effect,
      speed: speed,
      watchSlidesProgress: true,
      watchSlidesVisibility: true,
      grid: {
        rows: row,
        fill: "row",
      },
      navigation: {
        nextEl: _this.querySelector(".swiper-button-next"),
        prevEl: _this.querySelector(".swiper-button-prev"),
      },
      pagination: {
        clickable: true,
        el:
          _this.querySelector(".parent-pagination") ||
          _this.querySelector(".swiper-pagination"),
        type: progressbar ? "progressbar" : "bullets",
      },
      breakpoints: {
        768: {
          slidesPerView: itemTablet,
          spaceBetween: spacing >= 30 ? 30 : spacing,
          pagination: {
            type: progressbar ? "progressbar" : "bullets",
          },
        },
        1025: {
          slidesPerView: itemDesktop,
          spaceBetween: spacing,
          pagination: {
            type: progressbar ? "progressbar" : "bullets",
          },
        },
      },
      thumbs: {
        swiper: this.thumbnailSlide ? this.thumbnailSlide : null,
      },

      on: {
        init: function (e) {
          var slide_visibles = _this.querySelectorAll(
            ".swiper-slide:not(.swiper-slide-visible) motion-element:not([data-image]),motion-element.swiper-slide:not(.swiper-slide-visible)"
          );
          slide_visibles?.forEach((slide) => {
            slide?.initialize();
          });
          e.autoplay.stop();
          if (_this?.dataset.autoplay === "true") {
            Motion.inView(
              _this,
              async () => {
                e.autoplay.start();
              },
              { margin: "0px 0px -50px 0px" }
            );
          }
          var sec__tiktok = _this.closest(".sec__tiktok-video");
          if (sec__tiktok) {
            _this.initSecTiktok(sec__tiktok);
            window.addEventListener("resize", function () {
              setTimeout(() => {
                _this.initSecTiktok(sec__tiktok);
              }, 150);
            });
          }
          if (arrowCenterimage) {
            var items_slide = _this.querySelectorAll(
              ".product-item__media--ratio"
            );
            if (items_slide.length != 0) {
              var oH = [];
              items_slide.forEach((e) => {
                oH.push(e.offsetHeight / 2);
              });
              var max = Math.max(...oH);
              var arrowsOffset = "--arrows-offset-top: " + max + "px";
              if (_this.querySelectorAll(".swiper-arrow")) {
                _this.querySelectorAll(".swiper-arrow").forEach((arrow) => {
                  arrow.setAttribute("style", arrowsOffset);
                });
              }
            }
          }
        },
        realIndexChange: function (swiper) {
          var slide_visibles = _this.querySelectorAll(
            ".swiper-slide motion-element:not([data-image])"
          );
          slide_visibles?.forEach((slide) => {
            if (!slide.hasAttribute("hold")) {
              slide?.setAttribute("hold", true);
            }
          });
        },
        slideChange: function () {
          const index_currentSlide = this.realIndex + 1;
          if (_this.closest(".sec__testimonials-single")) {
            const allDots = _this
              .closest(".sec__testimonials-single")
              .querySelectorAll(`single-item`);
            allDots.forEach((dot) => {
              dot.classList.remove("active");
            });
            _this
              .closest(".sec__testimonials-single")
              .querySelector(
                ".testimonials-author-image[data-position='" +
                  index_currentSlide +
                  "']"
              )
              .classList.add("active");
          }
        },
      },
    });
  }

  async _loadEverythingReadyNow() {
    this._preloadAllScriptsJs(),
      await this._loadScriptsFromListJs(this.delayedScriptsJs.normal),
      await this._loadScriptsFromListJs(this.delayedScriptsJs.defer),
      await this._loadScriptsFromListJs(this.delayedScriptsJs.async),
      await this._triggerDOMContentLoadedJs(),
      await this._triggerWindowLoadJs(),
      window.dispatchEvent(new Event("materiaspeed-allScriptsLoaded"));
  }
  async _loadScriptsFromListJs(e) {
    const t = e.shift();
    return t
      ? (await this._transformScript(t), this._loadScriptsFromListJs(e))
      : Promise.resolve();
  }
  async _transformScript(e) {
    return (
      await this._requestAnimFrame(),
      new Promise((t) => {
        const s = document.createElement("script");
        let n;
        [...e.attributes].forEach((e) => {
          let t = e.nodeName;
          "type" !== t &&
            ("data-materialazy-type" === t && ((t = "type"), (n = e.nodeValue)),
            s.setAttribute(t, e.nodeValue));
        }),
          e.hasAttribute("src")
            ? (s.addEventListener("load", t), s.addEventListener("error", t))
            : ((s.text = e.text), t()),
          e.parentNode.replaceChild(s, e);
      })
    );
  }
  async _triggerDOMContentLoadedJs() {
    (this.domReadyFired = !0),
      await this._requestAnimFrame(),
      document.dispatchEvent(new Event("materiaspeed-DOMContentLoaded")),
      await this._requestAnimFrame(),
      window.dispatchEvent(new Event("materiaspeed-DOMContentLoaded")),
      await this._requestAnimFrame(),
      document.dispatchEvent(new Event("materiaspeed-readystatechange")),
      await this._requestAnimFrame(),
      document.materiaonreadystatechange && document.materiaonreadystatechange();
  }
  async _triggerWindowLoadJs() {
    await this._requestAnimFrame(),
      window.dispatchEvent(new Event("materiaspeed-load")),
      await this._requestAnimFrame(),
      window.materiaonload && window.materiaonload(),
      await this._requestAnimFrame(),
      window.dispatchEvent(new Event("materiaspeed-pageshow")),
      await this._requestAnimFrame(),
      window.materiaonpageshow && window.materiaonpageshow();
  }
  async _requestAnimFrame() {
    return new Promise((e) => requestAnimationFrame(e));
  }
  static run() {
    const e = new SlideLazyLoad([
      "keydown",
      "mousemove",
      "touchmove",
      "touchstart",
      "touchend",
      "wheel",
    ]);
    e._addUserInteractionListenerJs(e);
  }
}
SlideLazyLoad.run();

// js for copy button
class CopyButton extends HTMLElement {
  constructor() {
    super();
    this.content = this.dataset.content;
    this.init();
  }
  init() {
    if (this.content) {
      this.addEventListener("click", this.onClick.bind(this));
    }
  }
  onClick() {
    navigator.clipboard.writeText(this.content);
    this.classList.add("copied");
  }
  updateUrl(newContent) {
    this.content = newContent;
  }
}
customElements.define("copy-button", CopyButton);

/* Theme settings > Variant swatches, live in the builder: Display style
   redraws every swatch, Maximum swatches shows or folds the extra ones
   behind "+N" on product cards. */
(function () {
  if (window.__materiaSwatchLive) return;
  window.__materiaSwatchLive = true;
  function limit(value) {
    var max = value === "default" ? Infinity : parseInt(value, 10) || Infinity;
    document.querySelectorAll("variant-radios.product__color-swatches").forEach(function (group) {
      var items = group.querySelectorAll(".product__color-swatches--js");
      var more = group.querySelector(".show_color_swatch");
      items.forEach(function (btn, i) {
        var hide = i >= max;
        btn.classList.toggle("hidden", hide);
        btn.classList.toggle("opacity-0", hide);
      });
      var left = items.length - max;
      if (left > 0) {
        if (!more) {
          more = document.createElement("span");
          more.className = "show_color_swatch pointer";
          more.addEventListener("click", function () {
            more.classList.add("hidden");
            group.querySelectorAll(".product__color-swatches--js.hidden").forEach(function (btn) {
              btn.classList.remove("hidden", "opacity-0");
            });
          });
          group.appendChild(more);
        }
        more.textContent = " + " + left + " ";
        more.classList.remove("hidden");
      } else if (more) {
        more.remove();
      }
    });
  }
  const state = (window.__materiaSwatchSettings ||= {});
  let frame = 0, full = false;
  const scopes = new Set();
  function schedule(scope) {
    if (scope === document) full = true;
    else if (scope?.querySelectorAll) scopes.add(scope);
    if (frame) return;
    frame = requestAnimationFrame(function () {
      frame = 0;
      const roots = full ? [document] : [...scopes];
      full = false; scopes.clear();
      const readyHosts = new Set();
      roots.forEach(root => {
        const buttons = [...root.querySelectorAll('.product__color-swatches--js')];
        if (root.matches?.('.product__color-swatches--js')) buttons.push(root);
        buttons.forEach(button => {
          let host = button.parentElement;
          while (host && typeof host.refreshSwatches !== 'function') host = host.parentElement;
          if (host) readyHosts.add(host);
        });
      });
      if (state.swatch_item_type) readyHosts.forEach(host => host.refreshSwatches(state.swatch_item_type));
      if (state.limit_color != null) limit(String(state.limit_color));
    });
  }
  document.addEventListener("storelib:settings-change", function (event) {
    var s = (event.detail && event.detail.settings) || {};
    if (event.detail?.section) return;
    let changed = false;
    if (['color_swatches','variant_images'].includes(s.swatch_item_type)) { state.swatch_item_type = s.swatch_item_type; changed = true; }
    if (Object.prototype.hasOwnProperty.call(s, 'limit_color')) { state.limit_color = s.limit_color; changed = true; }
    if (changed) schedule(document);
  });
  ['storelib:section-load','shopify:section:load'].forEach(name => document.addEventListener(name, event => {
    if (Object.keys(state).length) schedule(event.target?.nodeType === 1 ? event.target : document);
  }));
  new MutationObserver(records => {
    if (!Object.keys(state).length) return;
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeType === 1 && (node.matches?.('.product__color-swatches--js') || node.querySelector?.('.product__color-swatches--js'))) schedule(node);
    }
  }).observe(document.documentElement, {childList:true,subtree:true});
})();

/* Product cards: a variant with a minimum order quantity (the platform's quantity rules, B2B) is added at that minimum.
   The card's hidden quantity follows the chosen variant when a swatch changes the id. */
document.addEventListener('change', (e) => {
  const input = e.target;
  if (!input || !input.matches || !input.matches('input[name="id"], select[name="id"]') || !input.form) return;
  const qty = input.form.querySelector('input[name="quantity"][data-qty-mins]');
  if (!qty) return;
  let mins = {};
  try { mins = JSON.parse(qty.dataset.qtyMins || '{}'); } catch (_) {}
  qty.value = mins[input.value] || 1;
}, true);

/* Keyboard access to sideways scrolling rows (WCAG 2.1.1). A row that scrolls but holds nothing a
   keyboard can reach (review cards, logo strips, guarantee pills) gets tabindex="0", so arrow keys
   scroll it once it has focus. Rows with their own links or buttons are left as they are. Runs when
   the browser is idle, and again after a section is redrawn or the window is resized. */
(() => {
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), summary, [contenteditable="true"]';
  const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 300));
  function scan(scope) {
    const root = scope && scope.querySelectorAll ? scope : document.getElementById('MainContent') || document.body;
    if (!root) return;
    const candidates = [];
    // Cheapest tests first. Only an element with children whose style lets it scroll sideways
    // can be a scrolling row: that is a style read, not a layout. Sizes are read only for those
    // few, so rows in sections the browser has not laid out yet are not forced to lay out.
    for (const el of root.querySelectorAll('*')) {
      if (!el.firstElementChild || el.hasAttribute('data-mt-kbd-scroll') || el.hasAttribute('tabindex')) continue;
      const ox = getComputedStyle(el).overflowX;
      if (ox !== 'auto' && ox !== 'scroll') continue;
      if (el.closest('[aria-hidden="true"], [inert], [hidden]')) continue;
      candidates.push(el);
    }
    candidates.forEach((el) => {
      if (!el.clientWidth || el.scrollWidth <= el.clientWidth + 1) return;
      if (el.querySelector(FOCUSABLE)) return;
      el.setAttribute('tabindex', '0');
      el.setAttribute('data-mt-kbd-scroll', '');
      if (!el.hasAttribute('role') && !el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby')) {
        const section = el.closest('.shopify-section');
        const heading = section && section.querySelector('h1, h2, h3');
        if (heading && heading.textContent.trim()) {
          if (!heading.id) heading.id = 'mt-kbd-h-' + Math.random().toString(36).slice(2, 8);
          el.setAttribute('role', 'region');
          el.setAttribute('aria-labelledby', heading.id);
        }
      }
    });
  }
  const run = (scope) => idle(() => scan(scope));
  /* Each section is scanned once it comes near the screen, so the pass never forces the browser to
     lay out sections it is still skipping (content-visibility) and the cost is spread out. */
  const seen = new Set();
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      io.unobserve(entry.target);
      seen.add(entry.target);
      run(entry.target);
    });
  }, { rootMargin: '300px 0px' }) : null;
  const start = () => {
    const main = document.getElementById('MainContent') || document.body;
    const sections = main ? main.querySelectorAll('.shopify-section') : [];
    if (!io || !sections.length) return run();
    sections.forEach((section) => io.observe(section));
  };
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
  document.addEventListener('shopify:section:load', (e) => run(e.target));
  let t = 0;
  window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { if (io) seen.forEach((s) => run(s)); else run(); }, 400); }, { passive: true });
})();
