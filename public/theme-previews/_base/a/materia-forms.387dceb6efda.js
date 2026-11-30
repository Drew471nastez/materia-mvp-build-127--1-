/* Materia Themes. Sign-up and contact forms, loaded by snippets/content-bottom.
   Storelib sends every form (the page's own submit handler posts it to
   /contact and draws the section again); this only adds what a shopper sees
   around it:
   - the button shows it is sending and the form takes one submit at a time;
   - a hidden trap field ("company", the name Storelib's contact form already
     treats as a script) and a minimum time on the page before a form may be
     sent: a script that trips either is told it worked and nothing is sent;
   - success is a small toast that fades in and goes after about 5 seconds;
     errors stay inline under the form or the field.
   Forms with their own success element (data-storelib-success: popups, the
   promo banner) keep their own success view.
   A form can carry its own words, from its section's settings:
   data-success-message, data-already-message (the address was signed up from
   this browser before), data-invalid-message, data-error-message (the post did
   not go through) and data-success-ms (how long the toast stays).
   A section that draws no message of its own after a post marks the redrawn
   form with a hidden [data-mt-posted] or [data-mt-failed].
   A form with its own states ([data-nl-form], the newsletter section) is sent
   here, once, and shows no toast: it gets data-state sending, done or error,
   its [data-nl-msg="done"|"error"] get the form's words, and done is cleared
   after data-success-ms so the button reads its label again. An address it
   cannot take sets aria-invalid on the field, which shows its [data-nl-hint].
   On the platform there is no platform script that sends these forms, so this
   file does: every form goes to the platform's /contact endpoint (form_type
   customer with the tag newsletter for sign-ups, contact for messages), as
   AJAX, and the answer is read from where the platform sends the browser
   (customer_posted / contact_posted). A form the platform asks to verify (its
   /challenge page) is sent the ordinary way so the visitor can finish it.
   Editor inline forms send real requests unless preview-only is selected; it redraws field colours live when
   Theme settings > Forms and fields change (snippets/field-colors does the
   same at render time). */
