/* Materia Themes. Developed By Materia Themes. */
function debounce(fn, wait) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn.apply(this, args), wait);
  };
}

/* The Cart API answers a refused change with a status, not a cart: 422 with
   a description ("You can only add 5 of this item to your cart."), 429 when
   changes come too fast, 5xx when it is busy. Returns the message to show,
   or null when the answer is a cart. */
window.materiaCartFailure = window.materiaCartFailure || function (status, data) {
  const failed = !(status >= 200 && status < 300) || !data || typeof data !== "object" || data.errors || Number(data.status) >= 400;
  if (!failed) return null;
  const generic = window.cartStrings?.error || "There was an error while updating your cart. Please try again.";
  if (status === 429 || status >= 500 || !data || typeof data !== "object") return generic;
  const detail = data.errors || data.description;
  if (typeof detail === "string" && detail.trim()) return detail.trim();
  if (detail && typeof detail === "object") {
    const text = Object.values(detail).flat().filter((v) => typeof v === "string").join(" ").trim();
    if (text) return text;
  }
  return generic;
};
window.materiaEscapeText = window.materiaEscapeText || ((text) => String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]));

var CartUtils = window.CartUtils || class CartUtils {
  /**
   * Update cart count display across all cart count elements
   * @param {number} itemCount - Number of items in cart
   */
  static updateCartCount(itemCount) {
    document.querySelectorAll(".cart-count").forEach((el) => {
      if (el.classList.contains("cart-count-drawer")) {
        el.innerHTML = `(${itemCount})`;
      } else {
        el.innerHTML = itemCount > 100 ? "~" : itemCount;
      }
    });
  }

  /**
   * Update header total price if element exists
   * @param {Object} cartData - Cart data object
   */
  static updateHeaderTotalPrice(cartData) {
    const headerTotalPrice = document.querySelector("header-total-price");
    if (headerTotalPrice && typeof headerTotalPrice.updateTotal === "function") {
      headerTotalPrice.updateTotal(cartData);
    }
  }

  /**
   * Update free shipping progress bar
   * @param {number} subtotalPrice - Items subtotal price
   */
  static updateFreeShippingBar(subtotalPrice) {
    const cartFreeShip = document.querySelector("free-ship-progress-bar");
    if (cartFreeShip) {
      cartFreeShip.init(subtotalPrice);
    }
  }

  /**
   * Update cart totals section
   * @param {Object} sections - Parsed sections data
   * @param {string} totalsSelector - CSS selector for totals
   */
  static updateCartTotals(sections, totalsSelector = ".cart-info .totals") {
    const mainCartItems = document.getElementById("main-cart-items");
    if (!mainCartItems || !sections) return;

    const totalsHTML = CartUtils.getSectionInnerHTML(
      sections[mainCartItems.dataset.id],
      totalsSelector
    );
    const totalsContent = document.querySelector(totalsSelector);
    
    if (totalsHTML && totalsContent) {
      totalsContent.innerHTML = totalsHTML;
    }
  }

  /**
   * Parse HTML section and return inner HTML
   * @param {string} html - HTML string to parse
   * @param {string} selector - CSS selector
   * @returns {string} - Inner HTML or empty string
   */
  static getSectionInnerHTML(html, selector) {
    try {
      return new DOMParser()
        .parseFromString(html, "text/html")
        .querySelector(selector)?.innerHTML || "";
    } catch (error) {
      console.error("Error parsing HTML section:", error);
      return "";
    }
  }

  /**
   * Update gift form event listeners
   * @param {HTMLElement} cartInstance - Cart instance for binding methods
   */
  static updateGiftFormListeners(cartInstance) {
    const giftFormMinicart = document.getElementById("gift_form_minicart");
    if (giftFormMinicart) {
      giftFormMinicart.addEventListener("change", (event) => {
        if (event.currentTarget.checked) {
          cartInstance.addGiftwrapCartClick(giftFormMinicart);
        } else {
          cartInstance.updateQuantity(event.currentTarget.dataset.index, 0);
        }
      });
    }
  }

  /**
   * Comprehensive cart UI update after API responses
   * @param {Object} options - Update options
   * @param {Object} options.parsedState - Parsed API response
   * @param {Array} options.sectionsToRender - Sections to update
   * @param {HTMLElement} options.cartInstance - Cart instance
   * @param {string} options.totalsSelector - Totals selector
   */
  static updateCartUI({ parsedState, sectionsToRender, cartInstance, totalsSelector = ".cart-info .totals" }) {
    // Update cart count
    if (parsedState.item_count !== undefined) {
      CartUtils.updateCartCount(parsedState.item_count);
      CartUtils.updateHeaderTotalPrice(parsedState);
    }

    // Update cart sections
    if (parsedState.item_count == 0) {
      // Same as the server-rendered empty cart: the page heading steps aside
      // and the "Your cart is empty" title becomes the page's only h1.
      document.querySelectorAll(".template-cart .sec__page-heading").forEach((heading) => {
        heading.classList.remove("flex");
        heading.classList.add("hidden");
      });
      sectionsToRender.forEach((section) => {
        const elementToReplace = document.querySelector("#main-cart-items");
        if (elementToReplace) {
          elementToReplace.innerHTML = CartUtils.getSectionInnerHTML(
            parsedState.sections[section.section],
            "#main-cart-items"
          );
        }
      });
    } else {
      sectionsToRender.forEach((section) => {
        const elementToReplace =
          document.getElementById(section.id)?.querySelector(section.selector) ||
          document.getElementById(section.id);
        
        if (elementToReplace) {
          elementToReplace.innerHTML = CartUtils.getSectionInnerHTML(
            parsedState.sections[section.section],
            section.selector
          );
        }
      });

      // Update totals
      CartUtils.updateCartTotals(parsedState.sections, totalsSelector);

      // Update gift section
      CartUtils.updateGiftSection(parsedState.sections, cartInstance);
    }

    // Update free shipping
    CartUtils.updateFreeShippingBar(parsedState.total_price);

    // Reinitialize components
    BlsLazyloadImg.init();
  }

  /**
   * Update gift section
   * @param {Object} sections - Parsed sections
   * @param {HTMLElement} cartInstance - Cart instance
   */
  static updateGiftSection(sections, cartInstance) {
    const mainCartItems = document.getElementById("main-cart-items");
    if (!mainCartItems || !sections) return;

    const html = new DOMParser().parseFromString(
      sections[mainCartItems.dataset.id],
      "text/html"
    );
    
    const cartGiftHtml = html.getElementById("gift");
    const cartGift = document.getElementById("gift");

    if (cartGift && cartGiftHtml) {
      cartGift.innerHTML = cartGiftHtml.innerHTML;
      CartUtils.updateGiftFormListeners(cartInstance);
    }
  }

  /**
   * Show toast message with unified styling
   * @param {string} message - Message to display
   * @param {string} type - Type of toast (success/error)
   */
  static showToast(message, type = "success") {
    const isSuccess = type === "success";
    const iconColor = isSuccess ? "#137F24" : "#D0473E";
    const className = isSuccess
      ? "newsletter-form__message--success success"
      : "line-item-error-1 error";
    const modalType = isSuccess ? "modal-success" : "modal-error";

    const iconPath = isSuccess
      ? `<path d="m6.033 8.992 1.972 1.98 3.952-3.96"/><path d="M7.973 1.178c.565-.482 1.49-.482 2.062 0l1.293 1.113c.245.213.704.385 1.03.385h1.392c.867 0 1.579.712 1.579 1.579v1.39c0 .32.172.786.384 1.032l1.113 1.292c.483.565.483 1.49 0 2.062l-1.113 1.293a1.813 1.813 0 0 0-.384 1.03v1.392c0 .867-.712 1.579-1.58 1.579h-1.39c-.32 0-.786.172-1.031.384l-1.293 1.113c-.564.483-1.489.483-2.062 0L6.681 15.71a1.813 1.813 0 0 0-1.031-.384H4.234c-.867 0-1.579-.712-1.579-1.58v-1.398c0-.32-.172-.778-.376-1.023l-1.105-1.301c-.474-.565-.474-1.48 0-2.045L2.28 6.677c.204-.246.376-.704.376-1.023V4.247c0-.868.712-1.58 1.58-1.58H5.65c.319 0 .785-.171 1.03-.384l1.293-1.105Z"/>`
      : `<path d="M7.977 1.198c.573-.482 1.498-.482 2.054 0l1.293 1.105a1.89 1.89 0 0 0 1.039.376h1.39c.868 0 1.58.712 1.58 1.58v1.39c0 .328.171.786.376 1.031l1.105 1.293c.482.573.482 1.497 0 2.054l-1.105 1.292c-.204.246-.376.704-.376 1.031v1.391c0 .867-.712 1.58-1.58 1.58h-1.39c-.328 0-.786.171-1.031.376L10.039 16.8c-.573.483-1.497.483-2.054 0l-1.292-1.104c-.246-.205-.712-.377-1.031-.377H4.23c-.867 0-1.58-.712-1.58-1.579v-1.399c0-.319-.163-.785-.367-1.023l-1.105-1.3c-.474-.565-.474-1.481 0-2.046l1.105-1.3c.204-.246.368-.705.368-1.024V4.267c0-.868.712-1.58 1.579-1.58h1.415c.328 0 .786-.171 1.031-.376l1.301-1.113ZM7 11l4-4M11 11 7 7"/>`;

    const toastHTML = `
      <div class="mt-10 ${className} form__message inline-flex align-center" tabindex="-1">
        <svg width="18" height="18" fill="none" class="flex-auto">
          <g stroke="${iconColor}" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.3">
            ${iconPath}
          </g>
        </svg>
        <span class="ml-5">${message}</span>
      </div>
    `;

    showToast(toastHTML, 3000, modalType);
  }
}

