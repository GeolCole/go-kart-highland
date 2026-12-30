// The race day inside a race object (race.js, option `day`): from the pits over the warm-up lap, the qualifying lap and the lap to the grid into the box, and in the second object from the lights over the flag and the lap back into a lane.
// Which decision falls when is written in raceday.js (functions of a table and the time). Here the table is filled, the decisions are carried out, and the computer drivers are led wherever there is no racing line: out, in, in the box.
// leads = true: this page decides everything. false (over the network): wave, end of qualifying, lights and "home" come from outside through call(), close(), begin(), seat(); both gates and the lanes of the own karts every page finds by itself, they have to follow the karts it sees.
// Karts that are moved from outside (kind 'remote') get their part only through set(); all others from what this page knows about them.
import { DT, clamp } from './phys.js';
import { L, planH, wrapA } from './track.js';
import { Yard, spot } from './yard.js';
import { Follower } from './pitway.js';
import * as D from './raceday.js';
const P = D.PART, R = D.RULE;
const APPROACH = 63, LATEST = 30, LETGO = 14, ZONE = 45;       // m before the pole: here the computer drivers begin the way in, and not later than here; nearer than LETGO nobody turns away again; ZONE: this near to his box the brake rolls a person back
const BACK = 10.4;                                  // m/s on the lap back
const HALT = 56, QUEUE = 75;                       // m before the first box: whoever does not know his place for certain stops here and nobody lines up earlier; from here on somebody who stands is in the queue, not in the way
const WATCH = [-56.8, 64.1];                       // the marshal who waves them out

