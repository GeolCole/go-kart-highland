// Driving help: keeps the kart off the tyres, lifts and brakes before the corners, catches slides. Off for everybody until he switches it on, kept per driver name.
// It changes the commands of the person (k.cmd) after Input.command(): less throttle, more brake, a wheel angle nearer to the line. The kart itself stays the same, so nobody becomes faster than the kart is.
// At the end: the softer tyre walls (Rub), a setting of its own. Hook: input.help = (k, input) => assist.apply(k, input). Plug: extras.js. Rules are tested in test/assist.test.mjs, with beginners' hands in test/clumsy.mjs
import { plan, planAt, planH, L, wrapA, WL, WR } from './track.js';
import { Kart, DT, a as LF, b as LR, PEAK, MU_WALL, gripAngle, clamp, sst } from './phys.js'; import * as PH from './phys.js';
import { B, M, DS } from './lines.js';
const turn = PH.planSteer || ((s) => planAt(plan.steer, s));                          // wheel angle on the plan line with the physics in use

// ================================================================ levels
export const STEPS = ['Off', 'Light', 'Medium', 'Strong'];
// tyre walls: a setting of its own. What stands beside a lap in the lists: "Medium", "Soft walls", "Bumpers", "Medium, bumpers"; '' = plain simulation
export const WALLS = ['Real', 'Soft', 'Bumpers'], aided = (r) => { const h = r && STEPS[r.help || 0], a = r && r.help ? h : '', w = ['', 'Soft walls', 'Bumpers'][r && r.walls || 0] || ''; return a && w ? `${a}, ${w.toLowerCase()}` : a || w; };
export const OFF = { steer: 0, brake: 0, slide: 0 };
export const SETS = [OFF, { steer: 0, brake: 1, slide: 1 }, { steer: 2, brake: 2, slide: 1 }, { steer: 3, brake: 3, slide: 1 }];       // the simple choice: one word for everything
export const SETTEXT = ['You do everything yourself. The full brake trigger locks the rear wheels, like the real pedal.', 'Catches slides and brakes when you are much too fast.', 'You steer, the kart brakes for the corners and stays off the tyres.', 'Just hold the throttle, the kart finds its way. You can still steer.'];
export const BRAKETEXT = 'The brake trigger stops at 60 %, so the wheels do not lock.';          // for every level except Off, also for an own mix. The limit itself is in input.js (input.help set = 60 %)
const lv = (x, n) => Number.isInteger(x) && x > 0 ? Math.min(x, n) : 0;
export const clean = (h) => ({ steer: lv(h && h.steer, 3), brake: lv(h && h.brake, 3), slide: lv(h && h.slide, 1) });
export const level = (h) => h ? Math.max(h.steer, h.brake, h.slide) : 0;              // 0 = none; goes into the lap as `help`
export const setOf = (h) => SETS.findIndex(q => q.steer === h.steer && q.brake === h.brake && q.slide === h.slide);   // -1 = own mix

// ================================================================ what this kart can do, measured once with the physics in use: side force on the plan line (held for 8 m), slowing down without throttle and with 20 % brake (m/s2)
let CAN = null; export const can = () => {
  if (CAN) return CAN; let side = 0; for (let s = 0; s < L; s++) { let a = 0; for (let j = -4; j <= 4; j++) a += Math.abs(planAt(plan.v, s + j) * planAt(plan.r, s + j)) / 9; side = Math.max(side, a); }
  const slow = (b) => { const k = new Kart({ walls: false }), c = k.cmd; k.reset(4, 12.5); const go = (n) => { for (let i = 0; i < n; i++) { c.steer = 0; c.thr = 0; c.brk = b; k.step(); } return k.z[3]; }, v = go(200); return (v - go(200)) / (200 * DT); }; return CAN = { side, lift: slow(0), brk: slow(.2) };
};
// ================================================================ speeds: how fast may the kart be at every metre, so that it still gets round the next corner
const N = Math.round(L), H = L / N, BRK = [null, { f: 1.03, lift: 0, brk: 1.2 }, { f: .92, lift: 1.25, brk: 1.05 }, { f: .81, lift: 1.15, brk: .95 }];       // f = share of the possible corner speed; lift, brk = how much of can() is counted on (tyres in a corner slow the kart as well)
function tables(q) {
  const C = can(), side = .94 * C.side, top = new Float64Array(N), lift = new Float64Array(N), brk = new Float64Array(N); for (let i = 0; i < N; i++) { const s = i * H, v = planAt(plan.v, s), a = Math.abs(v * planAt(plan.r, s)); top[i] = lift[i] = brk[i] = Math.min(17, q.f * v * Math.sqrt(Math.max(1, side / Math.max(a, .1)))); }
  for (let j = 2 * N - 1; j >= 0; j--) { const i = j % N, n = (i + 1) % N; lift[i] = q.lift ? Math.min(top[i], Math.sqrt(lift[n] ** 2 + 2 * q.lift * C.lift * H)) : 99; brk[i] = Math.min(top[i], Math.sqrt(brk[n] ** 2 + 2 * q.brk * C.brk * H)); } return { top, lift, brk };
}
const TB = []; const table = (n) => TB[n] || (TB[n] = tables(BRK[n]));
export const speedAt = (n, s, kind = 'brk') => { const x = (((s % L) + L) % L) / H, i = Math.floor(x) % N, t = table(n)[kind]; return t[i] + (t[(i + 1) % N] - t[i]) * (x - Math.floor(x)); };

