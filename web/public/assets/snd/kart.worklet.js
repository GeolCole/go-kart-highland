// Kart sound, everything computed live on the audio thread. No samples, no loops: every firing of the engine is worked out one by one.
// Port of the film's engine and tyre model (film/sound.py) plus what a game needs: idle, clutch bite, tyre feedback from slip, knocks, walls.
// Values arrive 60 to 165 times a second and are ramped here at audio rate, so late or missing frames cannot click.
const TAU = 2 * Math.PI, RPM_PER_MS = 3.6 / .6328 * 60, clamp = (x, a, b) => x < a ? a : x > b ? b : x, sst = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const S16 = new Float64Array(1026); for (let i = 0; i < 1026; i++) S16[i] = Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, i / 1024))), 1.6);      // piston pushing the gas out
export const P = { rpm: 0, thr: 1, v: 2, slipF: 3, slipR: 4, ay: 5, brk: 6, scrape: 7, wallL: 8, wallR: 9, view: 10, run: 11, rough: 12, side: 13, air: 14, N: 15 };
export const EV = { joint: 1, hit: 2, stone: 3, clack: 4, jolt: 5 };
class Rng { constructor(s) { this.s = (s * 2654435761) | 0 || 7; } u() { let x = this.s; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.s = x; return (x >>> 0) * 2.3283064365386963e-10; } g() { let v; do { v = Math.sqrt(-2 * Math.log(this.u() + 1e-12)) * Math.cos(TAU * this.u()); } while (v > 2.2 || v < -2.2); return v; } }
// ---- filters: all work on whole blocks
const rbjLow = (f, q, sr) => { const w = TAU * f / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a = 1 + al; return Float64Array.of((1 - c) / 2 / a, (1 - c) / a, (1 - c) / 2 / a, -2 * c / a, (1 - al) / a); };
const rbjHigh = (f, q, sr) => { const w = TAU * f / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a = 1 + al; return Float64Array.of((1 + c) / 2 / a, -(1 + c) / a, (1 + c) / 2 / a, -2 * c / a, (1 - al) / a); };
const peak = (f, q, sr) => { const w = TAU * f / sr, g = 1 / (1 + Math.tan(w / q / 2)); return Float64Array.of(1 - g, 0, g - 1, -2 * g * Math.cos(w), 2 * g - 1); };
const band = (lo, hi, sr) => { const a = Math.tan(Math.PI * lo / sr), b = Math.tan(Math.PI * Math.min(hi, .47 * sr) / sr), B = b - a, W = a * b, n = 1 + B + W; return Float64Array.of(B / n, 0, -B / n, 2 * (W - 1) / n, (1 - B + W) / n); };
class Bq {
  constructor(c) { this.c = c; this.a = 0; this.b = 0; }
  run(x, y, n, g) { const c = this.c, c0 = c[0], c1 = c[1], c2 = c[2], c3 = c[3], c4 = c[4]; let a = this.a, b = this.b; for (let i = 0; i < n; i++) { const v = x[i], o = c0 * v + a; a = c1 * v - c3 * o + b; b = c2 * v - c4 * o; y[i] = o * g; } this.a = a + 1e-25; this.b = b; }
  add(x, y, n, g) { const c = this.c, c0 = c[0], c1 = c[1], c2 = c[2], c3 = c[3], c4 = c[4]; let a = this.a, b = this.b; for (let i = 0; i < n; i++) { const v = x[i], o = c0 * v + a; a = c1 * v - c3 * o + b; b = c2 * v - c4 * o; y[i] += o * g; } this.a = a + 1e-25; this.b = b; }
}
class Modes {                                                                     // ringing metal, wood or rubber: a sum of decaying modes
  constructor(sr, F, T, G) { this.k = F.length; this.a1 = new Float64Array(this.k); this.a2 = new Float64Array(this.k); this.g = new Float64Array(this.k); this.y1 = new Float64Array(this.k); this.y2 = new Float64Array(this.k); this.x1 = 0; this.e = 0; F.forEach((f, i) => { const r = Math.exp(-6.91 / (T[i] * sr)); this.a1[i] = 2 * r * Math.cos(TAU * f / sr); this.a2[i] = -r * r; this.g[i] = f < .45 * sr ? G[i] * Math.sqrt((1 - r) * sr / 48000) : 0; }); this.d = null; }
  add(x, y, n, gain) {
    let any = this.e > 1e-9; if (!any) for (let i = 0; i < n; i++) if (x[i] !== 0) { any = true; break; } if (!any) return; const d = this.d && this.d.length >= n ? this.d : (this.d = new Float64Array(Math.max(n, 128))); let p = this.x1; for (let i = 0; i < n; i++) { d[i] = x[i] - p; p = x[i]; } this.x1 = p; let e = 0;
    for (let m = 0; m < this.k; m++) { const a1 = this.a1[m], a2 = this.a2[m], g = this.g[m] * gain; let u = this.y1[m], w = this.y2[m]; for (let i = 0; i < n; i++) { const o = d[i] + a1 * u + a2 * w; w = u; u = o; y[i] += o * g; } this.y1[m] = u; this.y2[m] = w; e += Math.abs(u) + Math.abs(w); } this.e = e; if (e <= 1e-9) { this.y1.fill(0); this.y2.fill(0); }
  }
}
class Svf {                                                                       // band filter whose centre may wander
  constructor() { this.s1 = 0; this.s2 = 0; }
  add(x, y, n, f, bw, sr, g0, g1) { const g = Math.tan(Math.PI * Math.min(f, .45 * sr) / sr), k = bw / f, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, nn = k / Math.sqrt(Math.PI * bw / sr); let s1 = this.s1, s2 = this.s2, G = g0 * nn; const dG = (g1 - g0) * nn / n; for (let i = 0; i < n; i++) { const v3 = x[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; G += dG; y[i] += v1 * G; } this.s1 = s1 + 1e-25; this.s2 = s2; }
}
class Drift {                                                                     // slow random curve, about unit size, energy below fc
  constructor(r, fc, fr) { this.r = r; this.k = 1 - Math.exp(-TAU * fc * 1.5 / fr); this.p = 0; this.q = 0; this.g = 1; let e = 0; const N = Math.max(2000, Math.ceil(fr / fc * 40)); for (let i = 0; i < N; i++) { this.next(); if (i > N / 8) e += this.b * this.b; } this.g = 1 / Math.sqrt(e / (N * 7 / 8)); this.next(); this.a = this.b; }
  next() { this.p += ((this.r.u() - .5) * 3.4641 - this.p) * this.k; this.q += (this.p - this.q) * this.k; this.a = this.b; this.b = this.q * this.g; return this.b; }
}
const TICK = [.02, 1.05, 1.64, .50, 1.0], TICKA = [0, .55, .8, .3, .35];                // valves, tappets, timing gears: where in the cycle and how loud
const NV = 10, NB = 128, HG = .054, HM = .30, HS = 3.2, HC = .40;                                        // hit: thud, plastic knock, rubber slap; a hard hit saturates at HC instead of driving the limiter
export class KartCore {
  constructor(sr, seed = 3) {
    this.sr = sr; const r = this.r = new Rng(seed), fr = this.fr = sr / NB, D = (fc) => { const d = new Drift(r, fc, fr); this.dr.push(d); return d; }; this.dr = []; this.re = new Rng(seed + 77); this.nq = Math.sqrt(sr / 48000) * 1.7320508; this.w = 0x1234567 ^ (seed * 7919);
    this.cur = new Float64Array(P.N); this.tgt = new Float64Array(P.N); this.p0 = new Float64Array(P.N); this.p1 = new Float64Array(P.N); this.left = 0; this.age = 0; this.cur[P.rpm] = this.tgt[P.rpm] = 1450; this.cur[P.view] = this.tgt[P.view] = 0; this.f = 1450 / 60; this.Lo = 0; this.ph = r.u() * 2; this.K = Math.ceil(this.ph / 2);
    const B = () => new Float64Array(NB); for (const k of ['F1', 'PH', 'LO', 'flow', 'jet', 'gi', 'y', 'p', 'low', 'top', 'js', 'n1', 'n2', 'n3', 'n4', 'ex', 'it', 'hit', 'mech', 'ch', 'cho', 'sh', 'j1', 'j2', 't1', 't2', 'tF', 'tR', 'tM', 'L', 'R', 'zero', 'n5', 'n6', 'aL', 'aR']) this[k] = B();
    // engine
    this.vo = []; for (let i = 0; i < NV; i++) this.vo.push({ on: false, p: 0, A: 0, e1: 0, e2: 0, e3: 0, m1: 0, m2: 0, m3: 0, ad: 0, jl: 0, i0: 0 }); this.iv = [{ on: false, p: 0, A: 0 }, { on: false, p: 0, A: 0 }]; this.ev = []; this.g0 = 0;
    this.pipe = new Float64Array(2048); this.pi = 0; this.lp = 0; this.yp = 0; this.gp = 0; this.pa = 1 - Math.exp(-TAU * 2600 / sr); this.jd = new Float64Array(1024); this.fd = new Float64Array(1024); this.ji = 0; this.k1 = 1 - Math.exp(-1 / (.0011 * sr)); this.k8 = 1 - Math.exp(-1 / (.008 * sr)); this.j1s = 0; this.j8s = 0;
    const q = (c) => new Bq(c); this.lA = q(rbjLow(470, 1.05, sr)); this.lB = q(rbjLow(640, .85, sr)); this.tb = q(band(520, .45 * sr, sr)); this.tr = [[1080, 3, 1], [1720, 4, .8], [2650, 4.5, .7], [3900, 4, .55]].map(([f, Q, g]) => [q(peak(f, Q, sr)), g * .20]);
    this.jb = q(band(650, 5200, sr)); this.jr1 = q(peak(1250, 4, sr)); this.jr2 = q(peak(2300, 5, sr)); this.gr1 = q(band(48, 190, sr)); this.gr2h = q(rbjHigh(190, .707, sr)); this.gr2l = q(rbjLow(560, .707, sr));
    this.ir = [[132, 2.2, 1.3], [365, 3.5, 1.5], [760, 4, .8]].map(([f, Q, g]) => [q(peak(f, Q, sr)), g]); this.ib = q(band(30, 1500, sr)); this.ihs = q(band(700, 4200, sr)); this.xl = q(rbjLow(900, .707, sr)); this.il = q(rbjLow(900, .707, sr));
    this.mm = new Modes(sr, [640, 1180, 1890, 2740, 3650, 4980, 6900], [.020, .014, .011, .008, .007, .005, .004], [.5, .9, 1, .9, .7, .5, .3]); this.cm = new Modes(sr, [610, 930, 1330, 2050, 3300, 5200], [.012, .016, .012, .010, .006, .004], [.6, 1.2, .8, .40, .35, .25]); this.cr = new Float64Array(2048); this.ci = 0; this.J = Math.ceil(this.ph * 14); this.bz = q(band(900, 3800, sr)); this.clk = q(band(260, 900, sr));
    this.d = { fl1: D(2.5), fl2: D(11), sl1: D(.7), sl2: D(3), pipe: D(1), w0: D(1.6), w1: D(1.6), w2: D(1.6), ch: D(18), chA: D(3), h1: D(4), h2: D(5), h3: D(3), bz: D(9), idle: D(.5), jud: D(16) };
    // tyres
    const HB = [[600, 450, -5, 10], [1100, 450, -8, 11], [1660, 240, -1.5, 13], [2480, 450, -6, 15], [3650, 700, -13, 18], [5250, 900, -23, 18]], ax = (mul, base) => ({ mul, base, b: HB.map(([f, bw, g, gr]) => ({ f: f * mul, bw, g: Math.pow(10, g / 20), s: new Svf(), d: D(.8), a: D(gr), l: 0 })), q1: new Svf(), q2: new Svf(), q3: new Svf(), dl: D(3.2), df: D(.9), dv: D(8), dd: D(.6), jp: r.u(), jd: D(6), gr: D(19), gh: q(rbjHigh(55, .707, sr)), gl: q(rbjLow(300, .707, sr)), l1: 0, l2: 0, l3: 0, lg: 0 });
    this.aF = ax(1.08, 1690); this.aR = ax(.90, 1430); this.r1 = q(band(45, 210, sr)); this.r2 = q(band(210, 900, sr)); this.r3 = q(band(900, 3200, sr)); this.rd1 = D(6); this.rd2 = D(.8); this.lr = 0; this.tfl = q(rbjLow(3500, .62, sr)); this.trl = q(rbjLow(3300, .62, sr));
    this.jm = new Modes(sr, [58, 92, 148, 235, 325, 540, 910, 1460], [.085, .060, .045, .030, .045, .032, .022, .014], [1.5, 1.5, 1.2, .82, .10, .10, .07, .055]); this.jin = new Float64Array(NB); this.jl = q(rbjLow(420, .707, sr)); this.rm = new Modes(sr, [690, 1120, 1830, 2650, 3900], [.030, .024, .017, .012, .008], [.6, 1, .9, .6, .35]); this.rin = new Float64Array(NB); this.sm = new Modes(sr, [980, 2150, 3400, 5100], [.012, .009, .006, .004], [.7, 1, .8, .4]); this.sin_ = new Float64Array(NB);
    this.hm = new Modes(sr, [44, 67, 104], [.26, .20, .13], [1.6, 1.8, 1.3]); this.hn = new Modes(sr, [152, 214, 318, 437, 655, 930, 1310, 2020], [.095, .080, .062, .050, .038, .028, .019, .012], [1.5, 1.4, 1.2, 1.0, .8, .6, .5, .3]); this.hio = new Float64Array(NB); this.hin = new Float64Array(NB); this.he = 0; this.hb = q(band(180, 1700, sr)); this.hk = Math.exp(-1 / (.026 * sr)); this.hs = 0; this.ha = 1 - Math.exp(-1 / (.0012 * sr)); this.hlp = q(rbjLow(2300, .6, sr)); this.pulse = []; this.pend = []; this.ww = { ex: 1, jet: 1, it: 1, me: 1, ch: 1, sh: 1, og: .50 };
    this.s1 = new Svf(); this.s2 = new Svf(); this.s3 = new Svf(); this.s4 = new Svf(); this.sd = D(22); this.sf = D(3); this.sl = new Float64Array(4); this.bh = q(band(700, 2600, sr)); this.bs = new Svf(); this.bd = D(2); this.ba = 0; this.bl = 0; this.bsl = 0;
    // air
    this.wn = [0, 1].map((k) => ({ lo: q(band(30, 170, sr)), mi: q(band(170, 850, sr)), hi: q(band(1200, 5600, sr)), g: D(7), l: 0, m: 0, h: 0, rush: q(band(260, 1100, sr)), rush2: q(band(1100, 3800, sr)), rl: 0, tr1: q(band(210, 1300, sr)), tr2: q(band(900, 3200, sr)), ta: D(.17), tb: D(1.3), tl: 0 })); this.wg1 = D(1.1); this.wg2 = D(4.5); this.rp = 0; this.fl = [D(12), D(12)];
  }
  // new target values; dt = time until the next set is expected
  set(a, dt) { this.age = 0; for (let i = 0; i < P.N; i++) this.tgt[i] = Number.isFinite(a[i]) ? a[i] : this.tgt[i]; this.left = clamp(dt || .017, .004, .05) * this.sr; }
  jump(a) { this.age = 0; for (let i = 0; i < P.N; i++) this.cur[i] = this.tgt[i] = a[i]; this.left = 0; this.f = a[0] / 60; this.Lo = a[1]; }
  event(type, delay, amp, x = 0) { if (this.pend.length < 64 && amp > 0) this.pend.push({ t: type, at: Math.max(0, delay * this.sr), a: amp, x }); }
  white(y, n) { let x = this.w; const g = 4.656612873077393e-10 * this.nq; for (let i = 0; i < n; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; y[i] = x * g; } this.w = x; }
  // engine: o0..o2 = body of exhaust and intake for the three scatter filters, o3 = everything above 900 Hz and the mechanical parts
  engine(o0, o1, o2, o3, n) {
    const { p0, p1, sr, F1, PH, LO, flow, jet, gi, r, d } = this, { rpm: iR, thr: iT, v: iV, view: iW } = P; const view = p1[iW], run0 = p0[P.run], run1 = p1[P.run], mixv = (a, b) => a + (b - a) * view, w = this.wo || this.ww; if (w === this.ww) { w.ex = mixv(.66, 1); w.jet = mixv(.5, 1); w.it = mixv(1.55, .90); w.me = mixv(3.5, 1); w.ch = mixv(1.45, 1.2); w.sh = mixv(2.4, .9); }
    // speed of the crank and load, per sample; idle hunts a little
    const idle = 1 - sst((p1[iR] - 1500) / 700), hunt = idle * .022, fl0 = 1 + .0011 * d.fl1.a + .0007 * d.fl2.a + (hunt + .011 * (this.cs || 0)) * d.idle.a, fl1 = 1 + .0011 * d.fl1.b + .0007 * d.fl2.b + (hunt + .011 * (this.cs || 0)) * d.idle.b, kf = this.steady ? 1 : 1 - Math.exp(-1 / (.005 * sr)), kl = 1 - Math.exp(-1 / (.022 * sr)); let f = this.f, Lo = this.Lo, ph = this.ph; const phA = ph;
    for (let i = 0; i < n; i++) { const u = (i + 1) / n; f += ((p0[iR] + (p1[iR] - p0[iR]) * u) / 60 - f) * kf; Lo += (p0[iT] + (p1[iT] - p0[iT]) * u - Lo) * kl; const q = this.steady ? f : f * (fl0 + (fl1 - fl0) * u); ph += q / sr; F1[i] = q; PH[i] = ph; LO[i] = Lo; } this.f = f; this.Lo = Lo; this.ph = ph; const dp = (ph - phA) / n, fk = F1[n - 1], rk = fk * 60, qr = Math.max(1, 3000 / Math.max(rk, 700));
    // plan the events of every cycle that starts in this block
    const wheel = Math.max(0, p1[iV]) * RPM_PER_MS, over = (1 - Lo) * sst((rk - 1900) / 1700), offk = .30 + .70 * sst((rk - 1500) / 2300), idleL = .36 * idle * (1 - Lo), rough = .14 + .16 * idle + .10 * sst((2600 - rk) / 900) * Lo;
    while (2 * this.K <= ph + .05) {
      const b = 2 * this.K, L = Math.min(1, Lo + idleL), G = [r.g(), r.g(), r.g(), r.g(), r.g(), r.g(), r.g(), r.g()], g0 = G[0] - .35 * this.g0; this.g0 = g0; const slow = 1 + .07 * d.sl1.b + .05 * d.sl2.b, on = Math.pow(L, 1.15) * (1 + rough * g0) * slow, ab = Math.max(0, Math.hypot(on, .86 * Math.pow(1 - L, 1.2) * (1 + .12 * G[5]) * offk)), jit = (.0088 * L + .0066 * (1 - L)) * 2 * G[1] * (1 + 1.2 * idle);
      const tr = (.30 * L + .33 * (1 - L)) * 1e-3 * Math.exp(.18 * G[2]) * Math.pow(qr, .8), td = (1.75 * L + 2.1 * (1 - L)) * 1e-3 * Math.exp(.14 * G[3]) * Math.pow(qr, .45), ad = (.30 * L + .20 * (1 - L)) * (1 + .15 * G[4]) * offk;
      const late = (r.u() < .40 ? .08 + .34 * r.u() : .02) * Math.pow(1 - Lo, 1.5) * (.25 + 1.1 * over) * (r.u() < .035 * over ? 2.1 : 1);                  // over-run: now and then a soft late burn in the pipe
      this.ev.push([b + .36 + jit, 0, ab, tr, td, ad, (1 + .16 * G[6]) * (.22 + .78 * L)], [b + .47 + .03 * G[4], 0, late, tr * 1.3, td * 1.2, 0, .5], [b + 1.36 + jit * .8 + .008 * G[7], 0, .27 * ab * (1 + .12 * G[2]), tr * 1.1, td, 0, .4 * L], [b + 1.30 + .010 * G[7], 1, (.24 + .76 * L) * (1 + .13 * G[7]) * (.55 + .45 * offk)]);
      for (let q = 0; q < 5; q++) this.ev.push([b + TICK[q] + .018 + .006 * r.g(), 2, (q ? TICKA[q] : .9 * (.65 + .35 * L)) * Math.exp(.35 * r.g()) * (.35 + .65 * offk)]); this.K++;
    }
    flow.fill(0); jet.fill(0); gi.fill(0); this.hit.fill(0);
    for (let e = 0; e < this.ev.length; e++) {
      const E = this.ev[e]; if (E[0] > ph) continue; this.ev[e] = this.ev[this.ev.length - 1]; this.ev.pop(); e--; const x = (E[0] - phA) / dp - 1, i0 = clamp(Math.ceil(x), 0, n - 1), t = Math.max(0, i0 - x) / sr;
      if (E[1] === 0) { let v = this.vo[0]; for (const q of this.vo) if (!q.on) { v = q; break; } const tr = E[3], td = E[4]; v.on = true; v.p = E[0]; v.i0 = i0; v.A = E[2] / (.38 + .02 * (td / tr - 5)); v.ad = E[5]; v.jl = E[6]; const r1 = 1 / td, r2 = r1 + 1 / tr, r3 = r1 + 2 / tr; v.e1 = Math.exp(-t * r1); v.e2 = Math.exp(-t * r2); v.e3 = Math.exp(-t * r3); v.m1 = Math.exp(-r1 / sr); v.m2 = Math.exp(-r2 / sr); v.m3 = Math.exp(-r3 / sr); }
      else if (E[1] === 1) { const v = this.iv[0].on ? this.iv[1] : this.iv[0]; v.on = true; v.p = E[0]; v.A = E[2]; }
      else { const j = clamp(Math.floor(x), 0, n - 2), u = clamp(x - j, 0, 1); this.hit[j] += E[2] * (1 - u); this.hit[j + 1] += E[2] * u; }
    }
    for (const v of this.vo) if (v.on) {
      let { e1, e2, e3 } = v; const { m1, m2, m3, A, ad, jl, p } = v; for (let i = v.i0; i < n; i++) { const b = A * (e1 - 2 * e2 + e3); e1 *= m1; e2 *= m2; e3 *= m3; let dd = 0; if (ad > 0) { const u = (PH[i] - p - .10) / .56; if (u > 0 && u < 1) { const q = u * 1024, k = q | 0; dd = ad * (S16[k] + (S16[k + 1] - S16[k]) * (q - k)); } } flow[i] += b + dd; const a = b < 0 ? -b : b; jet[i] += jl * (a * Math.sqrt(Math.sqrt(a)) + .25 * dd * Math.sqrt(Math.sqrt(dd))); }
      v.i0 = 0; v.e1 = e1; v.e2 = e2; v.e3 = e3; if (e1 < 1e-5 && (ad <= 0 || PH[n - 1] - p > .67)) v.on = false;
    }
    for (const v of this.iv) if (v.on) { for (let i = 0; i < n; i++) { const u = (PH[i] - v.p) / .52; if (u > 0 && u < 1) { const q = u * 1024, k = q | 0; gi[i] += v.A * (S16[k] + (S16[k + 1] - S16[k]) * (q - k)); } } if (PH[n - 1] - v.p > .53) v.on = false; }
    // header pipe: the wave runs to the muffler and back, the valve end reflects well only while the valve is shut
    const { pipe, y, p, low, top, js, ex, it, n1, n2, n3, n4 } = this; let pi = this.pi, lp = this.lp, yp = this.yp; const pa = this.pa, dr0 = .03e-3 * d.pipe.b;
    for (let i = 0; i < n; i++) { const c = PH[i] - 2 * Math.floor(PH[i] / 2), op = sst((c - .37) / .10 + .5) * sst((1.02 - c) / .15 + .5), D = (1.42e-3 + .42e-3 * (1 - LO[i]) + dr0) * sr, x = pi - D + 4096, k = Math.floor(x), u = x - k, v = pipe[k & 2047] * (1 - u) + pipe[(k + 1) & 2047] * u; lp += pa * (v - lp); const o = flow[i] - .70 * (.93 - .55 * op) * lp; pipe[pi] = o; pi = (pi + 1) & 2047; p[i] = (o - yp) * sr / 900; yp = o; y[i] = o; } this.pi = pi; this.lp = lp + 1e-25; this.yp = yp;
    this.lA.run(p, low, n, 1); this.lB.run(low, low, n, 1); this.tb.run(p, this.t1, n, 1); for (let i = 0; i < n; i++) ex[i] = low[i] + .05 * this.t1[i]; for (const [q, g] of this.tr) q.add(this.t1, ex, n, g);
    // gas noise: the hiss of one firing hangs in the air into the next
    const jA = .30 + .12 * view, jB = .85 - .10 * view, { jd, fd, k1, k8 } = this; let ji = this.ji, j1 = this.j1s, j8 = this.j8s; const d1 = Math.round(.0012 * sr), d2 = Math.round(.0006 * sr);
    this.white(n1, n); this.white(n4, n); this.jb.run(n1, this.t1, n, .50); this.jr1.add(n1, this.t1, n, 1); this.jr2.add(n1, this.t1, n, .9); this.gr1.run(n4, this.t2, n, 1); this.gr2h.run(n4, n4, n, 1); this.gr2l.add(n4, this.t2, n, .38);
    const jw = .5 * w.jet; for (let i = 0; i < n; i++) { jd[ji] = jet[i]; fd[ji] = flow[i]; const a = jd[(ji - d1) & 1023], q = fd[(ji - d2) & 1023]; ji = (ji + 1) & 1023; j1 += k1 * (a - j1); const s = 1.25 * j1; j8 += k8 * (s - j8); js[i] = (jA * s + jB * j8 + (.10 * LO[i] + .02) * offk) * this.t1[i] * jw; ex[i] += (.16 + .84 * LO[i]) * (.30 + .9 * (q > 0 ? q : 0)) * this.t2[i]; } this.ji = ji; this.j1s = j1; this.j8s = j8;
    // intake: gulp a turn later; hiss past the nearly shut throttle
    let gp = this.gp; for (let i = 0; i < n; i++) { this.t1[i] = -(gi[i] - gp) * sr / 420; gp = gi[i]; } this.gp = gp; for (let i = 0; i < n; i++) this.t2[i] = this.t1[i] * .8; for (const [q, g] of this.ir) q.add(this.t1, this.t2, n, g); this.ib.run(this.t2, it, n, 1); this.white(n2, n); this.ihs.run(n2, this.t2, n, .33); for (let i = 0; i < n; i++) it[i] += (gi[i] * .55 * (.2 + .8 * LO[i]) + .055 * (1 - LO[i]) * offk) * this.t2[i];
    // chain: 14 teeth, a clatter around order 14, looser when nothing pulls on it; clutch shoes rub while they slip
    const { cr, ch, cho } = this; let ci = this.ci; const slack = 1 + 1.5 * (1 - Lo), dly = .003 * sr, moving = sst(wheel / 900);
    while (this.J / 14 <= ph) { const J = this.J++, x = (J / 14 + slack * (.0060 * r.g() + .0125 * (d.ch.a + (d.ch.b - d.ch.a) * r.u())) - phA) / dp + dly, k = clamp(Math.floor(x), 0, 1900), u = clamp(x - k, 0, 1), A = Math.exp(.32 * r.g()) * (1 + .25 * Math.sin(TAU * J / 98 + 1)) * moving; cr[(ci + k) & 2047] += A * (1 - u); cr[(ci + k + 1) & 2047] += A * u; }
    const chg = Math.exp(.45 * d.chA.b) * (1 - .30 * (1 - Lo)); for (let i = 0; i < n; i++) { const c = PH[i] - .02 - 2 * Math.floor((PH[i] - .02) / 2), L = LO[i]; ch[i] = cr[ci] * (.55 + .45 * L * Math.exp(-c / .45) + .35 * (1 - L)) * chg; cr[ci] = 0; ci = (ci + 1) & 2047; } this.ci = ci; cho.fill(0); this.cm.add(ch, cho, n, .17 * 1.5 * w.ch);
    const slip = sst((rk - wheel - 120) / 500) * sst((rk - 1650) / 350) * (.35 + .65 * Lo) * sst(p1[iV] / .4); this.white(n3, n); if (slip > .001 || this.cs > .001) { this.clk.run(n3, this.t1, n, 1); const a = this.cs || 0, j = Math.max(0, 1 + .8 * d.jud.b); for (let i = 0; i < n; i++) cho[i] += this.t1[i] * (a + (slip - a) * i / n) * j * .16 * (1 + .5 * Math.sin(TAU * PH[i])); this.cs = slip; }
    this.mech.fill(0); this.mm.add(this.hit, this.mech, n, .55 * .42 * w.me);
    // the whole machine shakes once per turn; bodywork buzzes along at its own speed
    const { sh } = this; this.bz.run(n3, this.t1, n, 1); const bzg = Math.max(0, 1 + .6 * d.bz.b) * (.4 + .9 * Math.exp(-(((fk - 64) / 5) ** 2)) + .8 * idle), shg = w.sh * (.35 + .65 * offk) * (1 - .72 * idle), h1 = .012 * d.h1.b, h2 = 1 + .30 * d.h2.b, h3 = 1.1 + .3 * d.h3.b;
    for (let i = 0; i < n; i++) { const a = TAU * PH[i], s = Math.max(Math.sin(a + 2), 0), s2 = s * s; sh[i] = shg * ((Math.sin(a + TAU * h1) * h2 + .30 * Math.sin(2 * a + h3)) * .14 + s2 * s2 * s * bzg * this.t1[i] * .020); }
    // put together: round off strong pulses, split at 900 Hz, trade the three scatters slowly
    const xw = w.ex, iw = .62 * w.it, og = w.og; for (let i = 0; i < n; i++) { const e = ex[i] / Math.sqrt(1 + ex[i] * ex[i] / 6.76); ex[i] = e * (og + (1 - og) * LO[i]) * xw; it[i] *= iw; } this.xl.run(ex, this.t1, n, 1); this.il.run(it, this.t2, n, 1);
    let a0 = Math.exp(1.1 * d.w0.a), a1 = Math.exp(1.1 * d.w1.a), a2 = Math.exp(1.1 * d.w2.a), b0 = Math.exp(1.1 * d.w0.b), b1 = Math.exp(1.1 * d.w1.b), b2 = Math.exp(1.1 * d.w2.b); const s0 = 1 / Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2), s1 = 1 / Math.sqrt(b0 * b0 + b1 * b1 + b2 * b2); a0 *= s0; a1 *= s0; a2 *= s0; b0 = b0 * s1 - a0; b1 = b1 * s1 - a1; b2 = b2 * s1 - a2;
    // at low revs the single firings stand apart: less of the ringing bodywork, more of the bare pulse
    const dwT = Math.PI / 2 * .74 * (1 - sst((rk - 1700) / 1700)), dwA = this.dw ?? dwT, bA = Math.cos(dwA), bB = Math.cos(dwT), dA = 2.4 * Math.sin(dwA), dB = 2.4 * Math.sin(dwT); this.dw = dwT;                      // 2.4: the bodywork filters are 8 dB louder than the bare one
    for (let i = 0; i < n; i++) { const u = (i + 1) / n, m = run0 + (run1 - run0) * u, dry = (this.t1[i] + this.t2[i]) * m * (dA + (dB - dA) * u), bw = m * (bA + (bB - bA) * u), a = this.t1[i] * bw, b = this.t2[i] * bw, x = a0 + b0 * u, yy = a1 + b1 * u, z = a2 + b2 * u; o0[i] = a * x + b * yy; o1[i] = a * yy + b * z; o2[i] = a * z + b * x; o3[i] = (ex[i] - this.t1[i] + it[i] - this.t2[i] + js[i] + this.mech[i] + cho[i] + sh[i]) * m + dry; }
  }
  // one axle: hiss that starts early, a soft wandering note near the best grip, a coarse growl once the tyre slides
  axle(A, out, n, s, u, sharp) {
    const { sr, n5 } = this, sp = Math.pow(clamp(u, 0, 1.4), .7), sc = Math.pow(clamp((s - .27) / .50, 0, 2.1), 1.8) * sp * .0165, past = sst((s - .92) / .38), jf = 24 + 9 * Math.min(1.5, u) + 3 * A.jd.b; A.jp += jf * n / sr; const jud = 1 + past * .55 * Math.sin(TAU * A.jp);
    for (const b of A.b) { const lv = sc * b.g * Math.exp(.38 * b.a.b - .07) * jud; if (lv > 1e-6 || b.l > 1e-6) b.s.add(n5, out, n, b.f * (1 + .045 * b.d.b) * (1 - .12 * past), b.bw * (1 + .5 * past), sr, b.l, lv); b.l = lv; }
    const sq = sst((s - sharp) / .36) * (1 - .45 * past) * Math.min(1.2, sp) * clamp(1 + .55 * A.dl.b, 0, 2.2) * .025 * jud, base = A.base * (1 - .09 * past - .03 * clamp((s - .8) * 2, 0, 1)) * (1 + .040 * A.df.b + .012 * A.dv.b), a = sq, b = sq * .8, c = sq * .30;
    if (sq > 1e-6 || A.l1 > 1e-6) { A.q1.add(n5, out, n, base, 46 + 60 * past, sr, A.l1, a); A.q2.add(this.n6, out, n, base * (1.085 + .02 * A.dd.b), 60 + 70 * past, sr, A.l2, b); A.q3.add(n5, out, n, base * 2.03, 120, sr, A.l3, c); } A.l1 = a; A.l2 = b; A.l3 = c;
    const lg = past * sp * .11 * Math.exp(.45 * A.gr.b); if (lg > 1e-5 || A.lg > 1e-5) { A.gh.run(this.n6, this.t1, n, 1); A.gl.run(this.t1, this.t1, n, 1); for (let i = 0; i < n; i++) out[i] += this.t1[i] * (A.lg + (lg - A.lg) * i / n); } A.lg = lg;
  }
  // tyres, knocks, brakes, walls: stereo
  tyres(L, R, n) {
    const { p1, sr, n5, n6, tF, tR, tM } = this, v = Math.max(0, p1[P.v]), u = v / 13, run = p1[P.run], ay = p1[P.ay], view = p1[P.view], rough = p1[P.rough]; this.white(n5, n); this.white(n6, n); tF.fill(0); tR.fill(0); tM.fill(0);
    this.axle(this.aF, tF, n, p1[P.slipF], u, .66); this.axle(this.aR, tR, n, p1[P.slipR], u, .56); this.tfl.run(tF, tF, n, 1); this.trl.run(tR, tR, n, 1);      // rubber on concrete has little above 4 kHz
    const lr = Math.pow(Math.min(u, 1.6), 1.6) * .048 * clamp(1 + .22 * this.rd1.b + .15 * this.rd2.b, .2, 2.5) * (1 + 1.6 * rough); this.r1.run(n5, this.t1, n, 2.3); this.r2.add(n6, this.t1, n, .95); this.r3.add(n5, this.t1, n, .30); for (let i = 0; i < n; i++) tM[i] += this.t1[i] * (this.lr + (lr - this.lr) * i / n); this.lr = lr;
    // things that happen at one moment
    const { jin, rin, sin_, hin, hio } = this; hio.fill(0); jin.fill(0); rin.fill(0); sin_.fill(0); hin.fill(0); const put = (a, x, g) => { const j = Math.min(n - 1, x | 0); a[j] += g; };
    for (let i = 0; i < this.pend.length; i++) { const e = this.pend[i]; if (e.at >= n) { e.at -= n; continue; } this.pend[i] = this.pend[this.pend.length - 1]; this.pend.pop(); i--; const at = e.at;
      if (e.t === EV.joint || e.t === EV.jolt) { put(jin, at, e.a); if (this.pend.length < 60) for (let k = 0; k < 3; k++) this.pend.push({ t: 9, at: at + -Math.log(this.re.u() + 1e-6) * .012 * sr, a: e.a * Math.exp(.5 * this.re.g()) * (e.t === EV.jolt ? 1.4 : 1), x: 0 }); }
      else if (e.t === 9) put(rin, at, e.a * (this.re.u() < .5 ? -1 : 1)); else if (e.t === EV.stone) put(sin_, at, e.a); else if (e.t === EV.clack) { put(rin, at, e.a * .8); put(jin, at, e.a * .25); }
      else if (e.t === EV.hit) { if (this.pulse.length < 4) this.pulse.push({ at, T: (.0115 - .0045 * clamp(e.a * 1.6, 0, 1)) * sr, a: e.a }); this.he = Math.max(this.he, e.a); this.hx = e.x; for (const [d, g] of [[.004, 4.5], [.011, 4], [.023, 3], [.041, 2.2], [.070, 1.5], [.105, 1]]) if (this.pend.length < 60) this.pend.push({ t: 9, at: at + d * sr * (.75 + .5 * this.re.u()), a: e.a * g * Math.exp(.3 * this.re.g()), x: 0 }); } }
    this.jl.run(jin, jin, n, 1); this.jm.add(jin, tM, n, .62); this.rm.add(rin, tM, n, .22 - .08 * view); this.sm.add(sin_, tM, n, .30);
    // brake: pads on the disc once per axle turn, a small squeak that comes up as the kart gets slow
    const bk = p1[P.brk], bl = bk * Math.min(1, v / 2) * .034, bsq = bk * sst((bk - .25) / .5) * Math.exp(-(((v - 2.6) / 2.2) ** 2)) * .020 * clamp(.7 + .6 * this.bd.b, 0, 1.6); if (bl > 1e-5 || this.bl > 1e-5) { this.bh.run(n6, this.t1, n, 1); for (let i = 0; i < n; i++) { this.ba += v / sr / .88; tR[i] += this.t1[i] * (this.bl + (bl - this.bl) * i / n) * (1 + .45 * Math.sin(TAU * this.ba)); } this.ba -= Math.floor(this.ba); this.bs.add(n5, tR, n, 2350 * (1 + .015 * this.bd.b) * (.94 + .02 * Math.min(4, v)), 16, sr, this.bsl, bsq); } this.bl = bl; this.bsl = bsq;
    // outside wheels carry the load: the sound moves to that side
    const pn = -Math.tanh(ay / 6) * (.42 - .12 * view), pF = Math.PI / 4 * (1 + pn), pR = Math.PI / 4 * (1 + pn * 1.15), fl = Math.cos(pF) * 1.414, fr = Math.sin(pF) * 1.414, rl = Math.cos(pR) * 1.414, rr = Math.sin(pR) * 1.414, gF = 1.15 - .25 * view, gR = 1. + .15 * view, r0 = this.p0[P.run], dr = (run - r0) / n; for (let i = 0; i < n; i++) { const m = r0 + dr * i; L[i] = (tF[i] * fl * gF + tR[i] * rl * gR + tM[i]) * m; R[i] = (tF[i] * fr * gF + tR[i] * rr * gR + tM[i]) * m; }
    // tyre walls: thud with a rubber slap, and rubbing along the belt
    for (let j = this.pulse.length - 1; j >= 0; j--) { const q = this.pulse[j]; for (let i = Math.max(0, Math.ceil(q.at)); i < n && i - q.at < q.T; i++) { hin[i] += q.a * Math.sin(Math.PI * (i - q.at) / q.T); if ((i - q.at) * 4.6 < q.T) hio[i] += q.a * Math.sin(Math.PI * (i - q.at) * 4.6 / q.T); } q.at -= n; if (q.at + q.T < 0) this.pulse.splice(j, 1); }
    if (this.he > 1e-5 || this.hm.e > 1e-8 || this.hn.e > 1e-8 || this.pulse.length) { this.t1.fill(0); this.hm.add(hin, this.t1, n, HG); this.hn.add(hio, this.t1, n, HM); this.hb.run(n6, this.t2, n, 1); this.hlp.run(this.t2, this.t2, n, 1); const a = Math.PI / 4 * (1 + clamp(this.hx || 0, -1, 1) * .7), l = Math.cos(a) * 1.414, q = Math.sin(a) * 1.414; let e = this.he; for (let i = 0; i < n; i++) { this.hs += (e - this.hs) * this.ha; const s = this.t2[i] * this.hs * HS; e *= this.hk; L[i] += HC * Math.tanh((this.t1[i] + s * l) / HC) * run; R[i] += HC * Math.tanh((this.t1[i] + s * q) / HC) * run; } this.he = e; }
    const sc = p1[P.scrape] * Math.min(1, .25 + v / 9) * run, S = this.sl; if (sc > 1e-4 || S[0] > 1e-5) { const t = this.t2; t.fill(0); const m = Math.exp(.6 * this.sd.b - .18), f = 1 + .06 * this.sf.b, T = [sc * .11 * m, sc * .125 * m, sc * .078 * m, sc * .066 * clamp(.4 + .9 * this.sf.b, 0, 2)]; this.s1.add(n5, t, n, 300 * f, 190, sr, S[0], T[0]); this.s2.add(n6, t, n, 720 * f, 330, sr, S[1], T[1]); this.s3.add(n5, t, n, 1500, 900, sr, S[2], T[2]); this.s4.add(n6, t, n, 1010 * (1 + .05 * this.sf.b), 40, sr, S[3], T[3]); S.set(T); const a = Math.PI / 4 * (1 + clamp(p1[P.side], -1, 1) * .75), l = Math.cos(a) * 1.414, q = Math.sin(a) * 1.414; for (let i = 0; i < n; i++) { L[i] += t[i] * l; R[i] += t[i] * q; } }
  }
  // wind round the helmet (or past the camera), the rush of a wall close by, trees when it is quiet
  air(L, R, n) {
    const { p1, n5, n6, t1 } = this, v = Math.max(0, p1[P.v]), u = Math.min(v / 13, 1.7), view = p1[P.view], run = p1[P.run], amb = p1[P.air]; this.white(this.t2, n); const gust = .8 * this.wg1.b + .6 * this.wg2.b, hel = 1 - view, uh = Math.pow(u, 2.6), uc = Math.pow(u, 2.1); this.rp += v * n / this.sr;
    [L, R].forEach((o, k) => {
      const W = this.wn[k]; this.white(t1, n); for (let i = 0; i < n; i++) t1[i] = .72 * this.t2[i] + .70 * t1[i]; const g = Math.exp(.26 * gust + .22 * W.g.b - .06), l = (hel * uh * .95 * Math.pow(g, 1.6) + view * uc * .75 * g) * .20 * run, m = (hel * uh * .36 * g + view * uc * .25 * g) * .20 * run, h = (hel * uh * .044 * (.3 + .7 * u) + view * uc * .10 * u) * g * .20 * run;
      const t = this.aL; W.lo.run(t1, t, n, 1); for (let i = 0; i < n; i++) o[i] = t[i] * (W.l + (l - W.l) * i / n); W.mi.run(t1, t, n, 1); for (let i = 0; i < n; i++) o[i] += t[i] * (W.m + (m - W.m) * i / n); W.hi.run(t1, t, n, 1); for (let i = 0; i < n; i++) o[i] += t[i] * (W.h + (h - W.h) * i / n); W.l = l; W.m = m; W.h = h;
      const wl = p1[k ? P.wallR : P.wallL], rl = wl * u * u * Math.max(.2, 1 + .28 * this.fl[k].b) * .075 * run * (1 - .35 * view); if (rl > 1e-5 || W.rl > 1e-5) { W.rush.run(k ? n6 : n5, t, n, .8); W.rush2.add(k ? n6 : n5, t, n, .42); for (let i = 0; i < n; i++) o[i] += t[i] * (W.rl + (rl - W.rl) * i / n); } W.rl = rl;
      const tl = amb * Math.exp(.75 * W.ta.b + .30 * W.tb.b - .3) * .010; W.tr1.run(t1, t, n, 1); W.tr2.add(k ? n6 : n5, t, n, .35); for (let i = 0; i < n; i++) o[i] += t[i] * (W.tl + (tl - W.tl) * i / n); W.tl = tl;
    });
  }
  // o: [exh0, exh1, exh2, rest, tyreL, tyreR, airL, airR], n = 128 samples
  render(o, n = NB) {
    const { p0, p1, cur, tgt } = this; p0.set(cur); this.age += n; if (this.age > .7 * this.sr && tgt[P.run] !== 0) { tgt[P.run] = 0; this.left = .3 * this.sr; }      // nothing heard from the game for a while (hidden tab, crash): fade out instead of droning on
    if (this.left > 0) { const k = Math.min(1, n / this.left); for (let i = 0; i < P.N; i++) cur[i] += (tgt[i] - cur[i]) * k; this.left -= n; } else cur.set(tgt); p1.set(cur); for (const d of this.dr) d.next();
    this.engine(o[0], o[1], o[2], o[3], n); if (this.steady) return; this.tyres(o[4], o[5], n); this.air(o[6], o[7], n);
  }
}
// ---- the other karts, up to 12. Each is read from loops of this same engine at fixed revs. All loops lie on the same crank angle, so any mix of two or four of them is still one engine.
const OV = 12;
export const OF = 9;      // numbers per kart in a message: slot, new?, engine cycles per second (Doppler included), load, gain, cut in Hz, pan, share sent to the open-air echo, tyre squeal
export class OtherKarts {
  constructor(sr) { this.sr = sr; this.q = null; this.r = new Rng(41); this.v = Array.from({ length: OV }, (_, i) => ({ ph: i * 37.71 + 11.3, c: new Float64Array(8), t: new Float64Array(8), w: null, a: 0, b: 0, s1: 0, s2: 0, d: i * 2.1, g: 1, on: false })); this.x = new Float64Array(NB); this.W = null; this.age = 0; }
  // q: [{ d: samples with one guard in front and three behind, n, C: whole cycles inside, o: cycle position of the first sample, rpm, k: 'idle' | 'on' | 'off' }]
  loops(q) { const pick = (k) => q.map((l, i) => l.k === k ? i : -1).filter((i) => i >= 0); this.id = pick('idle'); this.I1 = pick('on'); this.I0 = [this.id[0], ...pick('off')]; this.R1 = this.I1.map((i) => q[i].rpm); this.R0 = this.I0.map((i) => q[i].rpm); this.W = new Float64Array(q.length); for (const v of this.v) v.w = new Float64Array(q.length); this.q = q; }
  put(m) { this.age = 0; for (let i = 0; i + OF <= m.length; i += OF) { const v = this.v[m[i]]; if (!v) continue; v.t[0] = m[i + 2]; v.t[1] = m[i + 3]; v.t[2] = m[i + 4]; v.t[3] = m[i + 5]; const a = (m[i + 6] + 1) * Math.PI / 4; v.t[4] = Math.cos(a); v.t[5] = Math.sin(a); v.t[6] = m[i + 7]; v.t[7] = m[i + 8]; if (m[i + 1]) { v.c.set(v.t); v.c[2] = 0; v.on = false; } } }
  blend(W, R, I, first, rpm, a) { if (a < 1e-4) return; const m = R.length; let i = 0; while (i < m - 2 && rpm > R[i + 1]) i++; const u = clamp((rpm - R[i]) / (R[i + 1] - R[i]), 0, 1); W[i === 0 && first >= 0 ? first : I[i]] += a * Math.pow(1 - u, .7); W[I[i + 1]] += a * Math.pow(u, .7); }
  run(A, B, S, n) {
    if (!this.q) return; this.age += n; if (this.age > .7 * this.sr) for (const v of this.v) v.t[2] = 0;      // no news for a while: fade out
    const sr = this.sr, k = 1 - Math.exp(-n / (.018 * sr)), kg = 1 - Math.exp(-n / (.035 * sr)), X = this.x, W = this.W, q = this.q;
    for (let j = 0; j < OV; j++) {
      const v = this.v[j], c = v.c, t = v.t; if (t[2] < 1e-5 && c[2] < 1e-5) { v.on = false; continue; }
      const f0 = c[0], g0 = c[2], l0 = c[4], r0 = c[5], s0 = c[6], z0 = c[7]; for (let m = 0; m < 8; m++) c[m] += (t[m] - c[m]) * (m === 2 ? kg : k);
      const f1 = c[0], dg = (c[2] - g0) / n, dl = (c[4] - l0) / n, dr = (c[5] - r0) / n, ds = (c[6] - s0) / n; W.fill(0); const rpm = f1 * 120, L = clamp(c[1], 0, 1); this.blend(W, this.R1, this.I1, -1, rpm, Math.pow(L, .6)); this.blend(W, this.R0, this.I0, this.id[j % this.id.length], rpm, Math.pow(1 - L, .6)); if (!v.on) { v.w.set(W); v.on = true; }
      X.fill(0); for (let i = 0; i < q.length; i++) {
        const w0 = v.w[i], w1 = W[i]; v.w[i] = w1; if (w0 < 1e-4 && w1 < 1e-4) continue; const Q = q[i], d = Q.d, N = Q.n, dw = (w1 - w0) / n, e = N / Q.C / sr, df = (f1 - f0) / n; let x = (v.ph - Q.o) / Q.C; x = (x - Math.floor(x)) * N; if (x >= N) x = 0; let w = w0, f = f0;
        for (let m = 0; m < n; m++) { const b = x | 0, u = x - b, y0 = d[b], y1 = d[b + 1], y2 = d[b + 2], y3 = d[b + 3]; X[m] += w * (y1 + .5 * u * (y2 - y0 + u * (2 * y0 - 5 * y1 + 4 * y2 - y3 + u * (3 * (y1 - y2) + y3 - y0)))); w += dw; f += df; x += f * e; if (x >= N) x -= N; }
      }
      v.ph += (f0 + f1) * .5 * n / sr; if (v.ph > 1e6) v.ph -= 1e6;
      if (z0 > .002 || c[7] > .002) {      // tyres of a kart that slides: a narrow, wandering note over broad rubbing, rough at some 30 to 60 Hz
        v.d += n / sr * (1.3 + .5 * Math.sin(v.d * .37)); const F = 1120 * (1 + .09 * Math.sin(v.d * 2.1 + j) + .05 * Math.sin(v.d * 5.3)), h = 2 * Math.sin(Math.PI * F / sr), dz = (c[7] - z0) / n; v.g += (Math.exp(1.1 * (this.r.u() - .5) * 2) - v.g) * .35; const gz = .55 * v.g; let a = v.s1, b = v.s2, z = z0;
        for (let m = 0; m < n; m++) { const x = this.r.u() - .5; a += h * b; const hi = x - a - .11 * b; b += h * hi; X[m] += z * gz * (.36 * b + .20 * x); z += dz; } v.s1 = a; v.s2 = b;
      }
      const kc = 1 - Math.exp(-TAU * Math.min(c[3], .4 * sr) / sr); let a = v.a, b = v.b, g = g0, l = l0, r = r0, s_ = s0; for (let m = 0; m < n; m++) { a += (X[m] - a) * kc; b += (a - b) * kc; const o = b * g; A[m] += o * l; B[m] += o * r; S[m] += o * s_; g += dg; l += dl; r += dr; s_ += ds; } v.a = a + 1e-25; v.b = b + 1e-25;
    }
  }
}
if (typeof registerProcessor === 'function') {
  registerProcessor('kart-others', class extends AudioWorkletProcessor {
    constructor() { super(); this.o = new OtherKarts(sampleRate); this.dead = false; this.port.onmessage = ({ data: m }) => { if (m.v) this.o.put(m.v); else if (m.loops) this.o.loops(m.loops); else if (m.stop) this.dead = true; }; }
    process(_, out) { this.o.run(out[0][0], out[0][1], out[1][0], out[0][0].length); return !this.dead; }
  });
  registerProcessor('kart-source', class extends AudioWorkletProcessor {
    constructor(opt) { super(); const o = opt.processorOptions || {}; this.core = new KartCore(sampleRate, o.seed || 3); this.dead = false; if (o.init) { this.core.jump(o.init); this.core.age = -1e12; } if (o.steady) { this.core.steady = true; this.core.ph = 0; this.core.K = 0; this.core.J = 0; } this.port.onmessage = ({ data: m }) => { if (m.a) { this.core.set(m.a, m.dt); if (m.e) for (let i = 0; i < m.e.length; i += 4) this.core.event(m.e[i], m.e[i + 1], m.e[i + 2], m.e[i + 3]); } else if (m.jump) this.core.jump(m.jump); else if (m.stop) this.dead = true; }; }
    process(_, o) { this.core.render([o[0][0], o[1][0], o[2][0], o[3][0], o[4][0], o[4][1], o[5][0], o[5][1]], o[0][0].length); return !this.dead; }
  });
  // last stage: slow levelling (1.5 : 1), then a look-ahead peak limiter
  registerProcessor('kart-master', class extends AudioWorkletProcessor {
    constructor(opt) { super(); const o = opt.processorOptions || {}; this.D = Math.round(.0025 * sampleRate); this.bl = new Float32Array(1024); this.br = new Float32Array(1024); this.i = 0; this.m = 1; this.g = 1; this.h = 0; this.p = 0; this.c = 0; this.ceil = Math.pow(10, (o.ceil ?? -1.5) / 20); this.thr = o.thr ?? -21; this.ra = o.ratio ?? 1.25; this.dead = false; this.port.onmessage = ({ data: m }) => { if (m.stop) this.dead = true; }; }
    process(I, O) {
      const a = I[0], [L, R] = O[0], n = L.length, l = a[0], r = a[1] || a[0], sr = sampleRate, D = this.D, att = 1 - Math.exp(-5 / D), rel = 1 - Math.exp(-1 / (.12 * sr)), kp = 1 - Math.exp(-1 / (.03 * sr)), ka = 1 - Math.exp(-n / (.025 * sr)), kr = 1 - Math.exp(-n / (.45 * sr)); if (!l) { L.fill(0); R.fill(0); return !this.dead; }
      let p = this.p; for (let i = 0; i < n; i++) p += (.5 * (l[i] * l[i] + r[i] * r[i]) - p) * kp; this.p = p + 1e-20; const over = 10 * Math.log10(p + 1e-12) - this.thr, t = -(over < -4 ? 0 : over > 4 ? over : (over + 4) ** 2 / 16) * (1 - 1 / this.ra), c0 = Math.pow(10, this.c / 20); this.c += (t - this.c) * (t < this.c ? ka : kr); const c1 = Math.pow(10, this.c / 20);
      for (let i = 0; i < n; i++) { const c = c0 + (c1 - c0) * i / n, x = l[i] * c, y = r[i] * c, k = this.i; this.bl[k] = x; this.br[k] = y; const pk = Math.max(Math.abs(x), Math.abs(y)), need = pk > this.ceil ? this.ceil / pk : 1; if (need <= this.m) { this.m = need; this.h = D; } else if (this.h > 0) this.h--; else this.m += (1 - this.m) * rel; this.g += (this.m - this.g) * att; const j = (k - D) & 1023, cl = this.ceil * 1.04, u = this.bl[j] * this.g, w = this.br[j] * this.g; L[i] = u > cl ? cl : u < -cl ? -cl : u; R[i] = w > cl ? cl : w < -cl ? -cl : w; this.i = (k + 1) & 1023; }
      return !this.dead;
    }
  });
}
