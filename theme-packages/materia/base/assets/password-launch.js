(() => {
  if(window.MateriaPasswordLaunch)return;
  const calendarOk=function(s){var m=/^\s*(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(s||''));if(!m)return true;var y=+m[1],mo=+m[2],d=+m[3];return mo>=1&&mo<=12&&d>=1&&d<=new Date(Date.UTC(y,mo,0)).getUTCDate();};
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const paint=()=>{

   document.querySelectorAll('[data-password-launch] video').forEach(video=>{
    let visible=false;if(!document.hidden&&!reduced.matches){const rect=video.getBoundingClientRect();visible=rect.bottom>0&&rect.top<innerHeight;}
    if(video._pwVisible===visible)return;video._pwVisible=visible;
    if(visible){const playing=video.play();playing?.catch(()=>{});}else video.pause();
   });
   document.querySelectorAll('[data-launch-date]').forEach(el=>{
    if(document.hidden||!el.isConnected)return;
    const rect=el.getBoundingClientRect();if(rect.bottom<0||rect.top>innerHeight)return;
    const end=calendarOk(el.dataset.launchDate)?Date.parse(el.dataset.launchDate):NaN,left=Math.max(0,Math.floor((end-Date.now())/1000));
    el.hidden=!Number.isFinite(end)||left===0;const block=el.closest('.pw-launch__block');if(block)block.hidden=el.hidden;if(el.hidden)return;
    const values={days:Math.floor(left/86400),hours:Math.floor(left/3600)%24,minutes:Math.floor(left/60)%60,seconds:left%60};
    for(const [unit,value]of Object.entries(values)){const node=el.querySelector('[data-launch-unit="'+unit+'"]'),text=String(value).padStart(2,'0');if(node&&node.textContent!==text)node.textContent=text;}
   });
  };
  const setup=()=>{
    const launch=document.querySelector('[data-password-launch]'),main=launch?.closest('main');
    const sections=main?[...main.children].filter(el=>el.matches('.shopify-section,[data-section-id]')):[];
    const onlyLaunch=Boolean(launch&&main&&(main.classList.contains('password-main')||(sections.length===1&&sections[0].contains(launch))));
    document.body.toggleAttribute('data-launch-page',onlyLaunch);
    if(onlyLaunch)document.querySelectorAll('footer').forEach(footer=>{
      const copy=footer.cloneNode(true);copy.querySelectorAll('style,script,[hidden]').forEach(el=>el.remove());
      footer.toggleAttribute('data-launch-empty-footer',!copy.textContent.trim()&&!copy.querySelector('img,svg,input,button,video'));
    });
    paint();
  };
  document.addEventListener('storelib:section-load',setup);document.addEventListener('shopify:section:load',setup);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup,{once:true});else setup();
  reduced.addEventListener?.('change',paint);
  document.addEventListener('storelib:section-load',paint);document.addEventListener('shopify:section:load',paint);document.addEventListener('visibilitychange',paint);
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',paint);else paint();
  setInterval(paint,1000);window.MateriaPasswordLaunch={paint};
})();

/* Password entry (Coming soon page): the link opens a panel that slides open, or a pop-up.
   A wrong password comes back from the platform with an error: the entry is open again on load
   and the field has focus. One set of listeners on the document, so editor redraws add none. */
(() => {
  if (window.MateriaPasswordEntry) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const focusField = root => { const f = root && root.querySelector('input[type=password]'); if (f) setTimeout(() => f.focus({preventScroll: true}), 30); };
  const setPanel = (wrap, open, animate) => {
    const btn = wrap.querySelector('[data-pw-toggle]'), body = wrap.querySelector('[data-pw-body]'); if (!btn || !body) return;
    if (body._pwAnim) { body._pwAnim.cancel(); body._pwAnim = null; }
    btn.setAttribute('aria-expanded', String(open));
    if (open) {
      body.hidden = false;
      if (animate && !reduced.matches && body.animate) {
        const h = body.scrollHeight;
        body._pwAnim = body.animate([{height: '0px', opacity: 0}, {height: h + 'px', opacity: 1}], {duration: 320, easing: 'cubic-bezier(.22,1,.36,1)'});
        body._pwAnim.onfinish = () => { body._pwAnim = null; };
      }
      focusField(body);
    } else if (animate && !reduced.matches && body.animate) {
      const h = body.scrollHeight;
      body._pwAnim = body.animate([{height: h + 'px', opacity: 1}, {height: '0px', opacity: 0}], {duration: 240, easing: 'ease'});
      body._pwAnim.onfinish = () => { body.hidden = true; body._pwAnim = null; };
    } else body.hidden = true;
  };
  const closeDialog = dialog => {
    if (!dialog || !dialog.open || dialog.classList.contains('is-closing')) return;
    if (reduced.matches) return dialog.close();
    dialog.classList.add('is-closing');
    setTimeout(() => { dialog.classList.remove('is-closing'); dialog.close(); }, 220);
  };
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('[data-pw-toggle],[data-pw-open],[data-pw-close]');
    if (t) {
      if (t.matches('[data-pw-toggle]')) { const wrap = t.closest('[data-pw-panel]'); setPanel(wrap, t.getAttribute('aria-expanded') !== 'true', true); }
      else if (t.matches('[data-pw-open]')) { const d = t.parentElement.querySelector('[data-pw-dialog]'); if (d && !d.open) { d.showModal(); focusField(d); } }
      else closeDialog(t.closest('[data-pw-dialog]'));
      return;
    }
    if (e.target.matches && e.target.matches('[data-pw-dialog]')) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog(e.target); }
  });
  document.addEventListener('cancel', e => { if (e.target.matches && e.target.matches('[data-pw-dialog]')) { e.preventDefault(); closeDialog(e.target); } }, true);
  const restore = (root = document) => {
    root.querySelectorAll('[data-pw-error]').forEach(err => {
      const wrap = err.closest('[data-pw-panel]'), dialog = err.closest('[data-pw-dialog]');
      if (wrap) setPanel(wrap, true, false);
      else if (dialog && !dialog.open) { dialog.showModal(); focusField(dialog); }
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => restore(), {once: true}); else restore();
  document.addEventListener('shopify:section:load', e => restore(e.target));
  window.MateriaPasswordEntry = {restore};
})();
