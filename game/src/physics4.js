// Kart dynamics with four single tyres. Same exports, same Kart, same fields as physics.js (see NOTES.md, section PHYSICS4); everything new is an addition.
//
//   loads     no suspension: weight, forward and sideways load transfer, the frame as a torsion bar between the axles, and the kart's own trick: caster and kingpin
//             lift the frame when the front wheels are turned, the inside rear wheel gets light. Without lock it stays down and the solid axle pushes straight on.
//   tyres     one force per tyre from slip angle and slip ratio together, falling beyond the peak, less friction per newton under more load, relaxation length.
//             The slip is a state (deflection of the carcass), so the same equations hold at top speed, at walking pace, standing still and sliding backwards.
//   rear axle one rotating part with its own speed: engine through a centrifugal clutch, brake, both rear tyres. It can lock, spin up and drag against itself.
//   surface   clean band along the racing line, dust beside it, asphalt, lawn, small steps at the saw cuts of the slabs (same list as the sound uses).
//
// Fixed step 1/960 s, Runge-Kutta 4, deterministic, no allocation while running. Calibrated against the validated single-track model (test/physics4.test.mjs).
import { PAR, WL, WR, Locator, plan, planAt, planH, planIndex, surfaceAt, wrapA, thx, thy, centre, L as planLen } from './track.js';

export const DT = 1 / 960, G = 9.81;
const m = PAR.m, WB = PAR.L, h = PAR.h, Iz = PAR.Iz, MU0 = PAR.mu, Ct = PAR.C, APK = PAR.apk, rho = PAR.rho, CdA = PAR.CdA, crr = PAR.crr, FEB = PAR.Feb, vtop = PAR.vtop, hpw = PAR.hpw, eta = PAR.eta;
export { WB };
export const a = PAR.fr * WB, b = WB - a, MASS = m, VTOP = vtop, MU = MU0;
const Nr0 = m * G * a / WB, Nf0 = m * G * b / WB, FLOCK = MU0 * Nr0 / (1 + MU0 * h / WB), RW = .1397, RATIO = 3900 / (vtop / (2 * Math.PI * RW) * 60), BT = Math.tan(Math.PI / 2 / Ct);
const Dtop = .5 * rho * CdA * vtop * vtop + crr * m * G, VCL = 20.8 / 3.6;     // clutch fully closed above about 21 km/h
export const RPM_PER_MS = 3.6 / .6328 * 60, IDLE = 1450, STALL = 2060;           // measured on the video: 4,580 rpm at 48.3 km/h
export const FLOCKN = FLOCK, FENGBRAKE = FEB;
const clamp = (x, lo, hi) => x < lo ? lo : x > hi ? hi : x, sst = (x, lo, hi) => { const u = clamp((x - lo) / (hi - lo), 0, 1); return u * u * (3 - 2 * u); };

// wheel thrust at full throttle against the surface speed of the driven wheels
export function thrust(u) {
  const v = u < VCL ? VCL : u, rpm = v / vtop * 3900, T = 19.1 - 1.75e-6 * (rpm - 2500) * (rpm - 2500), F = T * RATIO * eta / RW * hpw / 9;
  const vg = .935 * vtop, x = (v - vg) / (vtop - vg), Fg = F * (1 - x) + Dtop * x; return Math.max(-250, Math.min(F, Fg));
}
export const tyre = (al) => Math.sin(Ct * Math.atan(BT * al / APK));              // share of the peak side force at slip angle al

// ------------------------------------------------------------------ numbers of the four-wheel model (metres, newtons, kilograms at the wheel surface, seconds)
export const P4 = {
  tf: 1.05, tr: 1.10,                         // track width, centre to centre of the tyres
  muF: 1.528, muR: 1.480, kN: .0525,           // peak friction of a front / rear tyre at a quarter of the weight; share lost when the load doubles
  pF: .1015, pR: .1197, pX: .250,               // slip at the peak: front, rear sideways, rear lengthways
  pl: .14, px: .49,                           // the loaded tyre needs more slip for its peak: share more slip per quarter of the weight, sideways and lengthways (slip stiffness grows less than the load does)
  cF: 1.507, cR: 1.50,                         // shape of the curve beyond the peak, front and rear: larger = falls away faster
  kc: .0546,                                  // front grip lost at 0.3 rad of lock: caster and kingpin angle stand the wheels on their edge (grows with the square of the angle)
  sF: .13, sR: .15, sX: .12,                  // relaxation lengths
  lam: .457, jack: 417, kphi: 9200,            // share of the roll moment that the rear axle carries; frame twist by the steering (Nm per rad of lock); frame stiffness (Nm/rad)
  wr: 50, zr: .45, tp: .02,                   // rocking on the tyres (rad/s, damping), time constant of the forward load transfer
  mA: 5.1, mE: 7.7, mW: 2.5,                  // rotating masses: axle with wheels, engine through the chain, front wheels
  nC: 1750, vs: 1.0055, vg: .9683,           // clutch shoes begin to grip (rpm); slip of the driven wheels at top speed; axle speed at which the governor begins (share of top speed)
  damp: 600,                                  // damping of the carcass at a standstill (Ns/m per tyre)
  dust: .07, d0: 1.15, d1: 2.7,               // grip lost off the line, from .. to (m from the racing line)
  asph: .97, lawnMu: .45, lawnCr: .11,        // asphalt strip, lawn
  bogT: .50, bogQ: .50, bog0: 3050, bog1: 3400, // engine hesitates when the foot goes down at low revs: delay of the fuel (s; fitted to the six slides in the video, .42 to .65 fit equally well), share of the torque until it has arrived, revs below which it does so fully and above which not at all
  rough: 1,                                   // unevenness 0..1
  tm: .034, tz: .022,                         // caster trail and pneumatic trail (m)
};
export const PEAK = P4.pF;                       // slip angle at which a front tyre pulls hardest (rad)

// ------------------------------------------------------------------ rain. opt.wet or k.wet = 0 (dry) .. 1 (wet through), may change while driving. None of this is measured on these karts (the video is dry):
// "given" = range handed over by the lead, middle taken; "estimate" = simple physics written beside it; "assumption" = my judgement, change it here if the client says it feels wrong
export const WET = {
  mu: .56,                   // peak friction on wet smooth concrete, share of dry. Given: .50 to .62
  c: 1.28,                   // curve shape instead of 1.5: once it slides, a wet tyre keeps 97 % of its peak instead of about 90 %. Given in words (sliding falls less far below the peak)
  slip: 1.15,                // slip at the peak, times this. Given in words (slightly larger slip angle, softer onset)
  line: .10,                 // the rubbered-in line loses this much more than clean concrete. Given: .08 to .12
  l0: .9, l1: 1.9,           // rubber lies up to .. and ends at .. m from the racing line. Assumption: the kart is 1.3 m wide and runs within 30 cm of the line, same band as in the dry (d0, d1)
  rough: .03,                // clean, rougher concrete outside the band is a little better. Assumption
  asph: 1.04,                // old asphalt against smooth concrete: open pores drain. Assumption
  lawn: .55,                 // wet grass against dry grass. Assumption ("very slippery")
  paint: .60,                // painted lines and wet rubber edges against wet concrete. Assumption
  belt: .60,                 // friction of the wet conveyor belt on the tyre walls against dry. Assumption
  film: .0004,               // depth of water on the concrete at 1 (m). Estimate: what stays on smooth concrete in steady rain
  deep: .006,                // depth where puddle() = 1 (m). Estimate
  pool: .40,                 // grip lost where puddle() = 1. Assumption: no aquaplaning at 48 km/h, but no dry contact either
  push: .5 * 1000 * .16 * .7 // N per (m/s)2 and metre of depth for one wheel: half of water density x tyre width x .7. Estimate
};
// The state of the ground wheel by wheel: k.road = a Ground (src/ground.js) or anything with dry, pool and wheel(x, y, out). Film, hollows and snow under every single wheel, all of it as share of the dry grip in the same place, never more than 1.
// Without a road, or while it is dry, nothing of this is worked out and every number stays what it was. "given" = WEATHER.md, section 3 (assumptions of the team, nothing of it is measured)
export const ROAD = {
  soak: .10,                 // dark concrete whose film has gone. Given: .90 left
  f1: .48, f2: .16, full: .4,  // film of u x .4 mm takes f1 u - f2 u2: .1 mm leaves .79, .2 mm .70, .4 mm and more .58. Given: .80, .70, .58
  sheen: .12,                // film (mm) from which rubber is slippery and pores drain (WET.line, WET.rough, WET.asph, WET.lawn, WET.paint count fully)
  curve: .15,                // film (mm) from which the tyre curve is the soft one for rain (WET.c, WET.slip)
  snow: .34, packed: .28, slush: .45, deep: .4,   // loose, pressed, melting snow; from this depth (cm) on the tyre does not feel the concrete any more. Given
  sc: 1.15, ss: 1.5,         // tyre curve on snow: a sliding tyre keeps 97 % and more of its peak, the peak comes at one and a half times the slip. Assumption: slides are long and slow and can be caught
  drag: 20,                  // N per wheel and cm of loose snow; pressed snow a quarter of it, melting snow a third more; the rear wheels run in the tracks of the front ones: half. Given: 60 N at 3 cm
  foot: 1,                   // the brake pedal is measured in what the tyres can hold: the same trigger that just does not lock in the dry does not lock in the rain either. 0 = the pedal presses as hard as in the dry. Judgement: thumbs feel no pedal
};
let pools = null;            // puddle(x, y) -> 0..1, world metres. Set once by whoever draws the puddles; physics and picture then agree
export const setPuddles = (fn) => { pools = fn || null; };
const NREF = m * G / 4, FMAX = thrust(0), KC = FMAX / (STALL * STALL - P4.nC * P4.nC), ACK = .375 / WB;
const REST = .45;               // only this share of the peak slip is elastic deflection of the tyre (gives back about 4 J), the rest has slipped and is gone as soon as the slide eases (below: `g` while unloading; at walking pace always)
const XW = Float64Array.of(a, a, -b, -b);