export class Day {
  // o: yard, seats, from (first object), home: true = whoever is not in a lane RULE.home seconds after the last one has finished is put there
  constructor(r, o = {}) {
    const old = o.from && o.from.day, n = r.n; this.r = r; this.first = r.mode === 'quali'; this.yard = o.yard || old && old.yard || new Yard(); this.leads = o.leads !== false; this.sends = !!o.home;
    this.K = []; this.a = []; for (let i = 0; i < n; i++) { this.K.push({ i, p: this.first ? P.pits : P.race, S: 0, v: 0, x: 0, y: 0, pz: 0, lane: 0, place: 0, tp: 0, tw: NaN, t0: NaN, tb: NaN, best: null, g: 0, miss: 0, back: 0, gone: false }); this.a.push({ F: null, wt: 0, x: 0, y: 0, S0: NaN, goal: NaN, e: 0, dev: NaN, d: NaN, side: 0, ang: 0, how: 0, still: 0, stand: 0, turned: 0, slow: 0, place: 0, final: false, told: 0, given: false, cv: 10.4 }); }
    this.last = null; this.og = null; this.over = false; this.tc = NaN; this.tl = NaN; this.tab = []; this.ord = this.K.map((_, i) => i); this.fixed = null; this.cars = []; this.allHome = false; this.nput = 0; this.held_ = 0; this.f = { pz: 0, S: 0, moved: 0, over: false, box: 0, still: false, done: false, ok: false };
  }
  // everybody into his lane; seats: [{ lane, place }] for each kart (with x, y, h: exactly there, as seats() gives them after a race), or none: raceday.js makes them
  lanes(seats) { const r = this.r, Q = seats || D.seats(r.n, r.seed); for (let i = 0; i < r.n; i++) { this.sit(i, Q[i].lane, Q[i].place, D.HOLD, Q[i].h === undefined ? null : Q[i]); r.karts[i].S0 = r.karts[i].kart.loc.S; } this.yard.shut(); this.sort(); this.see(0); }
  // a kart into a place in a lane, S = its distance from now on, at = { x, y, h } exactly there
  sit(i, lane, place, S, at = null) { const r = this.r, q = r.karts[i], k = q.kart, w = this.K[i], a = this.a[i], o = at || spot(lane, place); k.place(o.x, o.y, o.h, 0); r.base[i] = Math.round((S - k.loc.S) / L) * L; r.S[i] = w.S = r.base[i] + k.loc.S; w.lane = lane; w.place = place; w.pz = k.pz; w.x = o.x; w.y = o.y; a.x = o.x; a.y = o.y; a.F = null; a.stand = a.still = 0; q.body.reset(); q.dc = 0; if (q.driver) q.driver.reset(); if (r.con) r.con.loose(i); }
  // stands in the pits
  stays(w) { return !w.gone && w.pz === 1 && (w.p === P.parked || w.p === P.pits || w.v < .5); }
  // a place in a lane while others stand there: not every one of them stands exactly on his mark, so stay 2.15 m behind the middle of the one in front
  behind(i, lane, place) { const r = this.r, o = { ...spot(lane, place) }, c = Math.cos(o.h), s = Math.sin(o.h), Z = this.yard.still.filter(q => q.lane === lane).map(q => q.z); for (let j = 0; j < r.n; j++) { const w = this.K[j]; if (j !== i && this.stays(w)) Z.push(r.karts[j].kart.z); }
    let b = 0; for (let m = 1; m;) { m = 0; for (const z of Z) { const dx = z[0] - o.x, dy = z[1] - o.y, u = b + dx * c + dy * s; if (u < 2.149 && u > -2.149 && Math.abs(dy * c - dx * s) < 1.35) m = Math.max(m, 2.15 - u); } b += m; } o.x -= b * c; o.y -= b * s; return o; }
  // The second object: everybody stands where he has stopped. Whoever stands beside his box or crooked is pushed straight while the lights come on (no jump); whoever is not there at all is put there, and whoever stands so far over his line that he would be in somebody else, because now they are solid again
  boxes(from) {
    const r = this.r, old = from && from.day; r.grid.forEach((i, j) => {
      const s = D.slot(j), k = r.karts[i].kart, a = this.a[i], b = old && old.a[i], how = b ? b.how : 0, in_ = how === 1 || how === 2; a.place = j + 1; a.final = true; a.how = how; a.d = in_ ? b.d : NaN; let put = !in_; const sec = old ? D.slow(in_ ? b.d : 0, how) : 0;
      if (how === 2) for (let h = 0; h < r.n && !put; h++) if (h !== i) { const z = r.karts[h].kart.z, c = Math.cos(k.z[2]), q = Math.sin(k.z[2]), dx = z[0] - k.z[0], dy = z[1] - k.z[1]; if (Math.abs(dx * c + dy * q) < 2.02 && Math.abs(dy * c - dx * q) < 1.42) put = true; }
      let ds = s.S - .3 - k.loc.S; ds -= Math.round(ds / L) * L; const q = r.karts[i], w = Math.hypot(ds, s.e - k.loc.e); if (how > 2 && w < 7 && r.owns(i)) { r.base[i] = Math.round((s.S - k.loc.S) / L) * L; r.S[i] = r.base[i] + k.loc.S; q.marshal = clamp(1.4 * w, 1.2, 3.4); q.mn = 0; q.m0 = 0; r.w.mt[i] = s.e; q.mfrom = { x: k.z[0], y: k.z[1], h: k.z[2], S: s.S - .3, e: s.e, T: q.marshal }; put = false; }
      else if (put) { r.put(i, s.S - (how === 2 ? 0 : .3), s.e, 0); this.nput++; } else r.base[i] = Math.round((s.S - k.loc.S) / L) * L;
      q.S0 = q.marshal > 0 ? s.S - .3 : r.base[i] + k.loc.S; const v = old && old.K[i]; if (v) { const w = this.K[i]; w.lane = v.lane; w.place = v.place; w.gone = v.gone; } if (sec > 0 && r.owns(i) && !(v && v.gone)) { a.slow = sec; r.ev.push({ k: 'slow', i, sec, d: in_ ? -b.d : null }); } });
    this.sort(); this.see(0);
  }
  part(i) { return this.K[i].p; }
  // everybody in the order of the table, whoever has left at the end
  order() { return this.ord; }