var CartRemoveButton = window.CartRemoveButton || class CartRemoveButton extends HTMLElement {
  constructor() {
    super();
    this.addEventListener("click", (event) => {
      event.preventDefault();
      const cartItems =
        this.closest("cart-items") || this.closest("cart-drawer-items");
      cartItems.updateQuantity(this.dataset.index, 0);
    });
  }
} 
if (!customElements.get("cart-remove-button")) customElements.define("cart-remove-button", CartRemoveButton);

var CartItems = window.CartItems || class CartItems extends HTMLElement {
  constructor() {
    super();
    this.currentItemCount = Array.from(
      this.querySelectorAll('[name="updates[]"]')
    ).reduce(
      (total, quantityInput) => total + parseInt(quantityInput.value),
      0
    );

    this.debouncedOnChange = debounce((event) => {
      this.onChange(event);
    }, 300);

    this.addEventListener("change", this.debouncedOnChange.bind(this));
    
    // Use CartUtils for gift form listeners
    CartUtils.updateGiftFormListeners(this);
    
    document
      .querySelectorAll(".js-addtocart-page")
      .forEach((upsell) =>
        upsell.addEventListener("click", this.addProductUpSellEvent.bind(this))
      );
  }

  onChange(event) {
    if (!event.target.matches('input[name="updates[]"]')) return;
    this.updateQuantity(
      event.target.dataset.index,
      event.target.dataset.key,
      event.target.value,
      document.activeElement.getAttribute("name"),
      event.target
    );
  }

  getSectionsToRender() {
    return [
      {
        id: "main-cart-items",
        section: document.getElementById("main-cart-items").dataset.id,
        selector: ".js-contents",
      }
    ];
  }

  updateQuantity(line, key, quantity, name, target) {
    quantity = quantity ? quantity : 0;
    const selector = `cart-remove-button[data-index="${line}"]`;
    const cart_item = this.querySelector(selector);
    cart_item?.classList.add("loading");
    
    const body = JSON.stringify({
      line,
      quantity,
      sections: this.getSectionsToRender().map((section) => section.section),
      sections_url: window.location.pathname,
    });

    let answered = false;
    fetch(`${routes.cart_change_url}`, { ...fetchConfig(), ...{ body } })
      .then((response) => response.text().then((text) => ({ status: response.status, text })))
      .then(({ status, text }) => {
        let parsedState = null;
        try { parsedState = JSON.parse(text); } catch (_) {}
        answered = true;

        // 422 (not enough stock), 429 (too fast), 5xx or a page that is not a
        // cart: the field goes back to what the cart holds, and says why.
        const failure = window.materiaCartFailure(status, parsedState);
        if (failure) {
          this.updateMessageErrors(line, failure, target);
          this.disableLoading();
          return;
        }

        // Use CartUtils for comprehensive UI update
        CartUtils.updateCartUI({
          parsedState,
          sectionsToRender: this.getSectionsToRender(),
          cartInstance: this,
          totalsSelector: ".cart-info .totals"
        });

        this.updateLiveRegions(line, key, parsedState.item_count);
        this.disableLoading();
      })
      .catch((e) => {
        console.error(e);
        this.disableLoading();
        // No answer from the cart: the field goes back to what the cart holds, and says why.
        if (!answered && target?.dataset) this.updateMessageErrors(line, window.cartStrings?.error || "There was an error while updating your cart. Please try again.", target);
      })
      .finally(() => {
        BlsLazyloadImg.init();
        cart_item?.classList.remove("loading");
      });
  }

  updateLiveRegions(line, key, itemCount) {
    if (this.currentItemCount === itemCount) {
      const lineItemError =
        document.getElementById(`Line-item-error-${line}`) ||
        document.getElementById(`CartDrawer-LineItemError-${line}`);
      const quantityElement =
        document.getElementById(`Quantity-${line}`) ||
        document.getElementById(`Drawer-quantity-${line}`);
      for (var item of document.querySelectorAll(".cart-item__error-text")) {
        item.classList.remove("error");
      }
      if (lineItemError) {
        {
          lineItemError
            .querySelector(`.cart-item__error-text-${key}`)
            .classList.add("error");
          lineItemError.querySelector(
            `.cart-item__error-text-${key}`
          ).innerHTML = window.cartStrings.quantityError.replace(
            "[quantity]",
            quantityElement.value
          );
        }
      }
    }

    this.currentItemCount = itemCount;
  }

  updateMessageErrors(line, message, target) {
    // A remove button sends no field; a quantity field goes back to the cart's value.
    if (target?.dataset && target.dataset.value != null) target.value = target.dataset.value;
    var wrapperDiv = document.createElement("div");
    var messageDiv = document.createElement("div");
    messageDiv.className = `mt-10 line-item-error-${line} error form__message inline-flex align-center`;
    messageDiv.setAttribute("tabindex", "-1");
    messageDiv.innerHTML = `
  <svg width="18" height="18" fill="none" class="flex-auto">
    <g stroke="#D0473E" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.3">
      <path d="M7.977 1.198c.573-.482 1.498-.482 2.054 0l1.293 1.105a1.89 1.89 0 0 0 1.039.376h1.39c.868 0 1.58.712 1.58 1.58v1.39c0 .328.171.786.376 1.031l1.105 1.293c.482.573.482 1.497 0 2.054l-1.105 1.292c-.204.246-.376.704-.376 1.031v1.391c0 .867-.712 1.58-1.58 1.58h-1.39c-.328 0-.786.171-1.031.376L10.039 16.8c-.573.483-1.497.483-2.054 0l-1.292-1.104c-.246-.205-.712-.377-1.031-.377H4.23c-.867 0-1.58-.712-1.58-1.579v-1.399c0-.319-.163-.785-.367-1.023l-1.105-1.3c-.474-.565-.474-1.481 0-2.046l1.105-1.3c.204-.246.368-.705.368-1.024V4.267c0-.868.712-1.58 1.579-1.58h1.415c.328 0 .786-.171 1.031-.376l1.301-1.113ZM7 11l4-4M11 11 7 7"/>
    </g>
  </svg>
`;
    var span = document.createElement("span");
    span.className = "ml-5";
    span.textContent = message;
    messageDiv.appendChild(span);
    wrapperDiv.appendChild(messageDiv);
    showToast(wrapperDiv.innerHTML, 3000, "modal-error");
  }

  addGiftwrapCartClick(event) {
    const target = event;
    const variant_id = target.getAttribute("data-variant-id");
    const body = JSON.stringify({
      id: String(variant_id),
      quantity: 1,
      sections: this.getSectionsToRender().map((section) => section.section),
      sections_url: window.location.pathname,
    });

    fetch(`${routes.cart_add_url}`, { ...fetchConfig(), ...{ body } })
      .then((response) => response.text())
      .then((state) => {
        const parsedState = JSON.parse(state);
        
        // Fetch updated cart data
        return fetch(((window.Shopify&&window.Shopify.routes&&window.Shopify.routes.root)||'/')+"cart.json")
          .then((res) => res.json())
          .then((cart) => {
            // Update cart count and related elements
            if (cart.item_count !== undefined) {
              CartUtils.updateCartCount(cart.item_count);
              CartUtils.updateHeaderTotalPrice(cart);
              CartUtils.updateFreeShippingBar(cart.total_price);
            }
            return { parsedState, cart };
          });
      })
      .then(({ parsedState }) => {
        // Use CartUtils for UI update
        CartUtils.updateCartUI({
          parsedState,
          sectionsToRender: this.getSectionsToRender(),
          cartInstance: this,
          totalsSelector: ".cart-info .totals"
        });

        this.disableLoading();
      })
      .catch((error) => {
        console.error("Error in addGiftwrapCartClick:", error);
        this.disableLoading();
      });
  }

  toastSuccess(message) {
    CartUtils.showToast(message, "success");
  }

  toastError(message) {
    CartUtils.showToast(message, "error");
  }

  addProductUpSellEvent(event) {
    event.preventDefault();
    const target = event.currentTarget;
    const variant_id = target
      .closest(".product-addtocart-js")
      .getAttribute("data-product-variant-id");
    
    const body = JSON.stringify({
      id: String(variant_id),
      quantity: 1,
      sections: CartUtils.getSectionsToRender().map((section) => section.section),
      sections_url: window.location.pathname,
    });

    fetch(`${routes.cart_add_url}`, { ...fetchConfig(), ...{ body } })
      .then((response) => response.text())
      .then((state) => {
        const parsedState = JSON.parse(state);
        
        // Fetch updated cart data
        return fetch(((window.Shopify&&window.Shopify.routes&&window.Shopify.routes.root)||'/')+"cart.json")
          .then((res) => res.json())
          .then((cart) => {
            // Update cart count and related elements
            if (cart.item_count !== undefined) {
              CartUtils.updateCartCount(cart.item_count);
              CartUtils.updateHeaderTotalPrice(cart);
              CartUtils.updateFreeShippingBar(cart.total_price);
            }
            return { parsedState, cart };
          });
      })
      .then(({ parsedState }) => {
        // Use CartUtils for UI update with different totals selector
        CartUtils.updateCartUI({
          parsedState,
          sectionsToRender: this.getSectionsToRender(),
          cartInstance: this,
          totalsSelector: ".cart__footer .totals"
        });
      })
      .catch((error) => {
        console.error("Error in addProductUpSellEvent:", error);
        this.disableLoading();
      });
  }

  getSectionInnerHTML(html, selector) {
    return CartUtils.getSectionInnerHTML(html, selector);
  }

  enableLoading(line) {
    document.body.classList.add("start", "loading");
    document.activeElement.blur();
  }

  disableLoading() {
    // document.body.classList.add('finish');
    // setTimeout(function () {
    //   document.body.classList.remove('start', 'loading', 'finish');
    // }, 500);
  }
}
if (!customElements.get("cart-items")) customElements.define("cart-items", CartItems);

