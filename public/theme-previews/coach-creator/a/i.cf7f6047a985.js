try{(function installGalleryRelease(w) {
  const ce = w.customElements;
  if (!ce || ce.__slGalleryRelease) return;
  ce.__slGalleryRelease = true;
  const define = ce.define.bind(ce);
  ce.define = function(name, ctor, options) {
    try {
      const proto = ctor && ctor.prototype;
      if (name === "slide-with-thumbs" && proto && !Object.prototype.hasOwnProperty.call(proto, "disconnectedCallback")) {
        const connected = proto.connectedCallback;
        proto.connectedCallback = function() {
          if (this._slStopped) {
            this._slStopped = false;
            if (typeof this.init === "function") this.init();
            return;
          }
          if (connected) connected.call(this);
        };
        proto.disconnectedCallback = function() {
          w.requestAnimationFrame(() => {
            if (this.isConnected) return;
            for (const key of ["thumbnailSlide", "globalSlide"]) {
              const slider = this[key];
              if (slider && !slider.destroyed && typeof slider.destroy === "function") {
                try {
                  slider.destroy(true, false);
                } catch {
                }
              }
              this[key] = null;
            }
            this._slStopped = true;
          });
        };
      }
    } catch {
    }
    return define(name, ctor, options);
  };
})(window)}catch(e){}