// ------------------------------------------------------------------ unevenness of the ground: saw cuts between the slabs (metres along the centre line, 20 % skew) and fine roughness, as load factor
export const CUTS = [0, 951, 1925, 2514, 3109, 3860, 4764, 5640, 6659, 7159, 7908, 8568, 9383, 9868, 10529, 11037, 12070, 12877, 13637, 14676, 15354, 16069, 16837, 17331, 17805, 18447, 19254, 20057, 20622, 21265, 22180, 22837, 23570, 24221, 25177, 25822, 26633, 27253, 28170, 28982, 29479, 30372, 31339, 32236, 32796, 33546, 34583, 35536, 36480, 36968, 37509, 38359, 38987, 39556, 40387, 41412, 42042, 43022, 43915, 44778, 45303, 46202, 46947, 47619, 48409, 49457, 50230, 50997, 51571, 52078, 52896, 53574, 54258, 55072, 55865, 56331, 57317, 58199, 58669, 59332, 59993, 60888, 61787, 62614, 63322];
export const SKEW = .2, CLEN = centre.L; const RN = 8192 * 4, RQ = RN / CLEN, ROUGH = new Float32Array(RN + 1);
(() => {
  let s = 12345; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff * 2 - 1; const w = new Float32Array(RN); for (let i = 0; i < RN; i++) w[i] = rnd();
  // two smoothed noises, about 15 cm and 60 cm long
  for (const [n, g] of [[4, .055], [16, .06]]) { let q = 0; for (let i = -n; i < n; i++) q += w[(i + RN) % RN]; const t = new Float32Array(RN); for (let i = 0; i < RN; i++) { t[i] = q / Math.sqrt(2 * n); q += w[(i + n) % RN] - w[(i - n + RN) % RN]; } for (let i = 0; i < RN; i++) ROUGH[i] += g * t[i] * .6; }
  CUTS.forEach((c, k) => { const x = Math.sin(k * 127.1 + 11.7) * 43758.5453, H = x - Math.floor(x), A = (H > .5 ? 1 : -1) * (.07 + .11 * ((H * 7) % 1)), i0 = Math.round(c / 100 * RQ), n = Math.round(.12 * RQ); for (let i = -n; i <= n; i++) { const u = i / n, f = (1 - u * u) * (1 - u * u); ROUGH[(i0 + i + RN) % RN] += A * f; } });
  ROUGH[RN] = ROUGH[0];
})();
const M_ = centre.n, ctx = new Float64Array(M_), cty = new Float64Array(M_); for (let i = 0; i < M_; i++) { const p = (i + M_ - 1) % M_, q = (i + 1) % M_, dx = centre.x[q] - centre.x[p], dy = centre.y[q] - centre.y[p], l = Math.hypot(dx, dy); ctx[i] = dx / l; cty[i] = dy / l; }

// ------------------------------------------------------------------ body outline for contact (kart frame, metres from the centre of gravity)
const H_ = [[.992, 0], [.975, .23], [.915, .42], [.80, .575], [.655, .675], [.10, .685], [-.46, .685], [-.80, .672], [-.955, .56], [-.965, .2]];
const BX = [], BY = []; for (const [x, y] of H_) { BX.push(x); BY.push(y); if (y) { BX.push(x); BY.push(-y); } }
const NB = BX.length, bx = Float64Array.from(BX), by = Float64Array.from(BY), REACH = 1.16;
export const OUTLINE = { x: bx, y: by, n: NB };
// at a standstill the belt in front of the tyres gives way: without this a kart that has come to rest against the wall stays there with full throttle (the pressed tyres hold it stronger than the clutch pulls)
export const belt = (v) => (v = v < 0 ? -v : v) > 2 ? 1 : .03 + .485 * v;
export const MU_WALL = .45, WWALL = 21, LWALL = 1.1;                      // belt friction; stiffness of the tyres (rad/s); 1 / fastest speed at which they push back (s/m)

// Which wall points can a kart touch when it is at centre-line point c? Mostly the 14 before and after the nearest one; where the wall makes a pocket (right-hand side at 611 m of the centre line) up to 60
const reach = (W) => {
  const n = W.n, lo = new Int16Array(M_).fill(-14), hi = new Int16Array(M_).fill(14); let c = 0; { let b = 1e18; for (let i = 0; i < M_; i++) { const d = (centre.x[i] - W.x[0]) ** 2 + (centre.y[i] - W.y[0]) ** 2; if (d < b) { b = d; c = i; } } }
  for (let j = 0; j < n; j++) {
    let b = 1e18, q = c; for (let k = -45; k <= 45; k++) { const i = (c + k + M_) % M_, d = (centre.x[i] - W.x[j]) ** 2 + (centre.y[i] - W.y[j]) ** 2; if (d < b) { b = d; q = i; } } c = q;
    for (let k = -8; k <= 8; k++) { const i = (c + k + M_) % M_; let d = j - W.map[i]; d -= n * Math.round(d / n); if (Math.abs(d) < 200) { if (d - 4 < lo[i]) lo[i] = d - 4; if (d + 4 > hi[i]) hi[i] = d + 4; } }
  } return { lo, hi };
};
const REL = reach(WL), RER = reach(WR);

// internal state x: 0 u, 1 v, 2 yaw rate, 3 surface speed of the rear axle, 4 engine speed (as surface speed), 5..8 sideways slip of the four carcasses (fl fr rl rr), 9 10 lengthways slip rl rr, 11 roll moment, 12 its rate, 13 load moved to the rear axle
const NX = 14;

