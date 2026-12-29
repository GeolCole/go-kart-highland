// Lines on the track and the speed this kart really can do on them. Pure JS.
// 1) Envelope: steady cornering of the validated kart (physics.js itself is asked, nothing is copied): side grip, acceleration with foot down, foot off and on the brake, wheel angle, body angle.
// 2) Base: a 1 m grid along the racing line with walls as allowed sideways range. A line = sideways offset e(s) from the racing line (+ = left).
// 3) Families: per corner smooth lines for inside, outside, early, late and wide-entry, found by least curvature inside their own corridor.
// 4) solve(): smooth path inside any corridor (walls and other karts), a small banded system, a few microseconds. profile(): speeds, pedals along that path.
import { plan, planAt, L, wrapA, wrapS, WL, WR, centre, rightRaw, Locator, RAW } from './track.js';
import { Kart, G, clamp, PEAK } from './phys.js';

// ================================================================ envelope
const NVv = 24, V0 = 2.5, V1 = 13.9, NA = 13;                    // speeds, side forces (share of the limit)
const PED = [[1, 0], [0, 0], [0, .2], [0, .45], [0, .7]];          // full throttle, foot off, light brake (the plan's), firm brake, hard brake
class Env {
  constructor() {
    const k = new Kart({ walls: false }), z = new Float64Array(9), d = new Float64Array(9); this.lim = PED.map(() => new Float64Array(NVv)); this.ax = PED.map(() => new Float64Array(NVv * NA)); this.st = PED.map(() => new Float64Array(NVv * NA)); this.be = PED.map(() => new Float64Array(NVv * NA)); this.fill = function* () {
    const solve = (u, ay, p, x) => {                             // x = [side speed, wheel angle]; steady turning: no change of side speed and yaw rate
      for (let it = 0; it < 24; it++) { z[3] = u; z[4] = x[0]; z[5] = ay / u; z[6] = x[1]; z[7] = PED[p][0]; z[8] = PED[p][1]; const f = (v, s) => { z[4] = v; z[6] = s; k.deriv(z, d, s, z[7], z[8]); return [d[4], d[5]]; }, h = 1e-5, f0 = f(x[0], x[1]), fv = f(x[0] + h, x[1]), fs = f(x[0], x[1] + h), a = (fv[0] - f0[0]) / h, b = (fs[0] - f0[0]) / h, c = (fv[1] - f0[1]) / h, e = (fs[1] - f0[1]) / h, D = a * e - b * c; if (Math.abs(D) < 1e-9) return false; let dv = -(f0[0] * e - b * f0[1]) / D, ds = -(a * f0[1] - c * f0[0]) / D; const q = Math.max(1, Math.abs(dv) / .25, Math.abs(ds) / .05); dv /= q; ds /= q; x[0] += dv; x[1] += ds; if (Math.abs(f0[0]) + Math.abs(f0[1]) < 1e-7) { f(x[0], x[1]); return Math.abs(k.o[0]) <= PEAK * 1.001 && Math.abs(k.o[1]) <= PEAK * 1.15; } } return false; };
    for (let p = 0; p < PED.length; p++) for (let i = 0; i < NVv; i++) {
      const u = V0 + (V1 - V0) * i / (NVv - 1); let lo = 0, hi = 2 * G; const x = [0, 0], y = [0, 0]; for (let q = 0; q < 200; q++) { const ay = lo + .02 * G; y[0] = x[0]; y[1] = x[1]; if (!solve(u, ay, p, y)) { hi = ay; break; } lo = ay; x[0] = y[0]; x[1] = y[1]; if (q % 12 === 11) yield; } yield; for (let q = 0; q < 8; q++) { const m = (lo + hi) / 2; y[0] = x[0]; y[1] = x[1]; if (solve(u, m, p, y)) { lo = m; x[0] = y[0]; x[1] = y[1]; } else hi = m; } this.lim[p][i] = lo; yield;
      y[0] = y[1] = 0; for (let j = 0; j < NA; j++) { const ay = lo * j / (NA - 1) * .9995; solve(u, Math.max(ay, 1e-6), p, y); z[3] = u; z[4] = y[0]; z[5] = ay / u; z[6] = y[1]; z[7] = PED[p][0]; z[8] = PED[p][1]; k.deriv(z, d, y[1], z[7], z[8]); const q = i * NA + j; this.ax[p][q] = d[3] - z[5] * y[0]; this.st[p][q] = y[1]; this.be[p][q] = Math.atan2(y[0], u); } yield;
    } };
  }
  limit(v, p) { const t = clamp((v - V0) / (V1 - V0) * (NVv - 1), 0, NVv - 1.001), i = t | 0, L = this.lim[p]; return L[i] + (L[i + 1] - L[i]) * (t - i); }
  // value from a table at speed v and side force ay (0 .. limit; beyond the limit the last column)
  tab(T, v, ay, p) { const t = clamp((v - V0) / (V1 - V0) * (NVv - 1), 0, NVv - 1.001), i = t | 0, w = t - i, Li = this.lim[p], l = Li[i] + (Li[i + 1] - Li[i]) * w; let u = ay / l * (NA - 1); u = u > NA - 1.001 ? NA - 1.001 : u < 0 ? 0 : u; const j = u | 0, x = u - j, A = T[p], q = i * NA + j; return (A[q] * (1 - x) + A[q + 1] * x) * (1 - w) + (A[q + NA] * (1 - x) + A[q + NA + 1] * x) * w; }
  // hardest braking (pedal 0..1) that still leaves the rear axle enough side grip: brakes sit on the rear axle only, too much of it in a bend turns the kart round
  brakeMax(v, ay) { if (v < 4) { const u = v < 2 ? 1 : (4 - v) / 2; if (u >= 1) return .8; const q = this.brakeMax(4, ay * 16 / Math.max(v * v, 4)); return q + (.8 - q) * u; } const a = ay < 0 ? -ay : ay, l2 = this.limit(v, 2), l3 = this.limit(v, 3), l4 = this.limit(v, 4); if (a >= l3) { const u = (a - l3) / Math.max(.05, l2 - l3); return u >= 1 ? .2 : .45 - .25 * u; } if (a >= l4) return .7 - .25 * (a - l4) / Math.max(.05, l3 - l4); return .9 - .2 * a / Math.max(l4, .1); }
  acc(v, ay, p) { return this.tab(this.ax, v, ay < 0 ? -ay : ay, p); }
  steer(v, ay, p) { const s = this.tab(this.st, v, ay < 0 ? -ay : ay, p); return ay < 0 ? -s : s; }
  // the same with the brake pedal at b (0..1), between the columns foot off, .2, .45, .7
  mixB(T, v, ay, b) { const a = ay < 0 ? -ay : ay, p = b < .2 ? 1 : b < .45 ? 2 : 3, u = b < .2 ? b / .2 : b < .45 ? (b - .2) / .25 : b < .7 ? (b - .45) / .25 : 1, x = this.tab(T, v, a, p), s = x + (this.tab(T, v, a, p + 1) - x) * u; return ay < 0 ? -s : s; }
  beta(v, ay, p) { const s = this.tab(this.be, v, ay < 0 ? -ay : ay, p); return ay < 0 ? -s : s; }
}
// all tables together take a few tenths of a second. build(ms) does as much as fits into that time and says whether everything is there; whoever needs them earlier gets the rest at once
let ENV = null, JOB = null, READY = false;
function* work() { const E = new Env(); yield* E.fill(); ENV = E; calibrate(); yield; yield* families(); }
export function build(ms = Infinity) { if (READY) return true; if (!JOB) JOB = work(); const t0 = performance.now(); do if (JOB.next().done) { READY = true; JOB = null; return true; } while (performance.now() - t0 < ms); return false; }
export const env = () => { if (!ENV) build(); return ENV; };

