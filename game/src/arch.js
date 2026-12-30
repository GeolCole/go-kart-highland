// The screen that hangs on the orange arch over the finish line, like at a real kart track: in a race the order as it is now with the times, alone the own last and best lap, otherwise the fastest drivers of the leaderboard. struct.js holds the panel, here is its picture.
// Not on phones: there the painted figures of the panel stay, and nothing is loaded.
import { fmt } from './hud.js'; import { order, page } from './finish.js';
const W = 640, H = 320, ROWS = 6, FONT = 'InterX,Inter,sans-serif', NUM = 'InterT,InterX,sans-serif';

// Where the screen hangs in the picture, [left, top, right, bottom] in CSS pixels of a picture w x h; null when it is not in front of the camera or its back is seen. Its place is the one in gfx/struct.js
const AT = [-37.1132, 2.497, -40.9433], TO = [.13503, 0, -.99084], HX = .972, HY = .483;
export function boardIn(camera, w, h) {
  camera.updateMatrixWorld(); const E = camera.matrixWorldInverse.elements, P = camera.projectionMatrix.elements, C = camera.matrixWorld.elements; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; if ((C[12] - AT[0]) * TO[0] + (C[14] - AT[2]) * TO[2] <= 0) return null;
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const X = AT[0] + TO[2] * HX * i, Y = AT[1] + HY * j, Z = AT[2] - TO[0] * HX * i, d = E[2] * X + E[6] * Y + E[10] * Z + E[14]; if (d > -.3) return null; const a = (P[0] * (E[0] * X + E[4] * Y + E[8] * Z + E[12]) + P[8] * d) / -d, b = (P[5] * (E[1] * X + E[5] * Y + E[9] * Z + E[13]) + P[9] * d) / -d; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
  return x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1 ? null : [(1 + x0) * w / 2, (1 - y1) * h / 2, (1 + x1) * w / 2, (1 - y0) * h / 2];
}

const keys = (L) => L.map(q => `${q.p}|${q.n}|${q.t}|${q.me ? 1 : 0}`);
export class Arch {
  constructor(A) { this.A = A; this.cv = null; this.key = ''; this.t = 9; this.u = 0; this.wait = 0; this.L = []; this.now = null; }
  // [{ p: place, n: name, t: time, me, dim }]. X = two players on one screen: { race, me: their numbers, cams: their cameras }
  rows(X) {
    const A = this.A, R = A.racing, r = X ? X.race : R.on ? R.race : null, own = X ? X.me : [R.me], F = order(r, own, X ? null : R.official); if (F) return page(r, F, ROWS);      // from the first finisher on: who is through
    if (r) {      // until the lights are green the grid, with the times of the qualifying if there was one, then the order of the race
      const day = r.day, wait = r.mode === 'race' && r.phase === 'grid', from = wait ? r.o.from : r, first = wait || r.mode === 'quali', res = first ? null : R.official || r.results(), o = wait ? r.grid : first ? day ? day.order() : r.order : res.map(q => q.i), one = (i, p) => { const q = r.karts[i]; let t = ''; if (first) { const b = from ? from.karts[i].best : null; t = b === null ? '' : fmt(b); } else { const w = res[p]; t = w.time !== null && w.time !== undefined ? p ? w.down > 0 ? `${w.down} lap${w.down > 1 ? 's' : ''}` : `+${w.gap.toFixed(2)}` : fmt(w.time) : q.laps.length ? fmt(q.laps[q.laps.length - 1]) : ''; } return { p: p + 1, n: q.name, t, me: own.includes(i) }; };
      const L = o.map(one), M = L.filter(q => q.me); return [...M, ...L.filter(q => !q.me).slice(0, ROWS - M.length)].sort((a, b) => a.p - b.p);      // the own lines are always there, the last ones if need be
    }
    const g = A.game; if (g.mode === 'drive' && g.laps.length) { const L = g.laps, l = L[L.length - 1], ok = L.filter(q => !q.bad), b = ok.length ? Math.min(...ok.map(q => q.t)) : 0; return [{ p: '', n: 'Last lap', t: fmt(l.t), me: !l.bad }, { p: '', n: 'Best lap', t: b ? fmt(b) : '' }, { p: '', n: 'Laps', t: String(L.length) }]; }
    return A.list().slice(0, ROWS).map((q, i) => ({ p: i + 1, n: q.name, t: fmt(q.ms / 1000) }));
  }
  // Twice a second, only while the camera is near enough to see it. A new list never flows into the old one (the smoothing of the picture mixes some pictures in a row): the lines that change are dark for a tenth of a second, then they are new, all at once
  tick(dt, X) {
    if (this.dark(dt) || (this.t += dt) < .5) return; const C = X ? X.cams : this.A.camera ? [this.A.camera] : []; if (C.length && C.every(c => Math.hypot(c.position.x - AT[0], c.position.z - AT[2]) > 130)) { if (this.t - this.u >= .5) { this.u = this.t; this.list(X); } return; }      // nobody can read it: only the film of the race wants to know
    this.t = this.u = 0; this.put(this.list(X));
  }
  // what has to be on it now: the same object as long as nothing in it changes (replay.js keeps it with the film)
  list(X) { const L = this.rows(X), k = keys(L).join('/'); if (k !== this.nk) { this.nk = k; this.now = L; } return this.now; }
  // in a replay: L = what was on it at that time, cut = the picture jumps
  film(dt, L, cut) { if (cut && this.wait > 0) { this.wait = 0; this.draw(this.L); } if (!this.dark(dt) && L) this.put(L, cut); }
  dark(dt) { if (!(this.wait > 0)) return false; if ((this.wait -= dt) <= 0) this.draw(this.L); return true; }
  put(L, cut) { const K = keys(L), k = K.join('/'), O = this.K; if (k === this.key) return; this.key = k; this.K = K; this.L = L; if (this.cv && !cut) { this.draw(O && O.length === K.length ? L.map((q, i) => K[i] === O[i] ? q : null) : []); this.wait = .1; } else this.draw(L); }
  draw(L) {
    const cv = this.cv || (this.cv = Object.assign(document.createElement('canvas'), { width: W, height: H })), c = cv.getContext('2d'), m = Math.min(ROWS, Math.max(3, L.length)), h = H / m, f = Math.min(1.5, ROWS / m), S = 46 * f;      /* few lines: larger letters */
    c.fillStyle = '#0c0f13'; c.fillRect(0, 0, W, H); c.textBaseline = 'alphabetic'; L.forEach((q, i) => { if (!q) return; const y = h * i + h / 2 + S * .36, col = q.me ? '#ffd23c' : q.dim ? '#5b6576' : '#e6ecff'; if (q.me) { c.fillStyle = 'rgba(255,210,60,.13)'; c.fillRect(0, h * i, W, h); } c.fillStyle = col; let x = 24; if (q.p !== '') { c.font = `800 ${S}px ${NUM}`; c.textAlign = 'right'; c.fillText(String(q.p), 24 + 46 * f, y); x = 24 + 70 * f; } c.font = `800 ${S}px ${NUM}`; c.textAlign = 'right'; c.fillText(q.t, W - 20, y); const w = W - 44 - c.measureText(q.t).width - x; c.textAlign = 'left'; c.font = `600 ${S * .96}px ${FONT}`; c.fillText(q.n, x, y, Math.max(60, w)); });
    this.A.world.setArch(cv);
  }
}