export class Kart {
  constructor(opt = {}) {
    this.yd = opt.yard || null; this.pz = 0; this.cap = 1;      // the pits (yard.js): pz = 1 in the pits, cap = share of the throttle that the limiter lets through
    this.par = Object.assign({}, P4, opt.p4 || null); this.live = Object.assign({ bF: 0, bR: 0 }, this.par); this.wet_ = 0; this.pool = new Float64Array(4); this.wX = 0; this.wM = 0; this.z = new Float64Array(9); this.q = new Float64Array(9); this.x = new Float64Array(NX); this.xs = new Float64Array(NX); this.xq = new Float64Array(NX); this.k1 = new Float64Array(9); this.k2 = new Float64Array(9); this.k3 = new Float64Array(9); this.k4 = new Float64Array(9); /* k2..k4: not used here, physics.js has them */ this.e1 = new Float64Array(NX); this.e2 = new Float64Array(NX); this.e3 = new Float64Array(NX); this.e4 = new Float64Array(NX); this.ze = new Float64Array(5).fill(NaN); this.d1 = new Float64Array(NX); this.d2 = new Float64Array(NX); this.qs = { y: new Float64Array(3), f: new Float64Array(3), g: new Float64Array(3), J: new Float64Array(9), ok: 0, lock: 0, near: false, u: 0, v: 0, r: 0, s: 0, b: 0, t: 0, w: 0, m: 0 };
    this.o = new Float64Array(16);                         // af, ar, Fx, Yf, Yr, Nf, Nr, lock, axBody, ayBody, D, capR
    this.N = new Float64Array(4); this.FX = new Float64Array(4); this.FY = new Float64Array(4); this.mu4 = new Float64Array(4).fill(1); this.lb = new Float64Array(4).fill(1); this.S4 = new Float64Array(4); this.cS = Float64Array.of(1, 1); this.sS = new Float64Array(2); this.yw = Float64Array.of(this.par.tf / 2, -this.par.tf / 2, this.par.tr / 2, -this.par.tr / 2);
    this.jk = 0; this.cam = 1; this.at = 0; this.fuel = 0; this.lean = 0; this.fb = 0; this.sg = 1; this.shut = 1; this.sc = 1; this.over = 0; this.w4_ = [0, 1, 2, 3].map(() => ({ slip: 0, angle: 0, ratio: 0, load: 0, lift: 0, spin: 0, slide: 0, speed: 0, wet: 0, grip: 1, fx: 0, fy: 0, film: 0, pool: 0, snow: 0 })); this.wheelA = new Float64Array(4); this.steerTorque = 0;
    this.loc = new Locator(); this.cmd = { steer: 0, thr: 0, brk: 0 }; this.grip = opt.grip || 1; this.steerRate = opt.steerRate || 4; this.steerLag = opt.steerLag || .03;
    this.m = opt.mass || m; const qm = this.m / m; this.Iz = Iz + .07 * (this.m - m); this.nr0 = Nr0 * qm; this.nf0 = Nf0 * qm; this.cd = 1;      // weight of kart and driver, share of the air drag (slipstream)
    this.muF = 1; this.muR = 1; this.crF = 0; this.crR = 0; this.t = 0; this.steps = 0;
    this.prev = new Float64Array(9); this.rpm = IDLE; this.wsR = 0; this.spin = new Float64Array(4); this.spinPrev = new Float64Array(4);
    this.hit = 0; this.hitX = 0; this.hitY = 0; this.hitN = 0; this.jx = 0; this.jy = 0; this.jw = 0; this.scrape = 0; this.contact = 0; this.contactSide = 0; this.nHits = 0;
    this.roll = 0; this.pitch = 0; this.rollV = 0; this.pitchV = 0; this.axf = 0; this.ayf = 0; this.walls = opt.walls !== false; this.muW = opt.muW ?? MU_WALL; this.wW = opt.wW ?? WWALL; this.lW = opt.lW ?? LWALL; this.touch = new Uint8Array(2 * NB); this.any = new Uint8Array(2); this.dent = { x: 0, y: 0, nx: 1, ny: 0, d: 0, v: 0 }; this.nC = 0; this.nT = 0; this.fnow = 0; this.dDeep = 0; this.dX = 0; this.dY = 0; this.dNx = 1; this.dNy = 0; this.tHit = -9; this.fy = opt.fy ?? .3; this.rev = 0; this.lawn = 0;
    this.road = opt.road || null; this.off = 0; this.damp = 0; this.foot = 1; this.sX = 0; this.sM = 0; this.film = new Float64Array(4); this.snow = new Float64Array(4); this.sh = new Float64Array(4); this.uo = { film: 0, pool: 0, snow: 0, packed: 0, soak: 0, slush: 0 };      // off = 1 while the ground is not dry, damp = how wet belt and wheels are then; foot: ROAD; sX, sM = drag of the snow
    this.tune(clamp(opt.wet || 0, 0, 1)); this.reset(0, 0);
  }
  // tyre numbers for the present wetness
  tune(w) {
    const p = this.par, q = this.live, f = 1 + (WET.mu - 1) * w, s = 1 + (WET.slip - 1) * w; this.wet_ = w; q.muF = p.muF * f; q.muR = p.muR * f; q.pF = p.pF * s; q.pR = p.pR * s; q.pX = p.pX * s; q.cF = p.cF + (WET.c - p.cF) * w; q.cR = p.cR + (WET.c - p.cR) * w; q.bF = Math.tan(Math.PI / 2 / q.cF); q.bR = Math.tan(Math.PI / 2 / q.cR); q.sF = p.sF * s; q.sR = p.sR * s; q.sX = p.sX * s;
  }
  get wet() { return this.wet_; }
  set wet(w) { this.tune(clamp(+w || 0, 0, 1)); this.surface(1); }
  // put the kart on the plan line at s, optional sideways offset (+ = left) and speed; speed<0 means: the plan's speed there
  reset(s, v = -1, off = 0) {
    const i = planIndex(s), z = this.z, x = planAt(plan.x, s), y = planAt(plan.y, s), hd = planH(s), tx = plan.tx[i], ty = plan.ty[i]; const sp = v < 0 ? planAt(plan.v, s) : v;
    // planAt interpolates x and y across the lap end correctly because node 0 follows node N-1
    z[0] = x - ty * off; z[1] = y + tx * off; z[2] = hd; z[3] = sp; const f = v < 0 ? 1 : 0; z[4] = f * planAt(plan.vy, s); z[5] = f * planAt(plan.r, s); z[6] = f * planSteer(s); z[7] = f * planAt(plan.thr, s); z[8] = f * planAt(plan.brk, s);
    this.after();
  }
  place(x, y, hd, v = 0) { const z = this.z; z.fill(0); z[0] = x; z[1] = y; z[2] = hd; z[3] = v; this.after(); }
  after() {
    const z = this.z; this.loc.reset(z[0], z[1]); this.prev.set(z); this.hit = 0; this.scrape = 0; this.contact = 0; this.roll = this.pitch = this.rollV = this.pitchV = 0; this.axf = 0; this.ayf = z[3] * z[5]; if (this.yd) this.yd.put(this);
    this.surface(1); this.lb.fill(1); this.cmd.steer = z[6]; this.cmd.thr = z[7]; this.cmd.brk = z[8]; this.settle(); this.spinPrev.set(this.spin);
  }
  // tyres, axle, engine and loads as they are in a steady state with the present motion and pedals
  settle() {
    const z = this.z, x = this.x, q = this.xq; this.qs.ok = this.qs.lock = 0; this.deriv(z, this.k1, z[6], z[7], z[8]); x.set(q); x[12] = 0; const w = x[3] * RPM_PER_MS, bite = IDLE + (STALL - IDLE) * z[7]; this.shut = w > STALL ? 1 : 0; x[4] = w > bite ? x[3] : bite / RPM_PER_MS; this.sc = 1; this.fuel = z[7]; this.lean = 0; this.wsR = x[3]; this.rpm = x[4] * RPM_PER_MS; this.keep();
  }

  // ---------------------------------------------------------------- engine and clutch, forces at the wheel surface
  engine(ve, at) {
    const p = this.par, n = ve * RPM_PER_MS, fe = FEB * sst(n, IDLE, 2000), v = ve / p.vs, w = (v < VCL ? VCL : v) * (3900 / vtop) - 2500; let F = (19.1 - 1.75e-6 * w * w) * (RATIO * eta / RW * hpw / 9); const y = v - p.vg * vtop;
    if (y > 0) { const e = Dtop - F; F += e * y / ((1 - p.vg) * vtop); if (F < -250) F = -250; }              // governor: works on the revs, and in a bend the axle turns as fast as the outside wheel, not as the middle of the kart
    let f = at * (F + fe) - fe; if (n < IDLE) f += (IDLE - n) * .4; return f;
  }
  // Bogging down: when the foot goes down at low revs the air is there at once, the fuel comes later (no accelerator pump in such an engine), and a lean engine pulls only half as hard. Seen in the video after all three slides
  // that ended below 3,100 rpm (0.35 m/s2 for about 0.6 s, also straight on without any side force, then full pull); after the two that ended above 3,380 rpm it pulls at once. That it is the engine and not a gentle foot is my reading.
  // At walking pace the clutch slips, the engine revs up freely and clears at once: no hesitation (no measurement there), so pulling away and driving out of the grass are not affected
  feed(th) {
    const p = this.par; let f = this.fuel; if (th <= f) f = th; else { const n = this.x[4] * RPM_PER_MS, T = p.bogT * sst(n, STALL, STALL + 400) * (1 - sst(n, p.bog0, p.bog1)); f = T > DT ? f + (th - f) * DT / T : th; } this.fuel = f;
    this.lean = th > .02 ? 1 - sst(f / th, .70, .95) : 0; return th * (1 - (1 - p.bogQ) * this.lean);
  }
  grab(ve) { const n = ve * RPM_PER_MS, c = KC * (n * n - this.par.nC * this.par.nC); return c > 0 ? c : 0; }       // what the clutch shoes can carry

