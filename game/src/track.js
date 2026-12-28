// Track geometry and the reference lap: decoding, projection, walls, surfaces. Pure JS, runs in node and in the browser.
import D from './trackdata.js';

const f = (a, k) => { const o = new Float64Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] / k; return o; };
const split = (a) => { const n = a.length / 2, x = new Float64Array(n), y = new Float64Array(n); for (let i = 0; i < n; i++) { x[i] = a[2 * i] / 1000; y[i] = a[2 * i + 1] / 1000; } return { x, y, n }; };

// The perfect lap = what the plan driver of this game really drives with physics4 (48.673 s). The plan was calculated with a simpler model (48.613 s); its clock is stretched by that thousandth, so that there is one number everywhere.
const DRIVEN = 48.673, TK = DRIVEN / D.lap;
export const L = D.L, LAP = DRIVEN, ACT = D.ACT, COR = D.COR, PAR = D.par;
export const N = D.n;
export const plan = (() => {
  const P = split(D.P);
  return { x: P.x, y: P.y, n: D.n, s: f(D.s, 1e4), t: f(D.t, 1e5 / TK), h: f(D.hd, 1e5), v: f(D.v, 1e4), vy: f(D.vy, 1e4), r: f(D.r, 1e4), steer: f(D.steer, 1e5), thr: f(D.thr, 1e4), brk: f(D.brk, 1e4), brkraw: f(D.brkraw, 1e4), ay: f(D.ay, 1e4), ax: f(D.ax, 1e4), af: f(D.af, 1e5), ar: f(D.ar, 1e5) };
})();
export const TURN = plan.h[N - 1] - plan.h[0] > 0 ? 2 * Math.PI : -2 * Math.PI;       // the lap closes with one full turn (anticlockwise)

// path tangent of the plan at every node
const thx = new Float64Array(N), thy = new Float64Array(N), th = new Float64Array(N), kap = new Float64Array(N);
for (let i = 0; i < N; i++) { const a = (i + N - 1) % N, b = (i + 1) % N, dx = plan.x[b] - plan.x[a], dy = plan.y[b] - plan.y[a], q = Math.hypot(dx, dy); thx[i] = dx / q; thy[i] = dy / q; th[i] = Math.atan2(dy, dx); }
for (let i = 1; i < N; i++) { while (th[i] - th[i - 1] > Math.PI) th[i] -= 2 * Math.PI; while (th[i] - th[i - 1] < -Math.PI) th[i] += 2 * Math.PI; }
for (let i = 0; i < N; i++) { const a = (i + N - 3) % N, b = (i + 3) % N; let d = th[b] - th[a]; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; const ds = (plan.s[b] - plan.s[a] + L) % L; kap[i] = d / ds; }
plan.tx = thx; plan.ty = thy; plan.th = th; plan.k = kap;

export const wrapS = (s) => { s %= L; return s < 0 ? s + L : s; };
export const wrapA = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
// index of the node at or before s (nodes are almost evenly spaced, so one or two corrections are enough)
export function planIndex(s) { s = wrapS(s); let i = Math.min(N - 1, Math.max(0, Math.floor(s / L * N))); while (i < N - 1 && plan.s[i + 1] <= s) i++; while (i > 0 && plan.s[i] > s) i--; return i; }
export function planAt(a, s, wrap = 0) { s = wrapS(s); const i = planIndex(s), j = (i + 1) % N, s1 = j ? plan.s[j] : L, u = (s - plan.s[i]) / (s1 - plan.s[i]); let b = a[j]; if (!j) b += wrap; return a[i] + (b - a[i]) * u; }
export const planH = (s) => planAt(plan.h, s, TURN);
export const planT = (s) => planAt(plan.t, s, LAP);
// inverse: position on the reference lap at time t (0..LAP)
export function sAtTime(t) { t = ((t % LAP) + LAP) % LAP; let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (plan.t[m] <= t) a = m; else b = m; } const j = a + 1 < N ? a + 1 : -1, t1 = j < 0 ? LAP : plan.t[j], s1 = j < 0 ? L : plan.s[j]; return plan.s[a] + (s1 - plan.s[a]) * (t - plan.t[a]) / (t1 - plan.t[a]); }

// a.full = where the pedal is flat on the plan, a.press = where the foot begins to press, about a third of a second earlier, at the apex. The marks, the calls and the blue of the line begin at press.
for (const a of ACT) { let mn = 1; for (let s = a.lift + 1; s < a.full; s += .1) mn = Math.min(mn, planAt(plan.thr, s)); let p = a.full; while (p > a.lift && planAt(plan.thr, p) > mn + .04) p -= .05; a.press = Math.max(p, sAtTime(planT(a.full) - .36)); }

