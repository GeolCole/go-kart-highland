// The game without any drawing: laps, modes, session, corner practice, ghosts, co-driver marks. Runs in node for the tests.
import { Kart, DT, clamp, G, RPM_PER_MS, stands } from './phys.js'; import * as PH from './phys.js';
const turn = PH.planSteer || ((s) => planAt(plan.steer, s));      // wheel angle on the plan line with the physics in use
import { plan, planAt, planH, planT, planIndex, sAtTime, ACT, L, LAP, wrapA } from './track.js';
import { PlanDriver } from './auto.js';
import { Driver } from './driver.js';
import { LapRec, review, section, SEC, F, STRIDE } from './coach.js';
import { Contacts } from './contact.js'; import { Yard, laneOf, spot } from './yard.js'; import { crowd, Gaze, foothold } from './pit.js';

export const TARGETS = [[48.173, 'The real track record'], [Math.round(LAP * 10) / 10, 'Perfect lap of the computer driver'], [49.6, 'An experienced driver'], [50.5, 'A good lap'], [52, 'A decent lap']];
export const MARKS = []; for (const a of ACT) { MARKS.push({ s: a.lift, k: 'lift', a }); if (a.on !== undefined) MARKS.push({ s: a.on, k: 'brake', a }); MARKS.push({ s: a.press, k: 'full', a }); }
const act = (i) => ACT[i];
export const CORNERS = [
  { id: 'T1', name: 'Turn 1', sec: 0, act: act(0), tip: 'Half throttle for two thirds of a second, or one quick breath.', flat: 'Stay on the throttle all the way. With only on and off, a lift gains nothing.' }, { id: 'T2', name: 'Turn 2', sec: 1, act: act(1), tip: 'Lift early, turn once, touch the inside tyres late.' }, { id: 'T3-4', name: 'Turns 3 and 4', sec: 2, act: null, from: 150, to: 206, tip: 'Flat. Use the whole width, small movements of the wheel.' },
  { id: 'T5-6', name: 'Turns 5 and 6', sec: 3, act: act(2), tip: 'Foot off, one light tap with the left foot, throttle again as you clip turn 6.' }, { id: 'T7', name: 'Turn 7', sec: 4, act: act(3), tip: 'A long loop. Stay close to the inside tyres all the way round.' }, { id: 'T8', name: 'Turn 8', sec: 5, act: act(4), tip: 'The slowest corner and the most time. Never let the kart slide.' },
  { id: 'T9-10', name: 'Turns 9 and 10', sec: 6, act: null, from: 384, to: 442, tip: 'Flat. The exit of turn 8 decides the speed here.' }, { id: 'T11-15', name: 'Turns 11 to 15', sec: 7, act: null, from: 436, to: 547, tip: 'Flat all the way. Straight lines from tyre to tyre.' }, { id: 'T16-17', name: 'Turns 16 and 17', sec: 8, act: act(5), tip: 'Clip turn 16, lift, throttle again when the red no-entry signs are in front of you.' },
];
for (const c of CORNERS) if (c.act) { c.from = c.act.lift - 40; c.to = Math.min(SEC[c.sec].b - .5, c.act.full + 34); }
export const PIT = { x: -42.5, y: 30, h: -96 / 57.29578 };
// A new lap begins here, 178 m before the line and before the grey arch: slowly, so that everybody has the kart in hand and still crosses the line at full speed. In the middle of the road (off = m to the left of the driving line) and turned so that the kart
// rolls straight down to the first fast kink (465 m) with the hands off the wheel: 40 m, more than from any other place on this piece (tmp/ho.mjs, test/restart.test.mjs). On the driving line at 432 m it would be 30 m.
export const RESTART = { s: 423.5, off: .9, turn: .26, v: 20 / 3.6 }, roadH = (s) => { const i = planIndex(s), h = planH(s); return h + wrapA(Math.atan2(plan.ty[i], plan.tx[i]) - h); };      // roadH: along the driving line (planH: where the nose points at racing speed)
export const SPLITS = [206, 404];                                  // ends of sector 1 and 2 (before turn 5, after turn 9)
const mod = (x, n) => ((x % n) + n) % n;
const POLE = 15, WAVE = 1.7;      // POLE: where the lap meets the gate of the way in (m after the line); WAVE: seconds from the throttle to the wave of the marshal, the picture has come round behind the kart by then