// ================================================================ base grid along the racing line
export const M = Math.round(L), DS = L / M;                       // 601 nodes, 1.0005 m apart
export const B = (() => {
  const o = { x: new Float64Array(M), y: new Float64Array(M), th: new Float64Array(M), tx: new Float64Array(M), ty: new Float64Array(M), k: new Float64Array(M), dk: new Float64Array(M), hi: new Float64Array(M), lo: new Float64Array(M), hi0: new Float64Array(M), lo0: new Float64Array(M), v: new Float64Array(M) };
  for (let i = 0; i < M; i++) { const s = i * DS; o.x[i] = planAt(plan.x, s); o.y[i] = planAt(plan.y, s); o.v[i] = planAt(plan.v, s); }
  const w = 1; for (let i = 0; i < M; i++) { const a = (i + M - w) % M, b = (i + w) % M, dx = o.x[b] - o.x[a], dy = o.y[b] - o.y[a], q = Math.hypot(dx, dy); o.tx[i] = dx / q; o.ty[i] = dy / q; o.th[i] = Math.atan2(dy, dx); }
  const k = new Float64Array(M); for (let i = 0; i < M; i++) { const a = (i + M - 1) % M, b = (i + 1) % M; k[i] = wrapA(o.th[b] - o.th[a]) / (2 * DS); } for (let q = 0; q < 2; q++) { const c = Float64Array.from(k); for (let i = 0; i < M; i++) k[i] = .25 * c[(i + M - 1) % M] + .5 * c[i] + .25 * c[(i + 1) % M]; } o.k.set(k); for (let i = 0; i < M; i++) o.dk[i] = (k[(i + 1) % M] - k[(i + M - 1) % M]) / (2 * DS);
  return o;
})();
// allowed sideways range of the kart's centre: half width .685 + the corner that sticks out when the kart slides a few degrees; concrete (and asphalt) only
export const HALF = .685, ROOM = .115;
(() => {
  const loc = new Locator(), near = (W, c, x, y) => { let b = 1e9; const j0 = W.map[c], n = W.n; for (let q = -18; q <= 18; q++) { const j = (j0 + q + n) % n, ax = x - W.x[j], ay = y - W.y[j]; let u = ax * W.tx[j] + ay * W.ty[j]; u = u < 0 ? 0 : u > W.len_[j] ? W.len_[j] : u; const qx = ax - u * W.tx[j], qy = ay - u * W.ty[j], s = qx * W.nx[j] + qy * W.ny[j], d = Math.hypot(qx, qy) * (s < 0 ? -1 : 1); if (Math.abs(d) < Math.abs(b)) b = d; } return b; };
  for (let i = 0; i < M; i++) for (const sd of [1, -1]) {
    const W = sd > 0 ? WL : WR, nx = -B.ty[i] * sd, ny = B.tx[i] * sd; if (sd === 1) loc.reset(B.x[i], B.y[i]); let c = loc.c, e = -.6, last = -.6; for (; e < 7.5; e += .05) { const x = B.x[i] + nx * e, y = B.y[i] + ny * e; for (let q = 0; q < 6; q++) { const f = (c + 1) % centre.n, b = (c + centre.n - 1) % centre.n, d = (j) => (centre.x[j] - x) ** 2 + (centre.y[j] - y) ** 2; if (d(f) < d(c)) c = f; else if (d(b) < d(c)) c = b; else break; } const g = near(W, c, x, y); if (g < HALF + ROOM) { if (e > 0) break; } else last = e; if (sd < 0 && !RAW.wall[c]) { const cx = centre.x[c], cy = centre.y[c], p = (c + centre.n - 1) % centre.n, q = (c + 1) % centre.n, tx = centre.x[q] - centre.x[p], ty = centre.y[q] - centre.y[p], l = Math.hypot(tx, ty), n = (-(x - cx) * ty + (y - cy) * tx) / l; if (-n - Math.hypot(rightRaw.x[c] - cx, rightRaw.y[c] - cy) + HALF > .30) break; } }
    if (sd > 0) B.hi0[i] = Math.max(last, 0); else B.lo0[i] = -Math.max(last, 0);
  }
  // a corridor a person can follow: no notch narrower than the kart is long
  for (let i = 0; i < M; i++) { let h = 1e9, l = -1e9; for (let q = -1; q <= 1; q++) { const j = (i + q + M) % M; h = Math.min(h, B.hi0[j]); l = Math.max(l, B.lo0[j]); } B.hi[i] = h; B.lo[i] = l; }
})();
export const node = (s) => { let i = Math.floor(wrapS(s) / DS); return i >= M ? 0 : i; };
export const at = (A, s) => { const q = wrapS(s) / DS, i = Math.min(M - 1, Math.floor(q)), u = q - i; return A[i] + (A[i + 1 < M ? i + 1 : 0] - A[i]) * u; };