if (!customElements.get("cart-note")) {
  customElements.define(
    "cart-note",
    class CartNote extends HTMLElement {
      constructor() {
        super();
        this.addEventListener(
          "change",
          debounce((event) => {
            const body = JSON.stringify({ note: event.target.value });
            // The note stays in the field; a refused save says so instead of
            // being lost silently at checkout.
            fetch(`${routes.cart_update_url}`, {
              ...fetchConfig(),
              ...{ body },
            })
              .then((response) => response.text().then((text) => {
                let data = null;
                try { data = JSON.parse(text); } catch (_) {}
                const failure = window.materiaCartFailure(response.status, data);
                if (failure) throw new Error(failure);
              }))
              .catch((error) => {
                const message = error instanceof TypeError ? window.cartStrings?.error : error.message;
                if (message) CartUtils.showToast(window.materiaEscapeText(message), "error");
              });
          }, 300)
        );
      }
    }
  );
}

var CartEstimate = window.CartEstimate || class CartEstimate extends HTMLElement {
  constructor() {
    super();
    this.button = this.querySelector('button[ data-action="shipping"]');
    this.init();
  }
  init() {
    var _this = this;
    this.button.addEventListener("click", _this.onclick.bind(_this));
    this.addonsUpdate();
  }
  addonsUpdate() {
    const address_country = document.getElementById("address_country");
    const address_province = document.getElementById("address_province");
    if (address_country && address_province && address_country.options.length && typeof window.Shopify?.CountryProvinceSelector === 'function') {
      new Shopify.CountryProvinceSelector(
        "address_country",
        "address_province",
        { hideElement: "address_province_container" }
      );
    }

    const discount_code = document.querySelector(".discount_code");
    let code;
    try { code = localStorage.getItem("discount_code"); } catch (_) {}
    if (code && discount_code) {
      document.querySelector(".discount_code").value = code;
    }
  }
  onclick() {
    this.getCartShippingRatesForDestination({
      zip:this.querySelector('#AddressZip')?.value || '',
      country:this.querySelector('#address_country')?.value || '',
      province:this.querySelector('#address_province')?.value || '',
    });
  }
  async getCartShippingRatesForDestination(address) {
    if (this.button.disabled) return;
    const message = this.querySelector('.addon-message');
    if (!message) return;
    this.button.disabled = true;
    this.button.setAttribute('aria-busy', 'true');
    this.button.classList.add('loading');
    message.setAttribute('role', 'status');
    message.setAttribute('aria-live', 'polite');
    message.replaceChildren();
    message.classList.remove('error', 'warning', 'success');
    const line = text => { const p = document.createElement('p'); p.textContent = text; message.appendChild(p); return p; };
    try {
      const query = new URLSearchParams({'shipping_address[zip]':address.zip,'shipping_address[country]':address.country,'shipping_address[province]':address.province});
      const response = await fetch((window.Shopify?.routes?.root || '/') + 'cart/shipping_rates.json?' + query, {credentials:'same-origin', headers:{Accept:'application/json'}});
      const state = await response.json();
      if (!response.ok || !Array.isArray(state.shipping_rates)) {
        const details = state.errors || state;
        const text = typeof details === 'string' ? details : Object.values(details).flat().join(' ');
        throw new Error(text || window.cartStrings?.error || 'Unable to estimate shipping.');
      }
      if (!state.shipping_rates.length) { message.classList.add('warning'); line(window.cartStrings?.no_shipping || ''); return; }
      message.classList.add('success');
      const destination = [address.zip,address.country,address.province].filter(Boolean).join(', ');
      line((window.cartStrings?.shipping_rate || '{{address}}').replace('{{address}}', destination));
      for (const rate of state.shipping_rates) {
        const row = document.createElement('p'), name = document.createElement('span'), price = document.createElement('span');
        row.className = 'cart-shipping-rate';
        name.textContent = String(rate.name || '');
        // The platform gives the rate in units ("8.00"); formatMoney takes cents.
        price.innerHTML = Shopify.formatMoney(Math.round(Number(rate.price) * 100), window.cartStrings?.money_format);
        row.append(name,price); message.appendChild(row);
        const days = Array.isArray(rate.delivery_days) ? rate.delivery_days : [];
        if (message.dataset.showDeliveryDays === 'true' && days.length) {
          const first = days[0], last = days[days.length-1];
          const unit = first > 1 ? message.dataset.deliveryDaysOther : message.dataset.deliveryDayOne;
          const detail = document.createElement('small');
          detail.textContent = (first === last ? first : first + '–' + last) + ' ' + (unit || '');
          name.appendChild(document.createElement('br')); name.appendChild(detail);
        }
      }
    } catch (error) {
      message.classList.remove('success','warning'); message.classList.add('error');
      line(error.message || window.cartStrings?.error || '');
    } finally {
      this.button.disabled = false; this.button.removeAttribute('aria-busy'); this.button.classList.remove('loading');
    }
  }
}
if (!customElements.get("cart-estimate")) customElements.define("cart-estimate", CartEstimate);
var CartDiscount = window.CartDiscount || class CartDiscount extends HTMLElement {
  /** @type {AbortController | null} */
  #activeFetch = null;

  constructor() {
    super();
    this.init();
    this.submitButton = this.querySelector('[type="submit"]');
  }

  init() {
    const form = this.querySelector("form");
    if (form) {
      form.addEventListener("submit", this.applyDiscount);
    }
    this.addEventListener("click", (event) => {
      if (event.target.closest(".cart-discount-remove")) {
        this.removeDiscount(event);
      }
    });
  }

  #createAbortController() {
    if (this.#activeFetch) {
      this.#activeFetch.abort();
    }

    const abortController = new AbortController();
    this.#activeFetch = abortController;
    return abortController;
  }

  /**
   * Common method to update cart with discount changes
   * @param {string[]} discountCodes - Array of discount codes
   * @param {AbortController} abortController - Abort controller for the request
   * @returns {Promise<Object>} - Cart update response
   */
  async #updateCartDiscount(discountCodes, abortController) {
    const body = JSON.stringify({
      discount: discountCodes.join(","),
      sections: this.getSectionsToRender().map((section) => section.section),
      sections_url: window.location.pathname,
    });

    const response = await fetch(routes.cart_update_url, {
      ...fetchConfig(),
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body,
      signal: abortController.signal,
    });

    const text = await response.text();
    let data = null;
    try { data = JSON.parse(text); } catch (_) {}
    const failure = window.materiaCartFailure(response.status, data);
    if (failure) {
      const error = new Error(failure);
      error.cartMessage = failure;
      throw error;
    }
    return data;
  }

  /**
   * Common method to update UI after cart changes
   * @param {Object} data - Cart response data
   */
  #updateCartUI(data) {
    // Update main cart sections
    this.getSectionsToRender().forEach((section) => {
      if (data.sections && data.sections[section.section]) {
        const elementToReplace =
          document
            .getElementById(section.id)
            ?.querySelector(section.selector) ||
          document.getElementById(section.id);

        if (elementToReplace) {
          elementToReplace.innerHTML = this.getSectionInnerHTML(
            data.sections[section.section],
            section.selector
          );
        }
      }
    });

    // Update totals
    this.#updateTotals(data);

    // Update header total price
    this.#updateHeaderTotalPrice(data);

    // Update free shipping progress bar
    this.#updateCartFreeShipping(data);

    // Reinitialize components
    BlsLazyloadImg.init();
  }

  /**
   * Update cart totals
   * @param {Object} data - Cart response data
   */
  #updateTotals(data) {
    const mainCartItems = document.getElementById("main-cart-items");
    if (!mainCartItems || !data.sections) return;

    const totals = this.getSectionInnerHTML(
      data.sections[mainCartItems.dataset.id],
      ".cart-info .totals"
    );
    const totalsContent = document.querySelector(".cart-info .totals");

    if (totals && totalsContent) {
      totalsContent.innerHTML = totals;
    }
  }

  /**
   * Update header total price
   * @param {Object} data - Cart response data
   */
  #updateHeaderTotalPrice(data) {
    const headerTotalPrice = document.querySelector("header-total-price");
    if (
      headerTotalPrice &&
      typeof headerTotalPrice.updateTotal === "function"
    ) {
      headerTotalPrice.updateTotal(data);
    }
  }

  /**
   * Update free shipping progress bar
   * @param {Object} data - Cart response data
   */
  #updateCartFreeShipping(data) {
    const cart_free_ship = document.querySelector("free-ship-progress-bar");
    if (cart_free_ship) {
      cart_free_ship.init(data.total_price);
    }
  }

  /**
   * Common method to handle loading states
   * @param {boolean} isLoading - Loading state
   */
  #setLoadingState(isLoading) {
    if (!this.submitButton) return;

    if (isLoading) {
      this.submitButton.setAttribute("aria-disabled", "true");
      this.submitButton.classList.add("loading");
    } else {
      this.submitButton.removeAttribute("aria-disabled");
      this.submitButton.classList.remove("loading");
    }
  }

  /**
   * Common error handling method
   * @param {Error} error - Error object
   * @param {string} operation - Operation that failed
   */
  #handleError(error, operation = "discount operation") {
    if (error.name !== "AbortError") {
      console.error(`Error during ${operation}:`, error);
      // The cart refused or could not be reached: say that, not "invalid code".
      this.toastError(window.materiaEscapeText(error.cartMessage || window.cartStrings?.error || ""));
    }
  }

  /**
   * Handles updates to the cart discount.
   * @param {SubmitEvent} event - The submit event on our form.
   */
  applyDiscount = async (event) => {
    event.preventDefault();
    event.stopPropagation();

    const form =
      event.target instanceof HTMLFormElement
        ? event.target
        : this.querySelector("form");

    if (!form) {
      console.warn("CartDiscount: No form found");
      return;
    }

    const discountCode = form.querySelector('input[name="discount"]');
    if (!(discountCode instanceof HTMLInputElement)) {
      console.warn("CartDiscount: No discount input found");
      return;
    }

    const discountCodeValue = discountCode.value.trim();
    if (!discountCodeValue) return;

    // Check if discount already exists
    const existingDiscounts = this.#existingDiscounts();
    if (existingDiscounts.includes(discountCodeValue)) {
      this.toastError(cartStrings?.discount_already);
      return;
    }

    this.#setLoadingState(true);
    const abortController = this.#createAbortController();

    try {
      const updatedDiscounts = [...existingDiscounts, discountCodeValue];
      const data = await this.#updateCartDiscount(
        updatedDiscounts,
        abortController
      );

      // Applied only when the cart lists the code as applicable; a code the
      // cart ignored (unknown, expired, not met) is an error, not a success.
      const wanted = discountCodeValue.toLowerCase();
      const applied = Array.isArray(data?.discount_codes) && data.discount_codes.find(
        (/** @type {{ code: string; applicable: boolean; }} */ discount) =>
          String(discount.code || "").toLowerCase() === wanted
      );
      if (!applied || applied.applicable === false) {
        // Kept by the platform for checkout (free shipping code, minimum not met
        // yet): show it on the cart, removable, with the reason.
        discountCode.value = "";
        this.#updateCartUI(data);
        window.materiaSyncDiscountPills?.(data.discount_codes);
        this.#handleDiscountError();
        return;
      }

      discountCode.value = "";
      this.#updateCartUI(data);
      window.materiaSyncDiscountPills?.(data.discount_codes);
      this.toastSuccess(cartStrings?.discount_applied);
    } catch (error) {
      this.#handleError(error, "applying discount");
    } finally {
      this.#setLoadingState(false);
      this.#activeFetch = null;
    }
  };

  /**
   * Handles removing a discount from the cart.
   * @param {MouseEvent | KeyboardEvent} event - The mouse or keyboard event in our pill.
   */
  removeDiscount = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (event instanceof KeyboardEvent && event.key !== "Enter") {
      return;
    }
    const removeButton = event.target.closest(".cart-discount-remove");

    // Nothing to remove: the button is left as it was, not spinning.
    const discountCode = this.#getDiscountCodeFromEvent(event);
    if (!discountCode) return;

    const existingDiscounts = this.#existingDiscounts();
    const updatedDiscounts = existingDiscounts.filter(
      (code) => code !== discountCode
    );

    if (updatedDiscounts.length === existingDiscounts.length) {
      console.warn("Discount code not found in existing discounts");
      return;
    }

    removeButton.setAttribute("aria-disabled", "true");
    removeButton.classList.add("loading");

    const abortController = this.#createAbortController();

    try {
      const data = await this.#updateCartDiscount(
        updatedDiscounts,
        abortController
      );
      this.#updateCartUI(data);
      window.materiaSyncDiscountPills?.(data.discount_codes);
      this.toastSuccess(cartStrings?.discount_removed);
    } catch (error) {
      this.#handleError(error, "removing discount");
    } finally {
      this.#activeFetch = null;
      removeButton.setAttribute("aria-disabled", "false");
      removeButton.classList.remove("loading");
    }
  };

  /**
   * Extract discount code from remove event
   * @param {Event} event - Click/keyboard event
   * @returns {string|null} - Discount code or null
   */
  #getDiscountCodeFromEvent(event) {
    const removeButton = event.target.closest(".cart-discount__item");
    if (!removeButton) return null;

    return (
      removeButton.dataset.code ||
      removeButton.dataset.discountCode ||
      removeButton.closest("[data-discount-code]")?.dataset.discountCode ||
      null
    );
  }

  /**
   * Handles the discount error.
   */
  #handleDiscountError() {
    const errorMessage = cartStrings?.discount_error;
    this.toastError(errorMessage);
  }

  /**
   * Returns an array of existing discount codes.
   * @returns {string[]}
   */
  #existingDiscounts() {
    const discountCodes = [];
    const discountPills = this.querySelectorAll(
      ".cart-discount__item, [data-discount-code]"
    );

    for (const pill of discountPills) {
      if (pill instanceof HTMLElement) {
        const code = pill.dataset.discountCode || pill.dataset.code;
        if (typeof code === "string" && code.trim()) {
          discountCodes.push(code.trim());
        }
      }
    }

    return discountCodes;
  }

  getSectionsToRender() {
    const mainCartItems = document.getElementById("main-cart-items");
    if (!mainCartItems) {
      console.warn('CartDiscount: No element found with id="main-cart-items"');
      return [];
    }

    return [
      {
        id: "main-cart-items",
        section: mainCartItems.dataset.id,
        selector: ".js-contents",
      },
      {
        id: "main-cart-items",
        section: mainCartItems.dataset.id,
        selector: ".js-contents_discounts",
      },
      {
        id: "main-cart-items",
        section: mainCartItems.dataset.id,
        selector: ".cart-discount__codes",
      }
    ];
  }

  getSectionInnerHTML(html, selector) {
    return CartUtils.getSectionInnerHTML(html, selector);
  }

  toastSuccess(message) {
    CartUtils.showToast(message, "success");
  }

  toastError(message) {
    CartUtils.showToast(message, "error");
  }
}