// ================================================================ the line of the help: the plan line touches the tyres at the corner points, the help keeps `room` m away from them on both sides
const ROOM = .38, FAN = .06, SAFE = (() => {
  const wide = (a, f) => { const q = new Float64Array(M), n = Math.round(5 / DS); for (let i = 0; i < M; i++) { let x = a[i]; for (let j = -n; j <= n; j++) x = f(x, a[(i + j + M) % M]); q[i] = x; } return q; }, soft = (a) => { const q = new Float64Array(M), n = Math.round(4 / DS); for (let i = 0; i < M; i++) { let x = 0, w = 0; for (let j = -n; j <= n; j++) { const g = 1 + Math.cos(Math.PI * j / (n + 1)); x += g * a[(i + j + M) % M]; w += g; } q[i] = x / w; } return q; };
  // a kart cannot jump sideways: the strip gets narrow early enough that it can follow (FAN = metres sideways per metre of road)
  const fan = (a, m) => { const q = a.slice(); for (let j = 2 * M - 1; j >= 0; j--) { const i = j % M, n = (i + 1) % M; q[i] = m > 0 ? Math.min(q[i], q[n] + FAN * DS) : Math.max(q[i], q[n] - FAN * DS); } return q; };
  const lo = soft(fan(soft(wide(B.lo, Math.max)), -1)).map(x => x + ROOM), hi = soft(fan(soft(wide(B.hi, Math.min)), 1)).map(x => x - ROOM), slope = (a) => a.map((_, i) => (a[(i + 1) % M] - a[(i - 1 + M) % M]) / (2 * DS)); for (let i = 0; i < M; i++) if (lo[i] > hi[i]) lo[i] = hi[i] = (lo[i] + hi[i]) / 2; return { lo, hi, dl: slope(lo), dh: slope(hi) };
})();
// where the help wants the kart at s when it is e beside the plan line and may choose within +-c: [place, slope]
export function aim(s, e, c) { const g = Math.round((((s % L) + L) % L) / DS) % M, x = clamp(e, -c, c); return x < SAFE.lo[g] ? [SAFE.lo[g], SAFE.dl[g]] : x > SAFE.hi[g] ? [SAFE.hi[g], SAFE.dh[g]] : [x, 0]; }

// ================================================================ looking ahead: how near does the kart get to the tyres in the next second and a half?
const at = (A, s) => A[Math.round((((s % L) + L) % L) / DS) % M], SIDE = (u) => 11.2 + .36 * (clamp(u, 6, 13.4) - 8), ANG = .11;                                            // side force in a held corner (m/s2); largest angle at which the help goes back to its line
const yawOf = (d, u) => { const r = .82 * u * d, q = Math.abs(r) * u / SIDE(u); return r / Math.pow(1 + q ** 7, 1 / 7); };                                                  // yaw rate that a wheel angle gives, measured with this kart
// the wheel stays at d for t1 seconds, then the kart is steered back to the line of the help as hard as the tyres allow. e, p = place beside and angle to the plan line, r = yaw rate, u = speed. Returns the smallest distance on the way (m, negative = touches)
export function edge(s, e, p, r, u, d, t1, c) {
  let m = 9; const h = .08, a = 1 - Math.exp(-h / .06), top = SIDE(u) / u; for (let t = 0; t < 1.6; t += h) {
    const rl = planAt(plan.r, s) / planAt(plan.v, s) * u; let w; if (t < t1) w = yawOf(d, u); else { const [et, es] = aim(s + .12 * u, e, c); w = clamp(rl + 6 * (clamp(-.17 * (e - et), -ANG, ANG) + es - p), -top, top); }
    r += (w - r) * a; p += (r - rl) * h; e += u * Math.sin(p) * h; s += u * h; const q = Math.min(e - at(B.lo, s), at(B.hi, s) - e); if (q < m) m = q;
  } return m;
}