  // ---------------------------------------------------------------- the decisions, carried out. t = when it was decided (may lie a little in the past), default now
  call(i, t = this.r.t) { const a = this.a[i], w = this.K[i], q = this.r.karts[i], z = q.kart.z; this.last = { i, t }; w.tw = t; a.x = z[0]; a.y = z[1]; if (q.driver) { const c = q.driver.c, p = 1 - c.skill, G = q.driver.rng; a.wt = .25 + .5 * c.react * (1 + G.u()) + (G.u() < .04 + .10 * p ? G.r(.8, 2.6) : 0); } this.r.ev.push({ k: 'wave', i }); this.to(i, P.called, t); }
  gate(way, want) { this.yard[way].want = want; this.r.ev.push({ k: 'gate', way, want }); }
  // qualifying is over. order (from outside) = the places, first one first: it counts more than what this page has worked out
  close(t = this.r.t, order = null) { if (order) this.fixed = order.slice(); if (this.over) return order ? this.table() : undefined; this.over = true; this.tc = t; this.r.ev.push({ k: 'closed', t }); this.table(); }
  show(i, lane) { const w = this.K[i], a = this.a[i]; w.lane = lane; a.given = true; if (a.F && a.F.way === 'in') a.F.go('in', lane, this.r.karts[i].kart); this.r.ev.push({ k: 'lane', i, lane }); }
  begin() { if (!this.first || this.r.phase === 'over') return; this.r.phase = 'over'; this.r.ev.push({ k: 'over' }); }
  // Straight into a lane: whoever has not come home in time or skips the lap back, and (network) whoever comes back after his line was dead. In the first object he waits for the wave again, in the second one he is free
  seat(i, lane = 0, place = 0, S = this.first ? D.HOLD : this.r.S[i]) {
    const w = this.K[i], K = this.K; w.gone = false; if (!lane) lane = this.free(i); if (!place) { place = 1; for (let j = 0; j < K.length; j++) if (j !== i && this.stays(K[j]) && K[j].lane === lane) place = Math.max(place, K[j].place + 1); place = Math.min(place, 8); }
    this.sit(i, lane, place, S, this.behind(i, lane, place)); this.a[i].given = true; w.g = 0; if (this.first) { w.tw = NaN; this.to(i, P.pits); } this.sort();
  }
  free(i) { const K = this.K, c = [0, 0, 0, 0]; for (const s of this.yard.still) if (s.lane) c[s.lane]++; return D.lane(K.filter(w => w.i !== i), c); }
  // a row from outside: { p, tp, tw, t0, best, tb, lane, place, miss }, any of them. For karts that others move, and for everybody when this page comes into a race that is already running
  set(i, o) {
    const w = this.K[i], a = this.a[i], r = this.r, q = r.karts[i]; for (const f of ['tw', 't0', 'best', 'tb', 'lane', 'place', 'miss']) if (o[f] !== undefined) w[f] = o[f]; if (o.p !== undefined) { if (o.p <= P.called && w.lane && w.place && (o.p !== w.p || o.lane)) this.sit(i, w.lane, w.place, D.HOLD); if (o.p !== w.p) this.to(i, o.p, o.tp, true); else if (o.tp !== undefined) w.tp = o.tp; } if (o.best !== undefined && o.best !== null && q.best === null) { q.best = o.best; if (this.first && !q.done) { q.laps.push(o.best); q.done = true; q.time = w.t0 + o.best; } }
    if (w.tw === w.tw && (!this.last || w.tw > this.last.t)) this.last = { i, t: w.tw }; a.F = null; this.sort();
  }
  // the kart has another driver now (person, computer, somebody at another page): the small driver of the pits finds his way from wherever it is
  adopt(i) { const q = this.r.karts[i], a = this.a[i], w = this.K[i]; a.F = null; a.wt = 0; q.kart.rev = 0; if (!q.driver) return; q.driver.mode = 'race'; q.driver.limitV = 99; q.driver.goal = NaN; q.driver.wait = 99; a.goal = NaN; if (w.p === P.set || w.p === P.box) this.aimFor(i); else if (w.p === P.back) { q.driver.cool(BACK); a.cv = q.driver.coolV; } }

