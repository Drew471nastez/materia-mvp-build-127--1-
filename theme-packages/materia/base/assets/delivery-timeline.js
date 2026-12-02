/* Materia Themes. Delivery timeline block: live countdown to the store's daily cutoff and the
   shipped / delivered date ranges, skipping weekends and listed holidays when set. */
(() => {
  if (window.MateriaDeliveryTimeline) return;
  window.MateriaDeliveryTimeline = true;
  const pad = n => String(n).padStart(2, '0');
  // Store offset like "+0200" -> minutes.
  const offsetMin = s => { const m = /^([+-])(\d{2})(\d{2})$/.exec(s || ''); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : -new Date().getTimezoneOffset(); };
  // A Date whose UTC fields read as store wall-clock time.
  const storeNow = off => new Date(Date.now() + off * 60000);
  const key = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  function setup(el) {
    if (el.__dtl) return; el.__dtl = true;
    const off = offsetMin(el.dataset.offset);
    const [ch, cm] = (el.dataset.cutoff || '14:00').split(':').map(n => parseInt(n, 10) || 0);
    const skipWeekends = el.dataset.weekends === 'skip';
    const holidays = new Set((el.dataset.holidays || '').split(/[\s,]+/).filter(Boolean));
    const workday = d => !(skipWeekends && (d.getUTCDay() === 0 || d.getUTCDay() === 6)) && !holidays.has(key(d));
    const addWork = (d, n) => { const x = new Date(d); let i = 0; while (i < n) { x.setUTCDate(x.getUTCDate() + 1); if (workday(x)) i++; } return x; };
    let fmt;
    try { fmt = new Intl.DateTimeFormat(el.dataset.locale || document.documentElement.lang || undefined, { month: 'long', day: 'numeric', timeZone: 'UTC' }); }
    catch (e) { fmt = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', timeZone: 'UTC' }); }
    const range = (a, b) => { if (key(a) === key(b)) return fmt.format(a); try { if (fmt.formatRange) return fmt.formatRange(a, b); } catch (e) {} return `${fmt.format(a)} – ${fmt.format(b)}`; };
    const cd = el.querySelector('[data-dtl-countdown]');
    const ordered = el.querySelector('[data-dtl-ordered]');
    const todayLabel = ordered ? ordered.textContent : '';
    const tick = () => {
      const now = storeNow(off);
      // The order day: today if it's a working day before the cutoff, else the next working day.
      let order = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      const cutToday = new Date(order); cutToday.setUTCHours(ch, cm, 0, 0);
      let target = cutToday;
      if (!workday(order) || now >= cutToday) {
        do { order.setUTCDate(order.getUTCDate() + 1); } while (!workday(order));
        target = new Date(order); target.setUTCHours(ch, cm, 0, 0);
      }
      const left = Math.max(0, target - now);
      const h = Math.floor(left / 3600000), m = Math.floor(left % 3600000 / 60000);
      if (cd) cd.textContent = `${pad(h)} ${cd.dataset.h || 'Hrs'} ${pad(m)} ${cd.dataset.m || 'Min'}`;
      const p = +el.dataset.pmin || 0, P = +el.dataset.pmax || p, t = +el.dataset.tmin || 0, T = +el.dataset.tmax || t;
      const sh1 = addWork(order, p), sh2 = addWork(order, P);
      const d1 = addWork(sh1, t), d2 = addWork(sh2, T);
      const isToday = key(order) === key(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())));
      if (ordered) ordered.textContent = isToday ? todayLabel : fmt.format(order);
      const s = el.querySelector('[data-dtl-shipped]'), d = el.querySelector('[data-dtl-delivered]');
      if (s) s.textContent = range(sh1, sh2);
      if (d) d.textContent = range(d1, d2);
    };
    tick();
    el.__dtlTimer = setInterval(tick, 30000);
  }
  const run = root => (root || document).querySelectorAll('[data-delivery-timeline]').forEach(setup);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => run()); else run();
  document.addEventListener('shopify:section:load', e => run(e.target));
  document.addEventListener('shopify:block:select', e => run(e.target.parentNode || document));
  document.addEventListener('shopify:section:unload', e => e.target.querySelectorAll('[data-delivery-timeline]').forEach(el => clearInterval(el.__dtlTimer)));
})();