// ------------------------------------------------------------------ centre line and walls
const C = split(D.centre), L0 = split(D.left), R0 = split(D.right), AS = split(D.asph); const M = C.n;
const cs = new Float64Array(M + 1); for (let i = 0; i < M; i++) { const j = (i + 1) % M; cs[i + 1] = cs[i] + Math.hypot(C.x[j] - C.x[i], C.y[j] - C.y[i]); }
export const centre = { x: C.x, y: C.y, n: M, s: cs, L: cs[M] };
export const leftRaw = L0, rightRaw = R0, asphRaw = AS, wallFlag = D.wall;

// West side of the main straight has no tyres: concrete, a strip of asphalt, then lawn. The game's boundary there lies on the lawn.
const LAWN = 3.4, openLen = D.wall.reduce((a, q) => a + (q ? 0 : 1), 0); let o0 = 0; for (let i = 0; i < M; i++) if (!D.wall[i] && D.wall[(i + M - 1) % M]) o0 = i;   // first open index
const RB = { x: Float64Array.from(R0.x), y: Float64Array.from(R0.y), n: M }, asW = new Float64Array(M), lawnW = new Float64Array(M);
for (let k = 0; k < openLen; k++) {
  const i = (o0 + k) % M, a = (i + M - 3) % M, b = (i + 3) % M; let tx = C.x[b] - C.x[a], ty = C.y[b] - C.y[a]; const q = Math.hypot(tx, ty); tx /= q; ty /= q;
  const e = Math.min(k, openLen - 1 - k) * .25, u = Math.min(1, e / 7), ram = u * u * (3 - 2 * u); asW[i] = Math.hypot(AS.x[i] - R0.x[i], AS.y[i] - R0.y[i]); lawnW[i] = LAWN * ram;
  const w = asW[i] * Math.min(1, e / 1.5) + lawnW[i]; RB.x[i] = R0.x[i] + ty * w; RB.y[i] = R0.y[i] - tx * w;                                      // to the right of the driving direction
}
function resample(q, d) {                                   // closed polyline, even spacing, light smoothing of the traced jitter
  const n = q.n, s = new Float64Array(n + 1); for (let i = 0; i < n; i++) { const j = (i + 1) % n; s[i + 1] = s[i] + Math.hypot(q.x[j] - q.x[i], q.y[j] - q.y[i]); }
  const T = s[n], m = Math.round(T / d), x = new Float64Array(m), y = new Float64Array(m); let i = 0;
  for (let k = 0; k < m; k++) { const t = T * k / m; while (s[i + 1] < t) i++; const u = (t - s[i]) / Math.max(1e-9, s[i + 1] - s[i]), j = (i + 1) % n; x[k] = q.x[i] + (q.x[j] - q.x[i]) * u; y[k] = q.y[i] + (q.y[j] - q.y[i]) * u; }
  const xs = new Float64Array(m), ys = new Float64Array(m); for (let k = 0; k < m; k++) { const a = (k + m - 1) % m, b = (k + 1) % m; xs[k] = .25 * x[a] + .5 * x[k] + .25 * x[b]; ys[k] = .25 * y[a] + .5 * y[k] + .25 * y[b]; }
  return { x: xs, y: ys, n: m, len: T };
}
function wall(q, side) {                                    // side +1: left wall (track to its right), -1: right wall
  const w = resample(q, .2), n = w.n; w.tx = new Float64Array(n); w.ty = new Float64Array(n); w.len_ = new Float64Array(n); w.nx = new Float64Array(n); w.ny = new Float64Array(n);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = w.x[j] - w.x[i], dy = w.y[j] - w.y[i], l = Math.hypot(dx, dy); w.len_[i] = l; w.tx[i] = dx / l; w.ty[i] = dy / l; w.nx[i] = side * dy / l; w.ny[i] = -side * dx / l; }
  w.map = new Int32Array(M); let h = 0;                      // centre index -> nearest wall node
  for (let i = 0; i < M; i++) { let b = 1e9, bi = 0; if (!i) { for (let j = 0; j < n; j++) { const d = (w.x[j] - C.x[0]) ** 2 + (w.y[j] - C.y[0]) ** 2; if (d < b) { b = d; bi = j; } } } else for (let k = -12; k <= 24; k++) { const j = (h + k + n) % n, d = (w.x[j] - C.x[i]) ** 2 + (w.y[j] - C.y[i]) ** 2; if (d < b) { b = d; bi = j; } } h = bi; w.map[i] = bi; }
  w.side = side; return w;
}
export const WL = wall(L0, 1), WR = wall(RB, -1);
WL.open = new Uint8Array(WL.n); WR.open = new Uint8Array(WR.n);
for (let i = 0; i < M; i++) if (!D.wall[i]) { const j = WR.map[i]; for (let k = -2; k <= 2; k++) WR.open[(j + k + WR.n) % WR.n] = 1; }
export const boundaryRight = RB;

