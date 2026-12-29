// The racing line on the ground answers to the kart that is being driven: it begins at the nose, in the direction in which the kart really moves, and leads back onto the driving line. Its colours follow from the real speed.
// On the driving line at normal speed nothing of this is active: offset 0, colour changes where the plan has them. Pure JS, tested in test/guide.test.mjs. near.js paints it (block LINE), world.js passes the numbers on.
//   way back   least squares on fixed metres of the road (they do not travel with the kart, so nothing swims): small changes of the bend, back on the line within a time, inside the corridor of lines.js, no tighter than the tyres hold at the expected speed
//   colours    full throttle from the real speed, 55 m ahead. Allowed: in the zones of the plan the speed of the plan, elsewhere what the tyres hold on the painted path. Amber from the last place where lifting is enough, red where it is not
import { plan, planAt, ACT, L, wrapA } from './track.js';
import { B, M, DS, env, calibrate } from './lines.js';
import { aim } from './assist.js';

export { DS };
export const NS = 40, NZ = 6;                       // metres that can have an offset; places for colour changes (both are sizes of uniform arrays in near.js)
export const NEAR = 1.2, FAR = 48;                  // the line fades in from here, and has gone here (m ahead of the kart's middle), as before
const N = 46, NV = 80, JA = 3, JX = 35, NONE = -50, clamp = (x, a, b) => x < a ? a : x > b ? b : x, sst = (x, a, b) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }, mod = (x) => { x %= L; return x < 0 ? x + L : x; };
const T = { time: .42, short: 2.3, price: .04, rate: .25, grip: .92, lock: .30, wall: .24, on: .3, off: .5, turn: .95, back: .75, ease: .16, more: 1.08, move: 2.2 };      // time (s) and shortest length (m) by which an angle to the line counts as distance; price for a metre beside the line, against bends (1.5 m take about 30 m at 45 km/h, 17 m at 15 km/h); time to turn the wheel (s); share of the grip for the way back, tightest bend (1/m), room to the walls on top of the kart's (m), on the line .. off the line (m), angle at which there is no way back (rad), again from; easing (s), side force beyond the limit that only widens the path by a hand's breadth (factor), fastest shift of the painted line (m/s)

// ================================================================ what the plan driver really drives with physics4, difference to plan.v (cm/s) at every second node: the reference for the zones (tmp/guide/bake.mjs)
const DEV = [8,10,10,10,10,9,9,8,7,6,6,5,4,4,3,3,2,2,1,1,1,0,0,-1,-2,-4,-6,-7,-7,-5,-3,0,3,3,2,2,1,1,2,3,5,6,7,7,6,6,7,6,5,7,8,9,8,6,3,1,-1,-1,2,5,6,7,6,1,-4,-10,-13,-14,-11,-6,-3,-1,-1,-2,-3,-3,-3,-2,1,5,7,8,8,8,8,7,6,5,2,2,3,3,3,2,-1,-4,-5,-5,-4,-2,-1,0,3,4,2,-1,-2,0,1,4,8,0,-1,-3,-9,-14,-13,-8,-4,-1,-1,-2,-2,-3,-2,-2,-2,-2,-3,-3,-3,-3,-1,2,6,7,8,8,7,4,0,1,3,3,3,3,2,-1,-5,-12,-14,-14,-10,-6,-3,-3,-3,-4,-4,-4,-4,-4,-4,-4,-3,0,4,6,8,8,8,8,8,7,7,6,4,2,-1,-1,1,4,8,-2,-2,-3,-5,-10,-15,-20,-20,-16,-11,-8,-7,-7,-7,-7,-5,-3,-3,-2,-2,-1,-1,-3,-1,0,2,2,3,2,2,2,2,2,2,3,5,8,10,10,10,10,9,9,8,7,6,5,5,4,4,3,2,1,0,0,1,1,1,1,0,-1,-3,-4,-3,-2,-2,-2,-1,0,1,1,1,1,1,1,1,1,0,0,0,0,0,-1,-2,-4,-3,-2,-3,-5,-7,-7,-5,-3,-2,2,1,4,6,7,7,7,3,0,-1,0,2,3,3,3,3,3,3,2,2,2,2,4,7];
let Q = null; function base() {
  if (Q) return Q; const E = env(); if (B.gain.every(g => g === 1)) calibrate(); const vr = new Float64Array(M), ks = new Float64Array(M), co = new Float64Array(M), n = DEV.length;
  for (let i = 0; i < M; i++) { const a = DEV[i >> 1], b = DEV[((i >> 1) + 1) % n]; vr[i] = B.v[i] + (i & 1 ? (a + b) / 2 : a) / 100; ks[i] = Math.abs(.25 * B.k[(i + M - 1) % M] + .5 * B.k[i] + .25 * B.k[(i + 1) % M]); }
  // in the flat parts the plan driver does what the tables say to within a little: this little is added, so that somebody who drives like him stays on his speeds
  const inz = (s) => ACT.some(a => s > a.lift - 1 && s < a.full + 1); for (let i = 0; i < M; i++) { const j = (i + 1) % M; if (!inz(i * DS)) co[i] = clamp((vr[j] ** 2 - vr[i] ** 2) / (2 * DS) - E.acc(vr[i], vr[i] ** 2 * ks[i], 0), -.6, .6); }
  Q = { E, vr, ks, co, Z: null }; Q.Z = ACT.map(a => {
    const v = at(vr, a.lift), i = Math.round(a.lift / DS) % M, ay = v * v * ks[i], z = { lift: a.lift, full: a.full, on: a.on === undefined ? -1 : a.on, off: a.off === undefined ? -1 : a.off, vl: v, vf: at(vr, a.full), aL: Math.max(.6, -E.acc(v, ay, 1)), aF: E.acc(v, ay, 0) + co[(i + M - 2) % M], vb: null, ac: 0 };
    if (z.on > 0) { const w = at(vr, z.off), k = ks[Math.round((z.on + z.off) / 2 / DS) % M]; z.ac = Math.max(.6, -E.acc(w, w * w * k, 1)); z.vb = (s) => Math.sqrt(w * w + 2 * z.ac * Math.max(0, z.off - s)); }      // so fast that lifting alone is enough until the end of the braking
    return z;
  }); return Q;
}
const at = (A, s) => { const q = mod(s) / DS, i = Math.min(M - 1, Math.floor(q)), u = q - i; return A[i] + (A[i + 1 < M ? i + 1 : 0] - A[i]) * u; };
const SAFE = [null, null, null, null], CH = [0, 1.3, .9, .3]; const safe = (n) => SAFE[n] || (SAFE[n] = Float64Array.from({ length: M }, (_, i) => aim(i * DS, 0, CH[n])[0]));      // the line of the driving help: it keeps away from the tyres, so the painted line does so too