  // ---------------------------------------------------------------- the equations of motion
  rhs(X, D) {
    const p = this.live, Cf = p.cF, Cr = p.cR, Bf = p.bF, Br = p.bR, M = this.m, N = this.N, FX = this.FX, FY = this.FY, S4 = this.S4, mu = this.mu4, lb = this.lb, yw = this.yw, u = X[0], v = X[1], r = X[2], wa = X[3], ve = X[4];
    // --- loads: axles, then left and right. What an axle cannot carry because a wheel is in the air goes to the other axle through the frame
    let dF = X[13], Nr = this.nr0 + dF, Nf = this.nf0 - dF; if (Nf < 40) { Nr -= 40 - Nf; Nf = 40; } else if (Nr < 40) { Nf -= 40 - Nr; Nr = 40; }
    const cr = .5 * Nr * p.tr, cf = .5 * Nf * p.tf; let Mr = p.lam * X[11] + this.jk, Mf = (1 - p.lam) * X[11] - this.jk, ov = 0;
    if (Mr > cr) { ov = Mr - cr; Mf += ov; Mr = cr; } else if (Mr < -cr) { ov = Mr + cr; Mf += ov; Mr = -cr; }
    if (Mf > cf) { Mr += Mf - cf; Mf = cf; if (Mr > cr) Mr = cr; } else if (Mf < -cf) { Mr += Mf + cf; Mf = -cf; if (Mr < -cr) Mr = -cr; }
    this.over = ov; const ef = Mf / p.tf, er = Mr / p.tr; N[0] = (.5 * Nf - ef) * lb[0]; N[1] = (.5 * Nf + ef) * lb[1]; N[2] = (.5 * Nr - er) * lb[2]; N[3] = (.5 * Nr + er) * lb[3];
    const kN = p.kN / NREF, k0 = 1 + p.kN, kP = p.pl / NREF, p0 = 1 - p.pl, kX = p.px / NREF, x0 = 1 - p.px; let Fx = 0, Fy = 0, Mz = 0, S = 0;
    // --- front tyres: roll freely, turned by the steering
    { const vy = v + a * r, iS = 1 / p.sF, iP = 1 / p.pF, mF = p.muF * this.cam;
      for (let i = 0; i < 2; i++) {
        const vx = u - r * yw[i], c = this.cS[i], s = this.sS[i], px = vx * c + vy * s, py = vy * c - vx * s, V2 = px * px + py * py, V = Math.sqrt(V2), z = X[5 + i], n = N[i], q = z * iP / (p0 + kP * n), e = q < 0 ? -q : q; let d = -(py + V * z) * iS; if (e > REST) { const g = d * z < 0 ? (V < 1 ? REST + .55 * V : 1) : V < 1 ? REST + 2.5 * V : 1e9; if (e > g) d -= 100 * z * (1 - g / e); } D[5 + i] = d;
        const g = e < 1e-5 ? Cf * Bf : Math.sin(Cf * Math.atan(Bf * e)) / e, Y = mF * mu[i] * (k0 - kN * n) * n * g * q - p.damp * n / NREF * py / (1 + 4 * V2), fx = -Y * s, fy = Y * c;
        FY[i] = Y; S4[i] = e; Fx += fx; Fy += fy; Mz += a * fy - yw[i] * fx;
      } }
    // --- rear tyres: both turn with the axle, whatever the road under them does
    { const vy = v - b * r, iS = 1 / p.sR, iX = 1 / p.sX, iP = 1 / p.pR, iQ = 1 / p.pX, aw = wa < 0 ? -wa : wa;
      for (let i = 2; i < 4; i++) {
        const vx = u - r * yw[i], V2 = vx * vx + vy * vy, V = Math.sqrt(V2), Vn = V > aw ? V : aw, zy = X[5 + i], zx = X[7 + i], n = N[i], w = 1 / (x0 + kX * n), qy = zy * iP / (p0 + kP * n), qx = zx * iQ * w, e = Math.sqrt(qx * qx + qy * qy), sx = vx - wa; const dy = -(vy + Vn * zy) * iS, dx = -(sx + Vn * zx) * iX; let c = 0; if (e > REST) { const g = dy * qy * (p0 + kP * n) + dx * qx / w < 0 ? (Vn < 1 ? REST + .55 * Vn : 1) : Vn < 1 ? REST + 2.5 * Vn : 1e9; if (e > g) c = 100 * (1 - g / e); } D[5 + i] = dy - c * zy; D[7 + i] = dx - c * zx;
        let g = p.muR * mu[i] * (k0 - kN * n) * n * (e < 1e-5 ? Cr * Br : Math.sin(Cr * Math.atan(Br * e)) / e), hx = qx; if (e > 1) { const c = e > 3.5 ? 1 : sst(e, 1, 3.5); hx = zx * w * (iQ + (iP - iQ) * c); g *= e / Math.sqrt(hx * hx + qy * qy); }      // a sliding tyre pushes straight against the way it slides
        const d = p.damp * n / NREF / (1 + 4 * V2), fx = g * hx - d * sx, fy = g * qy - d * vy;
        FX[i] = fx; FY[i] = fy; S4[i] = e; S += fx; Fy += fy; Mz += -b * fy - yw[i] * fx;
      } Fx += S; }
    // --- body
    const dir = clamp(u * 3.3333, -1, 1), Da = .5 * rho * CdA * this.cd * u * (u < 0 ? -u : u), Rr = (crr * M * G + this.crF * this.nf0 + this.crR * this.nr0) * dir, hold = this.rev && Fx > 0 ? (Fx < 1600 ? Fx : 1600) : 0; Fx -= Rr; let ex = Fx - Da; if (this.wX > 0) { const q = u * (u < 0 ? -u : u); ex -= this.wX * q; Mz += this.wM * q; } if (this.sX > 0) { ex -= this.sX * dir; Mz += this.sM * dir; } if (this.rev) ex -= 330 * clamp((u + 1.25) * 2.5, 0, 1) + hold * clamp((u + 1.6) * 2.5, 0, 1);      // rolled back by hand after a nose-in stop; whoever does that lifts the scrubbing tyres a little (hold), so it goes as well with the wheel turned
    D[0] = (ex + M * r * v) / (M + p.mW); D[1] = Fy / M - r * u; D[2] = Mz / this.Iz; this.Fx_ = Fx; this.Fy_ = Fy; this.Dr = Da + Rr;
    // --- rear axle and engine
    const fe = this.engine(ve, this.at), B = this.fb; let f, I;
    if (this.shut === 1) { f = fe - S; I = p.mA + p.mE; } else if (this.shut === 2) { const q = IDLE + (STALL - IDLE) * this.at, n = wa * RPM_PER_MS; let e = n > q ? fe : this.engine(q / RPM_PER_MS, this.at); const c = -this.grab(wa); if (e < c) e = c; f = e - S; I = p.mA + p.mE * sst(n, q - 150, q + 150); } else { const c = this.sc * this.grab(ve); D[4] = (fe - c) / p.mE; f = c - S; I = p.mA; }
    if (B > 0) { if (this.sg === 0) f = f > B ? f - B : f < -B ? f + B : 0; else f -= this.sg * B; }
    D[3] = f / I; if (this.shut) D[4] = D[3];
    // --- rocking of the kart on its tyres, forward load transfer
    D[11] = X[12]; D[12] = p.wr * p.wr * (h * Fy - X[11]) - 2 * p.zr * p.wr * X[12]; D[13] = (Fx * h / WB - X[13]) / p.tp;
  }
  // front wheels: Ackermann, left and right; twist of the frame by the lock
  lockTo(de) { const t = Math.tan(de), e = ACK * t, tl = t / (1 - e), tr = t / (1 + e), cl = 1 / Math.sqrt(1 + tl * tl), cr = 1 / Math.sqrt(1 + tr * tr); this.cS[0] = cl; this.sS[0] = tl * cl; this.cS[1] = cr; this.sS[1] = tr * cr; this.jk = this.par.jack * de; const c = de * de * (this.par.kc / .09); this.cam = c > .3 ? .7 : 1 - c; }
  brake(ab) { let q = ab * ab * ab; q *= q; return FLOCK * ab * (.99 + .36 * q * q) * this.m / m * this.foot; }              // linear in the pedal up to about 85 %, a third more than the tyres can take at full pedal: that locks the axle at once