// ================================================================ tyre walls: Real | Soft | Bumpers, a setting of its own. Real: this class is not used and the walls are what they are.
// Soft: the belt is slippery and the kart slides along instead of being turned round, a brush costs about a tenth of the speed; straight into the tyres still stops it.
// Bumpers, for children, like the ones in a bowling lane: the wall turns the kart back along the track in the driving direction, it keeps most of its speed and always rolls on.
// Nobody gains by it: while the kart touches the tyres and just afterwards it is held below what the racing line allows at that place (cap). All of this is measured in test/walls.test.mjs
// One Rub for each kart, step(k) before every k.step(); free() gives the kart back as it was. It uses nothing but the kart and counted steps, so the same thing happens on every screen of an online race. save() / load(): what it knows, as numbers
const SOFT = { mu: .08, cap: .90, hold: .30, lead: 0, gain: 7, turn: 2.2 }, BUMP = { mu: .03, cap: .85, hold: .45, lead: .10, gain: 6, turn: 2.8 }, KEEP = .965, ROLL = 3.5, HARD = .6, SLOW = 1;     // SLOW = so long after the last touch the kart stays below the cap (s); lead = angle at which the kart leaves the wall; turn = fastest turning (rad/s); HARD = from this angle on it is a hit, not a brush
const middle = (k, d) => { const s = k.loc.s + d, i = Math.round((((s % L) + L) % L) / DS) % M, e = (B.lo[i] + B.hi[i]) / 2, h = planH(s); return Math.atan2(planAt(plan.y, s) + Math.cos(h) * e - k.z[1], planAt(plan.x, s) - Math.sin(h) * e - k.z[0]); };       // direction to the middle of the road, d metres ahead
export class Rub {
  constructor(mode = 1) { this.mode = mode; this.k = null; this.load([0, 0, 0, 0, 0, 0, 1, 0, 1]); }
  free() { if (this.k) { this.k.muW = MU_WALL; this.k.soft = 0; } this.k = null; this.tc = this.ts = this.vp = 0; }
  save() { return [this.tc, this.ts, this.tr, this.v0, this.vp, this.a0, this.tx, this.ty, this.S]; } load(a) { [this.tc, this.ts, this.tr, this.v0, this.vp, this.a0, this.tx, this.ty, this.S] = a; }
  // which way along the wall (tx, ty), and on which side of that direction the road lies (S = 1: left)
  along(k, m) {
    const z = k.z, D = k.dent; let nx = D.nx, ny = D.ny; if (!(k.fnow > 0)) { const W = k.contactSide > 0 ? WL : WR, j0 = W.map[k.loc.c]; let b = 1e9; for (let q = -16; q <= 16; q++) { const j = (j0 + q + W.n) % W.n, d = (z[0] - W.x[j]) ** 2 + (z[1] - W.y[j]) ** 2; if (d < b) { b = d; nx = W.nx[j]; ny = W.ny[j]; } } }      // edge of the lawn: nothing to touch there, but the same rule
    let tx = -ny, ty = nx, q; const c = Math.cos(z[2]), s = Math.sin(z[2]); if (m > 1) { const h = planH(k.loc.s); q = tx * Math.cos(h) + ty * Math.sin(h); if (Math.abs(q) < .3) { const g = middle(k, 4); q = tx * Math.cos(g) + ty * Math.sin(g); } }                 // Bumpers: always in the driving direction, Soft: the way it goes already
    else { const v = z[3] * c - z[4] * s, w = z[3] * s + z[4] * c; q = Math.hypot(v, w) > .5 ? tx * v + ty * w : tx * c + ty * s; } if (q < 0) { tx = -tx; ty = -ty; } this.tx = tx; this.ty = ty; this.S = tx * ny - ty * nx < 0 ? -1 : 1;
  }
  step(k) {
    if (this.k !== k) { this.free(); this.k = k; } const m = this.mode, z = k.z, v = Math.hypot(z[3], z[4]); k.soft = m; if (!m || k.rev) { k.muW = MU_WALL; this.tc = this.ts = 0; this.vp = v; return; } const P = m > 1 ? BUMP : SOFT; k.muW = P.mu;
    const vl = planAt(plan.v, k.loc.s), wrong = m > 1 && this.tc > 0 && Math.abs(wrapA(z[2] - Math.atan2(this.ty, this.tx))) > 1.4, lim = wrong ? Math.min(2, P.cap * vl) : P.cap * vl; this.ts = k.contact ? SLOW : this.ts - DT;
    if (this.ts > 0 && v > lim) { const f = Math.max(lim, v - 30 * DT) / v; z[3] *= f; z[4] *= f; }
    if (k.contact) this.along(k, m); else if (this.tc <= 0) { this.vp = v; return; }
    const S = this.S, th = Math.atan2(this.ty, this.tx), a = S * wrapA(z[2] - th);                            // angle between kart and wall, + = away from it
    if (k.contact) { if (this.tc <= 0) { this.v0 = Math.max(v, this.vp); this.a0 = Math.max(-a, 0, z[3] > .5 ? -S * wrapA(z[2] + Math.atan2(z[4], z[3]) - th) : 0); this.tr = 0; } this.tc = m > 1 && this.a0 > HARD ? 1.3 : P.hold; } else this.tc -= DT;
    this.tr += DT; const e0 = this.a0, hard = m > 1 && e0 > HARD;
    if (m < 2 && e0 > .95) return;                                                                              // Soft: straight into the tyres is straight into the tyres
    // turning: away from the wall as far as `lead`. After a brush the hands of the person decide about the rest, after a hit the kart is pointed at the middle of the road
    const w0 = planAt(plan.r, k.loc.s) / vl * z[3], r = S * (z[5] - w0); let to = r; if (a < -2.6) to = -P.turn; else { const g = hard ? Math.max(k.contact ? P.lead : -1, Math.min(1.5, S * wrapA(middle(k, 3.5 + .5 * v) - th))) : P.lead, q = clamp(P.gain * (g - a), -P.turn, P.turn); if (r < q || hard) to = q; if (hard && !k.contact && Math.abs(g - a) < .12) this.tc = Math.min(this.tc, .3); }
    z[5] += S * (to - r) * DT / .04; if (m > 1 && v < 4) z[2] += S * (to - r) * (1 - sst(v, 2, 4)) * DT;       // a kart that hardly rolls does not turn by itself: it is turned round
    if (m > 1 && a < -.3) { const c = Math.cos(z[2]), s = Math.sin(z[2]), nx = -S * this.ty, ny = S * this.tx, vn = (z[3] * c - z[4] * s) * nx + (z[3] * s + z[4] * c) * ny, f = sst(-a, .3, .9); if (vn < f) { const d = Math.min(f - vn, 14 * DT); z[3] += d * (nx * c + ny * s); z[4] += d * (-nx * s + ny * c); } }      // nose in the tyres: a little back, otherwise it cannot turn
    if (k.cmd.thr < .1) return;
    if (m < 2) { const f = Math.min(lim, KEEP * this.v0 * Math.cos(e0) * (1 - sst(e0, .5, .8)) * Math.exp(-Math.max(0, this.tr - .5) / 1.5)); if (v < f && Math.abs(a) < .9) z[3] += Math.min(f - v, 30 * DT); return; }      // whoever leans on the tyres for longer gets slower and slower
    const c = Math.cos(a), f = c > 0 ? Math.min(lim, Math.max(this.v0 * KEEP * (1 - .7 * sst(e0, .4, 1.3)), ROLL)) * c * c : 0, vt = (z[3] * Math.cos(z[2]) - z[4] * Math.sin(z[2])) * this.tx + (z[3] * Math.sin(z[2]) + z[4] * Math.cos(z[2])) * this.ty;
    if (vt < f) { const d = Math.min(f - vt, (f > ROLL + .1 ? 25 : 7) * DT), q = z[2] - (th + S * P.lead); z[3] += d * Math.cos(q); z[4] -= d * Math.sin(q); }
  }
}