// ================================================================ way back: the path that needs the least steering from the kart to a joining point, from there on it is the driving line. Unknown are the offsets at the nodes 3 .. J-1; the first three are given by the place, direction and bend of the kart
const A0 = new Float64Array(N), A1 = new Float64Array(N), A2 = new Float64Array(N), A3 = new Float64Array(N), R = new Float64Array(N), D = new Float64Array(N), L1 = new Float64Array(N), L2 = new Float64Array(N), L3 = new Float64Array(N), GG = new Float64Array(N), HH = new Float64Array(N), NE = new Float64Array(N), TR = new Float64Array(N);
const O2 = [0, 0], WP = 40, WK = 60, bendOf = (a, e, b, g, o) => { const k = B.k[g], d1 = (b - a) / (2 * DS), d2 = (a - 2 * e + b) / (DS * DS), q = 1 - e * k, l2 = q * q + d1 * d1, l3 = l2 * Math.sqrt(l2); o[0] = q / l3; o[1] = (q * k * q + d1 * (B.dk[g] * e + 2 * k * d1)) / l3; return o[0] * d2 + o[1]; };
// what the path x costs: bend and change of bend, tyre walls, grip (bends worked out as they are near the last guess: GG, HH)
function cost(x, J, jl, km, lo, hi) {
  let F = 0, k0 = 0; for (let i = 1; i <= J + 1; i++) { const k = GG[i] * (x[i - 1] - 2 * x[i] + x[i + 1]) + HH[i]; F += k * k; if (i > 1) { const d = k - k0; F += jl[i] * d * d; } k0 = k; if (i > 1 && i < J) { const o = x[i] > hi[i] ? x[i] - hi[i] : x[i] < lo[i] ? lo[i] - x[i] : 0, q = k > km[i] ? k - km[i] : k < -km[i] ? k + km[i] : 0; const z = x[i] - TT[i]; F += WP * o * o + WK * q * q + PE[i] * z * z; } } return F;
}
// e = first guess and result, on the driving line from node J on; jl = weight of the change of bend, km = tightest bend allowed, g0 = lap node of index 0. Returns the cost
function way(e, t, J, jl, km, lo, hi, g0, rounds) {
  const n = J; let F = 0; for (let i = J; i < N; i++) e[i] = t[i]; for (let i = 0; i < 3; i++) TR[i] = e[i]; for (let i = J; i < N; i++) TR[i] = e[i];
  const bends = () => { for (let i = 1; i <= J + 1; i++) { bendOf(e[i - 1], e[i], e[i + 1], (g0 + i) % M, O2); GG[i] = O2[0] / (DS * DS); HH[i] = O2[1]; } }; bends(); for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n + 3; i++) A0[i] = A1[i] = A2[i] = A3[i] = R[i] = 0;
    for (let i = 1; i <= J + 1; i++) {
      // bend: w * (G * (e0 - 2 e1 + e2) + H)^2; beyond the grip a stiff spring
      const G = GG[i], H = HH[i], k = G * (e[i - 1] - 2 * e[i] + e[i + 1]) + H, m = i > 1 && i < J ? k > km[i] ? km[i] : k < -km[i] ? -km[i] : 0 : 0, w = 1 + (m ? WK : 0), h = H - (m ? WK * m / w : 0), c = w * G * G, d = w * G * h; A0[i - 1] += c; A0[i] += 4 * c; A0[i + 1] += c; A1[i - 1] -= 2 * c; A1[i] -= 2 * c; A2[i - 1] += c; R[i - 1] -= d; R[i] += 2 * d; R[i + 1] -= d;
      // change of bend between i-1 and i
      if (i > 1) { const q = jl[i], P = GG[i - 1], h1 = H - HH[i - 1], a = -P, b = G + 2 * P, f = -2 * G - P, z = G; A0[i - 2] += q * a * a; A0[i - 1] += q * b * b; A0[i] += q * f * f; A0[i + 1] += q * z * z; A1[i - 2] += q * a * b; A1[i - 1] += q * b * f; A1[i] += q * f * z; A2[i - 2] += q * a * f; A2[i - 1] += q * b * z; A3[i - 2] += q * a * z; R[i - 2] -= q * a * h1; R[i - 1] -= q * b * h1; R[i] -= q * f * h1; R[i + 1] -= q * z * h1; }
      if (i > 1 && i < J) { A0[i] += PE[i]; R[i] += PE[i] * t[i]; if (e[i] > hi[i]) { A0[i] += WP; R[i] += WP * hi[i]; } else if (e[i] < lo[i]) { A0[i] += WP; R[i] += WP * lo[i]; } }
    }
    R[3] -= A3[0] * e[0] + A2[1] * e[1] + A1[2] * e[2]; R[4] -= A3[1] * e[1] + A2[2] * e[2]; R[5] -= A3[2] * e[2]; R[n - 1] -= A1[n - 1] * t[n] + A2[n - 1] * t[n + 1] + A3[n - 1] * t[n + 2]; R[n - 2] -= A2[n - 2] * t[n] + A3[n - 2] * t[n + 1]; R[n - 3] -= A3[n - 3] * t[n];
    for (let i = 3; i < n; i++) {
      let d = A0[i], a = i + 1 < n ? A1[i] : 0, b = i + 2 < n ? A2[i] : 0, y = R[i]; if (i > 3) { const l = L1[i - 1], q = D[i - 1]; d -= l * l * q; a -= l * L2[i - 1] * q; b -= l * L3[i - 1] * q; y -= l * R[i - 1]; } if (i > 4) { const l = L2[i - 2], q = D[i - 2]; d -= l * l * q; a -= l * L3[i - 2] * q; y -= l * R[i - 2]; } if (i > 5) { const l = L3[i - 3]; d -= l * l * D[i - 3]; y -= l * R[i - 3]; }
      D[i] = d; L1[i] = a / d; L2[i] = b / d; L3[i] = i + 3 < n ? A3[i] / d : 0; R[i] = y;
    }
    let ch = 0; for (let i = n - 1; i >= 3; i--) { let x = R[i] / D[i]; if (i + 1 < n) x -= L1[i] * TR[i + 1]; if (i + 2 < n) x -= L2[i] * TR[i + 2]; if (i + 3 < n) x -= L3[i] * TR[i + 3]; TR[i] = x; const c = Math.abs(x - e[i]); if (c > ch) ch = c; }
    // only as far as it helps
    if (!F) F = cost(e, J, jl, km, lo, hi); let F1 = cost(TR, J, jl, km, lo, hi), h = 1; if (F1 > F && ch > .002) { for (let i = 3; i < n; i++) NE[i] = TR[i]; for (let q = 0; q < 4 && F1 > F; q++) { h *= .4; for (let i = 3; i < n; i++) TR[i] = e[i] + h * (NE[i] - e[i]); F1 = cost(TR, J, jl, km, lo, hi); } }
    for (let i = 3; i < n; i++) e[i] = TR[i]; bends(); F = cost(e, J, jl, km, lo, hi); if (ch * h < .003) break;
  } if (!F) F = cost(e, J, jl, km, lo, hi); return F;
}

