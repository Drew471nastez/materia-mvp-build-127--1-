/* Materia Themes. Moved from sections/main-cart-items.liquid. */
                  (function () {
                    if (customElements.get('cart-faq')) return;
                    class CartFaq extends HTMLElement {
                      connectedCallback() {
                        this.querySelectorAll('.cart-faq__question').forEach((btn) => {
                          btn.addEventListener('click', (e) => this.toggle(e, btn));
                        });
                      }
                      closeItem(item) {
                        if (!item || !item.classList.contains('is-open')) return;
                        const panel = item.querySelector('.cart-faq__panel');
                        const btn = item.querySelector('.cart-faq__question');
                        // Pin current height, then drop to 0 next frame so the
                        // transition has a concrete start value (auto/none -> 0
                        // would otherwise skip the animation).
                        if (panel) {
                          panel.style.maxHeight = panel.scrollHeight + 'px';
                          // force reflow
                          void panel.offsetHeight;
                          requestAnimationFrame(() => {
                            panel.style.maxHeight = '0px';
                          });
                        }
                        item.classList.remove('is-open');
                        btn?.setAttribute('aria-expanded', 'false');
                      }
                      openItem(item) {
                        const panel = item.querySelector('.cart-faq__panel');
                        const btn = item.querySelector('.cart-faq__question');
                        item.classList.add('is-open');
                        btn?.setAttribute('aria-expanded', 'true');
                        if (!panel) return;
                        panel.style.maxHeight = panel.scrollHeight + 'px';
                        const onEnd = (ev) => {
                          if (ev.propertyName !== 'max-height') return;
                          if (item.classList.contains('is-open')) {
                            // Release to natural height so dynamic content grows.
                            panel.style.maxHeight = 'none';
                          }
                          panel.removeEventListener('transitionend', onEnd);
                        };
                        panel.addEventListener('transitionend', onEnd);
                      }
                      toggle(e, btn) {
                        e.preventDefault();
                        const item = btn.closest('.cart-faq__item');
                        const isOpen = item.classList.contains('is-open');
                        // One-at-a-time: close any other open item
                        this.querySelectorAll('.cart-faq__item.is-open').forEach((openItem) => {
                          if (openItem !== item) this.closeItem(openItem);
                        });
                        if (isOpen) this.closeItem(item);
                        else this.openItem(item);
                      }
                    }
                    if (!customElements.get('cart-faq')) customElements.define('cart-faq', CartFaq);
                  })();
                