  // Steady-state form of the same equations for a nine-number state (as in physics.js): what are the accelerations if tyres, axle speed and loads have settled? For line planners and tests.
  // Unknown are axle speed, roll moment and forward load transfer (y): Newton with a kept slope matrix, started from the last answer when the question is nearly the same.
  // If that fails (tyre near its peak, wheel in the air) the axle speed is bracketed, starting from free rolling: the first balance found is the one a driver would meet, none = axle locked.
  deriv(z, d, dc, tc, bc) {
    const X = this.xq, D = this.d2, Q = this.qs, y = Q.y, u = z[3], v = z[4], r = z[5], ab = z[8], sg = this.sg, sh = this.shut, at = this.at, fb = this.fb; this.lockTo(z[6]); this.at = z[7]; this.fb = this.brake(ab); this.shut = 2; const V0 = Math.sqrt(u * u + (v - b * r) * (v - b * r));
    if (V0 < .05) { X.fill(0); X[0] = u; X[1] = v; X[2] = r; D.fill(0); this.sg = 0; this.rhs(X, D); Q.ok = 0; }
    else {
      this.sg = u < -.05 ? -1 : 1; X[0] = u; X[1] = v; X[2] = r; X[12] = 0; for (let i = 0; i < 2; i++) { const vx = u - r * this.yw[i], vy = v + a * r, c = this.cS[i], s = this.sS[i], px = vx * c + vy * s, py = vy * c - vx * s, V = Math.sqrt(px * px + py * py); X[5 + i] = -py / (V > .05 ? V : .05); }
      const near = (Q.ok || Q.lock) && Math.abs(u - Q.u) + Math.abs(v - Q.v) + Math.abs(r - Q.r) + 4 * Math.abs(z[6] - Q.s) + Math.abs(ab - Q.b) + Math.abs(z[7] - Q.t) < .05 && this.wet_ === Q.w && this.mu4[0] === Q.m; if (!near) { y[0] = u; y[1] = h * this.m * r * u; y[2] = 0; Q.ok = Q.lock = 0; } Q.near = near;
      if (Q.lock || !this.newton(y, Math.max(V0, 1), Q.ok)) this.bracket(y, V0); Q.u = u; Q.v = v; Q.r = r; Q.s = z[6]; Q.b = ab; Q.t = z[7]; Q.w = this.wet_; Q.m = this.mu4[0];
    }
    d[0] = u * Math.cos(z[2]) - v * Math.sin(z[2]); d[1] = u * Math.sin(z[2]) + v * Math.cos(z[2]); d[2] = r; d[3] = D[0]; d[4] = D[1]; d[5] = D[2];
    d[6] = clamp((dc - z[6]) / this.steerLag, -this.steerRate, this.steerRate); d[7] = clamp((tc - z[7]) / .04, -1 / .12, 1 / .30); d[8] = clamp((bc - ab) / .04, -1 / .22, 1 / .18);
    this.report(z, X, D); this.sg = sg; this.shut = sh; this.at = at; this.fb = fb;
  }
  // forces with axle speed wa, roll moment L and load transfer P; what is left over goes to Q.f
  still(wa, L, P) {
    const X = this.xq, D = this.d2, f = this.qs.f, u = X[0], r = X[2], vy = X[1] - b * r, aw = wa < 0 ? -wa : wa; X[3] = X[4] = wa; X[11] = L; X[13] = P;
    for (let i = 2; i < 4; i++) { const vx = u - r * this.yw[i], V = Math.sqrt(vx * vx + vy * vy); let n = V > aw ? V : aw; if (n < .05) n = .05; X[5 + i] = -vy / n; X[7 + i] = (wa - vx) / n; }
    this.rhs(X, D); f[0] = D[3] - D[0]; f[1] = h * this.Fy_ - L; f[2] = this.Fx_ * h / WB - P;
  }
  newton(y, V, have) {
    const Q = this.qs, f = Q.f, J = Q.J, g = Q.g; let fresh = false, last = 1e9; this.still(y[0], y[1], y[2]);
    for (let it = 0; it < 14; it++) {
      const e = Math.abs(f[0]) + 2e-3 * (Math.abs(f[1]) + Math.abs(f[2])); if (e < 2e-9) { Q.ok = 1; return true; }
      if (!have || e > .25 * last && !fresh) {                    // slope matrix, inverted
        const e0 = f[0], e1 = f[1], e2 = f[2], hw = 1e-5 * V; g[0] = e0; g[1] = e1; g[2] = e2; this.still(y[0] + hw, y[1], y[2]); const a0 = (f[0] - e0) / hw, a3 = (f[1] - e1) / hw, a6 = (f[2] - e2) / hw; this.still(y[0], y[1] + .01, y[2]); const a1 = (f[0] - e0) * 100, a4 = (f[1] - e1) * 100, a7 = (f[2] - e2) * 100; this.still(y[0], y[1], y[2] + .01); const a2 = (f[0] - e0) * 100, a5 = (f[1] - e1) * 100, a8 = (f[2] - e2) * 100;
        const c0 = a4 * a8 - a5 * a7, c1 = a5 * a6 - a3 * a8, c2 = a3 * a7 - a4 * a6, q = a0 * c0 + a1 * c1 + a2 * c2; if (!(a0 < 0) || !(Math.abs(q) > 1e-9)) break;      // slope of the wrong sign: beyond the peak of the tyre
        J[0] = c0 / q; J[1] = (a2 * a7 - a1 * a8) / q; J[2] = (a1 * a5 - a2 * a4) / q; J[3] = c1 / q; J[4] = (a0 * a8 - a2 * a6) / q; J[5] = (a2 * a3 - a0 * a5) / q; J[6] = c2 / q; J[7] = (a1 * a6 - a0 * a7) / q; J[8] = (a0 * a4 - a1 * a3) / q; f[0] = e0; f[1] = e1; f[2] = e2; have = 1; fresh = true;
      } else fresh = false; last = e;
      let w = J[0] * f[0] + J[1] * f[1] + J[2] * f[2]; const mx = .06 * V, k = w > mx ? mx / w : w < -mx ? -mx / w : 1; y[0] -= k * w; const l = J[3] * f[0] + J[4] * f[1] + J[5] * f[2], p = J[6] * f[0] + J[7] * f[1] + J[8] * f[2]; y[1] -= k * l; y[2] -= k * p; if (y[0] * this.sg <= 0) break; this.still(y[0], y[1], y[2]);
    } Q.ok = 0; return false;
  }
  // loads for a given axle speed, then the balance of the axle
  axle(w, y, tol) { const f = this.qs.f; let L = y[1], P = y[2]; for (let i = 0; i < 30; i++) { this.still(w, L, P); if (Math.abs(f[1]) + Math.abs(f[2]) < tol) break; const k = i < 8 ? .9 : .5; L += k * f[1]; P += k * f[2]; } y[1] = L; y[2] = P; return f[0]; }
  bracket(y, V0) {
    const X = this.xq, Q = this.qs, g = this.sg, V = V0 > .5 ? V0 : .5; if (Q.lock && Q.near) { this.axle(0, y, 1e-7); y[0] = 0; return; } Q.lock = 0; let w0 = X[0]; y[1] = h * this.m * X[2] * X[0]; y[2] = 0; let f0 = this.axle(w0, y, .05); const up = f0 > 0 ? 1 : -1; let w1 = w0, f1 = f0;
    for (let i = 0; ; i++) { w0 = w1; f0 = f1; w1 = w0 + up * V * (i < 10 ? .03 : .12); if (w1 * g <= 0) { this.axle(0, y, 1e-7); y[0] = 0; Q.lock = 1; return; } f1 = this.axle(w1, y, .05); if (f1 * f0 <= 0) break; if (i > 40) { y[0] = w1; return; } }
    y[0] = w1 - f1 * (w1 - w0) / (f1 - f0); if (this.newton(y, V, 0) && (y[0] - w0) * (y[0] - w1) <= 0) return;
    for (let i = 0; i < 50; i++) { let w = w1 - f1 * (w1 - w0) / (f1 - f0); if (i % 3 === 2 || !((w - w0) * (w - w1) < 0)) w = .5 * (w0 + w1); const e = this.axle(w, y, 1e-7); y[0] = w; if (Math.abs(e) < 1e-9 || Math.abs(w1 - w0) < 1e-11 * V) return; if (e * f1 <= 0) { w0 = w1; f0 = f1; } else f0 *= .5; w1 = w; f1 = e; }
  }
  // axle values in the order physics.js uses
  report(z, X, D) {
    const o = this.o, N = this.N, FX = this.FX, FY = this.FY, p = this.live, u = z[3], v = z[4], r = z[5], ex = .8, au = u < 0 ? -u : u, de = z[6], c = Math.cos(de), s = Math.sin(de), vf = v + a * r, fx = u * c + vf * s, fy = vf * c - u * s, vr = v - b * r;
    o[0] = -Math.atan2(fy, (fx < 0 ? -fx : fx) > ex ? (fx < 0 ? -fx : fx) : ex); o[1] = -Math.atan2(vr, au > ex ? au : ex); o[2] = FX[2] + FX[3]; o[3] = FY[0] + FY[1]; o[4] = FY[2] + FY[3]; o[5] = N[0] + N[1]; o[6] = N[2] + N[3];
    const wa = X[3]; o[7] = z[8] > .02 && au > .4 ? sst(1 - wa / u, .15, .75) : 0; o[8] = D[0] - r * v; o[9] = D[1] + r * u; o[10] = this.Dr; o[11] = Math.sqrt(Math.max((p.muR * o[6]) * (p.muR * o[6]) - o[2] * o[2], 1));
  }

  step() {
    const z = this.z, { x, xs, e1, e2, e3, e4, k1, cmd, ze } = this, dt = DT; if (z[0] !== ze[0] || z[1] !== ze[1] || z[6] !== ze[2] || z[7] !== ze[3] || z[8] !== ze[4]) this.settle();       // somebody has put the kart somewhere else or changed the pedals by hand (pushes change only the speeds)
    this.prev.set(z); this.spinPrev.set(this.spin);
    let dc = clamp(cmd.steer, -.55, .55), bc = clamp(cmd.brk, 0, 1), tc = bc > .02 ? 0 : clamp(cmd.thr, 0, 1);                     // the kart cuts drive while the brake is pressed
    if ((this.steps & 3) === 0) this.surface(); if (this.par.rough) this.ground();
    // --- hands and feet: first-order lag with a fastest rate; the mean over the step goes into the equations
    const d0 = z[6], t0 = z[7], b0 = z[8]; z[6] += clamp((dc - d0) * (dt / this.steerLag), -this.steerRate * dt, this.steerRate * dt); z[7] = clamp(t0 + clamp((tc - t0) * (dt / .04), -dt / .12, dt / .30), 0, 1); z[8] = clamp(b0 + clamp((bc - b0) * (dt / .04), -dt / .22, dt / .18), 0, 1);
    this.lockTo(.5 * (d0 + z[6])); this.at = this.feed(.5 * (t0 + z[7]) * this.cap); const ab = .5 * (b0 + z[8]); this.fb = ab > .002 ? this.brake(ab) : 0; const w0 = x[3]; this.sg = w0 > 0 ? 1 : w0 < 0 ? -1 : 0;
    // --- clutch: do the shoes hold?
    if (this.shut) { const need = this.engine(x[4], this.at) - this.par.mE * e1[4]; if ((need < 0 ? -need : need) > this.grab(x[4])) { this.shut = 0; this.sc = need > 0 ? 1 : -1; } } else if (x[4] !== x[3]) this.sc = x[4] > x[3] ? 1 : -1;
    x[0] = z[3]; x[1] = z[4]; x[2] = z[5]; const u0 = x[0], v0 = x[1], r0 = x[2];
    this.rhs(x, e1); for (let i = 0; i < NX; i++) xs[i] = x[i] + .5 * dt * e1[i];
    this.rhs(xs, e2); for (let i = 0; i < NX; i++) xs[i] = x[i] + .5 * dt * e2[i];
    this.rhs(xs, e3); for (let i = 0; i < NX; i++) xs[i] = x[i] + dt * e3[i];
    this.rhs(xs, e4); for (let i = 0; i < NX; i++) x[i] += dt / 6 * (e1[i] + 2 * e2[i] + 2 * e3[i] + e4[i]);
    // --- the brake stops the axle, it does not turn it backwards; clutch shoes and drum at the same speed: closed
    if (this.fb > 0 && x[3] * w0 < 0) { x[3] = 0; if (this.shut) { this.shut = 0; this.sc = -1; } }
    if (!this.shut && (x[4] - x[3]) * this.sc <= 0 && this.grab(x[4]) > 0) { const p = this.par, w = (p.mA * x[3] + p.mE * x[4]) / (p.mA + p.mE); x[3] = x[4] = w; this.shut = 1; }
    // --- path
    const ra = .5 * (r0 + x[2]), hm = z[2] + .5 * dt * ra, c = Math.cos(hm), s = Math.sin(hm), ua = .5 * (u0 + x[0]), va = .5 * (v0 + x[1]); z[0] += dt * (ua * c - va * s); z[1] += dt * (ua * s + va * c); z[2] += dt * ra; z[3] = x[0]; z[4] = x[1]; z[5] = x[2];
    const ax = e1[0] - r0 * v0, ay = e1[1] + r0 * u0; this.report(z, x, e4); const o = this.o; o[8] = ax; o[9] = ay; k1[0] = u0 * c - v0 * s; k1[1] = u0 * s + v0 * c; k1[2] = r0; k1[3] = e1[0]; k1[4] = e1[1]; k1[5] = e1[2]; k1[6] = (z[6] - d0) / dt; k1[7] = (z[7] - t0) / dt; k1[8] = (z[8] - b0) / dt;
    if (this.pz) this.yd.walk(this); else { this.loc.update(z[0], z[1]); if (this.yd) this.yd.door(this); } this.contact = 0; if (this.walls) this.collide(); this.keep();
    this.after1(ax, ay, o[7]); this.t += dt; this.steps++;
  }
  keep() { const z = this.z, e = this.ze; e[0] = z[0]; e[1] = z[1]; e[2] = z[6]; e[3] = z[7]; e[4] = z[8]; }