// ================================================================ one kart
const V = new Float64Array(NV), X = new Float64Array(NV), JL = new Float64Array(N), PR = new Float64Array(N), PE = new Float64Array(N), EC = new Float64Array(N), KM = new Float64Array(N), BEST = new Float64Array(N), BP = new Float64Array(N), LO = new Float64Array(N), HI = new Float64Array(N), TT = new Float64Array(N), EE = new Float64Array(N), CP = new Float64Array(N), EN = new Float64Array(N);
const soft = (d) => { const a = d < 0 ? .2 : .4, x = Math.abs(d); return x <= a ? 0 : d - Math.sign(d) * a * (1 - sst(x, a, a + 1.2)); };      // colour changes within a hand's breadth of the plan stay where the plan has them: calm, and the same picture as ever for everybody who drives well
export class Guide {
  constructor(o = {}) { this.grip = o.grip || null; this.seg = new Float32Array(NS * 4); this.act = new Float32Array(NZ * 4); this.n = 0; this.near = NEAR; this.k = 1; this.u = 0; this.d = new Float64Array(M); this.g = new Float64Array(M); this.zs = ACT.map(() => ({ a: 0, on: 0, live: false, sh: true, r: true })); this.fresh(); }      // grip(s, e): share of the dry grip at a place (wet track, comes later)
  fresh() { this.on = false; this.w = 0; this.gone = 0; this.lost = false; this.c = 0; this.J = -1; this.jc = 0; this.t = NaN; this.x = this.y = NaN; this.sp = 0; this.d.fill(0); this.g.fill(NaN); this.now = { a: 0, f: 0, r: 0, sh: false, hot: false }; this.dirty = false; for (const z of this.zs) z.live = false; return this; }
  // the line of the plan, without anybody's own way back
  plain(s) { if (this.on) this.fresh(); this.seg.fill(0); this.n = 0; this.u = 0; this.near = NEAR; this.k = 1; const A = this.act; A.fill(NONE); let j = 0; s = mod(s); for (const a of ACT) { const f = mod(a.full - s), l = f - (a.full - a.lift); if (l > FAR + 2 || j >= NZ) continue; this.put(j++, l, f, a.on === undefined ? NONE : f - (a.full - a.on), a.on === undefined ? NONE : f - (a.full - a.off)); } return this; }
  put(j, a, f, on, off) { const A = this.act; A[j * 4] = a; A[j * 4 + 1] = f; A[j * 4 + 2] = on; A[j * 4 + 3] = off; }