function blank() { return { t: 0, x: 0, y: 0, z: 0, h: 0, v: 0, vx: 0, vy: 0, r: 0, steer: 0, wheel: 0, thr: 0, brk: 0, rpm: 1450, slipF: 0, slipR: 0, ax: 0, ay: 0, roll: 0, pitch: 0, wheelSpin: [0, 0, 0, 0], s: 0, n: 0, hit: 0, scrape: 0, lap: 0, lapTime: null, paused: false, view: 'eye', lean: 0, headYaw: 0, lawn: 0, lock: 0, aLat: 0, aLon: 0, clutch: 1, impact: 0, hitX: 0, hitY: 0, side: 0, body: null, wheelZ: [0, 0, 0, 0], steerL: 0, steerR: 0, twist: 0, whipX: 0, whipY: 0, shiver: 0, mode: 'drive', pit: 0, pz: 0, gate: 0, gout: 0, focus: 5, bokeh: 0, dent: null }; }

// position of a recorded or planned lap at time t. The ghost has a driver of its own, so hands, head and body move with the lap it shows
export class Ghost {
  constructor() { this.st = blank(); this.rec = null; this.lap = null; this.T = LAP; this.dr = new Driver(23); this.bt = -1; this.k = { z: new Float64Array(9), axf: 0, ayf: 0, roll: 0, lawn: 0, contact: 0, aim: null, loc: { s: 0 } }; this.st2 = blank(); }
  use(rec, T) { if (rec !== this.rec || this.lap) this.bt = -1; this.rec = rec; this.lap = null; this.T = rec ? T : LAP; }
  useLap(lap) { if (lap !== this.lap) this.bt = -1; this.lap = lap; this.rec = null; this.T = lap.T; }
  raw(t, q) {
    if (t < 0) t = 0; if (this.lap) { this.lap.at(t, q); q.s = 0; }
    else if (!this.rec) { const s = sAtTime(t % LAP), v = planAt(plan.v, s), ay = planAt(plan.ay, s); q.x = planAt(plan.x, s); q.y = planAt(plan.y, s); q.h = planH(s); q.v = v; q.vx = v; q.r = planAt(plan.r, s); q.steer = turn(s); q.thr = planAt(plan.thr, s); q.brk = planAt(plan.brk, s); q.ay = ay; q.ax = planAt(plan.ax, s); q.s = s; }
    else { const R = this.rec, n = R.n; t = Math.min(t, R.get(n - 1, 0)); let a = 0, b = n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (R.d[m * STRIDE] <= t) a = m; else b = m; } const t0 = R.get(a, 0), t1 = R.get(b, 0), u = t1 > t0 ? (t - t0) / (t1 - t0) : 0, f = (i) => { const p = R.get(a, i); return p + (R.get(b, i) - p) * u; }; q.x = f(F.x); q.y = f(F.y); const h0 = R.get(a, F.h); q.h = h0 + wrapA(R.get(b, F.h) - h0) * u; q.v = q.vx = f(F.v); q.steer = f(F.steer); q.thr = f(F.thr); q.brk = f(F.brk); q.ay = q.v * q.v * q.steer / 1.07; q.r = q.ay / Math.max(1, q.v); q.ax = 0; q.s = f(F.s); }
    return q;
  }
  at(t) {
    const q = this.raw(t, this.st); q.wheel = 4 * q.steer; q.roll = .020 * clamp(q.ay / 9.81 / 1.38, -1.2, 1.2); q.aLat = q.ay / 9.81; q.rpm = q.v * RPM_PER_MS; q.t = t; this.dist = this.pt === undefined || t < this.pt || t - this.pt > .5 ? 0 : this.dist + (t - this.pt) * q.v; this.pt = t; q.wheelSpin[0] = q.wheelSpin[1] = (this.dist / .13) % 6.2831853; q.wheelSpin[2] = q.wheelSpin[3] = (this.dist / .14) % 6.2831853;
    // the body model runs at 120 Hz along the ghost's lap
    const k = this.k, d = this.dr, n = Math.floor(t * 120); if (this.bt < 0 || n < this.bt || n - this.bt > 60) { d.reset(); this.bt = n - 2; this.gi = 0; } while (this.bt < n) { this.bt++; const p = this.raw(this.bt / 120, this.st2), z = k.z; z[0] = p.x; z[1] = p.y; z[2] = p.h; z[3] = p.v; z[4] = 0; z[5] = p.r; z[6] = p.steer; z[7] = p.thr; z[8] = p.brk; k.ayf = clamp(p.ay, -15, 15); k.axf = clamp(p.ax, -9, 5); k.loc.s = this.lap ? this.near(p.x, p.y) : p.s; k.roll = .020 * clamp(p.ay / 13.5, -1.2, 1.2); d.step(k, p.thr, p.brk, 0, 0, 0); } d.out(clamp(t * 120 - this.bt, 0, 1), q); return q;
  }
  near(x, y) { let i = this.gi || 0; const N = plan.n, D = (j) => (plan.x[j] - x) ** 2 + (plan.y[j] - y) ** 2; let b = D(i), m = i; const w = this.gi ? 60 : N; for (let k = -10; k < w; k++) { const j = (i + k + N) % N, d = D(j); if (d < b) { b = d; m = j; } } this.gi = m; return plan.s[m]; }
}