if (!customElements.get("cart-discount")) {
  customElements.define("cart-discount", CartDiscount);
}

/* == checkout agreement helper (drawer and cart page) ==
   A checkout button waiting for the agreement is disabled, and a disabled button says nothing when it is
   pressed. A press on it now shows the hint under the checkbox and points at the box. Express checkout
   buttons ([data-terms-gated]) stay visible but are switched off until the box is ticked. */
(() => {
  if (window.__mtTermsHint) return;
  window.__mtTermsHint = true;
  const boxFor = key => document.getElementById(key === 'drawer' ? 'cart-terms-agree-drawer' : 'cart-terms-agree');
  const sync = () => {
    document.querySelectorAll('[data-terms-gated]').forEach(group => {
      const agreed = !!boxFor(group.dataset.termsGated)?.checked;
      group.toggleAttribute('inert', !agreed);
      group.setAttribute('aria-disabled', agreed ? 'false' : 'true');
    });
    ['drawer', 'page'].forEach(key => {
      const box = boxFor(key); if (!box) return;
      // The tick is remembered while the cart is redrawn (a quantity change swaps the whole drawer body).
      if (box.dataset.termsSeen !== '1') { box.dataset.termsSeen = '1'; if (window['__mtTermsAgreed_' + key] && !box.checked) { box.checked = true; box.dispatchEvent(new Event('change', {bubbles: true})); } }
      if (box.checked) { const terms = box.closest('cart-terms, .cart-terms'); terms?.classList.remove('is-missing'); const hint = terms?.querySelector('.cart-terms__hint'); if (hint) hint.hidden = true; }
    });
  };
  const remind = key => {
    const box = boxFor(key); if (!box || box.checked) return;
    const terms = box.closest('cart-terms, .cart-terms'); if (!terms) return;
    const hint = terms.querySelector('.cart-terms__hint'); if (hint) hint.hidden = false;
    terms.classList.remove('is-missing'); void terms.offsetWidth; terms.classList.add('is-missing');
    terms.scrollIntoView({block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
    box.focus({preventScroll: true});
  };
  document.addEventListener('change', event => {
    const box = event.target; if (!box?.matches?.('#cart-terms-agree-drawer, #cart-terms-agree')) return;
    window['__mtTermsAgreed_' + (box.id === 'cart-terms-agree' ? 'page' : 'drawer')] = box.checked;
    sync();
  });
  // Disabled controls swallow the click, so the press is matched by position instead.
  document.addEventListener('pointerup', event => {
    for (const control of document.querySelectorAll('[data-requires-terms][disabled], [data-requires-terms][aria-disabled="true"], [data-terms-gated][inert]')) {
      const r = control.getBoundingClientRect(); if (!r.width || !r.height) continue;
      if (event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom) { remind(control.dataset.requiresTerms || control.dataset.termsGated); return; }
    }
  }, true);
  ['DOMContentLoaded', 'cart:refresh', 'cart:updated', 'materia:cart-drawer-updated', 'shopify:section:load'].forEach(name => document.addEventListener(name, sync));
  if ('MutationObserver' in window) {
    let frame = 0;
    new MutationObserver(records => {
      if (frame) return;
      if (!records.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && (n.matches?.('[data-terms-gated], .cart-terms, cart-terms, #minicart-form') || n.querySelector?.('[data-terms-gated], .cart-terms__input'))))) return;
      frame = requestAnimationFrame(() => { frame = 0; sync(); });
    }).observe(document.documentElement, {childList: true, subtree: true});
  }
  sync();
})();