  // st = state of the kart in this picture (CONTRACT.md); aid = level of the steering help, 0 = none
  update(st, aid = 0) {
    const q = base(), s = mod(st.s || 0), g0 = Math.min(M - 1, Math.floor(s / DS)), u = s - g0 * DS, j1 = (g0 + 1) % M, f = u / DS, v = Math.max(st.v, 0);
    // place and motion against the driving line
    const px = B.x[g0] + (B.x[j1] - B.x[g0]) * f, py = B.y[g0] + (B.y[j1] - B.y[g0]) * f, th = B.th[g0] + wrapA(B.th[j1] - B.th[g0]) * f, k = B.k[g0] + (B.k[j1] - B.k[g0]) * f, e = -(st.x - px) * Math.sin(th) + (st.y - py) * Math.cos(th);
    const head = wrapA(st.h - th), slide = v > .8 ? Math.atan2(st.vy, Math.max(Math.abs(st.vx), .3)) * sst(v, .8, 2.5) : 0, dir = wrapA(head + clamp(slide, -.3, .3));
    // put somewhere else (round arrow, restart, marshal): further away than the kart can have driven since the last picture
    let dt = st.t - this.t; const sp = Math.hypot(st.vx, st.vy), jump = !(dt >= 0 && dt < .5) || Math.hypot(st.x - this.x, st.y - this.y) > .3 + 1.6 * Math.max(sp, this.sp) * dt; if (jump) { this.fresh(); dt = 0; } this.sp = sp; this.on = true; this.t = st.t; this.x = st.x; this.y = st.y; const ez = (T_) => jump ? 1 : 1 - Math.exp(-dt / T_);
    aid = aid > 0 ? Math.min(3, aid | 0) : 0; const tg = aid ? safe(aid) : null;

    // ---- no way back can be drawn: turned round, sliding sideways, rolling backwards, standing with the nose in the tyres
    const ang = Math.max(Math.abs(head), Math.abs(dir)), lim = this.lost ? T.back : T.turn, still = v < .7 && (st.scrape > 0 || Math.abs(head) > .45) || this.lost && v < 1.2 && Math.abs(head) > .3; this.lost = st.vx < -.25 || ang > lim || still || Math.abs(slide) > (this.lost ? .35 : .6);
    this.gone += ((this.lost ? 1 : 0) - this.gone) * ez(this.lost ? .07 : .2); if (this.gone < .004) this.gone = 0; const reach = 7 + 1.2 * Math.abs(e) + .25 * v; this.near = NEAR + (reach - NEAR) * this.gone;

    this.ahead(q, s, u, g0, v, dt, jump);
    for (let i = 4; i < 16; i++) { const g = (g0 + M - i) % M; this.d[g] = 0; this.g[g] = NaN; }
    // ---- way back
    const t0 = tg ? at(tg, s) : 0, t1 = tg ? (at(tg, s + .5) - at(tg, s - .5)) : 0, p = Math.max(.3, 1 - e * k) * Math.tan(clamp(dir, -1.05, 1.05)), len = Math.max(T.short, T.time * v), m = Math.hypot(e - t0, .8 * (p - t1) * len);
    { const l = Math.max(.3, 1 - e * k), kk = v > 2 ? clamp(st.ay / (v * v), -.3, .3) * sst(v, 2, 5) : k, c = clamp((kk * Math.pow(l * l + p * p, 1.5) - p * (at(B.dk, s) * e + 2 * k * p)) / l - k * l, -.3, .3); this.c += (c - this.c) * ez(.12); }
    this.far = sst(m, .5, .9); const wt = this.lost ? 0 : sst(m, T.on, T.off); this.w += (wt - this.w) * (jump ? 1 : ez(wt > this.w ? .10 : .18)); if (this.w < .004 && !wt) this.w = 0;
    if (this.w > 0 || tg) {
      const G = this.g; for (let i = 0; i < N; i++) { const g = (g0 + i + M - 1) % M; TT[i] = tg ? tg[g] : 0; LO[i] = Math.min(B.lo[g] + T.wall, 0); HI[i] = Math.max(B.hi[g] - T.wall, 0); if (tg) { if (TT[i] < LO[i]) LO[i] = TT[i]; if (TT[i] > HI[i]) HI[i] = TT[i]; } { const l = Math.max(.8, T.rate * X[i]) / DS, x = Math.max(X[i], 3.2); JL[i] = l * l; PE[i] = .35 * (PR[i] = T.price / (x * x * Math.sqrt(x))); } const gr = this.hold(g, G[g] === G[g] ? G[g] : 0); KM[i] = Math.max(Math.min(.40, T.grip * q.E.limit(clamp(X[i], 4, 13.6), 1) * B.gain[g] * gr / Math.max(X[i] * X[i], 9)), 1.03 * q.ks[g] * (X[i] <= q.vr[g] * 1.02 ? 1 : .97)); }
      for (let i = 0; i < 3; i++) { const x = (i - 1) * DS - u; EE[i] = e + p * x + .5 * this.c * x * x; }
      { let hl = EE[2], sl = p + this.c * (DS - u), hr = hl, sr = sl, okl = false, okr = false; for (let i = 3; i < N; i++) { const g = (g0 + i + M - 1) % M, d1 = Math.min(1.5, 1 + .75 * Math.max(sl * sl, sr * sr)), a = .8 * KM[i] * d1; sl += clamp(a - B.k[g], .01, .3) * Math.min(1, (i - 2) / 3); sr -= clamp(a + B.k[g], .01, .3) * Math.min(1, (i - 2) / 3); hl += sl; hr += sr; if (!okl) { if (hl > LO[i] + .02) okl = true; else LO[i] = hl - .02; } if (!okr) { if (hr < HI[i] - .02) okr = true; else HI[i] = hr + .02; } if (okl && okr) break; } }
      if (!this.lost) {
        let k0 = 0; for (let i = 1; i < N - 1; i++) { const k = tg ? bendOf(TT[i - 1], TT[i], TT[i + 1], (g0 + i + M - 1) % M, O2) : B.k[(g0 + i + M - 1) % M]; BP[i] = k * k + (i > 1 ? JL[i] * (k - k0) * (k - k0) : 0); k0 = k; }      // what the driving line itself costs
        // joining points stand on every third node of the lap, from 5 to 35 m ahead. Every picture: the path to the present one, and two others are tried. Another one is taken when it is clearly cheaper
        const b = g0 + M - 1, node = (J) => (b + J) % M, first = (() => { let J = 6; while (node(J) % JA) J++; return J; })(), nJ = Math.floor((JX + 1 - first) / JA) + 1; let warm = !jump && this.J >= 0, J = 0; if (warm) { J = ((this.J - b) % M + M) % M; if (J < first) J = first; else if (J > JX + 1) J = first + JA * (nJ - 1); }
        const total = (F, J) => { for (let i = 1; i <= J + 1; i++) F += (i > 1 && i < J ? PR[i] : 0) - BP[i]; return F; }, plain = (E, J) => { for (let i = 3; i < N; i++) { const o = G[node(i)]; E[i] = i >= J ? TT[i] : o === o ? o : TT[i]; } };
        if (warm) { plain(EE, J); let F = total(way(EE, TT, J, JL, KM, LO, HI, b, 3), J); for (let q = 0; q < 2; q++) { this.jc = (this.jc + 1) % nJ; const c = first + JA * this.jc; if (c === J) continue; for (let i = 0; i < N; i++) EC[i] = EE[i]; const F1 = total(way(EC, TT, c, JL, KM, LO, HI, b, 3), c); if (F1 < F - .04 * Math.abs(F) - 2e-4) { J = c; F = F1; EE.set(EC); } } }
        else { let F = 1e9; for (let q = nJ - 1; q >= 0; q--) { const c = first + JA * q; for (let i = 0; i < 3; i++) EC[i] = EE[i]; for (let i = 3; i < N; i++) EC[i] = i >= c ? TT[i] : TT[i] + (EE[2] - TT[2]) * (1 - sst(i, 2, c)); const F1 = total(way(EC, TT, c, JL, KM, LO, HI, b, 8), c); if (F1 < F) { F = F1; J = c; BEST.set(EC); } } EE.set(BEST); }
        this.J = node(J); for (let i = 0; i < N; i++) G[node(i)] = EE[i]; G[node(N)] = NaN;
      } else this.J = -1;
      // ---- what is painted follows within a moment, at once where nothing is to be seen yet
      const a0 = ez(T.ease), mv = T.move * Math.min(dt, .1); let any = tg ? 1 : 0; for (let i = 0; i < N; i++) {
        const x = (i - 1) * DS - u, g = (g0 + i + M - 1) % M, to = TT[i] + this.w * (EE[i] - TT[i]); let c = to - this.d[g]; if (!jump && i < NS + 3) { const vis = sst(x, this.near - .2, this.near + 2) * (1 - .8 * (1 - sst(x, 2.5, 8))); c *= 1 - (1 - a0) * vis; const q_ = mv * (1 + 1.5 * (1 - sst(x, 2, 7))); if (vis > .02) c = clamp(c, -q_, q_); } this.d[g] += c; if (Math.abs(this.d[g]) > .001) any = 1; else if (!tg && !this.w) this.d[g] = 0;
      } this.dirty = !!any;
      for (let i = 2; i < 5; i++) { const g = (g0 + M - i) % M; if (jump) this.d[g] = this.d[(g + 1) % M] * 2 - this.d[(g + 2) % M]; }
    } else if (this.dirty) { const a0 = ez(T.ease); let any = false; for (let i = 0; i < N; i++) { const g = (g0 + i + M - 1) % M; this.d[g] *= 1 - a0; if (Math.abs(this.d[g]) < .002) this.d[g] = 0; else any = true; } this.dirty = any; }
    // ---- cubic pieces between the nodes (B-spline through the nodes): smooth to the second derivative
    this.n = 0; this.u = u; if (this.dirty || tg) { const S = this.seg, cc = (i) => { const g = (g0 + i + 2 * M) % M, a = this.d[(g + M - 1) % M], b = this.d[g], c = this.d[(g + 1) % M]; return b - (a - 2 * b + c) / 6; }; let a = cc(-1), b = cc(0), c = cc(1); for (let i = 0; i < NS; i++) { const h = i < NS - 3 || tg ? cc(i + 2) : 0; S[i * 4] = (a + 4 * b + c) / 6; S[i * 4 + 1] = (c - a) / 2; S[i * 4 + 2] = (a - 2 * b + c) / 2; S[i * 4 + 3] = (h - a) / 6 + (b - c) / 2; a = b; b = c; c = h; } this.n = NS; } else this.seg.fill(0);      // the picture reads these numbers always: after a jump back onto the driving line nothing of the old way may stay
    this.colours(q, s, u, g0, v, dt, jump); return this;
  }
  hold(g, e) { const a = Math.abs(e), d = a > 1.15 ? 1 - .07 * sst(a, 1.15, 2.7) : 1; return this.grip ? d * this.grip(g * DS, e) : d; }      // dust beside the clean band, and rain

