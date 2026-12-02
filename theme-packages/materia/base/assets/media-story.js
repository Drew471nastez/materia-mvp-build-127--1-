/* Materia Themes. Media story: video pause/sound buttons and thumbnails that show large. */
(() => {
  if (customElements.get('media-story')) return;
  class MediaStory extends HTMLElement {
    connectedCallback() {
      this.main = this.querySelector('[data-mst-main]');
      this.video = this.querySelector('.mst__video');
      this.playBtn = this.querySelector('[data-mst-play]');
      this.soundBtn = this.querySelector('[data-mst-sound]');
      this.onClick = (e) => {
        const play = e.target.closest('[data-mst-play]');
        const sound = e.target.closest('[data-mst-sound]');
        const thumb = e.target.closest('[data-mst-thumb]');
        if (play && this.video) this.togglePlay();
        else if (sound && this.video) this.toggleSound();
        else if (thumb) this.showThumb(thumb);
      };
      this.addEventListener('click', this.onClick);
      if (this.video) {
        this.sync = () => {
          if (this.playBtn) this.playBtn.setAttribute('aria-pressed', String(!this.video.paused));
          if (this.soundBtn) this.soundBtn.setAttribute('aria-pressed', String(!this.video.muted));
        };
        this.video.addEventListener('play', this.sync);
        this.video.addEventListener('pause', this.sync);
        this.video.addEventListener('volumechange', this.sync);
        if (matchMedia('(prefers-reduced-motion: reduce)').matches && !this.video.paused) this.video.pause();
        this.sync();
      }
    }
    disconnectedCallback() {
      this.removeEventListener('click', this.onClick);
      if (this.video && this.sync) ['play', 'pause', 'volumechange'].forEach((t) => this.video.removeEventListener(t, this.sync));
    }
    togglePlay() {
      if (this.video.paused) { const p = this.video.play(); if (p && p.catch) p.catch(() => {}); } else this.video.pause();
    }
    toggleSound() {
      this.video.muted = !this.video.muted;
      if (!this.video.muted && this.video.paused) { const p = this.video.play(); if (p && p.catch) p.catch(() => {}); }
    }
    showThumb(btn) {
      if (!this.main) return;
      // Clicking the thumbnail that is already shown large brings back the original video or picture.
      if (btn.getAttribute('aria-current') === 'true') { this.restoreMain(); return; }
      const src = btn.dataset.src;
      if (!src) return;
      if (this.video) { this.video.pause(); }
      let img = this.main.querySelector(':scope > img.mst__swap');
      if (!img) {
        img = document.createElement('img');
        img.className = 'mst__swap';
        img.decoding = 'async';
        this.main.appendChild(img);
      }
      img.alt = btn.dataset.alt || '';
      img.src = src;
      img.style.zIndex = '1';
      this.main.classList.remove('is-swapping');
      void this.main.offsetWidth;
      this.main.classList.add('is-swapping');
      const controls = this.main.querySelector('.mst__controls');
      if (controls) controls.hidden = true;
      this.querySelectorAll('[data-mst-thumb]').forEach((b) => b.setAttribute('aria-current', String(b === btn)));
    }
  }
  MediaStory.prototype.restoreMain = function () {
    const img = this.main.querySelector(':scope > img.mst__swap');
    if (img) img.remove();
    const controls = this.main.querySelector('.mst__controls');
    if (controls) controls.hidden = false;
    this.main.classList.remove('is-swapping');
    this.querySelectorAll('[data-mst-thumb]').forEach((b) => b.setAttribute('aria-current', 'false'));
    if (this.video && this.video.autoplay && !matchMedia('(prefers-reduced-motion: reduce)').matches) { const p = this.video.play(); if (p && p.catch) p.catch(() => {}); }
  };
  customElements.define('media-story', MediaStory);
})();
