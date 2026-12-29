// Kart sound, everything computed live on the audio thread. No samples, no loops: every firing of the engine is worked out one by one.
// Port of the film's engine and tyre model (film/sound.py) plus what a game needs: idle, clutch bite, tyre feedback from slip, knocks, walls.
// Values arrive 60 to 165 times a second and are ramped here at audio rate, so late or missing frames cannot click.
const TAU = 2 * Math.PI, RPM_PER_MS = 3.6 / .6328 * 60, clamp = (x, a, b) => x < a ? a : x > b ? b : x, sst = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const S16 = new Float64Array(1026); for (let i = 0; i < 1026; i++) S16[i] = Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, i / 1024))), 1.6);      // piston pushing the gas out
export const P = { rpm: 0, thr: 1, v: 2, slipF: 3, slipR: 4, ay: 5, brk: 6, scrape: 7, wallL: 8, wallR: 9, view: 10, run: 11, rough: 12, side: 13, air: 14, sFL: 15, sFR: 16, sRL: 17, sRR: 18, wFL: 19, wFR: 20, wRL: 21, wRR: 22, vsF: 23, vsR: 24, lock: 25, bog: 26, N: 27 };
export const EV = { joint: 1, stone: 3, clack: 4, jolt: 5 };
// For the audio thread only one thing counts: that no block is ever late. The browser compiles this code while it runs, and a long function that meets something new (a branch never taken before, a field that
// suddenly holds a fraction) falls back to slow code for seconds. Therefore: many short functions, every field is there from the start, and numbers that are not whole begin as such (O)
const O = -0;
class Rng { constructor(s) { this.s = Int32Array.of((s * 2654435761) | 0 || 7); } u() { const s = this.s; let x = s[0]; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; s[0] = x; return (x >>> 0) * 2.3283064365386963e-10; } g() { let v; do { v = Math.sqrt(-2 * Math.log(this.u() + 1e-12)) * Math.cos(TAU * this.u()); } while (v > 2.2 || v < -2.2); return v; } }
// ---- filters: all work on whole blocks
const rbjLow = (f, q, sr) => { const w = TAU * f / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a = 1 + al; return Float64Array.of((1 - c) / 2 / a, (1 - c) / a, (1 - c) / 2 / a, -2 * c / a, (1 - al) / a); };
const rbjHigh = (f, q, sr) => { const w = TAU * f / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a = 1 + al; return Float64Array.of((1 + c) / 2 / a, -(1 + c) / a, (1 + c) / 2 / a, -2 * c / a, (1 - al) / a); };
const peak = (f, q, sr) => { const w = TAU * f / sr, g = 1 / (1 + Math.tan(w / q / 2)); return Float64Array.of(1 - g, 0, g - 1, -2 * g * Math.cos(w), 2 * g - 1); };
const band = (lo, hi, sr) => { const a = Math.tan(Math.PI * lo / sr), b = Math.tan(Math.PI * Math.min(hi, .47 * sr) / sr), B = b - a, W = a * b, n = 1 + B + W; return Float64Array.of(B / n, 0, -B / n, 2 * (W - 1) / n, (1 - B + W) / n); };
class Bq {
  constructor(c) { this.c = c; this.z = new Float64Array(2); }
  run(x, y, n, g) { const c = this.c, z = this.z, c0 = c[0], c1 = c[1], c2 = c[2], c3 = c[3], c4 = c[4]; let a = z[0], b = z[1]; for (let i = 0; i < n; i++) { const v = x[i], o = c0 * v + a; a = c1 * v - c3 * o + b; b = c2 * v - c4 * o; y[i] = o * g; } z[0] = a + 1e-25; z[1] = b; }
  add(x, y, n, g) { const c = this.c, z = this.z, c0 = c[0], c1 = c[1], c2 = c[2], c3 = c[3], c4 = c[4]; let a = z[0], b = z[1]; for (let i = 0; i < n; i++) { const v = x[i], o = c0 * v + a; a = c1 * v - c3 * o + b; b = c2 * v - c4 * o; y[i] += o * g; } z[0] = a + 1e-25; z[1] = b; }
}
class Modes {                                                                     // ringing metal, wood or rubber: a sum of decaying modes
  constructor(sr, F, T, G) { this.k = F.length; this.a1 = new Float64Array(this.k); this.a2 = new Float64Array(this.k); this.g = new Float64Array(this.k); this.y1 = new Float64Array(this.k); this.y2 = new Float64Array(this.k); this.x1 = O; this.e = O; F.forEach((f, i) => { const r = Math.exp(-6.91 / (T[i] * sr)); this.a1[i] = 2 * r * Math.cos(TAU * f / sr); this.a2[i] = -r * r; this.g[i] = f < .45 * sr ? G[i] * Math.sqrt((1 - r) * sr / 48000) : 0; }); this.d = new Float64Array(NB); this.sr = sr; }
  tune(Q) { const n = Q.length, sr = this.sr; if (this.a1.length < n) for (const k of ['a1', 'a2', 'g', 'y1', 'y2']) this[k] = new Float64Array(n); this.k = n; for (let i = 0; i < n; i++) { const [f, T, G] = Q[i], r = Math.exp(-6.91 / (T * sr)); this.a1[i] = 2 * r * Math.cos(TAU * f / sr); this.a2[i] = -r * r; this.g[i] = f < .45 * sr ? G * Math.sqrt((1 - r) * sr / 48000) : 0; } this.y1.fill(0); this.y2.fill(0); this.x1 = O; this.e = O; }
  still(x, n) { if (this.e > 1e-9) return false; for (let i = 0; i < n; i++) if (x[i] !== 0) return false; return true; }
  add(x, y, n, gain) { if (this.still(x, n)) return; const d = this.d; let p = this.x1; for (let i = 0; i < n; i++) { d[i] = x[i] - p; p = x[i]; } this.x1 = p; let e = 0; for (let m = 0; m < this.k; m++) e += this.mode(m, y, n, gain); this.e = e; if (e <= 1e-9) { this.y1.fill(0); this.y2.fill(0); } }
  mode(m, y, n, gain) { const d = this.d, a1 = this.a1[m], a2 = this.a2[m], g = this.g[m] * gain; let u = this.y1[m], w = this.y2[m]; for (let i = 0; i < n; i++) { const o = d[i] + a1 * u + a2 * w; w = u; u = o; y[i] += o * g; } this.y1[m] = u; this.y2[m] = w; return Math.abs(u) + Math.abs(w); }
}
class Svf {                                                                       // band filter whose centre may wander
  constructor() { this.z = new Float64Array(2); }
  add(x, y, n, f, bw, sr, g0, g1) { const z = this.z, g = Math.tan(Math.PI * Math.min(f, .45 * sr) / sr), k = bw / f, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, nn = k / Math.sqrt(Math.PI * bw / sr); let s1 = z[0], s2 = z[1], G = g0 * nn; const dG = (g1 - g0) * nn / n; for (let i = 0; i < n; i++) { const v3 = x[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; G += dG; y[i] += v1 * G; } z[0] = s1 + 1e-25; z[1] = s2; }
}
class Drift {                                                                     // slow random curve, about unit size, energy below fc
  constructor(r, fc, fr) { this.r = r; this.k = 1 - Math.exp(-TAU * fc * 1.5 / fr); this.z = new Float64Array(2); this.g = O; this.a = O; this.b = O; this.g = 1; let e = 0; const N = Math.max(2000, Math.ceil(fr / fc * 40)); for (let i = 0; i < N; i++) { this.next(); if (i > N / 8) e += this.b * this.b; } this.g = 1 / Math.sqrt(e / (N * 7 / 8)); this.next(); this.a = this.b; }
  next() { const z = this.z, k = this.k; z[0] += ((this.r.u() - .5) * 3.4641 - z[0]) * k; z[1] += (z[0] - z[1]) * k; this.a = this.b; this.b = z[1] * this.g; return this.b; }
}
// One tyre on concrete. Measured on an on-board recording of this track: a tyre that works hard does not whistle, it sings in noisy bands near 1.7, 2.65 and 3.6 kHz, each some 250 Hz wide and up to
// 13 dB over the rest, fluttering at 5 to 8 and 20 to 30 Hz; the pitch slides down when the grip comes back. Below that: rough rubbing. Beyond the limit: stick and slip, a howl with a real pitch.
class Tyre {
  constructor(c, mul, base, D) {
    this.c = c; this.mul = mul; this.base = base; this.rub = [[600, 450, -5, 10], [1100, 500, -7, 12], [2150, 900, -8, 16], [3500, 1300, -13, 19], [5200, 1100, -22, 21]].map(([f, bw, g, gr]) => ({ f: f * mul, bw, g: Math.pow(10, g / 20), s: new Svf(), d: D(.8), a: D(gr), l: O }));
    this.sing = [[1690, 1], [2650, .50], [3620, .22]].map(([f, g], i) => ({ f: f * mul, g, s: new Svf(), d: D(1.2 + .35 * i), q: D(9 + 2 * i), a: D(6 + i), l: O })); this.dp = D(.9); this.dq = D(7); this.da = D(5.5); this.dd = D(2.3); this.db = D(4); this.gr = D(19); this.bp = c.r.u(); this.jp = c.r.u();
    this.h = Float64Array.of(c.r.u(), 1, 1); this.hh = [new Svf(), new Svf(), new Svf()]; this.hl = new Float64Array(3); this.sk = new Svf(); this.kl = O; this.gh = new Bq(rbjHigh(55, .707, c.sr)); this.gl = new Bq(rbjLow(300, .707, c.sr)); this.lg = O; this.o = new Float64Array(NB); this.A = new Float64Array(NB); this.B = new Float64Array(NB); this.I = new Float64Array(NB); this.live = false;
  }
  // s = slip over best slip, w = load over the load at rest, vs = sliding speed in m/s, u = speed / 13 m/s, lock 0..1, conc = share of concrete under it. false: nothing to hear
  run(n, s, w, vs, u, lock, conc) {
    const lw = Math.min(1.25, Math.pow(Math.max(0, w) / 1.6, .8)) * conc, sp = Math.pow(clamp(u, 0, 1.4), .7), quiet = lw * sp < .01 || (s < .26 && lock < .05); if (quiet && !this.live) return false; this.o.fill(0); this.c.white(this.A, n); this.c.white(this.B, n);
    const past = sst((s - 1) / .4), lk = lock * sst(u * 13 / 1.5); let any = this.rubbing(n, s, lw, sp, past); any = this.singing(any, n, s, lw, sp, past, lk); any = this.sliding(any, n, s, lw, sp, vs, u, past, lk); this.live = any > 2e-6; return true;
  }
  rubbing(n, s, lw, sp, past) { const sr = this.c.sr, sc = Math.pow(clamp((s - .25) / .50, 0, 1.5), 1.7) * lw * sp * .0135; let any = 0; for (let i = 0; i < 5; i++) { const b = this.rub[i], l = sc * b.g * Math.exp(.40 * b.a.b - .08); if (l > 1e-6 || b.l > 1e-6) b.s.add(this.A, this.o, n, b.f * (1 + .05 * b.d.b) * (1 - .10 * past), b.bw * (1 + .4 * past), sr, b.l, l); b.l = l; any += l; } return any; }
  // singing: noise that narrows towards the limit. Slow swell, faster flutter, each band at its own pace
  singing(any, n, s, lw, sp, past, lk) {
    const sr = this.c.sr, hard = sst((s - .55) / .45); this.bp += (25 + 4 * this.dd.b) * n / sr; const fl = clamp(1 + .34 * this.da.b + (.16 + .34 * hard) * Math.sin(TAU * this.bp) * (.6 + .5 * this.db.b), .06, 2.3), on = (.35 * sst((s - .55) / .40) + .65 * sst((s - .85) / .35)) * (1 - .5 * past) * (1 - .85 * lk) * lw * Math.min(1.15, sp) * .038 * fl, pit = (.89 + .14 * clamp((s - .5) / .55, 0, 1.3)) * (1 + .045 * this.dp.b + .014 * this.dq.b), bw = 250 - 150 * sst((s - .66) / .3) + 170 * past;
    for (let i = 0; i < 3; i++) { const b = this.sing[i], l = on * b.g * clamp(1 + .5 * b.a.b, .08, 2.2) * (i > 0 ? .35 + .65 * hard : 1); if (l > 1e-6 || b.l > 1e-6) b.s.add(i === 1 ? this.A : this.B, this.o, n, b.f * pit * (1 + .022 * b.d.b + .007 * b.q.b), bw * (1 + .25 * i), sr, b.l, l); b.l = l; any += l; } return any;
  }
  // stick and slip: every catch of the rubber is one push. Free sliding howls, a locked wheel screeches lower and harder and hops
  sliding(any, n, s, lw, sp, vs, u, past, lk) {
    const sr = this.c.sr, hs = Math.max(sst((s - .96) / .34) * sst((vs - .5) / 1.6), lk) * lw * Math.pow(Math.min(1.2, sp), .8), jr = 27 + 5 * this.dd.b - 12 * lk; this.jp += jr * n / sr; const ju = clamp(1 + (.42 + .20 * lk) * Math.sin(TAU * this.jp) + .40 * this.db.b, .03, 2.1) * (this.da.b > 1.25 && lk < .5 ? .25 : 1), H = hs * ju;
    if (H > 1e-4 || this.hl[0] > 1e-6) { this.howl(n, H, lk, vs); any += H; }
    const kl = lk * lw * Math.sqrt(Math.min(1.3, u)) * .030 * ju + past * .010 * lw * sp; if (kl > 1e-6 || this.kl > 1e-6) this.sk.add(this.A, this.o, n, 2700, 2300, sr, this.kl, kl); this.kl = kl; any += kl;
    const lg = Math.max(past, .8 * lk) * lw * sp * .10 * Math.exp(.45 * this.gr.b); if (lg > 1e-5 || this.lg > 1e-5) this.deep(n, lg); this.lg = lg; return any + lg;
  }
  howl(n, H, lk, vs) {
    const { c, I, B, h } = this, sr = c.sr, r = c.r, f0 = this.base * (1 - .36 * lk) * (.92 + .13 * clamp(vs / 6, 0, 1)) * (1 + .055 * this.dp.b + .018 * this.dq.b); I.fill(0); let q = h[0], hj = h[1], ha = h[2];
    for (let i = 0; i < n; i++) { q += f0 * hj / sr; if (q >= 1) { q -= 1; const x = i - q / (f0 * hj / sr), k = Math.floor(x), v = x - k; if (k >= 0) I[k] += ha * (1 - v); if (k + 1 < n && k + 1 >= 0) I[k + 1] += ha * v; hj = 1 + (.022 + .02 * lk) * r.g(); ha = Math.max(.1, 1 + .30 * r.g()); } } h[0] = q; h[1] = hj; h[2] = ha;
    const N = (.30 + .10 * lk) * Math.sqrt(48000 / sr) / c.nq; for (let i = 0; i < n; i++) I[i] = I[i] * 6.5 * sr / 48000 + B[i] * N; this.pitch(0, n, f0 * 2, 130, .030 * H * (1 - .25 * lk)); this.pitch(1, n, f0 * 3, 200, .0145 * H); this.pitch(2, n, f0 * 4 + 500 * lk, 330 + 300 * lk, (.0085 + .014 * lk) * H);
  }
  pitch(i, n, f, bw, g) { const l = this.hl; if (g > 1e-6 || l[i] > 1e-6) this.hh[i].add(this.I, this.o, n, f, bw, this.c.sr, l[i], g); l[i] = g; }
  deep(n, lg) { const { A, B, o } = this, l = this.lg; this.gh.run(B, A, n, 1); this.gl.run(A, A, n, 1); for (let i = 0; i < n; i++) o[i] += A[i] * (l + (lg - l) * i / n); }
}
const TICK = [.02, 1.05, 1.64, .50, 1.0], TICKA = [0, .55, .8, .3, .35];                // valves, tappets, timing gears: where in the cycle and how loud
const NV = 10, NB = 128, GK = [190, 185], CG = .42, C28 = .017, TLIM = .0014, BG = .62, GT = 1.22, GN = .34, GW = .20;      // BG: more growl while the engine hesitates (air is there, fuel not yet). GT, GN: the growl is the chain's tone (order 14), GN its noise, GW how far the tone wanders, in orders (recording: 13.9 to 14.6 within half a second)
// numbers of one block that several parts of the engine need: crank angle at its start, turns per sample, turns per second and revs at its end, slower burning at low revs, hesitating, pulling hard at low revs (now, before),
// revs that the wheels ask for, over-run, share that is left with the foot up, load of the idle, roughness, idling 0..1, camera outside 0..1
const qA = 0, qD = 1, qF = 2, qR = 3, qQ = 4, qB = 5, qL = 6, qM = 7, qW = 8, qO = 9, qK = 10, qI = 11, qG = 12, qN = 13, qV = 14, NQ = 15, NE = 96;
export class KartCore {
  constructor(sr, seed = 3, phone = false) {
    this.lv = phone ? [1, 1, 1, 1, 1] : [.56, .63, .46, .62, .48];                       // squeal in the helmet, squeal outside, rolling, wind middle, wind high. Against the recording; small speakers keep more of it (their own balance is in sound.js)
    this.sr = sr; const r = this.r = new Rng(seed), fr = this.fr = sr / NB, D = (fc) => { const d = new Drift(r, fc, fr); this.dr.push(d); return d; }; this.dr = []; this.re = new Rng(seed + 77); this.nq = Math.sqrt(sr / 48000) * 1.7320508; this.w = Int32Array.of(0x1234567 ^ (seed * 7919)); this.steady = false; this.wo = null;
    this.cur = new Float64Array(P.N); this.tgt = new Float64Array(P.N); this.p0 = new Float64Array(P.N); this.p1 = new Float64Array(P.N); this.left = O; this.age = O; this.cur[P.rpm] = this.tgt[P.rpm] = 1450; this.f = 1450 / 60; this.Lo = O; this.ph = r.u() * 2; this.K = Math.ceil(this.ph / 2);
    const B = () => new Float64Array(NB); for (const k of ['F1', 'PH', 'LO', 'flow', 'jet', 'gi', 'p', 'low', 'js', 'n1', 'n2', 'n3', 'n4', 'ex', 'it', 'hit', 'mech', 'ch', 'cho', 'sh', 't1', 't2', 'tR', 'tM', 'tL', 'tRr', 'zero', 'n5', 'n6', 'aL', 'gk']) this[k] = B();
    // engine
    this.q = new Float64Array(NQ); this.G = new Float64Array(8); this.vo = []; for (let i = 0; i < NV; i++) this.vo.push(new Float64Array(12)); this.iv = [new Float64Array(3), new Float64Array(3)]; this.ne = 0; this.et = new Float64Array(NE); this.ek = new Uint8Array(NE); this.ea = new Float64Array(NE); this.er = new Float64Array(NE); this.ed = new Float64Array(NE); this.ef = new Float64Array(NE); this.ej = new Float64Array(NE); this.g0 = O; this.wk = false; this.dk = O; this.lug = O; this.cs = O; this.gp = O;
    this.pipe = new Float64Array(2048); this.pi = 0; this.lp = O; this.yp = O; this.pa = 1 - Math.exp(-TAU * 2600 / sr); this.jd = new Float64Array(1024); this.fd = new Float64Array(1024); this.ji = 0; this.k1 = 1 - Math.exp(-1 / (.0011 * sr)); this.k8 = 1 - Math.exp(-1 / (.008 * sr)); this.j1s = O; this.j8s = O;
    const q = (c) => new Bq(c); this.lA = q(rbjLow(470, 1.05, sr)); this.lB = q(rbjLow(640, .85, sr)); this.tb = q(band(520, .45 * sr, sr)); const tr = [[1080, 3, 1], [1720, 4, .8], [2650, 4.5, .7], [3900, 4, .55]]; this.tr = tr.map(([f, Q]) => q(peak(f, Q, sr))); this.trg = Float64Array.from(tr, (x) => x[2] * .20);
    this.jb = q(band(650, 5200, sr)); this.jr1 = q(peak(1250, 4, sr)); this.jr2 = q(peak(2300, 5, sr)); this.gr1 = q(band(48, 190, sr)); this.gr2h = q(rbjHigh(190, .707, sr)); this.gr2l = q(rbjLow(560, .707, sr));
    const ir = [[132, 2.2, 1.3], [365, 3.5, 1.5], [760, 4, .8]]; this.ir = ir.map(([f, Q]) => q(peak(f, Q, sr))); this.irg = Float64Array.from(ir, (x) => x[2]); this.irl = [q(peak(124, 1.5, sr)), q(peak(258, 1.9, sr)), q(band(200, 640, sr))]; this.lfd = O; this.lfi = O; this.exd = O; this.ib = q(band(30, 1500, sr)); this.ihs = q(band(700, 4200, sr)); this.xl = q(rbjLow(900, .707, sr)); this.il = q(rbjLow(900, .707, sr));
    this.mm = new Modes(sr, [640, 1180, 1890, 2740, 3650, 4980, 6900], [.020, .014, .011, .008, .007, .005, .004], [.5, .9, 1, .9, .7, .5, .3]); this.cm = new Modes(sr, [610, 930, 1330, 2050, 3300, 5200], [.012, .016, .012, .010, .006, .004], [.6, 1.2, .8, .40, .35, .25]); this.cr = new Float64Array(2048); this.ci = 0; this.J = Math.ceil(this.ph * 14); this.bz = q(band(900, 3800, sr)); this.clk = q(band(260, 900, sr));
    this.d = { fl1: D(2.5), fl2: D(11), sl1: D(.7), sl2: D(3), pipe: D(1), w0: D(1.6), w1: D(1.6), w2: D(1.6), ch: D(18), chA: D(3), h1: D(4), h2: D(5), h3: D(3), bz: D(9), idle: D(.5), jud: D(16), gr: D(1.8), gp: D(7), gw: D(1.6) }; this.dph = O; this.gs = new Svf(); this.gs3 = new Svf(); this.gl = O; this.gs2 = new Svf(); this.gl2 = O; this.dw = -1.5; this.ww = { ex: .5, jet: .5, it: .5, me: .5, ch: .5, sh: .5, og: .50 };
    // tyres
    this.ty = [[.98, 880], [1.01, 915], [.87, 690], [.89, 715]].map(([m, b]) => new Tyre(this, m, b, D)); this.soil = q(band(38, 230, sr)); this.gras = q(band(1700, 6200, sr)); this.so = O; this.sod = D(11); this.pan = new Float64Array(8); this.r1 = q(band(45, 210, sr)); this.r2 = q(band(210, 900, sr)); this.r3 = q(band(900, 3200, sr)); this.rd1 = D(6); this.rd2 = D(.8); this.lr = O; this.tl4 = [0, 1, 2, 3].map(() => q(rbjLow(3500, .62, sr))); this.lpv = -1.5;
    this.jm = new Modes(sr, [58, 92, 148, 235, 325, 540, 910, 1460], [.085, .060, .045, .030, .045, .032, .022, .014], [1.5, 1.5, 1.2, .82, .10, .10, .07, .055]); this.jin = new Float64Array(NB); this.jl = q(rbjLow(420, .707, sr)); this.rm = new Modes(sr, [690, 1120, 1830, 2650, 3900], [.030, .024, .017, .012, .008], [.6, 1, .9, .6, .35]); this.rin = new Float64Array(NB); this.sm = new Modes(sr, [980, 2150, 3400, 5100], [.012, .009, .006, .004], [.7, 1, .8, .4]); this.sin_ = new Float64Array(NB);
    this.ts = O; this.tgn = .999999999; this.np = 0; this.pt = new Uint8Array(64); this.pq = new Float64Array(64); this.pg = new Float64Array(64);
    this.s1 = new Svf(); this.s2 = new Svf(); this.s3 = new Svf(); this.s4 = new Svf(); this.sd = D(22); this.sf = D(3); this.sl = new Float64Array(4); this.bh = q(band(700, 2600, sr)); this.bs = new Svf(); this.bd = D(2); this.ba = O; this.bl = O; this.bsl = O; this.tgn = 1;
    // air
    this.wn = [0, 1].map(() => ({ lo: q(band(30, 170, sr)), mi: q(band(170, 850, sr)), hi: q(band(1200, 5600, sr)), g: D(7), rush: q(band(260, 1100, sr)), rush2: q(band(1100, 3800, sr)), tr1: q(band(210, 1300, sr)), tr2: q(band(900, 3200, sr)), ta: D(.17), tb: D(1.3), l: new Float64Array(5) })); this.wg1 = D(1.1); this.wg2 = D(4.5); this.fl = [D(12), D(12)];
  }
  // new target values; dt = time until the next set is expected
  set(a, dt) { this.age = O; const t = this.tgt; for (let i = 0; i < P.N; i++) t[i] = Number.isFinite(a[i]) ? a[i] : t[i]; this.left = clamp(dt || .017, .004, .05) * this.sr; }
  jump(a) { this.age = O; for (let i = 0; i < P.N; i++) this.cur[i] = this.tgt[i] = a[i]; this.left = O; this.f = a[0] / 60; this.Lo = a[1]; }
  event(type, delay, amp) { if (this.np < 64 && amp > 0) this.pend(type, Math.max(0, delay * this.sr), amp); }
  pend(t, at, a) { const i = this.np++; this.pt[i] = t; this.pq[i] = at; this.pg[i] = a; }
  white(y, n) { const s = this.w; let x = s[0]; const g = 4.656612873077393e-10 * this.nq; for (let i = 0; i < n; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; y[i] = x * g; } s[0] = x; }
  // engine: o0..o2 = body of exhaust and intake for the three scatter filters, o3 = everything above 900 Hz and the mechanical parts
  engine(o0, o1, o2, o3, n) {
    this.weights(); this.crank(n); this.load(n); while (2 * this.K <= this.ph + .05) this.cycle(); this.due(n); const { vo, iv } = this; for (let k = 0; k < NV; k++) if (vo[k][0] > 0) this.burn(vo[k], n); for (let k = 0; k < 2; k++) if (iv[k][0] > 0) this.gulp(iv[k], n);
    this.header(n); this.gas(n); this.intake(n); this.chain(n); this.shoes(n); this.whine(n); this.growl(n); this.mech.fill(0); this.mm.add(this.hit, this.mech, n, .55 * .42 * (this.wo || this.ww).me); this.shake(n); this.body(n); this.out(o0, o1, o2, o3, n);
  }
  weights() { const w = this.ww, view = this.q[qV] = this.p1[P.view], mixv = (a, b) => a + (b - a) * view; w.ex = mixv(.66, 1); w.jet = mixv(.5, 1); w.it = mixv(1.55, .90); w.me = mixv(3.5, 1); w.ch = mixv(1.45, 1.2); w.sh = mixv(2.4, .9); }
  // speed of the crank and load, per sample; idle hunts a little
  crank(n) {
    const { p0, p1, sr, F1, PH, LO, d, q, steady } = this, r0 = p0[P.rpm], dr = p1[P.rpm] - r0, t0 = p0[P.thr], dt = p1[P.thr] - t0, idle = 1 - sst((p1[P.rpm] - 1500) / 700), hunt = idle * .022, fl0 = 1 + .0011 * d.fl1.a + .0007 * d.fl2.a + (hunt + .011 * this.cs) * d.idle.a, fl1 = 1 + .0011 * d.fl1.b + .0007 * d.fl2.b + (hunt + .011 * this.cs) * d.idle.b, dfl = fl1 - fl0, kf = steady ? 1 : 1 - Math.exp(-1 / (.005 * sr)), kl = 1 - Math.exp(-1 / (.022 * sr)); let f = this.f, Lo = this.Lo, ph = this.ph; const phA = ph;
    if (steady) for (let i = 0; i < n; i++) { const u = (i + 1) / n; f += ((r0 + dr * u) / 60 - f) * kf; Lo += (t0 + dt * u - Lo) * kl; ph += f / sr; F1[i] = f; PH[i] = ph; LO[i] = Lo; } else for (let i = 0; i < n; i++) { const u = (i + 1) / n; f += ((r0 + dr * u) / 60 - f) * kf; Lo += (t0 + dt * u - Lo) * kl; const x = f * (fl0 + dfl * u); ph += x / sr; F1[i] = x; PH[i] = ph; LO[i] = Lo; }
    this.f = f; this.Lo = Lo; this.ph = ph; q[qN] = idle; q[qA] = phA; q[qD] = (ph - phA) / n; const fk = F1[n - 1], rk = fk * 60; q[qF] = fk; q[qR] = rk; q[qQ] = Math.max(1, 3000 / Math.max(rk, 700));
  }
  load(n) {
    const { p0, p1, sr, q, Lo } = this, idle = q[qN], rk = q[qR]; this.dk += (((p1[P.rpm] - p0[P.rpm]) * sr / n) - this.dk) * (1 - Math.exp(-n / (.07 * sr))); const fall = clamp(-this.dk / 1700, 0, 1), lug = this.steady ? 0 : Lo * (1 - idle) * Math.min(1, sst((3500 - rk) / 1400) + .6 * fall * sst((4100 - rk) / 1500)); q[qB] = clamp(p1[P.bog], 0, 1); q[qM] = this.lug; q[qL] = lug; this.lug = lug;
    q[qW] = Math.max(0, p1[P.v]) * RPM_PER_MS; q[qO] = (1 - Lo) * sst((rk - 1900) / 1700); q[qK] = .30 + .70 * sst((rk - 1500) / 2300); q[qI] = .36 * idle * (1 - Lo); q[qG] = .14 + .16 * idle + .14 * sst((2650 - rk) / 700) * Lo - .04 * lug;
  }
  // plan the events of a cycle that starts in this block
  post(t, k, a, tr, td, ad, jl) { const i = this.ne; if (i >= NE) return; this.ne = i + 1; this.et[i] = t; this.ek[i] = k; this.ea[i] = a; this.er[i] = tr; this.ed[i] = td; this.ef[i] = ad; this.ej[i] = jl; }
  cycle() {
    const { q, r, d, G, Lo } = this, idle = q[qN], rk = q[qR], qr = q[qQ], lug = q[qL], over = q[qO], offk = q[qK], b = 2 * this.K, L = Math.min(1, Lo + q[qI]); for (let i = 0; i < 8; i++) G[i] = r.g(); const g0 = G[0] - .35 * this.g0; this.g0 = g0; const weak = lug > .25 && !this.wk && r.u() < .20 * lug * sst((2700 - rk) / 550) ? .34 + .30 * r.u() : 1, slow = (1 + .07 * d.sl1.b + .05 * d.sl2.b) * weak * (this.wk ? 1.13 : 1); this.wk = weak < 1;
    const on = Math.pow(L, 1.15) * (1 + q[qG] * g0) * slow, ab = Math.max(0, Math.hypot(on, .86 * Math.pow(1 - L, 1.2) * (1 + .12 * G[5]) * offk)), jit = (.0088 * L + .0066 * (1 - L)) * 2 * G[1] * (1 + 1.2 * idle + .3 * lug);
    const tr = (.30 * L + .33 * (1 - L)) * 1e-3 * Math.exp(.18 * G[2]) * Math.pow(qr, .8) * (1 + .45 * lug), td = (1.75 * L + 2.1 * (1 - L)) * 1e-3 * Math.exp(.14 * G[3]) * Math.pow(qr, .45) * (1 + .40 * lug), ad = (.30 * L + .20 * (1 - L)) * (1 + .15 * G[4]) * offk;
    const late = (r.u() < .40 ? .08 + .34 * r.u() : .02) * Math.pow(1 - Lo, 1.5) * (.25 + 1.1 * over) * (r.u() < .035 * over ? 2.1 : 1);                  // over-run: now and then a soft late burn in the pipe
    this.post(b + .36 + jit, 0, ab, tr, td, ad, (1 + .16 * G[6]) * (.22 + .78 * L)); this.post(b + .47 + .03 * G[4], 0, late, tr * 1.3, td * 1.2, 0, .5); this.post(b + 1.36 + jit * .8 + .008 * G[7], 0, .27 * ab * (1 + .12 * G[2]), tr * 1.1, td, 0, .4 * L); this.post(b + 1.30 + .010 * G[7], 1, (.24 + .76 * L) * (1 + (.13 + .03 * lug) * G[7]) * (.55 + .45 * offk), 0, 0, 0, 0);
    for (let i = 0; i < 5; i++) { const t = b + TICK[i] + .018 + .006 * r.g(); this.post(t, 2, (i > 0 ? TICKA[i] : .9 * (.65 + .35 * L)) * Math.exp(.35 * r.g()) * (.35 + .65 * offk) * (1 + .35 * lug), 0, 0, 0, 0); } this.K++;
  }
  due(n) {
    this.flow.fill(0); this.jet.fill(0); this.gi.fill(0); this.hit.fill(0); this.gk.fill(0); const { et, ph, q } = this, phA = q[qA], dp = q[qD]; for (let e = 0; e < this.ne; e++) { const T = et[e]; if (T > ph) continue; const x = (T - phA) / dp - 1; this.start(e, x, clamp(Math.ceil(x), 0, n - 1), n); this.drop(e); e--; }
  }
  drop(e) { const l = --this.ne; this.et[e] = this.et[l]; this.ek[e] = this.ek[l]; this.ea[e] = this.ea[l]; this.er[e] = this.er[l]; this.ed[e] = this.ed[l]; this.ef[e] = this.ef[l]; this.ej[e] = this.ej[l]; }
  start(e, x, i0, n) {
    const k = this.ek[e], a = this.ea[e]; if (k === 0) this.fire(this.et[e], Math.max(0, i0 - x) / this.sr, i0, a, this.er[e], this.ed[e], this.ef[e], this.ej[e]);
    else if (k === 1) { const v = this.iv[0][0] > 0 ? this.iv[1] : this.iv[0], lug = this.q[qL]; v[0] = 1; v[1] = this.et[e]; v[2] = a; if (lug > .002) this.gk[i0] += lug * a * (1 + .12 * this.r.g()); }
    else { const j = clamp(Math.floor(x), 0, n - 2), u = clamp(x - j, 0, 1), h = this.hit; h[j] += a * (1 - u); h[j + 1] += a * u; }
  }
  fire(T, t, i0, a, tr, td, ad, jl) {
    const { vo, sr } = this; let v = vo[0]; for (let k = 0; k < NV; k++) if (!(vo[k][0] > 0)) { v = vo[k]; break; } const r1 = 1 / td, r2 = r1 + 1 / tr, r3 = r1 + 2 / tr;
    v[0] = 1; v[1] = T; v[2] = a / (.38 + .02 * (td / tr - 5)); v[3] = Math.exp(-t * r1); v[4] = Math.exp(-t * r2); v[5] = Math.exp(-t * r3); v[6] = Math.exp(-r1 / sr); v[7] = Math.exp(-r2 / sr); v[8] = Math.exp(-r3 / sr); v[9] = ad; v[10] = jl; v[11] = i0;
  }
  burn(v, n) {
    const { PH, flow, jet } = this, p = v[1], A = v[2], m1 = v[6], m2 = v[7], m3 = v[8], ad = v[9], jl = v[10]; let e1 = v[3], e2 = v[4], e3 = v[5];
    for (let i = v[11] | 0; i < n; i++) { const b = A * (e1 - 2 * e2 + e3); e1 *= m1; e2 *= m2; e3 *= m3; let dd = 0; if (ad > 0) { const u = (PH[i] - p - .10) / .56; if (u > 0 && u < 1) { const q = u * 1024, k = q | 0; dd = ad * (S16[k] + (S16[k + 1] - S16[k]) * (q - k)); } } flow[i] += b + dd; const a = b < 0 ? -b : b; jet[i] += jl * (a * Math.sqrt(Math.sqrt(a)) + .25 * dd * Math.sqrt(Math.sqrt(dd))); }
    v[11] = 0; v[3] = e1; v[4] = e2; v[5] = e3; if (e1 < 1e-5 && (ad <= 0 || PH[n - 1] - p > .67)) v[0] = 0;
  }
  gulp(v, n) { const { PH, gi } = this, p = v[1], A = v[2]; for (let i = 0; i < n; i++) { const u = (PH[i] - p) / .52; if (u > 0 && u < 1) { const q = u * 1024, k = q | 0; gi[i] += A * (S16[k] + (S16[k + 1] - S16[k]) * (q - k)); } } if (PH[n - 1] - p > .53) v[0] = 0; }
  // header pipe: the wave runs to the muffler and back, the valve end reflects well only while the valve is shut
  header(n) {
    const { sr, PH, LO, flow, pipe, p, low, ex, t1, pa, tr, trg } = this, dr0 = .03e-3 * this.d.pipe.b; let pi = this.pi, lp = this.lp, yp = this.yp;
    for (let i = 0; i < n; i++) { const c = PH[i] - 2 * Math.floor(PH[i] / 2), op = sst((c - .37) / .10 + .5) * sst((1.02 - c) / .15 + .5), D = (1.42e-3 + .42e-3 * (1 - LO[i]) + dr0) * sr, x = pi - D + 4096, k = Math.floor(x), u = x - k, v = pipe[k & 2047] * (1 - u) + pipe[(k + 1) & 2047] * u; lp += pa * (v - lp); const o = flow[i] - .70 * (.93 - .55 * op) * lp; pipe[pi] = o; pi = (pi + 1) & 2047; p[i] = (o - yp) * sr / 900; yp = o; } this.pi = pi; this.lp = lp + 1e-25; this.yp = yp;
    this.lA.run(p, low, n, 1); this.lB.run(low, low, n, 1); this.tb.run(p, t1, n, 1); for (let i = 0; i < n; i++) ex[i] = low[i] + .05 * t1[i]; for (let k = 0; k < 4; k++) tr[k].add(t1, ex, n, trg[k]);
  }
  // gas noise: the hiss of one firing hangs in the air into the next
  gas(n) {
    const { sr, q, n1, n4, t1, t2, jet, flow, LO, js, ex, jd, fd, k1, k8 } = this, view = q[qV], offk = q[qK], jA = .30 + .12 * view, jB = .85 - .10 * view, d1 = Math.round(.0012 * sr), d2 = Math.round(.0006 * sr), jw = .5 * (this.wo || this.ww).jet; let ji = this.ji, j1 = this.j1s, j8 = this.j8s;
    this.white(n1, n); this.white(n4, n); this.jb.run(n1, t1, n, .50); this.jr1.add(n1, t1, n, 1); this.jr2.add(n1, t1, n, .9); this.gr1.run(n4, t2, n, 1); this.gr2h.run(n4, n4, n, 1); this.gr2l.add(n4, t2, n, .38);
    for (let i = 0; i < n; i++) { jd[ji] = jet[i]; fd[ji] = flow[i]; const a = jd[(ji - d1) & 1023], b = fd[(ji - d2) & 1023]; ji = (ji + 1) & 1023; j1 += k1 * (a - j1); const s = 1.25 * j1; j8 += k8 * (s - j8); js[i] = (jA * s + jB * j8 + (.10 * LO[i] + .02) * offk) * t1[i] * jw; ex[i] += (.16 + .84 * LO[i]) * (.30 + .9 * (b > 0 ? b : 0)) * t2[i]; } this.ji = ji; this.j1s = j1; this.j8s = j8;
  }
  // intake: gulp a turn later; hiss past the nearly shut throttle. Wide open and slow: a deep, rough gulp for every stroke
  intake(n) {
    const { sr, q, gi, t1, t2, it, LO, n2, ir, irg } = this, offk = q[qK], strain = q[qL] > .002 || q[qM] > .002; let gp = this.gp; for (let i = 0; i < n; i++) { t1[i] = -(gi[i] - gp) * sr / 420; gp = gi[i]; } this.gp = gp; for (let i = 0; i < n; i++) t2[i] = t1[i] * .8; for (let k = 0; k < 3; k++) ir[k].add(t1, t2, n, irg[k]); if (strain) this.strainA(n);
    this.ib.run(t2, it, n, 1); this.white(n2, n); this.ihs.run(n2, t2, n, .33); for (let i = 0; i < n; i++) it[i] += (gi[i] * .55 * (.2 + .8 * LO[i]) + .055 * (1 - LO[i]) * offk) * t2[i]; if (strain) this.strainB(n);
  }
  strainA(n) { const { sr, q, t2, gk, zero: z } = this, a0 = q[qM], da = (q[qL] - a0) / n; z.fill(0); this.irl[0].run(gk, z, n, GK[0]); this.irl[1].add(gk, z, n, GK[1]); let a = this.lfi; const k = 1 - Math.exp(-TAU * 95 / sr); for (let i = 0; i < n; i++) { a += k * (t2[i] - a); const x = a0 + da * i; t2[i] -= .85 * x * x * a; } this.lfi = a; for (let i = 0; i < n; i++) t2[i] += z[i]; }
  strainB(n) { const { q, t2, n2, it, gi } = this, a0 = q[qM], da = (q[qL] - a0) / n; this.irl[2].run(n2, t2, n, .95); for (let i = 0; i < n; i++) it[i] = it[i] * (1 + .45 * (a0 + da * i)) + (a0 + da * i) * gi[i] * t2[i]; }
  strainC(n) { const { sr, q, ex, js } = this, a0 = q[qM], da = (q[qL] - a0) / n, k = 1 - Math.exp(-TAU * 430 / sr); let a = this.exd; for (let i = 0; i < n; i++) { const x = a0 + da * i; a += k * (ex[i] - a); ex[i] += (a - ex[i]) * .72 * x; js[i] *= 1 - .55 * x; } this.exd = a; }
  strainD(n) { const { sr, q, t1 } = this, a0 = q[qM], da = (q[qL] - a0) / n, k = 1 - Math.exp(-TAU * 72 / sr); let a = this.lfd; for (let i = 0; i < n; i++) { a += k * (t1[i] - a); const x = a0 + da * i; t1[i] -= .62 * x * x * a; } this.lfd = a; }
  // chain: 14 teeth, a clatter around order 14, looser when nothing pulls on it; clutch shoes rub while they slip
  chain(n) {
    const { sr, q, d, cr, ch, cho, PH, LO, Lo, ph } = this, lug = q[qL], slack = 1 + 1.5 * (1 - Lo) + .5 * lug, moving = sst(q[qW] / 900); while (this.J / 14 <= ph) this.tooth(slack, moving); const chg = Math.exp(.45 * d.chA.b) * (1 - .30 * (1 - Lo)); let ci = this.ci;
    for (let i = 0; i < n; i++) { const c = PH[i] - .02 - 2 * Math.floor((PH[i] - .02) / 2), L = LO[i]; ch[i] = cr[ci] * (.55 + .45 * L * Math.exp(-c / .45) + .35 * (1 - L) + 1.3 * lug * Math.exp(-c / .16)) * chg; cr[ci] = 0; ci = (ci + 1) & 2047; } this.ci = ci; cho.fill(0); this.cm.add(ch, cho, n, .17 * 1.5 * (this.wo || this.ww).ch);
  }
  tooth(slack, moving) { const { q, r, d, cr, ci } = this, dly = .003 * this.sr, J = this.J++, x = (J / 14 + slack * (.0060 * r.g() + .0125 * (d.ch.a + (d.ch.b - d.ch.a) * r.u())) - q[qA]) / q[qD] + dly, k = clamp(Math.floor(x), 0, 1900), u = clamp(x - k, 0, 1), A = Math.exp(.32 * r.g()) * (1 + .25 * Math.sin(TAU * J / 98 + 1)) * moving; cr[(ci + k) & 2047] += A * (1 - u); cr[(ci + k + 1) & 2047] += A * u; }
  shoes(n) {
    const { p1, q, d, n3, t1, cho, PH, Lo } = this, rk = q[qR], lug = q[qL], slip = sst((rk - q[qW] - 120) / 500) * sst((rk - 1650) / 350) * (.35 + .65 * Lo) * sst(p1[P.v] / .4), a = this.cs; this.white(n3, n); if (!(slip > .001 || a > .001)) return;
    this.clk.run(n3, t1, n, 1); const j = Math.max(0, 1 + .8 * d.jud.b); for (let i = 0; i < n; i++) cho[i] += t1[i] * (a + (slip - a) * i / n) * j * .16 * (1 + .9 * lug) * (1 + (.5 + .35 * lug) * Math.sin(Math.PI * PH[i] + .6)); this.cs = slip;
  }
  // pulling hard at low revs the chain growls on its teeth: a line at 14 per turn of the drum with a rough skirt of one turn to each side. Taken from the recording: 15 dB stronger below 3300 rpm than above 4000,
  // swelling once per turn and once per cycle. It hangs on the wheels, so it drops below the engine note when the clutch slips
  // its second step, 28 per turn, is a soft hump that is always there under load
  whine(n) { const { p1, q, d, Lo } = this, fk = q[qF], rk = q[qR], view = q[qV], f2 = 28 * fk * Math.min(1, q[qW] / Math.max(600, p1[P.rpm])), g2 = (.25 + .75 * Lo) * sst((f2 - 500) / 700) * C28 * (1 + .9 * sst((3900 - rk) / 900) * Lo) * (1.12 - .12 * view) * Math.exp(.25 * d.gr.a); if (g2 > 1e-5 || this.gl2 > 1e-5) this.gs2.add(this.n3, this.cho, n, Math.max(200, f2 * 1.015), 3.4 * Math.max(8, fk), this.sr, this.gl2, g2); this.gl2 = g2; }
  growl(n) {
    const { p1, q, d, Lo } = this, fk = q[qF], rk = q[qR], rho = Math.min(1, q[qW] / Math.max(600, p1[P.rpm])), fc = 14 * fk * rho, g = Math.pow(Lo, 1.4) * sst((3950 - rk) / 900) * (1 + .38 * sst((3200 - rk) / 400)) * sst((fc - 60) / 420) * CG * (1 + BG * q[qB]) * (1.12 - .12 * q[qV]) * Math.exp(.26 * d.gr.b); if (g > 1e-5 || this.gl > 1e-5) this.teeth(n, g, fc, fk, rho); this.gl = g;
  }
  teeth(n, g, fc, fk, rho) {
    const { sr, d, n3, t1, t2, F1, PH, cho, gl } = this, gb = 2.8 * Math.max(8, fk), gf = Math.max(1.2 * gb, fc * .985), gu = 1.3 * Math.sqrt(Math.PI * gb / sr); t2.fill(0); t1.fill(0); this.gs.add(n3, t2, n, gf, gb, sr, 1, 1); this.gs3.add(t2, t1, n, gf, gb, sr, gu, gu); const wob = d.gp.a * .55, wd = (d.gp.b - d.gp.a) * .55 / n, gw = rho * (1 + GW / 14 * d.gw.b) / sr; let q = this.dph;
    for (let i = 0; i < n; i++) { q += F1[i] * gw; const c = PH[i] - .25, m = (gl + (g - gl) * i / n) * (1 + .40 * Math.cos(Math.PI * c) + .30 * Math.cos(TAU * c)); cho[i] += m * (GT * Math.sin(TAU * 14 * q + wob + wd * i) + GN * t1[i]); } this.dph = q - Math.floor(q);
  }
  // the whole machine shakes once per turn; bodywork buzzes along at its own speed
  shake(n) {
    const { q, d, sh, n3, t1, PH } = this, idle = q[qN], fk = q[qF], bzg = Math.max(0, 1 + .6 * d.bz.b) * (.4 + .9 * Math.exp(-(((fk - 64) / 5) ** 2)) + .8 * idle), shg = (this.wo || this.ww).sh * (.35 + .65 * q[qK]) * (1 - .72 * idle) * (1 + .3 * q[qL]), h1 = .012 * d.h1.b, h2 = 1 + .30 * d.h2.b, h3 = 1.1 + .3 * d.h3.b; this.bz.run(n3, t1, n, 1);
    for (let i = 0; i < n; i++) { const a = TAU * PH[i], s = Math.max(Math.sin(a + 2), 0), s2 = s * s; sh[i] = shg * ((Math.sin(a + TAU * h1) * h2 + .30 * Math.sin(2 * a + h3)) * .14 + s2 * s2 * s * bzg * t1[i] * .020); }
  }
  // put together: round off strong pulses, split at 900 Hz, trade the three scatters slowly
  body(n) {
    const { q, ex, it, LO } = this, w = this.wo || this.ww, xw = w.ex, iw = .62 * w.it, og = w.og, strain = q[qL] > .002 || q[qM] > .002; for (let i = 0; i < n; i++) { const e = ex[i] / Math.sqrt(1 + ex[i] * ex[i] / 6.76); ex[i] = e * (og + (1 - og) * LO[i]) * xw; it[i] *= iw; }
    if (strain) this.strainC(n); else this.exd = ex[n - 1]; this.xl.run(ex, this.t1, n, 1); this.il.run(it, this.t2, n, 1); if (strain) this.strainD(n); else this.lfd = O;
  }
  out(o0, o1, o2, o3, n) {
    const { p0, p1, q, d, t1, t2, ex, it, js, mech, cho, sh } = this, run0 = p0[P.run], dr = p1[P.run] - run0; let a0 = Math.exp(1.1 * d.w0.a), a1 = Math.exp(1.1 * d.w1.a), a2 = Math.exp(1.1 * d.w2.a), b0 = Math.exp(1.1 * d.w0.b), b1 = Math.exp(1.1 * d.w1.b), b2 = Math.exp(1.1 * d.w2.b); const s0 = 1 / Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2), s1 = 1 / Math.sqrt(b0 * b0 + b1 * b1 + b2 * b2); a0 *= s0; a1 *= s0; a2 *= s0; b0 = b0 * s1 - a0; b1 = b1 * s1 - a1; b2 = b2 * s1 - a2;
    // at low revs the single firings stand apart: less of the ringing bodywork, more of the bare pulse
    const dwT = Math.PI / 2 * .74 * (1 - sst((q[qR] - 1700) / 1700)), dwA = this.dw < 0 ? dwT : this.dw, bA = Math.cos(dwA), bB = Math.cos(dwT) - bA, dA = 2.4 * Math.sin(dwA), dB = 2.4 * Math.sin(dwT) - dA; this.dw = dwT;                      // 2.4: the bodywork filters are 8 dB louder than the bare one
    for (let i = 0; i < n; i++) { const u = (i + 1) / n, m = run0 + dr * u, x1 = t1[i], x2 = t2[i], dry = (x1 + x2) * m * (dA + dB * u), bw = m * (bA + bB * u), a = x1 * bw, b = x2 * bw, x = a0 + b0 * u, y = a1 + b1 * u, z = a2 + b2 * u; o0[i] = a * x + b * y; o1[i] = a * y + b * z; o2[i] = a * z + b * x; o3[i] = (ex[i] - x1 + it[i] - x2 + js[i] + mech[i] + cho[i] + sh[i]) * m + dry; }
  }
  // tyres, knocks, brakes, walls: stereo
  tyres(L, R, n) {
    const { p0, p1, n5, n6, tR, tM, tL: Lt, tRr: Rt } = this, v = Math.max(0, p1[P.v]), u = v / 13, run = p1[P.run], view = p1[P.view], rough = p1[P.rough]; this.white(n5, n); this.white(n6, n); tR.fill(0); tM.fill(0); Lt.fill(0); Rt.fill(0); if (this.lpv !== view) this.turn(view);
    for (let k = 0; k < 4; k++) this.wheel(k, n, u, view, 1 - rough); this.level(n, view); this.roll(n, u, rough); this.knocks(n, view); this.brake(n, v);
    const r0 = p0[P.run], dr = (run - r0) / n, gR = 1.05 + .15 * view; for (let i = 0; i < n; i++) { const m = r0 + dr * i, c = tR[i] * gR + tM[i]; L[i] = (Lt[i] + c) * m; R[i] = (Rt[i] + c) * m; }
    const sc = p1[P.scrape] * Math.min(1, .25 + v / 9) * run; if (sc > 1e-4 || this.sl[0] > 1e-5) this.belt(L, R, n, sc, v);
  }
  turn(view) { const { sr, tl4 } = this, cf = rbjLow(3700 + 200 * view, .62, sr), cr = rbjLow(2900 + 1500 * view, .62, sr); this.lpv = view; tl4[0].c = tl4[1].c = cf; tl4[2].c = tl4[3].c = cr; }
  // four tyres, each on its own: front left, front right, rear left, rear right. In the helmet the front pair sits ahead, the rear pair behind the ears and duller
  wheel(k, n, u, view, conc) {
    const { p1, pan, tL: Lt, tRr: Rt } = this, T = this.ty[k], rear = k > 1, sd = k & 1 ? 1 : -1, pa = Math.PI / 4 * (1 + sd * (rear ? .74 - .44 * view : .40 - .22 * view)), g = (rear ? 1 + .15 * view : 1.15 - .32 * view) * 1.414, gl = Math.cos(pa) * g, gr = Math.sin(pa) * g, l0 = pan[2 * k] || gl, r0 = pan[2 * k + 1] || gr; pan[2 * k] = gl; pan[2 * k + 1] = gr; const vs = p1[rear ? P.vsR : P.vsF];
    if (!T.run(n, p1[P.sFL + k], p1[P.wFL + k], vs, Math.max(u, vs / 13), rear ? p1[P.lock] : 0, conc)) return; const o = T.o; this.tl4[k].run(o, o, n, 1); for (let i = 0; i < n; i++) { const m = i / n; Lt[i] += o[i] * (l0 + (gl - l0) * m); Rt[i] += o[i] * (r0 + (gr - r0) * m); }
  }
  // the first bark of a slide is loud, a slide that goes on steps back behind the engine
  level(n, view) {
    const { tL: Lt, tRr: Rt, sr, lv } = this; let pw = 0; for (let i = 0; i < n; i++) pw += Lt[i] * Lt[i] + Rt[i] * Rt[i]; pw /= n; this.ts += (pw - this.ts) * (1 - Math.exp(-n / ((pw > this.ts ? .30 : .55) * sr))); const tg = Math.pow(Math.min(1, TLIM * (1 - .41 * view) / (this.ts + 1e-12)), .40), t0 = this.tgn, kv = lv[0] + (lv[1] - lv[0]) * view; this.tgn = tg; if (pw > 0) for (let i = 0; i < n; i++) { const q = kv * (t0 + (tg - t0) * i / n); Lt[i] *= q; Rt[i] *= q; }
  }
  roll(n, u, rough) {
    const { n5, n6, t1, tM } = this, so = rough * Math.min(1.1, u * 1.4) * .085 * Math.exp(.75 * this.sod.b - .2); if (so > 1e-5 || this.so > 1e-5) this.lawn(n, so); this.so = so;
    const lr = Math.pow(Math.min(u, 1.6), 1.6) * .048 * this.lv[2] * clamp(1 + .22 * this.rd1.b + .15 * this.rd2.b, .2, 2.5) * (1 + 1.6 * rough), l0 = this.lr; this.r1.run(n5, t1, n, 2.3); this.r2.add(n6, t1, n, .95); this.r3.add(n5, t1, n, .30); for (let i = 0; i < n; i++) tM[i] += t1[i] * (l0 + (lr - l0) * i / n); this.lr = lr;
  }
  lawn(n, so) { const { n5, n6, t1, t2, tM } = this, s0 = this.so; this.soil.run(n6, t1, n, 1); this.gras.run(n5, t2, n, .10); for (let i = 0; i < n; i++) tM[i] += (t1[i] + t2[i]) * (s0 + (so - s0) * i / n); }      // soil and grass: deep and uneven, no note
  // things that happen at one moment
  knocks(n, view) {
    const { jin, rin, sin_, tM, pt, pq, pg } = this; jin.fill(0); rin.fill(0); sin_.fill(0); for (let i = 0; i < this.np; i++) { if (pq[i] >= n) { pq[i] -= n; continue; } const t = pt[i], at = pq[i], a = pg[i], l = --this.np; pt[i] = pt[l]; pq[i] = pq[l]; pg[i] = pg[l]; i--; this.knock(t, at, a, Math.min(n - 1, at | 0)); }
    this.jl.run(jin, jin, n, 1); this.jm.add(jin, tM, n, .62); this.rm.add(rin, tM, n, .22 - .08 * view); this.sm.add(sin_, tM, n, .30);
  }
  knock(t, at, a, j) {
    const { jin, rin, sin_, re } = this; if (t === EV.joint || t === EV.jolt) { jin[j] += a; if (this.np < 60) for (let k = 0; k < 3; k++) { const x = at + -Math.log(re.u() + 1e-6) * .012 * this.sr; this.pend(9, x, a * Math.exp(.5 * re.g()) * (t === EV.jolt ? 1.4 : 1)); } }
    else if (t === 9) rin[j] += a * (re.u() < .5 ? -1 : 1); else if (t === EV.stone) sin_[j] += a; else if (t === EV.clack) { rin[j] += a * .8; jin[j] += a * .25; }
  }
  // brake: pads on the disc once per axle turn, a small squeak that comes up as the kart gets slow
  brake(n, v) { const bk = this.p1[P.brk], bl = bk * Math.min(1, v / 2) * .034, bsq = bk * sst((bk - .25) / .5) * Math.exp(-(((v - 2.6) / 2.2) ** 2)) * .020 * clamp(.7 + .6 * this.bd.b, 0, 1.6); if (bl > 1e-5 || this.bl > 1e-5) this.pads(n, v, bl, bsq); this.bl = bl; this.bsl = bsq; }
  pads(n, v, bl, bsq) { const { sr, n5, n6, t1, tR } = this, b0 = this.bl; let ba = this.ba; this.bh.run(n6, t1, n, 1); for (let i = 0; i < n; i++) { ba += v / sr / .88; tR[i] += t1[i] * (b0 + (bl - b0) * i / n) * (1 + .45 * Math.sin(TAU * ba)); } this.ba = ba - Math.floor(ba); this.bs.add(n5, tR, n, 2350 * (1 + .015 * this.bd.b) * (.94 + .02 * Math.min(4, v)), 16, sr, this.bsl, bsq); }
  // rubbing along the belt of a tyre wall
  belt(L, R, n, sc, v) {
    const { sr, n5, n6, sl: S, t2: t } = this, m = Math.exp(.6 * this.sd.b - .18), f = (.74 + .38 * Math.min(1.4, v / 11)) * (1 + .06 * this.sf.b), T0 = sc * .11 * m, T1 = sc * .125 * m, T2 = sc * .078 * m, T3 = sc * .066 * clamp(.4 + .9 * this.sf.b, 0, 2); t.fill(0); this.s1.add(n5, t, n, 300 * f, 190, sr, S[0], T0); this.s2.add(n6, t, n, 720 * f, 330, sr, S[1], T1); this.s3.add(n5, t, n, 1500 * f, 900, sr, S[2], T2); this.s4.add(n6, t, n, 1010 * f, 40, sr, S[3], T3); S[0] = T0; S[1] = T1; S[2] = T2; S[3] = T3;
    const a = Math.PI / 4 * (1 + clamp(this.p1[P.side], -1, 1) * .75), l = Math.cos(a) * 1.414, q = Math.sin(a) * 1.414; for (let i = 0; i < n; i++) { L[i] += t[i] * l; R[i] += t[i] * q; }
  }
  // wind round the helmet (or past the camera), the rush of a wall close by, trees when it is quiet
  air(L, R, n) { const { p1, t2 } = this, u = Math.min(Math.max(0, p1[P.v]) / 13, 1.7), gust = .8 * this.wg1.b + .6 * this.wg2.b, uh = Math.pow(u, 2.6), uc = Math.pow(u, 2.1); this.white(t2, n); this.ear(0, L, n, u, gust, uh, uc); this.ear(1, R, n, u, gust, uh, uc); }
  ear(k, o, n, u, gust, uh, uc) {
    const { p1, lv, t1, t2, aL: t } = this, W = this.wn[k], z = W.l, view = p1[P.view], run = p1[P.run], hel = 1 - view; this.white(t1, n); for (let i = 0; i < n; i++) t1[i] = .72 * t2[i] + .70 * t1[i]; const g = Math.exp(.26 * gust + .22 * W.g.b - .06), l = (hel * uh * .95 * Math.pow(g, 1.6) + view * uc * .75 * g) * .20 * run, m = (hel * uh * .36 * g + view * uc * .25 * g) * .20 * run * lv[3], h = (hel * uh * .044 * (.3 + .7 * u) + view * uc * .10 * u) * g * .20 * run * lv[4];
    o.fill(0); this.blow(W.lo, t1, t, o, n, z, 0, l); this.blow(W.mi, t1, t, o, n, z, 1, m); this.blow(W.hi, t1, t, o, n, z, 2, h); const wl = p1[k ? P.wallR : P.wallL], rl = wl * u * u * Math.max(.2, 1 + .28 * this.fl[k].b) * .075 * run * (1 - .35 * view); if (rl > 1e-5 || z[3] > 1e-5) { const x = k ? this.n6 : this.n5; W.rush.run(x, t, n, .8); W.rush2.add(x, t, n, .42); this.ramp(t, o, n, z[3], rl); } z[3] = rl;
    const tl = p1[P.air] * Math.exp(1.05 * Math.tanh(.7 * W.ta.b) + .30 * Math.tanh(W.tb.b) - .3) * .010; W.tr1.run(t1, t, n, 1); W.tr2.add(k ? this.n6 : this.n5, t, n, .35); this.ramp(t, o, n, z[4], tl); z[4] = tl;
  }
  blow(F, x, t, o, n, z, j, g) { F.run(x, t, n, 1); this.ramp(t, o, n, z[j], g); z[j] = g; }
  ramp(t, o, n, a, b) { for (let i = 0; i < n; i++) o[i] += t[i] * (a + (b - a) * i / n); }
  // o: [exh0, exh1, exh2, rest, tyreL, tyreR, airL, airR], n = 128 samples
  render(o, n = NB) {
    const { p0, p1, cur, tgt, dr } = this; p0.set(cur); this.age += n; if (this.age > .7 * this.sr && tgt[P.run] !== 0) { tgt[P.run] = 0; this.left = .3 * this.sr; }      // nothing heard from the game for a while (hidden tab, crash): fade out instead of droning on
    if (this.left > 0) { const k = Math.min(1, n / this.left); for (let i = 0; i < P.N; i++) cur[i] += (tgt[i] - cur[i]) * k; this.left -= n; } else cur.set(tgt); p1.set(cur); for (let i = 0; i < dr.length; i++) dr[i].next();
    this.engine(o[0], o[1], o[2], o[3], n); if (this.steady) return; this.tyres(o[4], o[5], n); this.air(o[6], o[7], n);
  }
}
// ---- blows. One contact pulse rings bodies that are tuned anew every time (size, damping, place of the blow), short noises lie on top, loose parts follow. So no two are alike.
export const HK = { kart: 0, wall: 1, steel: 2 };
const PLO = [[128, .060, .9], [176, .070, 1], [262, .055, .9], [371, .045, .75]], PHI = [[518, .035, .6], [742, .026, .5], [1060, .018, .6], [1490, .012, .5], [2150, .008, .4], [3100, .006, .3]];                       // plastic side box
const BUM = [[58, .11, .9], [84, .09, 1.3], [112, .075, 1.4], [158, .055, 1.0]], TUB = [[318, .16, .35], [874, .14, .5], [1390, .11, .7], [1712, .10, .8], [2380, .07, .8], [2830, .06, .8], [3950, .04, .6]];                 // rubber bumper, steel tube
const DEEP = [[38, .20, .8], [51, .19, 1.0], [72, .15, 1.4], [96, .12, 1.4]], RING = [[187, .32, .6], [409, .30, .5], [655, .26, .45], [978, .22, .5], [1455, .18, .55], [2130, .13, .5], [3010, .09, .45]];              // the whole kart, its frame
const STACK = [[41, .12, .6], [57, .115, .9], [79, .10, 1.6], [109, .080, 2.2], [150, .060, 2.4], [211, .044, 2.0], [297, .032, 1.4], [418, .022, .9]], HEAD = [[30, .24, .7], [37, .20, .9], [66, .16, 1.5]];                                // stacked tyres behind a belt
const POST = [[233, .55, .8], [412, .55, .8], [667, .50, .8], [1021, .42, .7], [1466, .36, .9], [2054, .28, .95], [2790, .22, .9], [3690, .16, .7], [5020, .11, .5]], PLW = [[62, .12, .8], [98, .10, .8], [146, .30, .6]];      // gate or post
const BOLT = [[1150, .018, .7], [1980, .014, 1], [3120, .010, .8], [4700, .007, .5]], TANK = [[236, .050, 1], [338, .045, .9], [497, .030, .6], [890, .018, .35]], GRIT = [[3300, .005, 1], [4900, .004, 1], [7100, .003, .8]];
class Blow {
  constructor(o) {
    const m = () => new Modes(o.sr, [100], [.01], [1]), F = (n) => new Float64Array(n); this.o = o; this.on = false; this.lo = m(); this.hi = m(); this.pt = [m(), m(), m(), m()]; this.np = 0; this.pa = F(16); this.pT = F(16); this.pA = F(16); this.ph = new Uint8Array(16); this.no = [0, 1, 2, 3, 4].map(() => ({ s: new Svf(), q: F(8) })); this.nt = 0; this.ta = F(220); this.tA = F(220); this.tb = new Uint8Array(220);
    this.bk = F(9); this.x = F(NB); this.y = F(NB); this.z = F(NB); this.q = [F(NB), F(NB), F(NB), F(NB)]; this.v1 = new Svf(); this.v2 = new Svf(); this.a = O; this.b = O; this.age = O; this.t2 = O; this.g = O; this.l = O; this.r = O; this.kc = O; this.echo = O;
  }
  noise(i, f, bw, g, ta, td, at) { const q = this.no[i].q, sr = this.o.sr; q[0] = g; q[1] = f; q[2] = bw; q[3] = 1 - Math.exp(-1 / (ta * sr)); q[4] = Math.exp(-1 / (td * sr)); q[5] = at * sr; q[6] = 1; q[7] = 0; }
  pulse(at, T, a) { this.pulse1(at, T * this.o.sr, a * .55, 0); this.pulse1(at, T * this.o.sr * .30, a * 1.05, 1); }
  pulse1(at, T, a, h) { const i = this.np; if (i > 15) return; this.np = i + 1; this.pa[i] = at * this.o.sr; this.pT[i] = T; this.pA[i] = a; this.ph[i] = h; }
  tick(at, a, b) { const i = this.nt; if (i > 219) return; this.nt = i + 1; this.ta[i] = at * this.o.sr; this.tA[i] = this.o.r.u() < .5 ? -a : a; this.tb[i] = b; }
  // m: kind, strength 0..1, sliding m/s, wheel on wheel 0..1, place x and y on my kart, gain, pan, cut in Hz, echo, delay in s
  start(m) {
    const o = this.o, r = o.r, sr = o.sr, R = (a, b) => a + (b - a) * r.u(), [kind, s, vt, wheel, ax] = m, z = Math.exp(.11 * r.g()), p = R(.12, .88), end = sst((Math.abs(ax) - .35) / .35), M = sst((s - .16) / .32), H = sst((s - .48) / .38), A = (kind === HK.wall ? .10 + .85 * s : .17 + .80 * Math.pow(s, .9)) * Math.exp(.10 * r.g()), D = Math.max(0, m[10] || 0);
    const q = (Q, g, zz = z) => g > .01 ? Q.map(([f, T, a], i) => [f * zz * (1 + .035 * r.g()), T * Math.exp(.22 * r.g()), a * g * Math.exp(.34 * r.g()) * (.35 + .65 * Math.abs(Math.sin(Math.PI * (i + 1) * p)))]) : [];
    const noise = (i, f, bw, g, ta, td, at = 0) => this.noise(i, f, bw, g, ta, td, at + D), pulse = (at, T, a) => this.pulse(at + D, T, a), tick = (at, a, b) => this.tick(at + D, a, b);
    this.on = true; this.age = O; this.np = this.nt = 0; for (const n of this.no) n.q[0] = 0; this.bk[0] = 0; this.g = m[6]; const w = (clamp(m[7], -1, 1) + 1) * Math.PI / 4; this.l = Math.cos(w) * 1.414; this.r = Math.sin(w) * 1.414; this.kc = 1 - Math.exp(-TAU * Math.min(m[8] || 9000, .4 * sr) / sr); this.echo = m[9]; this.a = O; this.b = O;
    this.pt[0].tune(q(BOLT, 1, R(.72, 1.05))); this.pt[1].tune(q(BOLT, 1, R(1.05, 1.4))); this.pt[2].tune(q(TANK, 1.5, R(.8, 1.25))); this.pt[3].tune(q(GRIT, 1, R(.85, 1.2)));
    const loose = (n, T, a, tank) => { for (let i = 0; i < n; i++) { const t = .012 - Math.log(r.u() + 1e-4) * T; tick(t, a * Math.exp(-t / (2.2 * T) + .45 * r.g()), r.u() < tank ? 2 : r.u() < .5 ? 0 : 1); } };
    if (kind === HK.kart) {
      const box = (1 - .55 * end) * (1 - .35 * H) * (1 - .6 * wheel), T = (.0052 + .0060 * M * (.4 + .6 * end) + .004 * H) * R(.8, 1.25); this.lo.tune([...q(PLO, box), ...q(BUM, M * (.65 + .55 * end) + .5 * wheel), ...q(DEEP, H)]); this.hi.tune([...q(PHI, box), ...q(TUB, M * (.55 + .75 * end) * (1 - .5 * wheel)), ...q(RING, 1.25 * H)]); pulse(0, T, A); if (s > .3 && r.u() < .6) pulse(R(.045, .11), T * 1.2, A * R(.15, .4));      // often a second touch
      this.t2 = R(.7, 1.15) * .001 * sr; noise(0, R(1300, 2300), 1600, .55 * A * box, .0004, .0035); noise(1, R(380, 620), 420, .18 * A * (M + .3), .001, .014); if (vt > .4) noise(2, 560 + 150 * Math.min(8, vt) * R(.8, 1.2), 900, .055 * Math.min(1, vt / 4) * (.35 + .65 * s), .007, .035 + .045 * Math.min(1.6, vt / 3), .003);
      loose(Math.round(M * R(2, 6) + H * R(8, 16)), .035 + .11 * H, A * (.60 + .45 * H), .35); if (wheel > .15) { const b = this.bk; b[0] = .50 * wheel * (.35 + .65 * s); b[1] = R(235, 370); b[2] = R(.62, .8); b[3] = R(.055, .13) * sr; b[4] = D * sr; b[5] = 0; b[6] = 0; b[7] = 1; b[8] = 1; }
    } else if (kind === HK.wall) {
      const T = (.024 - .010 * s) * R(.85, 1.2); this.lo.tune([...q(STACK, .95), ...q(HEAD, .8 * H)]); this.hi.tune([...q(PHI, .26), ...q(TUB, .20 * M), ...q(RING, .30 * H)]); pulse(0, T, A * 1.15); const k = 1 + Math.floor(r.u() * 2.6 * (.5 + s)); let t = R(.085, .16), a = A * R(.20, .38); for (let i = 0; i < k; i++) { pulse(t, .026 * R(.8, 1.3), a); t += R(.10, .22); a *= R(.5, .8); }       // the stack settles
      this.t2 = R(1.8, 3.0) * .001 * sr; noise(0, R(430, 660), 560, .74 * A, .0011, .015 + .012 * s, R(0, .003)); noise(1, R(1150, 1750), 1300, .60 * A, .0007, .0065 * R(.8, 1.4)); noise(2, R(230, 350), 260, .18 * A * R(.4, 1), .006, .030, R(.045, .10)); if (vt > .5) noise(3, 380 + 95 * Math.min(12, vt), 420, .075 * Math.min(1, vt / 6) * (.3 + .7 * s), .010, .05 + .05 * Math.min(2, vt / 4), .006);
      loose(Math.round(2 + 4 * r.u() + 7 * s * r.u()), .055 + .06 * s, A * (.50 + .35 * H), .15); if (H > .02) for (let i = 0, n = H * R(40, 130); i < n; i++) { const t = .05 + 1.5 * Math.pow(r.u(), 1.7); tick(t, A * .30 * Math.exp(.7 * r.g()) * (1 - t / 1.8), 3); }      // grit and dust come down
    } else {
      this.lo.tune([...q(PLW, .55), ...q(BUM, .4 * M), ...q(DEEP, .45 * H)]); this.hi.tune([...q(POST, 1.25), ...q(PHI, .3)]); pulse(0, .0042 * R(.8, 1.3), A * .9); this.t2 = R(.5, .8) * .001 * sr; noise(0, R(2400, 3800), 2600, .45 * A, .0003, .0028); noise(1, R(500, 800), 500, .16 * A, .001, .010); if (vt > .5) noise(2, 1500 + 160 * Math.min(10, vt), 1500, .05 * Math.min(1, vt / 5), .004, .06 + .04 * Math.min(2, vt / 4)); loose(Math.round(3 + 6 * s * r.u()), .06, A * .26, .2);
    }
  }
  run(L, Rr, S, n) {
    const { x, y, z, lo, hi } = this; x.fill(0); y.fill(0); z.fill(0); this.age += n; if (this.np > 0) this.pulses(n); lo.add(x, y, n, .125); hi.add(z, y, n, 1.7); let busy = this.np > 0 || lo.e > 1e-6 || hi.e > 1e-6;
    for (let i = 0; i < 5; i++) if (this.no[i].q[0] > 0) { busy = true; this.hiss(this.no[i], n); } if (this.nt > 0) { busy = true; this.ticks(n); } for (let b = 0; b < 4; b++) busy = this.parts(b, n, busy); if (this.nt === 0) for (let b = 0; b < 4; b++) this.q[b].fill(0); if (this.bk[0] > 0) { busy = true; this.bark(n); }
    this.out(L, Rr, S, n); if (!busy && this.age > .05 * this.o.sr) this.on = false;
  }
  pulses(n) { const { pa, pT, pA, ph } = this; for (let j = this.np - 1; j >= 0; j--) { this.bump(pa[j], pT[j], pA[j], ph[j], n); pa[j] -= n; if (pa[j] + pT[j] < 0) { pa.copyWithin(j, j + 1); pT.copyWithin(j, j + 1); pA.copyWithin(j, j + 1); ph.copyWithin(j, j + 1); this.np--; } } }
  bump(at, T, a, h, n) { const { x, z, t2 } = this; for (let i = Math.max(0, Math.ceil(at)); i < n && i - at < T; i++) { x[i] += a * Math.sin(Math.PI * (i - at) / T); if (h > 0 && i - at < t2) z[i] += a * Math.sin(Math.PI * (i - at) / t2); } }
  hiss(m, n) { const o = this.o, q = m.q, { w1, w2 } = o; if (q[5] >= n) { q[5] -= n; return; } o.white(w1, n); const i0 = Math.max(0, q[5] | 0), ka = q[3], kd = q[4]; q[5] = 0; let e = q[6], v = q[7]; w2.fill(0); for (let i = i0; i < n; i++) { v += (1 - v) * ka; e *= kd; w2[i] = w1[i] * v * e; } q[6] = e; q[7] = v; m.s.add(w2, this.y, n, q[1], q[2], o.sr, q[0], q[0]); if (e < 1e-4) q[0] = 0; }
  ticks(n) { const { q, ta, tA, tb } = this; for (let b = 0; b < 4; b++) q[b].fill(0); for (let i = 0; i < this.nt; i++) { if (ta[i] >= n) { ta[i] -= n; continue; } q[tb[i]][Math.min(n - 1, ta[i] | 0)] += tA[i]; const l = --this.nt; ta[i] = ta[l]; tA[i] = tA[l]; tb[i] = tb[l]; i--; } }
  parts(b, n, busy) { const m = this.pt[b]; if (!(this.nt > 0 || m.e > 1e-9 || busy)) return busy; m.add(this.q[b], this.y, n, b === 3 ? .8 : 1.0); return busy || m.e > 1e-6; }
  bark(n) {
    const { bk: B, x, y, o } = this, sr = o.sr; if (B[4] > 0) { B[4] -= n; return; } x.fill(0); let ph = B[6]; for (let i = 0; i < n; i++) { const u = (B[5] + i) / B[3], f = B[1] * (1 - (1 - B[2]) * Math.min(1, u)) * B[7]; ph += f / sr; if (ph >= 1) { ph -= 1; x[i] += B[8] * Math.min(1, u * 9) * (u > .75 ? Math.max(0, (1.12 - u) / .37) : 1); B[7] = 1 + .05 * o.r.g(); B[8] = 1 + .3 * o.r.g(); } } B[6] = ph;
    this.v1.add(x, y, n, B[1] * 2.1, 260, sr, B[0] * 1.5, B[0] * 1.5); this.v2.add(x, y, n, 1150, 700, sr, B[0] * .8, B[0] * .8); B[5] += n; if (B[5] > 1.25 * B[3]) B[0] = 0;
  }
  out(L, Rr, S, n) { const { y, kc, g, l, r, echo } = this, C = .62; let a = this.a, b = this.b; for (let i = 0; i < n; i++) { a += (y[i] - a) * kc; b += (a - b) * kc; const v = C * Math.tanh(b / C) * g; L[i] += v * l; Rr[i] += v * r; S[i] += v * echo; } this.a = a + 1e-25; this.b = b + 1e-25; }
}
export class Impacts {
  constructor(sr, seed = 91) { const F = (n) => new Float64Array(n); this.sr = sr; this.r = new Rng(seed); this.w = Int32Array.of(0x3c6ef35f ^ (seed * 104729)); this.nq = Math.sqrt(sr / 48000) * 1.7320508; this.w1 = F(NB); this.w2 = F(NB); this.v = Array.from({ length: 8 }, () => new Blow(this)); const D = (fc) => new Drift(this.r, fc, sr / NB); this.t = F(4); this.c = F(3); this.r1 = new Svf(); this.r2 = new Svf(); this.pl = new Modes(sr, [297, 566, 884, 1372, 2110], [.030, .024, .018, .012, .008], [1, .9, .8, .6, .35]); this.d1 = D(3); this.d2 = D(14); this.nx = O; this.l = F(3); this.y = F(NB); this.x = F(NB); this.age = O; this.s = F(4); }
  white(y, n) { const s = this.w; let x = s[0]; const g = 4.656612873077393e-10 * this.nq; for (let i = 0; i < n; i++) { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; y[i] = x * g; } s[0] = x; }
  hit(m) { for (let i = 0; i + 11 <= m.length; i += 11) { let b = null; for (const v of this.v) if (!v.on) { b = v; break; } if (!b) { b = this.v[0]; for (const v of this.v) if (v.age > b.age) b = v; } b.start(m.subarray ? m.subarray(i, i + 11) : m.slice(i, i + 11)); } }
  rub(m) { for (let i = 0; i < 4; i++) this.t[i] = m[i] || 0; this.age = O; }                              // plastic along plastic: [strength 0..1, sliding m/s, pan, cut Hz]
  run(L, R, S, n) { for (let i = 0; i < 8; i++) if (this.v[i].on) this.v[i].run(L, R, S, n); this.age += n; const { c, t, sr } = this; if (this.age > .3 * sr) t[0] = 0; const r0 = c[0], k = 1 - Math.exp(-n / (.02 * sr)); for (let i = 0; i < 3; i++) c[i] += (t[i] - c[i]) * k; if (c[0] < 1e-4 && r0 < 1e-4) return; this.scrub(L, R, S, n); }
  scrub(L, R, S, n) {
    const { y, x, sr, r, c, l, s, t } = this, a = this.d1.next(), b = this.d2.next(), V = Math.max(0, c[1]), G = c[0] * (.25 + .75 * Math.min(1, V / 4)) * Math.exp(.45 * b - .1), f = Math.min(1700, 380 + 190 * V) * (1 + .10 * a), T0 = G * .085, T1 = G * .050, T2 = G * .16; y.fill(0); x.fill(0); this.white(this.w1, n); this.white(this.w2, n); this.r1.add(this.w1, y, n, f, .55 * f, sr, l[0], T0); this.r2.add(this.w2, y, n, 2.3 * f, .8 * f, sr, l[1], T1); l[0] = T0; l[1] = T1; l[2] = T2;
    this.nx -= n; while (this.nx < 0) { x[clamp(n + this.nx, 0, n - 1) | 0] += Math.exp(.6 * r.g()) * (r.u() < .5 ? -1 : 1); this.nx += sr / (35 + 24 * V) * (.4 + 1.2 * r.u()); } this.soft(x, 0, 1 - Math.exp(-TAU * 2600 / sr), n); for (let i = 0; i < n; i++) x[i] *= 3.1; this.pl.add(x, y, n, T2 * 2.2); this.soft(y, 2, 1 - Math.exp(-TAU * Math.min(t[3] || 9000, .4 * sr) / sr), n);
    const w = (clamp(c[2], -1, 1) + 1) * Math.PI / 4, gl = Math.cos(w) * 1.414, gr = Math.sin(w) * 1.414; for (let i = 0; i < n; i++) { const v = .5 * Math.tanh(y[i] * 2); L[i] += v * gl; R[i] += v * gr; S[i] += v * .1; }
  }
  soft(x, j, k, n) { const s = this.s; let p = s[j], q = s[j + 1]; for (let i = 0; i < n; i++) { p += (x[i] - p) * k; q += (p - q) * k; x[i] = q; } s[j] = p + 1e-25; s[j + 1] = q + 1e-25; }
}
// ---- the other karts, up to 12. Each is read from loops of this same engine at fixed revs. All loops lie on the same crank angle, so any mix of two or four of them is still one engine.
const OV = 12;
export const OF = 9;      // numbers per kart in a message: slot, new?, engine cycles per second (Doppler included), load, gain, cut in Hz, pan, share sent to the open-air echo, tyre squeal
export class OtherKarts {
  constructor(sr) { const F = (n) => new Float64Array(n); this.sr = sr; this.q = null; this.r = new Rng(41); this.v = Array.from({ length: OV }, (_, i) => ({ ph: i * 37.71 + 11.3, c: F(8), t: F(8), w: F(1), z: Float64Array.of(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, i * 2.1, 1), on: false, col: -1.5, f1: new Bq(F(5)), f2: new Bq(F(5)), g1: O, g2: O })); this.x = F(NB); this.W = F(1); this.n = F(1); this.C = F(1); this.o = F(1); this.age = O; this.pop = false; this.la = F(3); this.dc = F(3); }
  // q: [{ d: samples with one guard in front and three behind, n, C: whole cycles inside, o: cycle position of the first sample, rpm, k: 'idle' | 'on' | 'off' }]
  loops(q) { const pick = (k) => q.map((l, i) => l.k === k ? i : -1).filter((i) => i >= 0); this.id = pick('idle'); this.I1 = pick('on'); this.I0 = [this.id[0], ...pick('off')]; this.R1 = this.I1.map((i) => q[i].rpm); this.R0 = this.I0.map((i) => q[i].rpm); this.W = new Float64Array(q.length); for (const v of this.v) v.w = new Float64Array(q.length); this.n = Float64Array.from(q, (l) => l.n); this.C = Float64Array.from(q, (l) => l.C); this.o = Float64Array.from(q, (l) => l.o); this.q = q.map((l) => l.d); }
  put(m) { this.age = O; for (let i = 0; i + OF <= m.length; i += OF) { const v = this.v[m[i]]; if (!v) continue; const t = v.t; t[0] = m[i + 2]; t[1] = m[i + 3]; t[2] = m[i + 4]; t[3] = m[i + 5]; const a = (m[i + 6] + 1) * Math.PI / 4; t[4] = Math.cos(a); t[5] = Math.sin(a); t[6] = m[i + 7]; t[7] = m[i + 8]; if (m[i + 1]) { this.tint(v, m[i + 1] - 1); if (v.c[2] > 1e-4) this.pop = true; v.c.set(t); v.c[2] = 0; v.on = false; } } }
  // no two mufflers are alike: each kart gets one bump or dip in its low and one in its upper middle range, up to 5 dB
  tint(v, c) { if (c === v.col) return; v.col = c; const u = (k) => { const z = Math.sin(c * 811 + 7.1 * k) * 9743.7; return z - Math.floor(z); }, g = (k) => { const q = 2 * u(k) - 1; return Math.pow(10, Math.sign(q) * (2 + 3 * Math.abs(q)) / 20) - 1; }; v.f1 = new Bq(peak(170 * Math.pow(2.5, u(1)), .8, this.sr)); v.f2 = new Bq(peak(620 * Math.pow(2.6, u(2)), .9, this.sr)); v.g1 = g(3); v.g2 = g(4); }
  blend(W, R, I, first, rpm, a) { if (a < 1e-4) return; const m = R.length; let i = 0; while (i < m - 2 && rpm > R[i + 1]) i++; const u = clamp((rpm - R[i]) / (R[i + 1] - R[i]), 0, 1); W[i === 0 && first >= 0 ? first : I[i]] += a * Math.pow(1 - u, .7); W[I[i + 1]] += a * Math.pow(u, .7); }
  run(A, B, S, n) {
    if (!this.q) return; const { sr, v } = this; this.age += n; if (this.age > .7 * sr) for (let j = 0; j < OV; j++) v[j].t[2] = 0;      // no news for a while: fade out
    const k = 1 - Math.exp(-n / (.018 * sr)), kg = 1 - Math.exp(-n / (.035 * sr)); for (let j = 0; j < OV; j++) if (v[j].t[2] < 1e-5 && v[j].c[2] < 1e-5) v[j].on = false; else this.kart(v[j], j, A, B, S, n, k, kg);
    const kd = Math.exp(-1 / (.004 * sr)); this.seam(A, 0, n, kd); this.seam(B, 1, n, kd); this.seam(S, 2, n, kd); this.pop = false;
  }
  kart(v, j, A, B, S, n, k, kg) {
    const { W, x: X, id } = this, { c, t } = v, f0 = c[0], g0 = c[2], l0 = c[4], r0 = c[5], s0 = c[6], z0 = c[7]; for (let m = 0; m < 8; m++) c[m] += (t[m] - c[m]) * (m === 2 ? kg : k);
    const f1 = c[0], L = clamp(c[1], 0, 1), rpm = f1 * 120; W.fill(0); this.blend(W, this.R1, this.I1, -1, rpm, Math.pow(L, .6)); this.blend(W, this.R0, this.I0, id[j % id.length], rpm, Math.pow(1 - L, .6)); if (!v.on) { v.w.set(W); v.on = true; }
    X.fill(0); for (let i = 0; i < W.length; i++) { const w0 = v.w[i], w1 = W[i]; v.w[i] = w1; if (!(w0 < 1e-4 && w1 < 1e-4)) this.read(i, v.ph, w0, w1, f0, f1, n); }
    v.ph += (f0 + f1) * .5 * n / this.sr; if (v.ph > 1e6) v.ph -= 1e6; if (v.col >= 0) { v.f1.add(X, X, n, v.g1); v.f2.add(X, X, n, v.g2); } if (z0 > .002 || c[7] > .002) this.squeal(v.z, j, z0, c[7], n);
    this.out(v.z, 1 - Math.exp(-TAU * Math.min(c[3], .4 * this.sr) / this.sr), A, B, S, n, g0, (c[2] - g0) / n, l0, (c[4] - l0) / n, r0, (c[5] - r0) / n, s0, (c[6] - s0) / n);
  }
  read(i, ph, w, w1, f, f1, n) {
    const d = this.q[i], N = this.n[i], X = this.x, dw = (w1 - w) / n, e = N / this.C[i] / this.sr, df = (f1 - f) / n; let x = (ph - this.o[i]) / this.C[i]; x = (x - Math.floor(x)) * N; if (x >= N) x = 0;
    for (let m = 0; m < n; m++) { const b = x | 0, u = x - b, y0 = d[b], y1 = d[b + 1], y2 = d[b + 2], y3 = d[b + 3]; X[m] += w * (y1 + .5 * u * (y2 - y0 + u * (2 * y0 - 5 * y1 + 4 * y2 - y3 + u * (3 * (y1 - y2) + y3 - y0)))); w += dw; f += df; x += f * e; if (x >= N) x -= N; }
  }
  // tyres of a kart that works hard or slides: two singing bands with flutter, a howl once it goes
  squeal(s, j, z0, z1, n) {
    const { sr, r, x: X } = this; s[11] += n / sr; const D = s[11], w1 = Math.sin(D * 5.1 + j) + .6 * Math.sin(D * 11.7 + 2 * j), sp = 1 + .045 * ((j * 7) % 5 - 2), h1 = 2 * Math.sin(Math.PI * 1640 * sp * (1 + .035 * w1) / sr), h2 = 2 * Math.sin(Math.PI * 2580 * sp * (1 + .03 * w1) / sr), dz = (z1 - z0) / n; s[12] += (Math.exp(1.5 * (r.u() - .5)) * (1 + .4 * Math.sin(D * 163 + 3 * w1)) - s[12]) * .30;
    const vg = s[12], gz = .43 * vg, ho = sst((z1 - .72) / .28) * .16, f = 760 * sp * (1 + .05 * w1) / sr; let a = s[2], b = s[3], e = s[4], h = s[5], q = s[6], z = z0; for (let m = 0; m < n; m++) { q += f; if (q >= 1) q -= 1; const x = r.u() - .5, y = x + (q < f ? 9 * ho * vg : 0); a += h1 * b; b += h1 * (y - a - .14 * b); e += h2 * h; h += h2 * (y - e - .12 * h); X[m] += z * gz * (.42 * b + .26 * h + .10 * x); z += dz; } s[2] = a; s[3] = b; s[4] = e; s[5] = h; s[6] = q;
  }
  out(z, kc, A, B, S, n, g, dg, l, dl, r, dr, s, ds) { const X = this.x; let a = z[0], b = z[1]; for (let m = 0; m < n; m++) { a += (X[m] - a) * kc; b += (a - b) * kc; const o = b * g; A[m] += o * l; B[m] += o * r; S[m] += o * s; g += dg; l += dl; r += dr; s += ds; } z[0] = a + 1e-25; z[1] = b + 1e-25; }
  // when a voice jumps (cut to another camera) the old wave fades out in a few milliseconds instead of breaking off
  seam(o, c, n, kd) { const { la, dc } = this; if (this.pop) dc[c] = la[c] - o[0]; let e = dc[c]; if (e > 1e-7 || e < -1e-7) for (let m = 0; m < n; m++) { o[m] += e; e *= kd; } else e = 0; dc[c] = e; la[c] = o[n - 1]; }
}
if (typeof registerProcessor === 'function') {
  registerProcessor('kart-hits', class extends AudioWorkletProcessor {
    constructor(opt) { super(); this.o = new Impacts(sampleRate, (opt.processorOptions || {}).seed || 91); this.dead = false; this.port.onmessage = ({ data: m }) => { if (m.h) this.o.hit(m.h); else if (m.r) this.o.rub(m.r); else if (m.stop) this.dead = true; }; }
    process(_, out) { this.o.run(out[0][0], out[0][1], out[1][0], out[0][0].length); return !this.dead; }
  });
  registerProcessor('kart-others', class extends AudioWorkletProcessor {
    constructor() { super(); this.o = new OtherKarts(sampleRate); this.dead = false; this.port.onmessage = ({ data: m }) => { if (m.v) this.o.put(m.v); else if (m.loops) this.o.loops(m.loops); else if (m.stop) this.dead = true; }; }
    process(_, out) { this.o.run(out[0][0], out[0][1], out[1][0], out[0][0].length); return !this.dead; }
  });
  registerProcessor('kart-source', class extends AudioWorkletProcessor {
    constructor(opt) { super(); const o = opt.processorOptions || {}; this.core = new KartCore(sampleRate, o.seed || 3, !!o.phone); this.dead = false; if (o.init) { this.core.jump(o.init); this.core.age = -1e12; } if (o.steady) { this.core.steady = true; this.core.ph = 0; this.core.K = 0; this.core.J = 0; } this.port.onmessage = ({ data: m }) => { if (m.a) { this.core.set(m.a, m.dt); if (m.e) for (let i = 0; i < m.e.length; i += 4) this.core.event(m.e[i], m.e[i + 1], m.e[i + 2], m.e[i + 3]); } else if (m.jump) this.core.jump(m.jump); else if (m.stop) this.dead = true; }; }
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