/* == cart page: summary taller than the screen ==
   The summary column is pinned 30px from the top while the items scroll. When it is taller than the window
   (note + shipping estimate + coupon open), pinning its top hid the checkout button below the fold until the
   whole item list had been scrolled. It is now pinned so that its bottom edge stays in view instead. */
(() => {
  if (window.__mtCartSummaryFit) return;
  window.__mtCartSummaryFit = true;
  const columns = () => document.querySelectorAll('.main-cart > .cart-right > .sticky-1025');
  let frame = 0;
  const fit = () => {
    frame = 0;
    columns().forEach(column => {
      const height = column.offsetHeight, view = window.innerHeight;
      if (height + 60 > view) column.style.setProperty('top', Math.min(30, view - height - 30) + 'px', 'important');
      else column.style.removeProperty('top');
    });
  };
  const queue = () => { if (!frame) frame = requestAnimationFrame(fit); };
  const watch = () => {
    if ('ResizeObserver' in window) { const ro = new ResizeObserver(queue); columns().forEach(column => { if (!column.__mtFit) { column.__mtFit = true; ro.observe(column); } }); }
    queue();
  };
  window.addEventListener('resize', queue, {passive: true});
  ['DOMContentLoaded', 'cart:updated', 'cart:refresh', 'shopify:section:load'].forEach(name => document.addEventListener(name, watch));
  watch();
})();
