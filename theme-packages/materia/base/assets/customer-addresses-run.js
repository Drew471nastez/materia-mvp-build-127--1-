/* customer-addresses-run: moved from sections/main-addresses.liquid. Each section instance loads this file with its id in data-sid,
   so the code below runs once per instance, exactly as the inline script did. */
(function () {
  var __s = document.currentScript;
  var __sid = __s && __s.getAttribute('data-sid');
  if (!__sid) return;
            (function () {
              var root = document.getElementById('shopify-section-' + __sid);
              if (!root || root.__apAddr) return;
              root.__apAddr = true;
              function provinces(select) {
                var target = document.getElementById(select.getAttribute('data-province-target'));
                var wrap = root.querySelector('[data-province-wrap="' + select.getAttribute('data-province-target') + '"]');
                if (!target) return;
                var option = select.options[select.selectedIndex];
                var list = [];
                try { list = JSON.parse(option ? option.getAttribute('data-provinces') || '[]' : '[]'); } catch (e) {}
                var wanted = target.getAttribute('data-default') || target.value;
                target.innerHTML = '';
                list.forEach(function (p) { var o = document.createElement('option'); o.value = p[0]; o.textContent = p[1]; if (p[0] === wanted || p[1] === wanted) o.selected = true; target.appendChild(o); });
                if (wrap) wrap.hidden = list.length === 0;
              }
              root.querySelectorAll('[data-address-country]').forEach(function (select) {
                var wanted = select.getAttribute('data-default');
                if (wanted) for (var i = 0; i < select.options.length; i++) if (select.options[i].value === wanted || select.options[i].text === wanted) { select.selectedIndex = i; break; }
                provinces(select);
                select.addEventListener('change', function () { var t = document.getElementById(select.getAttribute('data-province-target')); if (t) t.removeAttribute('data-default'); provinces(select); });
              });
              root.querySelectorAll('form[data-confirm]').forEach(function (form) {
                form.addEventListener('submit', function (e) { if (!window.confirm(form.getAttribute('data-confirm'))) e.preventDefault(); });
              });
            })();
          
})();
