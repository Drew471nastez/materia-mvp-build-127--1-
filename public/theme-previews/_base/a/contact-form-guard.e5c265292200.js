/* Materia Themes. Contact forms ({% form 'contact' %} with snippets/contact-form-guard):
   - honeypot: a filled "mt_hp_website" field means a bot, the form is not sent;
   - accessible validation: the browser's own checks (required, email, tel), shown as a
     message under the field (role=alert, aria-invalid, aria-describedby), focus on the
     first field to fix, messages clear as the shopper types;
   - one send only: the button is disabled while the page posts. */
(function () {
  if (window.MateriaContactGuard) return;
  window.MateriaContactGuard = true;
  /* Messages come from the store's language files (snippets/contact-form-guard prints them as data
     attributes, read when a form is first checked); without them the browser's own wording is used. */
  let T;
  const texts = () => {
    if (T !== undefined) return T;
    const src = document.querySelector('[data-mt-guard-text]');
    T = src ? { required: src.dataset.required, email: src.dataset.email, choose: src.dataset.choose, tick: src.dataset.tick, invalid: src.dataset.invalid } : null;
    return T;
  };
  const msgFor = el => {
    const T = texts();
    if (!T) return el.validationMessage;
    const v = el.validity;
    if (el.type === 'checkbox') return T.tick;
    if (v.valueMissing) return el.tagName === 'SELECT' ? T.choose : T.required;
    if (v.typeMismatch && el.type === 'email') return T.email;
    return el.validationMessage || T.invalid;
  };
  let uid = 0;
  const show = (el, text) => {
    let m = el.mtErr;
    if (!m) {
      m = document.createElement('p'); m.className = 'mt-field-error'; m.id = 'mt-err-' + (++uid); m.setAttribute('role', 'alert');
      const host = el.closest('.form-floating, .cfs__field, .contact-subject, .contact-privacy, .cp-field') || el.parentElement;
      host.insertAdjacentElement(el.type === 'checkbox' ? 'afterend' : 'beforeend', m);
      el.mtErr = m;
      const d = (el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean); d.push(m.id); el.setAttribute('aria-describedby', d.join(' '));
    }
    m.textContent = text; m.hidden = false; el.setAttribute('aria-invalid', 'true');
  };
  const clear = el => { if (el.mtErr) { el.mtErr.hidden = true; el.mtErr.textContent = ''; } el.removeAttribute('aria-invalid'); };
  const style = document.createElement('style');
  style.textContent = '.mt-field-error{margin:6px 0 0;font-size:13px;line-height:1.4;color:var(--notify-error-color,#c0392b)}.mt-field-error[hidden]{display:none}[aria-invalid="true"]:not([type=checkbox]){border-color:var(--notify-error-color,#c0392b)!important}';
  document.head.appendChild(style);
  const isContact = f => f && f.tagName === 'FORM' && f.querySelector('input[name="form_type"][value="contact"]');
  const fields = f => [...f.elements].filter(el => el.willValidate && el.name !== 'mt_hp_website');
  document.addEventListener('submit', e => {
    const f = e.target; if (!isContact(f)) return;
    const hp = f.querySelector('[name="mt_hp_website"]');
    if (hp && hp.value) { e.preventDefault(); return; }
    let first = null;
    for (const el of fields(f)) { if (el.checkValidity()) clear(el); else { show(el, msgFor(el)); first = first || el; } }
    if (first) { e.preventDefault(); first.focus({ preventScroll: false }); return; }
    if (f.dataset.mtSending) { e.preventDefault(); return; }
    f.dataset.mtSending = '1';
    const btn = f.querySelector('[type="submit"]'); if (btn) { btn.setAttribute('aria-busy', 'true'); btn.disabled = true; }
    // Back/forward cache: give the button back if the page is shown again.
    window.addEventListener('pageshow', () => { delete f.dataset.mtSending; if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); } }, { once: true });
  }, true);
  // The theme's own checks are done above, so the browser's bubbles stay away (the form still validates without this script).
  const mark = () => document.querySelectorAll('form').forEach(f => { if (isContact(f)) f.noValidate = true; });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mark); else mark();
  document.addEventListener('shopify:section:load', mark);
  const recheck = e => { const el = e.target; if (el.mtErr && !el.mtErr.hidden && el.checkValidity()) clear(el); };
  document.addEventListener('input', recheck, true); document.addEventListener('change', recheck, true);
})();
