// The game without any drawing: laps, modes, session, corner practice, ghosts, co-driver marks. Runs in node for the tests.
import { Kart, DT, clamp, G, RPM_PER_MS } from './phys.js'; import * as PH from './phys.js';
const turn = PH.planSteer || ((s) => planAt(plan.steer, s));      // wheel angle on the plan line with the physics in use
import { plan, planAt, planH, planT, planIndex, sAtTime, ACT, L, LAP, wrapA } from './track.js';
import { PlanDriver } from './auto.js';
import { Driver } from './driver.js';
import { LapRec, review, section, SEC, F, STRIDE } from './coach.js';
import { PARK, wayOut, wayIn } from './pit.js';

export const TARGETS = [[48.173, 'The real track record'], [Math.round(LAP * 10) / 10, 'Perfect lap of the computer driver'], [49.6, 'An experienced driver'], [50.5, 'A good lap'], [52, 'A decent lap']];
export const MARKS = []; for (const a of ACT) { MARKS.push({ s: a.lift, k: 'lift', a }); if (a.on !== undefined) MARKS.push({ s: a.on, k: 'brake', a }); MARKS.push({ s: a.press, k: 'full', a }); }
const act = (i) => ACT[i];
export const CORNERS = [
  { id: 'T1', name: 'Turn 1', sec: 0, act: act(0), tip: 'Half throttle for two thirds of a second, or one quick breath.' }, { id: 'T2', name: 'Turn 2', sec: 1, act: act(1), tip: 'Lift early, turn once, touch the inside tyres late.' }, { id: 'T3-4', name: 'Turns 3 and 4', sec: 2, act: null, from: 150, to: 206, tip: 'Flat. Use the whole width, small movements of the wheel.' },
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

function blank() { return { t: 0, x: 0, y: 0, z: 0, h: 0, v: 0, vx: 0, vy: 0, r: 0, steer: 0, wheel: 0, thr: 0, brk: 0, rpm: 1450, slipF: 0, slipR: 0, ax: 0, ay: 0, roll: 0, pitch: 0, wheelSpin: [0, 0, 0, 0], s: 0, n: 0, hit: 0, scrape: 0, lap: 0, lapTime: null, paused: false, view: 'eye', lean: 0, headYaw: 0, lawn: 0, lock: 0, aLat: 0, aLon: 0, clutch: 1, impact: 0, hitX: 0, hitY: 0, side: 0, body: null, wheelZ: [0, 0, 0, 0], steerL: 0, steerR: 0, twist: 0, whipX: 0, whipY: 0, shiver: 0, mode: 'drive', pit: 0, gate: 0, focus: 5, bokeh: 0, dent: null }; }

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
    this.in = o.input; this.k = new Kart(); this.demo = new PlanDriver(); this.auto = true; this.paused = false; this.acc = 0; this.st = blank(); this.rec = new LapRec(); this.ghost = new Ghost(); this.ev = []; this.lineK = 1; this.kind = 'free';
    this.best = null; this.bestRec = null; this.laps = []; this.lapN = -1; this.t0 = 0; this.base = 0; this.mi = 0; this.ml = 0; this.lead = .17; this.sc = 0; this.hm = 0; this.sm = 0; this.stuck = 0; this.wrong = 0; this.sess = null; this.cor = null; this.done = null; this.cut = true; this.aT = 0; this.last = null; this.secI = 0; this.wait = 0; this.ghostOf = 'plan'; this.runs = []; this.job = null; this.dr = new Driver(); this.dc = 0; this.rv = 0; this.tc = 9; this.rail = null; this.next = 'free'; this.pitF = 1; this.gate = 0; this.gateV = 0; this.armed = 0; this.slowT = 0; this.clean = { why: null, rub: 0, lawn: 0 }; this.record = null; this.chase = null; this.park();
  }
  get tot() { return this.base + this.k.loc.S; } get lapTime() { return this.lapN >= 0 || this.kind === 'corner' ? this.k.t - this.t0 : null; }
  // ---------------------------------------------------------------- starts
  begin(tot) { this.dr.idle = false; this.base = tot - this.k.loc.S; this.lapN = Math.floor(tot / L); this.rec.clear(); this.sm = 0; this.sc = 0; this.hm = 0; this.acc = 0; this.cut = true; this.stuck = this.wrong = 0; this.done = null; this.secI = 0; this.dr.reset(); this.dc = 0; this.body(); this.body(); this.mark(); if (this.in) this.in.law.reset(this.k.z[6]); }
  mark() { const T = this.tot; this.ml = Math.floor(T / L); this.mi = 0; while (this.ml * L + MARKS[this.mi].s < T + .5) if (++this.mi >= MARKS.length) { this.mi = 0; this.ml++; } }
  // ---------------------------------------------------------------- pits: parked, led out, led in
  park() { this.auto = true; this.kind = 'pit'; this.cor = null; this.rail = null; this.paused = false; const k = this.k; k.place(PARK.x, PARK.y, PARK.h, 0); k.aim = 0; this.begin(-20); this.lapN = -1; this.dr.idle = true; if (this.idleSeed) this.dr.seed = this.idleSeed() & 0x7fffffff; this.pitF = 1; this.gate = this.gateV = 0; }
  // next = what the player starts when the trigger is pulled: 'free' | 'session'
  leave(next = 'free', sec = 600) { if (this.kind !== 'pit') this.park(); this.next = next; this.kind = 'out'; this.auto = true; this.rail = wayOut(); this.dr.idle = false; this.sess = next === 'session' ? { left: sec, len: sec, on: false, flag: false, over: false } : null; if (this.sess || !this.laps.length) this.laps = []; }
  handover() {
    const k = this.k, T = this.k.t; if (this.rail && !this.rail.done) { this.rail.s = this.rail.len; for (let i = 0; i < 40; i++) this.rail.step(k, DT); k.z[6] = 0; k.prev.set(k.z); this.dr.reset(); this.cut = true; } void T; this.rail = null; k.aim = null; k.loc.reset(k.z[0], k.z[1]); this.auto = false; this.kind = this.next; this.dr.idle = false; const c = this.cut; this.base = 0; const S = k.loc.S; this.base = S - L - k.loc.S; this.lapN = -1; this.rec.clear(); this.sm = this.sc = this.hm = 0; this.stuck = this.wrong = 0; this.done = null; this.secI = 0; this.mark(); this.armed = 0; this.in.law.reset(k.z[6]); this.cut = c; if (this.sess) { this.sess.on = true; this.ev.push({ k: 'go' }); } this.ev.push({ k: 'hand' });
  }
  // drive = true: from where the kart is (it is already rolling past the pit mouth), else from the usual place on the straight
  enter(drive = false) { const k = this.k; this.paused = false; this.rail = wayIn(drive ? k : null); this.auto = true; this.kind = 'in'; this.dr.idle = false; if (!drive) { this.cut = true; k.place(this.rail.x[0], this.rail.y[0], this.rail.h[0], this.rail.v[0]); this.dr.reset(); this.acc = 0; } }
  get mode() { return this.kind === 'pit' || this.kind === 'out' || this.kind === 'in' ? this.kind : 'drive'; }
  led(dt) { // one physics step in the pits
    const k = this.k; if (this.kind === 'pit') { if (this.dc === 0) { const q = this.dr.rest(k); this.idleT = q.thr; this.idleW = q.wheel; } k.carry(PARK.x, PARK.y, PARK.h, 0, 0, (this.idleW || 0) / 4, 0, this.idleT || 0, 0); } else this.rail.step(k, dt); if (++this.dc >= 8) { this.dc = 0; this.dr.step(k, this.kind === 'pit' ? this.idleT || 0 : k.z[7], k.z[8], 0, 0, 0); }
    const R = this.rail; if (R && R.done) { if (this.kind === 'out') this.handover(); else if (this.kind === 'in') { this.park(); this.ev.push({ k: 'parked' }); } }
  }
  demoStart() { this.auto = true; this.k.steerLag = .03; this.k.steerRate = 4; this.kind = 'demo'; this.sess = null; this.cor = null; this.k.reset(30); this.begin(30); this.lapN = -1; }
  rolling() { this.auto = false; this.kind = 'free'; this.sess = null; this.cor = null; const k = this.k, R = RESTART; k.reset(R.s, R.v, R.off); k.z[2] = roadH(R.s) + R.turn; k.after(); this.begin(R.s - L); this.paused = false; }
  standing() { this.auto = false; this.kind = 'free'; this.sess = null; this.cor = null; this.k.place(PIT.x, PIT.y, PIT.h, 0); this.begin(this.k.loc.s - L); this.paused = false; }
  session(sec = 600) { this.leave('session', sec); }
  corner(i, again = false) { const c = CORNERS[i]; this.auto = false; this.kind = 'corner'; this.sess = null; if (!again || !this.cor || this.cor.i !== i) this.runs = []; this.cor = { i, c }; this.k.reset(c.from); this.begin(c.from); this.lapN = 0; this.t0 = this.k.t; this.secI = c.sec; this.paused = false; }
  restart() { if (this.kind === 'corner') this.corner(this.cor.i, true); else if (this.kind === 'session') this.session(this.sess.len); else this.rolling(); }
  recover() { if (this.kind === 'corner') return this.corner(this.cor.i, true); this.spoil('put back on the track'); const T = this.tot - 2, s = mod(T, L), k = this.k, sm = this.sm; k.reset(s, 11 / 3.6); this.base = T - k.loc.S; this.acc = 0; this.cut = true; this.dr.reset(); this.dc = 0; this.body(); this.body(); this.stuck = this.wrong = 0; this.sm = sm; this.mark(); this.in.law.reset(k.z[6]); }

  // ---------------------------------------------------------------- one physics step
  step() {
    const k = this.k; if (this.kind === 'pit' || this.kind === 'out' || this.kind === 'in') return this.led(DT); if (this.auto) this.demo.drive(k); else { this.in.command(k); this.roll(k); if (this.sess && this.sess.over) { k.cmd.thr = 0; k.cmd.brk = .25; } } const S0 = k.loc.S; k.step(); if (++this.dc >= 8) { this.dc = 0; this.body(); } const S1 = k.loc.S, T = this.base + S1, n = Math.floor(T / L);
    if (n > this.lapN && this.kind !== 'corner') { const u = S1 > S0 ? clamp(((this.lapN + 1) * L - this.base - S0) / (S1 - S0), 0, 1) : 1, tc = k.t - DT * (1 - u), was = this.lapN; this.lapN = n; if (was >= 0) this.finish(tc - this.t0); this.t0 = tc; this.rec.clear(); this.sm = 0; this.sc = 0; this.secI = 0; this.fresh(); if (was < 0 && !this.auto) this.ev.push({ k: 'start' }); }
    if (k.hitN > this.hm) this.hm = k.hitN; this.judge(k);
    if (++this.sc >= 8) { this.sc = 0; if (this.lapN >= 0 && !this.auto) { const s = Math.min(T - (this.kind === 'corner' ? 0 : this.lapN * L), L); if (s > this.sm) this.sm = s; this.rec.push(k.t - this.t0, this.sm, k, this.hm); } this.hm = 0; }
    if (this.auto) return; const v = Math.max(k.v, 1), m = MARKS[this.mi], d = this.ml * L + m.s - T; if (d < v * this.lead) { if (d > -3) this.ev.push({ k: 'mark', m: m.k, a: m.a }); if (++this.mi >= MARKS.length) { this.mi = 0; this.ml++; } }
  }
  // no reverse gear on a rental kart: after a nose-in stop the brake trigger, held, rolls the kart back at walking pace (in life a push off the tyres by hand)
  roll(k) {
    this.tc = k.contact ? 0 : this.tc + DT; const b = this.in.brk, v = k.z[3]; if (this.rv > 0) { if (b < .12 || this.in.thr > .12) this.rv = 0; } else if (b > .25 && Math.abs(v) < .4 && (this.tc < 4 || Math.abs(wrapA(k.z[2] - planH(k.loc.s))) > .6)) { this.rv -= DT; if (this.rv < -.35) this.rv = 1; } else this.rv = 0;
    k.rev = this.rv > 0 ? 1 : 0; if (k.rev) k.cmd.brk = 0;
  }
  // does this lap count for the leaderboard? In order over the whole track (the locator guarantees that), without leaning on the tyres, cutting the grass or help
  fresh() { const c = this.clean; c.why = null; c.rub = c.lawn = c.lost = 0; } spoil(why) { if (!this.clean.why) this.clean.why = why; }
  judge(k) { const c = this.clean; if (c.why || this.auto) return; if (!k.soft && k.hitN > 3.4) c.why = 'hit the tyres hard'; else if (!k.soft && k.contact && (c.rub += DT) > 2) c.why = 'leaned on the tyres'; else if (k.lawn > .9 && (c.lawn += DT) > .30) c.why = 'cut across the grass'; else if (k.rev) c.why = 'rolled backwards'; }
  body() { const k = this.k, a = this.auto || !this.in; this.dr.step(k, a ? k.cmd.thr : this.in.thr, a ? k.cmd.brk : this.in.brk, k.jx, k.jy, k.jw); k.jx = k.jy = k.jw = 0; }
  finish(t) {
    const prev = this.best, bad = this.clean.why, lap = { n: this.laps.length + 1, t, rev: null, kind: this.kind, bad, splits: null }, best = !bad && (this.best === null || t < this.best); this.laps.push(lap); if (this.laps.length > 10) this.laps[this.laps.length - 11].rec = null; const R = this.rec.copy(); lap.rec = R; { const c = SPLITS.map(q => R.timeAt(q)), m = [Math.round(c[0] * 1000), Math.round((c[1] - c[0]) * 1000)]; m.push(Math.round(t * 1000) - m[0] - m[1]); lap.splits = m; } this.job = () => { lap.rev = review(R, t); this.last = lap; this.ev.push({ k: 'review', lap, best }); }; if (best) { this.best = t; this.bestRec = R; } this.ev.push({ k: 'lap', lap, best, prev });
    if (this.sess && this.sess.flag) { this.sess.over = true; this.ev.push({ k: 'over' }); }
  }
  // ---------------------------------------------------------------- one picture
  gates(dt) { // barrier and pit ambience follow the kart
    const R = this.rail, open = R && R.s > R.gate - (this.kind === 'out' ? 8.5 : 10) && R.s < R.gate + 5 ? 1 : 0; this.gateV += ((open - this.gate) * 14 - 6.6 * this.gateV) * Math.min(dt, .05); this.gate = clamp(this.gate + this.gateV * dt, 0, 1.02); const k = this.k, near = this.kind === 'pit' || this.rail ? clamp((-44 - k.z[0]) / 9 + .35, 0, 1) : 0; this.pitF += (near - this.pitF) * (1 - Math.exp(-dt / .5)); if (this.pitF < .002) this.pitF = 0;
    // slow on the asphalt strip in front of the pit mouth, off the throttle: the game takes over
    if (this.mode === 'drive' && !this.auto && this.kind !== 'corner') { const l = k.loc, y = k.z[1], tot = this.tot; if (this.armed < tot) this.armed = tot; const z = l.over > -.55 && l.over < 2.2 && y > 31.5 && y < 47 && k.z[3] > .4 && k.z[3] < 6.9 && Math.abs(wrapA(k.z[2] - planH(l.s))) < .55 && this.in.thr < .35 && this.lapN >= 0; this.slowT = z ? this.slowT + dt : 0; if (this.slowT > .25) { this.slowT = 0; this.enter(true); this.ev.push({ k: 'pitin' }); } }
  }
  frame(dt) {
    const s = this.st, k = this.k; if (dt > .1 && !this.paused && this.lapN >= 0 && (this.clean.lost = (this.clean.lost || 0) + dt - .1) > 1) this.spoil('the picture was too slow'); dt = Math.min(dt, .1);      // below ten pictures a second the game runs in slow motion
    if (this.job) { const j = this.job; this.job = null; j(); }
    if (!this.paused) {
      this.gates(dt); this.acc += dt; let n = Math.floor(this.acc / DT); this.acc -= n * DT; while (n-- > 0) this.step(); const S = this.sess; if (S && !S.over) { if (!S.on && k.v > .4 && this.mode === 'drive') { S.on = true; this.ev.push({ k: 'go' }); } if (S.on) { S.left -= dt; if (S.left <= 0 && !S.flag) { S.left = 0; S.flag = true; this.ev.push({ k: 'flag' }); if (this.lapN < 0) { S.over = true; this.ev.push({ k: 'over' }); } } } if (S.left < 0) S.left = 0; }
      if (!this.auto) { // corner results and the short note after each corner
        if (this.kind === 'corner') { const c = this.cor.c; if (!this.done && this.sm >= c.to) { const q = section(this.rec, c.sec, c.from, c.to); this.done = q; this.runs.push(q.loss); this.wait = 0; this.ev.push({ k: 'corner', q }); } if (this.done) this.wait += dt; }
        else if (this.lapN >= 0 && this.secI < SEC.length && this.sm > SEC[this.secI].b + 1.5) { const q = section(this.rec, this.secI); this.secI++; this.ev.push({ k: 'sec', i: this.secI - 1, q }); }
        const slow = k.v < 1.2, bad = wrapA(k.z[2] - planH(k.loc.s)); this.stuck = slow && (this.in.thr > .3 || k.contact) ? this.stuck + dt : 0; this.wrong = Math.abs(bad) > 1.9 && k.v > .5 ? this.wrong + dt : 0;
      }
    }
    this.fill(dt); return s;
  }
  fill(dt) {
    const s = this.st, k = this.k, z = k.z, p = k.prev, u = clamp(this.acc / DT, 0, 1), o = k.o; s.t = k.t; s.x = p[0] + (z[0] - p[0]) * u; s.y = p[1] + (z[1] - p[1]) * u; s.h = p[2] + (z[2] - p[2]) * u; s.vx = z[3]; s.vy = z[4]; s.r = z[5]; s.v = k.v; s.w4 = k.w4; s.bog = k.bog; s.steer = p[6] + (z[6] - p[6]) * u; s.wheel = 4 * s.steer; s.thr = z[7] < .004 ? 0 : z[7]; s.brk = z[8] < .004 ? 0 : z[8]; s.rpm = k.rpm; s.slipF = k.slipF; s.slipR = k.slipR; s.ax = k.axf; s.ay = k.ayf; s.aLat = k.ayf / G; s.aLon = k.axf / G; s.roll = k.roll; s.pitch = k.pitch;
    for (let i = 0; i < 4; i++) s.wheelSpin[i] = (k.spinPrev[i] + (k.spin[i] - k.spinPrev[i]) * u) % 6.283185307179586; s.impact = this.paused ? 0 : k.hitN; s.scrape = k.frame(); s.hit = this.paused ? 0 : k.hit; if (this.paused) s.scrape = 0; s.hitX = k.hitX; s.hitY = k.hitY; s.side = k.contactSide; s.s = k.loc.s; s.n = k.loc.n; s.lawn = k.lawn; s.dent = k.dent; s.lock = o[7]; s.clutch = clamp((s.v * 3.6 - 9) / 12, 0, 1); s.lap = this.lapN + 1; s.lapTime = this.lapTime; s.paused = this.paused; s.mode = this.mode; s.aim = k.aim || 0; s.pit = this.pitF; s.gate = this.gate; this.dr.out(clamp((this.dc + u) / 8, 0, 1), s);
  }
  // gaps in seconds, + = slower
  get dRef() { const t = this.lapTime; if (t === null) return null; const s = this.kind === 'corner' ? this.k.loc.s : Math.min(this.tot - this.lapN * L, L); return this.kind === 'corner' ? t - (planT(s) - planT(this.cor.c.from)) : t - (s < 0 ? 0 : planT(s)); }
  get dBest() { const t = this.lapTime; if (t === null || !this.bestRec || this.kind === 'corner') return null; const s = this.tot - this.lapN * L; return s < 1 ? 0 : t - this.bestRec.timeAt(Math.min(s, L - .02)); }
  ghostState() { const t = this.lapTime; if (t === null) return null; if (this.kind === 'corner') { this.ghost.use(null); return this.ghost.at(planT(this.cor.c.from) + t); } if (this.chase && this.kind === 'free') this.ghost.useLap(this.chase.lap); else if (this.ghostOf === 'record' && this.record) this.ghost.useLap(this.record.lap); else { const own = this.ghostOf === 'best' && this.bestRec; this.ghost.use(own ? this.bestRec : null, this.best); } if (t > this.ghost.T + 1.5) return null; return this.ghost.at(t); }
}
export { SEC };
