// The screen must not go dark while only the controller is used. Measured in WebKit: navigator.wakeLock says yes only inside a tap (a controller button does not count there), afterwards also later on the same page.
// Apps on the home screen got a lock that works only with iOS 18.4, older phones have none: there a silent film of twelve seconds (assets/awake.mp4, black, made for this) keeps running, that holds the screen as well.
// It has a sound track and no "loop", because Safari counts neither silent-by-attribute nor looping films.
const m = /OS (\d+)_(\d+)/.exec(navigator.userAgent), OS = m ? +m[1] + m[2] / 100 : 99;
export class Awake {
  constructor(assets, { off = false, phone = false, installed = false } = {}) {
    Object.assign(this, { as: assets, off, phone, lock: null, asks: 0, tapped: false, film: null, url: null, old: phone && (!navigator.wakeLock || (installed && OS < 18.04)) }); if (off) return;
    for (const e of ['touchend', 'click', 'keydown']) addEventListener(e, () => { this.tapped = true; this.roll(); this.ask(true); }, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.ask(); this.roll(); } }); setInterval(() => { this.ask(); if (this.film) this.roll(); }, 20000); this.ask(); if (this.old) this.load();
  }
  async load() { try { this.url = this.as.fileUrl ? await this.as.fileUrl('awake.mp4') : await this.as.blobUrl('awake.mp4'); } catch (e) { /* then without */ } }
  // a tap always asks for itself: an older question may still be waiting, and that one gets a no
  async ask(tap) {
    if (this.off || this.lock || document.hidden || !navigator.wakeLock || (this.asks && !tap)) return; this.asks++;
    try { const l = await navigator.wakeLock.request('screen'); this.lock = l; this.why = null; l.addEventListener('release', () => { if (this.lock === l) this.lock = null; }); } catch (e) { this.why = String(e); if (tap && this.phone && !this.old && !this.lock) { this.old = true; this.load(); } } this.asks--;
  }
  roll() { if (!this.old || !this.url || document.hidden) return; let v = this.film; if (!v) { v = this.film = document.createElement('video'); v.playsInline = true; v.setAttribute('playsinline', ''); v.src = this.url; v.addEventListener('timeupdate', () => { if (v.currentTime > 9) v.currentTime = .3; }); } if (v.paused) v.play().catch(() => {}); }
}