export class Game {
  constructor(o = {}) {
    this.in = o.input; this.rnd = o.rnd || Math.random; this.yard = new Yard(); this.k = new Kart({ yard: this.yard }); this.gaze = new Gaze(); this.demo = new PlanDriver(); this.auto = true; this.paused = false; this.acc = 0; this.st = blank(); this.rec = new LapRec(); this.ghost = new Ghost(); this.ev = []; this.lineK = 1; this.kind = 'free';
    this.best = null; this.bestRec = null; this.laps = []; this.lapN = -1; this.t0 = 0; this.base = 0; this.mi = 0; this.ml = 0; this.lead = .17; this.sc = 0; this.hm = 0; this.sm = 0; this.stuck = 0; this.wrong = 0; this.sess = null; this.cor = null; this.done = null; this.cut = true; this.aT = 0; this.last = null; this.secI = 0; this.wait = 0; this.ghostOf = 'plan'; this.runs = []; this.job = null; this.dr = new Driver(); this.dc = 0; this.rv = 0; this.tc = 9; this.pitF = 1; this.hold = 0; this.rev = 0; this.way = 'out'; this.lane = 3; this.wish = false; this.slowT = 0; this.slowIn = false; this.nth = 0; this.far = false; this.at = { x: 0, y: 0, h: 0, lane: 3, place: 1 }; this.clean = { why: null, rub: 0, lawn: 0 }; this.record = null; this.chase = null; this.park();
  }
  get tot() { return this.base + this.k.loc.S; } get lapTime() { return this.lapN >= 0 && !this.ended || this.kind === 'corner' ? this.k.t - this.t0 : null; } get ended() { return !!this.sess && this.sess.over; }
  // ---------------------------------------------------------------- starts
  begin(tot) { this.dr.idle = false; this.base = tot - this.k.loc.S; this.lapN = Math.floor(tot / L); this.rec.clear(); this.sm = 0; this.sc = 0; this.hm = 0; this.acc = 0; this.cut = true; this.stuck = this.wrong = 0; this.done = null; this.secI = 0; this.dr.reset(); this.dc = 0; this.body(); this.body(); this.mark(); if (this.in) this.in.law.reset(this.k.z[6]); }
  mark() { const T = this.tot; this.ml = Math.floor(T / L); this.mi = 0; while (this.ml * L + MARKS[this.mi].s < T + .5) if (++this.mi >= MARKS.length) { this.mi = 0; this.ml++; } }
  // ---------------------------------------------------------------- the pits: parked, out by himself, in by himself
  // here = { lane, place }: a race is over and he is parked there. here = true: he has parked where he stands now. Who stood in front of him has driven off (nobody sees it, the picture changes at this moment). Otherwise he is put at the front of the right lane
  park(here = false) {
    const k = this.k, y = this.yard, a = this.at; if (here && here.lane) { spot(here.lane, here.place, a); a.lane = here.lane; a.place = here.place; this.others(a); y.shut(); } else if (here && this.kind === 'pit') { y.clear(a.lane, a.y); this.mates(); } else { spot(3, 1, a); a.lane = 3; a.place = 1; this.others(a); y.shut(); }
    this.auto = true; this.kind = 'pit'; this.cor = null; this.sess = null; this.paused = false; this.hold = 0; this.wish = this.slowIn = false; k.place(a.x, a.y, a.h, 0); k.aim = 0; this.begin(-20); this.lapN = -1; this.dr.idle = true; if (this.idleSeed) this.dr.seed = this.idleSeed() & 0x7fffffff; this.pitF = 1;
  }
  // pages with a camera of their own (kart and look, two players, family) are made for the front of the right lane: true = he has been moved there. dy = so far in front of it (m), where two karts fit side by side
  home(dy = 0) { const a = this.at, y = spot(3, 1).y + dy; if (this.kind !== 'pit' || a.lane === 3 && Math.abs(a.y - y) < .3) return false; this.park(); if (dy) { const k = this.k; a.x += dy * Math.cos(a.h); a.y += dy * Math.sin(a.h); k.place(a.x, a.y, a.h, 0); k.aim = 0; this.cut = true; } return true; }
  others(own) { this.yard.fill(crowd(this.rnd, own)); this.mates(); } mates() { this.C = new Contacts([this.k, ...this.yard.still]); this.nth++; }      // nth: the picture has to look again who stands where
  // other karts have come and gone while he was out on the track. main.js asks for it when the pits are out of sight
  refill() { if (!this.far || this.k.pz) return false; this.far = false; this.others(null); return true; }
  // next = what the player starts when the trigger is pulled: 'free' | 'session'. He drives out himself, as soon as he is waved
  leave(next = 'free', sec = 600) { if (this.kind !== 'pit') this.park(); this.kind = next; this.auto = false; this.way = 'out'; this.hold = WAVE; this.rev = 0; this.dr.idle = false; this.sess = next === 'session' ? { left: sec, len: sec, on: false, flag: false, over: false } : null; if (this.sess || !this.laps.length) this.laps = []; this.anew(); this.in.law.reset(this.k.z[6]); }
  // on the track at once, as if he had just driven out: for tests and measuring pages (a driver taps "Restart")
  skip() { const k = this.k; if (this.kind === 'pit' || k.pz !== 1) return; this.hold = 0; k.reset(-20, 6, 0); this.acc = 0; this.cut = true; this.dr.reset(); this.dc = 0; this.body(); this.body(); this.in.law.reset(k.z[6]); this.cross(1); }
  // no lap is running: the next time over the line starts the clock
  anew() { this.base = 0; this.lapN = -1; this.rec.clear(); this.sm = this.sc = this.hm = 0; this.stuck = this.wrong = 0; this.done = null; this.secI = 0; this.mark(); }
  // from the pits onto the track, or back in
  cross(was) {
    const k = this.k; if (k.pz === 1) { this.way = was === 2 ? 'out' : 'in'; this.lane = this.yard.best(); this.C.wake(); this.anew(); if (!was) { this.wish = this.slowIn = false; this.ev.push({ k: 'pitin' }); } }
    else if (was === 1) { this.anew(); this.far = true; const S = this.sess; if (S && !S.on) { S.on = true; this.ev.push({ k: 'go' }); } this.ev.push({ k: 'hand' }); }
  }
  // gates, gaze and parking, 120 times a second
  pits(dt) {
    const k = this.k, y = this.yard, z = k.z; y.out.want = k.pz === 2 || k.pz === 1 && z[0] > -46 && z[1] > 66 ? 1 : 0; y.in.want = this.pole(dt) ? 1 : 0; if (!k.pz) { k.aim = null; return; }
    const a = z[1] > 44.6 && z[1] < 64; if (k.pz === 1) { if (z[1] < 44) this.way = 'in'; else if (z[1] > 64.5) this.way = 'out'; } k.aim = this.gaze.at(k, this.way, a ? this.way === 'out' && z[0] < -61.4 ? 0 : laneOf(z[0], z[1]) : this.lane); if (a) this.lane = laneOf(z[0], z[1]);
    const q = y.see(k, dt); if (this.way !== 'in' || !q.lane) return; if (q.ok) this.stop(); else if (q.still > .7 && q.still - dt <= .7) this.ev.push({ k: 'closeup' });
  }
  stop() { const z = this.k.z, a = this.at; a.x = z[0]; a.y = z[1]; a.h = z[2]; a.lane = laneOf(z[0], z[1]); a.place = clamp(Math.round((61.51 - z[1]) / 2.04) + 1, 1, 8); this.was = this.kind; this.kind = 'pit'; this.auto = true; this.sess = null; this.dr.idle = true; this.yard.in.want = 0; this.ev.push({ k: 'parked' }); }
  // The pole of the way in is out across the track for whoever has asked for the pits, after a session, and for whoever comes over the line slowly, on the right-hand side and with the foot off
  pole(dt) {
    const k = this.k, z = k.z; if (k.pz === 1) return z[0] > -49.5 && z[1] < 34; if (k.pz || this.auto || this.kind === 'corner') return false; const s = k.loc.s, d = (s > L / 2 ? L : 0) + POLE - s; if (d > 90 || d < -3) { this.slowIn = false; this.slowT = 0; return false; }
    if (this.wish || this.ended) return !!this.yard.in.want || d > 1.9 * k.v + 3; if (this.slowIn) return true;
    this.slowT = d < 25 && d > 3 && this.tot > L / 2 && k.loc.n < -1 && z[3] > .4 && k.v < 30 / 3.6 && this.in.thr < .35 && Math.abs(wrapA(z[2] - planH(s))) < .55 ? this.slowT + dt : 0; if (this.slowT > .2) this.slowIn = true; return this.slowIn;
  }
  get mode() { return this.kind === 'pit' ? 'pit' : 'drive'; }
  idle() { // parked, one physics step
    const k = this.k, a = this.at; if (this.dc === 0) { const q = this.dr.rest(k); this.idleT = q.thr; this.idleW = q.wheel; } k.carry(a.x, a.y, a.h, 0, 0, (this.idleW || 0) / 4, 0, this.idleT || 0, 0); if (++this.dc >= 8) { this.dc = 0; this.dr.step(k, this.idleT || 0, k.z[8], 0, 0, 0); } this.yard.step(DT);
  }
  demoStart() { this.auto = true; this.k.steerLag = .03; this.k.steerRate = 4; this.kind = 'demo'; this.sess = null; this.cor = null; this.k.reset(30); this.begin(30); this.lapN = -1; }
  rolling() { this.auto = false; this.wish = false; this.kind = 'free'; this.sess = null; this.cor = null; const k = this.k, R = RESTART; k.reset(R.s, R.v, R.off); k.z[2] = roadH(R.s) + R.turn; k.after(); this.begin(R.s - L); this.paused = false; }
  standing() { this.auto = false; this.kind = 'free'; this.sess = null; this.cor = null; this.k.place(PIT.x, PIT.y, PIT.h, 0); this.begin(this.k.loc.s - L); this.paused = false; }
  session(sec = 600) { this.leave('session', sec); }
  corner(i, again = false) { const c = CORNERS[i]; this.auto = false; this.kind = 'corner'; this.sess = null; if (!again || !this.cor || this.cor.i !== i) this.runs = []; this.cor = { i, c }; this.k.reset(c.from); this.begin(c.from); this.lapN = 0; this.t0 = this.k.t; this.secI = c.sec; this.paused = false; }
  restart() { if (this.kind === 'corner') this.corner(this.cor.i, true); else if (this.kind === 'session') { const s = this.sess.len; this.park(); this.session(s); } else this.rolling(); }
  recover() { if (this.kind === 'corner') return this.corner(this.cor.i, true); if (this.k.pz) return this.refit(); this.spoil('put back on the track'); const T = this.tot - 2, s = mod(T, L), k = this.k, sm = this.sm; k.reset(s, 11 / 3.6); this.base = T - k.loc.S; this.acc = 0; this.cut = true; this.dr.reset(); this.dc = 0; this.body(); this.body(); this.stuck = this.wrong = 0; this.sm = sm; this.mark(); this.in.law.reset(k.z[6]); }
  // the same in the pits: back onto the way, standing
  refit() { const k = this.k, was = k.pz, w = this.way, q = foothold(k, w, w === 'out' && k.z[0] < -61.4 ? 0 : this.lane, this.yard.still); k.place(q.x, q.y, q.h, 0); this.acc = 0; this.cut = true; this.dr.reset(); this.dc = 0; this.body(); this.body(); this.stuck = this.wrong = 0; this.in.law.reset(0); this.C.wake(); if (k.pz !== was) this.cross(was); }