  // ---------------------------------------------------------------- the ground under each wheel
  surface(now = 0) {
    const R = this.road; if (R && !(R.dry && !(R.pool > 0))) return this.under(R, now); if (this.off) this.dryOut(); if (this.pz) return this.yd.ground(this, now);
    const p = this.par, L = this.loc, z = this.z, i = L.i, hx = Math.cos(z[2]), hy = Math.sin(z[2]), c = hx * thx[i] + hy * thy[i], s = hy * thx[i] - hx * thy[i], mu = this.mu4, g = this.grip, open = L.over > -1.6, W = this.wet_, P = this.pool, wet = W > 0; let l = 0, lf = 0, lr = 0, mf = 0, mr = 0, X = 0, M = 0;
    for (let w = 0; w < 4; w++) {
      const off = XW[w] * s + this.yw[w] * c, e = L.e + off; let k = this.gripAt(e), q = 0; if (open) { const n = L.n + off, A = surfaceAt(L.c, n + .07), B = surfaceAt(L.c, n - .07); q = ((A === 2) + (B === 2)) / 2; const h = ((A === 1) + (B === 1)) / 2, r = ((A === 3) + (B === 3)) / 2; k = (h * p.asph * (1 + (WET.asph - 1) * W) + r * (1 + (WET.paint - 1) * W) + (1 - h - q - r)) * k + q * p.lawnMu * (1 + (WET.lawn - 1) * W); }
      if (wet) { const f = pools ? clamp(pools(z[0] + XW[w] * hx - this.yw[w] * hy, z[1] + XW[w] * hy + this.yw[w] * hx), 0, 1) : 0; P[w] = f; k *= 1 - WET.pool * f; const d = WET.push * (WET.film * W + WET.deep * f) * (w < 2 ? 1 : .5); X += d; M += this.yw[w] * d; } else P[w] = 0;        // the rear wheels run in the track that the front wheels have cleared
      mu[w] += (g * k - mu[w]) * (now ? 1 : .35); l += q; if (w < 2) { lf += q; mf += k; } else { lr += q; mr += k; }
    }
    this.lawn = l / 4; this.crF = p.lawnCr * lf / 2; this.crR = p.lawnCr * lr / 2; this.muF = mf / 2; this.muR = mr / 2; this.wX = X; this.wM = M;
  }
  // the same with the state of the ground wheel by wheel. All of it goes into mu4 (share of the grip on the clean dry line); the numbers of the tyre keep their dry size and only the curve gets softer, front and rear for themselves
  under(R, now) {
    const p = this.par, L = this.loc, z = this.z, i = L.i, hx = Math.cos(z[2]), hy = Math.sin(z[2]), c = hx * thx[i] + hy * thy[i], s = hy * thx[i] - hx * thy[i], mu = this.mu4, g = this.grip, open = L.over > -1.6, P = this.pool, o = this.uo, T = ROAD, F = this.film, S = this.snow, C = this.sh, m4 = this.m / m; let l = 0, lf = 0, lr = 0, mf = 0, mr = 0, X = 0, M = 0, Q = 0, N = 0, f0 = 0, f1 = 0, s0 = 0, s1 = 0, D = 0;
    if (!this.off) { this.off = 1; if (this.wet_ > 0) this.tune(0); } this.wet_ = 0;
    for (let w = 0; w < 4; w++) {
      const off = XW[w] * s + this.yw[w] * c, e = L.e + off, d = e < 0 ? -e : e; R.wheel(z[0] + XW[w] * hx - this.yw[w] * hy, z[1] + XW[w] * hy + this.yw[w] * hx, o); const fi = o.film, sn = o.snow, u = fi < T.full ? fi / T.full : 1, k0 = o.soak + fi * 20, da = k0 < 1 ? k0 : 1, W = fi < T.sheen ? fi / T.sheen : 1, r = 1 - sst(d, WET.l0, WET.l1); let q = 0;
      // concrete: dust is gone when it is damp, the rubbered line is the slippery part as soon as water stands on it
      let k = (1 - p.dust * (1 - da) * sst(d, p.d0, p.d1)) * (1 - T.soak * o.soak - u * (T.f1 - T.f2 * u)) * (1 + W * (WET.rough * (1 - r) - WET.line * r));
      if (open) { const n = L.n + off, A = surfaceAt(L.c, n + .07), B = surfaceAt(L.c, n - .07), h = ((A === 1) + (B === 1)) / 2, t = ((A === 3) + (B === 3)) / 2; q = ((A === 2) + (B === 2)) / 2; k = (h * p.asph * (1 + (WET.asph - 1) * W) + t * (1 + (WET.paint - 1) * W) + (1 - h - q - t)) * k + q * p.lawnMu * (1 + (WET.lawn - 1) * da); }
      k *= 1 - WET.pool * o.pool; const y = w < 2 ? 1 : .5, dr = WET.push * (fi * .001 + WET.deep * o.pool) * y; X += dr; M += this.yw[w] * dr; let b = 0;
      // snow: the deeper, the less the concrete below counts
      if (sn > 0) { b = sst(sn, 0, T.deep); let t = T.snow + (T.packed - T.snow) * o.packed; t += (T.slush - t) * o.slush; if (t < k) k += (t - k) * b; const f = T.drag * sn * (1 - .75 * o.packed) * (1 + .33 * o.slush) * y * m4; Q += f; N += this.yw[w] * f; }
      F[w] = fi; S[w] = sn; P[w] = o.pool; D += .25 * da; const cw = fi < T.curve ? fi / T.curve : 1; if (w < 2) { f0 += .5 * cw; s0 += .5 * b; } else { f1 += .5 * cw; s1 += .5 * b; }
      mu[w] += (g * k - mu[w]) * (now ? 1 : .35); l += q; if (w < 2) { lf += q; mf += k; } else { lr += q; mr += k; }
    }
    this.lawn = l / 4; this.crF = p.lawnCr * lf / 2; this.crR = p.lawnCr * lr / 2; this.muF = mf / 2; this.muR = mr / 2; this.wX = X; this.wM = M; this.sX = Q; this.sM = N; this.damp = D;
    const ft = 1 - T.foot * (1 - (mr < 2 ? mr / 2 : 1)); this.foot += (ft - this.foot) * (now ? 1 : .35);
    if (now || Math.abs(f0 - C[0]) + Math.abs(f1 - C[1]) + Math.abs(s0 - C[2]) + Math.abs(s1 - C[3]) > .004) { C[0] = f0; C[1] = f1; C[2] = s0; C[3] = s1; this.curve(f0, f1, s0, s1); }
  }
  // tyre curve for film (a, b) and snow (c, d), 0 .. 1, front and rear; peak friction stays the dry one
  curve(a, b, c, d) {
    const p = this.par, q = this.live, T = ROAD, sf = (1 + (WET.slip - 1) * a) * (1 - c) + T.ss * c, sr = (1 + (WET.slip - 1) * b) * (1 - d) + T.ss * d; q.pF = p.pF * sf; q.pR = p.pR * sr; q.pX = p.pX * sr; q.sF = p.sF * sf; q.sR = p.sR * sr; q.sX = p.sX * sr;
    q.cF = p.cF + (WET.c - p.cF) * a; q.cF += (T.sc - q.cF) * c; q.cR = p.cR + (WET.c - p.cR) * b; q.cR += (T.sc - q.cR) * d; q.bF = Math.tan(Math.PI / 2 / q.cF); q.bR = Math.tan(Math.PI / 2 / q.cR);
  }
  dryOut() { this.off = 0; this.damp = 0; this.foot = 1; this.sX = this.sM = 0; this.film.fill(0); this.snow.fill(0); this.sh.fill(0); this.tune(this.wet_); }
  // how much of the dry grip there is now (0..1, mean of the four wheels), and how much more slip the front tyres need for their peak (1 .. 1.5). Exactly 1 on a dry track: gripAngle(u, k.grip * k.hold), PEAK * k.late
  get hold() { const M = this.mu4; if (!this.off) return this.wet_ > 0 ? 1 + (WET.mu - 1) * this.wet_ : 1; const h = (M[0] + M[1] + M[2] + M[3]) / (4 * this.grip); return h < 1 ? h : 1; }
  get late() { return this.live.pF / this.par.pF; }
  // grip of the concrete at a distance from the racing line (m), 1 = clean and dry on the line; tyre and depth of water are separate. For planners: k.mu4.fill(k.gripAt(e)) before k.deriv
  gripAt(e) { const p = this.par, d = e < 0 ? -e : e, W = this.wet_, k = 1 - p.dust * (1 - W) * sst(d, p.d0, p.d1); if (W === 0) return k; const r = sst(d, WET.l0, WET.l1); return k * (1 + W * (WET.rough * r - WET.line * (1 - r))); }
  ground() {
    const L = this.loc, z = this.z, j = L.c, pz = this.pz, hx = Math.cos(z[2]), hy = Math.sin(z[2]), tx = pz ? 0 : ctx[j], ty = pz ? 1 : cty[j], c = hx * tx + hy * ty, s = hy * tx - hx * ty, cs = pz ? z[1] + 100 : L.cs, n = pz ? -z[0] : L.n, lb = this.lb, k = this.par.rough * (1 + 1.5 * this.lawn);
    for (let w = 0; w < 4; w++) { const X = XW[w], Y = this.yw[w]; let q = (cs + X * c - Y * s + SKEW * (n + X * s + Y * c)) * RQ; if (q < 0) q += RN; else if (q >= RN) q -= RN; const i = q | 0, f = q - i, R = i >= 0 && i < RN ? ROUGH[i] + (ROUGH[i + 1] - ROUGH[i]) * f : 0; lb[w] = 1 + k * R; }
  }