  // ================================================================ speeds: V = foot down from now on, X = what somebody drives who obeys the colours of the plan
  ahead(q, s, u, g0, v, dt, jump) {
    const { E, vr, ks, co, Z } = q; let e2 = Math.max(v * v, .25); V[0] = V[1] = X[0] = X[1] = Math.sqrt(e2); this.zt = this.zt || Z.map(() => ({ need: false, x: 0, on: 0, l: 0, f: 0, see: false })); const zt = this.zt; let nz = -1, best = 1e9;
    for (let i = 0; i < Z.length; i++) { const f = mod(Z[i].full - s), t = zt[i]; t.f = f; t.l = f - (Z[i].full - Z[i].lift); t.see = t.l < FAR + 2; t.need = false; if (f < best) { best = f; nz = i; } }
    let z = Z[nz], t = zt[nz]; for (let j = 2; j < NV; j++) {
      const gp = (g0 + j - 2) % M, w = Math.sqrt(e2), u6 = w < 13.6 ? w : 13.6, gr = this.grip ? this.grip(gp * DS, 0) : 1; let a = E.acc(u6, Math.min(w * w * ks[gp], 20), 0) + co[gp] * sst(w, 8, 11); if (w > 13.35) a = Math.min(a, -.6 * (w - 13.35)); e2 = Math.max(.25, e2 + 2 * a * (j === 2 ? DS - u : DS)); V[j] = X[j] = Math.sqrt(e2); void gr;
      const x = (j - 1) * DS - u; if (x >= t.f && t.see) { this.zone(q, z, t, s, u, v, g0); if (t.need) { for (let i = 1; i < j; i++) { const y = (i - 1) * DS - u; if (y > t.x && y > 0) X[i] = Math.min(X[i], y < t.l ? Math.sqrt(z.vl * z.vl + 2 * z.aL * (t.l - y)) : vr[(g0 + i - 1) % M]); } const c = z.vf + .35 * (x - t.f) / z.vf; if (c * c < e2) { e2 = c * c; V[j] = X[j] = c; } } nz = (nz + 1) % Z.length; z = Z[nz]; t = zt[nz]; }
    }
  }
  vat(x, u) { const f = (x + u) / DS + 1; if (f <= 1) return V[1]; const i = Math.min(NV - 2, Math.floor(f)); let a = V[i], b = V[i + 1], w = f - i; if (i === 1) { const h = DS - u; w = clamp((x) / Math.max(h, 1e-6), 0, 1); } return Math.sqrt(a * a + (b * b - a * a) * w); }
  // one zone of the plan: does the foot have to come off, from where, and from where the brake (t.x, t.on: m ahead of the kart; t.x < 0 = already now)
  zone(q, z, t, s, u, v) {
    const { vr } = q, r = z.lift - t.l, cap = (x) => at(vr, r + x) * this.wet(r + x), find = (x0, c) => { let xa = x0, da = this.vat(x0, u) - c(x0); if (da >= 0) return x0; for (let x = Math.floor(x0 + 1); ; x += 1) { const y = Math.min(x, t.f), d = this.vat(y, u) - c(y); if (d >= 0) return xa + (y - xa) * -da / (d - da); if (y >= t.f) return NaN; xa = y; da = d; } };
    const x0 = Math.max(t.l, 0), wl = this.wet(z.lift), vl = z.vl * wl; let x; t.over = 0; t.red = 0;
    if (t.l > 0) { const w = this.vat(t.l, u), dE = w * w - vl * vl; x = dE > 0 ? t.l - dE / (2 * (z.aL + z.aF)) : NaN; if (dE > 0) { const c = Math.sqrt(vl * vl + 2 * z.aL * t.l); t.over = v - c; } } else { t.over = v - cap(0); x = t.over >= 0 ? 0 : NaN; }
    if (x !== x) { x = find(x0, cap); if (z.vb && x0 < t.l + z.off - z.lift) { const oB = t.l + z.off - z.lift, y = find(x0, (d) => d < oB ? Math.min(cap(d), z.vb(r + d)) : cap(d)); if (y === y && (x !== x || y < x)) x = y; } }
    t.need = x === x; t.x = x; t.on = NaN; if (!t.need) return;
    if (z.vb) { const on = t.l + z.on - z.lift, off = t.l + z.off - z.lift; if (off > .2) { // from x with the foot off: where does it meet the speeds of the braking?
      const xs = Math.max(x, 0), w = x < t.l && t.l > 0 ? vl : xs > 0 ? this.vat(xs, u) : v, xw = Math.max(x < t.l ? t.l : xs, 0); let c = cap(xw), dE = w * w - c * c, y = Math.max(on, xw); if (xw > on) dE = w * w - c * c; const c1 = cap(y); let e1 = xw > on ? w * w : c1 * c1 + Math.min(dE, 0); t.on = off; for (let d = y; d <= off + 1e-6; d += .25) { const cd = cap(d); if (e1 - 2 * z.ac * (d - y) >= cd * cd - .02) { t.on = d; break; } } } }
  }
  wet(s) { return this.grip ? Math.sqrt(this.grip(s, 0)) : 1; }

