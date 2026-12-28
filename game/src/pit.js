// The pits: where the player's kart is parked, the way out and in (driven by the game), the barrier, and the pit cameras' set-ups.
// The path is the one of the REAR AXLE, so the kart turns the way a kart does; heading, steering and pedals follow from it.
import { WB, b as LR, thrust, MASS, clamp, sst, G } from './phys.js';

export const PARK = { x: -59.8, y: 46.7, h: -Math.PI / 2 }, GATE = { x: -43.5, y: 27.6 };
const LANE = [[-65.3, 27.0], [-63.6, 23.6], [-60.8, 21.5], [-57.2, 21.1], [-53.6, 22.5], [-50.0, 24.6]];
const OUT = [[-59.8, 46.7 + LR], [-59.95, 45.1], [-60.9, 42.6], [-62.75, 40.0], [-64.5, 37.2], [-65.6, 34.0], [-65.9, 30.6], ...LANE, [-46.9, 26.4], [-44.2, 27.5], [-42.0, 27.0], [-40.9, 24.6], [-40.85, 21.0], [-41.35, 16.6], [-42.0, 11.6], [-42.55, 6.6]];
const APPROACH = [[-39.6, 41.0], [-39.85, 37.2], [-40.15, 33.6]], IN = [[-40.6, 30.6], [-41.75, 28.3], [-43.9, 27.0], [-46.9, 26.1], ...LANE.slice().reverse(), [-65.95, 30.8], [-65.8, 34.4], [-64.8, 37.9], [-63.3, 41.1], [-62.1, 44.3]];