  // everything that follows from the motion: engine speed, wheels, body
  after1(ax, ay, lock) {
    const z = this.z, dt = DT, x = this.x, p = this.par; void lock; this.wsR = x[3]; this.rpm = x[4] * RPM_PER_MS;
    const sp = this.spin, vy = z[4] + a * z[5], W = this.wheelA; W[0] = Math.atan2(this.sS[0], this.cS[0]); W[1] = Math.atan2(this.sS[1], this.cS[1]); for (let i = 0; i < 2; i++) sp[i] += ((z[3] - z[5] * this.yw[i]) * this.cS[i] + vy * this.sS[i]) / .130 * dt; sp[2] += x[3] / .140 * dt; sp[3] = sp[2];
    // --- what the road does to the steering wheel (Nm at the rim's axis, + = turns it to the left): side force behind the kingpin, less when the front slides; the pneumatic trail is gone at the peak
    const t0 = this.S4[0] < 1 ? p.tz * (1 - this.S4[0]) : 0, t1 = this.S4[1] < 1 ? p.tz * (1 - this.S4[1]) : 0; this.steerTorque += (-(this.FY[0] * (p.tm + t0) + this.FY[1] * (p.tm + t1)) / 4 - .3 * this.jk * .1 - this.steerTorque) * dt / .006;
    // --- body: the frame flexes a little (no springs on a kart)
    this.axf += (ax - this.axf) * dt / .02; this.ayf += (ay - this.ayf) * dt / .02;
    const rt = .020 * clamp(this.ayf / 9.81 / 1.38, -1.3, 1.3), pt = -.0045 * clamp(this.axf, -12, 6), w2 = 2100, zt = 2 * .45 * 45.8; this.rollV += (w2 * (rt - this.roll) - zt * this.rollV) * dt; this.roll += this.rollV * dt; this.pitchV += (w2 * (pt - this.pitch) - zt * this.pitchV) * dt; this.pitch += this.pitchV * dt;
  }
  // the kart is led along a path (pits) instead of driven: same follow-up as a normal step
  carry(x, y, hd, u, r, de, ax, thr, brk) {
    const z = this.z, X = this.x; this.prev.set(z); this.spinPrev.set(this.spin); z[0] = x; z[1] = y; z[2] = hd; z[3] = u; z[4] = b * r; z[5] = r; z[6] += clamp(de - z[6], -2.5 * DT, 2.5 * DT); z[7] += clamp(thr - z[7], -DT / .12, DT / .30); z[8] += clamp(brk - z[8], -DT / .22, DT / .18); this.o[0] = this.o[1] = this.o[7] = 0; this.contact = 0; this.lawn = 0; this.lockTo(z[6]);
    X[3] = u; const wr = Math.abs(u) * RPM_PER_MS, bite = IDLE + (STALL - IDLE) * z[7], tgt = wr > bite ? wr : bite; X[4] += (tgt / RPM_PER_MS - X[4]) * DT / (wr > bite ? .03 : .12); X[0] = u; X[1] = z[4]; X[2] = r; for (let i = 5; i < 11; i++) X[i] = 0; X[11] = h * this.m * u * r; X[12] = 0; X[13] = this.m * ax * h / WB; this.shut = wr > STALL ? 1 : 0; this.FY.fill(0); this.FX.fill(0); this.S4.fill(0); this.keep();
    this.after1(ax, u * r, 0); this.t += DT; this.steps++;
  }

  // Tyre walls: rows of tyres behind a smooth conveyor belt. They give way (3 cm in a brush, 10 cm at 15 km/h, about 25 cm head-on at top speed), swallow
  // nearly all of the energy and push the kart back at walking pace: force = stiffness x depth x (1 + closing speed x LWALL), plus belt friction.
  collide() {
    const c = this.loc.c, D = this.dent; this.fnow = 0; this.nT = this.nC; this.nC = 0; this.dDeep_ = 0; if (this.pz) this.yd.hit(this); else { this.side(WL, c, 0); this.side(WR, c, NB); if (this.yd) this.yd.hit(this, true); }
    // the dent for the picture: follows the kart while it pushes, swings back afterwards
    if (this.fnow > 0) { D.v = (this.dDeep - D.d) / DT; if (D.v > 6) D.v = 6; else if (D.v < -3) D.v = -3; D.d = this.dDeep; D.x = this.dX; D.y = this.dY; D.nx = this.dNx; D.ny = this.dNy; } else if (D.d !== 0 || D.v !== 0) { D.v += (-420 * D.d - 14 * D.v) * DT; D.d += D.v * DT; if (Math.abs(D.d) < 2e-4 && Math.abs(D.v) < 4e-3) D.d = D.v = 0; }
  }
  side(W, c, off) {
    const m = this.m, Iz = this.Iz;
    const z = this.z, n = W.n, j0 = W.map[c], x0 = z[0], y0 = z[1], T = this.touch, Q = off ? RER : REL, lo = Q.lo[c], hi = Q.hi[c], deepW = hi - lo > 40; let near = 1e9;                      // quick test with the centre
    if (deepW) { for (let k = lo; k <= hi; k += 2) { const j = (j0 + k + n) % n, dx = x0 - W.x[j], dy = y0 - W.y[j], d = dx * dx + dy * dy; if (d < near) near = d; } near = Math.sqrt(near) - .2; }
    else for (let k = -6; k <= 6; k += 2) { const j = (j0 + k + n) % n, d = (x0 - W.x[j]) * W.nx[j] + (y0 - W.y[j]) * W.ny[j]; if (d < near) near = d; } if (near > REACH + .25) { if (this.any[off ? 1 : 0]) { T.fill(0, off, off + NB); this.any[off ? 1 : 0] = 0; } return; }
    const hx = Math.cos(z[2]), hy = Math.sin(z[2]), share = 1 / Math.sqrt(this.nT > 1 ? this.nT : 1); let ppx = 0, ppy = 0, deep = 0, stop = 0; this.any[off ? 1 : 0] = 1;
    for (let i = 0; i < NB; i++) {
      const rx = bx[i] * hx - by[i] * hy, ry = bx[i] * hy + by[i] * hx, px = z[0] + rx, py = z[1] + ry; let best = 1e9, bj = -1, bu = 0, bqx = 0, bqy = 0;
      for (let k = lo; k <= hi; k++) {
        const j = (j0 + k + n) % n, ax = px - W.x[j], ay = py - W.y[j]; let u = ax * W.tx[j] + ay * W.ty[j]; u = u < 0 ? 0 : u > W.len_[j] ? W.len_[j] : u; const qx = ax - u * W.tx[j], qy = ay - u * W.ty[j], d = qx * qx + qy * qy; if (d < best) { best = d; bj = j; bu = u; bqx = qx; bqy = qy; }
      }
      let nx = W.nx[bj], ny = W.ny[bj]; if (bu <= 0 || bu >= W.len_[bj]) { const j2 = bu <= 0 ? (bj + n - 1) % n : (bj + 1) % n; nx += W.nx[j2]; ny += W.ny[j2]; const l = Math.hypot(nx, ny); nx /= l; ny /= l; }
      if (bqx * nx + bqy * ny > 0) { T[off + i] = 0; continue; } const pen = Math.sqrt(best), soft = W.open[bj];             // soft: the edge of play on the lawn, not a wall
      const vx = z[3] * hx - z[4] * hy - z[5] * ry, vy = z[3] * hy + z[4] * hx + z[5] * rx, vn = vx * nx + vy * ny, rn = rx * ny - ry * nx, me = 1 / (1 / m + rn * rn / Iz);
      if (!T[off + i]) { T[off + i] = 1; if (!soft && vn < 0) { if (-vn > this.hitN) { this.hitN = -vn; this.hitX = bx[i]; this.hitY = by[i]; } if (vn < -.8 && this.t - this.tHit > .3) { this.nHits++; this.tHit = this.t; } } }
      const w = soft ? 6 : this.wW, jn = me * share * w * w * pen * (1 - (soft ? .8 : this.lW) * vn) * DT; if (jn <= 0) { this.nC++; continue; }
      const tx = -ny, ty = nx, rt = rx * ty - ry * tx, vt = vx * tx + vy * ty; let jt = -vt / (1 / m + rt * rt / Iz) * .5; const lim = (soft ? .6 : this.muW * (1 + (WET.belt - 1) * (this.wet_ + this.damp)) * belt(vt)) * jn; jt = jt < -lim ? -lim : jt > lim ? lim : jt;
      const Jx = jn * nx + jt * tx, Jy = jn * ny + jt * ty, dvx = Jx / m, dvy = Jy / m, du = dvx * hx + dvy * hy, dv = -dvx * hy + dvy * hx, dw = (rn * jn + this.fy * rt * jt) / Iz; z[3] += du; z[4] += dv; z[5] += dw; this.jx += du; this.jy += dv; this.jw += dw;
      this.nC++; this.contact = 1; this.contactSide = W.side; const f = jn / m / DT; if (!soft) { this.fnow += f; this.scrape = Math.max(this.scrape, clamp(Math.abs(vt) / 6, 0, 1) * clamp(f / 2.5, .15, 1)); }
      if (pen > deep) { deep = pen; stop = soft; ppx = nx; ppy = ny; if (!soft) { this.dDeep = pen; this.dX = px + nx * pen; this.dY = py + ny * pen; this.dNx = nx; this.dNy = ny; } }
    }
    if (deep > (stop ? .8 : .36)) { const k = deep - (stop ? .8 : .36); z[0] += ppx * k; z[1] += ppy * k; const vx = z[3] * hx - z[4] * hy, vy = z[3] * hy + z[4] * hx, vn = vx * ppx + vy * ppy; if (vn < 0) { const ax = -vn * ppx, ay = -vn * ppy; z[3] += ax * hx + ay * hy; z[4] += -ax * hy + ay * hx; } }       // end stop, never reached at kart speeds
  }
  // values for one rendered frame; clears the per-frame maxima
  frame() { this.hit = clamp(this.hitN / 4.5, 0, 1); this.hitN = 0; const s = this.scrape; this.scrape = 0; return s; }