  // ---------------------------------------------------------------- one physics step
  step() {
    if (this.kind === 'pit') return this.idle(); const k = this.k, was = k.pz; if (this.auto) this.demo.drive(k); else { this.in.command(k); if (this.hold > 0) { k.rev = 0; k.cmd.thr = 0; k.cmd.brk = .6; if ((this.hold -= DT) <= 0) this.ev.push({ k: 'wave' }); } else this.roll(k); }
    const S0 = k.loc.S; k.step(); if (k.pz === 1) { this.C.step(); for (const s of this.yard.still) s.step(DT); } this.yard.step(DT); if (k.pz !== was) this.cross(was); if (++this.dc >= 8) { this.dc = 0; this.pits(8 * DT); this.body(); if (this.kind === 'pit') return; } if (k.pz === 1) return; const S1 = k.loc.S, T = this.base + S1, n = Math.floor(T / L);
    if (n > this.lapN && this.kind !== 'corner') { const u = S1 > S0 ? clamp(((this.lapN + 1) * L - this.base - S0) / (S1 - S0), 0, 1) : 1, tc = k.t - DT * (1 - u), l0 = this.lapN; this.lapN = n; if (l0 >= 0 && !this.ended) this.finish(tc - this.t0); this.t0 = tc; this.rec.clear(); this.sm = 0; this.sc = 0; this.secI = 0; this.fresh(); if (l0 < 0 && !this.auto) this.ev.push({ k: 'start' }); }
    if (k.hitN > this.hm) this.hm = k.hitN; this.judge(k);
    if (++this.sc >= 8) { this.sc = 0; if (this.lapN >= 0 && !this.auto) { const s = Math.min(T - (this.kind === 'corner' ? 0 : this.lapN * L), L); if (s > this.sm) this.sm = s; this.rec.push(k.t - this.t0, this.sm, k, this.hm); } this.hm = 0; }
    if (this.auto) return; const v = Math.max(k.v, 1), m = MARKS[this.mi], d = this.ml * L + m.s - T; if (d < v * this.lead) { if (d > -3) this.ev.push({ k: 'mark', m: m.k, a: m.a }); if (++this.mi >= MARKS.length) { this.mi = 0; this.ml++; } }
  }
  // no reverse gear on a rental kart: after a nose-in stop the brake trigger, held, rolls the kart back at walking pace (in life a push off the tyres by hand). In the pits everywhere, but not when he stands straight in a lane: that is parking
  roll(k) {
    this.tc = k.contact ? 0 : this.tc + DT; const b = this.in.brk, v = k.z[3]; if (this.rv > 0) { if (b < .12 || this.in.thr > .12) this.rv = 0; } else if (b > .25 && Math.abs(v) < .4 && (k.pz === 1 ? !(k.stall && k.stall.lane && Math.abs(wrapA(k.z[2] - this.yard.head)) < .44) : this.tc < 4 || Math.abs(wrapA(k.z[2] - planH(k.loc.s))) > .6)) { this.rv -= DT; if (this.rv < -.35) this.rv = 1; } else this.rv = 0;
    k.rev = this.rv > 0 ? 1 : 0; if (k.rev) k.cmd.brk = 0;
  }
  // does this lap count for the leaderboard? In order over the whole track (the locator guarantees that), without leaning on the tyres, cutting the grass or help
  fresh() { const c = this.clean; c.why = null; c.rub = c.lawn = c.lost = 0; } spoil(why) { if (!this.clean.why) this.clean.why = why; }
  judge(k) { const c = this.clean; if (c.why || this.auto) return; if (!k.soft && k.hitN > 3.4) c.why = 'hit the tyres hard'; else if (!k.soft && k.contact && (c.rub += DT) > 2) c.why = 'leaned on the tyres'; else if (k.lawn > .9 && (c.lawn += DT) > .30) c.why = 'cut across the grass'; else if (k.rev) c.why = 'rolled backwards'; }
  body() { const k = this.k, a = this.auto || !this.in; this.dr.step(k, a ? k.cmd.thr : this.in.thr, a ? k.cmd.brk : this.in.brk, k.jx, k.jy, k.jw); k.jx = k.jy = k.jw = 0; }
  finish(t) {
    const prev = this.best, bad = this.clean.why, lap = { n: this.laps.length + 1, t, rev: null, kind: this.kind, bad, splits: null }, best = !bad && (this.best === null || t < this.best); this.laps.push(lap); if (this.laps.length > 10) this.laps[this.laps.length - 11].rec = null; const R = this.rec.copy(); lap.rec = R; { const c = SPLITS.map(q => R.timeAt(q)), m = [Math.round(c[0] * 1000), Math.round((c[1] - c[0]) * 1000)]; m.push(Math.round(t * 1000) - m[0] - m[1]); lap.splits = m; } this.job = () => { lap.rev = review(R, t, this.in.snap); this.last = lap; this.ev.push({ k: 'review', lap, best }); }; if (best) { this.best = t; this.bestRec = R; } this.ev.push({ k: 'lap', lap, best, prev });
    if (this.sess && this.sess.flag) { this.sess.over = true; this.ev.push({ k: 'over' }); }
  }
  // ---------------------------------------------------------------- one picture
  near(dt) { const n = this.kind === 'pit' || this.k.pz === 1 ? clamp((-44 - this.k.z[0]) / 9 + .35, 0, 1) : 0; this.pitF += (n - this.pitF) * (1 - Math.exp(-dt / .5)); if (this.pitF < .002) this.pitF = 0; }      // sounds of the pits
  frame(dt) {
    const s = this.st, k = this.k; if (dt > .1 && !this.paused && this.lapN >= 0 && (this.clean.lost = (this.clean.lost || 0) + dt - .1) > 1) this.spoil('the picture was too slow'); dt = Math.min(dt, .1);      // below ten pictures a second the game runs in slow motion
    if (this.job) { const j = this.job; this.job = null; j(); }
    if (!this.paused) {
      this.near(dt); this.acc += dt; let n = Math.floor(this.acc / DT); this.acc -= n * DT; while (n-- > 0) this.step(); const S = this.sess; if (S && !S.over) { if (!S.on && k.v > .4 && !k.pz && this.mode === 'drive') { S.on = true; this.ev.push({ k: 'go' }); } if (S.on) { S.left -= dt; if (S.left <= 0 && !S.flag) { S.left = 0; S.flag = true; this.ev.push({ k: 'flag' }); if (this.lapN < 0) { S.over = true; this.ev.push({ k: 'over' }); } } } if (S.left < 0) S.left = 0; }
      if (!this.auto) { // corner results and the short note after each corner
        if (this.kind === 'corner') { const c = this.cor.c; if (!this.done && this.sm >= c.to) { const q = section(this.rec, c.sec, c.from, c.to, this.in.snap); this.done = q; this.runs.push(q.loss); this.wait = 0; this.ev.push({ k: 'corner', q }); } if (this.done) this.wait += dt; }
        else if (this.lapN >= 0 && this.secI < SEC.length && this.sm > SEC[this.secI].b + 1.5) { const q = section(this.rec, this.secI); this.secI++; this.ev.push({ k: 'sec', i: this.secI - 1, q }); }
        const slow = stands(k, dt, 1.2), bad = wrapA(k.z[2] - planH(k.loc.s)); this.stuck = slow && (this.in.thr > .3 && !(this.hold > 0) || k.contact && !k.pz) ? this.stuck + dt : 0; this.wrong = !k.pz && Math.abs(bad) > 1.9 && k.v > .5 ? this.wrong + dt : 0;
      }
    }
    this.fill(dt); return s;
  }
  fill(dt) {
    const s = this.st, k = this.k, z = k.z, p = k.prev, u = clamp(this.acc / DT, 0, 1), o = k.o; s.t = k.t; s.x = p[0] + (z[0] - p[0]) * u; s.y = p[1] + (z[1] - p[1]) * u; s.h = p[2] + (z[2] - p[2]) * u; s.vx = z[3]; s.vy = z[4]; s.r = z[5]; s.v = k.v; s.w4 = k.w4; s.bog = k.bog; s.steer = p[6] + (z[6] - p[6]) * u; s.wheel = 4 * s.steer; s.thr = z[7] < .004 ? 0 : z[7]; s.brk = z[8] < .004 ? 0 : z[8]; s.rpm = k.rpm; s.slipF = k.slipF; s.slipR = k.slipR; s.ax = k.axf; s.ay = k.ayf; s.aLat = k.ayf / G; s.aLon = k.axf / G; s.roll = k.roll; s.pitch = k.pitch;
    for (let i = 0; i < 4; i++) s.wheelSpin[i] = (k.spinPrev[i] + (k.spin[i] - k.spinPrev[i]) * u) % 6.283185307179586; s.impact = this.paused ? 0 : k.hitN; s.scrape = k.frame(); s.hit = this.paused ? 0 : k.hit; if (this.paused) s.scrape = 0; s.hitX = k.hitX; s.hitY = k.hitY; s.side = k.contactSide; s.s = k.loc.s; s.n = k.loc.n; s.lawn = k.lawn; s.dent = k.dent; s.lock = o[7]; s.clutch = clamp((s.v * 3.6 - 9) / 12, 0, 1); s.lap = this.lapN + 1; s.lapTime = this.lapTime; s.paused = this.paused; s.mode = this.mode; s.aim = k.aim || 0; s.pit = this.pitF; s.pz = k.pz; s.gate = this.yard.in.a; s.gout = this.yard.out.a; s.hold = this.kind === 'pit' ? 0 : this.hold; s.wait = 0; s.way = this.way; s.lane = this.lane; s.trial = true; if (this.hold > 0) { this.rev += (this.in.thr - this.rev) * .25; s.thr = this.rev; s.rpm = 1450 + 1100 * this.rev; } this.dr.out(clamp((this.dc + u) / 8, 0, 1), s);
  }
  // gaps in seconds, + = slower
  get dRef() { const t = this.lapTime; if (t === null) return null; const s = this.kind === 'corner' ? this.k.loc.s : Math.min(this.tot - this.lapN * L, L); return this.kind === 'corner' ? t - (planT(s) - planT(this.cor.c.from)) : t - (s < 0 ? 0 : planT(s)); }
  get dBest() { const t = this.lapTime; if (t === null || !this.bestRec || this.kind === 'corner') return null; const s = this.tot - this.lapN * L; return s < 1 ? 0 : t - this.bestRec.timeAt(Math.min(s, L - .02)); }
  ghostState() { const t = this.lapTime; if (t === null) return null; if (this.kind === 'corner') { this.ghost.use(null); return this.ghost.at(planT(this.cor.c.from) + t); } if (this.chase && this.kind === 'free') this.ghost.useLap(this.chase.lap); else if (this.ghostOf === 'record' && this.record) this.ghost.useLap(this.record.lap); else { const own = this.ghostOf === 'best' && this.bestRec; this.ghost.use(own ? this.bestRec : null, this.best); } if (t > this.ghost.T + 1.5) return null; return this.ghost.at(t); }
}
export { SEC };
