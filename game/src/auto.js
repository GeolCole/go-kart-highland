// Drivers made of code. PlanDriver: the reference lap's pedals with a path-following steering controller (gains of src/lap/verify.py); it drives the
// demo behind the title screen and the proof tests. Human: the same knowledge with a person's delay, tremor, thumb and trigger speed, playing on a gamepad.
import { plan, planAt, planH, L, wrapA, wrapS, ACT, planIndex } from './track.js';
import { DT, a as LF, b as LR, PEAK, gripAngle, clamp, sst } from './phys.js'; import * as PH from './phys.js';
const turn = PH.planSteer || ((s) => planAt(plan.steer, s));          // wheel angle on the plan line with the physics in use

export class PlanDriver {
  constructor(o = {}) { this.pre = o.pre ?? .03; this.thr = o.thr || null; this.brk = o.brk || null; this.maxSteer = o.maxSteer || 9; this.off = o.off || 0; this.pl = o.plan || null; }
  drive(k) {
    const z = k.z, s = k.loc.s, v = z[3], c = k.cmd, e = k.loc.e - this.off, ep = wrapA(z[2] - planH(s)), r0 = planAt(plan.r, s), lim = this.maxSteer;
    const d = turn(s + this.pre * Math.max(v, 3)) - .10 * e - .55 * ep - .045 * (z[5] - r0); c.steer = d > lim ? lim : d < -lim ? -lim : d; const la = s + .04 * v;
    c.thr = this.thr ? this.thr(s, k) : planAt(plan.thr, la); c.brk = this.brk ? this.brk(s, k) : planAt(plan.brk, la); if (c.brk < .012) c.brk = 0;
  }
}
// steers with the front tyre's slip as the target, so it countersteers by itself when the back slides and never asks the front for more than its peak
export class Catcher extends PlanDriver {
  drive(k) {
    super.drive(k); const z = k.z, u = Math.max(z[3], 1), bf = Math.atan2(z[4] + LF * z[5], u), ar = Math.abs(Math.atan2(z[4] - LR * z[5], u)), sl = Math.max(sst(ar, .9 * PEAK, 1.4 * PEAK), sst(Math.abs(k.loc.e), .5, 1.2)); if (sl > 0) {
      const s = k.loc.s, Ld = clamp(.62 * u, 4, 8), t = wrapS(s + Ld), tx = planAt(plan.x, t), ty = planAt(plan.y, t), dir = z[2] + Math.atan2(z[4], u), eta = wrapA(Math.atan2(ty - z[1], tx - z[0]) - dir), ay = 2 * u * u * Math.sin(eta) / Ld, al = clamp(ay / 13.9, -.99, .99) * PEAK * .85; k.cmd.steer += (bf + al - k.cmd.steer) * sl; }
    k.cmd.steer = clamp(k.cmd.steer, -.5, .5);
  }
}
// inverse of the stick curve
export function unshape(q, s) { const a = Math.min(1, Math.abs(q)); let u = a; for (let i = 0; i < 6; i++) u -= ((1 - s.lin) * u + s.lin * u * u * u - a) / ((1 - s.lin) + 3 * s.lin * u * u); return Math.sign(q) * (a < 1e-4 ? 0 : s.dead + u * (.97 - s.dead)); }
export class Human {
  constructor(o = {}) { Object.assign(this, { delay: .2, hz: 60, tremor: .015, timing: .5, seed: 1, early: .8, tap: .2, thumb: 13, trig: 11, full: 1.18, line: .06, lead: .05 }, o); this.q = []; this.n = 0; this.x = 0; this.rt = 0; this.lt = 0; this.w = 0; this.ph = 0; this.lap = null; this.marks = []; this.wo = 0; }
  rnd() { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }
  gauss() { return Math.sqrt(-2 * Math.log(Math.max(1e-9, this.rnd()))) * Math.cos(6.2831853 * this.rnd()); }
  aim(l) { if (this.lap === l) return; this.lap = l; this.marks = ACT.map(a => { const g = this.timing, m = { a: a.lift - this.early + g * this.gauss(), f: a.full - 1.2 + g * this.gauss() + this.early * .4 }; if (a.on) { m.on = a.on - .6 - this.early + g * this.gauss(); m.pk = clamp(this.tap * (1 + .25 * this.gauss()), .08, .4); m.off = a.off - 1.2 - this.early + g * this.gauss(); } if (a.half) { m.q = clamp(.45 + .12 * this.gauss(), .2, .7); m.f = a.full - 2.2 + g * this.gauss(); } return m; }); this.wo = this.gauss() * this.line; }
  // one 60 Hz tick: look, decide, move thumb and fingers; writes the pad
  tick(k, dt, set, S) {
    const z = k.z, s = k.loc.s, u = Math.max(z[3], 2); this.aim(Math.floor((k.loc.S + 5) / L)); this.q.push([k.loc.e, wrapA(z[2] - planH(s)), z[5] - planAt(plan.r, s)]); const n = Math.round(this.delay / dt), o = this.q.length > n ? this.q[this.q.length - 1 - n] : this.q[0]; if (this.q.length > 60) this.q.splice(0, 20);
    const T = this.delay * .9, ep = o[1] + o[2] * T * .5, e = o[0] + u * (o[1] * T + .25 * o[2] * T * T) - this.wo, bf = Math.atan2(z[4] + LF * z[5], u); const sa = s + (this.lead + .5 * dt) * u, vp = planAt(plan.v, sa), ge = (LF + LR) * planAt(plan.r, sa) / vp, qv = Math.min(1.1, u / vp); let d = ge + (turn(sa) - ge) * qv * qv - .055 * clamp(e, -1.5, 1.5) - .34 * ep - .02 * o[2]; void bf;
    const full = gripAngle(z[3]) * this.full * S.sens; this.ph += dt * 6.283 * 9.3; this.w += (this.gauss() * .6 - this.w) * Math.min(1, dt / .05); const want = unshape(clamp(d / full, -1, 1), S) + this.tremor * (.6 * Math.sin(this.ph) + this.w); this.x += clamp(want - this.x, -this.thumb * dt, this.thumb * dt);
    let th = 1, br = 0; for (const m of this.marks) { if (s > m.a && s < m.f) th = m.q !== undefined ? m.q : 0; if (m.on !== undefined && s > m.on && s < m.off) br = m.pk; } if (s < 6 || z[3] < 6) th = 1; if (z[3] < 5) br = 0;
    this.rt += clamp(th - this.rt, -this.trig * dt, this.trig * dt); this.lt += clamp(br - this.lt, -this.trig * dt, this.trig * dt * .6); set({ lx: clamp(-this.x, -1, 1), ly: .03 * Math.sin(this.ph * .31), rt: this.rt * .985, lt: this.lt });
  }
}
export { DT, planIndex };