  get v() { return Math.hypot(this.z[3], this.z[4]); }
  get lock() { return this.o[7]; }
  get slipF() { const S = this.S4, N = this.N; return Math.min(1.5, (S[0] * N[0] + S[1] * N[1]) / (N[0] + N[1] + 1e-9)) * clamp(Math.hypot(this.z[3], this.z[4]) / 2, 0, 1); }
  get slipR() { const S = this.S4, N = this.N; return Math.min(1.5, (S[2] * N[2] + S[3] * N[3]) / (N[2] + N[3] + 1e-9)) * clamp(Math.hypot(this.z[3], this.z[4]) / 2, 0, 1); }
  get clutch() { return this.shut ? 1 : clamp(this.grab(this.x[4]) / (FMAX * 1.02), 0, .99); }                       // 0 open, 1 closed
  // foot down but the engine cannot pull: it has swallowed itself at low revs, or the clutch slips with the revs at the bite. 0..1
  get bog() { const c = this.shut ? 0 : 1 - sst(this.x[3] * RPM_PER_MS, STALL - 150, STALL + 250); return this.z[7] * (c > this.lean ? c : this.lean); }
  // the four tyres for sound, smoke, marks and picture: order front left, front right, rear left, rear right (one object per wheel, always the same ones)
  get w4() {
    const z = this.z, x = this.x, W = this.w4_, p = this.par, u = z[3], v = z[4], r = z[5];
    for (let i = 0; i < 4; i++) {
      const q = W[i], f = i < 2, vx = u - r * this.yw[i], vy = v + XW[i] * r, c = f ? this.cS[i] : 1, s = f ? this.sS[i] : 0, px = vx * c + vy * s, py = vy * c - vx * s, V = Math.hypot(px, py), w = f ? px : x[3];
      q.slip = this.S4[i]; q.angle = V > .3 ? Math.atan2(-py, Math.abs(px)) : 0; q.ratio = f ? 0 : clamp((w - px) / Math.max(Math.abs(px), Math.abs(w), .5), -1, 1); q.slide = Math.hypot(py, w - px); q.load = this.N[i]; q.spin = this.spin[i]; q.grip = this.mu4[i]; q.speed = Math.abs(w); q.wet = this.wet_ > 0 ? Math.min(1, .25 * this.wet_ + .75 * this.pool[i]) : this.off ? Math.min(1, .625 * this.film[i] + .75 * this.pool[i]) : 0; q.film = this.film[i]; q.pool = this.off ? this.pool[i] : 0; q.snow = this.snow[i]; q.fx = f ? 0 : this.FX[i]; q.fy = this.FY[i];
      q.lift = i === 2 && this.over > 0 || i === 3 && this.over < 0 ? Math.min(.03, Math.abs(this.over) / p.kphi * p.tr) : 0;
    } return W;
  }
}

// ------------------------------------------------------------------ wheel angle that keeps this kart on the plan line: the plan's own angle comes from the single-track model, this is the difference, learned by
// driving the line (work/phys4/ilc.mjs), one value per metre, 0.1 mrad. For everything that steers by the plan (demo, ghost, simulated person); must be learned again when P4 changes
const DSTEER = [0, -1, -1, 0, 0, 1, 1, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -1, -2, -2, -3, -4, -5, -8, -10, -14, -21, -34, -53, -79, -111, -146, -179, -210, -238, -259, -267, -264, -254, -238, -218, -196, -176, -161, -154, -154, -161, -168, -171, -173, -178, -189, -204, -216, -224, -229, -231, -227, -218, -207, -195, -181, -163, -141, -115, -89, -66, -46, -29, -17, -11, -10, -12, -15, -15, -13, -8, -3, 2, 7, 11, 16, 22, 34, 52, 74, 99, 124, 149, 175, 199, 219, 228, 218, 187, 144, 104, 75, 54, 36, 19, 7, 1, -1, -1, 0, 0, 0, 2, 10, 34, 80, 147, 218, 273, 305, 310, 292, 257, 210, 156, 103, 56, 20, -3, -17, -24, -25, -23, -18, -13, -7, -3, 1, 4, 6, 7, 7, 7, 7, 6, 6, 5, 4, 2, 1, 1, 1, 3, 4, 6, 8, 10, 13, 15, 14, 9, 3, -3, -8, -10, -11, -12, -15, -22, -33, -49, -73, -105, -138, -169, -195, -215, -222, -214, -192, -161, -122, -79, -38, -4, 23, 40, 52, 59, 67, 77, 94, 112, 121, 107, 75, 38, 14, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, -6, -20, -54, -114, -198, -288, -365, -410, -418, -393, -346, -287, -223, -159, -102, -58, -25, -3, 11, 17, 17, 13, 8, 3, -2, -6, -9, -10, -10, -9, -7, -5, -3, -1, 1, 2, 4, 4, 5, 5, 5, 5, 5, 5, 6, 8, 10, 12, 13, 15, 22, 40, 64, 80, 76, 55, 30, 12, 3, 0, -1, -1, -1, 0, 0, 0, 0, 0, 0, 0, 2, 9, 31, 75, 140, 216, 286, 333, 347, 329, 286, 232, 173, 111, 54, 7, -24, -39, -43, -40, -33, -24, -15, -6, 0, 5, 8, 9, 9, 8, 7, 5, 3, 1, -1, -2, -3, -3, -3, -3, -3, -3, -2, -2, -1, -1, -1, -1, -1, -1, -2, -3, -5, -8, -12, -15, -20, -29, -43, -58, -66, -61, -43, -21, -3, 6, 8, 6, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, -1, -5, -20, -58, -123, -210, -298, -361, -382, -362, -306, -228, -139, -54, 15, 67, 109, 151, 195, 240, 280, 308, 321, 323, 315, 301, 279, 246, 201, 144, 80, 16, -43, -99, -158, -219, -273, -311, -332, -340, -335, -320, -296, -264, -223, -178, -132, -90, -51, -18, 5, 17, 20, 17, 11, 3, -4, -10, -14, -16, -16, -14, -12, -9, -6, -3, 0, 2, 3, 4, 4, 5, 4, 4, 3, 2, 1, -1, -2, -3, -3, -2, 0, 1, 1, 1, 2, 3, 4, 4, 5, 5, 6, 7, 7, 7, 5, 3, 2, 0, -1, -3, -5, -6, -7, -8, -8, -8, -8, -8, -10, -14, -20, -23, -23, -20, -17, -13, -9, -6, -4, -1, 2, 3, 3, 3, 4, 6, 6, 6, 5, 4, 4, 4, 3, 3, 3, 2, 2, 2, 2, 3, 3, 3, 3, 1, 0, -2, -3, -4, -4, -5, -6, -8, -9, -11, -14, -18, -21, -19, -12, -2, 7, 14, 24, 38, 60, 90, 127, 170, 212, 250, 279, 298, 305, 299, 275, 225, 151, 75, 22, -3, -10, -10, -7, -4, -3, -2, -2, -2, -5, -16, -37, -70, -114, -162, -207, -248, -279, -297, -294, -273, -239, -201, -161, -120, -80, -45, -17, 3, 14, 18, 17, 12, 6, 0, -4, -7, -9, -10, -9, -8, -6, -4, -2, -1];
export const planSteer = (s) => { const n = DSTEER.length, q = s / planLen * n, i0 = Math.floor(q), u = q - i0, i = ((i0 % n) + n) % n; return planAt(plan.steer, s) + (DSTEER[i] + (DSTEER[(i + 1) % n] - DSTEER[i]) * u) * 1e-4; };

// ------------------------------------------------------------------ steering wheel angle for a given stick position
// Front slip at the peak needs this road-wheel angle in a steady corner: Ackermann part (shrinks with speed squared) + slip difference front to rear
export function gripAngle(u, grip = 1) { const v = Math.max(u, 3.2), R = v * v / (1.30 * grip * G); return Math.min(.50, WB / R + .062 + .02 * clamp((v - 8) / 5, 0, 1)); }
export { clamp, sst, planLen as LAPLEN, wrapA };