// smooth curve through the points: Catmull-Rom, even spacing, then repeated averaging with fixed ends
function curve(P, h0) {
  const q = P.map(p => p.slice()), n = q.length, X = [], Y = []; const a0 = h0 === undefined ? [2 * q[0][0] - q[1][0], 2 * q[0][1] - q[1][1]] : [q[1][0] - 2 * Math.cos(h0) * Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), q[1][1] - 2 * Math.sin(h0) * Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1])], z = [2 * q[n - 1][0] - q[n - 2][0], 2 * q[n - 1][1] - q[n - 2][1]], at = (i) => i < 0 ? a0 : i >= n ? z : q[i];
  for (let i = 0; i < n - 1; i++) { const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2); for (let k = 0; k < 60; k++) { const t = k / 60, c = (j) => .5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t); X.push(c(0)); Y.push(c(1)); } } X.push(q[n - 1][0]); Y.push(q[n - 1][1]);
  const even = (X, Y, d) => { const S = [0]; for (let i = 1; i < X.length; i++) S.push(S[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1])); const m = Math.round(S[S.length - 1] / d), x = new Float64Array(m + 1), y = new Float64Array(m + 1); let i = 0; for (let k = 0; k <= m; k++) { const t = S[S.length - 1] * k / m; while (i < S.length - 2 && S[i + 1] < t) i++; const u = (t - S[i]) / Math.max(1e-9, S[i + 1] - S[i]); x[k] = X[i] + (X[i + 1] - X[i]) * u; y[k] = Y[i] + (Y[i + 1] - Y[i]) * u; } return [x, y, S[S.length - 1] / m]; };
  let [x, y] = even(X, Y, .1); const m = x.length, keep = 4; for (let r = 0; r < 260; r++) { let px = x[keep - 1], py = y[keep - 1]; for (let k = keep; k < m - keep; k++) { const nx = .25 * px + .5 * x[k] + .25 * x[k + 1], ny = .25 * py + .5 * y[k] + .25 * y[k + 1]; px = x[k]; py = y[k]; x[k] = nx; y[k] = ny; } } let d; [x, y, d] = even(x, y, .1); return { x, y, d, n: x.length };
}
export class Rail {
  // v0 = speed at the start, v1 = speed wanted at the end (null: as fast as it gets), top = speed limit (m/s)
  constructor(points, h0, v0, v1, top = 6.2) {
    const c = curve(points, h0), n = c.n, d = c.d; this.d = d; this.n = n; this.x = c.x; this.y = c.y; this.len = d * (n - 1); const h = this.h = new Float64Array(n), k = this.k = new Float64Array(n), v = this.v = new Float64Array(n), a = this.a = new Float64Array(n);
    for (let i = 0; i < n; i++) { const p = Math.max(0, i - 1), q = Math.min(n - 1, i + 1); h[i] = Math.atan2(c.y[q] - c.y[p], c.x[q] - c.x[p]); if (i) { while (h[i] - h[i - 1] > Math.PI) h[i] -= 2 * Math.PI; while (h[i] - h[i - 1] < -Math.PI) h[i] += 2 * Math.PI; } } if (h0 !== undefined) { const j = Math.round((h0 - h[0]) / (2 * Math.PI)) * 2 * Math.PI; for (let i = 0; i < n; i++) h[i] += j; }
    const kr = new Float64Array(n); for (let i = 0; i < n; i++) { const p = Math.max(0, i - 3), q = Math.min(n - 1, i + 3); kr[i] = (h[q] - h[p]) / ((q - p) * d); } for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let j = -8; j <= 8; j++) { const q = clamp(i + j, 0, n - 1), g = 9 - Math.abs(j); s += g * kr[q]; w += g; } k[i] = s / w; } if (v0 < .1) for (let i = 0; i < 10; i++) k[i] *= sst(i, 0, 9);
    for (let i = 0; i < n; i++) v[i] = Math.min(top, Math.sqrt(.50 * G / Math.max(.02, Math.abs(k[i])))); const at = (u) => .9 * Math.max(.2, thrust(u) - 45) / MASS; let u = v0; for (let i = 0; i < n; i++) { v[i] = Math.min(Math.max(v[i], i < 40 ? u - .0 : 0), u); u = Math.sqrt(v[i] * v[i] + 2 * at(v[i]) * d); } if (v1 !== null) v[n - 1] = Math.min(v[n - 1], v1); for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] * v[i + 1] + 2 * 1.35 * d)); v[0] = v0;
    for (let i = 0; i < n; i++) { const p = Math.max(0, i - 2), q = Math.min(n - 1, i + 2); a[i] = (v[q] * v[q] - v[p] * v[p]) / (2 * d * (q - p)); } this.s = 0; this.u = v0; this.gate = 0; let b = 1e9; for (let i = 0; i < n; i++) { const q = Math.hypot(c.x[i] - GATE.x, c.y[i] - GATE.y); if (q < b) { b = q; this.gate = i * d; } }
  }
  get done() { return this.s >= this.len - .02; } at(A, s) { const q = clamp(s / this.d, 0, this.n - 1.001), i = Math.floor(q); return A[i] + (A[i + 1] - A[i]) * (q - i); }
  // one physics step: moves the kart along, with matching wheel, pedals and forces
  step(k, dt) {
    const s = this.s, v = this.at(this.v, s), a = this.at(this.a, s); this.u = s < .3 ? Math.max(.12, v) : Math.max(.05, v); this.s = Math.min(this.len, s + this.u * dt); const S = this.s, h = this.at(this.h, S), c = this.at(this.k, S), u = this.at(this.v, S), r = u * c, de = Math.atan(WB * c), at = (thrust(u) - 45) / MASS;
    k.carry(this.at(this.x, S) + LR * Math.cos(h), this.at(this.y, S) + LR * Math.sin(h), h, u, r, de, a, a > -.12 ? clamp((a + .2) / Math.max(.3, at), 0, 1) : 0, a < -.75 ? clamp((-a - .6) * .25, .06, .5) : 0); const ah = this.at(this.h, Math.min(this.len, S + 2.2 + .8 * u)); k.aim = clamp(ah - h, -1.2, 1.2);
  }
}
export const wayOut = () => new Rail(OUT, -Math.PI / 2, 0, null), APPR = APPROACH;
// from wherever the kart is on the pit straight (rear axle), or from the usual place
export function wayIn(k = null) { if (!k) return new Rail([...APPROACH, ...IN], -1.67, 6.4, 1.2, 5.4); const z = k.z, x = z[0] - LR * Math.cos(z[2]), y = z[1] - LR * Math.sin(z[2]), u = Math.max(1, z[3]), P = [[x, y], [x + 2.2 * Math.cos(z[2]), y + 2.2 * Math.sin(z[2])], ...APPROACH.filter(p => p[1] < y - 6), ...IN]; return new Rail(P, z[2], u, 1.2, 5.4); }

// ------------------------------------------------------------------ pit cameras: eye and target in kart axes (x forward, y left, z up), first and last position, seconds
// pan = the camera turns this much (rad) away from the kart, so that the kart stands to the right of the menu
export const SHOTS = [
  { a: [3.45, -1.75, .92], b: [2.85, -2.2, 1.02], t0: [.05, .08, .66], t1: [.0, .02, .68], fov: 34, T: 11, f: [0, 0, .86], bk: .8, pan: .125 },     // three-quarter front, into the sun
  { a: [-1.55, -.80, 1.42], b: [-1.35, -.62, 1.36], t0: [2.6, .55, .62], t1: [2.4, .15, .60], fov: 46, T: 10, f: [.25, 0, .7], bk: .6, pan: .20 },   // over the shoulder
  { a: [1.95, -1.55, .24], b: [1.5, -1.72, .28], t0: [.45, -.10, .42], t1: [.30, .05, .48], fov: 43, T: 9, f: [.45, -.45, .3], bk: 1, pan: .17 },     // low at the front wheel
  { eye: 1, T: 11, bk: .25, f: [1.2, 0, .5], pan: 0 },                                                                                              // the driver's own eyes
  { a: [.55, -3.05, .98], b: [-.35, -2.95, .92], t0: [.12, .1, .66], t1: [-.08, .1, .68], fov: 33, T: 10, f: [0, -.1, .85], bk: .85, pan: .12 },      // from the side
];