  // ---------------------------------------------------------------- what every kart does now
  // t = when the part began: on the line the exact time, otherwise now. quiet = somebody else has said so
  to(i, p, t, quiet = false) {
    const r = this.r, w = this.K[i], a = this.a[i], q = r.karts[i], was = w.p; if (p === was) return; w.p = p; if (!quiet && p === P.quali) w.t0 = q.t0; if (!quiet && p === P.set && was !== P.box) w.best = q.best; if (t === undefined) t = p === P.quali && w.t0 === w.t0 ? w.t0 : p === P.set && was === P.quali && q.best !== null ? w.t0 + q.best : r.t; w.tp = t; const e = { k: 'part', i, p, was, t };
    if (p !== P.box) { if (!quiet || p < P.box) w.tb = NaN; } else if (!(w.tb === w.tb)) w.tb = t; if (p === P.set && was !== P.box) { a.S0 = NaN; a.goal = NaN; this.aimFor(i); } if (p === P.back) { a.given = false; if (q.driver) { q.driver.cool(BACK); a.cv = q.driver.coolV; } }
    if (p === P.in) { if (!quiet && !a.given) this.show(i, this.free(i)); e.lane = w.lane; } if (p === P.parked) { const s = q.kart.stall; if (!quiet && s && s.lane) { w.lane = s.lane; w.place = s.place; } e.lane = w.lane; e.place = w.place; } if (p === P.out && was > P.out && q.driver) q.driver.reset(); if (!quiet) r.ev.push(e); this.sort();
  }
  // where his box is. dev = so far behind the line this driver stops: a champion within a few centimetres, on the first day anything up to 60, and now and then 10 to 30 over it
  aimFor(i) {
    const r = this.r, a = this.a[i], q = r.karts[i], T = this.tab.find(t => t.i === i), j = (T ? T.place : r.n) - 1; if (!(a.S0 === a.S0)) a.S0 = Math.max(0, this.K[i].best !== null ? Math.floor(r.S[i] / L) * L : r.S[i]); const g = D.goal(a.S0, j), e = D.slot(j).e; if (q.driver && !(a.dev === a.dev)) { const G = q.driver.rng, p = 1 - q.driver.c.skill; a.dev = G.u() < .22 * p * p ? -G.r(.10, .30) : .05 + .03 * G.u() + .52 * p * Math.sqrt(G.u()); }
    if (g === a.goal && e === a.e) return; a.goal = g; a.e = e; if (q.driver) { const w = q.driver.wait; if (q.driver.goal !== q.driver.goal) { q.driver.cool(10.4); a.cv = q.driver.coolV; } q.driver.grid(g - a.dev, e); q.driver.wait = w; }
  }
  // who sees and touches whom, and which karts stand on the ground for the small driver. A ghost sees nobody and nobody sees him (his own layer): otherwise he would stop behind the karts in their boxes, which are ghosts too, and stand there until the lights are due
  sort() {
    const r = this.r, w = r.w, C = r.con; let ch = false; this.cars.length = 0; for (let i = 0; i < r.n; i++) { const v = this.K[i], k = r.karts[i].kart, gh = D.ghost(v) || v.gone ? 1 : 0, back = v.p >= P.back ? 2 : 0; if (!gh) this.cars.push(k); w.lay[i] = gh ? 10 + i : k.pz === 1 ? 1 : back; if (C) { if (C.gh[i] !== gh || C.lay[i] !== back) ch = true; C.gh[i] = gh; C.lay[i] = back; } } if (ch) C.wake();
  }

