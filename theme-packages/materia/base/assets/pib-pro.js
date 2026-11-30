/* Materia Themes. Behaviour for the product blocks in snippets/pib-pro:
   sale countdown, gift callout cart progress and the story video viewer. */
(() => {
  if (window.MateriaPibPro) return;
  window.MateriaPibPro = true;
  const editor = () => !!(window.Shopify && window.Shopify.designMode);
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad = (n) => String(Math.max(0, n)).padStart(2, '0');

  /* ---------- Sale countdown ---------- */
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  function tzIso(tz) { const m = /^([+-])(\d{2})(\d{2})$/.exec(tz || ''); return m ? `${m[1]}${m[2]}:${m[3]}` : 'Z'; }
  function endOf(el) {
    const mode = el.dataset.mode, tz = tzIso(el.dataset.tz), now = Date.now();
    if (mode === 'evergreen') {
      const key = 'mt-pp-cd-' + el.dataset.key, mins = Math.max(1, Number(el.dataset.minutes) || 30);
      let end = Number(store.get(key));
      if (!end || end < now) { end = now + mins * 60000; store.set(key, String(end)); }
      return end;
    }
    if (mode === 'daily') {
      const [h, m] = (el.dataset.daily || '23:59').split(':').map(Number);
      const offMin = (() => { const x = /^([+-])(\d{2}):(\d{2})$/.exec(tz); return x ? (x[1] === '-' ? -1 : 1) * (Number(x[2]) * 60 + Number(x[3])) : 0; })();
      const storeNow = new Date(now + offMin * 60000);
      let end = Date.UTC(storeNow.getUTCFullYear(), storeNow.getUTCMonth(), storeNow.getUTCDate(), h || 0, m || 0) - offMin * 60000;
      if (end <= now) end += 86400000;
      return end;
    }
    const raw = (el.dataset.end || '').trim().replace(' ', 'T');
    const iso = /T\d{2}:\d{2}$/.test(raw) ? raw + ':00' : (/^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw + 'T23:59:59' : raw);
    const t = Date.parse(iso + tz);
    return isNaN(t) ? Date.parse(raw) : t;
  }
  function initCountdown(el) {
    if (el._ppCd) return;
    el._ppCd = true;
    let end = endOf(el);
    const units = [...el.querySelectorAll('.pp-cd__unit')];
    const ended = el.querySelector('.pp-cd__ended');
    const showDays = units.some((u) => u.dataset.u === 'd');
    const tick = () => {
      if (!el.isConnected) { clearInterval(timer); return; }
      let left = Math.max(0, end - Date.now());
      if (!left && el.dataset.mode !== 'date') { end = endOf(el); left = Math.max(0, end - Date.now()); }
      const s = Math.floor(left / 1000);
      const v = { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 };
      if (!showDays) v.h = Math.floor(s / 3600);
      units.forEach((u) => {
        const n = v[u.dataset.u];
        const num = u.querySelector('.pp-cd__num');
        const txt = pad(n);
        if (num.textContent !== txt) num.textContent = txt;
        const max = Number(u.dataset.max) || 60;
        u.style.setProperty('--o', String(100 - Math.min(1, n / max) * 100));
      });
      if (!left) {
        const how = el.dataset.onEnd;
        if (how === 'hide' && !editor()) el.hidden = true;
        else if (how === 'message' && ended) { el.classList.add('is-ended'); ended.hidden = false; }
        clearInterval(timer);
      }
    };
    const timer = setInterval(tick, 1000);
    tick();
  }

  /* ---------- Gift callout ---------- */
  const fmt = (cents) => {
    const format = (window.cartStrings && window.cartStrings.money_format) || (window.themeGlobalVariables && window.themeGlobalVariables.settings.money_format) || '${{amount}}';
    if (window.Shopify && typeof window.Shopify.formatMoney === 'function') {
      try { const out = window.Shopify.formatMoney(cents, format); if (out && !/NaN|undefined/.test(out)) return out; } catch (e) {}
    }
    const n = (cents / 100);
    const two = n.toFixed(2), none = Math.round(n).toString();
    const group = (x, sep, dec) => { const [a, b] = x.split('.'); return a.replace(/\B(?=(\d{3})+(?!\d))/g, sep) + (b ? dec + b : ''); };
    return format.replace(/\{\{\s*(\w+)\s*\}\}/, (_, k) => {
      if (k === 'amount_no_decimals') return group(none, ',', '.');
      if (k === 'amount_with_comma_separator') return group(two, '.', ',');
      if (k === 'amount_no_decimals_with_comma_separator') return group(none, '.', ',');
      if (k === 'amount_with_apostrophe_separator') return group(two, "'", '.');
      return group(two, ',', '.');
    });
  };
  function paintGift(cart) {
    const total = Number(cart && cart.total_price) || 0;
    const rate = Number(window.Shopify && window.Shopify.currency && window.Shopify.currency.rate) || 1;
    document.querySelectorAll('[data-pp-gift]').forEach((el) => {
      const goal = Math.round((Number(el.dataset.goal) || 0) * rate);
      const prog = el.querySelector('[data-pp-gift-progress]');
      if (!prog || !goal) return;
      const left = Math.max(0, goal - total);
      const fill = el.querySelector('[data-pp-gift-fill]');
      if (fill) fill.style.setProperty('--p', Math.min(100, (total / goal) * 100).toFixed(1) + '%');
      el.querySelectorAll('[data-pp-gift-left]').forEach((n) => { n.textContent = fmt(left); });
      prog.classList.toggle('is-done', left === 0);
    });
  }
  let giftBusy = null;
  function refreshGift(e) {
    if (!document.querySelector('[data-pp-gift] [data-pp-gift-progress]')) return;
    const c = e && e.detail && (e.detail.cart || (e.detail.cartData && e.detail.cartData.total_price !== undefined && e.detail.cartData));
    if (c && typeof c.total_price === 'number') { paintGift(c); return; }
    if (giftBusy) return;
    const root = ((window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/').replace(/\/?$/, '/');
    giftBusy = fetch(root + 'cart.js', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then((r) => r.json()).then(paintGift).catch(() => {}).finally(() => { giftBusy = null; });
  }
  ['cart:updated', 'cart:refresh', 'materia:cart-drawer-updated'].forEach((n) => document.addEventListener(n, refreshGift));

  /* ---------- Story viewer ---------- */
  const ICON = {
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    on: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
    off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="m16 9.5 5 5M21 9.5l-5 5"/></svg>',
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 6-6 6 6 6"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9.5 6 6 6-6 6"/></svg>'
  };
  const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let V = null;
  /* The viewer is a track of slides (one per story) moved with transform only. Media is created for
     the current story and its neighbours, so swiping shows the next poster at once (no blank frame),
     and only the current video plays. Drags follow the pointer in real time and settle with a spring. */
  const SPRING = 'cubic-bezier(.2, .9, .25, 1)';
  // Warm the poster before the tap lands (hover, touch or focus on a circle), so the viewer opens on a ready frame.
  const warmed = new Map();
  function warm(btn) {
    const src = btn && btn.dataset.poster;
    if (!src || warmed.has(src)) return warmed.get(src);
    const img = new Image(); img.decoding = 'async'; img.src = src;
    const p = (img.decode ? img.decode() : Promise.resolve()).catch(() => {});
    warmed.set(src, p);
    return p;
  }
  const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);
  async function openStories(root, index, opener) {
    if (V) close(true);
    const items = [...root.querySelectorAll('[data-pp-story]')].map((b) => ({ src: b.dataset.src, poster: b.dataset.poster, label: b.dataset.label, link: b.dataset.link, btn: b }));
    if (!items.length) return;
    // Wait (briefly) until the first story's picture is decoded, so media, bars and buttons all appear in one frame.
    if (items[index] && items[index].poster) await within(warm(items[index].btn), 60);
    if (V) close(true);
    const d = root.dataset;
    const el = document.createElement('div');
    el.className = 'pp-sv';
    el.dataset.backdrop = d.backdrop || 'none';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', items[index].label || '');
    el.innerHTML = `<div class="pp-sv__stage">
      <div class="pp-sv__track">${items.map((it, k) => `<div class="pp-sv__slide" style="--k:${k}"><div class="pp-sv__media"></div></div>`).join('')}</div>
      <div class="pp-sv__shade"></div>
      <div class="pp-sv__bars">${items.map(() => '<span class="pp-sv__bar"><i></i></span>').join('')}</div>
      <div class="pp-sv__top"><span class="pp-sv__label"></span><button type="button" class="pp-sv__btn pp-sv__close" aria-label="${esc(d.close)}">${ICON.close}</button></div>
      <div class="pp-sv__foot"><button type="button" class="pp-sv__btn pp-sv__sound" aria-label="${esc(d.sound)}" aria-pressed="false">${ICON.off}</button></div>
    </div>
    <button type="button" class="pp-sv__btn pp-sv__arrow pp-sv__arrow--prev" aria-label="${esc(d.prev)}">${ICON.prev}</button>
    <button type="button" class="pp-sv__btn pp-sv__arrow pp-sv__arrow--next" aria-label="${esc(d.next)}">${ICON.next}</button>`;
    // Each slide starts with a copy of its circle's picture, already loaded and decoded on the page,
    // so there is never a black or empty frame while the poster or video arrives on top.
    el.querySelectorAll('.pp-sv__media').forEach((m, k) => {
      const av = items[k].btn.querySelector('.pp-stories__av img, .pp-stories__av svg');
      if (!av) return;
      const base = av.cloneNode(true);
      if (base.tagName === 'IMG') { base.removeAttribute('loading'); base.removeAttribute('srcset'); base.removeAttribute('sizes'); if (av.currentSrc) base.src = av.currentSrc; }
      base.classList.add('pp-sv__base'); base.setAttribute('aria-hidden', 'true');
      m.appendChild(base);
    });
    document.body.appendChild(el);
    document.documentElement.classList.add('pp-sv-lock');
    const $ = (q) => el.querySelector(q);
    V = { el, items, i: -1, root, opener, muted: true, raf: 0, paused: false, t0: 0, elapsed: 0, autonext: d.autonext !== 'false', shop: d.shop,
      stage: $('.pp-sv__stage'), track: $('.pp-sv__track'), slides: [...el.querySelectorAll('.pp-sv__slide')], bars: [...el.querySelectorAll('.pp-sv__bar > i')] };
    $('.pp-sv__close').addEventListener('click', () => close());
    $('.pp-sv__arrow--prev').addEventListener('click', () => go(V.i - 1));
    $('.pp-sv__arrow--next').addEventListener('click', () => go(V.i + 1));
    $('.pp-sv__sound').addEventListener('click', toggleSound);
    el.addEventListener('click', (e) => { if (e.target === el) close(); });
    document.addEventListener('keydown', onKey, true);
    bindGestures();
    // Open from the tapped circle: the stage starts at the circle's box and grows into place.
    const from = opener && opener.querySelector('.pp-stories__ring');
    const r = from && from.getBoundingClientRect();
    go(index, true);
    if (r && r.width && !reduced()) {
      const sr = V.stage.getBoundingClientRect();
      const sc = Math.max(r.width / sr.width, .08);
      const dx = r.left + r.width / 2 - (sr.left + sr.width / 2), dy = r.top + r.height / 2 - (sr.top + sr.height / 2);
      V.stage.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${sc})`, borderRadius: `${sr.width / 2}px`, opacity: .4 },
        { transform: 'none', borderRadius: getComputedStyle(V.stage).borderRadius, opacity: 1 }
      ], { duration: 420, easing: SPRING });
      // The side arrows live outside the stage; they come in on the same clock, so nothing appears early.
      el.querySelectorAll('.pp-sv__arrow').forEach((a) => a.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 420, easing: SPRING }));
    }
    requestAnimationFrame(() => el.classList.add('is-open'));
    $('.pp-sv__close').focus({ preventScroll: true });
  }
  function bindGestures() {
    const stage = V.stage;
    let id = null, sx = 0, sy = 0, st = 0, dx = 0, dy = 0, axis = '', frame = 0, holdTimer = 0, held = false;
    const paint = () => {
      frame = 0;
      if (!V) return;
      if (axis === 'x') {
        const w = stage.clientWidth;
        let x = dx;
        if ((V.i === 0 && x > 0) || (V.i === V.items.length - 1 && x < 0)) x *= .35; // resist at the ends
        V.track.style.transform = `translate3d(${-V.i * w + x}px,0,0)`;
      } else if (axis === 'y' && dy > 0) {
        const k = Math.min(dy / 600, .3);
        stage.style.transform = `translate3d(0,${dy}px,0) scale(${1 - k})`;
        V.el.style.setProperty('--sv-dim', String(1 - k * 2));
      }
    };
    stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button, a')) return;
      id = e.pointerId; sx = e.clientX; sy = e.clientY; st = performance.now(); dx = dy = 0; axis = ''; held = false;
      stage.setPointerCapture(id);
      holdTimer = setTimeout(() => { held = true; pause(true); }, 220);
    });
    stage.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id || !V) return;
      dx = e.clientX - sx; dy = e.clientY - sy;
      if (!axis && Math.hypot(dx, dy) > 8) {
        axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
        clearTimeout(holdTimer);
        if (held) { held = false; pause(false); }
        V.track.style.transition = 'none'; stage.style.transition = 'none';
        V.track.style.willChange = 'transform'; stage.style.willChange = 'transform';
      }
      if (axis && !frame) frame = requestAnimationFrame(paint);
    });
    const end = (e) => {
      if (e.pointerId !== id || !V) return;
      id = null; clearTimeout(holdTimer);
      cancelAnimationFrame(frame); frame = 0;
      const w = stage.clientWidth, dt = Math.max(performance.now() - st, 1);
      V.track.style.willChange = ''; stage.style.willChange = '';
      if (held) { held = false; pause(false); return; }
      if (axis === 'x') {
        const fast = Math.abs(dx) / dt > .45;
        const dir = (Math.abs(dx) > w * .22 || (fast && Math.abs(dx) > 24)) ? (dx < 0 ? 1 : -1) : 0;
        if (dir && V.i + dir >= 0 && V.i + dir < V.items.length) go(V.i + dir);
        else settle();
      } else if (axis === 'y') {
        if (dy > 110 || (dy > 40 && dy / dt > .5)) close();
        else { stage.style.transition = `transform .38s ${SPRING}`; stage.style.transform = ''; V.el.style.removeProperty('--sv-dim'); }
      } else if (e.type === 'pointerup') {
        // A tap: left third goes back, the rest goes forward.
        const rr = stage.getBoundingClientRect();
        go(V.i + (e.clientX - rr.left < rr.width / 3 ? -1 : 1));
      }
      axis = '';
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
  }
  function settle(instant) {
    if (!V) return;
    V.track.style.transition = instant || reduced() ? 'none' : `transform .42s ${SPRING}`;
    V.track.style.transform = `translate3d(${-V.i * 100}%,0,0)`;
  }
  function onKey(e) {
    if (!V) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight') go(V.i + 1);
    else if (e.key === 'ArrowLeft') go(V.i - 1);
    else if (e.key === 'Tab') {
      const f = [...V.el.querySelectorAll('button, a[href]')].filter((n) => n.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }
  function curVideo() { return V && V.slides[V.i] && V.slides[V.i].querySelector('video'); }
  function toggleSound() {
    if (!V) return;
    V.muted = !V.muted;
    const b = V.el.querySelector('.pp-sv__sound');
    b.innerHTML = V.muted ? ICON.off : ICON.on;
    b.setAttribute('aria-pressed', String(!V.muted));
    const v = curVideo();
    if (v) { v.muted = V.muted; if (!V.muted) v.play().catch(() => {}); }
  }
  function pause(on) {
    if (!V) return;
    V.paused = on;
    V.el.classList.toggle('is-paused', on);
    const v = curVideo();
    if (v) { if (on) v.pause(); else v.play().catch(() => {}); }
    if (!on) V.t0 = performance.now() - V.elapsed;
  }
  function setBar(i, p) { const b = V.bars[i]; if (b) b.style.transform = `scaleX(${Math.max(0, Math.min(1, p))})`; }
  // Create a slide's media once; neighbours get poster + metadata only.
  function mount(k, current) {
    const it = V.items[k], slide = V.slides[k];
    if (!it || !slide) return;
    const media = slide.firstElementChild;
    if (!media.querySelector(':scope > :not(.pp-sv__base)')) {
      if (it.src) {
        const v = document.createElement('video');
        v.playsInline = true; v.muted = V.muted; v.loop = false; v.preload = current ? 'auto' : 'metadata';
        v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
        if (it.poster) v.poster = it.poster;
        v.src = it.src;
        v.className = 'pp-sv__vid';
        v.addEventListener('loadeddata', () => v.classList.add('is-ready'), { once: true });
        if (it.poster) warm(it.btn).then(() => v.classList.add('is-ready'));
        v.addEventListener('ended', () => { if (V && V.items[V.i] === it) { if (V.autonext) go(V.i + 1); else setBar(V.i, 1); } });
        media.appendChild(v);
      } else if (it.poster) {
        const img = new Image(); img.decoding = 'async'; img.alt = ''; img.src = it.poster;
        // Shown only once decoded, over the base picture, so it never flashes in half-drawn.
        img.className = 'pp-sv__img'; media.appendChild(img);
        (img.decode ? img.decode() : Promise.resolve()).then(() => img.classList.add('is-ready'), () => img.classList.add('is-ready'));
      } else if (!media.querySelector('.pp-sv__base')) {
        const ph = document.createElement('div'); ph.className = 'pp-sv__ph'; ph.textContent = it.label || ''; media.appendChild(ph);
      }
    }
    const v = media.querySelector('video');
    if (v) {
      if (current) { v.preload = 'auto'; v.muted = V.muted; try { v.currentTime = 0; } catch (e) {} v.play().catch(() => {}); }
      else v.pause();
    }
  }
  function go(i, instant) {
    if (!V) return;
    if (i < 0) { settle(); return; }
    if (i >= V.items.length) { close(); return; }
    cancelAnimationFrame(V.raf);
    const prev = V.i;
    V.i = i; V.paused = false; V.elapsed = 0;
    V.el.classList.remove('is-paused');
    const it = V.items[i];
    it.btn.classList.add('is-seen');
    V.items.forEach((_, k) => setBar(k, k < i ? 1 : 0));
    V.el.querySelector('.pp-sv__label').textContent = it.label || '';
    V.el.setAttribute('aria-label', it.label || '');
    V.slides.forEach((s, k) => s.classList.toggle('is-current', k === i));
    for (const k of [i - 1, i + 1]) if (k >= 0 && k < V.items.length) mount(k, false);
    if (prev >= 0 && prev !== i) { const pv = V.slides[prev].querySelector('video'); if (pv) pv.pause(); }
    mount(i, true);
    settle(instant);
    const foot = V.el.querySelector('.pp-sv__foot');
    foot.querySelectorAll('.pp-sv__shop').forEach((n) => n.remove());
    if (it.link && V.shop) {
      const a = document.createElement('a');
      a.className = 'pp-sv__shop'; a.href = it.link; a.textContent = V.shop;
      foot.appendChild(a);
    }
    V.el.querySelector('.pp-sv__sound').hidden = !it.src;
    const v = curVideo();
    if (v) {
      const loop = () => {
        if (!V || V.items[V.i] !== it) return;
        if (v.duration) setBar(V.i, v.currentTime / v.duration);
        V.raf = requestAnimationFrame(loop);
      };
      V.raf = requestAnimationFrame(loop);
    } else {
      const dur = 5000;
      V.t0 = performance.now();
      const loop = (t) => {
        if (!V || V.items[V.i] !== it) return;
        if (!V.paused) {
          V.elapsed = t - V.t0;
          setBar(V.i, V.elapsed / dur);
          if (V.elapsed >= dur) { if (V.autonext) { go(V.i + 1); return; } setBar(V.i, 1); return; }
        }
        V.raf = requestAnimationFrame(loop);
      };
      V.raf = requestAnimationFrame(loop);
    }
  }
  function close(now) {
    if (!V) return;
    const { el, opener, stage } = V;
    cancelAnimationFrame(V.raf);
    el.querySelectorAll('video').forEach((v) => v.pause());
    V = null;
    document.removeEventListener('keydown', onKey, true);
    document.documentElement.classList.remove('pp-sv-lock');
    const done = () => { el.querySelectorAll('video').forEach((v) => { v.removeAttribute('src'); v.load(); }); el.remove(); };
    if (now || reduced()) done();
    else {
      const ring = opener && opener.isConnected && opener.querySelector('.pp-stories__ring');
      const r = ring && ring.getBoundingClientRect();
      const sr = stage.getBoundingClientRect();
      if (r && r.width && sr.width) {
        const sc = Math.max(r.width / sr.width, .08);
        const dx = r.left + r.width / 2 - (sr.left + sr.width / 2), dy = r.top + r.height / 2 - (sr.top + sr.height / 2);
        stage.style.transition = 'none';
        stage.animate([{ transform: getComputedStyle(stage).transform === 'none' ? 'none' : getComputedStyle(stage).transform, opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px) scale(${sc})`, borderRadius: `${sr.width / 2}px`, opacity: 0 }], { duration: 320, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
      }
      el.querySelectorAll('.pp-sv__arrow').forEach((a) => a.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' }));
      el.classList.remove('is-open');
      setTimeout(done, 330);
    }
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }
  ['pointerover', 'touchstart', 'focusin'].forEach((t) => document.addEventListener(t, (e) => {
    const b = e.target.closest && e.target.closest('[data-pp-story]');
    if (b) warm(b);
  }, { passive: true }));
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-pp-story]');
    if (!b) return;
    const root = b.closest('[data-pp-stories]');
    if (!root) return;
    e.preventDefault();
    const all = [...root.querySelectorAll('[data-pp-story]')];
    openStories(root, all.indexOf(b), b);
  });

  /* ---------- Comparison: store logo from the header ---------- */
  function headerLogos(scope) {
    const slots = (scope || document).querySelectorAll('[data-pp-header-logo]');
    if (!slots.length) return;
    const src = [...document.querySelectorAll('.header__logo img:not([class*="transparent"]), .header__logo img, header .logo img')]
      .find((i) => i.currentSrc || i.src);
    if (!src) return;
    slots.forEach((slot) => {
      const img = document.createElement('img');
      img.src = src.currentSrc || src.src;
      img.alt = slot.textContent.trim();
      img.className = 'pp-cmp__logo';
      img.decoding = 'async';
      img.height = 30;
      slot.replaceWith(img);
    });
  }

  /* ---------- Init ---------- */
  function init(scope) {
    headerLogos(scope);
    (scope || document).querySelectorAll('[data-pp-countdown]').forEach(initCountdown);
    if ((scope || document).querySelector('[data-pp-gift] [data-pp-gift-progress]')) refreshGift();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => init());
  else init();
  document.addEventListener('shopify:section:load', (e) => init(e.target));
  document.addEventListener('shopify:block:select', (e) => init(e.target));
  document.addEventListener('shopify:section:unload', () => close(true));
  // Product variant changes and quick views re-draw product blocks.
  new MutationObserver((list) => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.nodeType === 1 && (n.matches('[data-pp-countdown]') || n.querySelector('[data-pp-countdown]'))) { init(n.parentNode || document); return; }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