(() => {
  if (window.materiaForms) return;
  const html = document.documentElement;
  const design = () => {
    if(html.classList.contains('shopify-design-mode')||window.SlTheme?.designMode)return true;
    try{const ref=new URL(document.referrer);return self!==top&&(ref.hostname==='storelib.com'||ref.hostname.endsWith('.storelib.com'))&&ref.pathname.includes('/website-builder');}catch{return false;}
  };
  const MIN_MS = 2000;
  const TOAST_MS = 5000;
  // :has() where the browser reads it; before Safari 15.4 and Firefox 121 the
  // same forms are found by the address they post to.
  const HAS = (() => { try { document.querySelector(':has(*)'); return true; } catch (_) { return false; } })();
  const FORMS = HAS ? 'form[data-storelib-form="subscribe"], form[data-storelib-form="contact"], form:has(input[name="form_type"][value="customer"]), form:has(input[name="form_type"][value="contact"])' : 'form[data-storelib-form="subscribe"], form[data-storelib-form="contact"], form[action*="/contact"]';
  const SUCCESS = '.newsletter-form__message--success, .form__message.success, .cfs__success, .cp-alert--ok, p.success, .form-status--success, .storelib-form-note[role="status"]';
  const ERROR = '.errors, .form__message.error, .newsletter-form__message.error, .cfs__errors, .cp-alert--err, .storelib-form-note[role="alert"], [role="alert"]:not(.mt-field-error)';
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const isForm = el => el instanceof HTMLFormElement && el.matches(FORMS);
  const ownSuccess = form => Boolean(form.querySelector('[data-storelib-success]'));
  /* The form's words: on the form itself or on a hidden [data-mt-words] inside it. */
  const W = () => window.materiaFormWords || {};
  const say = form => ({ ...(form.querySelector('[data-mt-words]')?.dataset || {}), ...Object.fromEntries(Object.entries(form.dataset).filter(([, v]) => v !== '')) });
  const typeOf = form => form.querySelector('input[name="form_type"]')?.value || form.dataset.storelibForm || '';
  const visible = el => Boolean(el && !el.hidden && el.getClientRects().length);
  const own = form => Boolean(form && form.hasAttribute('data-nl-form'));
  const trapField = el => Boolean(el && el.closest?.('[data-mt-trap]'));
  /* A form with its own states: its words go in its own message elements. */
  const stateTimers = new WeakMap();
  const setState = (form, state, text) => {
    clearTimeout(stateTimers.get(form));
    form.querySelectorAll('[data-nl-result] > .nl-msg:not([data-nl-msg])').forEach(el => el.remove());
    const msg = state === 'done' || state === 'error' ? form.querySelector(`[data-nl-msg="${state}"]`) : null;
    if (msg && text) msg.textContent = text;
    if (state) form.dataset.state = state; else delete form.dataset.state;
    if (state === 'done') {
      const ms = Number(say(form).successMs);
      stateTimers.set(form, setTimeout(() => { if (form.dataset.state === 'done') delete form.dataset.state; }, (ms >= 1000 ? ms : TOAST_MS) + 450));
    }
  };

  /* Trap: off screen, out of the tab order, hidden from assistive tech. It
     holds no text: Storelib compares the form's text before and after it
     draws the section again to decide whether to add its own note, so a
     word in the trap would hide every result of a form with no message of
     its own (the newsletter section). */
  const arm = form => {
    if (!isForm(form) || form.querySelector('[data-mt-trap]') || form.querySelector('[name="company"]')) return;
    const trap = document.createElement('div');
    trap.className = 'mt-trap';
    // Remains a submitted spam-check field, even on layouts without form CSS.
    trap.hidden = true;
    trap.setAttribute('data-mt-trap', '');
    trap.setAttribute('aria-hidden', 'true');
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'text';
    input.name = 'company';
    input.tabIndex = -1;
    input.autocomplete = 'off';
    input.value = '';
    label.appendChild(input);
    trap.appendChild(label);
    form.appendChild(trap);
  };
  const armAll = (scope = document) => {
    if (scope.matches?.(FORMS)) arm(scope);
    scope.querySelectorAll?.(FORMS).forEach(arm);
  };

  /* Toast */
  let toastEl = null, toastTimer = 0, toastHideTimer = 0;
  const paint = (el, from) => {
    const cs = from && from.isConnected ? getComputedStyle(from) : null;
    const pick = name => (cs && cs.getPropertyValue(name).trim()) || '';
    // Colour schemes > Notification (round 70): the scheme's own when it sets one, from the form's scheme or the page's.
    const root = getComputedStyle(document.documentElement);
    const own = name => pick(name) || root.getPropertyValue(name).trim();
    el.style.setProperty('--mt-toast-bg', own('--notification-bg') || pick('--color-heading') || '#111111');
    el.style.setProperty('--mt-toast-text', own('--notification-text') || pick('--color-background') || '#ffffff');
  };
  const navOffset = () => {
    const nav = document.querySelector('mobile-navigation-bar');
    if (!nav || !nav.getClientRects().length) return 0;
    const cs = getComputedStyle(nav);
    if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
    const r = nav.getBoundingClientRect();
    return r.height > 0 && r.top < innerHeight && r.bottom >= innerHeight - 4 ? Math.round(innerHeight - r.top) : 0;
  };
  const hideToast = () => {
    if (!toastEl) return;
    clearTimeout(toastTimer);
    toastEl.removeAttribute('data-show');
    clearTimeout(toastHideTimer);
    toastHideTimer = setTimeout(() => { if (toastEl && !toastEl.hasAttribute('data-show')) toastEl.hidden = true; }, reduced() ? 0 : 320);
  };
  const toast = (text, from, ms) => {
    if (!text) return;
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'mt-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      toastEl.setAttribute('aria-atomic', 'true');
      toastEl.hidden = true;
      toastEl.innerHTML = '<svg class="mt-toast__icon" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false"><path d="M3.5 8.5l3 3 6-7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="mt-toast__text"></span>';
      toastEl.addEventListener('mouseenter', () => clearTimeout(toastTimer));
      toastEl.addEventListener('mouseleave', () => { clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, 2000); });
      document.body.appendChild(toastEl);
    }
    toastEl.querySelector('.mt-toast__text').textContent = text;
    paint(toastEl, from);
    toastEl.style.setProperty('--mt-toast-offset', navOffset() + 'px');
    clearTimeout(toastHideTimer);
    clearTimeout(toastTimer);
    toastEl.hidden = false;
    void toastEl.offsetWidth;
    toastEl.setAttribute('data-show', '');
    const stay = Number(ms);
    toastTimer = setTimeout(hideToast, stay >= 1000 ? stay : TOAST_MS);
  };
  const thanks = form => typeOf(form) === 'contact'
    ? (say(form).successMessage || W().contacted || "Thanks for writing. We'll get back to you soon.")
    : (say(form).successMessage || W().subscribed || (window.mtUiStrings||{}).subscribed_thanks || 'Thanks for subscribing.');

  /* Addresses signed up from this browser, kept as short hashes, never the address. */
  const SEEN = 'materia:signed-up';
  const hash = text => { let h = 0x811c9dc5; for (const ch of String(text).trim().toLowerCase()) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
  const seen = () => { try { const v = JSON.parse(localStorage.getItem(SEEN) || '[]'); return Array.isArray(v) ? v : []; } catch (_) { return []; } };
  const remember = key => { try { const v = seen().filter(x => x !== key); v.push(key); localStorage.setItem(SEEN, JSON.stringify(v.slice(-20))); } catch (_) {} };
  const emailOf = form => (form && form.querySelector('input[type="email"]')?.value || '').trim();

  /* Platform transport. Plain sign-up forms name their fields email / phone;
     the platform wants contact[email] etc. and a form_type. */
  const IS_SHOPIFY = Boolean(window.SlTheme && window.SlTheme.shop);
  const shopifyType = form => {
    const own = form.querySelector('input[name="form_type"]')?.value;
    if (own) return own;
    return (form.dataset.storelibForm === 'contact' || form.hasAttribute('data-mt-inline-contact')) ? 'contact' : 'customer';
  };
  const shopifyAction = form => {
    const root = (window.routes?.root_url || window.SlTheme?.routes?.root || '/').replace(/\/?$/, '/');
    let url;
    try { url = new URL(form.getAttribute('action') || (root + 'contact'), location.href); } catch (_) { url = new URL(root + 'contact', location.href); }
    if (url.origin !== location.origin || !/\/contact\/?$/.test(url.pathname)) url = new URL(root + 'contact', location.href);
    url.hash = '';
    return url;
  };
  const shopifyBody = form => {
    const type = shopifyType(form);
    const source = new FormData(form);
    const body = new FormData();
    let tags = '';
    for (const [key, value] of source.entries()) {
      if (key === 'company') continue;
      if (key === 'form_type' || key === 'utf8') continue;
      if (/^(contact|customer|properties)\[/.test(key) || /^g-recaptcha|^h-captcha|^return_to$/.test(key)) {
        if (key === 'contact[tags]') { tags = String(value); continue; }
        body.append(key, value);
        continue;
      }
      body.append(`contact[${key}]`, value);
    }
    body.set('form_type', type);
    body.set('utf8', '\u2713');
    if (type === 'customer') body.set('contact[tags]', tags || 'newsletter');
    else if (tags) body.set('contact[tags]', tags);
    if (type === 'customer' && !body.has('contact[email]')) {
      const email = emailOf(form);
      if (email) body.set('contact[email]', email);
    }
    return body;
  };
  /* Sends a form the ordinary way (full page): used when the platform asks the
     visitor to prove they are not a bot. A plain form gets a copy that
     carries the platform's field names. */
  const shopifyNative = form => {
    const action = shopifyAction(form);
    if (form.querySelector('input[name="form_type"]')) { try { HTMLFormElement.prototype.submit.call(form); return; } catch (_) {} }
    const copy = document.createElement('form');
    copy.method = 'post'; copy.action = action.pathname + (form.id ? '#' + form.id : ''); copy.hidden = true;
    for (const [key, value] of shopifyBody(form).entries()) {
      if (typeof value !== 'string') continue;
      const input = document.createElement('input'); input.type = 'hidden'; input.name = key; input.value = value; copy.appendChild(input);
    }
    document.body.appendChild(copy);
    HTMLFormElement.prototype.submit.call(copy);
  };
  /* Resolves { ok, challenge, invalid }. */
  const shopifySend = async form => {
    const response = await fetch(shopifyAction(form).href, { method: 'POST', body: shopifyBody(form), credentials: 'same-origin', headers: { Accept: 'text/html' } });
    let final;
    try { final = new URL(response.url || location.href, location.href); } catch (_) { final = new URL(location.href); }
    if (/\/challenge\/?$/.test(final.pathname)) return { ok: false, challenge: true };
    /* A bot check in front of the store (403/429, or Cloudflare's cf-mitigated) answered instead of
       the platform: the ordinary submit lets the browser show it and finish the sign-up. */
    if (response.status === 403 || response.status === 429 || response.headers.get('cf-mitigated')) return { ok: false, challenge: true };
    if (/[?&](customer_posted|contact_posted)=true/.test(final.search)) return { ok: true };
    let text = '';
    try { text = await response.text(); } catch (_) {}
    if (/[?&](customer_posted|contact_posted)=true/.test(text.slice(0, 2000))) return { ok: true };
    /* The page the platform drew again holds the form with its errors: this form by its id, else any
       form's [data-mt-form-errors] (the platform's own words) or error box. */
    let message = '';
    try {
      const doc = new DOMParser().parseFromString(text, 'text/html');
      const again = form.id ? doc.getElementById(form.id) : null;
      const pick = scope => scope && scope.querySelector('[data-mt-form-errors], .errors, .form__message.error, .newsletter-form__message.error');
      const el = pick(again) || pick(doc);
      if (el) message = el.getAttribute('data-mt-form-errors') || el.textContent || '';
      if (!el && again && again.querySelector('[data-mt-form-posted]')) return { ok: true };
    } catch (_) {}
    message = message.replace(/\s+/g, ' ').trim();
    const already = /taken|already|exist/i.test(message);
    return { ok: false, already, invalid: !already && /email|invalid/i.test(message), message };
  };
  /* What Storelib's own form script did on its platform, done here
     for forms posted without a page load: data-storelib-sending while it goes,
     then data-state done (and the form's own success element) or a note. */
  const shopifyRuntime = async form => {
    if (form.hasAttribute('data-storelib-sending')) return;
    form.setAttribute('data-storelib-sending', '');
    form.setAttribute('aria-busy', 'true');
    let result;
    try { result = await shopifySend(form); } catch (_) { result = { ok: false }; }
    form.removeAttribute('data-storelib-sending');
    form.removeAttribute('aria-busy');
    /* Anything the platform did not clearly answer (a network hiccup, a redirect, a page without its
       usual markers) is sent the ordinary way, so the sign-up still reaches SlTheme; only a
       refusal the platform words itself (an invalid address) is shown here as an error. */
    if (result.challenge || (!result.ok && !result.already && !result.message)) { shopifyNative(form); return; }
    const parent = form.parentNode;
    parent?.querySelectorAll(':scope > .storelib-form-note').forEach(el => el.remove());
    if (result.ok || result.already) {
      const success = form.querySelector('[data-storelib-success]');
      if (success) { success.hidden = false; form.dataset.state = 'done'; try { form.reset(); } catch (_) {} return; }
      const note = document.createElement('p');
      note.className = 'storelib-form-note'; note.setAttribute('role', 'status');
      note.textContent = (result.already && say(form).alreadyMessage) || thanks(form);
      form.insertAdjacentElement('afterend', note);
      form.dataset.state = 'done';
      try { form.reset(); } catch (_) {}
      return;
    }
    const note = document.createElement('p');
    note.className = 'storelib-form-note'; note.setAttribute('role', 'alert');
    note.textContent = result.invalid ? (say(form).invalidMessage || W().invalid || (window.mtUiStrings||{}).email_invalid || 'Enter a valid email address.') : (say(form).errorMessage || W().failedSend || 'It did not send. Try again.');
    form.querySelector('input[type="email"]')?.setAttribute('aria-invalid', String(Boolean(result.invalid)));
    form.insertAdjacentElement('afterend', note);
  };
  /* Forms that on Storelib were sent by the platform's script: no form_type
     (not a platform form tag) but marked data-storelib-form. */
  /* Also a platform form tag marked data-mt-ajax (the popups): sent here without a page load, and
     sent the ordinary way only when the platform or a bot check asks the visitor to verify. */
  /* A real platform form ({% form %}, it carries form_type) is always sent the ordinary way:
     the platform's spam protection (hCaptcha) adds its token on that submit, so a form posted from
     a script, in the background or by form.submit(), is refused with "Missing CAPTCHA token".
     The section shows its result when the page comes back (form.posted_successfully?). */
  const shopifyForm = form => IS_SHOPIFY && !!form?.querySelector?.('input[name="form_type"]');
  const needsRuntime = form => IS_SHOPIFY && form.hasAttribute('data-storelib-form') && form.dataset.storelibForm !== 'native' && !shopifyForm(form);

  /* A success message drawn in or after the form becomes the toast. */
  const successOf = form => {
    if (!form) return null;
    const inside = [...form.querySelectorAll(SUCCESS)].find(visible);
    if (inside) return inside;
    const next = form.nextElementSibling;
    if (next && next.matches('.storelib-form-note[role="status"]')) return next;
    return form.querySelector('[data-mt-posted]');
  };
  const errorOf = form => {
    if (!form) return null;
    if (form.dataset.state === 'error') return form;
    const inside = [...form.querySelectorAll(ERROR)].find(el => visible(el) && el.textContent.trim());
    if (inside) return inside;
    const next = form.nextElementSibling;
    if (next && next.matches('.storelib-form-note[role="alert"]')) return next;
    return form.querySelector('[data-mt-failed]');
  };
  const toastFrom = (form, el, already) => {
    // The form's own words win over Storelib's generic note and the hidden marker.
    const generic = !el || el.matches('.storelib-form-note, [data-mt-posted]');
    const own = already && say(form).alreadyMessage ? say(form).alreadyMessage : (generic && say(form).successMessage) || '';
    const text = own || (el && el.textContent.replace(/\s+/g, ' ').trim()) || thanks(form);
    if (el && el !== form && !el.matches('.storelib-form-note, [data-mt-posted]')) { el.classList.add('mt-form-msg--toasted'); el.setAttribute('aria-hidden', 'true'); }
    // Storelib's generic note (and the focus it was given) gives way to the toast; focus goes back to the form's button.
    const note = form.nextElementSibling;
    const notes = [el, note].filter(n => n && n !== form && n.matches?.('.storelib-form-note[role="status"]'));
    if (notes.length) {
      const focused = notes.includes(document.activeElement);
      notes.forEach(n => n.remove());
      if (focused) { try { form.querySelector('button[type="submit"], button:not([type]), input[type="submit"]')?.focus({ preventScroll: true }); } catch (_) {} }
    }
    toast(text, form, say(form).successMs);
  };
  /* Storelib's own words for a post that did not go through become the form's. */
  const STORELIB_FAILED = /^It did not send\. Try again\.?$/;
  const wordError = (form, el) => {
    if (!el || !el.matches('.storelib-form-note[role="alert"]')) return;
    const text = el.textContent.trim();
    if (STORELIB_FAILED.test(text) && say(form).errorMessage) el.textContent = say(form).errorMessage;
    else if (/valid email/i.test(text) && say(form).invalidMessage) el.textContent = say(form).invalidMessage;
  };

  /* Pending state and completion. */
  const pending = (form, button, on) => {
    if (!form) return;
    form.toggleAttribute('data-mt-sending', on);
    // aria-busy is Storelib's (and the theme reads it to block a second submit), so it is set after this submit has gone through.
    if (on) setTimeout(() => { if (form.hasAttribute('data-mt-sending')) form.setAttribute('aria-busy', 'true'); }, 0);
    else form.removeAttribute('aria-busy');
    const buttons = button ? [button] : [...form.querySelectorAll('button[type="submit"], button:not([type]), input[type="submit"]')];
    buttons.forEach(b => {
      if (!on || (!ownSuccess(form) && !own(form))) b.classList.toggle('materia-form-pending', on);
      if (on) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
    });
    if (!on) form.querySelectorAll('.materia-form-pending').forEach(b => b.classList.remove('materia-form-pending'));
  };

  const watch = (form, button, already, key) => {
    const section = form.closest('.shopify-section, [id^="shopify-section-"]') || form.parentElement || document.body;
    const forms = () => [...section.querySelectorAll(FORMS)];
    const index = forms().indexOf(form);
    const type = typeOf(form);
    const own = ownSuccess(form);
    let settled = false, sawSending = false;
    const finish = (target, ok) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      clearTimeout(limit);
      pending(form, null, false);
      if (target && target !== form) pending(target, null, false);
      const shown = target || form;
      if (ok === true) {
        if (key) remember(key);
        if (!own) toastFrom(shown, successOf(shown), already);
        shown.querySelectorAll('.mt-field-error').forEach(el => el.remove());
      } else if (ok === false) {
        const err = errorOf(shown);
        wordError(shown, err);
        if (err && err !== shown && !err.matches('[data-mt-failed]')) err.classList.add('mt-form-error');
        shown.querySelector('input[type="email"]')?.setAttribute('aria-invalid', 'true');
      }
    };
    const check = () => {
      if (form.isConnected) {
        if (form.dataset.state === 'done') return finish(form, true);
        if (form.dataset.state === 'error') return finish(form, false);
        if (form.dataset.state === 'sending') return;
        const next = form.nextElementSibling;
        if (next && next.matches('.storelib-form-note')) return finish(form, next.getAttribute('role') === 'status');
        if (form.hasAttribute('data-storelib-sending')) sawSending = true;
        else if (sawSending) return finish(form, null);
        return;
      }
      // Drawn again: the same form, by position among this section's forms of its type.
      const fresh = forms().filter(f => typeOf(f) === type)[Math.max(0, index)] || forms()[Math.max(0, index)];
      if (!fresh) return finish(null, null);
      armAll(fresh);
      if (successOf(fresh)) return finish(fresh, true);
      if (errorOf(fresh)) return finish(fresh, false);
      return finish(fresh, null);
    };
    const observer = new MutationObserver(() => queueMicrotask(check));
    observer.observe(section, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-state', 'data-storelib-sending', 'hidden', 'class'] });
    const limit = setTimeout(() => finish(form.isConnected ? form : null, null), 20000);
  };

  /* Field errors inline, not the browser's bubble. */
  const fieldError = (field, text) => {
    const form = field.form;
    if (!form || !isForm(form)) return;
    let id = field.getAttribute('data-mt-error');
    let note = id ? document.getElementById(id) : null;
    if (!note) {
      id = 'mt-err-' + Math.random().toString(36).slice(2, 9);
      note = document.createElement('p');
      note.id = id;
      note.className = 'mt-field-error';
      note.setAttribute('role', 'alert');
      field.setAttribute('data-mt-error', id);
      const host = field.closest('.field, .form-floating, .footer-newsletter-email, label') || field;
      host.insertAdjacentElement('afterend', note);
    }
    note.textContent = text;
    field.setAttribute('aria-invalid', 'true');
    const described = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
    if (!described.includes(id)) field.setAttribute('aria-describedby', described.concat(id).join(' '));
  };
  const clearFieldError = field => {
    const id = field.getAttribute('data-mt-error');
    if (!id) return;
    document.getElementById(id)?.remove();
    field.removeAttribute('data-mt-error');
    field.removeAttribute('aria-invalid');
    const rest = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(x => x && x !== id);
    if (rest.length) field.setAttribute('aria-describedby', rest.join(' ')); else field.removeAttribute('aria-describedby');
  };

  window.materiaForms = { toast, hideToast, arm: armAll, MIN_MS };

  // Newsletter sections keep their form and scroll position. Use Storelib's
  // existing /contact JSON contract, not a full section redraw/navigation.
  const inlineSubscribe = async (form, button, key, already) => {
    const contact=typeOf(form)==='contact';
    pending(form,button,true);
    const label=button?.querySelector('[data-inline-label]');
    const original=button?.dataset.inlineOriginalLabel || label?.textContent;
    if(button && original)button.dataset.inlineOriginalLabel=original;
    let message=form.querySelector('[data-inline-result]');
    if(message){message.textContent='';message.hidden=true;}
    if(own(form)){setState(form,'sending');form.querySelector('input[type=email]')?.removeAttribute('aria-invalid');}
    try {
      if(IS_SHOPIFY){
        let sent;
        try{sent=await shopifySend(form);}catch(_){sent={ok:false};}
        // Not clearly answered by the platform (see shopifyRuntime): send it the ordinary way.
        if(sent.challenge || (!sent.ok && !sent.already && !sent.message)){pending(form,button,false);if(own(form))setState(form,'');shopifyNative(form);return;}
        if(sent.already)already=true;
        else if(!sent.ok)throw Object.assign(new Error(say(form).errorMessage || W().failedSubscribe || (window.mtUiStrings||{}).subscribe_failed || 'Unable to subscribe.'),{code:sent.invalid?'email':''});
      }else{
      const url=new URL(form.action || '/contact',location.href);url.hash='';
      if(url.origin!==location.origin)throw new Error(say(form).errorMessage || W().failedSend || 'Unable to send.');
      if(!/^\/contact(?:\/|$)/.test(url.pathname))url.pathname='/contact';
      const response=await fetch(url.href,{method:'POST',credentials:'same-origin',headers:{Accept:'application/json','X-Requested-With':'XMLHttpRequest'},body:new FormData(form)});
      const result=await response.json();
      if(!response.ok || result.ok!==true)throw Object.assign(new Error(result.message || say(form).errorMessage || W().failedSubscribe || (window.mtUiStrings||{}).subscribe_failed || 'Unable to subscribe.'),{userMessage:result.message,code:result.code});
      }
      if(!form.isConnected)return;
      if(own(form)){
        if(key)remember(key);
        form.dataset.subscribedEmail=emailOf(form);
        setState(form,'done',already&&say(form).alreadyMessage||say(form).successMessage);
        return;
      }
      form.dataset.state='done';
      if(contact){
        if(!message){message=document.createElement('p');message.dataset.inlineResult='';form.append(message);}
        message.setAttribute('role','status');message.className='mt-form-success';message.textContent=thanks(form);message.hidden=false;
        return;
      }
      if(key)remember(key);
      form.dataset.subscribedEmail=emailOf(form);
      if(label)label.textContent=form.querySelector('[data-subscribed-label]')?.textContent || (window.mtUiStrings||{}).subscribed || 'Subscribed';
      button?.setAttribute('data-subscribed','true');
      form.querySelector('input[type=email]')?.removeAttribute('aria-invalid');
      toast(already && say(form).alreadyMessage || say(form).successMessage || thanks(form),form,say(form).successMs);
    } catch(error) {
      if(!form.isConnected)return;
      if(own(form)){
        // Words from the form only: an address the list will not take, or the post did not go through.
        const invalid=/email/i.test(error.code||'')||/valid email/i.test(error.userMessage||'');
        setState(form,'error',invalid&&say(form).invalidMessage||say(form).errorMessage);
        return;
      }
      form.dataset.state='error';if(label)label.textContent=original;
      if(!message){message=document.createElement('p');message.dataset.inlineResult='';message.className='mt-form-error';message.setAttribute('role','alert');form.append(message);}
      message.setAttribute('role','alert');message.className='mt-form-error';message.textContent=error.userMessage || say(form).errorMessage || error.message;message.hidden=false;
    } finally {pending(form,button,false);}
  };
  const previewSubscribe = (form,button) => {
    if(!form.reportValidity())return;
    if(own(form)){form.dataset.subscribedEmail=emailOf(form);setState(form,'done',say(form).successMessage);return;}
    const label=button?.querySelector('[data-inline-label]');
    if(button&&label){button.dataset.inlineOriginalLabel||=label.textContent;label.textContent=say(form).previewSubscribedLabel||'Subscribed (preview)';button.setAttribute('data-subscribed','preview');}
    form.dataset.state='preview';form.dataset.subscribedEmail=emailOf(form);
    toast(say(form).previewSuccessMessage||'Preview complete. No email was saved.',form,say(form).successMs);
  };

  // Consume inline forms before the canvas/native section submit listeners.
  // Editor and storefront use the same confirmed /contact response contract.
  const handleInline = event => {
    const form=event.target;
    if(!isForm(form)||ownSuccess(form))return false;
    if(shopifyForm(form)&&!(design()&&(form.querySelector('[data-preview-mode]')?.dataset.previewMode||form.dataset.previewSubmit)==='preview'))return false;
    const contact=form.hasAttribute('data-mt-inline-contact');
    const subscribe=form.hasAttribute('data-mt-inline-subscribe')||(design()&&['customer','subscribe'].includes(typeOf(form)));
    if(!contact&&!subscribe)return false;
    event.preventDefault();event.stopImmediatePropagation();
    if(form.hasAttribute('data-mt-sending')||form.hasAttribute('data-storelib-sending')||form.dataset.state==='sending')return true;
    const button=event.submitter||form.querySelector('[type=submit]');
    if(!form.reportValidity())return true;
    if(form.querySelector('[name=company]')?.value)return true;
    const mode=form.querySelector('[data-preview-mode]')?.dataset.previewMode||form.dataset.previewSubmit;
    if(design()&&subscribe&&mode==='preview'){previewSubscribe(form,button);return true;}
    const key=subscribe&&emailOf(form)?hash(emailOf(form)):'';
    inlineSubscribe(form,button,key,Boolean(key&&seen().includes(key)));return true;
  };

  if (!design()) {
    addEventListener('invalid', event => {
      const field = event.target;
      // Popups and the promo banner draw their own form states.
      if (!field?.form || !isForm(field.form) || ownSuccess(field.form)) return;
      event.preventDefault();
      if (trapField(field)) return;
      if (own(field.form)) {
        // One message: the form's own hint, in its words.
        const hint = field.form.querySelector('[data-nl-hint]');
        if (hint && say(field.form).invalidMessage) hint.textContent = say(field.form).invalidMessage;
        if (field.form.dataset.state === 'error' || field.form.dataset.state === 'done') setState(field.form, '');
        field.setAttribute('aria-invalid', 'true');
        if (field.form.querySelector(':invalid:not(fieldset)') === field) { try { field.focus({ preventScroll: false }); } catch (_) {} }
        return;
      }
      fieldError(field, (field.type === 'email' && say(field.form).invalidMessage) || field.validationMessage);
      const first = field.form.querySelector(':invalid:not(fieldset)');
      if (first === field) { try { field.focus({ preventScroll: false }); } catch (_) {} }
    }, true);
    addEventListener('input', event => {
      const field = event.target;
      if (field?.getAttribute?.('data-mt-error') && field.checkValidity()) clearFieldError(field);
      const form=field?.form;
      if(own(form) && field.getAttribute?.('aria-invalid')==='true' && field.checkValidity())field.removeAttribute('aria-invalid');
      if(form?.hasAttribute('data-mt-inline-subscribe') && form.dataset.state==='done' && emailOf(form)!==form.dataset.subscribedEmail){
        const button=form.querySelector('[data-subscribed]');
        if(button){const label=button.querySelector('[data-inline-label]');if(label)label.textContent=button.dataset.inlineOriginalLabel;button.removeAttribute('data-subscribed');}
        delete form.dataset.state;
      }
    }, true);

    // Window capture runs before the theme's and Storelib's document listeners.
    const onSubmit = event => {
      // A form that sends itself later (the spin wheel spins first) is left alone until then.
      if (event.target?.hasAttribute?.('data-sw-hold')) return;
      if(handleInline(event))return;
      const form = event.target;
      if (!isForm(form)) return;
      if(design()&&form.hasAttribute('data-mt-inline-subscribe')&&(form.querySelector('[data-preview-mode]')?.dataset.previewMode||form.dataset.previewSubmit)!=='live'){
        event.preventDefault();event.stopImmediatePropagation();previewSubscribe(form,event.submitter||form.querySelector('[type=submit]'));return;
      }
      /* A real platform form: its CAPTCHA script may take the first submit (preventDefault), get its
         token and submit again, so only a submit that already left the page (not prevented) is held. */
      const busy = shopifyForm(form) ? form.__mtGone === true : (form.hasAttribute('data-mt-sending') || form.hasAttribute('data-storelib-sending') || form.dataset.state === 'sending');
      if (busy) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      const trap = form.querySelector('[data-mt-trap] input');
      if ((trap && trap.value !== '') || (!form.hasAttribute('data-mt-inline-subscribe') && performance.now() < MIN_MS)) {
        // A script, by the trap or by its speed: it is told the form went, and nothing is sent.
        event.preventDefault();
        event.stopImmediatePropagation();
        form.setAttribute('data-mt-blocked', '');
        if (!ownSuccess(form)) toast(thanks(form), form);
        try { form.reset(); } catch (_) {}
        return;
      }
      form.querySelectorAll('[data-mt-error]').forEach(clearFieldError);
      form.querySelectorAll('.mt-form-error').forEach(el => el.classList.remove('mt-form-error'));
      form.parentNode?.querySelectorAll(':scope > .storelib-form-note').forEach(el => el.remove());
      if(form.hasAttribute('data-mt-inline-subscribe')&&!shopifyForm(form)){
        event.preventDefault();event.stopImmediatePropagation();
        if(!form.reportValidity())return;
        const key=emailOf(form)?hash(emailOf(form)):'';
        inlineSubscribe(form,event.submitter || form.querySelector('[type=submit]'),key,Boolean(key && seen().includes(key)));
        return;
      }
      if (needsRuntime(form)) event.preventDefault();
      if (shopifyForm(form)) setTimeout(() => { if (!event.defaultPrevented) form.__mtGone = true; }, 0);
      pending(form, event.submitter || form.querySelector('[type="submit"]'), true);
      const key = typeOf(form) === 'contact' ? '' : (emailOf(form) ? hash(emailOf(form)) : '');
      watch(form, event.submitter, Boolean(key && seen().includes(key)), key);
      if (needsRuntime(form)) shopifyRuntime(form);
    };
    window.materiaForms.handleSubmit=onSubmit;
    if(!window.__materiaSectionLinkCapture)addEventListener('submit',onSubmit,true);
    // Back on this page from the browser's history: its forms take a submit again.
    addEventListener('pageshow', event => { if (event.persisted) document.querySelectorAll(FORMS).forEach(form => { form.__mtGone = false; pending(form, null, false); }); });
    // A page drawn after a full post (no script on the way there) still gets the toast.
    const init = () => {
      armAll();
      /* The platform marks every form of the posted type as posted (or failed); the result belongs to the
         form the page came back on (its #id), so the others' [data-mt-result] messages are hidden. */
      try {
        const back = new URL(window.__mtPostedUrl || location.href);
        if (back.hash && /[?&](customer_posted|contact_posted|form_type)=/.test(back.search)) {
          const id = decodeURIComponent(back.hash.slice(1));
          document.querySelectorAll('form [data-mt-result]').forEach(el => { if (el.closest('form').id !== id) { el.style.display = 'none'; el.setAttribute('aria-hidden', 'true'); } });
        }
      } catch (_) {}
      /* Back from an ordinary sign-up post, theme.js already shows its own thanks; the forms keep their inline message. */
      const themeSaid = /[?&]customer_posted=true/.test(location.search) || /[?&]customer_posted=true/.test(window.__mtPostedUrl || '');
      document.querySelectorAll(FORMS).forEach(form => {
        if (ownSuccess(form) || themeSaid) return;
        const done = successOf(form);
        if (done && !done.matches('.storelib-form-note')) toastFrom(form, done);
      });
      new MutationObserver(records => {
        for (const r of records) for (const node of r.addedNodes) if (node.nodeType === 1) armAll(node);
      }).observe(document.body, { childList: true, subtree: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
    return;
  }

  /* Builder: nothing is sent. A form that carries its own success words shows
     them as the toast it would show on the live site, with a line saying where
     sign-ups go, so the creator can see and time the success state. */
  const onPreviewSubmit = event => {
    if(handleInline(event))return;
    const form = event.target;
    /* The theme editor: a plain sign-up form is not sent; it shows its done state. */
    if (isForm(form) && needsRuntime(form)) {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const success = form.querySelector('[data-storelib-success]');
      if (success) success.hidden = false;
      form.dataset.state = 'done';
      if (!success && say(form).successMessage) toast(say(form).successMessage, form, say(form).successMs);
      return;
    }
    if (!isForm(form) || ownSuccess(form)) return;
    if(form.hasAttribute('data-mt-inline-subscribe')){
      const live=(form.querySelector('[data-preview-mode]')?.dataset.previewMode||form.dataset.previewSubmit)==='live';
      // Live in the editor: a real platform form goes the ordinary way (its CAPTCHA needs the real submit).
      if(live&&shopifyForm(form))return;
      event.preventDefault();event.stopImmediatePropagation();if(!form.reportValidity())return;
      const button=event.submitter||form.querySelector('[type=submit]');
      if(live){if(!form.hasAttribute('data-mt-sending'))inlineSubscribe(form,button,'',false);}
      else previewSubscribe(form,button);
      return;
    }
    if(!say(form).successMessage)return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!form.checkValidity()) {
      const field = form.querySelector(':invalid:not(fieldset)');
      if (field) fieldError(field, (field.type === 'email' && say(form).invalidMessage) || field.validationMessage);
      return;
    }
    form.querySelectorAll('[data-mt-error]').forEach(clearFieldError);
    const preview = typeOf(form) === 'contact' ? '' : ' Sign-ups are saved to Customers on your live store.';
    toast(say(form).successMessage + preview, form, say(form).successMs);
  };
  window.materiaForms.handleSubmit=onPreviewSubmit;
  if(!window.__materiaSectionLinkCapture)window.addEventListener('submit',onPreviewSubmit,true);  addEventListener('input', event => {
    const field = event.target;
    if (field?.getAttribute?.('data-mt-error') && field.checkValidity()) clearFieldError(field);
    const form=field?.form;if(form?.dataset.state==='preview'&&emailOf(form)!==form.dataset.subscribedEmail){const button=form.querySelector('[data-subscribed]'),label=button?.querySelector('[data-inline-label]');if(label)label.textContent=button.dataset.inlineOriginalLabel;button?.removeAttribute('data-subscribed');delete form.dataset.state;}
  }, true);

  /* Builder: redraw readable field colours while Forms and fields change.
     Same rules as snippets/field-colors: the field background is the picked
     Background over the scheme (by its opacity), a light tint for Filled, or
     the scheme background; the text is the picked Text colour only at 4.5:1,
     else the scheme text, heading, black or white. */
  const FIELD_KEYS = ['field_text', 'field_background', 'field_style', 'storelib_input_border', 'storelib_input_radius'];
  let fieldState = {};
  try { fieldState = JSON.parse(document.querySelector('script[data-field-settings]')?.textContent || '{}') || {}; } catch (_) { fieldState = {}; }
  /* Colours are parsed here: hex and rgb() at once, anything else (a colour
     name, hsl) once through a hidden probe and remembered. Reading a probe's
     computed colour makes the browser restyle the page first, which on every
     frame of a colour drag was the canvas freezing. */
  let probe = null;
  const named = new Map();
  const parse = text => {
    let m = /^#([0-9a-f]{3,8})$/i.exec(text);
    if (m) {
      let h = m[1];
      if (h.length === 3 || h.length === 4) h = h.replace(/./g, '$&$&');
      if (h.length !== 6 && h.length !== 8) return null;
      return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
    }
    m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/i.exec(text);
    if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] == null ? 1 : m[5] ? +m[4] / 100 : +m[4] };
    if (/^transparent$/i.test(text)) return { r: 0, g: 0, b: 0, a: 0 };
    return undefined;
  };
  const rgba = value => {
    if (value == null || value === '') return null;
    if (typeof value === 'object') value = value.hex || value.value || value.color || '';
    const text = String(value).trim();
    if (!text) return null;
    const quick = parse(text);
    if (quick !== undefined) return quick;
    if (named.has(text)) return named.get(text);
    if (!probe) { probe = document.createElement('i'); probe.style.display = 'none'; document.body.appendChild(probe); }
    probe.style.color = '';
    probe.style.color = text;
    let out = null;
    if (probe.style.color) {
      const m = getComputedStyle(probe).color.match(/rgba?\(([^)]+)\)/);
      if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); out = { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
    }
    named.set(text, out);
    return out;
  };
  const lin = v => { const c = v / 255; return c * (0.012522878 + c * (0.682171111 + c * 0.305306011)); };
  const lum = c => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  const ratio = (a, b) => { const x = lum(a) + 0.05, y = lum(b) + 0.05; return x > y ? x / y : y / x; };
  const mix = (a, b, w) => ({ r: a.r * w + b.r * (1 - w), g: a.g * w + b.g * (1 - w), b: a.b * w + b.b * (1 - w) });
  const css = c => `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;
  const schemeOf = el => {
    const cs = getComputedStyle(el);
    const get = name => rgba(cs.getPropertyValue(name).trim());
    return { bg: get('--color-background') || { r: 255, g: 255, b: 255 }, text: get('--color-text'), heading: get('--color-heading') };
  };
  const fieldsFor = (scheme, s) => {
    const style = String(s.field_style || 'outline');
    const own = rgba(s.field_text);
    const fb = rgba(s.field_background);
    let surface = scheme.bg;
    if (fb && fb.a > 0) surface = mix(fb, scheme.bg, Math.min(1, fb.a));
    else if (style === 'filled' && scheme.text) surface = mix(scheme.text, scheme.bg, 0.06);
    const list = [own && own.a > 0 ? own : null, scheme.text, scheme.heading].filter(Boolean);
    let text = list.find(c => ratio(c, surface) >= 4.5);
    if (!text) text = Math.pow(lum(surface) + 0.05, 2) > 0.0525 ? { r: 0, g: 0, b: 0 } : { r: 255, g: 255, b: 255 };
    let placeholder = text;
    for (const w of [0.62, 0.72, 0.82, 0.9]) { const c = mix(text, surface, w); if (ratio(c, surface) >= 4.5) { placeholder = c; break; } }
    let out = `--field-surface:${css(surface)} !important;--field-text:${css(text)} !important;--field-placeholder:${css(placeholder)} !important;--field-placeholder-opacity:1 !important;--input-color:var(--field-text) !important;--input-placeholder-color:var(--field-placeholder) !important;`;
    // Explicitly reset cleared pickers so the original saved color cannot leak
    // through the live preview. Keep the same per-scheme contrast protection.
    out += '--input-bg:' + (style === 'underline' && !(fb && fb.a > 0) ? 'transparent' : 'var(--field-surface)') + ' !important;';
    const border = rgba(s.storelib_input_border);
    out += '--input-border-color:' + (border ? `rgba(${border.r},${border.g},${border.b},${border.a})` : style === 'filled' ? 'transparent' : 'var(--color-border)') + ' !important;';
    return out;
  };
  const schemeClasses = () => {
    const found = new Set();
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch (_) { continue; }
      for (const rule of rules || []) {
        if (!rule.selectorText || !rule.style?.getPropertyValue('--field-surface')) continue;
        (rule.selectorText.match(/\.color-[\w-]+/g) || []).forEach(c => found.add(c.slice(1)));
      }
    }
    document.querySelectorAll('[class*="color-"]').forEach(el => el.classList.forEach(c => { if (/^color-[\w-]+$/.test(c)) found.add(c); }));
    return [...found];
  };
  /* The page's scheme colours are read once (all schemes in one pass, one
     restyle) and kept until a change is let go or a section is drawn again.
     While a scheme is dragged its colours come from the builder's own values,
     so a drag frame reads no style, adds no element and writes one sheet. */
  let cache = null;
  const liveSchemes = {};
  const readSchemes = () => {
    const classes = schemeClasses();
    const box = document.createElement('div');
    box.style.display = 'none';
    box.setAttribute('aria-hidden', 'true');
    const items = classes.map(name => { const el = document.createElement('i'); el.className = name; box.appendChild(el); return el; });
    document.body.appendChild(box);
    const root = schemeOf(html);
    const byClass = new Map(classes.map((name, i) => [name, schemeOf(items[i])]));
    box.remove();
    // The scheme the page itself (:root) is drawn in.
    const same = (a, b) => (!a && !b) || (a && b && a.r === b.r && a.g === b.g && a.b === b.b);
    let rootClass = null;
    for (const [name, c] of byClass) if (same(c.bg, root.bg) && same(c.text, root.text) && same(c.heading, root.heading)) { rootClass = name; break; }
    return { classes, root, byClass, rootClass };
  };
  const liveScheme = (name, read) => {
    const s = name && liveSchemes[name.replace(/^color-/, '')];
    if (!s) return read;
    const v = s.settings || s;
    return { bg: rgba(v.background) || read.bg, text: rgba(v.text_color) || read.text, heading: rgba(v.heading_color) || read.heading };
  };
  let lastOut = null;
  const redrawFields = () => {
    const s = fieldState;
    const style = String(s.field_style || 'outline');
    const radius = Number(s.storelib_input_radius);
    if (!cache) cache = readSchemes();
    let out = 'html:root{';
    if (style === 'underline') out += '--field-border-widths:0 0 var(--inputs-border-width, 1px) 0 !important;' + (isFinite(radius) && radius >= 0 ? '' : '--input-border-radius:0px !important;');
    else out += '--field-border-widths:var(--inputs-border-width, 1px) !important;';
    out += fieldsFor(liveScheme(cache.rootClass, cache.root), s) + '}';
    for (const name of cache.classes) out += `html .${name}, .${name}.${name}{${fieldsFor(liveScheme(name, cache.byClass.get(name)), s)}}`;
    if (out === lastOut && document.getElementById('materia-field-live')) return;
    lastOut = out;
    let tag = document.getElementById('materia-field-live');
    if (!tag) { tag = document.createElement('style'); tag.id = 'materia-field-live'; document.head.appendChild(tag); }
    tag.textContent = out;
  };
  let queued = 0;
  document.addEventListener('storelib:settings-change', event => {
    const detail = event.detail || {};
    const changed = detail.settings || detail;
    const keys = Object.keys(changed).filter(k => FIELD_KEYS.includes(k) || k === 'color_schemes');
    if (!keys.length) return;
    keys.forEach(k => { fieldState[k] = changed[k]; });
    if (changed.color_schemes && typeof changed.color_schemes === 'object') Object.assign(liveSchemes, changed.color_schemes);
    // Let go: the page now carries the new colours; read them again once.
    if (detail.live !== true) cache = null;
    // One redraw per frame however many changes arrive, after the theme's
    // own live preview has written the scheme colours.
    if (!queued) queued = requestAnimationFrame(() => { queued = 0; redrawFields(); });
  });
  ['storelib:section-load', 'shopify:section:load'].forEach(name => document.addEventListener(name, () => { cache = null; }));
  window.materiaForms.redrawFields = redrawFields;
})();
