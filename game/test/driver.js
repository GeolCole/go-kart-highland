import { L } from '../src/track.js'; import { DT } from '../src/phys.js'; export { PlanDriver, Catcher, Human } from '../src/auto.js';
// run laps, return lap times and a log of the last lap every `every` steps
export function run(k, drv, laps = 2, o = {}) {
  const T = [], log = []; const S0 = k.loc.S, t0 = k.t, tmax = (o.tmax || 80) * laps; let lap = 0, tl = k.t, maxE = 0, n = 0;
  while (lap < laps && k.t - t0 < tmax) {
    drv.drive(k); const Sp = k.loc.S; k.step(); n++; const next = (Math.floor(S0 / L + 1e-9) + lap + 1) * L;
    if (k.loc.S >= next && Sp < next) { const u = (next - Sp) / (k.loc.S - Sp), tt = k.t - DT * (1 - u); T.push(tt - tl); tl = tt; lap++; }
    if (lap === laps - 1 || o.all) { if (Math.abs(k.loc.e) > maxE) maxE = Math.abs(k.loc.e); if (n % (o.every || 8) === 0) log.push([k.t - tl, k.loc.s, k.loc.e, k.z[3], k.z[4], k.z[5], k.z[6], k.z[7], k.z[8], k.o[0], k.o[1], k.loc.n, k.nHits]); }
    if (!Number.isFinite(k.z[3])) return { T, log, nan: true, maxE };
  }
  return { T, log, maxE, done: lap >= laps, time: k.t - t0 };
}
// pedals as switch positions, the format of the study (src/lap/vsim.py): foot off from, to, least throttle, brake on, share, hold length, off
export const EV = [[56.6, 62.4, 0, 0, 0, 0, 0], [115.0, 122.8, 0, 0, 0, 0, 0], [210.3, 222.2, 0, 217.8, .2, 2.2, 220.4], [280.2, 292.5, 0, 0, 0, 0, 0], [356.3, 375.1, 0, 362.2, .2, 1.8, 364.5], [551.3, 562.2, 0, 0, 0, 0, 0]];
export const pedals = (ev) => { const f = (s) => { let t = 1, b = 0; for (const e of ev) { if (e[0] <= s && s < e[1]) t = e[2]; if (e[4] > 0 && e[3] <= s && s < e[6]) b = s < e[3] + e[5] ? e[4] : e[4] * (e[6] - s) / (e[6] - e[3] - e[5]); } return b > 0 ? [0, b] : [t, 0]; }; return { thr: s => f(s)[0], brk: s => f(s)[1] }; };
// verify.py's controller to the letter (nearest node, uniform index for the preview): for number-by-number comparison with the study
import { plan, N, wrapA } from '../src/track.js';
const TH = (() => { const n = N, t = new Float64Array(n); for (let i = 0; i < n; i++) { const a = (i + n - 1) % n, b = (i + 1) % n; t[i] = Math.atan2(plan.y[b] - plan.y[a], plan.x[b] - plan.x[a]); } return t; })();
export class VerifyDriver {
  constructor(ped) { this.p = ped; this.i = 0; this.ds = L / N; }
  drive(k) {
    const z = k.z; let b = 1e18, bi = this.i; for (let j = this.i - 6; j < this.i + 14; j++) { const q = ((j % N) + N) % N, d = (z[0] - plan.x[q]) ** 2 + (z[1] - plan.y[q]) ** 2; if (d < b) { b = d; bi = j; } } bi = ((bi % N) + N) % N; this.i = bi;
    const tx = Math.cos(TH[bi]), ty = Math.sin(TH[bi]), dx = z[0] - plan.x[bi], dy = z[1] - plan.y[bi], al = dx * tx + dy * ty, e = -dx * ty + dy * tx, s = ((plan.s[bi] + al) % L + L) % L, jp = Math.floor((s + .03 * z[3]) / this.ds) % N, ep = wrapA(z[2] - plan.h[bi]);
    k.cmd.steer = plan.steer[jp] - .10 * e - .55 * ep - .045 * (z[5] - plan.r[bi]); k.cmd.thr = this.p.thr(s); k.cmd.brk = this.p.brk(s);
  }
}
// drives any saved solution (own line, own pedals): used for the 'staying flat' lines of the optimiser
export class LineDriver {
  constructor(d) {
    const n = d.h.length, x = new Float64Array(n), y = new Float64Array(n), S = new Float64Array(n + 1); for (let i = 0; i < n; i++) { x[i] = d.P[2 * i] / 1000; y[i] = d.P[2 * i + 1] / 1000; } for (let i = 0; i < n; i++) { const j = (i + 1) % n; S[i + 1] = S[i] + Math.hypot(x[j] - x[i], y[j] - y[i]); }
    const f = (a, k) => Float64Array.from(a, q => q / k); Object.assign(this, { n, x, y, S, L: S[n], h: f(d.h, 1e5), v: f(d.v, 1e4), vy: f(d.vy, 1e4), r: f(d.r, 1e4), st: f(d.steer, 1e5), thr: f(d.thr, 1e4), brk: f(d.brk, 1e4), i: 0, max: 0 });
  }
  at(a, s, w = 0) { s = ((s % this.L) + this.L) % this.L; let i = Math.min(this.n - 1, Math.floor(s / this.L * this.n)); while (i < this.n - 1 && this.S[i + 1] <= s) i++; while (i > 0 && this.S[i] > s) i--; const j = (i + 1) % this.n, u = (s - this.S[i]) / (this.S[i + 1] - this.S[i]); return a[i] + (a[j] + (j ? 0 : w) - a[i]) * u; }
  start(k) { k.place(this.x[0], this.y[0], this.h[0], this.v[0]); const z = k.z; z[4] = this.vy[0]; z[5] = this.r[0]; z[6] = this.st[0]; z[7] = this.thr[0]; this.i = 0; }
  drive(k) {
    const z = k.z; let b = 1e18, bs = 0, be = 0, bi = this.i; for (let q = this.i - 2; q < this.i + 4; q++) { const i = ((q % this.n) + this.n) % this.n, j = (i + 1) % this.n, dx = this.x[j] - this.x[i], dy = this.y[j] - this.y[i], l = Math.hypot(dx, dy), ax = z[0] - this.x[i], ay = z[1] - this.y[i], u = Math.max(0, Math.min(1, (ax * dx + ay * dy) / l / l)), ex = ax - u * dx, ey = ay - u * dy, d = ex * ex + ey * ey; if (d < b) { b = d; bs = this.S[i] + u * l; be = (-ex * dy + ey * dx) / l; bi = i; } }
    this.i = bi; const s = bs, v = z[3]; this.e = be; this.max = Math.max(this.max, Math.abs(be)); const T = this.h[this.n - 1] > this.h[0] ? 2 * Math.PI : -2 * Math.PI;
    k.cmd.steer = this.at(this.st, s + .03 * v) - .10 * be - .55 * wrapA(z[2] - this.at(this.h, s, T)) - .045 * (z[5] - this.at(this.r, s)); k.cmd.thr = this.at(this.thr, s + .04 * v); k.cmd.brk = this.at(this.brk, s + .04 * v); if (k.cmd.brk < .012) k.cmd.brk = 0;
  }
}