  // ================================================================ colour changes as they are painted: they follow the calculation within a moment, zones shorter than 2 m do not begin, and nothing is painted that is shorter than 1 m in all
  colours(q, s, u, g0, v, dt, jump) {
    const { E, Z, ks, vr } = q, a0 = jump ? 1 : 1 - Math.exp(-dt / T.ease), zt = this.zt, A = this.act, now = this.now; A.fill(NONE);
    // ---- the painted path is tighter than the line of the plan: how fast may the kart be there?
    let na = NaN, nf = NaN, over = -9, envNow = 99, ex = 0; if (this.n && !this.lost && this.w > .02) {
      const lim = N - 8; for (let i = 1; i <= lim; i++) { const g = (g0 + i - 1) % M, a = this.d[(g + M - 1) % M], b = this.d[g], c = this.d[(g + 1) % M]; CP[i] = Math.abs(bendOf(a, b, c, g, O2)); }
      let pr = CP[1]; for (let i = 1; i <= lim; i++) { const c = CP[i], kk = i > 1 && i < lim ? .25 * pr + .5 * c + .25 * CP[i + 1] : c; pr = c; const g = (g0 + i - 1) % M, dv = Math.abs(this.d[g]); let w = 12.5; const G = B.gain[g] * this.hold(g, this.d[g]) * T.more; if (kk > .02) for (let r = 0; r < 3; r++) w = Math.sqrt(G * E.limit(clamp(w, 3, 13.6), 0) / kk); else w = 99; EN[i] = dv < .02 || kk <= ks[g] * 1.01 || i < 5 ? 99 : w; }
      for (let i = 1; i <= lim; i++) CP[i] = EN[i]; for (let i = lim - 1; i >= 1; i--) { const w = Math.min(EN[i + 1], 14), c = Math.sqrt(w * w + 2 * .95 * DS); if (EN[i + 1] < 99 && c < EN[i]) EN[i] = c; }
      for (let i = 2; i <= lim; i++) { const x = (i - 1) * DS - u; if (na !== na && V[i] > EN[i]) { const d0 = V[i - 1] - EN[i - 1], d1 = V[i] - EN[i]; na = EN[i - 1] > 90 || d0 >= 0 ? x - DS : x - DS * d1 / (d1 - d0); } if (V[i] > CP[i]) nf = x + .5; if (V[i] - CP[i] > ex) ex = V[i] - CP[i]; } ex -= 2 * (1 - this.far); if (ex < (now.sh ? .08 : .35)) na = nf = NaN;
      // so fast that the way back cannot keep clear of the tyres: off the throttle until it is past them. Only from 3 m on: nearer than that lifting changes nothing any more, and the warning would only flash
      if (v > (now.sh ? 7.5 : 8.5) && this.w > .5) { let vo = 0, vx = 0; for (let i = 3; i < 24; i++) { const g = (g0 + i - 1) % M, x = (i - 1) * DS - u, o = Math.max(this.d[g] - Math.max(B.hi[g], 0), Math.min(B.lo[g], 0) - this.d[g]); if (x > 3 && o > vo) { vo = o; vx = x; } } if (vo > (now.sh ? .05 : .13)) { na = 0; nf = !(nf > vx) ? Math.max(vx, 2.5) : nf; } } if (na === na) { na = Math.max(na, 0); if (nf !== nf) na = NaN; } envNow = EN[1] + (EN[2] - EN[1]) * u / DS; if (envNow < 90) over = v - envNow - 2 * (1 - this.far);
    }
    // ---- zones of the plan
    let j = 1, red = 0, amb = -1; for (let i = 0; i < Z.length; i++) {
      const z = Z[i], t = zt[i], c = this.zs[i], len = z.full - z.lift; if (!t.see) { c.live = false; continue; } let need = t.need, x = t.x; if (na === na && need && nf > x - 2.5 && na < t.f) { if (na < x) x = na; na = nf = NaN; } else if (na === na && !need && nf > t.l && na < t.f && t.f - na > 2) { /* the path is the reason, not the plan */ }
      const inside = t.l + c.a < .6, hold = c.live && inside && need && x < 3.5; need = need && t.f - x > (c.live && c.sh ? 1.2 : 2.2); c.sh = need || hold; let to = hold ? c.a : need ? soft(x - t.l) : len; if (!c.live) { c.live = true; c.a = to; c.on = NaN; } else c.a += (to - c.a) * a0; if (c.a > len - .05) c.a = len;
      let on = NaN; if (z.on > 0) { const l = z.off - z.on, w = need || hold ? clamp(t.on - (t.l + z.on - z.lift), 0, l) : l, past = t.l + z.on - z.lift + (c.on === c.on ? c.on : 0) < .3 && c.on < l - .8 && w < l - .3; const o = l - w > (c.r ? 1 : 1.4); c.r = o; const tn = past ? c.on : o ? (w < .3 ? 0 : w - .3 * (1 - sst(w, .3, 1.2))) : l; c.on = c.on === c.on ? c.on + (tn - c.on) * a0 : tn; on = c.on; }
      if (t.need && t.over > red) { red = t.over; } if (t.need && t.over > .02) amb = Math.max(amb, i);
      const a = t.l + c.a, sh = c.pa = len - c.a > (c.pa ? 1 : 1.2), rd = c.pr = sh && z.off - z.on - on > (c.pr ? 1 : 1.2); if (j < NZ && t.f > -1 && t.l < FAR + 2) { const O = rd ? t.l + z.on - z.lift + on : NONE; this.put(j++, sh ? a : NONE, sh ? t.f : NONE, O, O === NONE ? NONE : t.l + z.off - z.lift); }
    }
    // ---- too fast here and now: red from the nose until the speed fits again
    if (over > red) red = over; { const want = red > (now.hot ? .08 : .28); now.th = want === now.hot || jump ? 0 : (now.th || 0) + dt; if (want !== now.hot && (jump || now.th > (want ? .045 : .3))) { now.hot = want; now.th = 0; } } let xr = 0; if (now.hot) { let e2 = v * v; for (let i = 2; i < 34; i++) { const g = (g0 + i - 1) % M, x = (i - 1) * DS - u; e2 -= 2 * 2.3 * (i === 2 ? DS - u : DS); let c = 99; for (let m = 0; m < Z.length; m++) { const t = zt[m]; if (!t.see || !t.need) continue; if (x < t.l) c = Math.min(c, Math.sqrt(Z[m].vl ** 2 + 2 * Z[m].aL * (t.l - x))); else if (x <= t.f) c = Math.min(c, vr[g]); } if (this.w > .02 && this.n && i <= N - 8) c = Math.min(c, EN[i]); xr = x; if (e2 <= c * c) break; } if (xr < 2) xr = 0; }
    // ---- its own zone for the way back, in metres of the lap so that it stays where it is
    const S0 = s; let near = na === na && nf - na > (now.sh ? 1.2 : 2.2); if (near !== now.sh && !jump) { now.ts = (now.ts || 0) + dt; if (now.ts < (near ? .045 : .3)) { near = now.sh; if (near && na !== na) { na = Math.max(now.a - s - L * Math.round((now.a - s) / L), 0); nf = now.f - s - L * Math.round((now.f - s) / L); if (!(nf > .3)) near = false; } } else now.ts = 0; } else now.ts = 0; const rel = (x) => { let d = x - S0; d -= L * Math.round(d / L); return d; }; if (near) { if (!now.sh || now.f - now.a < .1 && false) { now.a = S0 + na + (nf - na) * (jump ? 0 : 1); now.f = S0 + nf; } const ia = rel(now.a) < .5 && na < 3 ? rel(now.a) : na; now.a = S0 + rel(now.a) + (ia - rel(now.a)) * a0; now.f = S0 + rel(now.f) + (nf - rel(now.f)) * a0; } else if (now.f !== now.a) { const d = rel(now.f) - rel(now.a); now.a = S0 + rel(now.f) - (d * (1 - a0) < .1 ? 0 : d * (1 - a0)); now.f = S0 + rel(now.f); } now.sh = near;
    const rr = Math.max(0, rel(now.r)); now.r = S0 + (xr > 0 ? rr + (xr - rr) * a0 : rr * (1 - a0) < .3 ? 0 : rr * (1 - a0)); const r1 = rel(now.r), af = rel(now.f), aa = rel(now.a), am = now.pa = af - aa > (now.pa ? 1 : 1.2) && af > 0, hot = now.pr = r1 > NEAR + (now.pr ? 1 : 1.2); this.put(0, am ? aa : NONE, am ? af : NONE, hot ? -1 : NONE, hot ? r1 : NONE);
  }
}