// The validated reference lap goes a little faster than steady cornering allows in quick changes of direction and under the brake tap: local factor (1 to 1.1) for the grip limit
B.gain = new Float64Array(M).fill(1);
export function calibrate() { const E = env(), g = new Float64Array(M); for (let i = 0; i < M; i++) { const a = B.k[(i + M - 1) % M], b = B.k[i], c = B.k[(i + 1) % M], k = Math.abs(.25 * a + .5 * b + .25 * c), v = B.v[i]; g[i] = Math.max(1, Math.min(1.12, v * v * k / E.limit(Math.min(v, 13.6), 1))); } for (let q = 0; q < 2; q++) { const c = Float64Array.from(g); for (let i = 0; i < M; i++) g[i] = Math.max(c[i], .3 * c[(i + M - 1) % M] + .4 * c[i] + .3 * c[(i + 1) % M]); } B.gain.set(g); }

// ================================================================ smooth path in a corridor
// minimise sum of wd (e - d)^2 + wc (bend(e) - bend(d) or whole bend)^2 with e[0], e[1] given (where the kart is and where it points), lo <= e <= hi.
// Bands of the normal equations are eliminated directly (LDL, 5 diagonals); bounds that are violated become stiff springs, a few rounds.
export const NH = 96; const a0 = new Float64Array(1400), a1 = new Float64Array(1400), a2 = new Float64Array(1400), rh = new Float64Array(1400), D0 = new Float64Array(1400), E1 = new Float64Array(1400), E2 = new Float64Array(1400), PEN = new Float64Array(1400), PB = new Float64Array(1400);
export function solve(e, n, d, wd, lo, hi, k0, mode, rounds = 5, wc = 1, sh = d) {   // sh: the line whose shape is kept (default: the target itself)
  // k0: curvature of the base line at the nodes when the whole bend is to be small (mode 1), or null: keep the shape of d (mode 0)
  const c = 1 / (DS * DS), P = 40; PEN.fill(0, 0, n);
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n; i++) { const w = typeof wd === 'number' ? wd : wd[i]; a0[i] = w + PEN[i]; a1[i] = 0; a2[i] = 0; rh[i] = w * d[i] + PEN[i] * PB[i]; }
    for (let i = 1; i < n - 1; i++) { const b = mode ? -2 * c + k0[i] * k0[i] : -2 * c, t = mode ? -k0[i] : c * (sh[i - 1] - 2 * sh[i] + sh[i + 1]), W = wc * 60; a0[i - 1] += W * c * c; a0[i] += W * b * b; a0[i + 1] += W * c * c; a1[i - 1] += W * c * b; a1[i] += W * b * c; a2[i - 1] += W * c * c; rh[i - 1] += W * c * t; rh[i] += W * b * t; rh[i + 1] += W * c * t; }
    // the first two nodes are given
    const e0 = e[0], e1 = e[1]; rh[2] -= a2[0] * e0 + a1[1] * e1; rh[3] -= a2[1] * e1;
    for (let i = 2; i < n; i++) { let di = a0[i], l1 = 0; if (i > 3) di -= E2[i - 2] * E2[i - 2] * D0[i - 2]; if (i > 2) { di -= E1[i - 1] * E1[i - 1] * D0[i - 1]; } D0[i] = di; let o = a1[i]; if (i > 2) o -= E1[i - 1] * E2[i - 1] * D0[i - 1]; E1[i] = o / di; E2[i] = a2[i] / di; let q = rh[i]; if (i > 2) q -= E1[i - 1] * rh[i - 1]; if (i > 3) q -= E2[i - 2] * rh[i - 2]; rh[i] = q; void l1; }
    for (let i = n - 1; i >= 2; i--) { let q = rh[i] / D0[i]; if (i + 1 < n) q -= E1[i] * e[i + 1]; if (i + 2 < n) q -= E2[i] * e[i + 2]; e[i] = q; }
    let more = 0; for (let i = 2; i < n; i++) { if (PEN[i] > 0) { const out = PB[i] === hi[i] ? e[i] - hi[i] : lo[i] - e[i]; if (out < -.02) { PEN[i] = 0; more++; } else if (out > .015) { PEN[i] = Math.min(PEN[i] * 3, 4e3); more++; } } else if (e[i] > hi[i] + .004) { PEN[i] = P; PB[i] = hi[i]; more++; } else if (e[i] < lo[i] - .004) { PEN[i] = P; PB[i] = lo[i]; more++; } } if (!more) break;
  }
  return e;
}
// curvature of the path e over the base line at node i of the lap
export function bend(e, i, n, g) { const k = B.k[g], a = i > 0 ? e[i - 1] : 2 * e[0] - e[1], b = i < n - 1 ? e[i + 1] : 2 * e[n - 1] - e[n - 2], d1 = (b - a) / (2 * DS), d2 = (a - 2 * e[i] + b) / (DS * DS), q = 1 - e[i] * k, l2 = q * q + d1 * d1; return (q * (k * q + d2) + d1 * (B.dk[g] * e[i] + 2 * k * d1)) / (l2 * Math.sqrt(l2)); }