// ------------------------------------------------------------------ projection of the kart
export class Locator {
  constructor() { this.i = 0; this.c = 0; this.s = 0; this.e = 0; this.n = 0; this.cs = 0; this.S = 0; this.over = -99; }
  // search everywhere (start, reset)
  reset(x, y) {
    let b = 1e18; for (let i = 0; i < N; i++) { const d = (plan.x[i] - x) ** 2 + (plan.y[i] - y) ** 2; if (d < b) { b = d; this.i = i; } }
    b = 1e18; for (let i = 0; i < M; i++) { const d = (C.x[i] - x) ** 2 + (C.y[i] - y) ** 2; if (d < b) { b = d; this.c = i; } }
    this.fine(x, y); this.S = this.s; if (this.S > L * .5) this.S -= L; return this;
  }
  // follow the kart: S is unwrapped (grows from lap to lap)
  update(x, y) {
    let i = this.i, b = (plan.x[i] - x) ** 2 + (plan.y[i] - y) ** 2;
    for (let k = 0; k < 40; k++) { const j = i + 1 < N ? i + 1 : 0, d = (plan.x[j] - x) ** 2 + (plan.y[j] - y) ** 2; if (d < b) { b = d; i = j; } else break; }
    for (let k = 0; k < 40; k++) { const j = i > 0 ? i - 1 : N - 1, d = (plan.x[j] - x) ** 2 + (plan.y[j] - y) ** 2; if (d < b) { b = d; i = j; } else break; }
    this.i = i; let c = this.c; b = (C.x[c] - x) ** 2 + (C.y[c] - y) ** 2;
    for (let k = 0; k < 60; k++) { const j = c + 1 < M ? c + 1 : 0, d = (C.x[j] - x) ** 2 + (C.y[j] - y) ** 2; if (d < b) { b = d; c = j; } else break; }
    for (let k = 0; k < 60; k++) { const j = c > 0 ? c - 1 : M - 1, d = (C.x[j] - x) ** 2 + (C.y[j] - y) ** 2; if (d < b) { b = d; c = j; } else break; }
    this.c = c; const s0 = this.s; this.fine(x, y); let d = this.s - s0; if (d > L / 2) d -= L; else if (d < -L / 2) d += L; this.S += d;
  }
  fine(x, y) {
    let i = this.i; const dx = x - plan.x[i], dy = y - plan.y[i]; let a = dx * thx[i] + dy * thy[i]; this.e = -dx * thy[i] + dy * thx[i]; const k = kap[i]; a = a / Math.max(.25, 1 - this.e * k);   // along the line, e = metres left of the racing line
    let s = plan.s[i] + Math.max(-.5, Math.min(.5, a)); if (s < 0) s += L; else if (s >= L) s -= L; this.s = s;
    const c = this.c, p = (c + M - 1) % M, q = (c + 1) % M, tx = C.x[q] - C.x[p], ty = C.y[q] - C.y[p], l = Math.hypot(tx, ty), ex = x - C.x[c], ey = y - C.y[c]; this.n = (-ex * ty + ey * tx) / l; this.cs = cs[c] + (ex * tx + ey * ty) / l;
    this.over = D.wall[c] ? -99 : -this.n - Math.hypot(R0.x[c] - C.x[c], R0.y[c] - C.y[c]);           // metres beyond the concrete on the open west side
  }
}
// how far beyond the concrete a point is, on the open west side only: <0 concrete, 0..asphalt width asphalt, beyond = lawn. returns 0 concrete, 1 asphalt, 2 lawn
export function surfaceAt(c, nOff) { if (D.wall[c]) return 0; const w = Math.hypot(R0.x[c] - C.x[c], R0.y[c] - C.y[c]), o = -nOff - w; return o <= 0 ? 0 : o < Math.max(asW[c], .3) ? 1 : 2; }
// clearance between the kart's side (half width) and the tyres at a plan position, for the coach
export function wallGap(x, y, c, W, back = 0) { let b = 1e9; const j0 = W.map[c], n = W.n; for (let k = -16; k <= 16; k++) { const j = (j0 + k + n) % n, px = x - W.x[j], py = y - W.y[j], u = Math.max(0, Math.min(W.len_[j], px * W.tx[j] + py * W.ty[j])), qx = px - u * W.tx[j], qy = py - u * W.ty[j], d = Math.hypot(qx, qy); if (d < b) b = d; } return b; }
export { thx, thy, D as RAW };