// ================================================================ for world.js: the uniforms of the line, and their values for this picture
// state.aid (set by help.js and split.js) says who drives this kart now. 0 = a person without steering help, 1..3 = with its level. -1 = nobody: grid, pits, way out and in, marshal, after the flag. Then nothing is painted: strength 0, reached within a fifth of a second.
// Not set at all (films, tests): strength as given, the line of the plan, the same picture as ever
export const uniforms = (Vector4) => ({ uLine: { value: new Vector4(1, 0, NEAR, FAR) }, uAct: { value: new Float32Array(NZ * 4) }, uSeg: { value: new Float32Array(NS * 4) }, uGd: { value: new Vector4(0, 0, 0, 0) } });
const OF = new WeakMap(); let still = null, broken = 0; const sound = (g) => { let q = g.near + g.u; for (let i = 0; i < NS * 4; i++) q += g.seg[i]; for (let i = 0; i < NZ * 4; i++) q += g.act[i]; return q - q === 0; };
export function show(W, st, k) {
  const s = st.s || 0, a = st.aid, one = a !== undefined; let g = one ? OF.get(st) : still || (still = new Guide()); if (!g) { OF.set(st, g = new Guide()); g.f = a < 0 ? 0 : 1; g.tf = st.t; }
  if (one) { const q = Math.max(clamp(st.t - g.tf || 0, 0, .1) / .2, 1 / 30), z = a < 0 ? 0 : 1; g.tf = st.t; g.f += clamp(z - g.f, -q, q); if (z) g.aid = a; k *= g.f; }      // also when the clock of the kart stands still
  if (one && k > .004 && broken < 30 && (a >= 0 || g.on)) { try { g.update(st, g.aid); if (!sound(g)) throw new Error('guide: not a number'); } catch (e) { if (!broken++) console.error(e); g.fresh(); g.plain(s); } } else g.plain(s);      // while it fades away it stays where it was. An error costs one picture; after thirty the line of the plan stays
  W.uLine.value.set(k, s, g.near, FAR); W.uAct.value = g.act; W.uSeg.value = g.seg; W.uGd.value.set(g.u / DS, 0, 0, 0); return g;
}