// ================================================================ speeds along a path
// use = share of the grip the driver dares, brk = 0..1 how firmly he brakes. Result per node: v speed, vb highest speed from which the next metres still work, th throttle, br brake, t time
export class Path {
  constructor(n = NH) { this.n = n; for (const k of ['e', 'd', 'lo', 'hi', 'wd', 'k', 'v', 'vl', 'vb', 'dl', 'cap', 'th', 'br', 't']) this[k] = new Float64Array(n); this.cap.fill(99); this.i0 = 0; this.i0u = 0; this.S0 = 0; this.m = n; }
  shape() { const { e, k, dl, m } = this; let g = this.i0; for (let i = 0; i < m; i++) { k[i] = bend(e, i, m, g); const q = 1 - e[i] * B.k[g], d1 = i < m - 1 ? (e[i + 1] - e[i]) / DS : 0; dl[i] = DS * Math.sqrt(q * q + d1 * d1); if (++g >= M) g = 0; } let p = k[0]; for (let i = 1; i < m - 1; i++) { const c = k[i]; k[i] = .25 * p + .5 * c + .25 * k[i + 1]; p = c; } }
  // brk = how firmly this person brakes when he plans it (1 = 35 % pedal), safe = how much of the brake the bend allows he really uses (more than 1 = he does not know about the rear axle)
  // The table look-ups (limit, acc, brakeMax above) are written out here: 100 nodes, 18 times a second, for twelve drivers. One place in the table serves all columns of the same speed. Same numbers bit for bit (test/race-lines.test.mjs)
  speeds(v0, use, brk = .5, vMax = 99, acc = 1, safe = .8, push = 0) {
    const grip = Math.max(use, .9), E = env(), { k, v, vb, vl, dl, cap, th, br, t, m } = this, L0 = E.lim[0], L1 = E.lim[1], L2 = E.lim[2], L3 = E.lim[3], L4 = E.lim[4], A0 = E.ax[0], A1 = E.ax[1], A2 = E.ax[2], DV = V1 - V0, NU = NVv - 1, UM = NVv - 1.001, NJ = NA - 1, JM = NA - 1.001;
    let g = this.i0; for (let i = 0; i < m; i++) { const q = Math.abs(k[i]) + 1e-6, uk = use * B.gain[g]; if (++g >= M) g = 0; let x = 12.5; for (let r = 0; r < 3; r++) { let p = ((x < 13.6 ? x : 13.6) - V0) / DV * NU; p = p < 0 ? 0 : p > UM ? UM : p; const n = p | 0; x = Math.sqrt(uk * (L1[n] + (L1[n + 1] - L1[n]) * (p - n)) / q); } vl[i] = x < vMax ? x : vMax; if (cap[i] < vl[i]) vl[i] = cap[i]; }
    // backwards: how fast may I be here so that foot off (and my kind of brake where the bend allows it) is still in time for what comes
    vb[m - 1] = vl[m - 1]; for (let i = m - 2; i >= 0; i--) {
      const w = vb[i + 1], u = w < 13.6 ? w : 13.6, ay = Math.min(w * w * Math.max(Math.abs(k[i]), i + 2 < m ? Math.abs(k[i + 2]) : 0), 20); let p = (u - V0) / DV * NU; p = p < 0 ? 0 : p > UM ? UM : p; const n = p | 0, f = p - n, l1 = L1[n] + (L1[n + 1] - L1[n]) * f; let c = ay / l1 * NJ; c = c > JM ? JM : c < 0 ? 0 : c; let j = c | 0, y = c - j, q = n * NA + j; const a1 = -((A1[q] * (1 - y) + A1[q + 1] * y) * (1 - f) + (A1[q + NA] * (1 - y) + A1[q + NA + 1] * y) * f); let a = a1;
      if (brk > 0) { const l2 = L2[n] + (L2[n + 1] - L2[n]) * f; let bm; if (u < 4) bm = E.brakeMax(u, ay); else { const l3 = L3[n] + (L3[n + 1] - L3[n]) * f, l4 = L4[n] + (L4[n + 1] - L4[n]) * f; if (ay >= l3) { const z = (ay - l3) / Math.max(.05, l2 - l3); bm = z >= 1 ? .2 : .45 - .25 * z; } else bm = ay >= l4 ? .7 - .25 * (ay - l4) / Math.max(.05, l3 - l4) : .9 - .2 * ay / Math.max(l4, .1); }
        const b = Math.min(.35 * brk, .75 * safe * bm) * 5; if (b > 0) { c = ay / l2 * NJ; c = c > JM ? JM : c < 0 ? 0 : c; j = c | 0; y = c - j; q = n * NA + j; a += b * Math.max(0, -((A2[q] * (1 - y) + A2[q + 1] * y) * (1 - f) + (A2[q + NA] * (1 - y) + A2[q + NA + 1] * y) * f) - a) * clamp((1.02 * l1 - ay) / (.12 * l1), .35, 1); } }
      const x = Math.sqrt(w * w + 2 * (a > .3 ? a : .3) * dl[i]); vb[i] = x < vl[i] ? x : vl[i]; }
    // forwards from the present speed: foot down where possible, otherwise as much gas or brake as needed
    let x = v0 > .5 ? v0 : .5, tt = 0; v[0] = x; t[0] = 0; for (let i = 0; i < m - 1; i++) {
      const u = x < 13.6 ? x : 13.6, ay = Math.min(x * x * Math.abs(k[i]), 20); let p = (u - V0) / DV * NU; p = p < 0 ? 0 : p > UM ? UM : p; const n = p | 0, f = p - n, l1 = L1[n] + (L1[n + 1] - L1[n]) * f, l0 = L0[n] + (L0[n + 1] - L0[n]) * f; let c = ay / l1 * NJ; c = c > JM ? JM : c < 0 ? 0 : c; let j = c | 0, y = c - j, q = n * NA + j;
      const ac = (A1[q] * (1 - y) + A1[q + 1] * y) * (1 - f) + (A1[q + NA] * (1 - y) + A1[q + NA + 1] * y) * f, w = vb[i + 1], need = (w * w - x * x) / (2 * dl[i]); let a;
      // on power the front gets lighter and grips less: near the limit only so much throttle as leaves the front enough
      let tm = acc * (ay <= grip * l0 ? 1 : l1 > l0 + .02 ? clamp((grip * l1 - ay) / (grip * (l1 - l0)), 0, 1) : 0); if (push > tm) tm = push; c = (ay < l0 ? ay : l0) / l0 * NJ; c = c > JM ? JM : c < 0 ? 0 : c; j = c | 0; y = c - j; q = n * NA + j; const af = ac + tm * ((A0[q] * (1 - y) + A0[q + 1] * y) * (1 - f) + (A0[q + NA] * (1 - y) + A0[q + NA + 1] * y) * f - ac);
      if (af <= need) { a = af; th[i] = tm; br[i] = 0; } else if (need >= ac) { a = need; th[i] = clamp((need - ac) / Math.max(.05, af - ac), 0, 1) * tm; br[i] = 0; } else {
        const y2 = Math.min(x * x * Math.max(Math.abs(k[i]), i + 3 < m ? Math.abs(k[i + 3]) : 0), 20), l2 = L2[n] + (L2[n + 1] - L2[n]) * f; let bq; if (u < 4) bq = E.brakeMax(u, y2); else { const l3 = L3[n] + (L3[n + 1] - L3[n]) * f, l4 = L4[n] + (L4[n + 1] - L4[n]) * f; if (y2 >= l3) { const z = (y2 - l3) / Math.max(.05, l2 - l3); bq = z >= 1 ? .2 : .45 - .25 * z; } else bq = y2 >= l4 ? .7 - .25 * (y2 - l4) / Math.max(.05, l3 - l4) : .9 - .2 * y2 / Math.max(l4, .1); }
        c = ay / l2 * NJ; c = c > JM ? JM : c < 0 ? 0 : c; j = c | 0; y = c - j; q = n * NA + j; const pb = Math.max(.15, ac - ((A2[q] * (1 - y) + A2[q + 1] * y) * (1 - f) + (A2[q + NA] * (1 - y) + A2[q + NA + 1] * y) * f)), want = .2 * (ac - need) / pb, bm = safe * bq, b = want < bm ? want : Math.min(bm + .5 * (want - bm), bm * 1.3, .85); a = ac - pb * b * 5; th[i] = 0; br[i] = b; }
      let s = x * x + 2 * a * dl[i]; s = Math.sqrt(s > .3 ? s : .3); tt += dl[i] * 2 / (x + s); x = s; v[i + 1] = x; t[i + 1] = tt; } th[m - 1] = th[m - 2]; br[m - 1] = br[m - 2];
  }
  time() { return this.t[this.m - 1]; }
}