  // 120 times a second: facts about the karts, and for the own ones the part that follows from them
  see(dt) {
    const r = this.r, y = this.yard, f = this.f; let ch = false; for (let i = 0; i < r.n; i++) {
      const w = this.K[i], a = this.a[i], q = r.karts[i], k = q.kart, z = k.z; w.S = r.base[i] + k.loc.S; w.v = k.v; w.x = z[0]; w.y = z[1]; if (w.pz !== k.pz) { w.pz = k.pz; ch = true; } if (w.gone) continue;
      if (k.pz === 1) y.see(k, dt, this.cars); else if (k.stall && k.stall.lane) { k.stall.lane = 0; k.stall.still = 0; k.stall.ok = false; } a.stand = k.v < .2 ? a.stand + dt : 0; a.turned = k.pz === 0 && Math.abs(wrapA(z[2] - planH(k.loc.s))) > 1.9 ? a.turned + dt : 0;
      let how = 0; if ((w.p === P.set || w.p === P.box) && a.goal === a.goal) { a.ang = wrapA(z[2] - planH(k.loc.s)); a.d = D.toLine(w.S, a.goal, a.ang); a.side = k.loc.e - a.e; how = a.d < 60 ? D.inBox(a.d, a.side, a.ang) : 0; a.still = k.v < .15 ? a.still + dt : 0; a.how = how; }
      if (!r.owns(i)) { this.ghosts(i, w, a, k); continue; } if (w.p === P.box) { if (a.still < .1) w.tb = NaN; else if (w.tb !== w.tb && a.still >= D.settle(how, q.kind === 'ai')) w.tb = r.t; }
      f.pz = k.pz; f.S = w.S; f.moved = Math.hypot(z[0] - a.x, z[1] - a.y); f.over = this.over || !!w.miss; f.box = how; f.still = how > 0 && a.still >= D.settle(how, q.kind === 'ai'); f.done = q.done || r.phase === 'over'; f.ok = !!(k.stall && k.stall.ok); const p = D.part(w.p, f); if (p !== w.p) this.to(i, p); this.ghosts(i, w, a, k);
    } if (ch) this.sort();
  }
  // Whoever stands in the way where nobody can get round him is a ghost until he moves again and is clear of everybody: whose turn it is and who does not go (until he is on the track), on the grid beside his box, on the lap back, anywhere before the race and in the pits when he has not moved for `idle` seconds.
  // Not whoever only waits behind somebody. Whoever drives or stands against the traffic for more than two and a half seconds is one too, everywhere but in the race itself: two nose to nose would stand there for ever, each waiting for the other
  ghosts(i, w, a, k) {
    let g = 0; const p = w.p, x = p === P.set ? this.pole(i) : 99; if (D.asleep(w, this.r.t) || a.turned > 2.5 && p > P.out && p < P.in && p !== P.box && p !== P.race) g = 1; else if (a.stand > 2 && !w.g && p !== P.box && p !== P.parked && p > P.called) { if ((x < HALT - 4 && x > -20 || a.stand > 6 && p === P.back || a.stand > R.idle && (p < P.race || k.pz)) && !this.waits(i)) g = 1; } else if (w.g && p !== P.parked && p !== P.box && (k.v < .5 || this.inside(i))) g = 1;
    if (g !== w.g) { w.g = g; this.r.ev.push({ k: 'ghost', i, on: g }); this.sort(); }
  }
  // metres to the first box
  pole(i) { const a = this.a[i]; return a.goal === a.goal ? a.goal - this.K[i].S + 1.8 * (a.place - 1) : 1e9; }
  // is this ghost inside somebody who is solid?
  inside(i) { const r = this.r, z = r.karts[i].kart.z, c = Math.cos(z[2]), s = Math.sin(z[2]), C = r.con; for (let j = 0; j < r.n; j++) { if (j === i || D.ghost(this.K[j]) || this.K[j].gone || C && C.lay[i] !== C.lay[j]) continue; const b = r.karts[j].kart.z, dx = b[0] - z[0], dy = b[1] - z[1]; if (Math.abs(dx * c + dy * s) < 2.05 && Math.abs(dy * c - dx * s) < 1.45) return true; } return false; }
  // does he stand because somebody is in front of him, or because the gate is shut? (Not if that one stands against the traffic: he will never go on)
  waits(i) { const r = this.r, z = r.karts[i].kart.z, c = Math.cos(z[2]), s = Math.sin(z[2]); if (this.K[i].p === P.out && z[0] > -46 && this.yard.out.a < .85) return true; for (let j = 0; j < r.n; j++) { if (j === i || D.ghost(this.K[j]) || this.K[j].gone || this.a[j].turned > 2.5) continue; const b = r.karts[j].kart.z, dx = b[0] - z[0], dy = b[1] - z[1], x = dx * c + dy * s; if (x > .8 && x < 3.6 && Math.abs(dy * c - dx * s) < 1.4) return true; } return false; }
  // the table of places. Whoever has his time hears of every change until his place is final
  table() {
    const T = this.fixed ? this.fixed.map((i, n) => ({ i, place: n + 1, final: true })) : D.placing(this.K, this.r.t, this.over); this.tab = T; const O = this.ord = T.map(q => q.i); if (O.length < this.r.n) for (let i = 0; i < this.r.n; i++) if (!O.includes(i)) O.push(i); for (const { i, place, final } of T) { const a = this.a[i], w = this.K[i]; a.final = final; if (a.place !== place) { a.place = place; if (w.p === P.set || w.p === P.box) this.aimFor(i); } const c = place * 2 + (final ? 1 : 0); if ((w.p >= P.set || final) && a.told !== c) { a.told = c; this.r.ev.push({ k: 'place', i, place, final }); } }
  }
  // his time is there: into the table at once, so that his place is known in the same step
  lap(i) { this.K[i].best = this.r.karts[i].best; this.table(); return this.a[i].place; }
  // Computer drivers, ten times a second. Warm-up lap: relaxed, and everybody falls back a little so that his timed lap is free, further if the one in front is slower; full speed from the last corner on.
  // Lap to the grid: nobody lines up before his place is final. When that will be is known (sure): he drives so that he is there just then, and if he is there earlier he waits before the grid
  pace(i) {
    const r = this.r, w = this.K[i], a = this.a[i], A = r.karts[i].driver; if (!A || a.F || r.karts[i].kind !== 'ai') return;
    if (w.p === P.back) { const V = Math.min(this.after(i), this.tail(i)); A.coolV = V; if (A.limitV < V) A.limitV = Math.min(V, A.limitV + .25); return; }
    if (w.p === P.warm) { if (w.S > L - 105 || this.over || w.miss) { if (A.mode === 'cool') { A.mode = 'race'; A.limitV = 99; } return; } if (A.mode !== 'cool') A.cool(11.3); let d = 1e9, f = -1, V = 11.4, b = 1e9; const man = (j) => r.w.hum ? r.w.hum[j] > 0 : r.karts[j].kind !== 'ai', gap = (x, slower, m) => clamp(11.4 + .11 * (x - 11 * clamp(2.4 + 50 * slower, 1.6, m)), 7.4, 11.4), gapP = (x, slower) => clamp(11.4 + .16 * (x - 20 - 11 * clamp(1.4 + 55 * slower, 1.6, 12)), 7, 11.4);
      for (let j = 0; j < r.n; j++) { const v = this.K[j]; if (j === i || v.gone || v.g || v.pz || v.p !== P.warm && v.p !== P.quali) continue; let x = v.S - w.S; x -= Math.floor(x / L) * L; if (x < d) { d = x; f = j; } if (man(j)) { if (x < 200) V = Math.min(V, gapP(x, A.c.pace - Math.min(.93, r.w.rp ? r.w.rp[j] : .93))); b = Math.min(b, L - x); } }
      if (f >= 0 && !man(f)) V = Math.min(V, gap(d, A.c.pace - (r.karts[f].driver ? r.karts[f].driver.c.pace : .93), 6)); if (b < 30) V = Math.max(V, 10.8); A.coolV = V; if (A.limitV < V) A.limitV = Math.min(V, A.limitV + .25); }
    else if (w.p === P.set) { const x = this.pole(i); let V = a.cv; if (a.final) A.wait = 99; else { V = clamp((x - HALT - 6) / Math.max(1, this.sure(i) - r.t), 6.5, a.cv); A.wait = x < HALT ? 0 : x < HALT + 30 ? 1.2 + .3 * (x - HALT) : 99; V = Math.min(V, A.wait); } A.coolV = V; if (A.limitV < V) A.limitV = Math.min(V, A.limitV + .25); }
  }
  // The lap back ends in a queue at walking pace before the way in: come up to its end gently and in line, not at full pace and past it
  tail(i) { const S = this.K[i].S; let V = 99; for (const q of this.K) { if (q.i === i || q.gone || q.g || q.pz || q.p !== P.back && q.p !== P.in) continue; let d = q.S - S; d -= Math.floor(d / L) * L; if (d < 60) V = Math.min(V, Math.sqrt(q.v * q.v + 2.4 * Math.max(0, d - 5))); } return Math.max(2, V); }
  // In the queue before the way in two karts can stand side by side, each a little in front of the other one's nose: both would wait. Whoever is further along goes first and does not look at the other one.
  // A person beside me goes first unless I am clearly in front or he stands there and does not move
  // Before the way in begins (the first metres of the approach) the small driver would measure from its beginning, stop 3 m too early or not see a kart that stands before it: the others are pushed forward by the same length there
  front(i) {
    const r = this.r, F = this.a[i].F, z = r.karts[i].kart.z, W = F.P, c = Math.cos(W.h[0]), sn = Math.sin(W.h[0]), b = F.i < 1 ? (W.x[0] - z[0] + .5 * Math.cos(z[2])) * c + (W.y[0] - z[1] + .5 * Math.sin(z[2])) * sn : 0, S = this.K[i].S, e = r.karts[i].kart.loc.e, out = this.fl || (this.fl = []); out.length = 0; for (const q of this.K) {
      if (q.i === i || D.ghost(q) || q.gone) continue; const o = r.karts[q.i], k = o.kart; if (k.pz === 0) { let d = q.S - S; d -= Math.round(d / L) * L; if (d < .15 && d > -3.4 && Math.abs(k.loc.e - e) > .9) { const m = o.kind === 'ai' ? .15 : this.a[q.i].stand > 2.5 ? .5 : 1.2; if (d < -m || o.kind === 'ai' && i < q.i) continue; } } if (b > .3) { const y = this.fz || (this.fz = this.K.map(() => ({ z: [0, 0] }))), t = y[q.i]; t.z[0] = k.z[0] + b * c; t.z[1] = k.z[1] + b * sn; out.push(t); } else out.push(k); } return out;
  }
  // Lap back, somebody who still races comes up from behind: the pole stays shut for him, so let him past before it, then it opens. V = so fast that he is through when I am still 55 m away
  after(i) { const r = this.r, f = D.toPole(this.K[i].S); let V = this.a[i].cv; if (f > 40 && f < 340) for (const w of this.K) { if (w.p !== P.race || w.gone || w.v < 1.5 || w.back) continue; const x = D.toPole(w.S); if (x > f - 20 && x < f + R.clear + 10) V = Math.min(V, Math.max(5, (f - 55) / (x / clamp(w.S / Math.max(1, r.t - r.tGo), 6, 11.6) + 1.5))); } return V; }
  // when nobody can take his place any more: everybody who is still driving has had more time than he, at the latest when qualifying closes
  sure(i) { const r = this.r, K = this.K, b = K[i].best; let T = r.t, f = 1e9; for (const q of K) { if (q.gone) continue; if (q.best !== null) { f = Math.min(f, q.t0 + q.best); continue; } if (q.miss || q.p > P.quali) continue; T = Math.max(T, b === null ? 1e9 : (q.p === P.quali ? q.t0 : r.t + (L - q.S) / 10.8) + b); } return Math.min(T, f + R.close); }
  // ten times a second
  think() {
    const r = this.r, t = r.t, K = this.K, y = this.yard; if (this.first) { for (let i = 0; i < r.n; i++) { const w = K[i], q = r.karts[i]; if (q.best !== null && w.best === null) w.best = q.best; if (!w.miss && D.missed(w, t)) { w.miss = 1; r.ev.push({ k: 'miss', i }); } } this.table(); }
    const H = r.w.halt; for (let i = 0; i < r.n; i++) { this.pace(i); K[i].back = Math.abs(r.w.ep[i]) > 1.9 ? 1 : 0; if (H) { const a = this.a[i]; H[i] = K[i].p === P.set && this.pole(i) < 90 ? a.final ? a.goal : a.goal + 1.8 * (a.place - 1) - HALT : NaN; } } const g = this.og = D.gateOut(K, t, this.og); if (g.want !== y.out.want) this.gate('out', g.want); if (!this.first) { const h = D.gateIn(K, y.in.want); if (h !== y.in.want) this.gate('in', h); }
    if (this.first) { if (!this.leads || r.phase === 'over') return; const i = D.wave(K, t, this.last); if (i >= 0) this.call(i); if (!this.over && D.closed(K, t, this.last ? this.last.t : Infinity)) this.close(); if (t >= D.lights(K, this.tc)) this.begin(); return; }
    // the pole has to go in because somebody who races is coming, and a kart stands in its way: the marshals roll that kart into a lane
    this.held_ = !y.in.want && y.in.a > .05 ? this.held_ + 1 : 0; if (this.held_ > 20) for (let i = 0; i < r.n; i++) { const w = K[i]; if (r.owns(i) && !w.gone && w.p >= P.back && w.p < P.parked && w.v < 1 && w.x > -47 && w.x < -36 && w.y > 19 && w.y < 37) { r.ev.push({ k: 'seat', i }); this.seat(i); } }
    if (r.phase === 'over' && this.tl !== this.tl) this.tl = t; if (this.leads && this.sends) for (const i of D.home(K, t, this.tl)) this.seat(i); if (!this.allHome && K.every(w => w.gone || w.p === P.parked)) { this.allHome = true; r.ev.push({ k: 'home' }); }
  }

