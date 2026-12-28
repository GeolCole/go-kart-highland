// The film after a race: three people on the podium, names of the first three drawn onto the boards in the picture. Can be skipped at any time.
// assets/podium.mp4 plus assets/podium.json (made by build/podium.mjs) = { fps, w, h, n, aspect of a board, boards: [first, second, third] }, every board a list with one entry per picture: [x0,y0, x1,y1, x2,y2, x3,y3]
// = corners in pixels of the film (top left, top right, bottom right, bottom left), or null while the board cannot be seen.
const W0 = 600, H0 = 150;
// projective map of the rectangle W0 x H0 onto four corners, as a CSS matrix3d
export function quad(q, w = W0, h = H0) {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = q, dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1; if (Math.abs(den) < 1e-6) return null;
  const g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den, a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
  return `matrix3d(${[a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1].map(v => +v.toPrecision(9)).join(',')})`;
}
export class Podium {
  constructor(root, assets) { this.root = root; this.as = assets; this.on = false; this.data = null; }
  get ready() { return !!(this.url && this.data); }
  // The film is not part of the loading screen: it comes quietly while the player sits in the pits or when a race begins. Not here yet at the end of a race = result page at once
  get want() { return !this.url && !this.busy && performance.now() > (this.again || 0) && this.as.has('podium.mp4') && this.as.has('podium.json'); }
  async prepare() { if (!this.want) return; this.busy = true; try { this.data = JSON.parse(await this.as.text('podium.json')); this.url = await this.as.blobUrl('podium.mp4'); } catch (e) { this.again = performance.now() + 60000; } this.busy = false; }
  // get(): up to three names, asked again all the time because second and third may still be on their last lap; end() is called once when the film is over or skipped
  async play(get, end) { let names = get();
    if (this.on) return; this.on = true; this.end = end; const e = this.el = document.createElement('div'); e.className = 'pod'; e.addEventListener('click', () => { if (performance.now() - (this.t0 || 1e12) > 600) this.stop(); }); this.t0 = 0; e.classList.add('on'); this.root.append(e); try {
      const D = this.data; const v = this.v = document.createElement('video'); v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.src = this.url; const box = document.createElement('div'); box.className = 'podb'; box.style.width = D.w + 'px'; box.style.height = D.h + 'px';
      const BH = W0 / (D.aspect || W0 / H0); this.names = D.boards.map((_, i) => { const t = document.createElement('div'); t.className = 'podn'; t.style.height = BH.toFixed(1) + 'px'; t.innerHTML = `<b></b>`; box.append(t); return t; }); e.append(v, box); const write = () => this.names.forEach((t, i) => { const b = t.firstChild, n = names[i] || ''; if (b.textContent === n) return; b.textContent = n; t.style.display = 'block'; b.style.transform = 'none'; const s = Math.min(1, W0 * .92 / Math.max(1, b.offsetWidth)); b.style.transform = `translate(-50%,-50%) scale(${s.toFixed(3)})`; }); write();
      const fit = () => { const W = innerWidth, H = innerHeight, k = Math.max(W / D.w, H / D.h); this.k = k; const t = `translate(${(W - D.w * k) / 2}px,${(H - D.h * k) / 2}px) scale(${k})`; v.style.width = D.w + 'px'; v.style.height = D.h + 'px'; v.style.transform = box.style.transform = t; }; fit(); this.fit = fit; addEventListener('resize', fit); v.onended = () => this.stop(); v.onerror = () => this.stop();
      const draw = (t) => { if (!this.on) return; names = get(); write(); const f = Math.min(D.boards[0].length - 1, Math.max(0, Math.round(t * D.fps))); this.names.forEach((q, i) => { const m = D.boards[i] && D.boards[i][f], s = m && quad(m, W0, BH); q.style.display = s && names[i] ? 'block' : 'none'; if (s) q.style.transform = s; }); }; const next = v.requestVideoFrameCallback ? (n, m) => { draw(m.mediaTime); if (this.on) v.requestVideoFrameCallback(next); } : () => { draw(v.currentTime); if (this.on) requestAnimationFrame(next); }; if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(next); else requestAnimationFrame(next); await v.play(); e.classList.add('run'); this.t0 = performance.now();
    } catch (err) { console.warn('podium', err); this.stop(); }
  }
  stop() { if (!this.on) return; this.on = false; if (this.fit) removeEventListener('resize', this.fit); if (this.v) { try { this.v.pause(); } catch (e) { /* nothing */ } } const e = this.el, f = this.end; this.v = null; if (e) { e.classList.remove('on'); setTimeout(() => e.remove(), 260); } this.end = null; if (f) f(); }
}