// ================================================================ steering: share of the help, share when the person pushes the other way, how far from the plan line he may choose his own line (m), guard: only when the kart would touch the tyres the help takes over, up to this share
const ST = [null, { w: .32, a: .06, c: 1.3, g: 0 }, { w: .25, a: .2, c: .9, g: .97 }, { w: .92, a: .8, c: .3, g: .97 }];

export class Assist {
  constructor(h = OFF) { this.set(h); }
  set(h) { this.h = clean(h); this.reset(); if (this.h.brake) table(this.h.brake); return this; }
  reset() { this.n = 0; this.w = 0; this.d = 0; this.cs = 0; this.capT = 1; this.addB = 0; this.maxB = 1; this.sl = 0; this.rel = 1; this.act = 0; }
  get level() { return level(this.h); }
  // called before every physics step, after the person's own command
  apply(k, I) {
    if (!level(this.h)) return; if ((this.n++ & 3) === 0) this.think(k, I); const c = k.cmd;
    if (this.w > .001) c.steer += (this.d - c.steer) * this.w; if (this.sl > 0) c.steer += (this.cs - c.steer) * this.sl * .8;
    if (c.thr > this.capT) c.thr = this.capT; if (c.brk < this.addB) c.brk = this.addB; if (c.brk > this.maxB) c.brk = this.maxB; if (this.rel < 1) c.brk *= this.rel;
  }
  think(k, I) {
    const h = this.h, z = k.z, s = k.loc.s, u = z[3], v = Math.max(u, .1), e = k.loc.e, ep = wrapA(z[2] - planH(s)), dt = 4 * DT, x = I ? I.x : 0, bf = Math.atan2(z[4] + LF * z[5], Math.max(u, 1)); let cap = 1, add = 0, act = 0;
    // --- brakes and throttle
    if (h.brake && u > 2) {
      const ahead = s + .07 * u, off = 1 - .05 * clamp(Math.abs(e) - .6, 0, 1.2), vb = speedAt(h.brake, ahead) * off, vl = Math.min(vb, speedAt(h.brake, ahead, 'lift') * off);
      cap = clamp(.55 + (vl - u) / .45, 0, 1); const lat = Math.min(1, Math.abs(u * z[5]) / can().side); if (u > vb) { add = clamp((u - vb) * .4, 0, .2 + .25 * (1 - lat)); cap = 0; }
      if (h.brake > 1 && h.steer > 1 && u > 4) { const m = edge(s, e, ep + Math.atan2(z[4], u), z[5], u, 0, 0, ST[h.steer].c); cap = Math.min(cap, sst(m, .02, .16)); if (m < .02) add = Math.max(add, Math.min(.35, .12 + (.02 - m) * .5) * (1 - .6 * lat)); }      // even the best steering would touch: slower
      if (cap < .5 && I && I.thr > .3) act = 1;
    }
    // --- wheel
    let w = 0; if (h.steer) {
      const q = ST[h.steer], sa = s + .05 * v, vp = Math.max(planAt(plan.v, sa), 3), r0 = planAt(plan.r, sa), ge = (LF + LR) * r0 / vp, qv = Math.min(1.1, u / vp), [et, es] = aim(s + .12 * v, e, q.c);
      let d = ge + (turn(sa) - ge) * qv * qv - .48 * (ep - es - clamp(-.177 * (e - et), -ANG, ANG)) - .035 * (z[5] - r0 * u / vp); d = clamp(clamp(d, bf - 1.05 * PEAK, bf + 1.05 * PEAK), -.5, .5); this.d = d;
      const push = Math.abs(x); w = q.w; if (h.steer === 3) w += (1 - w) * (1 - sst(push, .08, .3)); if ((d - k.cmd.steer) * x < 0) w += (q.a - w) * sst(push, .4, .95);
      if (q.g && u > .8) { const g = 1 - sst(edge(s, e, ep + Math.atan2(z[4], v), z[5], v, k.cmd.steer, .12, q.c), .05, .30); if (g > 0) w += Math.max(0, q.g - w) * g; }      // what the person does now would end in the tyres
      w *= sst(u, .8, 2.5) * (1 - sst(Math.abs(ep), 1, 1.5));
    } this.w += (w - this.w) * Math.min(1, dt / .07);
    // --- slides: only the rear wheels brake, so in a turn only a little brake is let through. When the back slides: less throttle, brake open, hands follow the direction of travel
    let sl = 0, rel = 1, mb = 1; if (h.slide && u > 2) { const ar = Math.abs(Math.atan2(z[4] - LR * z[5], u)); sl = sst(ar, .85 * PEAK, 1.5 * PEAK) * sst(u, 3, 5); rel = 1 - sst(ar, .75 * PEAK, 1.2 * PEAK); if (k.o && k.o[7] > .05) rel = Math.min(rel, .35); this.cs = clamp(bf + clamp(x, -.7, .7) * .5 * PEAK, -.5, .5); const tight = Math.min(1, Math.max(Math.abs(u * z[5]) / can().side, .9 * Math.abs(k.cmd.steer) / gripAngle(u))); mb = .16 + .84 * (1 - tight) ** 2; cap *= 1 - .8 * sl; if (sl > .4) act = 1; }
    this.sl = sl; this.maxB += clamp(mb - this.maxB, -dt / .06, dt / .3); this.rel += (rel - this.rel) * Math.min(1, dt / (rel < this.rel ? .02 : .12)); this.capT += clamp(cap - this.capT, -dt / .05, dt / .25); this.addB += clamp(add - this.addB, -dt / .08, dt / .12); this.act += (act - this.act) * Math.min(1, dt / .15);
  }
}