  // ---------------------------------------------------------------- one physics step
  step() { const y = this.yard, st = this.r.nstep; for (let j = 0; j < y.still.length; j++) y.still[j].step(DT); y.step(DT); if (st % 8 === 3) this.see(8 * DT); if (st % 96 === 47) this.think(); }
  // the foot on the brake: before the wave, parked, in the box
  hold(k) { const c = k.cmd; c.steer = 0; c.thr = 0; c.brk = .6; k.rev = 0; }
  // a computer driver: true = he is driven here, false = he drives on the track by himself (ai.js)
  drives(q, st) {
    const i = q.i, k = q.kart, w = this.K[i], a = this.a[i], p = w.p, A = q.driver, c = A.c, y = this.yard; if (p === P.pits || p === P.parked || p === P.box) { this.hold(k); return true; }
    if (!a.F) {
      if (p === P.called && (a.wt -= DT) > 0) { this.hold(k); return true; } if (p === P.called || p === P.out || p === P.race && k.pz) a.F = new Follower(y, { way: 'out', lane: w.lane || 3, side: 3.6 + 3.4 * c.skill + .8 * c.brave, slow: 2.4 + 1.2 * c.skill }).go('out', w.lane || 3, k);
      else if (p === P.in || p === P.back && k.pz === 0 && y.in.want && (st & 15) === (i & 15) && D.toPole(w.S) < APPROACH + (k.v < 3.5 ? 16 : 0) && D.toPole(w.S) > LATEST) a.F = new Follower(y, { way: 'in', lane: a.given ? w.lane : 3, pace: 8 + 1.6 * c.skill, side: 4.5 + 2.5 * c.skill, slow: 2.8 + .8 * c.skill, gap: .3 + .5 * A.rng.u() }).go('in', a.given ? w.lane : 3, k); else return false;
    }
    const F = a.F; if (F.way === 'in' && k.pz === 0 && !y.in.want && (D.toPole(w.S) > LETGO || y.in.a < .6)) { a.F = null; A.reset(); k.rev = 0; return false; }      // the pole has gone in again: one more lap
    // whoever waits while somebody touches him lets go of the brake: the friction between two karts is as strong as an engine, the one who may go would hang on him, and both would stand there
    F.drive(k, F.way === 'in' && k.pz === 0 && !(F.n & 7) ? this.front(i) : this.cars); if (F.wait && k.v < 1 && this.r.con && this.r.con.touch[i]) k.cmd.brk = 0; if (F.way === 'out' && F.done) { a.F = null; k.rev = 0; A.reset(); A.mode = 'race'; A.col = undefined; A.steer = k.z[6]; A.th = k.z[7]; return false; } return true;
  }
  // whatever the hands do: before the wave nobody moves, and a slow start is a shut throttle
  held(q) { const p = this.K[q.i].p, a = this.a[q.i], c = q.kart.cmd; if (p === P.pits) { c.thr = 0; c.brk = .6; q.kart.rev = 0; } else if (a.slow > 0 && this.r.w.go) { a.slow -= DT; c.thr = 0; } }
  // may the brake roll this person back? In the pits always, but not when he stands straight in a lane (that is parking); on the grid when he is over his line
  back(i) { const k = this.r.karts[i].kart, w = this.K[i], a = this.a[i]; if (k.pz === 1) return !(k.stall && k.stall.lane && Math.abs(wrapA(k.z[2] - this.yard.head)) < .44); return (w.p === P.set || w.p === P.box) && a.d < -R.free && a.d > -ZONE; }
  // stands in his box, behind the line: here a held brake rolls him back no further
  fits(i) { const w = this.K[i], a = this.a[i]; return w.pz === 0 && (w.p === P.set || w.p === P.box) && a.d > .1 && a.d < R.deep && Math.abs(a.ang) < .6; }
  // on the track, where the marshal and the watch for stuck karts have something to do
  road(i) { const w = this.K[i], a = this.a[i]; return w.pz === 0 && !a.F && (!w.g || w.p === P.back) && !w.gone && (w.p === P.warm || w.p === P.quali || w.p === P.race || w.p === P.back || w.p === P.set && !(this.pole(i) < QUEUE)); }
  // stands at the pole of the way in while it is out: he can only be taken past it. Metres from here to a place behind it, 0 = he does not stand there
  past(i) { const w = this.K[i], d = D.toPole(w.S); return w.p >= P.race && w.pz === 0 && this.yard.in.a > .05 && d > -8 && d < 12 ? Math.max(3, d + 8) : 0; }
  // does he slow down for his box? Then he is no obstacle to drive round, he is somebody to wait for
  parks(i) { return this.K[i].p === P.set && this.pole(i) < QUEUE && this.pole(i) > -20; }
  // idle movements in the pits: parked, or not one of the next to go
  rests(i) { const w = this.K[i], l = this.last && this.K[this.last.i]; return w.p === P.parked || w.p === P.pits && (l ? w.lane !== l.lane || w.place > l.place + 2 : w.place > 1); }
  // where he looks when he does not drive: to the marshal, in the box to whoever comes past
  gaze(i) {
    const w = this.K[i], k = this.r.karts[i].kart, z = k.z; if (w.p === P.pits || w.p === P.called) return clamp(wrapA(Math.atan2(WATCH[1] - z[1], WATCH[0] - z[0]) - z[2]), -1.2, 1.2); if (w.p !== P.box) return null;
    let b = 7, g = 0; for (let j = 0; j < this.r.n; j++) { if (j === i || this.K[j].p !== P.set) continue; const o = this.r.karts[j].kart, dx = o.z[0] - z[0], dy = o.z[1] - z[1], d = Math.hypot(dx, dy); if (d < b && o.v > .5) { b = d; g = clamp(wrapA(Math.atan2(dy, dx) - z[2]), -1.25, 1.25); if (Math.abs(g) > 1.2 && d > 3.5) g = 0; } } return g;
  }
  // for the display: his box. d = metres from the nose to the line (below 0 = over it), how = raceday.js inBox(), show = near enough to be shown
  box(i) { const a = this.a[i], w = this.K[i]; return { place: a.place, final: a.final, goal: a.goal, e: a.e, d: a.d, side: a.side, how: a.how, in: w.p === P.box, show: (w.p === P.set || w.p === P.box) && a.d < R.show && a.d > -20 }; }
  // where everybody is parked now: the places for the next race
  seats() { return this.K.map(w => { const z = this.r.karts[w.i].kart.z; return this.stays(w) ? { lane: w.lane, place: w.place, x: z[0], y: z[1], h: z[2] } : { lane: w.lane, place: w.place }; }); }
}
