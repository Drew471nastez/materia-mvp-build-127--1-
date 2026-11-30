/* hotspotsection-run: moved from sections/hotspotsection.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
        (function () {
          var root = document.currentScript.closest('.shopify-section') || document;
          var list = root.querySelector('[data-hss-list]'); if (!list || list.dataset.bound) return; list.dataset.bound = '1';
          var spotOf = function (id) { return root.querySelector('[data-pch-spot][data-pch-block="' + id + '"]'); };
          var rowOf = function (id) { return list.querySelector('[data-hss-for="' + id + '"]'); };
          var hot = function (id, on) { var sp = spotOf(id), r = rowOf(id); if (sp) sp.toggleAttribute('data-hss-hot', on); if (r) r.toggleAttribute('data-hss-hot', on); };
          list.querySelectorAll('[data-hss-for]').forEach(function (row) {
            var id = row.dataset.hssFor;
            row.addEventListener('pointerenter', function () { hot(id, true); });
            row.addEventListener('pointerleave', function () { hot(id, false); });
            row.addEventListener('focus', function () { hot(id, true); });
            row.addEventListener('blur', function () { hot(id, false); });
            var go = function (e) { if (e.target.closest('a')) return; var sp = spotOf(id), dot = sp && sp.querySelector('[data-pch-dot]'); if (!dot) return; if (matchMedia('(max-width: 749px)').matches) sp.closest('[data-pch-stage]').scrollIntoView({ behavior: 'smooth', block: 'center' }); dot.click(); };
            row.addEventListener('click', go);
            row.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } });
          });
          root.querySelectorAll('[data-pch-spot]').forEach(function (sp) {
            var id = sp.dataset.pchBlock;
            sp.addEventListener('pointerenter', function () { hot(id, true); });
            sp.addEventListener('pointerleave', function () { hot(id, false); });
          });
        })();
      
})();
