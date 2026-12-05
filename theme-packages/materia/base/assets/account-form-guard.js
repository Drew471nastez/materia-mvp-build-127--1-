/* Materia Themes. Account forms (sign in, create account, password reset and recovery, activation,
   addresses) post once: a second click or Enter while the page is on its way is ignored, and the
   button shows it is busy. Without this a double tap on a slow connection sent two sign-ins (the platform
   can answer the second with a challenge) or two sign-ups (the second fails with "email taken").
   A form a script sends itself (it cancels the submit) is left alone. */
(() => {
  if (window.MateriaAccountFormGuard) return;
  window.MateriaAccountFormGuard = true;
  const TYPES = ['customer_login', 'create_customer', 'recover_customer_password', 'reset_customer_password', 'activate_customer_password', 'customer_address'];
  const isAccount = (f) => {
    const t = f && f.tagName === 'FORM' && f.querySelector('input[name="form_type"]');
    return !!t && TYPES.includes(t.value);
  };
  // Capture: a form already on its way takes no second submit.
  document.addEventListener('submit', (e) => {
    const f = e.target;
    if (isAccount(f) && f.dataset.mtPosting) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  // Bubble: only once nothing cancelled the submit does the page really post.
  document.addEventListener('submit', (e) => {
    const f = e.target;
    if (!isAccount(f) || e.defaultPrevented) return;
    f.dataset.mtPosting = '1';
    const btn = e.submitter || f.querySelector('[type="submit"]');
    // After this turn, so the button's own name and value still go with the form.
    setTimeout(() => { if (btn && f.dataset.mtPosting) { btn.setAttribute('aria-busy', 'true'); btn.setAttribute('aria-disabled', 'true'); btn.style.pointerEvents = 'none'; } }, 0);
  });
  // Back/forward cache: the page shown again takes a submit again.
  window.addEventListener('pageshow', () => {
    document.querySelectorAll('form[data-mt-posting]').forEach((f) => {
      delete f.dataset.mtPosting;
      f.querySelectorAll('[aria-busy="true"]').forEach((b) => { b.removeAttribute('aria-busy'); b.removeAttribute('aria-disabled'); b.style.pointerEvents = ''; });
    });
  });
})();