// ================================================================ families of lines
// side +1 = left-hander; a = apex of the racing line (m), from / to = the stretch the corner rules, turn = where the wheel goes in
export const CORNERS = [
  { id: 'T1', side: 1, a: 84, turn: 44, from: 20, to: 104 }, { id: 'T2', side: -1, a: 126, turn: 108, from: 96, to: 160 }, { id: 'T4', side: 1, a: 193, turn: 183, from: 166, to: 206 }, { id: 'T6', side: 1, a: 226, turn: 216, from: 200, to: 256 }, { id: 'T7', side: -1, a: 295, turn: 278, from: 254, to: 322 },
  { id: 'T8', side: 1, a: 373, turn: 356, from: 326, to: 392 }, { id: 'T10', side: 1, a: 414, turn: 405, from: 396, to: 436 }, { id: 'T13', side: 1, a: 497, turn: 482, from: 466, to: 512 }, { id: 'T17', side: 1, a: 566, turn: 555, from: 540, to: 596 },
];
export const KINDS = ['inside', 'outside', 'early', 'late', 'wide'];
export const cornerAt = (s) => { s = wrapS(s); for (let i = 0; i < CORNERS.length; i++) if (s < CORNERS[i].to) return i; return 0; };   // the corner ahead (or the one we are in)
export const FAM = [];                                            // FAM[corner][kind] = Float64Array(M): offset from the racing line, 0 far away
export function buildFamilies() { build(); return FAM; }
function* families() {
  const lo = new Float64Array(400), hi = new Float64Array(400), wd = new Float64Array(400), d = new Float64Array(400), e = new Float64Array(400), ramp = (x, a, b) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  for (const c of CORNERS) {
    const row = {}, g0 = Math.round((c.from - 46) / DS), n = Math.round((c.to - c.from + 100) / DS); for (const kind of KINDS) {
      for (let i = 0; i < n; i++) {
        const g = ((g0 + i) % M + M) % M, s = (g0 + i) * DS, end = Math.min(i, n - 1 - i) * DS, l = B.lo[g] + .05, h = B.hi[g] - .05, W = h - l; d[i] = 0; wd[i] = end < 6 ? 30 : end < 26 ? 30 * Math.pow(6e-5, (end - 6) / 20) : 1.8e-3;
        // rules for the distance u from the inner limit: u0 <= u <= u1. r = metres after the apex, t = metres after the turn-in
        const r = s - c.a, t = s - c.turn, far = 9; let u0 = -far, u1 = far;
        if (kind === 'inside') { if (t > -16 && r < 2) u1 = .45 + 1.6 * ramp(-t, 2, 16); } else if (kind === 'outside') { if (t > -12 && r < 14) u0 = 1.75 * ramp(t, -12, 0) * (1 - ramp(r, 6, 14)); } else if (kind === 'early') { const x = r + (c.a - c.turn) * .45; if (Math.abs(x) < 1.6) u1 = .15; }
        else if (kind === 'late') { if (Math.abs(r - 5) < 1.6) u1 = .15; if (Math.abs(r + 6) < 2) u0 = .9; } else if (kind === 'wide') { if (Math.abs(t + 5) < 4) u0 = W - .5; if (Math.abs(r + 4) < 2.5) u0 = 1.45; if (Math.abs(r - 8) < 1.6) u1 = .2; }
        u0 = clamp(u0, 0, W - .1); u1 = clamp(u1, u0 + .05, W); if (c.side > 0) { hi[i] = h - u0; lo[i] = h - u1; } else { lo[i] = l + u0; hi[i] = l + u1; }
      }
      e.fill(0); solve(e, n, d, wd, lo, hi, null, 0, 30, 1); const o = new Float64Array(M); for (let i = 0; i < n; i++) { const g = ((g0 + i) % M + M) % M, w = ramp(Math.min(i, n - 1 - i) * DS, 0, 8); o[g] = clamp(e[i] * w, B.lo[g], B.hi[g]); } row[kind] = o; yield;
    } FAM.push(row);
  }
}
// time over the stretch of a corner on a given line, against the racing line, at grip share `use` (for choosing and for the tests)
export function lineCost(c, off, use = 1, brk = .5) { const P = new Path(180), C = CORNERS[c], g0 = Math.round((C.from - 30) / DS), n = Math.round((C.to - C.from + 76) / DS), run = (f) => { P.i0 = (g0 + M) % M; P.m = n; for (let i = 0; i < n; i++) P.e[i] = f ? f[(P.i0 + i) % M] : 0; P.shape(); P.speeds(B.v[P.i0], use, brk); return P.time() + (13.3 - P.v[n - 1]) * .9; }; return run(off) - run(null); }
